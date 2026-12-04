import { getCachedStoredApiKeys } from './apiKeyStore';
import {
  resolveDualEnvStatus,
  type EnvSource,
  type EnvStatus,
} from './envCore';

export {
  clearStoredApiKeys,
  hydrateStoredApiKeys,
  saveStoredApiKeys,
  subscribeApiKeyChanges,
} from './apiKeyStore';
export {
  DEFAULT_GEMINI_TTS_MODEL,
  type AnyGeminiModelId,
  type EnvSource,
  type EnvStatus,
  type GeminiModelId,
  type GeminiTtsModelId,
  type KeySlotStatus,
} from './envCore';

interface ExtraConfig {
  geminiApiKeyFree?: string;
  geminiApiKeyPaid?: string;
  geminiDefaultModel?: string;
}

export interface GeminiKeyPair {
  freeKey: string | null;
  paidKey: string | null;
}

function readExpoExtra(): ExtraConfig | null {
  const isReactNative =
    typeof navigator !== 'undefined' && navigator.product === 'ReactNative';
  if (!isReactNative) {
    return null;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-constants') as {
      default?: { expoConfig?: { extra?: ExtraConfig } };
      expoConfig?: { extra?: ExtraConfig };
    };
    const constants = mod.default ?? mod;
    return constants?.expoConfig?.extra ?? null;
  } catch {
    return null;
  }
}

function readKeyValue(
  storedValue: string | null | undefined,
  extraValue: string | undefined,
  envNames: readonly string[]
): { value: string | undefined; source: EnvSource } {
  const trimmedStored = storedValue?.trim();
  if (trimmedStored) {
    return { value: trimmedStored, source: 'secure_store' };
  }

  const trimmedExtra = extraValue?.trim();
  if (trimmedExtra) {
    return { value: trimmedExtra, source: 'expo_extra' };
  }

  if (typeof process !== 'undefined' && process.env) {
    for (const name of envNames) {
      const candidate = process.env[name]?.trim();
      if (candidate) {
        return { value: candidate, source: 'process_env' };
      }
    }
  }

  return { value: undefined, source: 'missing' };
}

function readRawDualEnv() {
  const stored = getCachedStoredApiKeys();
  const extra = readExpoExtra();
  const free = readKeyValue(stored.freeKey, extra?.geminiApiKeyFree, [
    'EXPO_PUBLIC_GEMINI_API_KEY_FREE',
    'GEMINI_API_KEY_FREE',
  ]);
  const paid = readKeyValue(stored.paidKey, extra?.geminiApiKeyPaid, [
    'EXPO_PUBLIC_GEMINI_API_KEY_PAID',
    'GEMINI_API_KEY_PAID',
  ]);

  const rawModel =
    extra?.geminiDefaultModel?.trim() ||
    (typeof process !== 'undefined'
      ? process.env?.GEMINI_DEFAULT_MODEL?.trim()
      : undefined) ||
    'gemini-3.8-flash';

  return { free, paid, rawModel };
}

export function getEnvStatus(): EnvStatus {
  const { free, paid, rawModel } = readRawDualEnv();
  return resolveDualEnvStatus({
    freeKey: free.value,
    freeSource: free.source,
    paidKey: paid.value,
    paidSource: paid.source,
    rawModel,
  });
}

export function getGeminiKeys(): GeminiKeyPair {
  const { free, paid, rawModel } = readRawDualEnv();
  const status = resolveDualEnvStatus({
    freeKey: free.value,
    freeSource: free.source,
    paidKey: paid.value,
    paidSource: paid.source,
    rawModel,
  });

  const freeKey =
    status.free.configured && free.value ? free.value.trim() : null;
  const paidKey =
    status.paid.configured && paid.value ? paid.value.trim() : null;

  if (!freeKey && !paidKey) {
    if (status.free.isPlaceholder || status.paid.isPlaceholder) {
      throw new Error(
        'Tu clave de Gemini contiene un valor de ejemplo. Pega una clave real (AQ. o AIza...) en Ajustes → Claves API o en .env.'
      );
    }
    if (status.free.invalidFormat || status.paid.invalidFormat) {
      throw new Error(
        'La clave de Gemini tiene un formato no válido. Debe empezar por "AQ." o "AIza".'
      );
    }
    throw new Error(
      'Falta configurar al menos una clave API (GEMINI_API_KEY_FREE o GEMINI_API_KEY_PAID). Pega tu clave de Google AI Studio en Ajustes → Claves API de Gemini (o en el archivo .env local en desarrollo).'
    );
  }

  return {
    freeKey,
    paidKey,
  };
}

export function getGeminiApiKey(): string {
  const keys = getGeminiKeys();
  return keys.freeKey ?? keys.paidKey ?? '';
}
