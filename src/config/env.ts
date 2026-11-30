import {
  resolveDualEnvStatus,
  type EnvSource,
  type EnvStatus,
} from './envCore';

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
  freeKey: string;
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
  extraValue: string | undefined,
  envNames: readonly string[]
): { value: string | undefined; source: EnvSource } {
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
  const extra = readExpoExtra();
  const free = readKeyValue(extra?.geminiApiKeyFree, [
    'EXPO_PUBLIC_GEMINI_API_KEY_FREE',
    'GEMINI_API_KEY_FREE',
  ]);
  const paid = readKeyValue(extra?.geminiApiKeyPaid, [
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

  if (!status.free.configured || !free.value) {
    if (status.free.isPlaceholder) {
      throw new Error(
        'GEMINI_API_KEY_FREE contiene un valor de ejemplo. Pega tu clave real (AQ. o AIza...) en .env y reinicia la app.'
      );
    }
    if (status.free.invalidFormat) {
      throw new Error(
        'GEMINI_API_KEY_FREE tiene un formato no válido. Debe empezar por "AQ." o "AIza".'
      );
    }
    throw new Error(
      'Falta GEMINI_API_KEY_FREE en el archivo .env. Copia .env.example a .env, añade tu clave gratuita y reinicia Expo.'
    );
  }

  const paidKey =
    status.paid.configured && paid.value ? paid.value.trim() : null;

  return {
    freeKey: free.value.trim(),
    paidKey,
  };
}

export function getGeminiApiKey(): string {
  return getGeminiKeys().freeKey;
}
