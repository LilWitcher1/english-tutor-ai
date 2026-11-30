import type { AnyGeminiModelId } from '../../config/envCore';
import { estimateTieredCallCost } from '../../config/pricing';
import type { ApiCallType, ApiKeyTier, ApiUsageRecord } from '../../domain/types';
import type { SqlDatabase } from '../types';

export interface LogApiUsageInput {
  callType: ApiCallType;
  model: AnyGeminiModelId;
  keyTier: ApiKeyTier;
  inputTokens: number;
  outputTokens: number;
  thoughtTokens?: number;
  audioDurationMs?: number;
  createdAt?: string;
}

export interface MonthlyUsageSummary {
  yearMonth: string;
  callsCount: number;
  freeCallsCount: number;
  paidCallsCount: number;
  chatCallsCount: number;
  ttsCallsCount: number;
  ttsFreeCallsCount: number;
  ttsPaidCallsCount: number;
  ttsPaidCostEur: number;
  inputTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  estimatedCostUsd: number;
  estimatedCostEur: number;
}

export async function logApiUsage(
  db: SqlDatabase,
  input: LogApiUsageInput
): Promise<ApiUsageRecord> {
  const createdAt = input.createdAt ?? new Date().toISOString();
  const parsedDate = new Date(createdAt);
  const costDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  const safeInputTokens = Math.max(0, Math.round(input.inputTokens));
  const safeOutputTokens = Math.max(0, Math.round(input.outputTokens));
  const safeThoughtTokens = Math.max(0, Math.round(input.thoughtTokens ?? 0));
  const safeAudioMs = Math.max(0, Math.round(input.audioDurationMs ?? 0));

  const { usd, eur } = estimateTieredCallCost(
    input.keyTier,
    input.model,
    safeInputTokens,
    safeOutputTokens,
    costDate,
    undefined,
    safeThoughtTokens
  );

  const res = await db.runAsync(
    `INSERT INTO api_usage_log (
      call_type, model, key_tier, input_tokens, output_tokens, thought_tokens,
      audio_duration_ms, estimated_cost_usd, estimated_cost_eur, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.callType,
      input.model,
      input.keyTier,
      safeInputTokens,
      safeOutputTokens,
      safeThoughtTokens,
      safeAudioMs,
      usd,
      eur,
      createdAt,
    ]
  );

  const row = await db.getFirstAsync<ApiUsageRecord>(
    'SELECT * FROM api_usage_log WHERE id = ?',
    [res.lastInsertRowId]
  );
  if (!row) {
    throw new Error('Failed to retrieve logged API usage record.');
  }
  return row;
}

export async function getMonthlyUsageSummary(
  db: SqlDatabase,
  yearMonth: string = new Date().toISOString().slice(0, 7)
): Promise<MonthlyUsageSummary> {
  const row = await db.getFirstAsync<{
    calls_count: number;
    free_calls_count: number;
    paid_calls_count: number;
    chat_calls_count: number;
    tts_calls_count: number;
    tts_free_calls_count: number;
    tts_paid_calls_count: number;
    tts_paid_cost_eur: number;
    input_tokens: number;
    output_tokens: number;
    thought_tokens: number;
    estimated_cost_usd: number;
    estimated_cost_eur: number;
  }>(
    `SELECT
       COUNT(*) AS calls_count,
       COALESCE(SUM(CASE WHEN key_tier = 'free' THEN 1 ELSE 0 END), 0) AS free_calls_count,
       COALESCE(SUM(CASE WHEN key_tier = 'paid' THEN 1 ELSE 0 END), 0) AS paid_calls_count,
       COALESCE(SUM(CASE WHEN call_type != 'tts' THEN 1 ELSE 0 END), 0) AS chat_calls_count,
       COALESCE(SUM(CASE WHEN call_type = 'tts' THEN 1 ELSE 0 END), 0) AS tts_calls_count,
       COALESCE(SUM(CASE WHEN call_type = 'tts' AND key_tier = 'free' THEN 1 ELSE 0 END), 0) AS tts_free_calls_count,
       COALESCE(SUM(CASE WHEN call_type = 'tts' AND key_tier = 'paid' THEN 1 ELSE 0 END), 0) AS tts_paid_calls_count,
       COALESCE(SUM(CASE WHEN call_type = 'tts' AND key_tier = 'paid' THEN estimated_cost_eur ELSE 0 END), 0) AS tts_paid_cost_eur,
       COALESCE(SUM(input_tokens), 0) AS input_tokens,
       COALESCE(SUM(output_tokens), 0) AS output_tokens,
       COALESCE(SUM(thought_tokens), 0) AS thought_tokens,
       COALESCE(SUM(CASE WHEN key_tier = 'paid' THEN estimated_cost_usd ELSE 0 END), 0) AS estimated_cost_usd,
       COALESCE(SUM(CASE WHEN key_tier = 'paid' THEN estimated_cost_eur ELSE 0 END), 0) AS estimated_cost_eur
     FROM api_usage_log
     WHERE substr(created_at, 1, 7) = ?`,
    [yearMonth]
  );

  return {
    yearMonth,
    callsCount: row?.calls_count ?? 0,
    freeCallsCount: row?.free_calls_count ?? 0,
    paidCallsCount: row?.paid_calls_count ?? 0,
    chatCallsCount: row?.chat_calls_count ?? 0,
    ttsCallsCount: row?.tts_calls_count ?? 0,
    ttsFreeCallsCount: row?.tts_free_calls_count ?? 0,
    ttsPaidCallsCount: row?.tts_paid_calls_count ?? 0,
    ttsPaidCostEur: Number((row?.tts_paid_cost_eur ?? 0).toFixed(6)),
    inputTokens: row?.input_tokens ?? 0,
    outputTokens: row?.output_tokens ?? 0,
    thoughtTokens: row?.thought_tokens ?? 0,
    estimatedCostUsd: Number((row?.estimated_cost_usd ?? 0).toFixed(6)),
    estimatedCostEur: Number((row?.estimated_cost_eur ?? 0).toFixed(6)),
  };
}
