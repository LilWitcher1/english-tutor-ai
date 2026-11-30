import type { ApiKeyTier } from '../domain/types';
import type { AnyGeminiModelId } from './envCore';

export interface ModelRatesUsdPer1M {
  inputPer1M: number;
  outputPer1M: number;
}

/**
 * Validados en vivo contra GET /v1beta/models en la Gemini Developer API.
 */
export const VALID_GEMINI_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
] as const;

export const VALID_GEMINI_TTS_MODELS = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
] as const;

export const DEFAULT_USD_TO_EUR = 0.92;
export const DEFAULT_MONTHLY_BUDGET_EUR = 10.0;

const FLASH_38_PRICE_CUTOVER_UTC = Date.UTC(2027, 0, 1, 0, 0, 0);

export function getModelRatesUsdPer1M(
  model: AnyGeminiModelId,
  date: Date = new Date()
): ModelRatesUsdPer1M {
  const isPost2027 = date.getTime() >= FLASH_38_PRICE_CUTOVER_UTC;

  if (model === 'gemini-3.8-flash-lite-tts') {
    return isPost2027
      ? { inputPer1M: 1.0, outputPer1M: 12.0 }
      : { inputPer1M: 0.5, outputPer1M: 6.0 };
  }

  if (model === 'gemini-3.8-flash-tts') {
    return isPost2027
      ? { inputPer1M: 1.0, outputPer1M: 18.0 }
      : { inputPer1M: 0.5, outputPer1M: 9.0 };
  }

  if (model === 'gemini-3.5-flash-lite') {
    return {
      inputPer1M: 0.30,
      outputPer1M: 2.50,
    };
  }

  if (isPost2027) {
    return {
      inputPer1M: 1.50,
      outputPer1M: 7.50,
    };
  }

  return {
    inputPer1M: 0.75,
    outputPer1M: 3.75,
  };
}

export function estimateCallCost(
  model: AnyGeminiModelId,
  inputTokens: number,
  outputTokens: number,
  date: Date = new Date(),
  usdToEur: number = DEFAULT_USD_TO_EUR,
  thoughtTokens: number = 0
): { usd: number; eur: number } {
  const safeInput = Math.max(0, inputTokens);
  const safeOutput = Math.max(0, outputTokens) + Math.max(0, thoughtTokens);
  const rates = getModelRatesUsdPer1M(model, date);

  const usd =
    (safeInput / 1_000_000) * rates.inputPer1M +
    (safeOutput / 1_000_000) * rates.outputPer1M;
  const eur = usd * usdToEur;

  return {
    usd: Number(usd.toFixed(8)),
    eur: Number(eur.toFixed(8)),
  };
}

export function estimateTieredCallCost(
  keyTier: ApiKeyTier,
  model: AnyGeminiModelId,
  inputTokens: number,
  outputTokens: number,
  date: Date = new Date(),
  usdToEur: number = DEFAULT_USD_TO_EUR,
  thoughtTokens: number = 0
): { usd: number; eur: number } {
  if (keyTier === 'free') {
    return { usd: 0, eur: 0 };
  }
  return estimateCallCost(
    model,
    inputTokens,
    outputTokens,
    date,
    usdToEur,
    thoughtTokens
  );
}
