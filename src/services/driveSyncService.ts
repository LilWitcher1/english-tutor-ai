import type { SecureKeyStorageAdapter } from '../config/apiKeyStore';
import {
  getDriveSyncCredentials,
  isValidDriveSyncToken,
  isValidDriveSyncUrl,
  recordDriveSyncTimestamp,
} from '../config/driveSyncStore';
import type { SqlDatabase } from '../db/types';
import {
  BackupSnapshotZodSchema,
  exportDatabaseBackup,
  importDatabaseBackup,
  type BackupSnapshot,
  type BackupTableCounts,
} from './backupService';

const DEFAULT_SYNC_TIMEOUT_MS = 25_000;

interface AppsScriptResponse {
  ok?: boolean;
  error?: string;
  folderName?: string;
  fileName?: string;
  fileExists?: boolean;
  backupJson?: string | null;
  remoteExportedAt?: string | null;
  fileUpdatedAt?: string | null;
  fileId?: string | null;
}

export interface DriveSyncRequestOptions {
  fetchImpl?: typeof fetch;
  storage?: SecureKeyStorageAdapter;
  timeoutMs?: number;
  deviceName?: string;
  nowIso?: string;
}

export interface DriveSyncPingResult {
  folderName: string;
  fileName: string;
  fileExists: boolean;
  remoteExportedAt: string | null;
  fileUpdatedAt: string | null;
  fileId: string | null;
}

export interface DriveSyncPushResult {
  pushedAt: string;
  counts: BackupTableCounts;
  fileUpdatedAt: string | null;
  remoteExportedAt: string | null;
}

export interface DriveSyncPullResult {
  pulledAt: string;
  remoteExportedAt: string | null;
  counts: BackupTableCounts;
}

export interface DriveSyncRunResult {
  direction: 'pushed' | 'pulled' | 'up_to_date';
  syncedAt: string;
  counts?: BackupTableCounts;
  remoteExportedAt: string | null;
  fileUpdatedAt: string | null;
  messageEs: string;
}

interface SyncContentMeta {
  contentTsMs: number;
  hasProgress: boolean;
  xp: number;
  masteredUnits: number;
  mistakeCount: number;
  chatCount: number;
}

function parseIsoMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

async function getLocalSyncMeta(db: SqlDatabase): Promise<SyncContentMeta> {
  const [profileRow, masteredRow, mistakeRow, chatRow, summaryRow] =
    await Promise.all([
      db.getFirstAsync<{
        xp: number;
        placement_completed: number;
        last_session_at: string | null;
        updated_at: string;
      }>(
        'SELECT xp, placement_completed, last_session_at, updated_at FROM user_profile WHERE id = 1'
      ),
      db.getFirstAsync<{ c: number }>(
        "SELECT COUNT(id) AS c FROM curriculum_units WHERE status = 'mastered'"
      ),
      db.getFirstAsync<{ c: number }>(
        'SELECT COUNT(id) AS c FROM mistake_bank'
      ),
      db.getFirstAsync<{ c: number; latest: string | null }>(
        'SELECT COUNT(id) AS c, MAX(created_at) AS latest FROM chat_history'
      ),
      db.getFirstAsync<{ latest: string | null }>(
        'SELECT MAX(created_at) AS latest FROM session_summaries'
      ),
    ]);

  const xp = Number(profileRow?.xp ?? 0);
  const placementCompleted = Number(profileRow?.placement_completed ?? 0) === 1;
  const masteredUnits = Number(masteredRow?.c ?? 0);
  const mistakeCount = Number(mistakeRow?.c ?? 0);
  const chatCount = Number(chatRow?.c ?? 0);

  const contentTsMs = Math.max(
    parseIsoMs(profileRow?.updated_at),
    parseIsoMs(profileRow?.last_session_at),
    parseIsoMs(chatRow?.latest),
    parseIsoMs(summaryRow?.latest)
  );

  const hasProgress =
    placementCompleted ||
    xp > 0 ||
    masteredUnits > 0 ||
    mistakeCount > 0 ||
    chatCount > 0;

  return {
    contentTsMs,
    hasProgress,
    xp,
    masteredUnits,
    mistakeCount,
    chatCount,
  };
}

function getRemoteSyncMeta(snapshot: BackupSnapshot): SyncContentMeta {
  const profile = snapshot.tables.user_profile[0];
  const xp = Number(profile?.xp ?? 0);
  const placementCompleted = Boolean(profile?.placement_completed);
  const masteredUnits = snapshot.tables.curriculum_units.filter(
    (u) => u.status === 'mastered'
  ).length;
  const mistakeCount = snapshot.tables.mistake_bank.length;
  const chatCount = snapshot.tables.chat_history.length;

  let maxChatMs = 0;
  for (const row of snapshot.tables.chat_history) {
    const ms = parseIsoMs(row.created_at);
    if (ms > maxChatMs) maxChatMs = ms;
  }

  let maxSummaryMs = 0;
  for (const row of snapshot.tables.session_summaries) {
    const ms = parseIsoMs(row.created_at);
    if (ms > maxSummaryMs) maxSummaryMs = ms;
  }

  const contentTsMs = Math.max(
    parseIsoMs(profile?.updated_at),
    parseIsoMs(profile?.last_session_at),
    maxChatMs,
    maxSummaryMs
  );

  const hasProgress =
    placementCompleted ||
    xp > 0 ||
    masteredUnits > 0 ||
    mistakeCount > 0 ||
    chatCount > 0;

  return {
    contentTsMs,
    hasProgress,
    xp,
    masteredUnits,
    mistakeCount,
    chatCount,
  };
}

function resolveConfiguredCreds(): {
  endpointUrl: string;
  secretToken: string;
} {
  const creds = getDriveSyncCredentials();
  if (
    !isValidDriveSyncUrl(creds.endpointUrl) ||
    !isValidDriveSyncToken(creds.secretToken)
  ) {
    throw new Error(
      'Configura primero la URL Web de Apps Script y tu token secreto en Ajustes.'
    );
  }
  return {
    endpointUrl: creds.endpointUrl!,
    secretToken: creds.secretToken!,
  };
}

async function callAppsScript(
  payload: Record<string, unknown>,
  options?: DriveSyncRequestOptions
): Promise<AppsScriptResponse> {
  const { endpointUrl, secretToken } = resolveConfiguredCreds();
  const fetchFn = options?.fetchImpl ?? fetch;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_SYNC_TIMEOUT_MS;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchFn(endpointUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        ...payload,
        token: secretToken,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(
        `Google Apps Script respondió HTTP ${response.status}. Verifica la implementación web ("Cualquier usuario").`
      );
    }

    const text = await response.text();
    let parsed: AppsScriptResponse;
    try {
      parsed = JSON.parse(text) as AppsScriptResponse;
    } catch {
      throw new Error(
        'Google Apps Script no devolvió JSON válido. Revisa que publicaste la versión "Aplicación web" con acceso "Cualquier usuario".'
      );
    }

    if (!parsed.ok) {
      throw new Error(
        parsed.error || 'Error desconocido al conectar con Google Drive.'
      );
    }

    return parsed;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(
        'Tiempo de espera agotado al conectar con Google Drive. Inténtalo de nuevo.'
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function testDriveSyncConnection(
  options?: DriveSyncRequestOptions
): Promise<DriveSyncPingResult> {
  const res = await callAppsScript({ action: 'ping' }, options);
  return {
    folderName: res.folderName ?? 'English Tutor AI',
    fileName: res.fileName ?? 'english-tutor-progress.json',
    fileExists: Boolean(res.fileExists),
    remoteExportedAt: res.remoteExportedAt ?? null,
    fileUpdatedAt: res.fileUpdatedAt ?? null,
    fileId: res.fileId ?? null,
  };
}

export async function pushBackupToDrive(
  db: SqlDatabase,
  options?: DriveSyncRequestOptions
): Promise<DriveSyncPushResult> {
  const { json, snapshot, counts } = await exportDatabaseBackup(db);
  const res = await callAppsScript(
    {
      action: 'push',
      deviceName: options?.deviceName ?? 'unknown',
      backupJson: json,
    },
    options
  );

  const pushedAt = options?.nowIso ?? new Date().toISOString();
  await recordDriveSyncTimestamp(pushedAt, options?.storage);

  return {
    pushedAt,
    counts,
    fileUpdatedAt: res.fileUpdatedAt ?? null,
    remoteExportedAt: res.remoteExportedAt ?? snapshot.exported_at,
  };
}

export async function pullBackupFromDrive(
  db: SqlDatabase,
  options?: DriveSyncRequestOptions
): Promise<DriveSyncPullResult> {
  const res = await callAppsScript({ action: 'pull' }, options);
  if (!res.fileExists || !res.backupJson) {
    throw new Error(
      'Todavía no existe ninguna copia en Google Drive (English Tutor AI/english-tutor-progress.json). Sube primero tu progreso desde el otro dispositivo.'
    );
  }

  const counts = await importDatabaseBackup(db, res.backupJson);
  const pulledAt = options?.nowIso ?? new Date().toISOString();
  await recordDriveSyncTimestamp(pulledAt, options?.storage);

  return {
    pulledAt,
    remoteExportedAt: res.remoteExportedAt ?? null,
    counts,
  };
}

export async function syncBackupWithDrive(
  db: SqlDatabase,
  options?: DriveSyncRequestOptions
): Promise<DriveSyncRunResult> {
  const res = await callAppsScript({ action: 'pull' }, options);
  const nowIso = options?.nowIso ?? new Date().toISOString();

  if (!res.fileExists || !res.backupJson) {
    const pushed = await pushBackupToDrive(db, { ...options, nowIso });
    return {
      direction: 'pushed',
      syncedAt: pushed.pushedAt,
      counts: pushed.counts,
      remoteExportedAt: pushed.remoteExportedAt,
      fileUpdatedAt: pushed.fileUpdatedAt,
      messageEs: `Archivo creado en Google Drive (${pushed.counts.units} uds, ${pushed.counts.mistakes} errores SRS).`,
    };
  }

  const remoteSnapshot = BackupSnapshotZodSchema.parse(
    JSON.parse(res.backupJson)
  );
  const [localMeta, remoteMeta] = await Promise.all([
    getLocalSyncMeta(db),
    Promise.resolve(getRemoteSyncMeta(remoteSnapshot)),
  ]);

  let decision: 'pushed' | 'pulled' | 'up_to_date';
  if (!localMeta.hasProgress && remoteMeta.hasProgress) {
    decision = 'pulled';
  } else if (!remoteMeta.hasProgress && localMeta.hasProgress) {
    decision = 'pushed';
  } else {
    const diffMs = Math.abs(remoteMeta.contentTsMs - localMeta.contentTsMs);
    const sameState =
      diffMs <= 2000 &&
      remoteMeta.xp === localMeta.xp &&
      remoteMeta.chatCount === localMeta.chatCount &&
      remoteMeta.masteredUnits === localMeta.masteredUnits &&
      remoteMeta.mistakeCount === localMeta.mistakeCount;

    if (sameState) {
      decision = 'up_to_date';
    } else if (remoteMeta.contentTsMs > localMeta.contentTsMs) {
      decision = 'pulled';
    } else {
      decision = 'pushed';
    }
  }

  if (decision === 'up_to_date') {
    await recordDriveSyncTimestamp(nowIso, options?.storage);
    return {
      direction: 'up_to_date',
      syncedAt: nowIso,
      remoteExportedAt: res.remoteExportedAt ?? remoteSnapshot.exported_at,
      fileUpdatedAt: res.fileUpdatedAt ?? null,
      messageEs: 'Tu dispositivo y Google Drive ya están al día.',
    };
  }

  if (decision === 'pulled') {
    const counts = await importDatabaseBackup(db, res.backupJson);
    await recordDriveSyncTimestamp(nowIso, options?.storage);
    return {
      direction: 'pulled',
      syncedAt: nowIso,
      counts,
      remoteExportedAt: res.remoteExportedAt ?? remoteSnapshot.exported_at,
      fileUpdatedAt: res.fileUpdatedAt ?? null,
      messageEs: `Progreso más reciente descargado de Google Drive (${counts.units} uds, ${counts.mistakes} errores SRS).`,
    };
  }

  const pushed = await pushBackupToDrive(db, { ...options, nowIso });
  return {
    direction: 'pushed',
    syncedAt: pushed.pushedAt,
    counts: pushed.counts,
    remoteExportedAt: pushed.remoteExportedAt,
    fileUpdatedAt: pushed.fileUpdatedAt,
    messageEs: `Progreso local más reciente subido a Google Drive (${pushed.counts.units} uds, ${pushed.counts.mistakes} errores SRS).`,
  };
}

export async function maybeAutoPushToDrive(
  db: SqlDatabase,
  options?: DriveSyncRequestOptions
): Promise<{ attempted: boolean; ok: boolean; error?: string }> {
  const creds = getDriveSyncCredentials();
  if (
    !creds.autoSync ||
    !isValidDriveSyncUrl(creds.endpointUrl) ||
    !isValidDriveSyncToken(creds.secretToken)
  ) {
    return { attempted: false, ok: false };
  }

  try {
    await pushBackupToDrive(db, options);
    return { attempted: true, ok: true };
  } catch (err) {
    return {
      attempted: true,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
