import type { GeminiModelId } from '../config/envCore';
import {
  clearActiveTurns,
  getSessionTurnsForSummary,
  saveSessionSummary,
} from '../db/repositories/sessionRepo';
import type { SqlDatabase } from '../db/types';
import type {
  ApiKeyTier,
  CEFRLevel,
  CurriculumUnit,
  SessionSummary,
} from '../domain/types';
import type { GeminiService } from './geminiService';

export const MIN_TURNS_FOR_SESSION_SUMMARY = 2;

export type SessionSummaryGenerator = Pick<
  GeminiService,
  'generateSessionSummary'
>;

export type FinalizeSessionResult =
  | {
      summarized: false;
      reason: 'insufficient_turns';
      turnsCount: number;
    }
  | {
      summarized: true;
      summary: SessionSummary;
      keyTier: ApiKeyTier;
      turnsCount: number;
    };

export async function finalizeSessionIfNeeded(
  db: SqlDatabase,
  geminiService: SessionSummaryGenerator,
  params: {
    sessionUid: string;
    unit: CurriculumUnit | null;
    cefrLevel: CEFRLevel;
    startedAtMs: number;
    nowMs?: number;
    modelOverride?: GeminiModelId;
  }
): Promise<FinalizeSessionResult> {
  const turns = await getSessionTurnsForSummary(db, params.sessionUid, 16);

  if (turns.length < MIN_TURNS_FOR_SESSION_SUMMARY) {
    await clearActiveTurns(db, params.sessionUid);
    return {
      summarized: false,
      reason: 'insufficient_turns',
      turnsCount: turns.length,
    };
  }

  const endMs = params.nowMs ?? Date.now();
  const durationSeconds = Math.max(
    1,
    Math.round((endMs - params.startedAtMs) / 1000)
  );

  const generated = await geminiService.generateSessionSummary({
    unit: params.unit,
    cefrLevel: params.cefrLevel,
    turns,
    durationSeconds,
    modelOverride: params.modelOverride,
  });

  const createdAt = new Date(endMs).toISOString();
  const summary = await saveSessionSummary(db, {
    unitId: params.unit?.id ?? null,
    cefrLevel: params.cefrLevel,
    summaryText: generated.data.summary_text,
    understoodWell: generated.data.understood_well,
    pendingTopics: generated.data.pending_topics,
    turnsCount: turns.length,
    durationSeconds,
    createdAt,
  });

  await clearActiveTurns(db, params.sessionUid);

  return {
    summarized: true,
    summary,
    keyTier: generated.keyTier,
    turnsCount: turns.length,
  };
}
