import type { SecureKeyStorageAdapter } from './apiKeyStore';

export const DRIVE_SYNC_URL_KEY = 'english_tutor_drive_sync_url';
export const DRIVE_SYNC_TOKEN_KEY = 'english_tutor_drive_sync_token';
export const DRIVE_SYNC_META_KEY = 'english_tutor_drive_sync_meta';
export const PLACEHOLDER_DRIVE_SYNC_TOKEN =
  'CAMBIA_ESTE_TOKEN_POR_UNO_LARGO_Y_SECRETO';

export interface DriveSyncStatus {
  configured: boolean;
  endpointUrl: string | null;
  maskedToken: string | null;
  autoSync: boolean;
  lastSyncedAt: string | null;
}

export interface DriveSyncCredentials {
  endpointUrl: string | null;
  secretToken: string | null;
  autoSync: boolean;
  lastSyncedAt: string | null;
}

interface StoredMeta {
  autoSync: boolean;
  lastSyncedAt: string | null;
}

const APPS_SCRIPT_URL_REGEX =
  /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

let cachedCreds: DriveSyncCredentials = {
  endpointUrl: null,
  secretToken: null,
  autoSync: true,
  lastSyncedAt: null,
};

const listeners = new Set<(status: DriveSyncStatus) => void>();

export function isValidDriveSyncUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  return APPS_SCRIPT_URL_REGEX.test(rawUrl.trim());
}

export function isValidDriveSyncToken(
  rawToken: string | null | undefined
): boolean {
  if (!rawToken) return false;
  const trimmed = rawToken.trim();
  if (trimmed.length < 12) return false;
  if (trimmed === PLACEHOLDER_DRIVE_SYNC_TOKEN) return false;
  return true;
}

export function maskSyncToken(rawToken: string | null | undefined): string | null {
  if (!rawToken) return null;
  const trimmed = rawToken.trim();
  if (!trimmed) return null;
  if (trimmed.length < 12) return '****';
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

function buildStatus(creds: DriveSyncCredentials): DriveSyncStatus {
  const configured =
    isValidDriveSyncUrl(creds.endpointUrl) &&
    isValidDriveSyncToken(creds.secretToken);
  return {
    configured,
    endpointUrl: creds.endpointUrl,
    maskedToken: maskSyncToken(creds.secretToken),
    autoSync: creds.autoSync,
    lastSyncedAt: creds.lastSyncedAt,
  };
}

function notifyListeners(): void {
  const status = buildStatus(cachedCreds);
  for (const listener of listeners) {
    listener(status);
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

function parseMeta(raw: string | null): StoredMeta {
  if (!raw) {
    return { autoSync: true, lastSyncedAt: null };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<StoredMeta>;
    return {
      autoSync: typeof parsed.autoSync === 'boolean' ? parsed.autoSync : true,
      lastSyncedAt:
        typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
    };
  } catch {
    return { autoSync: true, lastSyncedAt: null };
  }
}

export function getDriveSyncStatus(): DriveSyncStatus {
  return buildStatus(cachedCreds);
}

export function getDriveSyncCredentials(): DriveSyncCredentials {
  return { ...cachedCreds };
}

export function subscribeDriveSyncChanges(
  listener: (status: DriveSyncStatus) => void
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function hydrateDriveSyncConfig(
  adapter?: SecureKeyStorageAdapter
): Promise<DriveSyncStatus> {
  const storage = adapter ?? getDefaultStorageAdapter();
  if (!storage) {
    return buildStatus(cachedCreds);
  }

  try {
    const [rawUrl, rawToken, rawMeta] = await Promise.all([
      storage.getItemAsync(DRIVE_SYNC_URL_KEY),
      storage.getItemAsync(DRIVE_SYNC_TOKEN_KEY),
      storage.getItemAsync(DRIVE_SYNC_META_KEY),
    ]);

    const meta = parseMeta(rawMeta);
    const trimmedUrl = rawUrl?.trim() || null;
    const trimmedToken = rawToken?.trim() || null;

    cachedCreds = {
      endpointUrl: isValidDriveSyncUrl(trimmedUrl) ? trimmedUrl : null,
      secretToken: isValidDriveSyncToken(trimmedToken) ? trimmedToken : null,
      autoSync: meta.autoSync,
      lastSyncedAt: meta.lastSyncedAt,
    };
    notifyListeners();
  } catch {
    // Keep defaults if secure storage is inaccessible
  }

  return buildStatus(cachedCreds);
}

export async function saveDriveSyncConfig(
  input: {
    endpointUrl?: string | null;
    secretToken?: string | null;
    autoSync?: boolean;
  },
  adapter?: SecureKeyStorageAdapter
): Promise<DriveSyncStatus> {
  const storage = adapter ?? getDefaultStorageAdapter();
  if (!storage) {
    throw new Error(
      'El almacenamiento cifrado del dispositivo no está disponible en este entorno.'
    );
  }

  let nextUrl = cachedCreds.endpointUrl;
  if (input.endpointUrl !== undefined) {
    const trimmed = input.endpointUrl?.trim() ?? '';
    if (!trimmed) {
      nextUrl = null;
    } else if (!isValidDriveSyncUrl(trimmed)) {
      throw new Error(
        'La URL debe ser la implementación Web de Google Apps Script (https://script.google.com/macros/s/.../exec).'
      );
    } else {
      nextUrl = trimmed;
    }
  }

  let nextToken = cachedCreds.secretToken;
  if (input.secretToken !== undefined) {
    const trimmed = input.secretToken?.trim() ?? '';
    if (!trimmed) {
      nextToken = null;
    } else if (trimmed === PLACEHOLDER_DRIVE_SYNC_TOKEN) {
      throw new Error(
        'Cambia el token de ejemplo por una clave secreta personalizada.'
      );
    } else if (!isValidDriveSyncToken(trimmed)) {
      throw new Error(
        'El token secreto debe tener al menos 12 caracteres.'
      );
    } else {
      nextToken = trimmed;
    }
  }

  const nextAutoSync =
    input.autoSync !== undefined ? input.autoSync : cachedCreds.autoSync;
  const nextMeta: StoredMeta = {
    autoSync: nextAutoSync,
    lastSyncedAt: cachedCreds.lastSyncedAt,
  };

  if (input.endpointUrl !== undefined) {
    if (nextUrl === null) {
      await storage.deleteItemAsync(DRIVE_SYNC_URL_KEY);
    } else {
      await storage.setItemAsync(DRIVE_SYNC_URL_KEY, nextUrl);
    }
  }

  if (input.secretToken !== undefined) {
    if (nextToken === null) {
      await storage.deleteItemAsync(DRIVE_SYNC_TOKEN_KEY);
    } else {
      await storage.setItemAsync(DRIVE_SYNC_TOKEN_KEY, nextToken);
    }
  }

  await storage.setItemAsync(DRIVE_SYNC_META_KEY, JSON.stringify(nextMeta));

  cachedCreds = {
    endpointUrl: nextUrl,
    secretToken: nextToken,
    autoSync: nextAutoSync,
    lastSyncedAt: nextMeta.lastSyncedAt,
  };
  notifyListeners();
  return buildStatus(cachedCreds);
}

export async function recordDriveSyncTimestamp(
  iso: string,
  adapter?: SecureKeyStorageAdapter
): Promise<DriveSyncStatus> {
  const storage = adapter ?? getDefaultStorageAdapter();
  const nextMeta: StoredMeta = {
    autoSync: cachedCreds.autoSync,
    lastSyncedAt: iso,
  };

  if (storage) {
    await storage.setItemAsync(DRIVE_SYNC_META_KEY, JSON.stringify(nextMeta));
  }

  cachedCreds = {
    ...cachedCreds,
    lastSyncedAt: iso,
  };
  notifyListeners();
  return buildStatus(cachedCreds);
}

export async function clearDriveSyncConfig(
  adapter?: SecureKeyStorageAdapter
): Promise<DriveSyncStatus> {
  const storage = adapter ?? getDefaultStorageAdapter();
  if (!storage) {
    throw new Error(
      'El almacenamiento cifrado del dispositivo no está disponible en este entorno.'
    );
  }

  await Promise.all([
    storage.deleteItemAsync(DRIVE_SYNC_URL_KEY),
    storage.deleteItemAsync(DRIVE_SYNC_TOKEN_KEY),
    storage.deleteItemAsync(DRIVE_SYNC_META_KEY),
  ]);

  cachedCreds = {
    endpointUrl: null,
    secretToken: null,
    autoSync: true,
    lastSyncedAt: null,
  };
  notifyListeners();
  return buildStatus(cachedCreds);
}

export function resetDriveSyncMemoryForTests(): void {
  cachedCreds = {
    endpointUrl: null,
    secretToken: null,
    autoSync: true,
    lastSyncedAt: null,
  };
  notifyListeners();
}
