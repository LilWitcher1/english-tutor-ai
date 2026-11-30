import type { MistakeCategory, MistakeRecord } from '../../domain/types';
import type { SqlBindValue, SqlDatabase } from '../types';

interface RawMistakeRow {
  id: number;
  user_said: string;
  corrected: string;
  natural_native_version: string;
  explanation_es: string;
  category: MistakeCategory;
  times_seen: number;
  next_review_date: string;
  resolved: number;
  unit_id: string | null;
  normalized_key: string;
  srs_interval_days: number;
  consecutive_correct: number;
  last_seen_at: string;
  created_at: string;
}

export interface UpsertMistakeInput {
  userSaid: string;
  corrected: string;
  naturalNativeVersion: string;
  explanationEs: string;
  category: MistakeCategory;
  unitId?: string | null;
  nowIso?: string;
}

function mapMistakeRow(row: RawMistakeRow): MistakeRecord {
  return {
    id: row.id,
    user_said: row.user_said,
    corrected: row.corrected,
    natural_native_version: row.natural_native_version,
    explanation_es: row.explanation_es,
    category: row.category,
    times_seen: row.times_seen,
    next_review_date: row.next_review_date,
    resolved: row.resolved === 1,
    unit_id: row.unit_id,
    normalized_key: row.normalized_key,
    srs_interval_days: row.srs_interval_days,
    consecutive_correct: row.consecutive_correct,
    last_seen_at: row.last_seen_at,
    created_at: row.created_at,
  };
}

export function normalizeMistakeKey(
  category: MistakeCategory,
  corrected: string
): string {
  const normalized = corrected
    .trim()
    .toLowerCase()
    .replace(/[.!?,;:]+$/g, '')
    .replace(/\s+/g, ' ');
  return `${category}::${normalized}`;
}

function addDaysIso(baseIso: string, days: number): string {
  const baseMs = Date.parse(baseIso);
  const validMs = Number.isNaN(baseMs) ? Date.now() : baseMs;
  return new Date(validMs + days * 86_400_000).toISOString();
}

export async function upsertMistake(
  db: SqlDatabase,
  input: UpsertMistakeInput
): Promise<MistakeRecord> {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const key = normalizeMistakeKey(input.category, input.corrected);
  const nextReviewDate = addDaysIso(nowIso, 1);

  const existing = await db.getFirstAsync<RawMistakeRow>(
    'SELECT * FROM mistake_bank WHERE normalized_key = ?',
    [key]
  );

  if (existing) {
    await db.runAsync(
      `UPDATE mistake_bank
       SET user_said = ?,
           corrected = ?,
           natural_native_version = ?,
           explanation_es = ?,
           times_seen = times_seen + 1,
           next_review_date = ?,
           resolved = 0,
           srs_interval_days = 1,
           consecutive_correct = 0,
           unit_id = COALESCE(?, unit_id),
           last_seen_at = ?
       WHERE id = ?`,
      [
        input.userSaid.trim(),
        input.corrected.trim(),
        input.naturalNativeVersion.trim(),
        input.explanationEs.trim(),
        nextReviewDate,
        input.unitId ?? null,
        nowIso,
        existing.id,
      ]
    );

    const updated = await db.getFirstAsync<RawMistakeRow>(
      'SELECT * FROM mistake_bank WHERE id = ?',
      [existing.id]
    );
    if (!updated) {
      throw new Error(`Failed to reload updated mistake id=${existing.id}`);
    }
    return mapMistakeRow(updated);
  }

  const insertResult = await db.runAsync(
    `INSERT INTO mistake_bank (
      user_said, corrected, natural_native_version, explanation_es, category,
      times_seen, next_review_date, resolved, unit_id, normalized_key,
      srs_interval_days, consecutive_correct, last_seen_at, created_at
    ) VALUES (?, ?, ?, ?, ?, 1, ?, 0, ?, ?, 1, 0, ?, ?)`,
    [
      input.userSaid.trim(),
      input.corrected.trim(),
      input.naturalNativeVersion.trim(),
      input.explanationEs.trim(),
      input.category,
      nextReviewDate,
      input.unitId ?? null,
      key,
      nowIso,
      nowIso,
    ]
  );

  const inserted = await db.getFirstAsync<RawMistakeRow>(
    'SELECT * FROM mistake_bank WHERE id = ?',
    [insertResult.lastInsertRowId]
  );
  if (!inserted) {
    throw new Error('Failed to retrieve inserted mistake record.');
  }
  return mapMistakeRow(inserted);
}

export async function getMistakeById(
  db: SqlDatabase,
  id: number
): Promise<MistakeRecord | null> {
  const row = await db.getFirstAsync<RawMistakeRow>(
    'SELECT * FROM mistake_bank WHERE id = ?',
    [id]
  );
  return row ? mapMistakeRow(row) : null;
}

export async function updateMistakeSrsProgress(
  db: SqlDatabase,
  params: {
    id: number;
    srsIntervalDays: number;
    consecutiveCorrect: number;
    nextReviewDate: string;
    resolved: boolean;
    lastSeenAt: string;
  }
): Promise<MistakeRecord | null> {
  await db.runAsync(
    `UPDATE mistake_bank
     SET srs_interval_days = ?,
         consecutive_correct = ?,
         next_review_date = ?,
         resolved = ?,
         last_seen_at = ?
     WHERE id = ?`,
    [
      params.srsIntervalDays,
      params.consecutiveCorrect,
      params.nextReviewDate,
      params.resolved ? 1 : 0,
      params.lastSeenAt,
      params.id,
    ]
  );
  return getMistakeById(db, params.id);
}

export async function getPendingMistakes(
  db: SqlDatabase,
  limit: number = 5,
  asOfIso: string = new Date().toISOString()
): Promise<MistakeRecord[]> {
  const safeLimit = Math.max(1, Math.min(limit, 50));
  const rows = await db.getAllAsync<RawMistakeRow>(
    `SELECT * FROM mistake_bank
     WHERE resolved = 0
     ORDER BY
       CASE WHEN next_review_date <= ? THEN 0 ELSE 1 END ASC,
       times_seen DESC,
       last_seen_at DESC
     LIMIT ?`,
    [asOfIso, safeLimit]
  );
  return rows.map(mapMistakeRow);
}

export async function getAllMistakes(
  db: SqlDatabase,
  filter?: { category?: MistakeCategory; resolved?: boolean }
): Promise<MistakeRecord[]> {
  const conditions: string[] = [];
  const params: SqlBindValue[] = [];

  if (filter?.category) {
    conditions.push('category = ?');
    params.push(filter.category);
  }
  if (filter?.resolved !== undefined) {
    conditions.push('resolved = ?');
    params.push(filter.resolved ? 1 : 0);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = await db.getAllAsync<RawMistakeRow>(
    `SELECT * FROM mistake_bank ${whereClause}
     ORDER BY resolved ASC, next_review_date ASC, times_seen DESC`,
    params
  );
  return rows.map(mapMistakeRow);
}

export async function getMistakeCounts(
  db: SqlDatabase,
  asOfIso: string = new Date().toISOString()
): Promise<{ total: number; active: number; due: number; resolved: number }> {
  const row = await db.getFirstAsync<{
    total: number;
    active: number;
    due: number;
    resolved: number;
  }>(
    `SELECT
       COUNT(*) AS total,
       COALESCE(SUM(CASE WHEN resolved = 0 THEN 1 ELSE 0 END), 0) AS active,
       COALESCE(SUM(CASE WHEN resolved = 0 AND next_review_date <= ? THEN 1 ELSE 0 END), 0) AS due,
       COALESCE(SUM(CASE WHEN resolved = 1 THEN 1 ELSE 0 END), 0) AS resolved
     FROM mistake_bank`,
    [asOfIso]
  );

  return {
    total: row?.total ?? 0,
    active: row?.active ?? 0,
    due: row?.due ?? 0,
    resolved: row?.resolved ?? 0,
  };
}
