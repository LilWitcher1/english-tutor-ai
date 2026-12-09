import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { resetStoredApiKeysMemoryForTests } from '../config/apiKeyStore';
import { getAllUnits, getCurrentUnit } from '../db/repositories/curriculumRepo';
import {
  deleteCustomRoleplay,
  listCustomRoleplays,
  saveCustomRoleplay,
} from '../db/repositories/customRoleplayRepo';
import {
  formatLocalDayKey,
  getCompletedDailySteps,
  toggleDailyStepCompleted,
} from '../db/repositories/dailyPlanRepo';
import {
  getAllMistakes,
  getPendingMistakes,
  upsertMistake,
} from '../db/repositories/mistakeRepo';
import { getProfile, updateProfileSettings } from '../db/repositories/profileRepo';
import {
  listRecentPronunciationAttempts,
  recordPronunciationAttempt,
} from '../db/repositories/pronunciationRepo';
import {
  appendActiveTurn,
  getLatestSessionSummary,
  getRecentActiveTurns,
} from '../db/repositories/sessionRepo';
import { applyMigrations, INIT_PRAGMAS_SQL, SCHEMA_VERSION } from '../db/schema';
import { seedDatabase } from '../db/seed';
import { validateCurriculum } from '../domain/curriculumSchema';
import { validateCustomRoleplayDraft } from '../domain/customRoleplay';
import { buildDailyPlan } from '../domain/dailyPlanEngine';
import { rankRoleplayScenariosForGoal } from '../domain/learningGoals';
import { buildPronunciationExercises } from '../domain/pronunciationEngine';
import { ROLEPLAY_SCENARIOS } from '../domain/roleplayScenarios';
import { parseActionableSummary } from '../domain/sessionSummaryHelpers';
import { exportDatabaseBackup, importDatabaseBackup } from '../services/backupService';
import {
  createGeminiService,
  resetFreeKeyCooldownForTests,
  type GeminiClientFactory,
} from '../services/geminiService';
import {
  buildContextPacketFromDb,
  buildTutorSystemInstruction,
} from '../services/promptBuilder';
import {
  finalizeSessionIfNeeded,
  finalizeSessionLocallyFallback,
} from '../services/sessionLifecycle';
import { recordMistakeSuccess } from '../services/srsService';
import { NodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

const dbs: NodeSqliteAdapter[] = [];
const prevEnv = process.env.GEMINI_API_KEY_FREE;

function loadRealCurriculum() {
  const filePath = path.resolve(process.cwd(), 'curriculum_a0_c2.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return validateCurriculum(raw);
}

async function createSeededDb(): Promise<NodeSqliteAdapter> {
  const db = new NodeSqliteAdapter(':memory:');
  dbs.push(db);
  await db.execAsync(INIT_PRAGMAS_SQL);
  await applyMigrations(db);
  await seedDatabase(db, loadRealCurriculum());
  return db;
}

afterEach(() => {
  while (dbs.length > 0) {
    dbs.pop()?.close();
  }
  resetFreeKeyCooldownForTests();
  resetStoredApiKeysMemoryForTests();
  if (prevEnv !== undefined) {
    process.env.GEMINI_API_KEY_FREE = prevEnv;
  } else {
    delete process.env.GEMINI_API_KEY_FREE;
  }
});

describe('Phase 15 — Six improvements (100% offline mocks)', () => {
  it('migrates to V11, supports legacy V10 backups, and round-trips V11 goal/subtitles/plan/pronunciation/custom roleplays', async () => {
    const db = await createSeededDb();
    assert.equal(SCHEMA_VERSION, 11);

    const initialProfile = await getProfile(db);
    assert.equal(initialProfile.learning_goal, 'daily_conversation');
    assert.equal(initialProfile.subtitles_enabled, true);

    await updateProfileSettings(db, {
      cefr_level: 'B1',
      learning_goal: 'job_interviews',
      subtitles_enabled: false,
    });

    const dayKey = '2026-12-09';
    await toggleDailyStepCompleted(db, dayKey, 'daily-plan-conversation');
    await recordPronunciationAttempt(db, {
      unitId: initialProfile.current_unit_id,
      targetText: 'I worked on three tricky projects.',
      patternLabelEs: 'Terminaciones -ed y /θ/',
      passed: true,
      usedAiEval: false,
      feedbackEs: 'Sonó claro en worked y three.',
    });
    await saveCustomRoleplay(db, {
      ...ROLEPLAY_SCENARIOS[0],
      id: 'custom_tech_interview',
      category: 'Trabajo',
      isCustom: true,
      titleEs: 'Entrevista técnica en Londres',
    });

    const exported = await exportDatabaseBackup(db);
    assert.equal(exported.snapshot.tables.custom_roleplays.length, 1);
    assert.equal(exported.snapshot.tables.pronunciation_practice_log.length, 1);
    assert.equal(exported.snapshot.tables.daily_plan_progress.length, 1);

    // Strip V11 fields to simulate a legacy V10 backup import
    const legacyObj = JSON.parse(exported.json);
    legacyObj.schema_version = 10;
    delete legacyObj.tables.daily_plan_progress;
    delete legacyObj.tables.pronunciation_practice_log;
    delete legacyObj.tables.custom_roleplays;
    delete legacyObj.tables.user_profile[0].learning_goal;
    delete legacyObj.tables.user_profile[0].subtitles_enabled;

    const dbLegacyRestore = await createSeededDb();
    await importDatabaseBackup(dbLegacyRestore, JSON.stringify(legacyObj));
    const restoredLegacyProfile = await getProfile(dbLegacyRestore);
    assert.equal(restoredLegacyProfile.learning_goal, 'daily_conversation');
    assert.equal(restoredLegacyProfile.subtitles_enabled, true);
    assert.equal((await listCustomRoleplays(dbLegacyRestore)).length, 0);

    // Full V11 round-trip
    const dbV11Restore = await createSeededDb();
    await importDatabaseBackup(dbV11Restore, exported.json);
    const restoredV11Profile = await getProfile(dbV11Restore);
    assert.equal(restoredV11Profile.learning_goal, 'job_interviews');
    assert.equal(restoredV11Profile.subtitles_enabled, false);
    assert.deepEqual(
      await getCompletedDailySteps(dbV11Restore, dayKey),
      ['daily-plan-conversation']
    );
    assert.equal((await listRecentPronunciationAttempts(dbV11Restore)).length, 1);
    const restoredCustom = await listCustomRoleplays(dbV11Restore);
    assert.equal(restoredCustom.length, 1);
    assert.equal(restoredCustom[0].id, 'custom_tech_interview');
  });

  it('adapts tutor prompt and ranks roleplays by learning_goal without hiding scenarios or overriding CEFR', async () => {
    const db = await createSeededDb();
    await updateProfileSettings(db, {
      cefr_level: 'A2',
      learning_goal: 'travel',
    });
    const packet = await buildContextPacketFromDb(db, {
      practiceMode: 'normal_unit',
      turnNumberInWindow: 1,
    });
    const sysPrompt = buildTutorSystemInstruction(packet);
    assert.match(sysPrompt, /Viajar sin bloqueos/);
    assert.match(sysPrompt, /"nivel_actual" \(A2\)/);

    const rankedTravel = rankRoleplayScenariosForGoal(
      ROLEPLAY_SCENARIOS,
      'travel',
      'A2'
    );
    assert.equal(rankedTravel.length, ROLEPLAY_SCENARIOS.length);
    assert.equal(rankedTravel[0].recommendedForGoal, true);
    assert.equal(rankedTravel[0].scenario.category, 'Viajes');
  });

  it('builds a ~10 min 4-step daily plan from local SQLite state and provides sensible fallback on empty DB', async () => {
    const db = await createSeededDb();
    const profile = await getProfile(db);
    const units = await getAllUnits(db);
    const currentUnit = await getCurrentUnit(db);
    const dayKey = formatLocalDayKey(new Date('2026-12-09T10:00:00Z'));

    // Fresh empty activity -> sensible offline plan around 10 minutes
    const freshPlan = buildDailyPlan({
      dayKey,
      profile,
      currentUnit,
      units,
      pendingMistakes: [],
      latestSummary: null,
      todayUserTurnsCount: 0,
    });
    assert.equal(freshPlan.steps.length, 4);
    assert.ok(freshPlan.totalEstimatedMinutes >= 8 && freshPlan.totalEstimatedMinutes <= 14);
    assert.equal(freshPlan.completedCount, 0);
    assert.ok(freshPlan.nextStep);

    // With pronunciation mistake & completed step
    const mistake = await upsertMistake(db, {
      userSaid: 'eschool',
      corrected: 'school',
      naturalNativeVersion: 'Start school smoothly.',
      explanationEs: 'Sin /e/ inicial antes de s.',
      category: 'pronunciation',
      unitId: currentUnit?.id ?? null,
    });
    const nextState = await toggleDailyStepCompleted(db, dayKey, freshPlan.steps[0].id);
    assert.equal(nextState, true);

    const adaptedPlan = buildDailyPlan({
      dayKey,
      profile,
      currentUnit,
      units,
      pendingMistakes: [mistake],
      todayUserTurnsCount: 2,
      manualCompletedStepIds: await getCompletedDailySteps(db, dayKey),
    });
    assert.equal(adaptedPlan.steps.some((s) => s.type === 'pronunciation'), true);
    assert.ok(adaptedPlan.completedCount >= 1);
    assert.ok(adaptedPlan.remainingMinutes < adaptedPlan.totalEstimatedMinutes);
  });

  it('produces actionable session summaries without fabricated scores, preserves turns on Gemini failure, and supports local fallback', async () => {
    const db = await createSeededDb();
    const profile = await getProfile(db);
    const unit = await getCurrentUnit(db);
    const sessUid = 'sess-actionable-1';

    await appendActiveTurn(db, {
      sessionUid: sessUid,
      role: 'user',
      textContent: 'Yesterday I go to the supermarket.',
      correctionsJson: JSON.stringify([
        {
          original: 'I go',
          corrected: 'I went',
          explanation_es: 'Usa pasado simple para yesterday.',
          category: 'grammar',
        },
      ]),
    });
    await appendActiveTurn(db, {
      sessionUid: sessUid,
      role: 'tutor',
      textContent: 'Nice! Say "Yesterday I went to the supermarket."',
    });
    await appendActiveTurn(db, {
      sessionUid: sessUid,
      role: 'user',
      textContent: 'Yesterday I went to the supermarket to buy bread.',
    });

    // Failing Gemini client must NOT lose active_session_turns
    process.env.GEMINI_API_KEY_FREE = 'AIzaSyFakeFreeTestKey12345678901234567';
    const failingFactory: GeminiClientFactory = () => ({
      models: {
        generateContent: async () => {
          throw new Error('503 simulated outage');
        },
      },
    });
    const failingGemini = createGeminiService({ db, clientFactory: failingFactory });
    await assert.rejects(
      () =>
        finalizeSessionIfNeeded(db, failingGemini, {
          sessionUid: sessUid,
          unit,
          cefrLevel: profile.cefr_level,
          learningGoal: profile.learning_goal,
          startedAtMs: Date.now() - 180_000,
        }),
      /simulated outage/i
    );
    assert.equal((await getRecentActiveTurns(db, sessUid, 20)).length, 3);

    // Working Gemini client stores actionable summary with real factual counts
    const okFactory: GeminiClientFactory = () => ({
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            summary_text: 'Practicaste pasado simple con ejemplos de compras.',
            understood_well: 'buy bread',
            pending_topics: 'past simple irregulars',
            strengths_es: ['Te autocorregiste rápido en el segundo turno.'],
            improvements_es: ['Reforzar verbos irregulares en pasado (went).'],
            review_items: [
              { item: 'I go → I went', reason_es: 'Pasado simple con yesterday.' },
            ],
            next_session_recommendation_es:
              'Haz 3 turnos contando lo que hiciste ayer.',
          }),
          usageMetadata: { promptTokenCount: 40, candidatesTokenCount: 30, totalTokenCount: 70 },
        }),
      },
    });
    const okGemini = createGeminiService({ db, clientFactory: okFactory });
    const okOutcome = await finalizeSessionIfNeeded(db, okGemini, {
      sessionUid: sessUid,
      unit,
      cefrLevel: profile.cefr_level,
      learningGoal: profile.learning_goal,
      startedAtMs: Date.now() - 180_000,
    });
    assert.equal(okOutcome.summarized, true);
    if (okOutcome.summarized) {
      assert.equal(okOutcome.actionable.source, 'gemini');
      assert.equal(okOutcome.actionable.factual_stats.turns_count, 3);
      assert.equal(okOutcome.actionable.factual_stats.user_turns_count, 2);
      assert.equal(okOutcome.actionable.factual_stats.mistakes_logged_count, 1);
      const latest = await getLatestSessionSummary(db);
      assert.ok(latest?.actionable_json);
      const reparsed = parseActionableSummary(latest);
      assert.equal(reparsed?.next_session_recommendation_es, 'Haz 3 turnos contando lo que hiciste ayer.');
    }

    // Local fallback when offline / no key
    const sessLocal = 'sess-local-fallback';
    await appendActiveTurn(db, {
      sessionUid: sessLocal,
      role: 'user',
      textContent: 'Good morning!',
    });
    await appendActiveTurn(db, {
      sessionUid: sessLocal,
      role: 'tutor',
      textContent: 'Good morning! How are you?',
    });
    const fallbackRes = await finalizeSessionLocallyFallback(db, {
      sessionUid: sessLocal,
      unit,
      cefrLevel: profile.cefr_level,
      startedAtMs: Date.now() - 120_000,
    });
    assert.equal(fallbackRes.summarized, true);
    if (fallbackRes.summarized) {
      assert.equal(fallbackRes.actionable.source, 'local');
      assert.equal(fallbackRes.actionable.factual_stats.turns_count, 2);
    }
  });

  it('prioritizes recurrent pronunciation errors, logs attempts, and updates SRS progress', async () => {
    const db = await createSeededDb();
    const unit = await getCurrentUnit(db);
    await upsertMistake(db, {
      userSaid: 'three',
      corrected: 'three',
      naturalNativeVersion: 'Three coffees, please.',
      explanationEs: 'Saca la punta de la lengua suavemente en th.',
      category: 'pronunciation',
      unitId: unit?.id ?? null,
    });
    const pronMistake = await upsertMistake(db, {
      userSaid: 'tree',
      corrected: 'three',
      naturalNativeVersion: 'Three coffees, please.',
      explanationEs: 'Saca la punta de la lengua suavemente en th.',
      category: 'pronunciation',
      unitId: unit?.id ?? null,
    });

    const mistakes = await getAllMistakes(db);
    const exercises = buildPronunciationExercises({
      cefrLevel: 'A1',
      currentUnit: unit,
      mistakes,
      recentLogs: [],
    });
    assert.ok(exercises.length >= 3);
    assert.equal(exercises[0].source, 'mistake_bank');
    assert.equal(exercises[0].mistakeId, pronMistake.id);
    assert.equal(exercises[0].timesSeen, 2);

    await recordPronunciationAttempt(db, {
      mistakeId: pronMistake.id,
      unitId: unit?.id ?? null,
      targetText: exercises[0].targetText,
      patternLabelEs: exercises[0].patternLabelEs,
      passed: true,
      usedAiEval: false,
      feedbackEs: 'Sonó más claro.',
    });
    const afterSrs = await recordMistakeSuccess(db, pronMistake.id);
    assert.equal(afterSrs?.consecutive_correct, 1);
    const logs = await listRecentPronunciationAttempts(db, 10);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].passed, true);
    assert.equal((await getPendingMistakes(db, 10)).length >= 1, true);
  });

  it('validates custom roleplays, persists valid Gemini scenarios, and refuses partial saves on error', async () => {
    const badDraft = validateCustomRoleplayDraft({
      contextEs: 'abc',
      userGoalEs: 'Comprar',
      interlocutorEs: 'x',
    });
    assert.equal(badDraft.valid, false);
    assert.ok(badDraft.errorEs);

    const validDraft = validateCustomRoleplayDraft({
      contextEs: 'Check-in en un hotel de Edimburgo con reserva duplicada.',
      userGoalEs: 'Conseguir la habitación correcta sin pagar recargo.',
      interlocutorEs: 'Recepcionista escocés algo sarcástico pero amable',
      cefrHint: 'B1',
      accent: 'en-GB',
      tone: 'divertido',
      category: 'Viajes',
    });
    assert.equal(validDraft.valid, true);

    const db = await createSeededDb();
    process.env.GEMINI_API_KEY_FREE = 'AIzaSyFakeFreeTestKey12345678901234567';

    // Failing generation -> throws and does not persist incomplete scenario
    const failingGemini = createGeminiService({
      db,
      clientFactory: () => ({
        models: {
          generateContent: async () => {
            throw new Error('Quota error');
          },
        },
      }),
    });
    await assert.rejects(
      () =>
        failingGemini.generateCustomRoleplay({
          draft: validDraft.normalized,
          cefrLevel: 'B1',
          baseAccent: 'en-GB',
          learningGoal: 'travel',
        }),
      /Quota error/
    );
    assert.equal((await listCustomRoleplays(db)).length, 0);

    // Valid generation -> validates, saves, lists & deletes cleanly
    const okGemini = createGeminiService({
      db,
      clientFactory: () => ({
        models: {
          generateContent: async () => ({
            text: JSON.stringify({
              title_es: 'Check-in en Edimburgo',
              subtitle_es: 'Aclara una reserva doble en recepción con humor británico.',
              user_goal_es: 'Conseguir la habitación sin pagar dos veces.',
              opening_context_en:
                'You arrive at a cozy stone hotel in Edinburgh on a rainy evening, and the receptionist finds two bookings under your name.',
              character_name: 'Callum',
              character_gender: 'M',
              role_title_es: 'Recepcionista del hotel',
              tagline_es: 'Ingenioso y muy ordenado con su libro de reservas',
              humor_style_es: 'Ironía escocesa suave y trato cordial.',
              personality_prompt_en:
                'You are Callum, a witty Edinburgh hotel receptionist who wants to sort out the double booking smoothly.',
              key_vocab: [
                { word: 'double booking', translation_es: 'reserva duplicada' },
                { word: 'extra charge', translation_es: 'cargo adicional' },
                { word: 'sort it out', translation_es: 'resolverlo' },
                { word: 'confirmation number', translation_es: 'número de confirmación' },
              ],
            }),
            usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 45, totalTokenCount: 95 },
          }),
        },
      }),
    });

    const created = await okGemini.generateCustomRoleplay({
      draft: validDraft.normalized,
      cefrLevel: 'B1',
      baseAccent: 'en-GB',
      learningGoal: 'travel',
    });
    const saved = await saveCustomRoleplay(db, created.data);
    assert.equal(saved.isCustom, true);
    assert.equal(saved.character.accent, 'en-GB');
    assert.equal((await listCustomRoleplays(db)).length, 1);

    await deleteCustomRoleplay(db, saved.id);
    assert.equal((await listCustomRoleplays(db)).length, 0);
  });
});
