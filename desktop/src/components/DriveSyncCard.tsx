import {
  Activity,
  CloudDownload,
  CloudUpload,
  Copy,
  ExternalLink,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { DesktopBootstrapState } from '../types/ipc';

interface DriveSyncCardProps {
  bootstrap: DesktopBootstrapState;
  onBootstrapChange: (next: DesktopBootstrapState) => void;
}

type BusyKey = null | 'sync' | 'push' | 'pull' | 'ping' | 'save';

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Nunca';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export function DriveSyncCard({
  bootstrap,
  onBootstrapChange,
}: DriveSyncCardProps) {
  const { driveSyncStatus } = bootstrap;
  const [configOpen, setConfigOpen] = useState(!driveSyncStatus.configured);
  const [guideOpen, setGuideOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState(driveSyncStatus.endpointUrl ?? '');
  const [tokenDraft, setTokenDraft] = useState('');
  const [busy, setBusy] = useState<BusyKey>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [copiedScript, setCopiedScript] = useState(false);

  useEffect(() => {
    if (driveSyncStatus.endpointUrl) {
      setUrlDraft(driveSyncStatus.endpointUrl);
    }
  }, [driveSyncStatus.endpointUrl]);

  const handleSave = async () => {
    if (busy) return;
    setBusy('save');
    setFeedback(null);
    try {
      const next = await window.tutorApi.saveDriveSyncConfig({
        endpointUrl: urlDraft,
        ...(tokenDraft.trim() ? { secretToken: tokenDraft } : {}),
      });
      onBootstrapChange(next);
      setTokenDraft('');
      if (next.driveSyncStatus.configured) {
        setConfigOpen(false);
      }
      setFeedback({
        kind: 'ok',
        text: next.driveSyncStatus.configured
          ? 'Puente de Google Drive cifrado con DPAPI en Windows.'
          : 'Guardado. Falta URL /exec o token válido.',
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'No se pudo guardar.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleClear = async () => {
    if (busy) return;
    setBusy('save');
    setFeedback(null);
    try {
      const next = await window.tutorApi.clearDriveSyncConfig();
      onBootstrapChange(next);
      setUrlDraft('');
      setTokenDraft('');
      setConfigOpen(true);
      setFeedback({
        kind: 'ok',
        text: 'Puente de Google Drive desconectado de este PC.',
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Error desconectando.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleToggleAutoSync = async (checked: boolean) => {
    try {
      const next = await window.tutorApi.saveDriveSyncConfig({
        autoSync: checked,
      });
      onBootstrapChange(next);
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Error guardando opción.',
      });
    }
  };

  const handleSyncNow = async () => {
    if (busy) return;
    setBusy('sync');
    setFeedback(null);
    try {
      const res = await window.tutorApi.syncDriveNow();
      onBootstrapChange(res.bootstrap);
      setFeedback({ kind: 'ok', text: res.result.messageEs });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Fallo al sincronizar.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handlePush = async () => {
    if (busy) return;
    setBusy('push');
    setFeedback(null);
    try {
      const res = await window.tutorApi.pushDriveBackup();
      onBootstrapChange(res.bootstrap);
      setFeedback({
        kind: 'ok',
        text: `Subido a Google Drive (${res.result.counts.units} uds, ${res.result.counts.mistakes} errores SRS).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Fallo al subir copia.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handlePull = async () => {
    if (busy) return;
    setBusy('pull');
    setFeedback(null);
    try {
      const res = await window.tutorApi.pullDriveBackup();
      onBootstrapChange(res.bootstrap);
      setFeedback({
        kind: 'ok',
        text: `Descargado desde Google Drive (${res.result.counts.units} uds, ${res.result.counts.mistakes} errores SRS).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Fallo al descargar copia.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleTest = async () => {
    if (busy) return;
    setBusy('ping');
    setFeedback(null);
    try {
      const res = await window.tutorApi.testDriveSyncConnection();
      setFeedback({
        kind: 'ok',
        text: res.fileExists
          ? `Conexión OK · "${res.folderName}/${res.fileName}" listo.`
          : `Conexión OK · Carpeta "${res.folderName}" lista (aún sin copia remota).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Error probando conexión.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleCopyScript = async () => {
    try {
      const code = await window.tutorApi.getDriveSyncScriptSource();
      if (typeof window.tutorApi.writeClipboardText === 'function') {
        await window.tutorApi.writeClipboardText(code);
      } else {
        await navigator.clipboard.writeText(code);
      }
      setFeedback(null);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 2500);
    } catch (err) {
      setFeedback({
        kind: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo copiar el código al portapapeles.',
      });
    }
  };

  return (
    <div className="card stack-sm">
      <div className="row-between">
        <div>
          <h3>Sincronización Google Drive (Android ↔ Windows)</h3>
          <div className="muted tiny">
            Comparte un único archivo JSON en Drive incluso entre cuentas de
            Google distintas (mediante tu Apps Script privado).
          </div>
        </div>
        <span
          className="badge"
          style={{
            borderColor: driveSyncStatus.configured
              ? 'var(--success)'
              : 'var(--warning)',
            color: driveSyncStatus.configured
              ? 'var(--success)'
              : 'var(--warning)',
          }}
        >
          {driveSyncStatus.configured ? 'Conectado' : 'Sin configurar'}
        </span>
      </div>

      <div className="tiny muted">
        Última sincronización: {formatSyncTime(driveSyncStatus.lastSyncedAt)}
        {driveSyncStatus.maskedToken
          ? ` · Token ${driveSyncStatus.maskedToken}`
          : ''}
      </div>

      {driveSyncStatus.configured ? (
        <div className="stack-xs">
          <div className="row gap-sm">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy !== null}
              onClick={() => void handleSyncNow()}
            >
              {busy === 'sync' ? (
                <Loader2 className="spin" size={15} />
              ) : (
                <RefreshCw size={15} />
              )}
              {busy === 'sync' ? 'Sincronizando...' : 'Sincronizar ahora'}
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy !== null}
              onClick={() => void handlePush()}
            >
              {busy === 'push' ? (
                <Loader2 className="spin" size={15} />
              ) : (
                <CloudUpload size={15} />
              )}
              {busy === 'push' ? 'Subiendo...' : 'Subir a Drive'}
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy !== null}
              onClick={() => void handlePull()}
            >
              {busy === 'pull' ? (
                <Loader2 className="spin" size={15} />
              ) : (
                <CloudDownload size={15} />
              )}
              {busy === 'pull' ? 'Bajando...' : 'Descargar de Drive'}
            </button>

            <button
              type="button"
              className="btn-ghost-sm"
              disabled={busy !== null}
              onClick={() => void handleTest()}
            >
              {busy === 'ping' ? (
                <Loader2 className="spin" size={14} />
              ) : (
                <Activity size={14} />
              )}
              {busy === 'ping' ? 'Probando...' : 'Probar conexión'}
            </button>
          </div>

          <label className="row-between small">
            <span>Auto-subir a Google Drive al resumir cada sesión</span>
            <input
              type="checkbox"
              checked={driveSyncStatus.autoSync}
              onChange={(e) => void handleToggleAutoSync(e.target.checked)}
            />
          </label>
        </div>
      ) : null}

      <div className="row gap-sm">
        <button
          type="button"
          className="btn-ghost-sm"
          onClick={() => setConfigOpen((v) => !v)}
        >
          {configOpen ? 'Ocultar configuración' : 'Editar URL / Token'}
        </button>
        <button
          type="button"
          className="btn-ghost-sm"
          onClick={() => setGuideOpen((v) => !v)}
        >
          {guideOpen ? 'Ocultar guía' : '¿Cómo crear puente en 2 min?'}
        </button>
      </div>

      {configOpen ? (
        <div className="stack-xs">
          <label className="tiny muted">
            URL Web de Google Apps Script (/exec)
          </label>
          <input
            type="text"
            className="input"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder="https://script.google.com/macros/s/.../exec"
          />
          <label className="tiny muted">
            Token secreto (mismo valor de SYNC_TOKEN en el script)
          </label>
          <input
            type="password"
            className="input"
            value={tokenDraft}
            onChange={(e) => setTokenDraft(e.target.value)}
            placeholder={
              driveSyncStatus.maskedToken
                ? `Guardado (${driveSyncStatus.maskedToken}) — deja vacío para mantener`
                : 'Mínimo 12 caracteres'
            }
          />
          <div className="row gap-sm">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy !== null}
              onClick={() => void handleSave()}
            >
              {busy === 'save' ? 'Guardando...' : 'Guardar puente'}
            </button>
            {driveSyncStatus.configured ? (
              <button
                type="button"
                className="btn-ghost-sm"
                disabled={busy !== null}
                onClick={() => void handleClear()}
              >
                Desconectar
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {guideOpen ? (
        <div className="banner-info stack-xs">
          <strong>Configuración rápida (solo 1 vez):</strong>
          <div className="tiny">
            1. Abre Apps Script y crea un "Nuevo proyecto".
          </div>
          <div className="tiny">
            2. Copia el código abajo, pégalo y cambia <code>SYNC_TOKEN</code> por
            una clave secreta tuya.
          </div>
          <div className="tiny">
            3. Pulsa <strong>Implementar → Nueva implementación</strong> → Tipo{' '}
            <em>Aplicación web</em> → Ejecutar como <strong>Yo</strong> →
            Acceso <strong>Cualquier usuario</strong>.
          </div>
          <div className="tiny">
            4. Pega la URL <code>/exec</code> y tu token aquí y en tu móvil
            Android (funciona aunque usen cuentas de Google distintas).
          </div>
          <div className="row gap-sm">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void handleCopyScript()}
            >
              <Copy size={14} />
              {copiedScript
                ? '¡Código .gs copiado!'
                : 'Copiar código Apps Script (.gs)'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                void window.tutorApi.openExternalUrl('https://script.google.com')
              }
            >
              <ExternalLink size={14} /> Abrir script.google.com
            </button>
          </div>
        </div>
      ) : null}

      {feedback ? (
        <div className={feedback.kind === 'ok' ? 'banner-ok' : 'banner-error'}>
          {feedback.text}
        </div>
      ) : null}
    </div>
  );
}
