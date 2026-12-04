import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import type { SecureKeyStorageAdapter } from '../config/apiKeyStore';
import {
  clearDriveSyncConfig,
  getDriveSyncStatus,
  hydrateDriveSyncConfig,
  isValidDriveSyncToken,
  isValidDriveSyncUrl,
  maskSyncToken,
  PLACEHOLDER_DRIVE_SYNC_TOKEN,
  resetDriveSyncMemoryForTests,
  saveDriveSyncConfig,
} from '../config/driveSyncStore';
import { appendChatHistoryEntry } from '../db/repositories/chatHistoryRepo';
import { getProfile, updateProfileSettings } from '../db/repositories/profileRepo';
import { applyMigrations, INIT_PRAGMAS_SQL } from '../db/schema';
import { seedDatabase } from '../db/seed';
import { validateCurriculum } from '../domain/curriculumSchema';
import { exportDatabaseBackup } from '../services/backupService';
import {
  maybeAutoPushToDrive,
  pullBackupFromDrive,
  pushBackupToDrive,
  syncBackupWithDrive,
  testDriveSyncConnection,
} from '../services/driveSyncService';
import { NodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

const VALID_URL =
  'https://script.google.com/macros/s/AKfycbxMockDeployId123456/exec';
const VALID_TOKEN = 'mi-token-secreto-2026-xyz';

function loadRealCurriculum() {
  const filePath = path.resolve(process.cwd(), 'curriculum_a0_c2.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return validateCurriculum(raw);
}

async function createSeededDb(): Promise<NodeSqliteAdapter> {
  const db = new NodeSqliteAdapter(':memory:');
  await db.execAsync(INIT_PRAGMAS_SQL);
  await applyMigrations(db);
  await seedDatabase(db, loadRealCurriculum());
  return db;
}

function createMemoryStorage(): {
  adapter: SecureKeyStorageAdapter;
  backing: Map<string, string>;
} {
  const backing = new Map<string, string>();
  const adapter: SecureKeyStorageAdapter = {
    getItemAsync: async (key) => backing.get(key) ?? null,
    setItemAsync: async (key, value) => {
      backing.set(key, value);
    },
    deleteItemAsync: async (key) => {
      backing.delete(key);
    },
  };
  return { adapter, backing };
}

function createFakeAppsScriptServer(expectedToken: string) {
  let remoteJson: string | null = null;
  let remoteUpdatedAt: string | null = null;
  let forceUnauthorized = false;

  const fetchImpl = (async (
    _url: string | URL | Request,
    init?: RequestInit
  ) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as {
      action?: string;
      token?: string;
      backupJson?: string;
    };

    if (forceUnauthorized || body.token !== expectedToken) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: 'Token inválido o sin configurar en Apps Script.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (body.action === 'ping') {
      return new Response(
        JSON.stringify({
          ok: true,
          folderName: 'English Tutor AI',
          fileName: 'english-tutor-progress.json',
          fileExists: Boolean(remoteJson),
          remoteExportedAt: remoteJson
            ? (JSON.parse(remoteJson) as { exported_at?: string }).exported_at ??
              null
            : null,
          fileUpdatedAt: remoteUpdatedAt,
          fileId: remoteJson ? 'drive-file-1' : null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (body.action === 'pull') {
      return new Response(
        JSON.stringify({
          ok: true,
          fileExists: Boolean(remoteJson),
          backupJson: remoteJson,
          remoteExportedAt: remoteJson
            ? (JSON.parse(remoteJson) as { exported_at?: string }).exported_at ??
              null
            : null,
          fileUpdatedAt: remoteUpdatedAt,
          fileId: remoteJson ? 'drive-file-1' : null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (body.action === 'push') {
      remoteJson = body.backupJson ?? null;
      remoteUpdatedAt = '2026-12-02T12:00:00.000Z';
      return new Response(
        JSON.stringify({
          ok: true,
          fileExists: true,
          remoteExportedAt: remoteJson
            ? (JSON.parse(remoteJson) as { exported_at?: string }).exported_at ??
              null
            : null,
          fileUpdatedAt: remoteUpdatedAt,
          fileId: 'drive-file-1',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify({ ok: false, error: 'Unknown action' }), {
      status: 200,
    });
  }) as unknown as typeof fetch;

  return {
    fetchImpl,
    getRemoteJson: () => remoteJson,
    setRemoteJson: (json: string | null) => {
      remoteJson = json;
      remoteUpdatedAt = json ? '2026-12-02T11:30:00.000Z' : null;
    },
    setForceUnauthorized: (val: boolean) => {
      forceUnauthorized = val;
    },
  };
}

const dbsToClose: NodeSqliteAdapter[] = [];

afterEach(() => {
  while (dbsToClose.length > 0) {
    dbsToClose.pop()?.close();
  }
  resetDriveSyncMemoryForTests();
});

describe('Phase 10 — Cross-platform Google Drive Sync via Apps Script (100% offline)', () => {
  it('validates Apps Script URL/token, masks secret, hydrates/clears securely, and excludes secrets from SQLite JSON backups', async () => {
    assert.equal(isValidDriveSyncUrl(VALID_URL), true);
    assert.equal(isValidDriveSyncUrl('https://evil.example.com/exec'), false);
    assert.equal(isValidDriveSyncToken(PLACEHOLDER_DRIVE_SYNC_TOKEN), false);
    assert.equal(isValidDriveSyncToken('short'), false);
    assert.equal(isValidDriveSyncToken(VALID_TOKEN), true);
    assert.equal(maskSyncToken(VALID_TOKEN), 'mi-t...-xyz');

    const { adapter } = createMemoryStorage();
    await assert.rejects(
      () =>
        saveDriveSyncConfig(
          { endpointUrl: 'https://google.com', secretToken: VALID_TOKEN },
          adapter
        ),
      /Apps Script/i
    );

    const saved = await saveDriveSyncConfig(
      { endpointUrl: VALID_URL, secretToken: VALID_TOKEN, autoSync: true },
      adapter
    );
    assert.equal(saved.configured, true);
    assert.equal(saved.endpointUrl, VALID_URL);
    assert.equal(saved.maskedToken, 'mi-t...-xyz');

    resetDriveSyncMemoryForTests();
    assert.equal(getDriveSyncStatus().configured, false);

    const hydrated = await hydrateDriveSyncConfig(adapter);
    assert.equal(hydrated.configured, true);
    assert.equal(hydrated.endpointUrl, VALID_URL);

    const db = await createSeededDb();
    dbsToClose.push(db);
    const { json } = await exportDatabaseBackup(db);
    assert.equal(json.includes(VALID_URL), false);
    assert.equal(json.includes(VALID_TOKEN), false);

    const cleared = await clearDriveSyncConfig(adapter);
    assert.equal(cleared.configured, false);
    assert.equal(cleared.endpointUrl, null);
  });

  it('supports ping, push, pull, and smart bidirectional sync across empty, newer, and identical states', async () => {
    const { adapter } = createMemoryStorage();
    await saveDriveSyncConfig(
      { endpointUrl: VALID_URL, secretToken: VALID_TOKEN, autoSync: true },
      adapter
    );

    const server = createFakeAppsScriptServer(VALID_TOKEN);
    const androidDb = await createSeededDb();
    const windowsDb = await createSeededDb();
    dbsToClose.push(androidDb, windowsDb);

    // 1. Ping initially shows no file in Drive yet
    const ping1 = await testDriveSyncConnection({
      storage: adapter,
      fetchImpl: server.fetchImpl,
    });
    assert.equal(ping1.fileExists, false);
    assert.equal(ping1.folderName, 'English Tutor AI');

    // 2. Give Android real progress + chat history and run smart sync -> pushes to Drive
    await updateProfileSettings(androidDb, {
      cefr_level: 'B1',
      base_accent: 'en-GB',
      placement_completed: true,
    });
    await androidDb.runAsync(
      "UPDATE user_profile SET xp = 140, updated_at = '2026-12-02T10:00:00.000Z' WHERE id = 1"
    );
    await appendChatHistoryEntry(androidDb, {
      sessionUid: 'sess-sync-1',
      unitId: 'B1-01',
      role: 'user',
      textEn: 'Hello from my Android phone!',
      createdAt: '2026-12-02T10:00:00.000Z',
    });

    const sync1 = await syncBackupWithDrive(androidDb, {
      deviceName: 'android',
      storage: adapter,
      fetchImpl: server.fetchImpl,
      nowIso: '2026-12-02T10:01:00.000Z',
    });
    assert.equal(sync1.direction, 'pushed');
    assert.ok(server.getRemoteJson());

    // 3. Fresh Windows DB syncs -> sees Android has progress while Windows is empty -> pulls!
    const sync2 = await syncBackupWithDrive(windowsDb, {
      deviceName: 'windows',
      storage: adapter,
      fetchImpl: server.fetchImpl,
      nowIso: '2026-12-02T10:02:00.000Z',
    });
    assert.equal(sync2.direction, 'pulled');
    const winProfile = await getProfile(windowsDb);
    assert.equal(winProfile.cefr_level, 'B1');
    assert.equal(winProfile.xp, 140);

    // 4. Immediately syncing Windows again reports up_to_date
    const sync3 = await syncBackupWithDrive(windowsDb, {
      deviceName: 'windows',
      storage: adapter,
      fetchImpl: server.fetchImpl,
      nowIso: '2026-12-02T10:03:00.000Z',
    });
    assert.equal(sync3.direction, 'up_to_date');

    // 5. Windows advances later in the day -> pushes newer progress -> Android sync pulls it
    await windowsDb.runAsync(
      "UPDATE user_profile SET xp = 210, updated_at = '2026-12-02T11:15:00.000Z' WHERE id = 1"
    );
    await appendChatHistoryEntry(windowsDb, {
      sessionUid: 'sess-sync-2',
      unitId: 'B1-01',
      role: 'tutor',
      textEn: 'Nice progress on Windows!',
      createdAt: '2026-12-02T11:15:00.000Z',
    });

    const sync4 = await syncBackupWithDrive(windowsDb, {
      deviceName: 'windows',
      storage: adapter,
      fetchImpl: server.fetchImpl,
      nowIso: '2026-12-02T11:16:00.000Z',
    });
    assert.equal(sync4.direction, 'pushed');

    const sync5 = await syncBackupWithDrive(androidDb, {
      deviceName: 'android',
      storage: adapter,
      fetchImpl: server.fetchImpl,
      nowIso: '2026-12-02T11:17:00.000Z',
    });
    assert.equal(sync5.direction, 'pulled');
    assert.equal((await getProfile(androidDb)).xp, 210);

    // 6. Unauthorized token does not corrupt local DB and maybeAutoPush swallows error cleanly
    server.setForceUnauthorized(true);
    await assert.rejects(
      () =>
        pullBackupFromDrive(androidDb, {
          storage: adapter,
          fetchImpl: server.fetchImpl,
        }),
      /Token inválido/i
    );
    const autoFail = await maybeAutoPushToDrive(androidDb, {
      storage: adapter,
      fetchImpl: server.fetchImpl,
    });
    assert.equal(autoFail.attempted, true);
    assert.equal(autoFail.ok, false);
    assert.equal((await getProfile(androidDb)).xp, 210);

    // 7. Restore auth and test explicit push + autoPush success
    server.setForceUnauthorized(false);
    const explicitPush = await pushBackupToDrive(androidDb, {
      storage: adapter,
      fetchImpl: server.fetchImpl,
    });
    assert.equal(explicitPush.counts.units, 70);
  });
});
