/**
 * Embedded copy of scripts/google-drive-sync.gs so packaged Android/Windows apps
 * can copy the Apps Script template without filesystem reads.
 */
export const GOOGLE_DRIVE_SYNC_SCRIPT_SOURCE = `/**
 * Google Apps Script puente para sincronizar English Tutor AI (Android <-> Windows)
 * usando un único archivo JSON en tu Google Drive personal.
 *
 * Pasos rápidos:
 * 1. Abre https://script.google.com y crea un "Nuevo proyecto".
 * 2. Pega todo este código y cambia SYNC_TOKEN por una clave secreta tuya (>= 12 caracteres).
 * 3. Pulsa Implementar -> Nueva implementación -> Tipo: "Aplicación web".
 *    - Ejecutar como: "Yo" (tu cuenta).
 *    - Quién tiene acceso: "Cualquier usuario".
 * 4. Autoriza los permisos de Google Drive cuando te los pida y copia la URL /exec.
 * 5. Pega esa URL y tu SYNC_TOKEN en Ajustes -> Sincronización Google Drive (Windows y Android).
 */

const SYNC_TOKEN = 'CAMBIA_ESTE_TOKEN_POR_UNO_LARGO_Y_SECRETO';
const FOLDER_NAME = 'English Tutor AI';
const FILE_NAME = 'english-tutor-progress.json';
const PLACEHOLDER_TOKEN = 'CAMBIA_ESTE_TOKEN_POR_UNO_LARGO_Y_SECRETO';

function jsonOutput(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function doGet() {
  return jsonOutput({
    ok: true,
    service: 'English Tutor AI Drive Sync',
    message: 'Use POST with action ping/pull/push.',
  });
}

function getOrCreateFolder(name) {
  const folders = DriveApp.getFoldersByName(name);
  if (folders.hasNext()) {
    return folders.next();
  }
  return DriveApp.createFolder(name);
}

function findFileInFolder(folder, name) {
  const files = folder.getFilesByName(name);
  if (files.hasNext()) {
    return files.next();
  }
  return null;
}

function extractRemoteExportedAt(rawJson) {
  try {
    const parsed = JSON.parse(rawJson);
    if (parsed && typeof parsed.exported_at === 'string') {
      return parsed.exported_at;
    }
  } catch (err) {
    // Ignore malformed JSON metadata lookup
  }
  return null;
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const rawBody =
      e && e.postData && e.postData.contents ? String(e.postData.contents) : '';
    if (!rawBody) {
      return jsonOutput({ ok: false, error: 'Solicitud POST vacía.' });
    }

    const body = JSON.parse(rawBody);
    const token = typeof body.token === 'string' ? body.token.trim() : '';

    if (!SYNC_TOKEN || SYNC_TOKEN === PLACEHOLDER_TOKEN) {
      return jsonOutput({
        ok: false,
        error: 'Debes configurar un SYNC_TOKEN personalizado dentro de Apps Script.',
      });
    }

    if (!token || token !== SYNC_TOKEN) {
      return jsonOutput({
        ok: false,
        error: 'Token inválido o sin configurar en Apps Script.',
      });
    }

    lock.waitLock(15000);

    const action = typeof body.action === 'string' ? body.action.trim() : '';
    const folder = getOrCreateFolder(FOLDER_NAME);
    let file = findFileInFolder(folder, FILE_NAME);

    if (action === 'ping') {
      let remoteExportedAt = null;
      if (file) {
        remoteExportedAt = extractRemoteExportedAt(
          file.getBlob().getDataAsString('UTF-8')
        );
      }
      return jsonOutput({
        ok: true,
        folderName: FOLDER_NAME,
        fileName: FILE_NAME,
        fileExists: Boolean(file),
        remoteExportedAt: remoteExportedAt,
        fileUpdatedAt: file ? file.getLastUpdated().toISOString() : null,
        fileId: file ? file.getId() : null,
      });
    }

    if (action === 'pull') {
      if (!file) {
        return jsonOutput({
          ok: true,
          fileExists: false,
          backupJson: null,
          remoteExportedAt: null,
          fileUpdatedAt: null,
          fileId: null,
        });
      }
      const backupJson = file.getBlob().getDataAsString('UTF-8');
      return jsonOutput({
        ok: true,
        fileExists: true,
        backupJson: backupJson,
        remoteExportedAt: extractRemoteExportedAt(backupJson),
        fileUpdatedAt: file.getLastUpdated().toISOString(),
        fileId: file.getId(),
      });
    }

    if (action === 'push') {
      const backupJson =
        typeof body.backupJson === 'string' ? body.backupJson : '';
      if (!backupJson) {
        return jsonOutput({
          ok: false,
          error: 'Falta backupJson en la solicitud push.',
        });
      }

      const parsedBackup = JSON.parse(backupJson);
      if (
        !parsedBackup ||
        parsedBackup.format !== 'english_tutor_sqlite_backup'
      ) {
        return jsonOutput({
          ok: false,
          error: 'El archivo JSON no corresponde a una copia válida de English Tutor AI.',
        });
      }

      if (file) {
        file.setContent(backupJson);
      } else {
        file = folder.createFile(FILE_NAME, backupJson, MimeType.PLAIN_TEXT);
      }

      return jsonOutput({
        ok: true,
        fileExists: true,
        remoteExportedAt:
          typeof parsedBackup.exported_at === 'string'
            ? parsedBackup.exported_at
            : null,
        fileUpdatedAt: file.getLastUpdated().toISOString(),
        fileId: file.getId(),
      });
    }

    return jsonOutput({
      ok: false,
      error: 'Acción desconocida. Usa ping, pull o push.',
    });
  } catch (err) {
    return jsonOutput({
      ok: false,
      error: err && err.message ? String(err.message) : String(err),
    });
  } finally {
    try {
      lock.releaseLock();
    } catch (releaseErr) {
      // Ignore lock release if never acquired
    }
  }
}
`;
