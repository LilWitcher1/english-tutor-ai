import type {
  SessionChunkItem,
  TutorCorrection,
} from '../../domain/tutorSchemas';
import type {
  ChatHistoryDaySummary,
  ChatHistoryEntry,
} from '../../domain/types';
import type { SqlDatabase } from '../types';

export interface AppendChatHistoryInput {
  dayKey?: string;
  sessionUid: string;
  unitId: string | null;
  role: 'user' | 'tutor';
  textEn: string;
  textEsHint?: string | null;
  corrections?: readonly TutorCorrection[] | null;
  pronunciationTip?: string | null;
  ukDifference?: string | null;
  connectedSpeechTip?: string | null;
  turn8MiniSummary?: string | null;
  sessionChunks?: readonly SessionChunkItem[] | null;
  createdAt?: string;
}

/**
 * Formats a Date into local YYYY-MM-DD so daily chat history aligns with the user's calendar day.
 */
export function getLocalDayKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseHistoryCorrections(
  json: string | null | undefined
): TutorCorrection[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? (parsed as TutorCorrection[]) : [];
  } catch {
    return [];
  }
}

export function parseHistoryChunks(
  json: string | null | undefined
): SessionChunkItem[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? (parsed as SessionChunkItem[]) : [];
  } catch {
    return [];
  }
}

export async function appendChatHistoryEntry(
  db: SqlDatabase,
  input: AppendChatHistoryInput
): Promise<ChatHistoryEntry> {
  const createdAt = input.createdAt ?? new Date().toISOString();
  const dayKey = input.dayKey?.trim() || getLocalDayKey(new Date(createdAt));
  const correctionsJson =
    input.corrections && input.corrections.length > 0
      ? JSON.stringify(input.corrections)
      : null;
  const chunksJson =
    input.sessionChunks && input.sessionChunks.length > 0
      ? JSON.stringify(input.sessionChunks)
      : null;

  const res = await db.runAsync(
    `INSERT INTO chat_history (
      day_key, session_uid, unit_id, role, text_en, text_es_hint,
      corrections_json, pronunciation_tip, uk_difference,
      connected_speech_tip, turn_8_mini_summary, session_chunks_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      dayKey,
      input.sessionUid,
      input.unitId,
      input.role,
      input.textEn,
      input.textEsHint ?? null,
      correctionsJson,
      input.pronunciationTip ?? null,
      input.ukDifference ?? null,
      input.connectedSpeechTip ?? null,
      input.turn8MiniSummary ?? null,
      chunksJson,
      createdAt,
    ]
  );

  const row = await db.getFirstAsync<ChatHistoryEntry>(
    'SELECT * FROM chat_history WHERE id = ?',
    [res.lastInsertRowId]
  );
  if (!row) {
    throw new Error('Failed to retrieve appended chat_history entry.');
  }
  return row;
}

export async function listChatHistoryDays(
  db: SqlDatabase,
  limit: number = 60
): Promise<ChatHistoryDaySummary[]> {
  const safeLimit = Math.min(Math.max(1, Math.round(limit)), 365);
  return db.getAllAsync<ChatHistoryDaySummary>(
    `SELECT
      day_key,
      COUNT(*) AS message_count,
      (
        SELECT c2.unit_id
        FROM chat_history c2
        WHERE c2.day_key = chat_history.day_key AND c2.unit_id IS NOT NULL
        ORDER BY c2.id DESC
        LIMIT 1
      ) AS last_unit_id,
      MIN(created_at) AS first_created_at,
      MAX(created_at) AS last_created_at
     FROM chat_history
     GROUP BY day_key
     ORDER BY day_key DESC
     LIMIT ?`,
    [safeLimit]
  );
}

export async function getChatHistoryByDay(
  db: SqlDatabase,
  dayKey: string
): Promise<ChatHistoryEntry[]> {
  return db.getAllAsync<ChatHistoryEntry>(
    `SELECT * FROM chat_history
     WHERE day_key = ?
     ORDER BY id ASC`,
    [dayKey]
  );
}

export async function getTodayChatHistory(
  db: SqlDatabase,
  now: Date = new Date()
): Promise<ChatHistoryEntry[]> {
  return getChatHistoryByDay(db, getLocalDayKey(now));
}
