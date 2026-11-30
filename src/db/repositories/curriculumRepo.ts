import {
  CEFR_LEVELS,
  type CEFRLevel,
  type CurriculumLevelStats,
  type CurriculumStats,
  type CurriculumUnit,
  type UnitStatus,
} from '../../domain/types';
import type { SqlDatabase } from '../types';

interface RawUnitRow {
  id: string;
  cefr_level: CEFRLevel;
  order_index: number;
  title: string;
  grammar_focus: string;
  vocabulary_target: string;
  status: UnitStatus;
  mastery_score: number;
  completed_at: string | null;
  phonetics_focus: string;
  speaking_scenario: string;
  mini_challenge_prompt: string;
  estimated_minutes: number;
}

function parseVocabularyTarget(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function mapUnitRow(row: RawUnitRow): CurriculumUnit {
  return {
    id: row.id,
    cefr_level: row.cefr_level,
    order_index: row.order_index,
    title: row.title,
    grammar_focus: row.grammar_focus,
    vocabulary_target: parseVocabularyTarget(row.vocabulary_target),
    status: row.status,
    mastery_score: row.mastery_score,
    completed_at: row.completed_at,
    phonetics_focus: row.phonetics_focus,
    speaking_scenario: row.speaking_scenario,
    mini_challenge_prompt: row.mini_challenge_prompt,
    estimated_minutes: row.estimated_minutes,
  };
}

export async function getAllUnits(db: SqlDatabase): Promise<CurriculumUnit[]> {
  const rows = await db.getAllAsync<RawUnitRow>(
    'SELECT * FROM curriculum_units ORDER BY order_index ASC'
  );
  return rows.map(mapUnitRow);
}

export async function getUnitById(
  db: SqlDatabase,
  unitId: string
): Promise<CurriculumUnit | null> {
  const row = await db.getFirstAsync<RawUnitRow>(
    'SELECT * FROM curriculum_units WHERE id = ?',
    [unitId]
  );
  return row ? mapUnitRow(row) : null;
}

export async function getCurrentUnit(
  db: SqlDatabase
): Promise<CurriculumUnit | null> {
  const inProgressRow = await db.getFirstAsync<RawUnitRow>(
    "SELECT * FROM curriculum_units WHERE status = 'in_progress' ORDER BY order_index ASC LIMIT 1"
  );
  if (inProgressRow) {
    return mapUnitRow(inProgressRow);
  }

  const profileRow = await db.getFirstAsync<{ current_unit_id: string | null }>(
    'SELECT current_unit_id FROM user_profile WHERE id = 1'
  );
  if (profileRow?.current_unit_id) {
    return getUnitById(db, profileRow.current_unit_id);
  }

  return null;
}

export async function getLastMasteredUnits(
  db: SqlDatabase,
  limit: number = 10
): Promise<CurriculumUnit[]> {
  const safeLimit = Math.max(1, Math.min(limit, 50));
  const rows = await db.getAllAsync<RawUnitRow>(
    `SELECT * FROM curriculum_units
     WHERE status = 'mastered'
     ORDER BY COALESCE(completed_at, '') DESC, order_index DESC
     LIMIT ?`,
    [safeLimit]
  );
  return rows.map(mapUnitRow).reverse();
}

export async function getCurriculumStats(
  db: SqlDatabase
): Promise<CurriculumStats> {
  const byLevel = {} as Record<CEFRLevel, CurriculumLevelStats>;
  for (const level of CEFR_LEVELS) {
    byLevel[level] = { total: 0, mastered: 0, inProgress: 0, locked: 0 };
  }

  const rows = await db.getAllAsync<{
    cefr_level: CEFRLevel;
    status: UnitStatus;
    count: number;
  }>(
    'SELECT cefr_level, status, COUNT(*) AS count FROM curriculum_units GROUP BY cefr_level, status'
  );

  let total = 0;
  let mastered = 0;
  let inProgress = 0;
  let locked = 0;

  for (const row of rows) {
    const bucket = byLevel[row.cefr_level];
    if (!bucket) continue;

    bucket.total += row.count;
    total += row.count;

    if (row.status === 'mastered') {
      bucket.mastered += row.count;
      mastered += row.count;
    } else if (row.status === 'in_progress') {
      bucket.inProgress += row.count;
      inProgress += row.count;
    } else {
      bucket.locked += row.count;
      locked += row.count;
    }
  }

  return {
    total,
    mastered,
    inProgress,
    locked,
    byLevel,
  };
}
