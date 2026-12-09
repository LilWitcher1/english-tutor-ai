import type {
  VocabHighlightItem,
  WordCorrectionItem,
} from '../../domain/interactiveText';
import type {
  ExplainAnswerResponse,
  TutorCorrection,
} from '../../domain/tutorSchemas';
import type { TutorEmotion } from '../../domain/types';
import type { SqlDatabase } from '../types';

export interface PersistedRoleplayMessage {
  id: string;
  role: 'bot' | 'user';
  textEn: string;
  textEsHint?: string;
  mood?: TutorEmotion;
  revealedText: boolean;
  revealedTranslation: boolean;
  vocabHighlights?: VocabHighlightItem[];
  wordCorrections?: WordCorrectionItem[];
  corrections: TutorCorrection[];
  pronunciationTip?: string | null;
  isCoachingPause?: boolean;
  explanation?: ExplainAnswerResponse;
}

export interface SavedRoleplaySession {
  scenarioId: string;
  messages: PersistedRoleplayMessage[];
  turnNumber: number;
  progressPct: number;
  completed: boolean;
  completedFeedback: string | null;
  xpAwardedTotal: number;
  updatedAt: string;
}

export type SaveRoleplaySessionInput = Omit<SavedRoleplaySession, 'updatedAt'>;

interface RoleplaySessionRow {
  scenario_id: string;
  messages_json: string;
  turn_number: number;
  progress_pct: number;
  completed: number;
  completed_feedback: string | null;
  xp_awarded_total: number;
  updated_at: string;
}

function safeParseMessages(raw: string): PersistedRoleplayMessage[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PersistedRoleplayMessage[]) : [];
  } catch {
    return [];
  }
}

function mapRow(row: RoleplaySessionRow): SavedRoleplaySession {
  return {
    scenarioId: row.scenario_id,
    messages: safeParseMessages(row.messages_json),
    turnNumber: row.turn_number,
    progressPct: row.progress_pct,
    completed: row.completed === 1,
    completedFeedback: row.completed_feedback,
    xpAwardedTotal: row.xp_awarded_total,
    updatedAt: row.updated_at,
  };
}

export async function listSavedRoleplaySessions(
  db: SqlDatabase
): Promise<SavedRoleplaySession[]> {
  const rows = await db.getAllAsync<RoleplaySessionRow>(
    'SELECT * FROM roleplay_sessions ORDER BY updated_at DESC'
  );
  return rows.map(mapRow);
}

export async function getSavedRoleplaySession(
  db: SqlDatabase,
  scenarioId: string
): Promise<SavedRoleplaySession | null> {
  const row = await db.getFirstAsync<RoleplaySessionRow>(
    'SELECT * FROM roleplay_sessions WHERE scenario_id = ?',
    [scenarioId]
  );
  return row ? mapRow(row) : null;
}

export async function saveRoleplaySession(
  db: SqlDatabase,
  input: SaveRoleplaySessionInput
): Promise<SavedRoleplaySession> {
  const nowIso = new Date().toISOString();
  const safeTurn = Math.max(1, Math.round(input.turnNumber));
  const safeProgress = Math.max(0, Math.min(100, Math.round(input.progressPct)));
  const safeXp = Math.max(0, Math.round(input.xpAwardedTotal));
  const messagesJson = JSON.stringify(input.messages);

  await db.runAsync(
    `INSERT INTO roleplay_sessions (
      scenario_id, messages_json, turn_number, progress_pct, completed,
      completed_feedback, xp_awarded_total, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(scenario_id) DO UPDATE SET
      messages_json = excluded.messages_json,
      turn_number = excluded.turn_number,
      progress_pct = excluded.progress_pct,
      completed = excluded.completed,
      completed_feedback = excluded.completed_feedback,
      xp_awarded_total = excluded.xp_awarded_total,
      updated_at = excluded.updated_at`,
    [
      input.scenarioId,
      messagesJson,
      safeTurn,
      safeProgress,
      input.completed ? 1 : 0,
      input.completedFeedback,
      safeXp,
      nowIso,
    ]
  );

  return {
    scenarioId: input.scenarioId,
    messages: input.messages,
    turnNumber: safeTurn,
    progressPct: safeProgress,
    completed: input.completed,
    completedFeedback: input.completedFeedback,
    xpAwardedTotal: safeXp,
    updatedAt: nowIso,
  };
}

export async function deleteRoleplaySession(
  db: SqlDatabase,
  scenarioId: string
): Promise<void> {
  await db.runAsync('DELETE FROM roleplay_sessions WHERE scenario_id = ?', [
    scenarioId,
  ]);
}
