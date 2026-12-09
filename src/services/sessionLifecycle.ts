import type { GeminiModelId } from '../config/envCore';
import {
  clearActiveTurns,
  getSessionTurnsForSummary,
  saveSessionSummary,
} from '../db/repositories/sessionRepo';
import type { SqlDatabase } from '../db/types';
import {
  buildLocalFallbackActionableSummary,
  extractSessionFacts,
} from '../domain/sessionSummaryHelpers';
import type { GeneratedSessionSummary } from '../domain/tutorSchemas';
import type {
  ActionableSessionSummary,
  ApiKeyTier,
  CEFRLevel,
  CurriculumUnit,
  LearningGoal,
  SessionSummary,
} from '../domain/types';
import type { GeminiCallResult, GeminiService } from './geminiService';

export const MIN_TURNS_FOR_SESSION_SUMMARY = 2;

export type SessionSummaryGeneratorData = Pick<
  GeneratedSessionSummary,
  'summary_text' | 'understood_well' | 'pending_topics'
> &
  Partial<
    Pick<
      GeneratedSessionSummary,
      | 'strengths_es'
      | 'improvements_es'
      | 'review_items'
      | 'next_session_recommendation_es'
    >
  >;

export interface SessionSummaryGenerator {
  generateSessionSummary(
    params: Parameters<GeminiService['generateSessionSummary']>[0]
  ): Promise<GeminiCallResult<SessionSummaryGeneratorData>>;
}

export type FinalizeSessionResult =
  | {
      summarized: false;
      reason: 'insufficient_turns';
      turnsCount: number;
    }
  | {
      summarized: true;
      summary: SessionSummary;
      actionable: ActionableSessionSummary;
      keyTier: ApiKeyTier | 'local';
      turnsCount: number;
    };

/**
 * Generates and stores an actionable post-session summary using Gemini, keeping active turns intact
 * if Gemini fails so the learner can retry or choose an explicit local fallback.
 */
export async function finalizeSessionIfNeeded(
  db: SqlDatabase,
  geminiService: SessionSummaryGenerator,
  params: {
    sessionUid: string;
    unit: CurriculumUnit | null;
    cefrLevel: CEFRLevel;
    learningGoal?: LearningGoal;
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
  const facts = extractSessionFacts(turns, durationSeconds);

  const generated = await geminiService.generateSessionSummary({
    unit: params.unit,
    cefrLevel: params.cefrLevel,
    learningGoal: params.learningGoal,
    turns,
    durationSeconds,
    modelOverride: params.modelOverride,
  });

  const d = generated.data;
  const rawStrengths = d.strengths_es ?? [];
  const rawImprovements = d.improvements_es ?? [];
  const rawReviewItems = d.review_items ?? [];
  const rawRecommendation = d.next_session_recommendation_es ?? '';

  const actionable: ActionableSessionSummary = {
    summary_text: d.summary_text.trim(),
    strengths_es:
      rawStrengths.length > 0
        ? rawStrengths
        : d.understood_well.trim()
          ? [d.understood_well.trim()]
          : [],
    improvements_es:
      rawImprovements.length > 0
        ? rawImprovements
        : d.pending_topics.trim()
          ? [d.pending_topics.trim()]
          : [],
    review_items:
      rawReviewItems.length > 0 ? rawReviewItems : facts.logged_review_items,
    next_session_recommendation_es:
      rawRecommendation.trim() ||
      d.pending_topics.trim() ||
      'Continúa practicando esta unidad en tu próxima sesión.',
    source: 'gemini',
    factual_stats: {
      duration_seconds: facts.duration_seconds,
      turns_count: facts.turns_count,
      user_turns_count: facts.user_turns_count,
      mistakes_logged_count: facts.mistakes_logged_count,
    },
  };

  const createdAt = new Date(endMs).toISOString();
  const summary = await saveSessionSummary(db, {
    unitId: params.unit?.id ?? null,
    cefrLevel: params.cefrLevel,
    summaryText: d.summary_text,
    understoodWell: d.understood_well,
    pendingTopics: d.pending_topics,
    actionableJson: JSON.stringify(actionable),
    turnsCount: turns.length,
    durationSeconds,
    createdAt,
  });

  await clearActiveTurns(db, params.sessionUid);

  return {
    summarized: true,
    summary,
    actionable,
    keyTier: generated.keyTier,
    turnsCount: turns.length,
  };
}

/**
 * Explicit offline/fallback session finalizer when AI summary fails or user is offline.
 */
export async function finalizeSessionLocallyFallback(
  db: SqlDatabase,
  params: {
    sessionUid: string;
    unit: CurriculumUnit | null;
    cefrLevel: CEFRLevel;
    startedAtMs: number;
    nowMs?: number;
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
  const actionable = buildLocalFallbackActionableSummary({
    unit: params.unit,
    turns,
    durationSeconds,
  });

  const createdAt = new Date(endMs).toISOString();
  const summary = await saveSessionSummary(db, {
    unitId: params.unit?.id ?? null,
    cefrLevel: params.cefrLevel,
    summaryText: actionable.summary_text,
    understoodWell: actionable.strengths_es.join(' · ') || null,
    pendingTopics: actionable.improvements_es.join(' · ') || null,
    actionableJson: JSON.stringify(actionable),
    turnsCount: turns.length,
    durationSeconds,
    createdAt,
  });

  await clearActiveTurns(db, params.sessionUid);

  return {
    summarized: true,
    summary,
    actionable,
    keyTier: 'local',
    turnsCount: turns.length,
  };
}
