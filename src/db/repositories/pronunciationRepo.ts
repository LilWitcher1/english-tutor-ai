import type { PronunciationPracticeRecord } from '../../domain/types';
import type { SqlDatabase } from '../types';

interface RawPronunciationRow {
  id: number;
  mistake_id: number | null;
  unit_id: string | null;
  target_text: string;
  pattern_label_es: string;
  passed: number;
  used_ai_eval: number;
  feedback_es: string | null;
  created_at: string;
}

export interface RecordPronunciationInput {
  mistakeId?: number | null;
  unitId?: string | null;
  targetText: string;
  patternLabelEs: string;
  passed: boolean;
  usedAiEval: boolean;
  feedbackEs?: string | null;
  createdAt?: string;
}

function mapPronunciationRow(
  row: RawPronunciationRow
): PronunciationPracticeRecord {
  return {
    id: row.id,
    mistake_id: row.mistake_id,
    unit_id: row.unit_id,
    target_text: row.target_text,
    pattern_label_es: row.pattern_label_es,
    passed: row.passed === 1,
    used_ai_eval: row.used_ai_eval === 1,
    feedback_es: row.feedback_es,
    created_at: row.created_at,
  };
}

/** Logs a completed pronunciation drill attempt to SQLite without fabricating acoustic metrics. */
export async function recordPronunciationAttempt(
  db: SqlDatabase,
  input: RecordPronunciationInput
): Promise<PronunciationPracticeRecord> {
  const createdAt = input.createdAt ?? new Date().toISOString();
  const res = await db.runAsync(
    `INSERT INTO pronunciation_practice_log (
      mistake_id, unit_id, target_text, pattern_label_es,
      passed, used_ai_eval, feedback_es, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.mistakeId ?? null,
      input.unitId ?? null,
      input.targetText.trim(),
      input.patternLabelEs.trim(),
      input.passed ? 1 : 0,
      input.usedAiEval ? 1 : 0,
      input.feedbackEs?.trim() ? input.feedbackEs.trim() : null,
      createdAt,
    ]
  );

  const row = await db.getFirstAsync<RawPronunciationRow>(
    'SELECT * FROM pronunciation_practice_log WHERE id = ?',
    [res.lastInsertRowId]
  );
  if (!row) {
    throw new Error('No se pudo recuperar el registro de práctica fonética.');
  }
  return mapPronunciationRow(row);
}

export async function listRecentPronunciationAttempts(
  db: SqlDatabase,
  limit: number = 60
): Promise<PronunciationPracticeRecord[]> {
  const safeLimit = Math.max(1, Math.min(limit, 200));
  const rows = await db.getAllAsync<RawPronunciationRow>(
    `SELECT * FROM pronunciation_practice_log
     ORDER BY created_at DESC, id DESC
     LIMIT ?`,
    [safeLimit]
  );
  return rows.map(mapPronunciationRow);
}

export async function listTodayPronunciationAttempts(
  db: SqlDatabase,
  dayKey: string
): Promise<PronunciationPracticeRecord[]> {
  const rows = await db.getAllAsync<RawPronunciationRow>(
    `SELECT * FROM pronunciation_practice_log
     WHERE substr(created_at, 1, 10) = ?
     ORDER BY created_at DESC, id DESC`,
    [dayKey]
  );
  return rows.map(mapPronunciationRow);
}
