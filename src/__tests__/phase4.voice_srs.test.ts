import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import type { Voice } from 'expo-speech';
import { estimateCallCost, estimateTieredCallCost } from '../config/pricing';
import {
  getMistakeById,
  upsertMistake,
} from '../db/repositories/mistakeRepo';
import {
  getProfile,
  updateProfileSettings,
} from '../db/repositories/profileRepo';
import {
  appendActiveTurn,
  countActiveTurns,
  getLatestSessionSummary,
} from '../db/repositories/sessionRepo';
import { getMonthlyUsageSummary, logApiUsage } from '../db/repositories/usageRepo';
import {
  applyMigrations,
  MIGRATION_V2_SQL,
  MIGRATION_V3_SQL,
  SCHEMA_V1_SQL,
  SCHEMA_VERSION,
} from '../db/schema';
import { seedDatabase } from '../db/seed';
import { validateCurriculum } from '../domain/curriculumSchema';
import {
  ANDROID_RECORDING_CONFIG,
  createManualAudioRecorder,
  formatRecordingDuration,
  MAX_RECORDING_DURATION_MS,
  normalizeMeteringDb,
  RECORDING_MIME_TYPE,
  VAD_ENABLED,
  validateRecordedClip,
} from '../services/audioService';
import {
  base64ToBytes,
  bytesToBase64,
  ensurePlayableWavBase64,
  hasWavRiffHeader,
  wrapPcm16ToWav,
} from '../services/audioUtils';
import {
  createGeminiService,
  resetFreeKeyCooldownForTests,
  type InteractionTtsParams,
  type InteractionTtsResponseLike,
} from '../services/geminiService';
import { finalizeSessionIfNeeded } from '../services/sessionLifecycle';
import {
  applyResolvedMistakes,
  computeNextSrsIntervalDays,
  processTurnMistakes,
  recordMistakeRecurrence,
} from '../services/srsService';
import {
  clearTtsAudioCache,
  configureTtsDependencies,
  replayLastTutorAudio,
  resetTtsDependencies,
  selectBestLocalEnglishVoice,
  speakTutorText,
} from '../services/ttsService';
import { NodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

function loadRealCurriculum() {
  const filePath = path.resolve(process.cwd(), 'curriculum_a0_c2.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return validateCurriculum(raw);
}

describe('Phase 4 — Manual Audio, Hybrid TTS, SRS Engine & Session Lifecycle (100% offline mocks)', () => {
  const openDbs: NodeSqliteAdapter[] = [];

  function createDb(): NodeSqliteAdapter {
    const db = new NodeSqliteAdapter(':memory:');
    openDbs.push(db);
    return db;
  }

  afterEach(() => {
    resetFreeKeyCooldownForTests();
    resetTtsDependencies();
    clearTtsAudioCache();
    while (openDbs.length > 0) {
      openDbs.pop()?.close();
    }
  });

  it('upgrades SQLite V3->V4 preserving rows, adding tts_engine/gemini_tts_voice & allowing call_type="tts"', async () => {
    const db = createDb();
    await db.execAsync('PRAGMA foreign_keys = ON;');
    await db.execAsync(`
      CREATE TABLE schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
    `);
    await db.execAsync(SCHEMA_V1_SQL);
    await db.runAsync('INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?)', [
      '2026-11-28T00:00:00.000Z',
    ]);
    await db.execAsync(MIGRATION_V2_SQL);
    await db.runAsync('INSERT INTO schema_migrations (version, applied_at) VALUES (2, ?)', [
      '2026-11-29T00:00:00.000Z',
    ]);
    await db.execAsync(MIGRATION_V3_SQL);
    await db.runAsync('INSERT INTO schema_migrations (version, applied_at) VALUES (3, ?)', [
      '2026-11-29T12:00:00.000Z',
    ]);

    await seedDatabase(db, loadRealCurriculum());
    await db.runAsync(
      "UPDATE user_profile SET xp = 320, cefr_level = 'B2' WHERE id = 1"
    );
    await logApiUsage(db, {
      callType: 'tutor_turn',
      model: 'gemini-3.8-flash',
      keyTier: 'free',
      inputTokens: 400,
      outputTokens: 120,
      createdAt: '2026-11-29T13:00:00.000Z',
    });

    await applyMigrations(db);
    assert.ok(SCHEMA_VERSION >= 4);

    const upgraded = await getProfile(db);
    assert.equal(upgraded.xp, 320);
    assert.equal(upgraded.cefr_level, 'B2');
    assert.equal(upgraded.tts_engine, 'local_speech');
    assert.equal(upgraded.gemini_tts_voice, 'Kore');

    const modified = await updateProfileSettings(db, {
      tts_engine: 'local_speech',
      gemini_tts_voice: 'Zephyr',
    });
    assert.equal(modified.tts_engine, 'local_speech');
    assert.equal(modified.gemini_tts_voice, 'Zephyr');

    const ttsUsage = await logApiUsage(db, {
      callType: 'tts',
      model: 'gemini-3.8-flash-lite-tts',
      keyTier: 'paid',
      inputTokens: 100,
      outputTokens: 250,
      audioDurationMs: 10_000,
      createdAt: '2026-11-30T10:00:00.000Z',
    });
    assert.equal(ttsUsage.call_type, 'tts');
    assert.ok(ttsUsage.estimated_cost_eur > 0);
  });

  it('computes Gemini TTS pricing accurately (Free=0, Paid>0) and wraps PCM16 to RIFF/WAVE when needed', () => {
    const costLite2026 = estimateCallCost(
      'gemini-3.8-flash-lite-tts',
      1_000_000,
      1_000_000,
      new Date('2026-11-30T00:00:00.000Z')
    );
    assert.equal(costLite2026.usd, 6.5);

    const costLite2027 = estimateCallCost(
      'gemini-3.8-flash-lite-tts',
      1_000_000,
      1_000_000,
      new Date('2027-02-01T00:00:00.000Z')
    );
    assert.equal(costLite2027.usd, 13.0);

    const freeTier = estimateTieredCallCost(
      'free',
      'gemini-3.8-flash-lite-tts',
      5000,
      5000
    );
    assert.equal(freeTier.usd, 0);
    assert.equal(freeTier.eur, 0);

    const rawPcm = new Uint8Array(4800); // 100ms of 24kHz 16-bit mono PCM
    const pcmBase64 = bytesToBase64(rawPcm);
    const wrapped = ensurePlayableWavBase64(pcmBase64, 'audio/l16;rate=24000');
    assert.equal(wrapped.wrappedFromPcm, true);
    assert.equal(hasWavRiffHeader(wrapped.wavBytes), true);
    assert.equal(wrapped.wavBytes.length, 44 + 4800);
    assert.equal(wrapped.estimatedDurationMs, 100);

    const alreadyWav = ensurePlayableWavBase64(wrapped.base64Wav, 'audio/wav');
    assert.equal(alreadyWav.wrappedFromPcm, false);
    assert.equal(alreadyWav.byteLength, 44 + 4800);
  });

  it('synthesizes Gemini TTS Free-first, falls back to Paid ONLY on 429, and logs "tts" usage', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    const fakeWav = wrapPcm16ToWav(new Uint8Array(2400), 24000, 1);
    const fakeWavBase64 = bytesToBase64(fakeWav);
    const calls: Array<{ apiKey: string; params: InteractionTtsParams }> = [];
    let failFirstWith429 = false;
    let failFirstWith500 = false;

    const gemini = createGeminiService({
      db,
      keysProvider: () => ({
        freeKey: 'AQ.Ab8RN6MockFreeKey1234567890ABCD',
        paidKey: 'AIzaSyMockPaidKey1234567890WXYZ',
      }),
      clientFactory: (apiKey) => ({
        models: {
          generateContent: async () => ({ text: '{}', usageMetadata: {} }),
        },
        interactions: {
          create: async (params): Promise<InteractionTtsResponseLike> => {
            calls.push({ apiKey, params });
            if (failFirstWith429 && apiKey.startsWith('AQ.')) {
              const err = new Error('Quota exceeded');
              (err as Error & { status: number }).status = 429;
              throw err;
            }
            if (failFirstWith500 && apiKey.startsWith('AQ.')) {
              const err = new Error('Internal server error');
              (err as Error & { status: number }).status = 500;
              throw err;
            }
            return {
              output_audio: {
                data: fakeWavBase64,
                mime_type: 'audio/wav',
              },
              usage: {
                total_input_tokens: 18,
                total_output_tokens: 120,
                total_tokens: 138,
              },
            };
          },
        },
      }),
    });

    // 1. Free-first succeeds -> EUR = 0
    const freeRes = await gemini.synthesizeSpeech({
      text: 'Welcome back! Ready to practice?',
      voiceName: 'Kore',
      baseAccent: 'en-US',
    });
    assert.equal(freeRes.keyTier, 'free');
    assert.equal(freeRes.model, 'gemini-3.8-flash-lite-tts');
    assert.equal(freeRes.mimeType, 'audio/wav');
    assert.equal(hasWavRiffHeader(base64ToBytes(freeRes.audioBase64)), true);
    assert.equal(calls.length, 1);
    assert.equal(
      calls[0].params.generation_config.speech_config[0].voice,
      'Kore'
    );

    // 2. Non-429 error MUST NOT touch Paid key
    failFirstWith500 = true;
    await assert.rejects(() =>
      gemini.synthesizeSpeech({ text: 'Test error', voiceName: 'Kore' })
    );
    assert.equal(calls.length, 2);
    assert.equal(calls[1].apiKey.startsWith('AQ.'), true);
    failFirstWith500 = false;

    // 3. HTTP 429 triggers Paid key fallback and logs cost > 0
    failFirstWith429 = true;
    const paidRes = await gemini.synthesizeSpeech({
      text: 'Practicing connected speech today.',
      voiceName: 'Zephyr',
      baseAccent: 'en-US',
    });
    assert.equal(paidRes.keyTier, 'paid');
    assert.equal(calls.length, 4);
    assert.equal(calls[2].apiKey.startsWith('AQ.'), true);
    assert.equal(calls[3].apiKey.startsWith('AIza'), true);

    const ym = new Date().toISOString().slice(0, 7);
    const monthly = await getMonthlyUsageSummary(db, ym);
    assert.equal(monthly.freeCallsCount, 1);
    assert.equal(monthly.paidCallsCount, 1);
    assert.ok(monthly.estimatedCostEur > 0);
  });

  it('uses Hybrid TTS cache (0 extra API calls on replay & speed switch) and falls back automatically to best en-US expo-speech', async () => {
    const sampleWavBase64 = bytesToBase64(
      wrapPcm16ToWav(new Uint8Array(4800), 24000, 1)
    );
    let synthCalls = 0;
    let shouldFailSynth = false;
    const writtenFiles = new Map<string, string>();
    const playbackRatesUsed: number[] = [];
    const speechSpoken: Array<{ text: string; voice?: string; rate?: number }> = [];

    const mockVoices: Voice[] = [
      {
        identifier: 'es-ES-default',
        name: 'Spanish',
        language: 'es-ES',
        quality: 'Default' as Voice['quality'],
      },
      {
        identifier: 'en-GB-basic',
        name: 'UK Basic',
        language: 'en-GB',
        quality: 'Default' as Voice['quality'],
      },
      {
        identifier: 'en-us-x-sfg-local',
        name: 'US Enhanced Local',
        language: 'en-US',
        quality: 'Enhanced' as Voice['quality'],
      },
    ];

    const bestLocal = selectBestLocalEnglishVoice(mockVoices, 'en-US');
    assert.equal(bestLocal?.identifier, 'en-us-x-sfg-local');

    configureTtsDependencies({
      getSpeechModule: () => ({
        speak: (text, options) => {
          speechSpoken.push({
            text,
            voice: options?.voice,
            rate: options?.rate,
          });
          options?.onStart?.();
          options?.onDone?.();
        },
        stop: async () => {},
        getAvailableVoicesAsync: async () => mockVoices,
      }),
      setPlaybackAudioMode: async () => {},
      cacheStorage: {
        writeWavBase64: async (fileKey, base64Wav) => {
          const uri = `file:///mock-cache/${fileKey}.wav`;
          writtenFiles.set(uri, base64Wav);
          return uri;
        },
        exists: (uri) => writtenFiles.has(uri),
        deleteFile: (uri) => {
          writtenFiles.delete(uri);
        },
      },
      createAudioPlayer: () => ({
        shouldCorrectPitch: false,
        replace: () => {},
        seekTo: async () => {},
        setPlaybackRate: (rate) => {
          playbackRatesUsed.push(rate);
        },
        play: () => {},
        pause: () => {},
        remove: () => {},
        addListener: () => ({ remove: () => {} }),
      }),
    });

    const mockSynth = {
      synthesizeSpeech: async () => {
        synthCalls += 1;
        if (shouldFailSynth) {
          throw new Error('Network offline');
        }
        return {
          audioBase64: sampleWavBase64,
          mimeType: 'audio/wav' as const,
          keyTier: 'free' as const,
          model: 'gemini-3.8-flash-lite-tts' as const,
          usage: {
            inputTokens: 10,
            outputTokens: 60,
            thoughtTokens: 0,
            totalTokens: 70,
          },
          audioDurationMs: 1200,
        };
      },
    };

    // 1. Initial native speech calls Gemini ONCE and caches WAV
    const first = await speakTutorText('Let us practice ordering coffee.', {
      rate: 1.0,
      language: 'en-US',
      engine: 'gemini_tts',
      geminiVoice: 'Kore',
      geminiService: mockSynth,
    });
    assert.equal(first.engine, 'gemini_tts');
    assert.equal(first.cached, false);
    assert.equal(synthCalls, 1);

    // 2. Replay ("Repetir último") and speed change (0.75x) reuse cache -> STILL synthCalls === 1
    const replaySlow = await replayLastTutorAudio(0.75, {
      language: 'en-US',
      engine: 'gemini_tts',
      geminiVoice: 'Kore',
      geminiService: mockSynth,
      text: 'Let us practice ordering coffee.',
    });
    assert.equal(replaySlow.engine, 'gemini_tts');
    assert.equal(replaySlow.cached, true);
    assert.equal(synthCalls, 1);

    // 3. Speed change to 1.15x via speakTutorText also hits cache -> 0 extra API calls
    const replayFast = await speakTutorText('Let us practice ordering coffee.', {
      rate: 1.15,
      language: 'en-US',
      engine: 'gemini_tts',
      geminiVoice: 'Kore',
      geminiService: mockSynth,
    });
    assert.equal(replayFast.cached, true);
    assert.equal(synthCalls, 1);
    assert.deepEqual(playbackRatesUsed, [1.0, 0.75, 1.15]);

    // 4. Gemini TTS failure automatically falls back to best local en-US voice
    shouldFailSynth = true;
    const fallback = await speakTutorText('Offline resilience test.', {
      rate: 0.75,
      language: 'en-US',
      engine: 'gemini_tts',
      geminiVoice: 'Kore',
      geminiService: mockSynth,
    });
    assert.equal(fallback.engine, 'local_speech');
    assert.equal(fallback.voiceUsed, 'en-us-x-sfg-local');
    assert.ok(fallback.fallbackReason?.includes('Network offline'));

    // 5. Local mode explicitly selected skips Gemini completely (0 calls)
    const callsBeforeLocal = synthCalls;
    const localOnly = await speakTutorText('Local mode sentence.', {
      rate: 1.0,
      language: 'en-US',
      engine: 'local_speech',
      geminiService: mockSynth,
    });
    assert.equal(localOnly.engine, 'local_speech');
    assert.equal(localOnly.voiceUsed, 'en-us-x-sfg-local');
    assert.equal(synthCalls, callsBeforeLocal);
    assert.equal(speechSpoken.length, 2);
  });

  it('enforces manual M4A 16kHz mono recording (VAD_ENABLED=false), validates clips & cleans temp files', async () => {
    assert.equal(VAD_ENABLED, false);
    assert.equal(ANDROID_RECORDING_CONFIG.sampleRate, 16000);
    assert.equal(ANDROID_RECORDING_CONFIG.numberOfChannels, 1);
    assert.equal(ANDROID_RECORDING_CONFIG.extension, '.m4a');
    assert.equal(ANDROID_RECORDING_CONFIG.android.outputFormat, 'mpeg4');
    assert.equal(ANDROID_RECORDING_CONFIG.android.audioEncoder, 'aac');
    assert.equal(MAX_RECORDING_DURATION_MS, 45_000);

    assert.equal(normalizeMeteringDb(-60), 0);
    assert.equal(normalizeMeteringDb(-30), 0.5);
    assert.equal(normalizeMeteringDb(0), 1);
    assert.equal(formatRecordingDuration(45_000), '00:45');
    assert.equal(validateRecordedClip(150, 'AAAA').ok, false);

    const deletedUris: string[] = [];
    const audioModes: boolean[] = [];

    const recorder = createManualAudioRecorder({
      requestPermission: async () => true,
      setAudioModeRecording: async (rec) => {
        audioModes.push(rec);
      },
      createRecorder: () => {
        let recording = false;
        return {
          isRecording: recording,
          uri: 'file:///cache/Audio/manual-clip.m4a',
          prepareToRecordAsync: async () => {},
          record: () => {
            recording = true;
          },
          stop: async () => {
            recording = false;
          },
          getStatus: () => ({
            isRecording: recording,
            durationMillis: 2400,
            metering: -18,
            url: 'file:///cache/Audio/manual-clip.m4a',
          }),
        };
      },
      readFileAsBase64: async () => 'QUFBQUFBQUFBQUFBQUFBQQ==',
      deleteFile: (uri) => {
        deletedUris.push(uri);
      },
    });

    await recorder.startRecording();
    assert.equal(recorder.isRecording, true);
    const clip = await recorder.stopRecording();
    assert.equal(recorder.isRecording, false);
    assert.equal(clip.mimeType, RECORDING_MIME_TYPE);
    assert.equal(clip.durationMs, 2400);
    assert.deepEqual(audioModes, [true, false]);
    assert.deepEqual(deletedUris, ['file:///cache/Audio/manual-clip.m4a']);
  });

  it('runs SRS curve 1->3->7->14->30d, resolves at 3 consecutive successes, and resets on recurrence', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    assert.equal(computeNextSrsIntervalDays(1), 3);
    assert.equal(computeNextSrsIntervalDays(3), 7);
    assert.equal(computeNextSrsIntervalDays(7), 14);
    assert.equal(computeNextSrsIntervalDays(14), 30);
    assert.equal(computeNextSrsIntervalDays(30), 30);

    const created = await upsertMistake(db, {
      userSaid: 'I did not went',
      corrected: 'I did not go',
      naturalNativeVersion: "I didn't go.",
      explanationEs: 'Tras did/didn’t el verbo vuelve a su forma base.',
      category: 'grammar',
      unitId: 'A2-02',
      nowIso: '2026-11-30T10:00:00.000Z',
    });

    const step1 = await applyResolvedMistakes(
      db,
      [created.id, created.id, -5],
      '2026-12-01T10:00:00.000Z'
    );
    assert.equal(step1.advanced[0].srs_interval_days, 3);
    assert.equal(step1.advanced[0].consecutive_correct, 1);
    assert.equal(step1.newlyResolved.length, 0);

    const step2 = await applyResolvedMistakes(
      db,
      [created.id],
      '2026-12-04T10:00:00.000Z'
    );
    assert.equal(step2.advanced[0].srs_interval_days, 7);
    assert.equal(step2.advanced[0].consecutive_correct, 2);
    assert.equal(step2.newlyResolved.length, 0);

    const step3 = await applyResolvedMistakes(
      db,
      [created.id],
      '2026-12-11T10:00:00.000Z'
    );
    assert.equal(step3.advanced[0].srs_interval_days, 14);
    assert.equal(step3.advanced[0].consecutive_correct, 3);
    assert.equal(step3.newlyResolved.length, 1);
    assert.equal(step3.newlyResolved[0].resolved, true);

    // Recurrence resets SRS interval back to 1d and increments times_seen
    const relapsed = await recordMistakeRecurrence(db, {
      userSaid: 'She did not went',
      corrected: 'I did not go',
      naturalNativeVersion: "I didn't go.",
      explanationEs: 'Forma base tras didn’t.',
      category: 'grammar',
      unitId: 'A2-02',
      nowIso: '2026-12-15T10:00:00.000Z',
    });
    assert.equal(relapsed.times_seen, 2);
    assert.equal(relapsed.srs_interval_days, 1);
    assert.equal(relapsed.consecutive_correct, 0);
    assert.equal(relapsed.resolved, false);

    // Unified turn processor saves new correction and advances existing ones
    const secondMistake = await upsertMistake(db, {
      userSaid: 'ischool',
      corrected: 'school',
      naturalNativeVersion: 'school (/skuːl/)',
      explanationEs: 'Evita añadir /e/ o /i/ antes de s + consonante.',
      category: 'pronunciation',
      unitId: 'A0-01',
      nowIso: '2026-12-15T11:00:00.000Z',
    });
    const turnResult = await processTurnMistakes(db, {
      unitId: 'A2-02',
      corrections: [],
      resolvedMistakeIds: [secondMistake.id],
      nowIso: '2026-12-16T11:00:00.000Z',
    });
    assert.equal((await getMistakeById(db, secondMistake.id))?.srs_interval_days, 3);
    assert.equal(turnResult.advanced.length, 1);
  });

  it('auto-summarizes sessions only when >=2 turns exist and cleans up active_session_turns', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    let summaryCalls = 0;
    const mockSummaryService = {
      generateSessionSummary: async () => {
        summaryCalls += 1;
        return {
          data: {
            summary_text:
              'Practicó saludos y pronunciación de /h/ con buena fluidez inicial.',
            understood_well: 'Greetings and introductions',
            pending_topics: 'S-cluster words like school',
          },
          keyTier: 'free' as const,
          model: 'gemini-3.8-flash' as const,
          usage: {
            inputTokens: 200,
            outputTokens: 60,
            thoughtTokens: 0,
            totalTokens: 260,
          },
        };
      },
    };

    // Session with <2 turns -> skips Gemini & cleans up single turn
    await appendActiveTurn(db, {
      sessionUid: 'short-sess',
      role: 'tutor',
      textContent: 'Hello!',
    });
    const skipped = await finalizeSessionIfNeeded(db, mockSummaryService, {
      sessionUid: 'short-sess',
      unit: null,
      cefrLevel: 'A0',
      startedAtMs: 1_000_000,
      nowMs: 1_020_000,
    });
    assert.equal(skipped.summarized, false);
    assert.equal(summaryCalls, 0);
    assert.equal(await countActiveTurns(db, 'short-sess'), 0);

    // Session with >=2 turns -> generates compact summary & clears active_session_turns
    await appendActiveTurn(db, {
      sessionUid: 'full-sess',
      role: 'tutor',
      textContent: 'Hi! How are you?',
    });
    await appendActiveTurn(db, {
      sessionUid: 'full-sess',
      role: 'user',
      textContent: 'I am fine, thanks!',
    });
    const saved = await finalizeSessionIfNeeded(db, mockSummaryService, {
      sessionUid: 'full-sess',
      unit: null,
      cefrLevel: 'A0',
      startedAtMs: 2_000_000,
      nowMs: 2_090_000,
    });
    assert.equal(saved.summarized, true);
    assert.equal(summaryCalls, 1);
    assert.equal(await countActiveTurns(db, 'full-sess'), 0);

    const latest = await getLatestSessionSummary(db);
    assert.equal(latest?.turns_count, 2);
    assert.equal(latest?.duration_seconds, 90);
    assert.ok(latest?.summary_text.includes('/h/'));
  });
});
