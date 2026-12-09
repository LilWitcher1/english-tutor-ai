import type { SqlDatabase } from '../types';

export function formatLocalDayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function getCompletedDailySteps(
  db: SqlDatabase,
  dayKey: string = formatLocalDayKey()
): Promise<string[]> {
  const rows = await db.getAllAsync<{ step_id: string }>(
    `SELECT step_id FROM daily_plan_progress
     WHERE day_key = ?
     ORDER BY completed_at ASC`,
    [dayKey]
  );
  return rows.map((r) => r.step_id);
}

export async function markDailyStepCompleted(
  db: SqlDatabase,
  dayKey: string,
  stepId: string
): Promise<void> {
  const nowIso = new Date().toISOString();
  await db.runAsync(
    `INSERT OR IGNORE INTO daily_plan_progress (day_key, step_id, completed_at)
     VALUES (?, ?, ?)`,
    [dayKey, stepId, nowIso]
  );
}

export async function unmarkDailyStepCompleted(
  db: SqlDatabase,
  dayKey: string,
  stepId: string
): Promise<void> {
  await db.runAsync(
    `DELETE FROM daily_plan_progress
     WHERE day_key = ? AND step_id = ?`,
    [dayKey, stepId]
  );
}

/** Toggles completion status for a daily plan step and returns its new state. */
export async function toggleDailyStepCompleted(
  db: SqlDatabase,
  dayKey: string,
  stepId: string
): Promise<boolean> {
  const existing = await db.getFirstAsync<{ step_id: string }>(
    `SELECT step_id FROM daily_plan_progress
     WHERE day_key = ? AND step_id = ?`,
    [dayKey, stepId]
  );
  if (existing) {
    await unmarkDailyStepCompleted(db, dayKey, stepId);
    return false;
  }
  await markDailyStepCompleted(db, dayKey, stepId);
  return true;
}
