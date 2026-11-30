import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import {
  getAllUnits,
  getUnitById,
} from '../db/repositories/curriculumRepo';
import {
  getMistakeById,
  upsertMistake,
} from '../db/repositories/mistakeRepo';
import {
  getProfile,
  updateProfileSettings,
} from '../db/repositories/profileRepo';
import {
  getLatestSessionSummary,
  saveSessionSummary,
} from '../db/repositories/sessionRepo';
import { getMonthlyUsageSummary, logApiUsage } from '../db/repositories/usageRepo';
import { applyMigrations } from '../db/schema';
import { seedDatabase } from '../db/seed';
import {
  buildDefaultRoleplayMission,
  checkDrillAntiSpoiler,
  mergeUsedChunks,
} from '../domain/acquisitionHelpers';
import { validateCurriculum } from '../domain/curriculumSchema';
import { applyTurnProgress } from '../domain/progressionEngine';
import {
  TutorTurnResponseZodSchema,
  type SessionChunkItem,
} from '../domain/tutorSchemas';
import {
  BACKUP_FORMAT_ID,
  exportDatabaseBackup,
  importDatabaseBackup,
} from '../services/backupService';
import {
  createGeminiService,
  type GeminiClientLike,
} from '../services/geminiService';
import {
  buildContextPacketFromDb,
  buildTutorSystemInstruction,
} from '../services/promptBuilder';
import { processTurnMistakes } from '../services/srsService';
import { NodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

function loadRealCurriculum() {
  const filePath = path.resolve(process.cwd(), 'curriculum_a0_c2.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return validateCurriculum(raw);
}

describe('Phase 5 — Chunking, TBLT Roleplay, Pimsleur Drill, Budget Breakdown & SQLite Backup (100% offline mocks)', () => {
  const openDbs: NodeSqliteAdapter[] = [];

  function createDb(): NodeSqliteAdapter {
    const db = new NodeSqliteAdapter(':memory:');
    openDbs.push(db);
    return db;
  }

  afterEach(() => {
    while (openDbs.length > 0) {
      openDbs.pop()?.close();
    }
  });

  it('tracks Lexical Chunking proposals, normalization, matching and goal >= 2 chunks', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    const activeChunks: SessionChunkItem[] = [
      {
        chunk: "I'm about to...",
        meaning_es: 'Estoy a punto de...',
        example_en: "I'm about to head out for lunch.",
      },
      {
        chunk: 'It turns out that...',
        meaning_es: 'Resulta que...',
        example_en: 'It turns out that the meeting moved.',
      },
      {
        chunk: 'Would you mind...',
        meaning_es: 'Te importaría...',
        example_en: 'Would you mind repeating that?',
      },
    ];

    const packet = await buildContextPacketFromDb(db, {
      activeSessionChunks: activeChunks.map((c) => c.chunk),
    });
    assert.equal(packet.active_session_chunks?.length, 3);

    const sysPrompt = buildTutorSystemInstruction(packet);
    assert.ok(sysPrompt.includes('ENFOQUE LÉXICO (CHUNKING)'));
    assert.ok(sysPrompt.includes("I'm about to..."));

    // Turn 1 uses 1 chunk
    const merge1 = mergeUsedChunks(activeChunks, ['im about to'], []);
    assert.deepEqual(merge1.usedChunks, ["I'm about to..."]);
    assert.equal(merge1.goalMet, false);

    // Turn 2 uses another chunk -> goalMet === true (>= 2)
    const merge2 = mergeUsedChunks(
      activeChunks,
      ['Would you mind...', "I'm about to..."],
      merge1.usedChunks
    );
    assert.deepEqual(merge2.usedChunks, [
      "I'm about to...",
      'Would you mind...',
    ]);
    assert.deepEqual(merge2.newlyMatched, ['Would you mind...']);
    assert.equal(merge2.goalMet, true);

    // Schema parses new optional fields cleanly AND stays backwards-compatible
    const parsedWithChunks = TutorTurnResponseZodSchema.parse({
      tutor_reply_en: 'Nice work!',
      tutor_reply_es_hint: '¡Buen trabajo!',
      transcription_user: "I'm about to leave, would you mind helping me?",
      has_errors: false,
      corrections: [],
      pronunciation_feedback: '',
      session_chunks: [...activeChunks, activeChunks[0]],
      chunks_used_correctly: ["I'm about to...", 'Would you mind...'],
      unit_progress_delta: 15,
      unit_mastered: false,
      mini_challenge_score: 0,
      resolved_mistake_ids: [],
    });
    assert.equal(parsedWithChunks.session_chunks?.length, 3);
    assert.equal(parsedWithChunks.chunks_used_correctly?.length, 2);
  });

  it('activates TBLT 6-8 turn Roleplay mission when mastery_score >= 75', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    await db.runAsync(
      "UPDATE curriculum_units SET mastery_score = 75 WHERE id = 'A0-01'"
    );
    const unit = await getUnitById(db, 'A0-01');
    assert.ok(unit);

    const fallbackMission = buildDefaultRoleplayMission(unit);
    assert.ok(fallbackMission.tutor_persona.length > 0);
    assert.ok(fallbackMission.user_mission_es.includes(unit.title));
    assert.ok(fallbackMission.success_criteria_es.includes('A0-01'));

    const packet = await buildContextPacketFromDb(db, {
      roleplayTurnNumber: 3,
    });
    assert.equal(packet.unidad_en_curso.challenge_mode, true);
    assert.deepEqual(packet.roleplay_state, {
      active: true,
      current_turn: 3,
      min_turns: 6,
      max_turns: 8,
    });

    const sysPrompt = buildTutorSystemInstruction(packet);
    assert.ok(sysPrompt.includes('TBLT — ROLEPLAY CON MISIÓN'));

    const gemini = createGeminiService({
      db,
      keysProvider: () => ({
        freeKey: 'AQ.MockFreeKey1234567890ABCD',
        paidKey: null,
      }),
      clientFactory: (): GeminiClientLike => ({
        models: {
          generateContent: async () => ({
            text: JSON.stringify({
              tutor_reply_en:
                "Hi! Welcome to reception. What's your first and last name, please?",
              tutor_reply_es_hint:
                '¡Hola! Bienvenido a recepción. ¿Cuál es tu nombre y apellido?',
              transcription_user: 'I spelled my email clearly.',
              has_errors: false,
              corrections: [],
              pronunciation_feedback: '',
              roleplay_mission: {
                tutor_persona: 'Recepcionista de hotel en Miami',
                user_mission_es:
                  'Regístrate en el hotel deletreando tu nombre y correo sin añadir /e/ al inicio.',
                success_criteria_es:
                  'Completa el check-in en inglés antes del turno 8 con >= 80/100.',
              },
              unit_progress_delta: 20,
              unit_mastered: true,
              mini_challenge_score: 88,
              resolved_mistake_ids: [],
            }),
            usageMetadata: {
              promptTokenCount: 500,
              candidatesTokenCount: 150,
              totalTokenCount: 650,
            },
          }),
        },
      }),
    });

    const res = await gemini.sendTutorTurn({
      packet,
      recentTurns: [],
      text: 'Hi, my name is Carlos, C-A-R-L-O-S.',
    });
    assert.equal(
      res.data.roleplay_mission?.tutor_persona,
      'Recepcionista de hotel en Miami'
    );

    const progress = await applyTurnProgress(db, {
      unitId: 'A0-01',
      response: res.data,
      practiceMode: 'normal_unit',
    });
    assert.equal(progress.masteredNow, true);
    assert.equal(progress.nextUnitId, 'A0-02');
  });

  it('runs Pimsleur Active Oral Recall drill without spoiling target and advances SRS without altering unit score', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    await db.runAsync(
      "UPDATE curriculum_units SET mastery_score = 40 WHERE id = 'A0-01'"
    );
    const mistake = await upsertMistake(db, {
      userSaid: 'I have 30 years',
      corrected: 'I am 30 years old',
      naturalNativeVersion: "I'm 30.",
      explanationEs: 'Usa el verbo to be para expresar edad.',
      category: 'grammar',
      unitId: 'A0-01',
      nowIso: '2026-11-30T09:00:00.000Z',
    });

    const packet = await buildContextPacketFromDb(db, {
      practiceMode: 'mistake_drill',
      focusMistake: mistake,
      drillTurnNumber: 1,
    });
    assert.equal(packet.drill_state?.hide_target_before_attempt, true);
    const prompt = buildTutorSystemInstruction(packet);
    assert.ok(prompt.includes('RECUERDO ACTIVO ORAL ESTILO PIMSLEUR'));
    assert.equal(
      checkDrillAntiSpoiler('How would you tell a friend your age?', 'I am 30 years old'),
      true
    );
    assert.equal(
      checkDrillAntiSpoiler('Say: I am 30 years old!', 'I am 30 years old'),
      false
    );

    let turnCall = 0;
    const gemini = createGeminiService({
      db,
      keysProvider: () => ({
        freeKey: 'AQ.MockFreeKey1234567890ABCD',
        paidKey: null,
      }),
      clientFactory: (): GeminiClientLike => ({
        models: {
          generateContent: async () => {
            turnCall += 1;
            if (turnCall === 1) {
              return {
                text: JSON.stringify({
                  tutor_reply_en:
                    "Quick scenario: You're meeting someone at a café and they ask how old you are. Answer naturally aloud!",
                  tutor_reply_es_hint:
                    'Escenario rápido: alguien te pregunta tu edad en una cafetería. ¡Responde en voz alta!',
                  transcription_user: '',
                  has_errors: false,
                  corrections: [],
                  pronunciation_feedback: '',
                  drill_turn_passed: null,
                  unit_progress_delta: 0,
                  unit_mastered: false,
                  mini_challenge_score: 0,
                  resolved_mistake_ids: [],
                }),
                usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 70 },
              };
            }
            return {
              text: JSON.stringify({
                tutor_reply_en:
                  'Spot on! Next quick cue: how would you tell a coworker your brother is 25?',
                tutor_reply_es_hint:
                  '¡Exacto! Siguiente: ¿cómo dirías que tu hermano tiene 25?',
                transcription_user: 'I am thirty years old.',
                has_errors: false,
                corrections: [],
                pronunciation_feedback: '',
                drill_turn_passed: true,
                unit_progress_delta: 25,
                unit_mastered: true,
                mini_challenge_score: 100,
                resolved_mistake_ids: [mistake.id],
              }),
              usageMetadata: { promptTokenCount: 350, candidatesTokenCount: 80 },
            };
          },
        },
      }),
    });

    const opening = await gemini.startMistakeDrill(packet);
    assert.equal(
      checkDrillAntiSpoiler(opening.data.tutor_reply_en, mistake.corrected),
      true
    );

    const turnRes = await gemini.sendTutorTurn({
      packet,
      recentTurns: [],
      text: "I'm 30 years old.",
      callType: 'mistake_drill',
    });
    assert.equal(turnRes.data.drill_turn_passed, true);

    const srsOutcome = await processTurnMistakes(db, {
      unitId: 'A0-01',
      corrections: [],
      resolvedMistakeIds: turnRes.data.resolved_mistake_ids,
      nowIso: '2026-12-01T09:00:00.000Z',
    });
    assert.equal(srsOutcome.advanced[0].consecutive_correct, 1);
    assert.equal(srsOutcome.advanced[0].srs_interval_days, 3);

    // Side drill MUST NOT modify curriculum unit progress
    const progress = await applyTurnProgress(db, {
      unitId: 'A0-01',
      response: turnRes.data,
      practiceMode: 'mistake_drill',
    });
    assert.equal(progress.newScore, 40);
    assert.equal((await getUnitById(db, 'A0-01'))?.mastery_score, 40);
  });

  it('computes detailed monthly Free vs Paid and Chat vs TTS usage breakdown', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    await logApiUsage(db, {
      callType: 'tutor_turn',
      model: 'gemini-3.8-flash',
      keyTier: 'free',
      inputTokens: 800,
      outputTokens: 200,
      createdAt: '2026-11-30T10:00:00.000Z',
    });
    await logApiUsage(db, {
      callType: 'tts',
      model: 'gemini-3.8-flash-lite-tts',
      keyTier: 'free',
      inputTokens: 20,
      outputTokens: 100,
      audioDurationMs: 4000,
      createdAt: '2026-11-30T10:01:00.000Z',
    });
    const paidTts = await logApiUsage(db, {
      callType: 'tts',
      model: 'gemini-3.8-flash-lite-tts',
      keyTier: 'paid',
      inputTokens: 30,
      outputTokens: 150,
      audioDurationMs: 6000,
      createdAt: '2026-11-30T10:02:00.000Z',
    });

    const summary = await getMonthlyUsageSummary(db, '2026-11');
    assert.equal(summary.callsCount, 3);
    assert.equal(summary.freeCallsCount, 2);
    assert.equal(summary.paidCallsCount, 1);
    assert.equal(summary.chatCallsCount, 1);
    assert.equal(summary.ttsCallsCount, 2);
    assert.equal(summary.ttsFreeCallsCount, 1);
    assert.equal(summary.ttsPaidCallsCount, 1);
    assert.equal(summary.ttsPaidCostEur, Number(paidTts.estimated_cost_eur.toFixed(6)));
    assert.equal(summary.estimatedCostEur, summary.ttsPaidCostEur);
  });

  it('exports and restores full SQLite JSON backup cleanly without secrets and rejects corrupt backups', async () => {
    const srcDb = createDb();
    await applyMigrations(srcDb);
    await seedDatabase(srcDb, loadRealCurriculum());

    await updateProfileSettings(srcDb, {
      cefr_level: 'B1',
      placement_completed: true,
      tts_engine: 'local_speech',
      gemini_tts_voice: 'Sulafat',
      extra_tutor_instructions: 'Practice product engineering discussions.',
    });
    await srcDb.runAsync(
      "UPDATE curriculum_units SET status = 'mastered', mastery_score = 92 WHERE id = 'A0-01'"
    );
    const mistake = await upsertMistake(srcDb, {
      userSaid: 'depend of',
      corrected: 'depend on',
      naturalNativeVersion: 'It depends on the deadline.',
      explanationEs: 'Depend siempre rige la preposición on.',
      category: 'grammar',
      unitId: 'A0-01',
    });
    await saveSessionSummary(srcDb, {
      unitId: 'A0-01',
      cefrLevel: 'B1',
      summaryText: 'Reviewed phrasal prepositions.',
      understoodWell: 'Daily standup flow',
      pendingTopics: 'depend on',
      turnsCount: 6,
      durationSeconds: 120,
    });
    await logApiUsage(srcDb, {
      callType: 'mistake_drill',
      model: 'gemini-3.8-flash',
      keyTier: 'free',
      inputTokens: 420,
      outputTokens: 90,
    });

    const exported = await exportDatabaseBackup(srcDb);
    assert.equal(exported.snapshot.format, BACKUP_FORMAT_ID);
    assert.equal(exported.counts.units, 70);
    assert.equal(exported.counts.mistakes, 1);
    assert.equal(exported.counts.summaries, 1);
    assert.equal(exported.counts.usageLogs, 1);
    assert.equal(exported.json.includes('GEMINI_API_KEY'), false);

    // Import into a brand-new SQLite database
    const destDb = createDb();
    await applyMigrations(destDb);
    const restoredCounts = await importDatabaseBackup(destDb, exported.json);
    assert.equal(restoredCounts.units, 70);
    assert.equal(restoredCounts.mistakes, 1);
    assert.equal(restoredCounts.summaries, 1);
    assert.equal(restoredCounts.usageLogs, 1);

    const restoredProfile = await getProfile(destDb);
    assert.equal(restoredProfile.cefr_level, 'B1');
    assert.equal(restoredProfile.placement_completed, true);
    assert.equal(restoredProfile.tts_engine, 'local_speech');
    assert.equal(restoredProfile.gemini_tts_voice, 'Sulafat');
    assert.equal(
      restoredProfile.extra_tutor_instructions,
      'Practice product engineering discussions.'
    );
    assert.equal((await getUnitById(destDb, 'A0-01'))?.status, 'mastered');
    assert.equal((await getAllUnits(destDb)).length, 70);
    assert.equal((await getMistakeById(destDb, mistake.id))?.corrected, 'depend on');
    assert.equal(
      (await getLatestSessionSummary(destDb))?.summary_text,
      'Reviewed phrasal prepositions.'
    );

    // Reject corrupt JSON without mutating existing DB
    await assert.rejects(() => importDatabaseBackup(destDb, '{bad json'));
    await assert.rejects(() =>
      importDatabaseBackup(destDb, JSON.stringify({ format: 'wrong' }))
    );
    assert.equal((await getProfile(destDb)).gemini_tts_voice, 'Sulafat');
  });
});
