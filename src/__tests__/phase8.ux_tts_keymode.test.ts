import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import type { Voice } from 'expo-speech';
import {
  resetStoredApiKeysMemoryForTests,
  saveStoredApiKeys,
  type SecureKeyStorageAdapter,
} from '../config/apiKeyStore';
import { getEnvStatus, getGeminiKeys } from '../config/env';
import { getProfile, updateProfileSettings } from '../db/repositories/profileRepo';
import {
  applyMigrations,
  MIGRATION_V2_SQL,
  MIGRATION_V3_SQL,
  MIGRATION_V4_USAGE_LOG_SQL,
  SCHEMA_V1_SQL,
  SCHEMA_VERSION,
} from '../db/schema';
import { seedDatabase } from '../db/seed';
import { validateCurriculum } from '../domain/curriculumSchema';
import { TUTOR_TURN_RESPONSE_SCHEMA } from '../domain/tutorSchemas';
import { bytesToBase64, wrapPcm16ToWav } from '../services/audioUtils';
import {
  exportDatabaseBackup,
  importDatabaseBackup,
} from '../services/backupService';
import {
  createGeminiService,
  resetFreeKeyCooldownForTests,
  type GeminiClientLike,
  type InteractionTtsResponseLike,
} from '../services/geminiService';
import {
  buildContextPacketFromDb,
  buildTutorSystemInstruction,
} from '../services/promptBuilder';
import {
  clearTtsAudioCache,
  configureTtsDependencies,
  resetTtsDependencies,
  selectBestLocalEnglishVoice,
  speakTutorText,
  type AudioPlayerLike,
} from '../services/ttsService';
import { NodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

function loadRealCurriculum() {
  const filePath = path.resolve(process.cwd(), 'curriculum_a0_c2.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return validateCurriculum(raw);
}

function createMemoryStorage(): SecureKeyStorageAdapter {
  const backing = new Map<string, string>();
  return {
    getItemAsync: async (key) => backing.get(key) ?? null,
    setItemAsync: async (key, value) => {
      backing.set(key, value);
    },
    deleteItemAsync: async (key) => {
      backing.delete(key);
    },
  };
}

describe('Phase 8 — Key modes, Paid-only/429 cooldown, persistent TTS disk cache, BookFusion ranking & full Spanish translations (100% offline mocks)', () => {
  const openDbs: NodeSqliteAdapter[] = [];
  const prevEnv = {
    free: process.env.GEMINI_API_KEY_FREE,
    paid: process.env.GEMINI_API_KEY_PAID,
    expFree: process.env.EXPO_PUBLIC_GEMINI_API_KEY_FREE,
    expPaid: process.env.EXPO_PUBLIC_GEMINI_API_KEY_PAID,
  };

  function createDb(): NodeSqliteAdapter {
    const db = new NodeSqliteAdapter(':memory:');
    openDbs.push(db);
    return db;
  }

  afterEach(() => {
    resetFreeKeyCooldownForTests();
    resetStoredApiKeysMemoryForTests();
    resetTtsDependencies();
    clearTtsAudioCache();

    if (prevEnv.free === undefined) delete process.env.GEMINI_API_KEY_FREE;
    else process.env.GEMINI_API_KEY_FREE = prevEnv.free;
    if (prevEnv.paid === undefined) delete process.env.GEMINI_API_KEY_PAID;
    else process.env.GEMINI_API_KEY_PAID = prevEnv.paid;
    if (prevEnv.expFree === undefined) delete process.env.EXPO_PUBLIC_GEMINI_API_KEY_FREE;
    else process.env.EXPO_PUBLIC_GEMINI_API_KEY_FREE = prevEnv.expFree;
    if (prevEnv.expPaid === undefined) delete process.env.EXPO_PUBLIC_GEMINI_API_KEY_PAID;
    else process.env.EXPO_PUBLIC_GEMINI_API_KEY_PAID = prevEnv.expPaid;

    while (openDbs.length > 0) {
      openDbs.pop()?.close();
    }
  });

  it('upgrades SQLite V5->V6 cleanly, defaults to local_speech/free_first/allow_paid_tts=false, and round-trips V6 backups', async () => {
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
      '2026-11-29T10:00:00.000Z',
    ]);
    await db.execAsync(MIGRATION_V2_SQL);
    await db.runAsync('INSERT INTO schema_migrations (version, applied_at) VALUES (2, ?)', [
      '2026-11-29T11:00:00.000Z',
    ]);
    await db.execAsync(MIGRATION_V3_SQL);
    await db.runAsync('INSERT INTO schema_migrations (version, applied_at) VALUES (3, ?)', [
      '2026-11-29T12:00:00.000Z',
    ]);
    await db.execAsync(
      "ALTER TABLE user_profile ADD COLUMN tts_engine TEXT NOT NULL DEFAULT 'gemini_tts' CHECK (tts_engine IN ('gemini_tts', 'local_speech'));"
    );
    await db.execAsync(
      "ALTER TABLE user_profile ADD COLUMN gemini_tts_voice TEXT NOT NULL DEFAULT 'Kore';"
    );
    await db.execAsync(MIGRATION_V4_USAGE_LOG_SQL);
    await db.runAsync('INSERT INTO schema_migrations (version, applied_at) VALUES (4, ?)', [
      '2026-11-30T00:00:00.000Z',
    ]);
    await db.execAsync(
      'ALTER TABLE user_profile ADD COLUMN avatar_enabled INTEGER NOT NULL DEFAULT 1 CHECK (avatar_enabled IN (0, 1));'
    );
    await db.execAsync(
      "ALTER TABLE user_profile ADD COLUMN avatar_style TEXT NOT NULL DEFAULT 'alex' CHECK (avatar_style IN ('alex', 'maya', 'nova'));"
    );
    await db.runAsync('INSERT INTO schema_migrations (version, applied_at) VALUES (5, ?)', [
      '2026-11-30T01:00:00.000Z',
    ]);

    await seedDatabase(db, loadRealCurriculum());
    await db.runAsync(
      "UPDATE user_profile SET tts_engine = 'gemini_tts', xp = 410 WHERE id = 1"
    );

    await applyMigrations(db);
    assert.ok(SCHEMA_VERSION >= 6);

    const upgraded = await getProfile(db);
    assert.equal(upgraded.xp, 410);
    assert.equal(upgraded.tts_engine, 'local_speech');
    assert.equal(upgraded.api_key_mode, 'free_first');
    assert.equal(upgraded.allow_paid_tts, false);

    const modified = await updateProfileSettings(db, {
      api_key_mode: 'paid_only',
      allow_paid_tts: true,
    });
    assert.equal(modified.api_key_mode, 'paid_only');
    assert.equal(modified.allow_paid_tts, true);

    const exported = await exportDatabaseBackup(db);
    const db2 = createDb();
    await applyMigrations(db2);
    await importDatabaseBackup(db2, exported.json);

    const restored = await getProfile(db2);
    assert.equal(restored.api_key_mode, 'paid_only');
    assert.equal(restored.allow_paid_tts, true);
    assert.equal(restored.tts_engine, 'local_speech');
  });

  it('supports Paid-only config, paid_only direct routing, and free_only mode without cross-tier leakage', async () => {
    delete process.env.GEMINI_API_KEY_FREE;
    delete process.env.GEMINI_API_KEY_PAID;
    delete process.env.EXPO_PUBLIC_GEMINI_API_KEY_FREE;
    delete process.env.EXPO_PUBLIC_GEMINI_API_KEY_PAID;

    const storage = createMemoryStorage();
    await saveStoredApiKeys(
      { paidKey: 'AIzaPaidOnlyDeviceKey1234567890' },
      storage
    );

    const envStatus = getEnvStatus();
    assert.equal(envStatus.configured, true);
    assert.equal(envStatus.free.configured, false);
    assert.equal(envStatus.paid.configured, true);
    assert.equal(envStatus.maskedKey, 'AIza...7890');

    const keys = getGeminiKeys();
    assert.equal(keys.freeKey, null);
    assert.equal(keys.paidKey, 'AIzaPaidOnlyDeviceKey1234567890');

    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());
    const packet = await buildContextPacketFromDb(db);

    const calls: string[] = [];
    const okPayload = JSON.stringify({
      tutor_reply_en: 'Hello! How are things going today?',
      tutor_reply_es_hint: '¡Hola! ¿Cómo van las cosas hoy?',
      transcription_user: '',
      has_errors: false,
      corrections: [],
      pronunciation_feedback: '',
      unit_progress_delta: 0,
      unit_mastered: false,
      mini_challenge_score: 0,
      resolved_mistake_ids: [],
    });

    // 1. Both keys present + paid_only skips Free completely
    const paidOnlySvc = createGeminiService({
      db,
      keyMode: 'paid_only',
      keysProvider: () => ({
        freeKey: 'AQ.FreeUnusedKey12345678901234',
        paidKey: 'AIzaPaidDirectKey123456789012',
      }),
      clientFactory: (apiKey): GeminiClientLike => ({
        models: {
          generateContent: async () => {
            calls.push(apiKey);
            return { text: okPayload, usageMetadata: { totalTokenCount: 100 } };
          },
        },
      }),
    });

    const paidRes = await paidOnlySvc.generateGreeting(packet);
    assert.equal(paidRes.keyTier, 'paid');
    assert.deepEqual(calls, ['AIzaPaidDirectKey123456789012']);

    // 2. free_only never touches Paid even on 429
    const freeOnlyCalls: string[] = [];
    const freeOnlySvc = createGeminiService({
      db,
      keyMode: 'free_only',
      keysProvider: () => ({
        freeKey: 'AQ.FreeOnlyKey1234567890123456',
        paidKey: 'AIzaPaidShouldStayUntouched12',
      }),
      clientFactory: (apiKey): GeminiClientLike => ({
        models: {
          generateContent: async () => {
            freeOnlyCalls.push(apiKey);
            throw { status: 429, message: 'RESOURCE_EXHAUSTED' };
          },
        },
      }),
    });

    await assert.rejects(() => freeOnlySvc.generateGreeting(packet));
    assert.deepEqual(freeOnlyCalls, ['AQ.FreeOnlyKey1234567890123456']);
  });

  it('activates a 10-minute Free 429 cooldown in free_first so subsequent calls jump directly to Paid with 0 Free delay', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());
    const packet = await buildContextPacketFromDb(db);

    const usedKeys: string[] = [];
    const okPayload = JSON.stringify({
      tutor_reply_en: 'Nice work!',
      tutor_reply_es_hint: '¡Buen trabajo!',
      transcription_user: '',
      has_errors: false,
      corrections: [],
      pronunciation_feedback: '',
      unit_progress_delta: 0,
      unit_mastered: false,
      mini_challenge_score: 0,
      resolved_mistake_ids: [],
    });

    const service = createGeminiService({
      db,
      keyMode: 'free_first',
      free429CooldownMs: 60_000,
      keysProvider: () => ({
        freeKey: 'AQ.CooldownFreeKey1234567890',
        paidKey: 'AIzaCooldownPaidKey1234567890',
      }),
      clientFactory: (apiKey): GeminiClientLike => ({
        models: {
          generateContent: async () => {
            usedKeys.push(apiKey);
            if (apiKey.startsWith('AQ.')) {
              throw { status: 429, message: 'RESOURCE_EXHAUSTED' };
            }
            return { text: okPayload, usageMetadata: { totalTokenCount: 80 } };
          },
        },
      }),
    });

    // First call tries Free -> 429 -> Paid (2 calls total)
    const first = await service.generateGreeting(packet);
    assert.equal(first.keyTier, 'paid');
    assert.deepEqual(usedKeys, [
      'AQ.CooldownFreeKey1234567890',
      'AIzaCooldownPaidKey1234567890',
    ]);

    // Second call skips Free completely and calls Paid directly (3 calls total)
    const second = await service.generateGreeting(packet);
    assert.equal(second.keyTier, 'paid');
    assert.deepEqual(usedKeys, [
      'AQ.CooldownFreeKey1234567890',
      'AIzaCooldownPaidKey1234567890',
      'AIzaCooldownPaidKey1234567890',
    ]);
  });

  it('blocks Paid TTS when allowPaidTts=false, reuses persistent disk WAV cache after memory reset, and prioritizes BookFusion voices', async () => {
    const sampleWavBase64 = bytesToBase64(
      wrapPcm16ToWav(new Uint8Array(4800), 24000, 1)
    );
    const writtenFiles = new Map<string, string>();
    const speechSpoken: string[] = [];
    const paidTtsAttempted: string[] = [];
    let synthCount = 0;

    configureTtsDependencies({
      getSpeechModule: () => ({
        speak: (text) => {
          speechSpoken.push(text);
        },
        stop: async () => {},
        getAvailableVoicesAsync: async () => [],
      }),
      setPlaybackAudioMode: async () => {},
      createAudioPlayer: () => {
        const player: AudioPlayerLike = {
          shouldCorrectPitch: true,
          replace: () => {},
          seekTo: async () => {},
          setPlaybackRate: () => {},
          play: () => {},
          pause: () => {},
          remove: () => {},
          addListener: () => ({ remove: () => {} }),
        };
        return player;
      },
      cacheStorage: {
        getFileUriForKey: (fileKey) => `mock-cache://${fileKey}.wav`,
        writeWavBase64: async (fileKey, base64) => {
          const uri = `mock-cache://${fileKey}.wav`;
          writtenFiles.set(uri, base64);
          return uri;
        },
        exists: (uri) => writtenFiles.has(uri),
        deleteFile: (uri) => {
          writtenFiles.delete(uri);
        },
      },
    });

    // 1. allowPaidTts=false blocks Paid fallback on 429 and falls back to 0 EUR local speech
    const blockedPaidTtsService = createGeminiService({
      allowPaidTts: false,
      keysProvider: () => ({
        freeKey: 'AQ.TtsFreeKey123456789012345',
        paidKey: 'AIzaTtsPaidBlocked1234567890',
      }),
      clientFactory: (apiKey): GeminiClientLike => ({
        models: {
          generateContent: async () => ({ text: '{}', usageMetadata: {} }),
        },
        interactions: {
          create: async (): Promise<InteractionTtsResponseLike> => {
            paidTtsAttempted.push(apiKey);
            throw { status: 429, message: 'RESOURCE_EXHAUSTED' };
          },
        },
      }),
    });

    const blockedInfo = await speakTutorText('Do not spend paid TTS credits.', {
      rate: 1.0,
      language: 'en-US',
      engine: 'gemini_tts',
      geminiVoice: 'Kore',
      geminiService: blockedPaidTtsService,
    });
    assert.equal(blockedInfo.engine, 'local_speech');
    assert.deepEqual(paidTtsAttempted, ['AQ.TtsFreeKey123456789012345']);
    assert.deepEqual(speechSpoken, ['Do not spend paid TTS credits.']);

    // 2. Persistent disk WAV cache avoids API calls even after wiping in-memory Map (simulated app restart)
    resetFreeKeyCooldownForTests();
    const synthGemini = createGeminiService({
      allowPaidTts: true,
      keysProvider: () => ({
        freeKey: 'AQ.TtsDiskCacheFreeKey123456',
        paidKey: null,
      }),
      clientFactory: (): GeminiClientLike => ({
        models: {
          generateContent: async () => ({ text: '{}', usageMetadata: {} }),
        },
        interactions: {
          create: async (): Promise<InteractionTtsResponseLike> => {
            synthCount += 1;
            return {
              output_audio: { data: sampleWavBase64, mime_type: 'audio/wav' },
              usage: { total_input_tokens: 10, total_output_tokens: 40, total_tokens: 50 },
            };
          },
        },
      }),
    });

    const firstPlay = await speakTutorText('Saved on disk forever.', {
      rate: 1.0,
      language: 'en-US',
      engine: 'gemini_tts',
      geminiVoice: 'Kore',
      geminiService: synthGemini,
    });
    assert.equal(firstPlay.engine, 'gemini_tts');
    assert.equal(firstPlay.cached, false);
    assert.equal(synthCount, 1);

    // Wipe only in-memory Map (leaving disk backing intact!)
    // Use deleteFile no-op to simulate app restart preserving disk files while clearing RAM Map
    configureTtsDependencies({
      setPlaybackAudioMode: async () => {},
      createAudioPlayer: () => ({
        shouldCorrectPitch: true,
        replace: () => {},
        seekTo: async () => {},
        setPlaybackRate: () => {},
        play: () => {},
        pause: () => {},
        remove: () => {},
        addListener: () => ({ remove: () => {} }),
      }),
      cacheStorage: {
        getFileUriForKey: (fileKey) => `mock-cache://${fileKey}.wav`,
        writeWavBase64: async (fileKey, base64) => {
          const uri = `mock-cache://${fileKey}.wav`;
          writtenFiles.set(uri, base64);
          return uri;
        },
        exists: (uri) => writtenFiles.has(uri),
        deleteFile: () => {},
      },
    });
    clearTtsAudioCache();

    const diskRehydratedPlay = await speakTutorText('Saved on disk forever.', {
      rate: 1.0,
      language: 'en-US',
      engine: 'gemini_tts',
      geminiVoice: 'Kore',
      geminiService: synthGemini,
    });
    assert.equal(diskRehydratedPlay.engine, 'gemini_tts');
    assert.equal(diskRehydratedPlay.cached, true);
    assert.equal(synthCount, 1);

    // 3. BookFusion / Kokoro / Sherpa local voice ranking boost
    const voices: Voice[] = [
      {
        identifier: 'en-us-basic-network',
        name: 'Basic Network',
        language: 'en-US',
        quality: 'Default' as Voice['quality'],
      },
      {
        identifier: 'com.bookfusion.voice.kokoro.en-us',
        name: 'BookFusion Kokoro American',
        language: 'en-US',
        quality: 'Enhanced' as Voice['quality'],
      },
    ];
    const picked = selectBestLocalEnglishVoice(voices, 'en-US');
    assert.equal(picked?.identifier, 'com.bookfusion.voice.kokoro.en-us');
  });

  it('requires complete Spanish translations of every sentence in schema and promptBuilder', async () => {
    const schemaDesc =
      TUTOR_TURN_RESPONSE_SCHEMA.properties?.tutor_reply_es_hint?.description ?? '';
    assert.ok(schemaDesc.includes('EVERY sentence'));
    assert.ok(schemaDesc.includes('Never summarize'));

    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());
    const packet = await buildContextPacketFromDb(db);
    const sysPrompt = buildTutorSystemInstruction(packet);
    assert.ok(sysPrompt.includes('traducción completa y fiel al español de TODAS las frases'));
  });
});
