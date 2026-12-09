import type {
  ActiveSessionTurn,
  CEFRLevel,
  SessionSummary,
} from '../../domain/types';
import type { SqlDatabase } from '../types';

export interface AppendActiveTurnInput {
  sessionUid: string;
  role: 'user' | 'tutor';
  textContent: string;
  tutorEsHint?: string | null;
  pronunciationFeedback?: string | null;
  correctionsJson?: string | null;
  createdAt?: string;
}

export interface SaveSessionSummaryInput {
  unitId: string | null;
  cefrLevel: CEFRLevel;
  summaryText: string;
  understoodWell?: string | null;
  pendingTopics?: string | null;
  actionableJson?: string | null;
  turnsCount: number;
  durationSeconds: number;
  createdAt?: string;
}

export async function appendActiveTurn(
  db: SqlDatabase,
  input: AppendActiveTurnInput
): Promise<ActiveSessionTurn> {
  const createdAt = input.createdAt ?? new Date().toISOString();
  const maxRow = await db.getFirstAsync<{ max_turn: number | null }>(
    'SELECT MAX(turn_index) AS max_turn FROM active_session_turns WHERE session_uid = ?',
    [input.sessionUid]
  );
  const nextTurnIndex = (maxRow?.max_turn ?? 0) + 1;

  const res = await db.runAsync(
    `INSERT INTO active_session_turns (
      session_uid, turn_index, role, text_content,
      tutor_es_hint, pronunciation_feedback, corrections_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.sessionUid,
      nextTurnIndex,
      input.role,
      input.textContent,
      input.tutorEsHint ?? null,
      input.pronunciationFeedback ?? null,
      input.correctionsJson ?? null,
      createdAt,
    ]
  );

  const row = await db.getFirstAsync<ActiveSessionTurn>(
    'SELECT * FROM active_session_turns WHERE id = ?',
    [res.lastInsertRowId]
  );
  if (!row) {
    throw new Error('Failed to retrieve appended active session turn.');
  }
  return row;
}

export async function getRecentActiveTurns(
  db: SqlDatabase,
  sessionUid: string,
  limit: number = 8
): Promise<ActiveSessionTurn[]> {
  // Hard cap: never allow more than 8 turns to be sent to Gemini.
  const safeLimit = Math.min(Math.max(1, limit), 8);
  const rows = await db.getAllAsync<ActiveSessionTurn>(
    `SELECT * FROM active_session_turns
     WHERE session_uid = ?
     ORDER BY turn_index DESC
     LIMIT ?`,
    [sessionUid, safeLimit]
  );
  return rows.reverse();
}

export async function getSessionTurnsForSummary(
  db: SqlDatabase,
  sessionUid: string,
  limit: number = 16
): Promise<ActiveSessionTurn[]> {
  const safeLimit = Math.min(Math.max(1, limit), 32);
  const rows = await db.getAllAsync<ActiveSessionTurn>(
    `SELECT * FROM active_session_turns
     WHERE session_uid = ?
     ORDER BY turn_index DESC
     LIMIT ?`,
    [sessionUid, safeLimit]
  );
  return rows.reverse();
}

export async function countActiveTurns(
  db: SqlDatabase,
  sessionUid: string
): Promise<number> {
  const row = await db.getFirstAsync<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM active_session_turns WHERE session_uid = ?',
    [sessionUid]
  );
  return row?.cnt ?? 0;
}

export async function clearActiveTurns(
  db: SqlDatabase,
  sessionUid: string
): Promise<void> {
  await db.runAsync('DELETE FROM active_session_turns WHERE session_uid = ?', [
    sessionUid,
  ]);
}

export async function saveSessionSummary(
  db: SqlDatabase,
  input: SaveSessionSummaryInput
): Promise<SessionSummary> {
  const createdAt = input.createdAt ?? new Date().toISOString();
  const res = await db.runAsync(
    `INSERT INTO session_summaries (
      unit_id, cefr_level, summary_text, understood_well, pending_topics,
      actionable_json, turns_count, duration_seconds, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.unitId,
      input.cefrLevel,
      input.summaryText.trim(),
      input.understoodWell ?? null,
      input.pendingTopics ?? null,
      input.actionableJson ?? null,
      Math.max(0, input.turnsCount),
      Math.max(0, input.durationSeconds),
      createdAt,
    ]
  );

  const row = await db.getFirstAsync<SessionSummary>(
    'SELECT * FROM session_summaries WHERE id = ?',
    [res.lastInsertRowId]
  );
  if (!row) {
    throw new Error('Failed to retrieve saved session summary.');
  }
  return row;
}

export async function getLatestSessionSummary(
  db: SqlDatabase
): Promise<SessionSummary | null> {
  return db.getFirstAsync<SessionSummary>(
    'SELECT * FROM session_summaries ORDER BY created_at DESC, id DESC LIMIT 1'
  );
}
