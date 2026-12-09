import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  safeStorage,
  session,
  shell,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { DesktopBackendService } from './backendService';
import { createDesktopKeyStorageAdapter } from './keyStore';
import { DesktopSqliteAdapter } from './sqliteAdapter';
import { DesktopTtsDiskCache } from './ttsDiskCache';

let mainWindow: BrowserWindow | null = null;
let backend: DesktopBackendService | null = null;
let sqliteDb: DesktopSqliteAdapter | null = null;

function loadDevEnvIfUnpackaged(): void {
  if (app.isPackaged) {
    // Packaged Windows .exe NEVER embeds developer .env keys; each user uses DPAPI BYOK.
    return;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const dotenv = require('dotenv') as { config: (opts: { path: string }) => void };
    const envPath = path.resolve(app.getAppPath(), '..', '.env');
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath });
    }
  } catch {
    // Optional in dev
  }
}

async function ensureBackend(): Promise<DesktopBackendService> {
  if (backend) return backend;

  const userDataDir = app.getPath('userData');
  const dbPath = path.join(userDataDir, 'english-tutor-ai.db');
  const keysFilePath = path.join(userDataDir, 'api-keys.enc.json');
  const ttsCacheDir = path.join(userDataDir, 'tts-cache');

  sqliteDb = new DesktopSqliteAdapter(dbPath);
  const keyStorage = createDesktopKeyStorageAdapter(keysFilePath, safeStorage);
  const ttsCache = new DesktopTtsDiskCache(ttsCacheDir);

  backend = new DesktopBackendService({
    db: sqliteDb,
    keyStorage,
    ttsCache,
    dbPath,
  });
  await backend.initialize();
  return backend;
}

function registerIpcHandlers(): void {
  ipcMain.handle('tutor:getBootstrap', async () =>
    (await ensureBackend()).getBootstrapState()
  );
  ipcMain.handle('tutor:saveApiKeys', async (_e, input) =>
    (await ensureBackend()).saveApiKeys(input)
  );
  ipcMain.handle('tutor:clearApiKeys', async () =>
    (await ensureBackend()).clearApiKeys()
  );
  ipcMain.handle('tutor:updateProfile', async (_e, patch) =>
    (await ensureBackend()).updateProfile(patch)
  );
  ipcMain.handle('tutor:evaluatePlacementSpeaking', async (_e, params) =>
    (await ensureBackend()).evaluatePlacementSpeaking(params)
  );
  ipcMain.handle('tutor:startTutorSession', async (_e, params) =>
    (await ensureBackend()).startTutorSession(params)
  );
  ipcMain.handle('tutor:startMistakeDrill', async (_e, mistakeId) =>
    (await ensureBackend()).startMistakeDrill(mistakeId)
  );
  ipcMain.handle('tutor:sendTutorTurn', async (_e, params) =>
    (await ensureBackend()).sendTutorTurn(params)
  );
  ipcMain.handle('tutor:rephraseSimpler', async (_e, params) =>
    (await ensureBackend()).rephraseSimpler(params)
  );
  ipcMain.handle('tutor:generateSpeakingHint', async (_e, params) =>
    (await ensureBackend()).generateSpeakingHint(params)
  );
  ipcMain.handle('tutor:generateShadowingPhrase', async (_e, params) =>
    (await ensureBackend()).generateShadowingPhrase(params)
  );
  ipcMain.handle('tutor:evaluateShadowingAttempt', async (_e, params) =>
    (await ensureBackend()).evaluateShadowingAttempt(params)
  );
  ipcMain.handle('tutor:summarizeSession', async (_e, params) =>
    (await ensureBackend()).summarizeSession(params)
  );
  ipcMain.handle('tutor:saveLocalSessionSummary', async (_e, params) =>
    (await ensureBackend()).saveLocalSessionSummary(params)
  );
  ipcMain.handle('tutor:toggleDailyPlanStep', async (_e, params) =>
    (await ensureBackend()).toggleDailyPlanStep(params)
  );
  ipcMain.handle('tutor:listPronunciationData', async () =>
    (await ensureBackend()).listPronunciationData()
  );
  ipcMain.handle('tutor:recordPronunciationPractice', async (_e, params) =>
    (await ensureBackend()).recordPronunciationPractice(params)
  );
  ipcMain.handle('tutor:evaluatePronunciationAudio', async (_e, params) =>
    (await ensureBackend()).evaluatePronunciationAudio(params)
  );
  ipcMain.handle('tutor:listCustomRoleplays', async () =>
    (await ensureBackend()).listCustomRoleplays()
  );
  ipcMain.handle('tutor:createCustomRoleplay', async (_e, draft) =>
    (await ensureBackend()).createCustomRoleplay(draft)
  );
  ipcMain.handle('tutor:deleteCustomRoleplay', async (_e, scenarioId: string) =>
    (await ensureBackend()).deleteCustomRoleplay(scenarioId)
  );
  ipcMain.handle('tutor:synthesizeGeminiTts', async (_e, params) =>
    (await ensureBackend()).synthesizeGeminiTts(params)
  );
  ipcMain.handle('tutor:getKokoroStatus', async () =>
    (await ensureBackend()).getKokoroStatus()
  );
  ipcMain.handle('tutor:synthesizeKokoroTts', async (_e, params) =>
    (await ensureBackend()).synthesizeKokoroTts(params)
  );
  ipcMain.handle('tutor:listUnits', async () =>
    (await ensureBackend()).listUnits()
  );
  ipcMain.handle('tutor:listMistakes', async () =>
    (await ensureBackend()).listMistakes()
  );
  ipcMain.handle('tutor:listHistoryDays', async () =>
    (await ensureBackend()).listHistoryDays()
  );
  ipcMain.handle('tutor:getHistoryByDay', async (_e, dayKey) =>
    (await ensureBackend()).getHistoryByDay(dayKey)
  );
  ipcMain.handle('tutor:exportBackupJson', async () =>
    (await ensureBackend()).exportBackupJson()
  );
  ipcMain.handle('tutor:importBackupJson', async (_e, rawJson) =>
    (await ensureBackend()).importBackupJson(rawJson)
  );

  ipcMain.handle('tutor:saveBackupWithDialog', async () => {
    const svc = await ensureBackend();
    const { json, counts } = await svc.exportBackupJson();
    const defaultName = `english-tutor-backup-${new Date()
      .toISOString()
      .replace(/[:.]/g, '-')
      .slice(0, 19)}.json`;

    const dialogResult = await dialog.showSaveDialog({
      title: 'Guardar copia de seguridad SQLite (JSON)',
      defaultPath: path.join(app.getPath('documents'), defaultName),
      filters: [{ name: 'JSON Backup', extensions: ['json'] }],
    });

    if (dialogResult.canceled || !dialogResult.filePath) {
      return { canceled: true };
    }
    fs.writeFileSync(dialogResult.filePath, json, 'utf8');
    return { canceled: false, filePath: dialogResult.filePath, counts };
  });

  ipcMain.handle('tutor:importBackupWithDialog', async () => {
    const svc = await ensureBackend();
    const dialogResult = await dialog.showOpenDialog({
      title: 'Importar copia de seguridad (Android / Windows JSON)',
      properties: ['openFile'],
      filters: [{ name: 'JSON Backup', extensions: ['json'] }],
    });

    if (dialogResult.canceled || dialogResult.filePaths.length === 0) {
      return { canceled: true };
    }
    const rawJson = fs.readFileSync(dialogResult.filePaths[0], 'utf8');
    const res = await svc.importBackupJson(rawJson);
    return {
      canceled: false,
      counts: res.counts,
      bootstrap: res.bootstrap,
    };
  });

  ipcMain.handle('tutor:saveDriveSyncConfig', async (_e, input) =>
    (await ensureBackend()).saveDriveSyncConfig(input)
  );
  ipcMain.handle('tutor:clearDriveSyncConfig', async () =>
    (await ensureBackend()).clearDriveSyncConfig()
  );
  ipcMain.handle('tutor:testDriveSyncConnection', async () =>
    (await ensureBackend()).testDriveSyncConnection()
  );
  ipcMain.handle('tutor:syncDriveNow', async () =>
    (await ensureBackend()).syncDriveNow()
  );
  ipcMain.handle('tutor:pushDriveBackup', async () =>
    (await ensureBackend()).pushDriveBackup()
  );
  ipcMain.handle('tutor:pullDriveBackup', async () =>
    (await ensureBackend()).pullDriveBackup()
  );
  ipcMain.handle('tutor:getDriveSyncScriptSource', async () =>
    (await ensureBackend()).getDriveSyncScriptSource()
  );

  ipcMain.handle('tutor:openExternalUrl', async (_e, url: string) => {
    if (typeof url === 'string' && /^https:\/\//i.test(url)) {
      await shell.openExternal(url);
    }
  });

  ipcMain.handle('tutor:writeClipboardText', (_e, text: string) => {
    if (typeof text === 'string') {
      clipboard.writeText(text);
    }
  });
  ipcMain.handle('tutor:startScenarioRoleplay', async (_e, scenarioId: string) =>
    (await ensureBackend()).startScenarioRoleplay(scenarioId)
  );
  ipcMain.handle('tutor:sendScenarioRoleplayTurn', async (_e, params) =>
    (await ensureBackend()).sendScenarioRoleplayTurn(params)
  );
  ipcMain.handle('tutor:explainUserAnswer', async (_e, params) =>
    (await ensureBackend()).explainUserAnswer(params)
  );
  ipcMain.handle('tutor:listRoleplaySessions', async () =>
    (await ensureBackend()).listRoleplaySessions()
  );
  ipcMain.handle('tutor:saveRoleplaySession', async (_e, input) =>
    (await ensureBackend()).saveRoleplaySession(input)
  );
  ipcMain.handle('tutor:deleteRoleplaySession', async (_e, scenarioId: string) =>
    (await ensureBackend()).deleteRoleplaySession(scenarioId)
  );
  ipcMain.handle('tutor:listStoryProgress', async () =>
    (await ensureBackend()).listStoryProgress()
  );
  ipcMain.handle('tutor:saveStoryProgress', async (_e, input) =>
    (await ensureBackend()).saveStoryProgress(input)
  );
  ipcMain.handle('tutor:completeStory', async (_e, params) =>
    (await ensureBackend()).completeStory(params)
  );
  ipcMain.handle('tutor:deleteStoryProgress', async (_e, storyId: string) =>
    (await ensureBackend()).deleteStoryProgress(storyId)
  );
  ipcMain.handle('tutor:evaluateStoryReflection', async (_e, params) =>
    (await ensureBackend()).evaluateStoryReflection(params)
  );
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 840,
    minWidth: 940,
    minHeight: 680,
    backgroundColor: '#0B0C10',
    title: 'English Tutor AI',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.resolve(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  loadDevEnvIfUnpackaged();

  // Grant microphone and clipboard permissions cleanly in the Electron renderer
  const allowedPermissions = new Set([
    'media',
    'clipboard-sanitized-write',
    'clipboard-read',
  ]);
  session.defaultSession.setPermissionRequestHandler(
    (_webContents, permission, callback) => {
      callback(allowedPermissions.has(permission));
    }
  );
  session.defaultSession.setPermissionCheckHandler(
    (_webContents, permission) => allowedPermissions.has(permission)
  );

  await ensureBackend();
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  backend?.dispose();
});

app.on('window-all-closed', () => {
  backend?.dispose();
  if (sqliteDb) {
    try {
      sqliteDb.close();
    } catch {
      // Ignore close errors
    }
    sqliteDb = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
