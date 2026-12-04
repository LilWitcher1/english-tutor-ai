import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import {
  clearStoredApiKeys,
  hydrateStoredApiKeys,
  resetStoredApiKeysMemoryForTests,
  saveStoredApiKeys,
  SECURE_STORE_FREE_KEY,
  SECURE_STORE_PAID_KEY,
  subscribeApiKeyChanges,
  type SecureKeyStorageAdapter,
  type StoredApiKeys,
} from '../config/apiKeyStore';
import { getEnvStatus, getGeminiKeys } from '../config/env';
import { applyMigrations } from '../db/schema';
import { seedDatabase } from '../db/seed';
import { validateCurriculum } from '../domain/curriculumSchema';
import { buildContextPacketFromDb } from '../services/promptBuilder';
import {
  createGeminiService,
  type GeminiClientLike,
} from '../services/geminiService';
import { NodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

function createMemorySecureStorage(
  initial: Record<string, string> = {}
): {
  adapter: SecureKeyStorageAdapter;
  backing: Map<string, string>;
} {
  const backing = new Map<string, string>(Object.entries(initial));
  const adapter: SecureKeyStorageAdapter = {
    getItemAsync: async (key) => backing.get(key) ?? null,
    setItemAsync: async (key, value) => {
      backing.set(key, value);
    },
    deleteItemAsync: async (key) => {
      backing.delete(key);
    },
  };
  return { adapter, backing };
}

function loadRealCurriculum() {
  const filePath = path.resolve(process.cwd(), 'curriculum_a0_c2.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return validateCurriculum(raw);
}

describe('Phase 7 — BYOK SecureStore API keys & clean share APK env resolution (100% offline mocks)', () => {
  const openDbs: NodeSqliteAdapter[] = [];
  const prevEnv = {
    free: process.env.GEMINI_API_KEY_FREE,
    paid: process.env.GEMINI_API_KEY_PAID,
    expFree: process.env.EXPO_PUBLIC_GEMINI_API_KEY_FREE,
    expPaid: process.env.EXPO_PUBLIC_GEMINI_API_KEY_PAID,
  };

  function restoreEnvVars() {
    if (prevEnv.free === undefined) delete process.env.GEMINI_API_KEY_FREE;
    else process.env.GEMINI_API_KEY_FREE = prevEnv.free;

    if (prevEnv.paid === undefined) delete process.env.GEMINI_API_KEY_PAID;
    else process.env.GEMINI_API_KEY_PAID = prevEnv.paid;

    if (prevEnv.expFree === undefined) delete process.env.EXPO_PUBLIC_GEMINI_API_KEY_FREE;
    else process.env.EXPO_PUBLIC_GEMINI_API_KEY_FREE = prevEnv.expFree;

    if (prevEnv.expPaid === undefined) delete process.env.EXPO_PUBLIC_GEMINI_API_KEY_PAID;
    else process.env.EXPO_PUBLIC_GEMINI_API_KEY_PAID = prevEnv.expPaid;
  }

  afterEach(() => {
    resetStoredApiKeysMemoryForTests();
    restoreEnvVars();
    while (openDbs.length > 0) {
      openDbs.pop()?.close();
    }
  });

  it('hydrates, saves, prioritizes secure_store over process_env, and clears keys cleanly', async () => {
    process.env.GEMINI_API_KEY_FREE = 'AIzaEnvFallbackFreeKey1234567890';
    process.env.GEMINI_API_KEY_PAID = 'AIzaEnvFallbackPaidKey1234567890';
    delete process.env.EXPO_PUBLIC_GEMINI_API_KEY_FREE;
    delete process.env.EXPO_PUBLIC_GEMINI_API_KEY_PAID;

    const { adapter, backing } = createMemorySecureStorage({
      [SECURE_STORE_FREE_KEY]: 'AQ.StoredInitialFree1234567890',
    });

    const hydrated = await hydrateStoredApiKeys(adapter);
    assert.equal(hydrated.freeKey, 'AQ.StoredInitialFree1234567890');
    assert.equal(hydrated.paidKey, null);

    let status = getEnvStatus();
    assert.equal(status.configured, true);
    assert.equal(status.free.source, 'secure_store');
    assert.equal(status.free.maskedKey, 'AQ.S...7890');
    assert.equal(status.paid.source, 'process_env');

    await saveStoredApiKeys(
      {
        freeKey: '  AIzaDeviceCustomFreeKey0987654321  ',
        paidKey: 'AQ.DeviceCustomPaidKey0987654321',
      },
      adapter
    );

    assert.equal(
      backing.get(SECURE_STORE_FREE_KEY),
      'AIzaDeviceCustomFreeKey0987654321'
    );
    assert.equal(
      backing.get(SECURE_STORE_PAID_KEY),
      'AQ.DeviceCustomPaidKey0987654321'
    );

    status = getEnvStatus();
    assert.equal(status.free.source, 'secure_store');
    assert.equal(status.free.maskedKey, 'AIza...4321');
    assert.equal(status.paid.source, 'secure_store');
    assert.equal(status.paid.maskedKey, 'AQ.D...4321');

    const pair = getGeminiKeys();
    assert.equal(pair.freeKey, 'AIzaDeviceCustomFreeKey0987654321');
    assert.equal(pair.paidKey, 'AQ.DeviceCustomPaidKey0987654321');

    await clearStoredApiKeys(adapter);
    assert.equal(backing.has(SECURE_STORE_FREE_KEY), false);
    assert.equal(backing.has(SECURE_STORE_PAID_KEY), false);

    // After clearing SecureStore, falls back cleanly to process_env (if any)
    status = getEnvStatus();
    assert.equal(status.free.source, 'process_env');
    assert.equal(status.free.maskedKey, 'AIza...7890');
  });

  it('rejects placeholders and invalid key prefixes without mutating storage', async () => {
    const { adapter, backing } = createMemorySecureStorage({
      [SECURE_STORE_FREE_KEY]: 'AIzaExistingValidFreeKey1234567890',
    });
    await hydrateStoredApiKeys(adapter);

    await assert.rejects(
      () => saveStoredApiKeys({ freeKey: 'PEGA_AQUI_TU_CLAVE_FREE_12345' }, adapter),
      /ejemplo|corto/i
    );
    await assert.rejects(
      () =>
        saveStoredApiKeys(
          { freeKey: 'sk-invalid-openai-format-key-1234567890' },
          adapter
        ),
      /AIza.*AQ\./
    );
    await assert.rejects(
      () => saveStoredApiKeys({ paidKey: 'short-bad' }, adapter),
      /ejemplo|corto/i
    );

    assert.equal(
      backing.get(SECURE_STORE_FREE_KEY),
      'AIzaExistingValidFreeKey1234567890'
    );
    assert.equal(backing.has(SECURE_STORE_PAID_KEY), false);
    assert.equal(getGeminiKeys().freeKey, 'AIzaExistingValidFreeKey1234567890');
  });

  it('notifies subscribers via subscribeApiKeyChanges on hydrate, save, and clear', async () => {
    const { adapter } = createMemorySecureStorage();
    const events: StoredApiKeys[] = [];
    const unsubscribe = subscribeApiKeyChanges((keys) => {
      events.push(keys);
    });

    try {
      await hydrateStoredApiKeys(adapter);
      await saveStoredApiKeys(
        { freeKey: 'AIzaSubscriberFreeKey1234567890' },
        adapter
      );
      await clearStoredApiKeys(adapter);
    } finally {
      unsubscribe();
    }

    assert.equal(events.length, 3);
    assert.deepEqual(events[0], { freeKey: null, paidKey: null });
    assert.deepEqual(events[1], {
      freeKey: 'AIzaSubscriberFreeKey1234567890',
      paidKey: null,
    });
    assert.deepEqual(events[2], { freeKey: null, paidKey: null });
  });

  it('uses secure_store keys inside createGeminiService and falls back to stored paidKey on HTTP 429', async () => {
    delete process.env.GEMINI_API_KEY_FREE;
    delete process.env.GEMINI_API_KEY_PAID;
    delete process.env.EXPO_PUBLIC_GEMINI_API_KEY_FREE;
    delete process.env.EXPO_PUBLIC_GEMINI_API_KEY_PAID;

    const { adapter } = createMemorySecureStorage();
    await saveStoredApiKeys(
      {
        freeKey: 'AQ.DeviceByokFreeKey1234567890',
        paidKey: 'AIzaDeviceByokPaidKey1234567890',
      },
      adapter
    );

    const db = new NodeSqliteAdapter(':memory:');
    openDbs.push(db);
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    const usedKeys: string[] = [];
    const service = createGeminiService({
      db,
      clientFactory: (apiKey: string): GeminiClientLike => ({
        models: {
          generateContent: async () => {
            usedKeys.push(apiKey);
            if (apiKey === 'AQ.DeviceByokFreeKey1234567890') {
              throw {
                status: 429,
                message: 'RESOURCE_EXHAUSTED: free quota exceeded',
              };
            }
            return {
              text: JSON.stringify({
                tutor_reply_en: 'Hi there! Ready to practice today?',
                tutor_reply_es_hint: '¡Hola! ¿Listo para practicar hoy?',
                transcription_user: '',
                has_errors: false,
                corrections: [],
                pronunciation_feedback: '',
                unit_progress_delta: 0,
                unit_mastered: false,
                mini_challenge_score: 0,
                resolved_mistake_ids: [],
                tutor_emotion: 'happy',
              }),
              usageMetadata: {
                promptTokenCount: 250,
                candidatesTokenCount: 60,
                thoughtsTokenCount: 10,
                totalTokenCount: 320,
              },
            };
          },
        },
      }),
    });

    const packet = await buildContextPacketFromDb(db);
    const result = await service.generateGreeting(packet);

    assert.deepEqual(usedKeys, [
      'AQ.DeviceByokFreeKey1234567890',
      'AIzaDeviceByokPaidKey1234567890',
    ]);
    assert.equal(result.keyTier, 'paid');
    assert.equal(result.data.tutor_reply_en, 'Hi there! Ready to practice today?');
  });
});
