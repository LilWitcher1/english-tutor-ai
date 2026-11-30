import type { CurriculumFile } from '../domain/types';
import type { SqlDatabase } from './types';

export interface SeedResult {
  insertedUnits: number;
  totalUnits: number;
}

export async function seedDatabase(
  db: SqlDatabase,
  curriculum: CurriculumFile
): Promise<SeedResult> {
  let insertedUnits = 0;

  await db.withTransactionAsync(async () => {
    const existingRows = await db.getAllAsync<{ id: string }>(
      'SELECT id FROM curriculum_units'
    );
    const existingIds = new Set(existingRows.map((row) => row.id));

    for (const unit of curriculum.units) {
      if (!existingIds.has(unit.id)) {
        insertedUnits += 1;
      }

      await db.runAsync(
        `INSERT INTO curriculum_units (
          id, cefr_level, order_index, title, grammar_focus, vocabulary_target,
          status, mastery_score, completed_at, phonetics_focus,
          speaking_scenario, mini_challenge_prompt, estimated_minutes
        ) VALUES (?, ?, ?, ?, ?, ?, 'locked', 0, NULL, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          cefr_level = excluded.cefr_level,
          order_index = excluded.order_index,
          title = excluded.title,
          grammar_focus = excluded.grammar_focus,
          vocabulary_target = excluded.vocabulary_target,
          phonetics_focus = excluded.phonetics_focus,
          speaking_scenario = excluded.speaking_scenario,
          mini_challenge_prompt = excluded.mini_challenge_prompt,
          estimated_minutes = excluded.estimated_minutes`,
        [
          unit.id,
          unit.cefr_level,
          unit.order_index,
          unit.title,
          unit.grammar_focus,
          JSON.stringify(unit.vocabulary_target),
          unit.phonetics_focus,
          unit.speaking_scenario,
          unit.mini_challenge_prompt,
          unit.estimated_minutes,
        ]
      );
    }

    const activeOrDone = await db.getFirstAsync<{ id: string }>(
      "SELECT id FROM curriculum_units WHERE status IN ('in_progress', 'mastered') LIMIT 1"
    );

    const firstUnitId = curriculum.units[0]?.id ?? 'A0-01';
    if (!activeOrDone) {
      await db.runAsync(
        "UPDATE curriculum_units SET status = 'in_progress' WHERE id = ?",
        [firstUnitId]
      );
    }

    const nowIso = new Date().toISOString();
    await db.runAsync(
      `INSERT OR IGNORE INTO user_profile (
        id, cefr_level, current_unit_id, xp, streak_days, speech_rate,
        placement_completed, last_session_at, tts_voice_id, preferred_model,
        monthly_budget_eur, hands_free_mode, speech_rate_manual_override,
        created_at, updated_at
      ) VALUES (
        1, 'A0', ?, 0, 0, 0.75,
        0, NULL, NULL, 'gemini-3.8-flash',
        10.0, 0, 0,
        ?, ?
      )`,
      [firstUnitId, nowIso, nowIso]
    );
  });

  return {
    insertedUnits,
    totalUnits: curriculum.units.length,
  };
}
