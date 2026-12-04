import {
  hasValidGeminiKeyPrefix,
  isPlaceholderApiKey,
  isValidGeminiApiKey,
} from './envCore';

export const SECURE_STORE_FREE_KEY = 'english_tutor_gemini_api_key_free';
export const SECURE_STORE_PAID_KEY = 'english_tutor_gemini_api_key_paid';

export interface SecureKeyStorageAdapter {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export interface StoredApiKeys {
  freeKey: string | null;
  paidKey: string | null;
}

let cachedKeys: StoredApiKeys = {
  freeKey: null,
  paidKey: null,
};

const listeners = new Set<(keys: StoredApiKeys) => void>();

function notifyListeners(): void {
  const snapshot: StoredApiKeys = { ...cachedKeys };
  for (const listener of listeners) {
    listener(snapshot);
  }
}

function getDefaultStorageAdapter(): SecureKeyStorageAdapter | null {
  const isReactNative =
    typeof navigator !== 'undefined' && navigator.product === 'ReactNative';
  if (!isReactNative) {
    return null;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-secure-store') as Partial<SecureKeyStorageAdapter>;
    if (
      typeof mod.getItemAsync === 'function' &&
      typeof mod.setItemAsync === 'function' &&
      typeof mod.deleteItemAsync === 'function'
    ) {
      return mod as SecureKeyStorageAdapter;
    }
    return null;
  } catch {
    return null;
  }
}

function normalizeAndValidateInputKey(
  rawKey: string | null | undefined,
  label: string
): string | null | undefined {
  if (rawKey === undefined) {
    return undefined;
  }
  if (rawKey === null) {
    return null;
  }
  const trimmed = rawKey.trim();
  if (!trimmed) {
    return null;
  }
  if (isPlaceholderApiKey(trimmed)) {
    throw new Error(
      `${label} parece un texto de ejemplo o demasiado corto. Pega una clave real de Google AI Studio.`
    );
  }
  if (!hasValidGeminiKeyPrefix(trimmed) || !isValidGeminiApiKey(trimmed)) {
    throw new Error(
      `${label} no tiene un formato válido. Debe empezar por "AIza" o "AQ.".`
    );
  }
  return trimmed;
}

/**
 * Returns the latest hydrated/cached API keys stored on the device.
 */
export function getCachedStoredApiKeys(): StoredApiKeys {
  return { ...cachedKeys };
}

/**
 * Subscribes to changes in the on-device encrypted API keys cache.
 */
export function subscribeApiKeyChanges(
  listener: (keys: StoredApiKeys) => void
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Hydrates in-memory key cache from Android SecureStore (no-op outside React Native unless an adapter is provided).
 */
export async function hydrateStoredApiKeys(
  adapter?: SecureKeyStorageAdapter
): Promise<StoredApiKeys> {
  const storage = adapter ?? getDefaultStorageAdapter();
  if (!storage) {
    return { ...cachedKeys };
  }

  try {
    const [rawFree, rawPaid] = await Promise.all([
      storage.getItemAsync(SECURE_STORE_FREE_KEY),
      storage.getItemAsync(SECURE_STORE_PAID_KEY),
    ]);

    const freeTrimmed = rawFree?.trim() || null;
    const paidTrimmed = rawPaid?.trim() || null;

    cachedKeys = {
      freeKey: freeTrimmed && isValidGeminiApiKey(freeTrimmed) ? freeTrimmed : null,
      paidKey: paidTrimmed && isValidGeminiApiKey(paidTrimmed) ? paidTrimmed : null,
    };
  } catch {
    cachedKeys = { freeKey: null, paidKey: null };
  }

  notifyListeners();
  return { ...cachedKeys };
}

/**
 * Validates and persists Gemini API keys inside SecureStore, updating the in-memory cache immediately.
 */
export async function saveStoredApiKeys(
  input: { freeKey?: string | null; paidKey?: string | null },
  adapter?: SecureKeyStorageAdapter
): Promise<StoredApiKeys> {
  const nextFree = normalizeAndValidateInputKey(
    input.freeKey,
    'La clave gratuita (GEMINI_API_KEY_FREE)'
  );
  const nextPaid = normalizeAndValidateInputKey(
    input.paidKey,
    'La clave de pago (GEMINI_API_KEY_PAID)'
  );

  const storage = adapter ?? getDefaultStorageAdapter();
  if (!storage) {
    throw new Error(
      'El almacenamiento cifrado del dispositivo no está disponible en este entorno.'
    );
  }

  if (nextFree !== undefined) {
    if (nextFree === null) {
      await storage.deleteItemAsync(SECURE_STORE_FREE_KEY);
    } else {
      await storage.setItemAsync(SECURE_STORE_FREE_KEY, nextFree);
    }
  }

  if (nextPaid !== undefined) {
    if (nextPaid === null) {
      await storage.deleteItemAsync(SECURE_STORE_PAID_KEY);
    } else {
      await storage.setItemAsync(SECURE_STORE_PAID_KEY, nextPaid);
    }
  }

  cachedKeys = {
    freeKey: nextFree !== undefined ? nextFree : cachedKeys.freeKey,
    paidKey: nextPaid !== undefined ? nextPaid : cachedKeys.paidKey,
  };
  notifyListeners();
  return { ...cachedKeys };
}

/**
 * Deletes both stored Gemini API keys from SecureStore and clears the in-memory cache.
 */
export async function clearStoredApiKeys(
  adapter?: SecureKeyStorageAdapter
): Promise<StoredApiKeys> {
  const storage = adapter ?? getDefaultStorageAdapter();
  if (!storage) {
    throw new Error(
      'El almacenamiento cifrado del dispositivo no está disponible en este entorno.'
    );
  }

  await Promise.all([
    storage.deleteItemAsync(SECURE_STORE_FREE_KEY),
    storage.deleteItemAsync(SECURE_STORE_PAID_KEY),
  ]);

  cachedKeys = { freeKey: null, paidKey: null };
  notifyListeners();
  return { ...cachedKeys };
}

/**
 * Resets the module-level key cache for isolated unit tests without touching native storage.
 */
export function resetStoredApiKeysMemoryForTests(): void {
  cachedKeys = { freeKey: null, paidKey: null };
  notifyListeners();
}
