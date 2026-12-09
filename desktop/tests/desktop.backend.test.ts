import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { resetStoredApiKeysMemoryForTests } from '../../src/config/apiKeyStore';
import { resetDriveSyncMemoryForTests } from '../../src/config/driveSyncStore';
import { getEnvStatus, getGeminiKeys } from '../../src/config/env';
import {
  appendActiveTurn,
  countActiveTurns,
} from '../../src/db/repositories/sessionRepo';
import { NO_AUDIO_LABEL_ES } from '../../src/domain/audioTurnHelpers';
import {
  GeminiRateLimitError,
  resetFreeKeyCooldownForTests,
  type GeminiClientFactory,
  type GeminiClientLike,
} from '../../src/services/geminiService';
import { DesktopBackendService } from '../electron/backendService';
import {
  createDesktopKeyStorageAdapter,
  type DesktopCryptoAdapter,
} from '../electron/keyStore';
import {
  DesktopKokoroTtsService,
  type KokoroWorkerRunner,
} from '../electron/kokoroTtsService';
import { DesktopSqliteAdapter } from '../electron/sqliteAdapter';
import { DesktopTtsDiskCache } from '../electron/ttsDiskCache';

const ENV_KEY_NAMES = [
  'GEMINI_API_KEY_FREE',
  'GEMINI_API_KEY_PAID',
  'EXPO_PUBLIC_GEMINI_API_KEY_FREE',
  'EXPO_PUBLIC_GEMINI_API_KEY_PAID',
] as const;

const tempDirs: string[] = [];
const openDbs: DesktopSqliteAdapter[] = [];

const FAKE_FREE_KEY = 'AIzaSyFakeFreeKeyDesktopTest12345678901';
const FAKE_PAID_KEY = 'AIzaSyFakePaidKeyDesktopTest12345678902';

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function createFakeDpapiCrypto(): DesktopCryptoAdapter {
  const marker = Buffer.from('DPAPI_MOCK_V1:');
  return {
    isEncryptionAvailable: () => true,
    encryptString: (plainText: string) =>
      Buffer.concat([marker, Buffer.from(plainText, 'utf8')]),
    decryptString: (encrypted: Buffer) => {
      if (!encrypted.subarray(0, marker.length).equals(marker)) {
        throw new Error('Invalid mock cipher');
      }
      return encrypted.subarray(marker.length).toString('utf8');
    },
  };
}

function makeSampleWavBase64(): string {
  const sampleRate = 24000;
  const numSamples = 1200;
  const dataBytes = numSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  return buf.toString('base64');
}

function clearProcessGeminiEnv(): Record<string, string | undefined> {
  const snapshot: Record<string, string | undefined> = {};
  for (const name of ENV_KEY_NAMES) {
    snapshot[name] = process.env[name];
    delete process.env[name];
  }
  return snapshot;
}

function restoreProcessGeminiEnv(
  snapshot: Record<string, string | undefined>
): void {
  for (const name of ENV_KEY_NAMES) {
    const prev = snapshot[name];
    if (prev === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = prev;
    }
  }
}

let envSnapshot: Record<string, string | undefined> | null = null;

afterEach(() => {
  while (openDbs.length > 0) {
    const db = openDbs.pop();
    try {
      db?.close();
    } catch {
      // Ignore already-closed test handles
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  resetFreeKeyCooldownForTests();
  resetStoredApiKeysMemoryForTests();
  resetDriveSyncMemoryForTests();
  if (envSnapshot) {
    restoreProcessGeminiEnv(envSnapshot);
    envSnapshot = null;
  }
});

describe('Desktop Windows backend (100% offline mocks)', () => {
  it('persists SQLite V1->V7 migrations, 70 seeded units, and profile updates across close/reopen', async () => {
    envSnapshot = clearProcessGeminiEnv();
    const dir = makeTempDir('etutor-sqlite-');
    const dbPath = path.join(dir, 'english-tutor-ai.db');
    const keyStorage = createDesktopKeyStorageAdapter(
      path.join(dir, 'keys.enc.json'),
      createFakeDpapiCrypto()
    );
    const ttsCache = new DesktopTtsDiskCache(path.join(dir, 'tts-cache'));

    const db1 = new DesktopSqliteAdapter(dbPath);
    openDbs.push(db1);
    const backend1 = new DesktopBackendService({
      db: db1,
      keyStorage,
      ttsCache,
      dbPath,
    });

    const boot1 = await backend1.getBootstrapState();
    assert.equal(boot1.stats.total, 70);
    assert.equal(boot1.profile.cefr_level, 'A0');

    await backend1.updateProfile({
      cefr_level: 'B1',
      base_accent: 'en-GB',
      avatar_style: 'maya',
    });
    db1.close();

    const db2 = new DesktopSqliteAdapter(dbPath);
    openDbs.push(db2);
    const backend2 = new DesktopBackendService({
      db: db2,
      keyStorage,
      ttsCache,
      dbPath,
    });
    const boot2 = await backend2.getBootstrapState();
    assert.equal(boot2.stats.total, 70);
    assert.equal(boot2.profile.cefr_level, 'B1');
    assert.equal(boot2.profile.base_accent, 'en-GB');
    assert.equal(boot2.profile.avatar_style, 'maya');
  });

  it('encrypts/decrypts BYOK keys via Windows DPAPI adapter and supports paid-only mode', async () => {
    envSnapshot = clearProcessGeminiEnv();
    const dir = makeTempDir('etutor-keys-');
    const keysFile = path.join(dir, 'api-keys.enc.json');
    const db = new DesktopSqliteAdapter(path.join(dir, 'tutor.db'));
    openDbs.push(db);

    const keyStorage = createDesktopKeyStorageAdapter(
      keysFile,
      createFakeDpapiCrypto()
    );
    const backend = new DesktopBackendService({
      db,
      keyStorage,
      ttsCache: new DesktopTtsDiskCache(path.join(dir, 'tts')),
    });

    const initial = await backend.getBootstrapState();
    assert.equal(initial.envStatus.configured, false);

    const saved = await backend.saveApiKeys({ paidKey: FAKE_PAID_KEY });
    assert.equal(saved.envStatus.configured, true);
    assert.equal(saved.envStatus.free.configured, false);
    assert.equal(saved.envStatus.paid.configured, true);
    assert.equal(saved.envStatus.paid.source, 'secure_store');

    const rawCipherFile = fs.readFileSync(keysFile, 'utf8');
    assert.equal(rawCipherFile.includes(FAKE_PAID_KEY), false);

    const keys = getGeminiKeys();
    assert.equal(keys.freeKey, null);
    assert.equal(keys.paidKey, FAKE_PAID_KEY);

    const cleared = await backend.clearApiKeys();
    assert.equal(cleared.envStatus.configured, false);
    assert.equal(getEnvStatus().configured, false);
  });

  it('runs greeting -> audio/webm turn -> SRS mistakes -> chat_history -> summary -> TTS disk cache with 0 real API calls', async () => {
    envSnapshot = clearProcessGeminiEnv();
    const dir = makeTempDir('etutor-flow-');
    const db = new DesktopSqliteAdapter(path.join(dir, 'flow.db'));
    openDbs.push(db);

    const keyStorage = createDesktopKeyStorageAdapter(
      path.join(dir, 'keys.enc.json'),
      createFakeDpapiCrypto()
    );
    const ttsCache = new DesktopTtsDiskCache(path.join(dir, 'tts'));

    let generateCalls = 0;
    let ttsApiCalls = 0;
    const sampleWavBase64 = makeSampleWavBase64();

    const fakeFactory: GeminiClientFactory = (): GeminiClientLike => ({
      models: {
        async generateContent(params) {
          generateCalls += 1;
          const isSummaryCall =
            JSON.stringify(params.contents).includes('summary_text') ||
            String(params.config?.systemInstruction ?? '').includes(
              'Resume en español'
            );

          if (isSummaryCall) {
            return {
              text: JSON.stringify({
                summary_text:
                  'Practicaste saludos cotidianos y el uso natural de "I\'m about to". Corrige la preposición "to home".',
                understood_well: 'Uso natural de "I\'m about to".',
                pending_topics: 'Evitar "to" antes de "home".',
              }),
              usageMetadata: {
                promptTokenCount: 120,
                candidatesTokenCount: 45,
                totalTokenCount: 165,
              },
            };
          }

          if (generateCalls === 1) {
            return {
              text: JSON.stringify({
                tutor_reply_en:
                  "Hey! Nice to see you. What are you up to right now?",
                tutor_reply_es_hint:
                  '¡Hola! Qué gusto verte. ¿Qué estás haciendo ahora mismo?',
                transcription_user: '',
                has_errors: false,
                corrections: [],
                pronunciation_feedback: '',
                pronunciation_tip: null,
                uk_difference: null,
                connected_speech_tip: 'Notice "what are you" often links to "whaddaya".',
                turn_8_mini_summary: null,
                session_chunks: [
                  {
                    chunk: "I'm about to",
                    meaning_es: 'Estoy a punto de',
                    example_en: "I'm about to grab some coffee.",
                  },
                  {
                    chunk: 'by the way',
                    meaning_es: 'por cierto',
                    example_en: 'By the way, how was your morning?',
                  },
                ],
                chunks_used_correctly: [],
                roleplay_mission: null,
                drill_turn_passed: null,
                tutor_emotion: 'happy',
                unit_progress_delta: 0,
                unit_mastered: false,
                mini_challenge_score: 0,
                resolved_mistake_ids: [],
              }),
              usageMetadata: {
                promptTokenCount: 250,
                candidatesTokenCount: 90,
                totalTokenCount: 340,
              },
            };
          }

          return {
            text: JSON.stringify({
              tutor_reply_en:
                "Great use of \"I'm about to\"! Just say \"go home\" without \"to\".",
              tutor_reply_es_hint:
                '¡Genial uso de "I\'m about to"! Solo di "go home" sin "to".',
              transcription_user: "I'm about to go to home after work.",
              has_errors: true,
              corrections: [
                {
                  original: 'go to home',
                  corrected: 'go home',
                  native_way: 'head home',
                  explanation_es: 'En inglés "home" va sin "to" tras verbos de movimiento.',
                  category: 'grammar',
                },
              ],
              pronunciation_feedback: 'Clear rhythm and stress.',
              pronunciation_tip: null,
              uk_difference: null,
              connected_speech_tip: null,
              turn_8_mini_summary: null,
              session_chunks: null,
              chunks_used_correctly: ["I'm about to"],
              roleplay_mission: null,
              drill_turn_passed: null,
              tutor_emotion: 'encouraging',
              unit_progress_delta: 20,
              unit_mastered: false,
              mini_challenge_score: 0,
              resolved_mistake_ids: [],
            }),
            usageMetadata: {
              promptTokenCount: 310,
              candidatesTokenCount: 110,
              totalTokenCount: 420,
            },
          };
        },
      },
      interactions: {
        async create() {
          ttsApiCalls += 1;
          return {
            output_audio: {
              data: sampleWavBase64,
              mime_type: 'audio/wav',
            },
            usage: {
              total_input_tokens: 18,
              total_output_tokens: 42,
              total_tokens: 60,
            },
          };
        },
      },
    });

    const backend = new DesktopBackendService({
      db,
      keyStorage,
      ttsCache,
      clientFactory: fakeFactory,
      dbPath: path.join(dir, 'flow.db'),
    });

    await backend.saveApiKeys({ paidKey: FAKE_PAID_KEY });
    await backend.updateProfile({
      api_key_mode: 'paid_only',
      allow_paid_tts: false,
    });

    const openRes = await backend.startTutorSession();
    assert.equal(openRes.response.session_chunks?.length, 2);
    assert.equal(openRes.keyTier, 'paid');

    const turnRes = await backend.sendTutorTurn({
      sessionUid: openRes.sessionUid,
      unitId: openRes.unit.id,
      audio: {
        base64: Buffer.from('fake-webm-audio').toString('base64'),
        mimeType: 'audio/webm',
        durationMs: 2400,
      },
      activeSessionChunks: openRes.response.session_chunks ?? [],
      usedChunks: [],
      turnNumberInSession: 1,
    });

    assert.equal(turnRes.finalUserText, "I'm about to go to home after work.");
    assert.deepEqual(turnRes.updatedUsedChunks, ["I'm about to"]);
    assert.equal(turnRes.bootstrap.mistakeCounts.total, 1);
    assert.equal(turnRes.bootstrap.profile.xp > 0, true);
    assert.equal(turnRes.bootstrap.todayHistory.length, 3);

    const summaryRes = await backend.summarizeSession({
      sessionUid: openRes.sessionUid,
      unitId: openRes.unit.id,
      startedAtMs: Date.now() - 120_000,
    });
    assert.equal(summaryRes.summarized, true);
    assert.ok(summaryRes.summaryText?.includes('I\'m about to'));

    // chat_history stays intact after summarizing active session
    const days = await backend.listHistoryDays();
    assert.equal(days.length, 1);
    const dayRows = await backend.getHistoryByDay(days[0].day_key);
    assert.equal(dayRows.length, 3);

    // Paid TTS guard: disabled by default in paid_only mode
    await assert.rejects(
      () => backend.synthesizeGeminiTts({ text: 'Hello from Windows!' }),
      (err: unknown) =>
        err instanceof GeminiRateLimitError &&
        /Voz IA.*desactivado/i.test(err.message)
    );
    assert.equal(ttsApiCalls, 0);

    // Enable paid TTS -> first call synthesizes, second call hits WAV disk cache (0 API calls)
    await backend.updateProfile({ allow_paid_tts: true });
    const tts1 = await backend.synthesizeGeminiTts({
      text: 'Hello from Windows!',
    });
    assert.equal(tts1.cached, false);
    assert.equal(tts1.keyTier, 'paid');
    assert.equal(ttsApiCalls, 1);

    const tts2 = await backend.synthesizeGeminiTts({
      text: 'Hello from Windows!',
    });
    assert.equal(tts2.cached, true);
    assert.equal(tts2.keyTier, 'cache');
    assert.equal(tts2.audioBase64, tts1.audioBase64);
    assert.equal(ttsApiCalls, 1);

    // Save backup JSON for cross-platform round-trip test using Free key scenario too
    const backup = await backend.exportBackupJson();
    assert.equal(backup.counts.units, 70);
    assert.equal(backup.counts.mistakes, 1);
    assert.equal(backup.counts.summaries, 1);
  });

  it('imports an Android/desktop JSON backup into a fresh Windows SQLite database', async () => {
    envSnapshot = clearProcessGeminiEnv();
    const dir = makeTempDir('etutor-backup-');

    const srcDb = new DesktopSqliteAdapter(path.join(dir, 'src.db'));
    const dstDb = new DesktopSqliteAdapter(path.join(dir, 'dst.db'));
    openDbs.push(srcDb, dstDb);

    const keyStorage = createDesktopKeyStorageAdapter(
      path.join(dir, 'keys.enc.json'),
      createFakeDpapiCrypto()
    );
    const ttsCache = new DesktopTtsDiskCache(path.join(dir, 'tts'));

    const srcBackend = new DesktopBackendService({
      db: srcDb,
      keyStorage,
      ttsCache,
    });
    const dstBackend = new DesktopBackendService({
      db: dstDb,
      keyStorage,
      ttsCache,
    });

    await srcBackend.updateProfile({
      cefr_level: 'B2',
      base_accent: 'en-GB',
      avatar_style: 'nova',
      extra_tutor_instructions: 'Focus on phrasal verbs',
    });
    await srcDb.runAsync(
      `INSERT INTO chat_history (session_uid, unit_id, day_key, role, text_en, text_es_hint, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        'sess-android-1',
        'B2-01',
        '2026-11-30',
        'tutor',
        'How is it going?',
        '¿Cómo va todo?',
        '2026-11-30T10:00:00.000Z',
      ]
    );

    const exported = await srcBackend.exportBackupJson();
    const imported = await dstBackend.importBackupJson(exported.json);

    assert.equal(imported.counts.units, 70);
    assert.equal(imported.bootstrap.profile.cefr_level, 'B2');
    assert.equal(imported.bootstrap.profile.base_accent, 'en-GB');
    assert.equal(imported.bootstrap.profile.avatar_style, 'nova');

    const restoredHistory = await dstBackend.getHistoryByDay('2026-11-30');
    assert.equal(restoredHistory.length, 1);
    assert.equal(restoredHistory[0].text_en, 'How is it going?');

    // Sanity check free-key flow remains healthy when switched back
    await dstBackend.saveApiKeys({ freeKey: FAKE_FREE_KEY });
    assert.equal(getEnvStatus().free.configured, true);
  });

  it('routes local Kokoro TTS by US/UK accent, caches WAV on disk, and reports unavailability cleanly', async () => {
    envSnapshot = clearProcessGeminiEnv();
    const dir = makeTempDir('etutor-kokoro-');
    const db = new DesktopSqliteAdapter(path.join(dir, 'kokoro.db'));
    openDbs.push(db);

    const keyStorage = createDesktopKeyStorageAdapter(
      path.join(dir, 'keys.enc.json'),
      createFakeDpapiCrypto()
    );
    const ttsCache = new DesktopTtsDiskCache(path.join(dir, 'tts'));
    const sampleWavBase64 = makeSampleWavBase64();

    const calls: Array<{ text: string; voice: string; lang: string }> = [];
    let available = true;
    let disposed = false;

    const fakeRunner: KokoroWorkerRunner = {
      isAvailable: () =>
        available
          ? { available: true }
          : { available: false, reason: 'Kokoro model missing in test' },
      async synthesize(req) {
        calls.push({ text: req.text, voice: req.voice, lang: req.lang });
        return { audioBase64: sampleWavBase64, elapsedMs: 42 };
      },
      dispose() {
        disposed = true;
      },
    };

    const kokoroService = new DesktopKokoroTtsService({
      ttsCache,
      installDir: dir,
      runner: fakeRunner,
    });

    const backend = new DesktopBackendService({
      db,
      keyStorage,
      ttsCache,
      kokoroService,
      dbPath: path.join(dir, 'kokoro.db'),
    });

    const boot = await backend.getBootstrapState();
    assert.equal(boot.kokoroStatus.available, true);
    assert.ok(boot.kokoroStatus.voices.length >= 9);

    // Default US accent -> af_heart, second call hits WAV disk cache
    const us1 = await backend.synthesizeKokoroTts({
      text: 'Hello there, ready to speak?',
      baseAccent: 'en-US',
    });
    assert.equal(us1.cached, false);
    assert.equal(us1.voiceUsed, 'af_heart');
    assert.equal(us1.audioBase64, sampleWavBase64);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].lang, 'en-us');

    const us2 = await backend.synthesizeKokoroTts({
      text: 'Hello there, ready to speak?',
      baseAccent: 'en-US',
    });
    assert.equal(us2.cached, true);
    assert.equal(us2.voiceUsed, 'af_heart');
    assert.equal(calls.length, 1);

    // Default UK accent -> bf_emma
    const uk = await backend.synthesizeKokoroTts({
      text: 'Mind the gap, please.',
      baseAccent: 'en-GB',
    });
    assert.equal(uk.voiceUsed, 'bf_emma');
    assert.equal(calls[1].lang, 'en-gb');

    // Explicit kokoro: prefix voice selection
    const explicit = await backend.synthesizeKokoroTts({
      text: 'This is Michael speaking.',
      voiceId: 'kokoro:am_michael',
    });
    assert.equal(explicit.voiceUsed, 'am_michael');
    assert.equal(calls[2].lang, 'en-us');

    // Unavailability guard rejects clearly
    available = false;
    assert.equal(backend.getKokoroStatus().available, false);
    await assert.rejects(
      () => backend.synthesizeKokoroTts({ text: 'Not cached yet' }),
      /Kokoro model missing in test/i
    );

    backend.dispose();
    assert.equal(disposed, true);
  });

  it('syncs SQLite progress via Google Apps Script bridge in Windows backend with DPAPI encryption', async () => {
    envSnapshot = clearProcessGeminiEnv();
    const dir = makeTempDir('etutor-drive-');
    const db = new DesktopSqliteAdapter(path.join(dir, 'drive.db'));
    openDbs.push(db);

    const keysFile = path.join(dir, 'api-keys.enc.json');
    const keyStorage = createDesktopKeyStorageAdapter(
      keysFile,
      createFakeDpapiCrypto()
    );
    const ttsCache = new DesktopTtsDiskCache(path.join(dir, 'tts'));

    let remoteJson: string | null = null;
    const driveActions: string[] = [];

    const fakeDriveFetch = (async (
      _url: string | URL | Request,
      init?: RequestInit
    ) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        action?: string;
        token?: string;
        backupJson?: string;
      };
      driveActions.push(String(body.action));
      if (body.token !== 'desktop-sync-token-2026') {
        return new Response(
          JSON.stringify({ ok: false, error: 'Unauthorized token' }),
          { status: 200 }
        );
      }
      if (body.action === 'ping') {
        return new Response(
          JSON.stringify({
            ok: true,
            folderName: 'English Tutor AI',
            fileName: 'english-tutor-progress.json',
            fileExists: Boolean(remoteJson),
            fileUpdatedAt: remoteJson ? '2026-12-02T12:10:00.000Z' : null,
          }),
          { status: 200 }
        );
      }
      if (body.action === 'pull') {
        return new Response(
          JSON.stringify({
            ok: true,
            fileExists: Boolean(remoteJson),
            backupJson: remoteJson,
            fileUpdatedAt: remoteJson ? '2026-12-02T12:10:00.000Z' : null,
          }),
          { status: 200 }
        );
      }
      if (body.action === 'push') {
        remoteJson = body.backupJson ?? null;
        return new Response(
          JSON.stringify({
            ok: true,
            fileExists: true,
            fileUpdatedAt: '2026-12-02T12:10:00.000Z',
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ ok: false }), { status: 200 });
    }) as unknown as typeof fetch;

    const fakeGemini: GeminiClientFactory = (): GeminiClientLike => ({
      models: {
        async generateContent(params) {
          const isSummaryCall =
            JSON.stringify(params.contents).includes('summary_text') ||
            String(params.config?.systemInstruction ?? '').includes(
              'Resume en español'
            );
          if (isSummaryCall) {
            return {
              text: JSON.stringify({
                summary_text: 'Resumen breve listo para auto-sync.',
                understood_well: 'Fluidez general.',
                pending_topics: 'Preposiciones.',
              }),
              usageMetadata: {
                promptTokenCount: 80,
                candidatesTokenCount: 30,
                totalTokenCount: 110,
              },
            };
          }
          return {
            text: JSON.stringify({
              tutor_reply_en: 'Welcome back! Ready to practice?',
              tutor_reply_es_hint: '¡Bienvenido de nuevo! ¿Listo para practicar?',
              transcription_user: 'I am ready.',
              has_errors: false,
              corrections: [],
              pronunciation_feedback: '',
              pronunciation_tip: null,
              uk_difference: null,
              connected_speech_tip: null,
              turn_8_mini_summary: null,
              session_chunks: null,
              chunks_used_correctly: [],
              roleplay_mission: null,
              drill_turn_passed: null,
              tutor_emotion: 'happy',
              unit_progress_delta: 10,
              unit_mastered: false,
              mini_challenge_score: 0,
              resolved_mistake_ids: [],
            }),
            usageMetadata: {
              promptTokenCount: 100,
              candidatesTokenCount: 50,
              totalTokenCount: 150,
            },
          };
        },
      },
    });

    const backend = new DesktopBackendService({
      db,
      keyStorage,
      ttsCache,
      clientFactory: fakeGemini,
      driveFetchImpl: fakeDriveFetch,
      dbPath: path.join(dir, 'drive.db'),
    });

    const driveUrl =
      'https://script.google.com/macros/s/AKfycbxWindowsTest12345/exec';
    const configured = await backend.saveDriveSyncConfig({
      endpointUrl: driveUrl,
      secretToken: 'desktop-sync-token-2026',
      autoSync: true,
    });
    assert.equal(configured.driveSyncStatus.configured, true);
    assert.equal(
      fs.readFileSync(keysFile, 'utf8').includes('desktop-sync-token-2026'),
      false
    );

    const ping = await backend.testDriveSyncConnection();
    assert.equal(ping.fileExists, false);

    // Push Windows progress to Drive, verify pull & smart sync
    await backend.saveApiKeys({ freeKey: FAKE_FREE_KEY });
    const session = await backend.startTutorSession();
    await backend.sendTutorTurn({
      sessionUid: session.sessionUid,
      unitId: session.unit.id,
      text: 'I am ready to speak English.',
      turnNumberInSession: 1,
    });

    const syncRes = await backend.syncDriveNow();
    assert.equal(syncRes.result.direction, 'pushed');
    assert.ok(remoteJson);

    // summarizeSession should automatically push to Drive when autoSync=true
    const actionsBeforeSummary = driveActions.length;
    const sum = await backend.summarizeSession({
      sessionUid: session.sessionUid,
      unitId: session.unit.id,
      startedAtMs: Date.now() - 30_000,
    });
    assert.equal(sum.summarized, true);
    assert.equal(driveActions.slice(actionsBeforeSummary).includes('push'), true);

    assert.ok(backend.getDriveSyncScriptSource().includes('SYNC_TOKEN'));
    backend.dispose();
  });

  it('runs unit_review of mastered A0-01 at A0 level with 5-6 turn pacing even on a B1 profile', async () => {
    envSnapshot = clearProcessGeminiEnv();
    const dir = makeTempDir('etutor-review-');
    const db = new DesktopSqliteAdapter(path.join(dir, 'review.db'));
    openDbs.push(db);

    const keyStorage = createDesktopKeyStorageAdapter(
      path.join(dir, 'keys.enc.json'),
      createFakeDpapiCrypto()
    );
    const ttsCache = new DesktopTtsDiskCache(path.join(dir, 'tts'));

    const capturedSystemInstructions: string[] = [];
    const capturedUserContents: string[] = [];

    const fakeGemini: GeminiClientFactory = (): GeminiClientLike => ({
      models: {
        async generateContent(params) {
          capturedSystemInstructions.push(
            String(params.config?.systemInstruction ?? '')
          );
          capturedUserContents.push(JSON.stringify(params.contents));
          return {
            text: JSON.stringify({
              tutor_reply_en: 'Hi! Can you say hello and tell me your name?',
              tutor_reply_es_hint: '¡Hola! ¿Puedes saludar y decirme tu nombre?',
              transcription_user: 'Hello, my name is Luis.',
              has_errors: false,
              corrections: [],
              pronunciation_feedback: '',
              pronunciation_tip: null,
              uk_difference: null,
              connected_speech_tip: null,
              turn_8_mini_summary: null,
              session_chunks: null,
              chunks_used_correctly: [],
              roleplay_mission: null,
              drill_turn_passed: null,
              tutor_emotion: 'happy',
              unit_progress_delta: 0,
              unit_mastered: false,
              mini_challenge_score: 0,
              resolved_mistake_ids: [],
            }),
            usageMetadata: {
              promptTokenCount: 60,
              candidatesTokenCount: 30,
              totalTokenCount: 90,
            },
          };
        },
      },
    });

    const backend = new DesktopBackendService({
      db,
      keyStorage,
      ttsCache,
      clientFactory: fakeGemini,
      dbPath: path.join(dir, 'review.db'),
    });

    await backend.saveApiKeys({ freeKey: FAKE_FREE_KEY });
    await backend.evaluatePlacementSpeaking({
      placementState: {
        step: 7,
        currentBandIndex: 3,
        askedQuestionIds: [],
        answers: [],
        provisionalLevel: 'B1',
        phase: 'speaking',
      },
      promptsAndAnswers: [{ prompt: 'Test', textAnswer: 'I work in software.' }],
    });

    capturedSystemInstructions.length = 0;
    capturedUserContents.length = 0;

    const opened = await backend.startTutorSession({ reviewUnitId: 'A0-01' });
    assert.equal(opened.unit.id, 'A0-01');
    assert.equal(opened.unit.cefr_level, 'A0');
    assert.ok(capturedSystemInstructions[0].includes('"nivel_actual":"A0"'));
    assert.ok(
      capturedSystemInstructions[0].includes('"modo_practica":"unit_review"')
    );
    assert.ok(capturedSystemInstructions[0].includes('"challenge_mode":false'));

    await backend.sendTutorTurn({
      sessionUid: opened.sessionUid,
      unitId: 'A0-01',
      text: 'Hello, my name is Luis.',
      isReviewMode: true,
      reviewTurn: 2,
      turnNumberInSession: 2,
    });
    assert.ok(capturedSystemInstructions[1].includes('"current_turn":2'));
    assert.ok(capturedUserContents[1].includes('NO cierres aún el repaso'));
    backend.dispose();
  });

  it('runs interactive scenario roleplay (+25 XP on completion) and explainUserAnswer offline', async () => {
    envSnapshot = clearProcessGeminiEnv();
    const dir = makeTempDir('etutor-roleplay-');
    const db = new DesktopSqliteAdapter(path.join(dir, 'rp.db'));
    openDbs.push(db);

    const keyStorage = createDesktopKeyStorageAdapter(
      path.join(dir, 'keys.enc.json'),
      createFakeDpapiCrypto()
    );
    const ttsCache = new DesktopTtsDiskCache(path.join(dir, 'tts'));

    let step = 0;
    const fakeGemini: GeminiClientFactory = () => ({
      models: {
        generateContent: async () => {
          step += 1;
          if (step === 1) {
            return {
              text: JSON.stringify({
                bot_reply_en:
                  "Welcome! That vintage jacket hurts my soul to discount, so give me your best bargain!",
                bot_reply_es_hint:
                  '¡Bienvenido! Me duele en el alma rebajar esa chaqueta retro, ¡así que dame tu mejor oferta!',
                transcription_user: '',
                character_mood: 'playful',
                has_errors: false,
                word_corrections: [],
                corrections: [],
                vocab_highlights: [
                  { phrase: 'vintage', translation_es: 'retro' },
                  { phrase: 'bargain', translation_es: 'ganga' },
                ],
                mission_progress: 15,
                mission_completed: false,
                completion_feedback_es: null,
              }),
              usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 40, totalTokenCount: 90 },
            };
          }
          if (step === 2) {
            return {
              text: JSON.stringify({
                bot_reply_en: 'Alright, you win! Cash works for me—deal!',
                bot_reply_es_hint: 'Vale, ¡ganas tú! En efectivo me viene genial, ¡trato hecho!',
                transcription_user: 'I have cash, can you do a deal?',
                character_mood: 'laughing',
                has_errors: false,
                word_corrections: [],
                corrections: [],
                vocab_highlights: [{ phrase: 'Cash', translation_es: 'efectivo' }],
                mission_progress: 100,
                mission_completed: true,
                completion_feedback_es: '¡Excelente regateo con humor!',
              }),
              usageMetadata: { promptTokenCount: 60, candidatesTokenCount: 45, totalTokenCount: 105 },
            };
          }
          return {
            text: JSON.stringify({
              verdict_badge: 'natural',
              summary_es: 'Suena directa, educada y muy natural para negociar en un mercadillo.',
              natural_version_en: 'I have cash—could you cut me a deal?',
              breakdown: [
                {
                  phrase: 'can you do a deal',
                  better_way: 'could you cut me a deal',
                  reason_es: '"cut me a deal" es una expresión muy idiomática para regatear.',
                },
              ],
              tip_es: 'Combina "I have cash" con "cut me a deal" para sonar como nativo.',
            }),
            usageMetadata: { promptTokenCount: 45, candidatesTokenCount: 35, totalTokenCount: 80 },
          };
        },
      },
    });

    const backend = new DesktopBackendService({
      db,
      keyStorage,
      ttsCache,
      clientFactory: fakeGemini,
      dbPath: path.join(dir, 'rp.db'),
    });

    await backend.saveApiKeys({ freeKey: FAKE_FREE_KEY });
    const start = await backend.startScenarioRoleplay('flea_market');
    assert.equal(start.scenario.character.name, 'Lin');
    assert.equal(start.response.character_mood, 'playful');

    const turn = await backend.sendScenarioRoleplayTurn({
      scenarioId: 'flea_market',
      history: [{ role: 'bot', text: start.response.bot_reply_en }],
      turnNumber: 2,
      text: 'I have cash, can you do a deal?',
      awardXp: true,
    });
    assert.equal(turn.xpAwarded, 25);
    assert.equal(turn.bootstrap.profile.xp, 25);
    assert.equal(turn.response.mission_completed, true);

    const explained = await backend.explainUserAnswer({
      userMessageEn: 'I have cash, can you do a deal?',
      previousBotMessageEn: start.response.bot_reply_en,
      contextLabel: 'Roleplay mercadillo con Lin',
    });
    assert.equal(explained.data.verdict_badge, 'natural');

    const persisted = await backend.saveRoleplaySession({
      scenarioId: 'flea_market',
      messages: [
        {
          id: 'rp-1',
          role: 'bot',
          textEn: start.response.bot_reply_en,
          mood: 'playful',
          revealedText: true,
          revealedTranslation: false,
          corrections: [],
        },
        {
          id: 'rp-2',
          role: 'user',
          textEn: 'I have cash, can you do a deal?',
          revealedText: true,
          revealedTranslation: false,
          corrections: [],
          explanation: explained.data,
        },
      ],
      turnNumber: 2,
      progressPct: 100,
      completed: true,
      completedFeedback: turn.response.completion_feedback_es ?? null,
      xpAwardedTotal: 25,
    });
    assert.equal(persisted.completed, true);

    const list = await backend.listRoleplaySessions();
    assert.equal(list.length, 1);
    assert.equal(list[0].scenarioId, 'flea_market');
    assert.equal(list[0].messages[1].explanation?.verdict_badge, 'natural');

    await backend.deleteRoleplaySession('flea_market');
    assert.equal((await backend.listRoleplaySessions()).length, 0);

    backend.dispose();
  });

  it('tracks mini-story progress, awards +20 XP once on completion, evaluates reflection, and resets on Repasar', async () => {
    envSnapshot = clearProcessGeminiEnv();
    const dir = makeTempDir('tutor-win-stories-');
    const db = new DesktopSqliteAdapter(path.join(dir, 'stories.db'));
    openDbs.push(db);

    const keyStorage = createDesktopKeyStorageAdapter(
      path.join(dir, 'keys.enc.json'),
      createFakeDpapiCrypto()
    );
    const ttsCache = new DesktopTtsDiskCache(path.join(dir, 'tts'));

    const fakeGemini: GeminiClientFactory = () => ({
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            transcription_user: 'That suitcase twist made me laugh!',
            reply_en:
              'Right? Two strangers arguing over twenty rubber ducks is unforgettable!',
            reply_es:
              '¿Verdad? ¡Dos desconocidos discutiendo por veinte patitos de goma es inolvidable!',
            word_corrections: [],
            corrections: [],
            vocab_highlights: [
              { phrase: 'unforgettable', translation_es: 'inolvidable' },
            ],
          }),
          usageMetadata: { promptTokenCount: 55, candidatesTokenCount: 30, totalTokenCount: 85 },
        }),
      },
    });

    const backend = new DesktopBackendService({
      db,
      keyStorage,
      ttsCache,
      clientFactory: fakeGemini,
      dbPath: path.join(dir, 'stories.db'),
    });

    await backend.saveApiKeys({ freeKey: FAKE_FREE_KEY });

    const saved = await backend.saveStoryProgress({
      storyId: 'wrong_suitcase',
      currentStep: 4,
      completed: false,
      correctAnswers: 1,
      totalQuestions: 2,
      xpAwarded: 0,
    });
    assert.equal(saved.currentStep, 4);

    const firstComplete = await backend.completeStory({
      storyId: 'wrong_suitcase',
      totalSteps: 10,
      correctAnswers: 2,
      totalQuestions: 2,
      xpReward: 20,
    });
    assert.equal(firstComplete.xpAwarded, 20);
    assert.equal(firstComplete.bootstrap.profile.xp, 20);

    const duplicateComplete = await backend.completeStory({
      storyId: 'wrong_suitcase',
      totalSteps: 10,
      correctAnswers: 2,
      totalQuestions: 2,
      xpReward: 20,
    });
    assert.equal(duplicateComplete.xpAwarded, 0);
    assert.equal(duplicateComplete.bootstrap.profile.xp, 20);

    const reflection = await backend.evaluateStoryReflection({
      storyId: 'wrong_suitcase',
      text: 'That suitcase twist made me laugh!',
    });
    assert.equal(reflection.response.vocab_highlights[0].phrase, 'unforgettable');

    await backend.deleteStoryProgress('wrong_suitcase');
    assert.equal((await backend.listStoryProgress()).length, 0);

    backend.dispose();
  });

  it('defaults app_theme to oscuro and persists claro across SQLite close and reopen', async () => {
    envSnapshot = clearProcessGeminiEnv();
    const dir = makeTempDir('tutor-win-theme-');
    const dbFile = path.join(dir, 'theme.db');
    const keyStorage = createDesktopKeyStorageAdapter(
      path.join(dir, 'keys.enc.json'),
      createFakeDpapiCrypto()
    );
    const ttsCache = new DesktopTtsDiskCache(path.join(dir, 'tts'));

    const db1 = new DesktopSqliteAdapter(dbFile);
    openDbs.push(db1);
    const backend1 = new DesktopBackendService({
      db: db1,
      keyStorage,
      ttsCache,
      dbPath: dbFile,
    });

    const initial = await backend1.getBootstrapState();
    assert.equal(initial.profile.app_theme, 'oscuro');

    const updated = await backend1.updateProfile({ app_theme: 'claro' });
    assert.equal(updated.profile.app_theme, 'claro');

    backend1.dispose();
    db1.close();

    const db2 = new DesktopSqliteAdapter(dbFile);
    openDbs.push(db2);
    const backend2 = new DesktopBackendService({
      db: db2,
      keyStorage,
      ttsCache,
      dbPath: dbFile,
    });

    const reopened = await backend2.getBootstrapState();
    assert.equal(reopened.profile.app_theme, 'claro');

    backend2.dispose();
  });

  it('supports V11 daily plan, goal/subtitle settings, pronunciation practice, custom roleplays, and actionable session summaries', async () => {
    envSnapshot = clearProcessGeminiEnv();
    const dir = makeTempDir('tutor-win-v11-');
    const db = new DesktopSqliteAdapter(path.join(dir, 'v11.db'));
    openDbs.push(db);
    const keyStorage = createDesktopKeyStorageAdapter(
      path.join(dir, 'keys.enc.json'),
      createFakeDpapiCrypto()
    );
    const ttsCache = new DesktopTtsDiskCache(path.join(dir, 'tts'));

    let callIndex = 0;
    const fakeGemini: GeminiClientFactory = () => ({
      models: {
        generateContent: async () => {
          callIndex += 1;
          if (callIndex === 1) {
            // createCustomRoleplay
            return {
              text: JSON.stringify({
                title_es: 'Reunión de proyecto en Boston',
                subtitle_es: 'Presenta tu avance trimestral ante tu manager.',
                user_goal_es: 'Explicar dos logros y pedir una fecha de entrega realista.',
                opening_context_en:
                  'You sit down with your team lead at a sunlit Boston office to review Q4 milestones.',
                character_name: 'Claire',
                character_gender: 'F',
                role_title_es: 'Líder de equipo',
                tagline_es: 'Directa, práctica y abierta a soluciones',
                humor_style_es: 'Comentarios ligeros sobre el café de la oficina.',
                personality_prompt_en:
                  'You are Claire, a pragmatic Boston engineering manager reviewing Q4 deliverables.',
                key_vocab: [
                  { word: 'milestone', translation_es: 'hito' },
                  { word: 'realistic deadline', translation_es: 'plazo realista' },
                  { word: 'on track', translation_es: 'en buen camino' },
                  { word: 'push back', translation_es: 'posponer' },
                ],
              }),
              usageMetadata: { promptTokenCount: 55, candidatesTokenCount: 45, totalTokenCount: 100 },
            };
          }
          if (callIndex === 2) {
            // startScenarioRoleplay on the custom scenario
            return {
              text: JSON.stringify({
                bot_reply_en:
                  'Grab a coffee and tell me: how are our Q4 milestones looking today?',
                bot_reply_es_hint:
                  'Tómate un café y dime: ¿cómo ves nuestros hitos del cuarto trimestre hoy?',
                transcription_user: '',
                character_mood: 'happy',
                has_errors: false,
                word_corrections: [],
                corrections: [],
                vocab_highlights: [{ phrase: 'milestones', translation_es: 'hitos' }],
                mission_progress: 20,
                mission_completed: false,
                completion_feedback_es: null,
              }),
              usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 35, totalTokenCount: 85 },
            };
          }
          if (callIndex === 3) {
            // sendScenarioRoleplayTurn
            return {
              text: JSON.stringify({
                bot_reply_en: 'Good plan—we can extend the QA deadline to Friday.',
                bot_reply_es_hint: 'Buen plan: podemos ampliar el plazo de QA al viernes.',
                transcription_user: 'API tests are on track, need a realistic deadline.',
                character_mood: 'proud',
                has_errors: false,
                word_corrections: [],
                corrections: [],
                vocab_highlights: [{ phrase: 'deadline', translation_es: 'plazo' }],
                mission_progress: 100,
                mission_completed: true,
                completion_feedback_es: 'Negociación clara y profesional.',
              }),
              usageMetadata: { promptTokenCount: 55, candidatesTokenCount: 35, totalTokenCount: 90 },
            };
          }
          // summarizeSession
          return {
            text: JSON.stringify({
              summary_text: 'Practicaste inglés profesional orientado a entrevistas y reuniones.',
              understood_well: 'on track',
              pending_topics: 'deadline negotiation',
              strengths_es: ['Mantuviste frases directas y naturales en trabajo.'],
              improvements_es: ['Añadir conectores como "however" al negociar plazos.'],
              review_items: [
                { item: 'realistic deadline', reason_es: 'Útil para negociar fechas.' },
              ],
              next_session_recommendation_es:
                'Repite 2 frases de seguimiento profesional mañana.',
            }),
            usageMetadata: { promptTokenCount: 45, candidatesTokenCount: 35, totalTokenCount: 80 },
          };
        },
      },
    });

    const backend = new DesktopBackendService({
      db,
      keyStorage,
      ttsCache,
      clientFactory: fakeGemini,
      dbPath: path.join(dir, 'v11.db'),
    });
    await backend.saveApiKeys({ freeKey: FAKE_FREE_KEY });

    const boot1 = await backend.updateProfile({
      cefr_level: 'B1',
      learning_goal: 'professional',
      subtitles_enabled: false,
    });
    assert.equal(boot1.profile.learning_goal, 'professional');
    assert.equal(boot1.profile.subtitles_enabled, false);
    assert.equal(boot1.dailyPlan.steps.length, 4);

    const firstStepId = boot1.dailyPlan.steps[0].id;
    const bootToggled = await backend.toggleDailyPlanStep({
      dayKey: boot1.dailyPlan.dayKey,
      stepId: firstStepId,
    });
    assert.equal(bootToggled.dailyPlan.steps[0].completed, true);

    const pronBefore = await backend.listPronunciationData();
    assert.ok(pronBefore.exercises.length >= 1);
    const pronSaved = await backend.recordPronunciationPractice({
      unitId: boot1.currentUnit?.id ?? null,
      targetText: pronBefore.exercises[0].targetText,
      patternLabelEs: pronBefore.exercises[0].patternLabelEs,
      passed: true,
      usedAiEval: false,
      feedbackEs: 'Buen ritmo y claridad.',
    });
    assert.equal(pronSaved.record.passed, true);
    assert.equal(pronSaved.bootstrap.profile.xp, 5);

    const customCreated = await backend.createCustomRoleplay({
      contextEs: 'Revisión trimestral de proyecto con manager en Boston.',
      userGoalEs: 'Pedir dos días más para pruebas QA.',
      interlocutorEs: 'Engineering manager directa',
      cefrHint: 'B1',
      accent: 'en-US',
      tone: 'profesional',
      category: 'Trabajo',
    });
    assert.equal(customCreated.scenario.isCustom, true);

    const rpStart = await backend.startScenarioRoleplay(customCreated.scenario.id);
    assert.equal(rpStart.scenario.id, customCreated.scenario.id);
    const rpTurn = await backend.sendScenarioRoleplayTurn({
      scenarioId: customCreated.scenario.id,
      history: [{ role: 'bot', text: rpStart.response.bot_reply_en }],
      turnNumber: 2,
      text: 'API tests are on track, need a realistic deadline.',
      awardXp: false,
    });
    assert.equal(rpTurn.response.mission_completed, true);

    await backend.deleteCustomRoleplay(customCreated.scenario.id);
    assert.equal((await backend.listCustomRoleplays()).length, 0);

    await appendActiveTurn(db, {
      sessionUid: 'sess-win-1',
      role: 'user',
      textContent: 'I have finish the report yesterday.',
      correctionsJson: JSON.stringify([
        { original: 'I have finish', corrected: 'I finished', explanation_es: 'Pasado simple.' },
      ]),
    });
    await appendActiveTurn(db, {
      sessionUid: 'sess-win-1',
      role: 'tutor',
      textContent: 'Nice effort! Say "I finished the report yesterday."',
    });

    const summaryOutcome = await backend.summarizeSession({
      sessionUid: 'sess-win-1',
      unitId: boot1.currentUnit?.id ?? null,
      startedAtMs: Date.now() - 90_000,
    });
    assert.equal(summaryOutcome.summarized, true);
    assert.equal(summaryOutcome.actionable?.factual_stats.turns_count, 2);
    assert.equal(summaryOutcome.actionable?.factual_stats.mistakes_logged_count, 1);

    await appendActiveTurn(db, {
      sessionUid: 'sess-win-local',
      role: 'user',
      textContent: 'See you tomorrow!',
    });
    await appendActiveTurn(db, {
      sessionUid: 'sess-win-local',
      role: 'tutor',
      textContent: 'See you tomorrow! Keep practicing.',
    });
    const localOutcome = await backend.saveLocalSessionSummary({
      sessionUid: 'sess-win-local',
      unitId: boot1.currentUnit?.id ?? null,
      startedAtMs: Date.now() - 60_000,
    });
    assert.equal(localOutcome.summarized, true);
    assert.equal(localOutcome.actionable?.source, 'local');

    backend.dispose();
  });

  it('handles audio_unintelligible=true in DesktopBackendService.sendTutorTurn without logging fake turns or advancing progress', async () => {
    envSnapshot = clearProcessGeminiEnv();
    const dir = makeTempDir('tutor-win-silent-');
    const db = new DesktopSqliteAdapter(path.join(dir, 'silent.db'));
    openDbs.push(db);
    const keyStorage = createDesktopKeyStorageAdapter(
      path.join(dir, 'keys.enc.json'),
      createFakeDpapiCrypto()
    );
    const ttsCache = new DesktopTtsDiskCache(path.join(dir, 'tts'));

    const fakeGemini: GeminiClientFactory = () => ({
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            tutor_reply_en: "I didn't catch any audio. Please try speaking again!",
            tutor_reply_es_hint:
              'No escuché ningún audio. ¡Intenta hablar de nuevo!',
            transcription_user: '',
            audio_unintelligible: true,
            has_errors: false,
            corrected_full_sentence_en: null,
            corrections: [],
            pronunciation_feedback: '',
            drill_turn_passed: true,
            unit_progress_delta: 20,
            unit_mastered: true,
            mini_challenge_score: 90,
            resolved_mistake_ids: [],
          }),
          usageMetadata: { promptTokenCount: 80, candidatesTokenCount: 30 },
        }),
      },
    });

    const backend = new DesktopBackendService({
      db,
      keyStorage,
      ttsCache,
      dbPath: path.join(dir, 'silent.db'),
      clientFactory: fakeGemini,
    });

    await backend.saveApiKeys({ freeKey: FAKE_FREE_KEY });
    const boot = await backend.getBootstrapState();
    const unitId = boot.currentUnit?.id ?? 'A0-01';
    const initialScore = boot.currentUnit?.mastery_score ?? 0;

    const silentResult = await backend.sendTutorTurn({
      sessionUid: 'sess-win-silent',
      unitId,
      audio: {
        base64: 'QUFBQUFBQUFBQUFBQUFB',
        mimeType: 'audio/webm',
        durationMs: 1200,
      },
      turnNumberInSession: 1,
    });

    assert.equal(silentResult.audioUnintelligible, true);
    assert.equal(silentResult.finalUserText, NO_AUDIO_LABEL_ES);
    assert.equal(silentResult.drillPassed, false);
    assert.equal(silentResult.progressOutcome.previousScore, initialScore);
    assert.equal(silentResult.progressOutcome.newScore, initialScore);
    assert.equal(silentResult.userHistoryEntry, null);
    assert.equal(silentResult.tutorHistoryEntry, null);
    assert.equal(await countActiveTurns(db, 'sess-win-silent'), 0);

    backend.dispose();
  });
});
