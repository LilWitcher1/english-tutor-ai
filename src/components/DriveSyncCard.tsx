import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { GOOGLE_DRIVE_SYNC_SCRIPT_SOURCE } from '../config/driveSyncScriptTemplate';
import {
  clearDriveSyncConfig,
  getDriveSyncStatus,
  hydrateDriveSyncConfig,
  saveDriveSyncConfig,
  subscribeDriveSyncChanges,
  type DriveSyncStatus,
} from '../config/driveSyncStore';
import type { SqlDatabase } from '../db/types';
import {
  pullBackupFromDrive,
  pushBackupToDrive,
  syncBackupWithDrive,
  testDriveSyncConnection,
} from '../services/driveSyncService';
import {
  useAppTheme,
  useThemedStyles,
  type ThemeColors,
} from '../theme/colors';

interface DriveSyncCardProps {
  db: SqlDatabase | null;
  onSynced?: () => Promise<void> | void;
}

type SyncBusyAction = null | 'sync' | 'push' | 'pull' | 'ping' | 'save';

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Nunca';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export function DriveSyncCard({ db, onSynced }: DriveSyncCardProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const [status, setStatus] = useState<DriveSyncStatus>(() => getDriveSyncStatus());
  const [configOpen, setConfigOpen] = useState(
    () => !getDriveSyncStatus().configured
  );
  const [guideOpen, setGuideOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState(
    () => getDriveSyncStatus().endpointUrl ?? ''
  );
  const [tokenDraft, setTokenDraft] = useState('');
  const [busyAction, setBusyAction] = useState<SyncBusyAction>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    void hydrateDriveSyncConfig().then((next) => {
      setStatus(next);
      if (next.endpointUrl) {
        setUrlDraft((prev) => prev || next.endpointUrl || '');
      }
    });
    return subscribeDriveSyncChanges((next) => {
      setStatus(next);
      if (next.endpointUrl) {
        setUrlDraft(next.endpointUrl);
      }
    });
  }, []);

  const handleSaveConfig = async () => {
    if (busyAction) return;
    setBusyAction('save');
    setFeedback(null);
    try {
      const next = await saveDriveSyncConfig({
        endpointUrl: urlDraft,
        ...(tokenDraft.trim() ? { secretToken: tokenDraft } : {}),
      });
      setStatus(next);
      setTokenDraft('');
      if (next.configured) {
        setConfigOpen(false);
      }
      setFeedback({
        kind: 'success',
        text: next.configured
          ? 'Puente de Google Drive guardado en almacenamiento cifrado.'
          : 'Configuración guardada. Falta URL o token válido.',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'No se pudo guardar.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleClearConfig = async () => {
    if (busyAction) return;
    setBusyAction('save');
    setFeedback(null);
    try {
      const next = await clearDriveSyncConfig();
      setStatus(next);
      setUrlDraft('');
      setTokenDraft('');
      setConfigOpen(true);
      setFeedback({
        kind: 'success',
        text: 'Vínculo con Google Drive desconectado de este teléfono.',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Error desconectando.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleAutoSync = async (value: boolean) => {
    try {
      const next = await saveDriveSyncConfig({ autoSync: value });
      setStatus(next);
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Error actualizando opción.',
      });
    }
  };

  const handleSyncNow = async () => {
    if (!db || busyAction) return;
    setBusyAction('sync');
    setFeedback(null);
    try {
      const res = await syncBackupWithDrive(db, { deviceName: 'android' });
      await onSynced?.();
      setFeedback({ kind: 'success', text: res.messageEs });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Fallo al sincronizar.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePush = async () => {
    if (!db || busyAction) return;
    setBusyAction('push');
    setFeedback(null);
    try {
      const res = await pushBackupToDrive(db, { deviceName: 'android' });
      setFeedback({
        kind: 'success',
        text: `Subido a Google Drive (${res.counts.units} uds, ${res.counts.mistakes} errores SRS).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Fallo al subir copia.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePull = async () => {
    if (!db || busyAction) return;
    setBusyAction('pull');
    setFeedback(null);
    try {
      const res = await pullBackupFromDrive(db, { deviceName: 'android' });
      await onSynced?.();
      setFeedback({
        kind: 'success',
        text: `Descargado desde Google Drive (${res.counts.units} uds, ${res.counts.mistakes} errores SRS).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Fallo al descargar copia.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleTest = async () => {
    if (busyAction) return;
    setBusyAction('ping');
    setFeedback(null);
    try {
      const res = await testDriveSyncConnection();
      setFeedback({
        kind: 'success',
        text: res.fileExists
          ? `Conexión OK. Archivo encontrado en "${res.folderName}/${res.fileName}".`
          : `Conexión OK. Carpeta "${res.folderName}" lista (aún sin archivo remoto).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Fallo probando conexión.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleShareScript = async () => {
    try {
      await Share.share({
        title: 'google-drive-sync.gs',
        message: GOOGLE_DRIVE_SYNC_SCRIPT_SOURCE,
      });
    } catch {
      // Ignore share cancellation
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleBlock}>
          <Text style={styles.title}>
            Sincronización Google Drive (Android ↔ Windows)
          </Text>
          <Text style={styles.subtitle}>
            Comparte el JSON de progreso entre cuentas distintas mediante tu
            puente privado de Apps Script.
          </Text>
        </View>
        <View
          style={[
            styles.badge,
            {
              backgroundColor: status.configured
                ? colors.successSoft
                : colors.warningSoft,
            },
          ]}
        >
          <Text
            style={[
              styles.badgeText,
              { color: status.configured ? colors.success : colors.warning },
            ]}
          >
            {status.configured ? 'Conectado' : 'Sin configurar'}
          </Text>
        </View>
      </View>

      <Text style={styles.metaText}>
        Última sincronización: {formatSyncTime(status.lastSyncedAt)}
        {status.maskedToken ? ` · Token ${status.maskedToken}` : ''}
      </Text>

      {status.configured ? (
        <View style={styles.actionsBlock}>
          <Pressable
            style={[styles.primaryBtn, busyAction !== null && styles.disabled]}
            disabled={!db || busyAction !== null}
            onPress={() => void handleSyncNow()}
          >
            {busyAction === 'sync' ? (
              <ActivityIndicator size="small" color={colors.onAccent} />
            ) : (
              <Ionicons name="sync" size={18} color={colors.onAccent} />
            )}
            <Text style={styles.primaryBtnText}>
              {busyAction === 'sync' ? 'Sincronizando...' : 'Sincronizar ahora'}
            </Text>
          </Pressable>

          <View style={styles.rowGap}>
            <Pressable
              style={[
                styles.secondaryBtn,
                styles.flex1,
                busyAction !== null && styles.disabled,
              ]}
              disabled={!db || busyAction !== null}
              onPress={() => void handlePush()}
            >
              {busyAction === 'push' ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : (
                <Ionicons name="cloud-upload-outline" size={16} color={colors.accent} />
              )}
              <Text style={styles.secondaryBtnText}>
                {busyAction === 'push' ? 'Subiendo...' : 'Subir a Drive'}
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.secondaryBtn,
                styles.flex1,
                busyAction !== null && styles.disabled,
              ]}
              disabled={!db || busyAction !== null}
              onPress={() => void handlePull()}
            >
              {busyAction === 'pull' ? (
                <ActivityIndicator size="small" color={colors.success} />
              ) : (
                <Ionicons
                  name="cloud-download-outline"
                  size={16}
                  color={colors.success}
                />
              )}
              <Text style={[styles.secondaryBtnText, { color: colors.success }]}>
                {busyAction === 'pull' ? 'Bajando...' : 'Descargar de Drive'}
              </Text>
            </Pressable>
          </View>

          <Pressable
            style={[styles.secondaryBtn, busyAction !== null && styles.disabled]}
            disabled={busyAction !== null}
            onPress={() => void handleTest()}
          >
            {busyAction === 'ping' ? (
              <ActivityIndicator size="small" color={colors.accent} />
            ) : (
              <Ionicons name="pulse-outline" size={16} color={colors.accent} />
            )}
            <Text style={styles.secondaryBtnText}>
              {busyAction === 'ping' ? 'Probando...' : 'Probar conexión'}
            </Text>
          </Pressable>

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>
              Auto-subir a Drive al resumir sesión
            </Text>
            <Switch
              value={status.autoSync}
              onValueChange={(v) => void handleToggleAutoSync(v)}
              trackColor={{ false: colors.border, true: colors.accentSoft }}
              thumbColor={status.autoSync ? colors.accent : colors.textSecondary}
            />
          </View>
        </View>
      ) : null}

      <View style={styles.linkRow}>
        <Pressable onPress={() => setConfigOpen((v) => !v)}>
          <Text style={styles.linkText}>
            {configOpen ? 'Ocultar configuración' : 'Editar URL / Token'}
          </Text>
        </Pressable>
        <Pressable onPress={() => setGuideOpen((v) => !v)}>
          <Text style={styles.linkText}>
            {guideOpen ? 'Ocultar guía' : '¿Cómo crear puente en 2 min?'}
          </Text>
        </Pressable>
      </View>

      {configOpen ? (
        <View style={styles.box}>
          <Text style={styles.fieldLabel}>URL Web de Google Apps Script (/exec)</Text>
          <TextInput
            style={styles.input}
            value={urlDraft}
            onChangeText={setUrlDraft}
            placeholder="https://script.google.com/macros/s/.../exec"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Text style={styles.fieldLabel}>
            Token secreto (mismo valor de SYNC_TOKEN)
          </Text>
          <TextInput
            style={styles.input}
            value={tokenDraft}
            onChangeText={setTokenDraft}
            placeholder={
              status.maskedToken
                ? `Guardado (${status.maskedToken}) — deja vacío para mantener`
                : 'Mínimo 12 caracteres'
            }
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
          />
          <View style={styles.rowGap}>
            <Pressable
              style={[
                styles.primaryBtn,
                styles.flex1,
                busyAction !== null && styles.disabled,
              ]}
              disabled={busyAction !== null}
              onPress={() => void handleSaveConfig()}
            >
              <Text style={styles.primaryBtnText}>
                {busyAction === 'save' ? 'Guardando...' : 'Guardar puente'}
              </Text>
            </Pressable>
            {status.configured ? (
              <Pressable
                style={styles.dangerBtn}
                disabled={busyAction !== null}
                onPress={() => void handleClearConfig()}
              >
                <Text style={styles.dangerBtnText}>Desconectar</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      {guideOpen ? (
        <View style={styles.box}>
          <Text style={styles.guideTitle}>Configuración rápida (solo 1 vez):</Text>
          <Text style={styles.guideStep}>
            1. Abre script.google.com y crea un "Nuevo proyecto".
          </Text>
          <Text style={styles.guideStep}>
            2. Pega el código de English Tutor AI y cambia SYNC_TOKEN por tu clave secreta.
          </Text>
          <Text style={styles.guideStep}>
            3. Implementar → Nueva implementación → "Aplicación web" → Ejecutar como "Yo" → Acceso: "Cualquier usuario".
          </Text>
          <Text style={styles.guideStep}>
            4. Pega la URL /exec y el token arriba en tu Windows y tu Android (incluso con cuentas distintas).
          </Text>
          <View style={styles.rowGap}>
            <Pressable
              style={[styles.secondaryBtn, styles.flex1]}
              onPress={() => void handleShareScript()}
            >
              <Ionicons name="code-slash-outline" size={16} color={colors.accent} />
              <Text style={styles.secondaryBtnText}>Copiar/enviar script .gs</Text>
            </Pressable>
            <Pressable
              style={[styles.secondaryBtn, styles.flex1]}
              onPress={() => void Linking.openURL('https://script.google.com')}
            >
              <Ionicons name="open-outline" size={16} color={colors.accent} />
              <Text style={styles.secondaryBtnText}>Abrir Apps Script</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {feedback ? (
        <Text
          style={[
            styles.feedback,
            {
              color:
                feedback.kind === 'success' ? colors.success : colors.danger,
            },
          ]}
        >
          {feedback.text}
        </Text>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 16,
      gap: 12,
    },
    headerRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: 10,
    },
    titleBlock: { flex: 1, gap: 4 },
    title: {
      color: colors.textPrimary,
      fontSize: 16,
      fontWeight: '700',
    },
    subtitle: {
      color: colors.textSecondary,
      fontSize: 12,
      lineHeight: 17,
    },
    badge: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
    },
    badgeText: {
      fontSize: 11,
      fontWeight: '700',
    },
    metaText: {
      color: colors.textMuted,
      fontSize: 12,
    },
    actionsBlock: { gap: 8 },
    rowGap: {
      flexDirection: 'row',
      gap: 8,
    },
    flex1: { flex: 1 },
    primaryBtn: {
      backgroundColor: colors.accent,
      borderRadius: 12,
      paddingVertical: 11,
      paddingHorizontal: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    primaryBtnText: {
      color: colors.onAccent,
      fontSize: 14,
      fontWeight: '700',
    },
    secondaryBtn: {
      backgroundColor: colors.surface2,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingVertical: 10,
      paddingHorizontal: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    secondaryBtnText: {
      color: colors.accentText,
      fontSize: 13,
      fontWeight: '600',
    },
    dangerBtn: {
      backgroundColor: colors.dangerSoft,
      borderWidth: 1,
      borderColor: colors.danger,
      borderRadius: 12,
      paddingVertical: 10,
      paddingHorizontal: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dangerBtnText: {
      color: colors.danger,
      fontSize: 13,
      fontWeight: '600',
    },
    disabled: { opacity: 0.55 },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: 4,
    },
    switchLabel: {
      color: colors.textPrimary,
      fontSize: 13,
      flex: 1,
    },
    linkRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 8,
    },
    linkText: {
      color: colors.accent,
      fontSize: 12,
      fontWeight: '600',
    },
    box: {
      backgroundColor: colors.bg,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 12,
      gap: 8,
    },
    fieldLabel: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '600',
    },
    input: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      color: colors.textPrimary,
      paddingHorizontal: 12,
      paddingVertical: 9,
      fontSize: 13,
    },
    guideTitle: {
      color: colors.textPrimary,
      fontSize: 13,
      fontWeight: '700',
    },
    guideStep: {
      color: colors.textSecondary,
      fontSize: 12,
      lineHeight: 17,
    },
    feedback: {
      fontSize: 12,
      lineHeight: 17,
      fontWeight: '600',
    },
  });
