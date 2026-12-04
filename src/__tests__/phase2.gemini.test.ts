import type { GenerateContentParameters } from '@google/genai';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { getEnvStatus, getGeminiKeys } from '../config/env';
import { getUnitById } from '../db/repositories/curriculumRepo';
import { upsertMistake } from '../db/repositories/mistakeRepo';
import {
  appendActiveTurn,
  getRecentActiveTurns,
  saveSessionSummary,
} from '../db/repositories/sessionRepo';
import { getMonthlyUsageSummary } from '../db/repositories/usageRepo';
import { applyMigrations } from '../db/schema';
import { seedDatabase } from '../db/seed';
import { validateCurriculum } from '../domain/curriculumSchema';
import {
  createGeminiService,
  GeminiRateLimitError,
  isResourceExhausted429,
  isTransientUnavailableError,
  resetFreeKeyCooldownForTests,
  type GeminiClientLike,
} from '../services/geminiService';
import {
  buildContextPacketFromDb,
  buildSlidingWindowContents,
  buildTutorSystemInstruction,
  getLanguagePolicyForLevel,
} from '../services/promptBuilder';
import { NodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

function loadRealCurriculum() {
  const filePath = path.resolve(process.cwd(), 'curriculum_a0_c2.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return validateCurriculum(raw);
}

describe('Phase 2 — env.ts Node/dual-key, promptBuilder & geminiService', () => {
  const openDbs: NodeSqliteAdapter[] = [];

  function createDb(): NodeSqliteAdapter {
    const db = new NodeSqliteAdapter(':memory:');
    openDbs.push(db);
    return db;
  }

  afterEach(() => {
    resetFreeKeyCooldownForTests();
    while (openDbs.length > 0) {
      openDbs.pop()?.close();
    }
  });

  it('reads GEMINI_API_KEY_FREE (AQ./AIza) and GEMINI_API_KEY_PAID safely in Node without expo-constants failure', () => {
    const prevFree = process.env.GEMINI_API_KEY_FREE;
    const prevPaid = process.env.GEMINI_API_KEY_PAID;
    const prevExpFree = process.env.EXPO_PUBLIC_GEMINI_API_KEY_FREE;
    const prevExpPaid = process.env.EXPO_PUBLIC_GEMINI_API_KEY_PAID;

    try {
      delete process.env.EXPO_PUBLIC_GEMINI_API_KEY_FREE;
      delete process.env.EXPO_PUBLIC_GEMINI_API_KEY_PAID;
      process.env.GEMINI_API_KEY_FREE = 'AQ.Ab8RN6NodeTestFreeKey1234567890';
      process.env.GEMINI_API_KEY_PAID = 'AIzaSyNodeTestPaidKey1234567890';

      const status = getEnvStatus();
      assert.equal(status.configured, true);
      assert.equal(status.free.maskedKey, 'AQ.A...7890');
      assert.equal(status.paid.maskedKey, 'AIza...7890');

      const pair = getGeminiKeys();
      assert.equal(pair.freeKey, 'AQ.Ab8RN6NodeTestFreeKey1234567890');
      assert.equal(pair.paidKey, 'AIzaSyNodeTestPaidKey1234567890');
    } finally {
      if (prevFree === undefined) delete process.env.GEMINI_API_KEY_FREE;
      else process.env.GEMINI_API_KEY_FREE = prevFree;
      if (prevPaid === undefined) delete process.env.GEMINI_API_KEY_PAID;
      else process.env.GEMINI_API_KEY_PAID = prevPaid;
      if (prevExpFree === undefined) delete process.env.EXPO_PUBLIC_GEMINI_API_KEY_FREE;
      else process.env.EXPO_PUBLIC_GEMINI_API_KEY_FREE = prevExpFree;
      if (prevExpPaid === undefined) delete process.env.EXPO_PUBLIC_GEMINI_API_KEY_PAID;
      else process.env.EXPO_PUBLIC_GEMINI_API_KEY_PAID = prevExpPaid;
    }
  });

  it('builds compact SQLite context packet and enforces max 8 turns with text-only history', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    // Mark 12 units mastered and set A2-03 in progress
    await db.runAsync(
      "UPDATE curriculum_units SET status = 'mastered', mastery_score = 95, completed_at = '2026-11-28T10:00:00.000Z' WHERE order_index <= 12"
    );
    await db.runAsync(
      "UPDATE curriculum_units SET status = 'locked' WHERE id = 'A0-01'"
    );
    await db.runAsync(
      "UPDATE curriculum_units SET status = 'in_progress', mastery_score = 80 WHERE id = 'A2-03'"
    );
    await db.runAsync(
      "UPDATE user_profile SET cefr_level = 'A2', current_unit_id = 'A2-03' WHERE id = 1"
    );

    await upsertMistake(db, {
      userSaid: 'I have 25 years',
      corrected: 'I am 25 years old',
      naturalNativeVersion: "I'm 25.",
      explanationEs: 'Usa to be para la edad.',
      category: 'grammar',
      unitId: 'A0-03',
    });

    await saveSessionSummary(db, {
      unitId: 'A2-02',
      cefrLevel: 'A2',
      summaryText: 'Practicó comparativos y superlativos con fluidez.',
      turnsCount: 6,
      durationSeconds: 120,
    });

    const packet = await buildContextPacketFromDb(db);
    assert.equal(packet.nivel_actual, 'A2');
    assert.equal(packet.unidad_en_curso.id, 'A2-03');
    assert.equal(packet.unidad_en_curso.challenge_mode, true);
    assert.equal(packet.ultimas_10_unidades_dominadas_NO_REPETIR.length, 10);
    assert.equal(packet.errores_objetivo_silenciosos_mistake_bank.length, 1);

    const sysPrompt = buildTutorSystemInstruction(packet);
    assert.ok(sysPrompt.includes('ultimas_10_unidades_dominadas_NO_REPETIR'));
    assert.ok(sysPrompt.includes('errores_objetivo_silenciosos_mistake_bank'));
    assert.ok(sysPrompt.includes('PROHIBIDO REPETIR LECCIONES'));
    assert.ok(getLanguagePolicyForLevel('C1').includes('100% en inglés'));

    // Insert 12 turns and build sliding window with audio
    for (let i = 1; i <= 12; i += 1) {
      await appendActiveTurn(db, {
        sessionUid: 's-window',
        role: i % 2 === 1 ? 'tutor' : 'user',
        textContent: `Message ${i}`,
      });
    }

    const recent = await getRecentActiveTurns(db, 's-window', 8);
    const contents = buildSlidingWindowContents(recent, {
      audio: {
        base64: 'ZmFrZV9hdWRpb19iYXNlNjQ=',
        mimeType: 'audio/m4a',
        durationMs: 4200,
      },
    });

    assert.ok(contents.length <= 8);
    for (let idx = 0; idx < contents.length - 1; idx += 1) {
      const parts = contents[idx].parts ?? [];
      assert.equal(
        parts.some((p) => 'inlineData' in p && p.inlineData),
        false,
        'Historical turns must never include audio inlineData'
      );
    }

    const lastTurn = contents[contents.length - 1];
    assert.equal(lastTurn.role, 'user');
    assert.ok(
      lastTurn.parts?.some(
        (p) =>
          p.inlineData?.mimeType === 'audio/m4a' &&
          p.inlineData?.data === 'ZmFrZV9hdWRpb19iYXNlNjQ='
      )
    );
  });

  it('uses FREE key first with responseMimeType/responseSchema and logs zero EUR cost', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    const usedKeys: string[] = [];
    const capturedRequests: GenerateContentParameters[] = [];

    const service = createGeminiService({
      db,
      keysProvider: () => ({
        freeKey: 'AQ.FreeKey1234567890123456',
        paidKey: 'AIzaPaidKey1234567890123456',
      }),
      clientFactory: (apiKey: string): GeminiClientLike => ({
        models: {
          generateContent: async (params) => {
            usedKeys.push(apiKey);
            capturedRequests.push(params);
            return {
              text: JSON.stringify({
                tutor_reply_en: 'Hello! Can you spell your first name for me?',
                tutor_reply_es_hint: '¡Hola! ¿Puedes deletrear tu nombre?',
                transcription_user: '',
                has_errors: false,
                corrections: [],
                pronunciation_feedback: '',
                unit_progress_delta: 0,
                unit_mastered: false,
                mini_challenge_score: 0,
                resolved_mistake_ids: [],
              }),
              usageMetadata: {
                promptTokenCount: 400,
                candidatesTokenCount: 80,
                thoughtsTokenCount: 20,
                totalTokenCount: 500,
              },
            };
          },
        },
      }),
    });

    const packet = await buildContextPacketFromDb(db);
    const result = await service.generateGreeting(packet);

    assert.deepEqual(usedKeys, ['AQ.FreeKey1234567890123456']);
    assert.equal(result.keyTier, 'free');
    assert.equal(result.model, 'gemini-3.8-flash');
    assert.equal(capturedRequests.length, 1);
    assert.equal(capturedRequests[0]?.config?.responseMimeType, 'application/json');
    assert.ok(capturedRequests[0]?.config?.responseSchema);

    const month = new Date().toISOString().slice(0, 7);
    const usage = await getMonthlyUsageSummary(db, month);
    assert.equal(usage.callsCount, 1);
    assert.equal(usage.freeCallsCount, 1);
    assert.equal(usage.paidCallsCount, 0);
    assert.equal(usage.estimatedCostEur, 0);
  });

  it('retries automatically with PAID key ONLY on HTTP 429 (RESOURCE_EXHAUSTED) and adds paid cost', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    const usedKeys: string[] = [];

    const service = createGeminiService({
      db,
      keysProvider: () => ({
        freeKey: 'AQ.FreeKey1234567890123456',
        paidKey: 'AIzaPaidKey1234567890123456',
      }),
      clientFactory: (apiKey: string): GeminiClientLike => ({
        models: {
          generateContent: async () => {
            usedKeys.push(apiKey);
            if (apiKey.startsWith('AQ.Free')) {
              throw {
                status: 429,
                message:
                  '{"error":{"code":429,"message":"Quota exceeded","status":"RESOURCE_EXHAUSTED"}}',
              };
            }
            return {
              text: JSON.stringify({
                tutor_reply_en: 'Great job! Say "Spain" without adding an e sound at the start.',
                tutor_reply_es_hint: '¡Muy bien! Di "Spain" sin añadir una e al inicio.',
                transcription_user: 'I am from Espain.',
                has_errors: true,
                corrections: [
                  {
                    original: 'Espain',
                    corrected: 'Spain',
                    native_way: 'I am from Spain (/speɪn/).',
                    explanation_es: 'Evita añadir una /e/ antes de s + consonante.',
                    category: 'pronunciation',
                  },
                ],
                pronunciation_feedback: 'Slight epenthetic /e/ before /sp/.',
                unit_progress_delta: 40, // Will be clamped to 25 by Zod
                unit_mastered: false,
                mini_challenge_score: 0,
                resolved_mistake_ids: [],
              }),
              usageMetadata: {
                promptTokenCount: 1000,
                candidatesTokenCount: 200,
                thoughtsTokenCount: 50,
                totalTokenCount: 1250,
              },
            };
          },
        },
      }),
    });

    const packet = await buildContextPacketFromDb(db);
    const result = await service.sendTutorTurn({
      packet,
      recentTurns: [],
      audio: {
        base64: 'ZmFrZV9hdWRpbw==',
        mimeType: 'audio/m4a',
        durationMs: 3500,
      },
    });

    assert.deepEqual(usedKeys, [
      'AQ.FreeKey1234567890123456',
      'AIzaPaidKey1234567890123456',
    ]);
    assert.equal(result.keyTier, 'paid');
    assert.equal(result.data.unit_progress_delta, 25);
    assert.equal(result.data.corrections[0]?.category, 'pronunciation');

    const month = new Date().toISOString().slice(0, 7);
    const usage = await getMonthlyUsageSummary(db, month);
    assert.equal(usage.callsCount, 1);
    assert.equal(usage.freeCallsCount, 0);
    assert.equal(usage.paidCallsCount, 1);
    assert.ok(usage.estimatedCostEur > 0);
  });

  it('does NOT fall back to PAID on non-429 errors and surfaces GeminiRateLimitError if PAID is absent', async () => {
    assert.equal(isResourceExhausted429({ status: 429 }), true);
    assert.equal(isResourceExhausted429({ error: { status: 'RESOURCE_EXHAUSTED' } }), true);
    assert.equal(isResourceExhausted429({ status: 400, message: 'INVALID_ARGUMENT' }), false);

    const attempts400: string[] = [];
    const serviceNon429 = createGeminiService({
      keysProvider: () => ({
        freeKey: 'AQ.FreeKey1234567890123456',
        paidKey: 'AIzaPaidKey1234567890123456',
      }),
      clientFactory: (apiKey: string): GeminiClientLike => ({
        models: {
          generateContent: async () => {
            attempts400.push(apiKey);
            throw { status: 400, message: 'INVALID_ARGUMENT' };
          },
        },
      }),
    });

    await assert.rejects(() => serviceNon429.checkConnection());
    assert.deepEqual(attempts400, ['AQ.FreeKey1234567890123456']);

    const serviceNoPaid = createGeminiService({
      keysProvider: () => ({
        freeKey: 'AQ.FreeKey1234567890123456',
        paidKey: null,
      }),
      clientFactory: (): GeminiClientLike => ({
        models: {
          generateContent: async () => {
            throw { status: 429, message: 'RESOURCE_EXHAUSTED' };
          },
        },
      }),
    });

    await assert.rejects(
      () => serviceNoPaid.checkConnection(),
      (err: unknown) =>
        err instanceof GeminiRateLimitError && err.attemptedPaidFallback === false
    );
  });

  it('generates structured session summary and logs session_summary call type', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());
    const unit = await getUnitById(db, 'A0-01');

    const service = createGeminiService({
      db,
      keysProvider: () => ({
        freeKey: 'AQ.FreeKey1234567890123456',
        paidKey: null,
      }),
      clientFactory: (): GeminiClientLike => ({
        models: {
          generateContent: async () => ({
            text: JSON.stringify({
              summary_text: 'Practicaste el deletreo del nombre y la aspiración de /h/.',
              understood_well: 'Vocales básicas y saludo.',
              pending_topics: 'Inicio s+consonante sin e.',
            }),
            usageMetadata: {
              promptTokenCount: 250,
              candidatesTokenCount: 60,
              totalTokenCount: 310,
            },
          }),
        },
      }),
    });

    const res = await service.generateSessionSummary({
      unit,
      cefrLevel: 'A0',
      turns: [
        {
          id: 1,
          session_uid: 's-1',
          turn_index: 1,
          role: 'tutor',
          text_content: 'Hello! How do you spell your name?',
          tutor_es_hint: null,
          pronunciation_feedback: null,
          corrections_json: null,
          created_at: '2026-11-30T00:00:00.000Z',
        },
      ],
      durationSeconds: 90,
    });

    assert.equal(res.keyTier, 'free');
    assert.ok(res.data.summary_text.includes('deletreo'));
  });

  it('falls back to gemini-3.5-flash-lite on FREE key when gemini-3.8-flash returns HTTP 503 without touching PAID key', async () => {
    assert.equal(isTransientUnavailableError({ status: 503, message: 'UNAVAILABLE' }), true);
    assert.equal(isTransientUnavailableError({ status: 429, message: 'RESOURCE_EXHAUSTED' }), false);

    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    const calls: Array<{ apiKey: string; model: string }> = [];

    const service = createGeminiService({
      db,
      keysProvider: () => ({
        freeKey: 'AQ.FreeKey1234567890123456',
        paidKey: 'AIzaPaidKey1234567890123456',
      }),
      clientFactory: (apiKey: string): GeminiClientLike => ({
        models: {
          generateContent: async (params) => {
            calls.push({ apiKey, model: params.model });
            if (params.model === 'gemini-3.8-flash') {
              throw {
                status: 503,
                message: 'This model is currently experiencing high demand (UNAVAILABLE).',
              };
            }
            return {
              text: JSON.stringify({
                ok: true,
                reply: 'Connected via fallback',
              }),
              usageMetadata: {
                promptTokenCount: 20,
                candidatesTokenCount: 10,
                totalTokenCount: 30,
              },
            };
          },
        },
      }),
    });

    const result = await service.checkConnection('gemini-3.8-flash');
    assert.deepEqual(calls, [
      { apiKey: 'AQ.FreeKey1234567890123456', model: 'gemini-3.8-flash' },
      { apiKey: 'AQ.FreeKey1234567890123456', model: 'gemini-3.5-flash-lite' },
    ]);
    assert.equal(result.keyTier, 'free');
    assert.equal(result.model, 'gemini-3.5-flash-lite');
    assert.equal(result.data.ok, true);

    const month = new Date().toISOString().slice(0, 7);
    const usage = await getMonthlyUsageSummary(db, month);
    assert.equal(usage.callsCount, 1);
    assert.equal(usage.freeCallsCount, 1);
    assert.equal(usage.paidCallsCount, 0);
    assert.equal(usage.estimatedCostEur, 0);
  });

  it('supports silent top-3 mistake_bank injection, custom preferences, UK/connected/pronunciation tips, turn-8 wrapup, Shadowing, rescues, and placement speaking eval (100% mocked)', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    await db.runAsync(
      `UPDATE user_profile
       SET base_accent = 'en-US',
           uk_notes_enabled = 1,
           correction_strictness = 'strict',
           extra_tutor_instructions = 'Practice software engineering interviews'
       WHERE id = 1`
    );

    for (let i = 1; i <= 5; i += 1) {
      await upsertMistake(db, {
        userSaid: `wrong phrase ${i}`,
        corrected: `correct phrase ${i}`,
        naturalNativeVersion: `native phrase ${i}`,
        explanationEs: `explicación ${i}`,
        category: 'grammar',
        unitId: 'A0-01',
      });
    }

    const packet = await buildContextPacketFromDb(db, { turnNumberInWindow: 8 });
    assert.equal(packet.errores_objetivo_silenciosos_mistake_bank.length, 3);
    assert.equal(packet.is_turn_8_wrapup, true);
    assert.equal(packet.preferencias_tutor.base_accent, 'en-US');
    assert.equal(packet.preferencias_tutor.correction_strictness, 'strict');

    const promptStrict = buildTutorSystemInstruction(packet);
    assert.ok(promptStrict.includes('Practice software engineering interviews'));
    assert.ok(promptStrict.includes('Exigencia ESTRICTA'));
    assert.ok(promptStrict.includes('uk_difference'));

    const packetNoUk = {
      ...packet,
      preferencias_tutor: { ...packet.preferencias_tutor, uk_notes_enabled: false },
    };
    assert.ok(
      buildTutorSystemInstruction(packetNoUk).includes('Notas UK desactivadas')
    );

    let callIndex = 0;
    const mockPayloads = [
      // 1. sendTutorTurn (turn 8 wrapup + all tips + 3 corrections sliced to 2)
      {
        tutor_reply_en: "Got it! Which apartment are you going to rent next month?",
        tutor_reply_es_hint: '¡Entendido! ¿Qué apartamento vas a alquilar el próximo mes?',
        transcription_user: 'I am going to rent an apartament near eschool.',
        has_errors: true,
        corrections: [
          { original: 'apartament', corrected: 'apartment', native_way: 'an apartment', explanation_es: 'Se escribe apartment.', category: 'vocabulary' },
          { original: 'eschool', corrected: 'school', native_way: 'near a school', explanation_es: 'No añadas e antes de sc.', category: 'pronunciation' },
          { original: 'extra', corrected: 'ignored', native_way: 'ignored', explanation_es: 'ignored', category: 'grammar' },
        ],
        pronunciation_feedback: 'Clean rhythm overall.',
        pronunciation_tip: 'Evita la e inicial en school (/skuːl/).',
        uk_difference: 'En inglés británico suele decirse "flat" en lugar de "apartment".',
        connected_speech_tip: '"going to" suele sonar como "gonna" en habla rápida.',
        turn_8_mini_summary: 'Ronda completada: practicaste planes futuros y pronunciación de s+consonante.',
        unit_progress_delta: 15,
        unit_mastered: false,
        mini_challenge_score: 0,
        resolved_mistake_ids: [packet.errores_objetivo_silenciosos_mistake_bank[0].id],
      },
      // 2. generateShadowingPhrase
      {
        phrase_en: "I'm going to pick up my keys before work.",
        translation_es: 'Voy a recoger mis llaves antes del trabajo.',
        rhythm_focus: 'Stress on PICK, KEYS, WORK.',
        connected_speech_marks: "I'm_gonna pick_up my keys before work.",
        uk_difference: null,
      },
      // 3. evaluateShadowingAttempt
      {
        transcription_user: "I'm gonna pick up my keys before work.",
        overall_score: 88,
        intonation_score: 85,
        rhythm_score: 90,
        pronunciation_tip: 'Buen enlace en pick up.',
        connected_speech_tip: null,
        what_sounded_great: 'Ritmo muy natural en "gonna".',
        retry_focus_es: 'Marca ligeramente más la /z/ final de keys.',
        passed: true,
      },
      // 4. rephraseSimpler
      {
        simpler_reply_en: 'Where do you want to live next month?',
        tutor_reply_es_hint: '¿Dónde quieres vivir el próximo mes?',
        connected_speech_tip: null,
      },
      // 5. generateSpeakingHint
      {
        starters: ['I want to live...', 'Next month I am going to...'],
        tip_es: 'Prueba a empezar diciendo el barrio o ciudad.',
      },
      // 6. evaluatePlacementSpeaking
      {
        estimated_cefr: 'B1',
        pronunciation_score: 78,
        fluency_score: 80,
        grammar_score: 76,
        rationale_es: 'Buen manejo de tiempos básicos y vocabulario cotidiano.',
      },
    ];

    const service = createGeminiService({
      db,
      keysProvider: () => ({
        freeKey: 'AQ.FreeKey1234567890123456',
        paidKey: 'AIzaPaidKey1234567890123456',
      }),
      clientFactory: (): GeminiClientLike => ({
        models: {
          generateContent: async () => {
            const payload = mockPayloads[callIndex++];
            return {
              text: JSON.stringify(payload),
              usageMetadata: {
                promptTokenCount: 150,
                candidatesTokenCount: 50,
                totalTokenCount: 200,
              },
            };
          },
        },
      }),
    });

    const turnRes = await service.sendTutorTurn({
      packet,
      recentTurns: [],
      text: 'I am going to rent an apartament near eschool.',
      turnNumberInSession: 8,
    });
    assert.equal(turnRes.data.corrections.length, 2);
    assert.ok(turnRes.data.uk_difference?.includes('flat'));
    assert.ok(turnRes.data.connected_speech_tip?.includes('gonna'));
    assert.ok(turnRes.data.pronunciation_tip?.includes('school'));
    assert.ok(turnRes.data.turn_8_mini_summary?.includes('Ronda completada'));

    const shadowPhrase = await service.generateShadowingPhrase(packet);
    assert.ok(shadowPhrase.data.phrase_en.includes('keys'));

    const shadowEval = await service.evaluateShadowingAttempt({
      packet,
      targetPhrase: shadowPhrase.data.phrase_en,
      text: "I'm gonna pick up my keys before work.",
    });
    assert.equal(shadowEval.data.passed, true);
    assert.equal(shadowEval.data.overall_score, 88);

    const simpler = await service.rephraseSimpler({
      packet,
      lastTutorMessageEn: turnRes.data.tutor_reply_en,
    });
    assert.ok(simpler.data.simpler_reply_en.includes('live'));

    const hint = await service.generateSpeakingHint({
      packet,
      lastTutorMessageEn: turnRes.data.tutor_reply_en,
    });
    assert.equal(hint.data.starters.length, 2);

    const placementEval = await service.evaluatePlacementSpeaking({
      provisionalLevel: 'B1',
      promptsAndAnswers: [
        { prompt: 'Tell me about your week.', textAnswer: 'I worked on my app.' },
        { prompt: 'What will you do tomorrow?', textAnswer: 'I will meet a friend.' },
        { prompt: 'Explain a challenge.', textAnswer: 'Learning pronunciation is tricky.' },
      ],
    });
    assert.equal(placementEval.data.estimated_cefr, 'B1');
  });

  it('recognizes Android fetch cancellation/502/504/408 as transient and falls back to flash-lite cleanly', async () => {
    assert.equal(
      isTransientUnavailableError(
        new Error('fetch failed: Fetch request has been canceled')
      ),
      true
    );
    assert.equal(isTransientUnavailableError({ status: 502 }), true);
    assert.equal(isTransientUnavailableError({ status: 504 }), true);
    assert.equal(isTransientUnavailableError({ status: 408 }), true);
    assert.equal(isTransientUnavailableError({ status: 429 }), false);

    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    const calls: Array<{ key: string; model: string }> = [];
    const service = createGeminiService({
      db,
      keysProvider: () => ({
        freeKey: 'AQ.FreeKey1234567890123456',
        paidKey: 'AIzaPaidKey1234567890123456',
      }),
      clientFactory: (apiKey: string): GeminiClientLike => ({
        models: {
          generateContent: async (params) => {
            const model = String(params.model);
            calls.push({ key: apiKey, model });
            if (model === 'gemini-3.8-flash') {
              throw new Error('fetch failed: Fetch request has been canceled');
            }
            return {
              text: JSON.stringify({
                tutor_reply_en: 'Got it! Tell me more about your AI app idea.',
                tutor_reply_es_hint: '¡Entendido! Cuéntame más sobre tu app.',
                transcription_user: 'I was working on AI projects.',
                has_errors: false,
                corrections: [],
                pronunciation_feedback: '',
                unit_progress_delta: 10,
                unit_mastered: false,
                mini_challenge_score: 0,
                resolved_mistake_ids: [],
              }),
              usageMetadata: {
                promptTokenCount: 220,
                candidatesTokenCount: 45,
                totalTokenCount: 265,
              },
            };
          },
        },
      }),
    });

    const packet = await buildContextPacketFromDb(db);
    const res = await service.sendTutorTurn({
      packet,
      recentTurns: [],
      text: 'Hi there I was working on AI projects.',
      turnNumberInSession: 1,
    });

    assert.equal(res.keyTier, 'free');
    assert.equal(res.model, 'gemini-3.5-flash-lite');
    assert.deepEqual(calls, [
      { key: 'AQ.FreeKey1234567890123456', model: 'gemini-3.8-flash' },
      { key: 'AQ.FreeKey1234567890123456', model: 'gemini-3.5-flash-lite' },
    ]);
  });

  it('normalizes timeout-induced fetch cancellation to a clear Spanish TimeoutError when fallback also times out', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    const attemptedModels: string[] = [];
    const service = createGeminiService({
      db,
      requestTimeoutMs: 40,
      keysProvider: () => ({
        freeKey: 'AQ.FreeKey1234567890123456',
        paidKey: 'AIzaPaidKey1234567890123456',
      }),
      clientFactory: (): GeminiClientLike => ({
        models: {
          generateContent: (params) =>
            new Promise((_resolve, reject) => {
              attemptedModels.push(String(params.model));
              const signal = params.config?.abortSignal;
              if (signal?.aborted) {
                reject(new Error('fetch failed: Fetch request has been canceled'));
                return;
              }
              signal?.addEventListener(
                'abort',
                () =>
                  reject(
                    new Error('fetch failed: Fetch request has been canceled')
                  ),
                { once: true }
              );
            }),
        },
      }),
    });

    const packet = await buildContextPacketFromDb(db);
    await assert.rejects(
      () =>
        service.sendTutorTurn({
          packet,
          recentTurns: [],
          text: 'Testing timeout behavior.',
          turnNumberInSession: 1,
        }),
      (err: Error) =>
        err.name === 'TimeoutError' &&
        err.message.includes('La respuesta de Gemini tardó más de') &&
        !err.message.includes('Fetch request has been canceled')
    );

    assert.deepEqual(attemptedModels, [
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
    ]);
  });
});
