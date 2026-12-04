export type GeminiModelId = 'gemini-3.8-flash' | 'gemini-3.5-flash-lite';

export type GeminiTtsModelId =
  | 'gemini-3.8-flash-lite-tts'
  | 'gemini-3.8-flash-tts';

export type AnyGeminiModelId = GeminiModelId | GeminiTtsModelId;

export const DEFAULT_GEMINI_TTS_MODEL: GeminiTtsModelId =
  'gemini-3.8-flash-lite-tts';

export type EnvSource = 'secure_store' | 'expo_extra' | 'process_env' | 'missing';

export interface KeySlotStatus {
  configured: boolean;
  present: boolean;
  isPlaceholder: boolean;
  invalidFormat: boolean;
  maskedKey: string | null;
  source: EnvSource;
}

export interface EnvStatus {
  configured: boolean;
  isPlaceholder: boolean;
  maskedKey: string | null;
  free: KeySlotStatus;
  paid: KeySlotStatus;
  activeModel: GeminiModelId;
  source: EnvSource;
}

const VALID_KEY_PREFIXES = ['AIza', 'AQ.'] as const;

const PLACEHOLDER_FRAGMENTS = [
  'pega_aqui',
  'tu_clave',
  'your_api_key',
  'changeme',
  'placeholder',
  'example',
];

export function hasValidGeminiKeyPrefix(rawKey: string): boolean {
  const trimmed = rawKey.trim();
  return VALID_KEY_PREFIXES.some((prefix) => trimmed.startsWith(prefix));
}

export function maskApiKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.length < 12) {
    return '****';
  }
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

export function isPlaceholderApiKey(rawKey: string | undefined | null): boolean {
  if (!rawKey) {
    return true;
  }
  const trimmed = rawKey.trim();
  if (trimmed.length < 20) {
    return true;
  }
  const lower = trimmed.toLowerCase();
  return PLACEHOLDER_FRAGMENTS.some((fragment) => lower.includes(fragment));
}

export function isValidGeminiApiKey(rawKey: string | undefined | null): boolean {
  if (!rawKey) {
    return false;
  }
  const trimmed = rawKey.trim();
  return !isPlaceholderApiKey(trimmed) && hasValidGeminiKeyPrefix(trimmed);
}

export function normalizeModelId(rawModel: string | undefined | null): GeminiModelId {
  if (rawModel?.trim() === 'gemini-3.5-flash-lite') {
    return 'gemini-3.5-flash-lite';
  }
  return 'gemini-3.8-flash';
}

export function resolveKeySlotStatus(
  rawKey: string | undefined | null,
  source: EnvSource
): KeySlotStatus {
  const trimmed = rawKey?.trim() ?? '';
  if (!trimmed) {
    return {
      configured: false,
      present: false,
      isPlaceholder: false,
      invalidFormat: false,
      maskedKey: null,
      source: 'missing',
    };
  }

  const placeholder = isPlaceholderApiKey(trimmed);
  const validPrefix = hasValidGeminiKeyPrefix(trimmed);
  const invalidFormat = !placeholder && !validPrefix;
  const configured = !placeholder && validPrefix;

  return {
    configured,
    present: true,
    isPlaceholder: placeholder,
    invalidFormat,
    maskedKey: configured ? maskApiKey(trimmed) : null,
    source: source === 'missing' ? 'process_env' : source,
  };
}

export function resolveDualEnvStatus(params: {
  freeKey: string | undefined | null;
  freeSource: EnvSource;
  paidKey?: string | undefined | null;
  paidSource?: EnvSource;
  rawModel?: string | undefined | null;
}): EnvStatus {
  const free = resolveKeySlotStatus(params.freeKey, params.freeSource);
  const paid = resolveKeySlotStatus(
    params.paidKey ?? undefined,
    params.paidSource ?? 'missing'
  );
  const activeModel = normalizeModelId(params.rawModel);

  return {
    configured: free.configured || paid.configured,
    isPlaceholder:
      !free.configured &&
      !paid.configured &&
      (free.isPlaceholder || paid.isPlaceholder),
    maskedKey: free.maskedKey ?? paid.maskedKey,
    free,
    paid,
    activeModel,
    source: free.configured ? free.source : paid.source,
  };
}

export function resolveEnvStatus(
  rawKey: string | undefined | null,
  rawModel: string | undefined | null,
  source: EnvSource
): EnvStatus {
  return resolveDualEnvStatus({
    freeKey: rawKey,
    freeSource: source,
    paidKey: undefined,
    paidSource: 'missing',
    rawModel,
  });
}
