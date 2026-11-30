import { getUnitById } from '../db/repositories/curriculumRepo';
import {
  addXpAndUpdateStreak,
  getProfile,
} from '../db/repositories/profileRepo';
import type { SqlDatabase } from '../db/types';
import type { TutorTurnResponse } from './tutorSchemas';
import type { CEFRLevel, PracticeMode } from './types';

export const NORMAL_MASTERY_CAP = 75;
export const CHALLENGE_PASS_SCORE = 80;
export const UNIT_MASTERED_XP = 100;
export const TURN_PRACTICE_XP = 15;
export const SIDE_PRACTICE_XP = 10;

export function defaultSpeechRateForLevel(level: CEFRLevel): number {
  if (level === 'A0' || level === 'A1') {
    return 0.75;
  }
  return 1.0;
}

export interface ApplyTurnProgressResult {
  previousScore: number;
  newScore: number;
  challengeUnlocked: boolean;
  masteredNow: boolean;
  nextUnitId: string | null;
  nextCefrLevel: CEFRLevel;
}

export async function applyTurnProgress(
  db: SqlDatabase,
  params: {
    unitId: string;
    response: TutorTurnResponse;
    practiceMode: PracticeMode;
    nowIso?: string;
  }
): Promise<ApplyTurnProgressResult> {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const [unit, profile] = await Promise.all([
    getUnitById(db, params.unitId),
    getProfile(db),
  ]);

  if (!unit) {
    throw new Error(`Unit not found: ${params.unitId}`);
  }

  if (params.practiceMode !== 'normal_unit') {
    await addXpAndUpdateStreak(db, SIDE_PRACTICE_XP, nowIso);
    return {
      previousScore: unit.mastery_score,
      newScore: unit.mastery_score,
      challengeUnlocked: unit.mastery_score >= NORMAL_MASTERY_CAP,
      masteredNow: false,
      nextUnitId: null,
      nextCefrLevel: profile.cefr_level,
    };
  }

  if (unit.status === 'mastered') {
    return {
      previousScore: unit.mastery_score,
      newScore: unit.mastery_score,
      challengeUnlocked: false,
      masteredNow: false,
      nextUnitId: null,
      nextCefrLevel: profile.cefr_level,
    };
  }

  // Normal phase: capped strictly at 75/100; premature unit_mastered=true is ignored.
  if (unit.mastery_score < NORMAL_MASTERY_CAP) {
    const safeDelta = Math.max(
      0,
      Math.min(25, Math.round(params.response.unit_progress_delta))
    );
    const newScore = Math.min(NORMAL_MASTERY_CAP, unit.mastery_score + safeDelta);

    await db.runAsync(
      'UPDATE curriculum_units SET mastery_score = ? WHERE id = ?',
      [newScore, unit.id]
    );
    await addXpAndUpdateStreak(db, TURN_PRACTICE_XP, nowIso);

    return {
      previousScore: unit.mastery_score,
      newScore,
      challengeUnlocked: newScore >= NORMAL_MASTERY_CAP,
      masteredNow: false,
      nextUnitId: null,
      nextCefrLevel: profile.cefr_level,
    };
  }

  // Final mini-challenge phase: requires explicit unit_mastered=true AND score >= 80.
  const challengeScore = Math.max(
    0,
    Math.min(100, Math.round(params.response.mini_challenge_score))
  );
  const passedChallenge =
    params.response.unit_mastered === true &&
    challengeScore >= CHALLENGE_PASS_SCORE;

  if (!passedChallenge) {
    await addXpAndUpdateStreak(db, TURN_PRACTICE_XP, nowIso);
    return {
      previousScore: unit.mastery_score,
      newScore: unit.mastery_score,
      challengeUnlocked: true,
      masteredNow: false,
      nextUnitId: null,
      nextCefrLevel: profile.cefr_level,
    };
  }

  const finalScore = Math.max(CHALLENGE_PASS_SCORE, challengeScore);
  let nextUnitId: string | null = null;
  let nextCefrLevel: CEFRLevel = profile.cefr_level;

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE curriculum_units
       SET status = 'mastered', mastery_score = ?, completed_at = ?
       WHERE id = ?`,
      [finalScore, nowIso, unit.id]
    );

    const nextRow = await db.getFirstAsync<{
      id: string;
      cefr_level: CEFRLevel;
    }>(
      'SELECT id, cefr_level FROM curriculum_units WHERE order_index = ? LIMIT 1',
      [unit.order_index + 1]
    );

    if (nextRow) {
      nextUnitId = nextRow.id;
      nextCefrLevel = nextRow.cefr_level;

      await db.runAsync(
        `UPDATE curriculum_units
         SET status = 'in_progress', mastery_score = 0, completed_at = NULL
         WHERE id = ?`,
        [nextRow.id]
      );

      if (profile.speech_rate_manual_override) {
        await db.runAsync(
          `UPDATE user_profile
           SET current_unit_id = ?, cefr_level = ?, updated_at = ?
           WHERE id = 1`,
          [nextRow.id, nextRow.cefr_level, nowIso]
        );
      } else {
        await db.runAsync(
          `UPDATE user_profile
           SET current_unit_id = ?, cefr_level = ?, speech_rate = ?, updated_at = ?
           WHERE id = 1`,
          [
            nextRow.id,
            nextRow.cefr_level,
            defaultSpeechRateForLevel(nextRow.cefr_level),
            nowIso,
          ]
        );
      }
    } else {
      nextCefrLevel = 'C2';
      await db.runAsync(
        "UPDATE user_profile SET cefr_level = 'C2', updated_at = ? WHERE id = 1",
        [nowIso]
      );
    }
  });

  await addXpAndUpdateStreak(db, UNIT_MASTERED_XP, nowIso);

  return {
    previousScore: unit.mastery_score,
    newScore: finalScore,
    challengeUnlocked: false,
    masteredNow: true,
    nextUnitId,
    nextCefrLevel,
  };
}
