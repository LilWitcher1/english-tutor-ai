import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import {
  getCurriculumStats,
  getUnitById,
} from '../db/repositories/curriculumRepo';
import { getProfile } from '../db/repositories/profileRepo';
import { applyMigrations } from '../db/schema';
import { seedDatabase } from '../db/seed';
import { validateCurriculum } from '../domain/curriculumSchema';
import {
  applyPlacementResult,
  computeLocalPlacementLevel,
  createPlacementState,
  getNextWrittenQuestion,
  getSpeakingPromptsForLevel,
  PLACEMENT_WRITTEN_STEPS,
  submitWrittenAnswer,
} from '../domain/placementEngine';
import {
  applyTurnProgress,
  CHALLENGE_PASS_SCORE,
  NORMAL_MASTERY_CAP,
} from '../domain/progressionEngine';
import type { TutorTurnResponse } from '../domain/tutorSchemas';
import { NodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

function loadRealCurriculum() {
  const filePath = path.resolve(process.cwd(), 'curriculum_a0_c2.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return validateCurriculum(raw);
}

function makeTurnResponse(
  overrides: Partial<TutorTurnResponse> = {}
): TutorTurnResponse {
  return {
    tutor_reply_en: 'Great job! Tell me more.',
    tutor_reply_es_hint: '¡Muy bien! Cuéntame más.',
    transcription_user: 'I am practicing English.',
    has_errors: false,
    corrections: [],
    pronunciation_feedback: '',
    pronunciation_tip: null,
    uk_difference: null,
    connected_speech_tip: null,
    turn_8_mini_summary: null,
    unit_progress_delta: 20,
    unit_mastered: false,
    mini_challenge_score: 0,
    resolved_mistake_ids: [],
    ...overrides,
  };
}

describe('Phase 3 — placementEngine & progressionEngine (100% offline)', () => {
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

  it('navigates adaptive 7-step written placement upward to C2 and downward to A0 without repeating questions', () => {
    // Upward path: all correct
    let up = createPlacementState();
    const upSeen = new Set<string>();
    for (let i = 0; i < PLACEMENT_WRITTEN_STEPS; i += 1) {
      const q = getNextWrittenQuestion(up);
      assert.ok(q, `Expected question at upward step ${i + 1}`);
      assert.equal(upSeen.has(q.id), false, `Repeated question ${q.id}`);
      upSeen.add(q.id);
      const res = submitWrittenAnswer(up, q.id, q.correctIndex);
      assert.equal(res.wasCorrect, true);
      up = res.nextState;
    }
    assert.equal(up.phase, 'speaking');
    assert.equal(up.provisionalLevel, 'C2');
    assert.equal(getSpeakingPromptsForLevel(up.provisionalLevel).length, 3);

    // Downward path: all wrong
    let down = createPlacementState();
    const downSeen = new Set<string>();
    for (let i = 0; i < PLACEMENT_WRITTEN_STEPS; i += 1) {
      const q = getNextWrittenQuestion(down);
      assert.ok(q, `Expected question at downward step ${i + 1}`);
      assert.equal(downSeen.has(q.id), false, `Repeated question ${q.id}`);
      downSeen.add(q.id);
      const wrongIdx = (q.correctIndex + 1) % 4;
      const res = submitWrittenAnswer(down, q.id, wrongIdx);
      assert.equal(res.wasCorrect, false);
      down = res.nextState;
    }
    assert.equal(down.phase, 'speaking');
    assert.equal(down.provisionalLevel, 'A0');

    const localFromRich = computeLocalPlacementLevel(up, [
      'A nuanced trade-off requires balancing short-term innovation with long-term institutional resilience and public accountability.',
      'We might have leeway on delivery timelines provided core safety guarantees remain strictly non-negotiable.',
      'In brief, the proposal works conceptually yet demands clearer empirical validation.',
    ]);
    assert.equal(localFromRich, 'C2');
  });

  it('applies placement result atomically: marks lower units mastered, unlocks start unit, and locks higher units', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    const b1Outcome = await applyPlacementResult(db, {
      cefrLevel: 'B1',
      nowIso: '2026-11-30T10:00:00.000Z',
    });

    assert.equal(b1Outcome.cefrLevel, 'B1');
    assert.equal(b1Outcome.startUnitId, 'B1-01');
    assert.equal(b1Outcome.masteredCount, 30); // A0 (10) + A1 (10) + A2 (10)
    assert.equal(b1Outcome.lockedCount, 39); // B1-02..C2-10

    const profileB1 = await getProfile(db);
    assert.equal(profileB1.cefr_level, 'B1');
    assert.equal(profileB1.current_unit_id, 'B1-01');
    assert.equal(profileB1.placement_completed, true);
    assert.equal(profileB1.speech_rate, 1.0);

    const a2Last = await getUnitById(db, 'A2-10');
    const b1First = await getUnitById(db, 'B1-01');
    const b1Second = await getUnitById(db, 'B1-02');
    assert.equal(a2Last?.status, 'mastered');
    assert.equal(a2Last?.mastery_score, 100);
    assert.equal(b1First?.status, 'in_progress');
    assert.equal(b1First?.mastery_score, 0);
    assert.equal(b1Second?.status, 'locked');

    // Re-running placement from scratch (A0) resets cleanly
    const a0Outcome = await applyPlacementResult(db, {
      cefrLevel: 'A0',
      nowIso: '2026-11-30T10:05:00.000Z',
    });
    assert.equal(a0Outcome.startUnitId, 'A0-01');
    assert.equal(a0Outcome.masteredCount, 0);
    assert.equal(a0Outcome.lockedCount, 69);

    const stats = await getCurriculumStats(db);
    assert.equal(stats.mastered, 0);
    assert.equal(stats.inProgress, 1);
    assert.equal(stats.locked, 69);
    const profileA0 = await getProfile(db);
    assert.equal(profileA0.speech_rate, 0.75);
  });

  it('enforces 75/100 cap, blocks premature/low-score mastery, and promotes unit + CEFR band at >= 80/100', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    // Place user at A0-10 (last unit of A0)
    await applyPlacementResult(db, {
      cefrLevel: 'A0',
      startUnitId: 'A0-10',
      nowIso: '2026-11-30T11:00:00.000Z',
    });

    // Turn 1: +25 -> 25
    const t1 = await applyTurnProgress(db, {
      unitId: 'A0-10',
      practiceMode: 'normal_unit',
      response: makeTurnResponse({ unit_progress_delta: 25 }),
      nowIso: '2026-11-30T11:01:00.000Z',
    });
    assert.equal(t1.newScore, 25);
    assert.equal(t1.challengeUnlocked, false);
    assert.equal(t1.masteredNow, false);

    // Side practice (shadowing / mistake_drill) must NOT modify unit mastery_score
    const shadow = await applyTurnProgress(db, {
      unitId: 'A0-10',
      practiceMode: 'shadowing',
      response: makeTurnResponse({ unit_progress_delta: 25, unit_mastered: true, mini_challenge_score: 100 }),
      nowIso: '2026-11-30T11:02:00.000Z',
    });
    assert.equal(shadow.newScore, 25);
    assert.equal(shadow.masteredNow, false);

    // Turn 2 & Turn 3: reach cap 75 even if LLM tries to set unit_mastered=true prematurely
    await applyTurnProgress(db, {
      unitId: 'A0-10',
      practiceMode: 'normal_unit',
      response: makeTurnResponse({ unit_progress_delta: 25 }),
      nowIso: '2026-11-30T11:03:00.000Z',
    });
    const t3 = await applyTurnProgress(db, {
      unitId: 'A0-10',
      practiceMode: 'normal_unit',
      response: makeTurnResponse({
        unit_progress_delta: 25,
        unit_mastered: true,
        mini_challenge_score: 95,
      }),
      nowIso: '2026-11-30T11:04:00.000Z',
    });
    assert.equal(t3.newScore, NORMAL_MASTERY_CAP);
    assert.equal(t3.challengeUnlocked, true);
    assert.equal(t3.masteredNow, false);

    // Mini-challenge attempt with 79/100 (< 80) MUST fail promotion
    const failChallenge = await applyTurnProgress(db, {
      unitId: 'A0-10',
      practiceMode: 'normal_unit',
      response: makeTurnResponse({
        unit_progress_delta: 10,
        unit_mastered: true,
        mini_challenge_score: CHALLENGE_PASS_SCORE - 1,
      }),
      nowIso: '2026-11-30T11:05:00.000Z',
    });
    assert.equal(failChallenge.masteredNow, false);
    assert.equal((await getUnitById(db, 'A0-10'))?.status, 'in_progress');

    // Mini-challenge attempt with 85/100 (>= 80) promotes A0-10 -> unlocks A1-01 -> sets CEFR A1
    const passChallenge = await applyTurnProgress(db, {
      unitId: 'A0-10',
      practiceMode: 'normal_unit',
      response: makeTurnResponse({
        unit_progress_delta: 25,
        unit_mastered: true,
        mini_challenge_score: 85,
      }),
      nowIso: '2026-11-30T11:06:00.000Z',
    });
    assert.equal(passChallenge.masteredNow, true);
    assert.equal(passChallenge.nextUnitId, 'A1-01');
    assert.equal(passChallenge.nextCefrLevel, 'A1');

    const completedUnit = await getUnitById(db, 'A0-10');
    const unlockedUnit = await getUnitById(db, 'A1-01');
    const updatedProfile = await getProfile(db);

    assert.equal(completedUnit?.status, 'mastered');
    assert.equal(completedUnit?.mastery_score, 85);
    assert.equal(unlockedUnit?.status, 'in_progress');
    assert.equal(unlockedUnit?.mastery_score, 0);
    assert.equal(updatedProfile.cefr_level, 'A1');
    assert.equal(updatedProfile.current_unit_id, 'A1-01');
    assert.ok(updatedProfile.xp >= 150);
  });
});
