import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  clearStoredApiKeys,
  saveStoredApiKeys,
  type EnvSource,
  type EnvStatus,
  type KeySlotStatus,
} from '../config/env';
import {
  API_KEY_GUIDE_FAQ,
  API_KEY_GUIDE_STEPS,
  API_KEY_GUIDE_SUMMARY,
  GOOGLE_AI_STUDIO_APIKEY_URL,
} from '../content/apiKeyGuide';
import {
  useAppTheme,
  useThemedStyles,
  type ThemeColors,
} from '../theme/colors';

interface ApiKeyManagerCardProps {
  envStatus: EnvStatus;
  onSaved?: () => void;
  compact?: boolean;
}

function formatSourceLabel(source: EnvSource): string {
  switch (source) {
    case 'secure_store':
      return 'Guardada en el teléfono';
    case 'expo_extra':
      return 'Integrada en el APK';
    case 'process_env':
      return 'Entorno local';
    default:
      return 'Sin configurar';
  }
}

function describeSlotBadge(
  slot: KeySlotStatus,
  colors: ThemeColors,
  optional = false
) {
  if (slot.configured) {
    return {
      bg: colors.successSoft,
      color: colors.success,
      label: 'Activa',
    };
  }
  if (slot.isPlaceholder) {
    return {
      bg: colors.warningSoft,
      color: colors.warning,
      label: 'Clave de ejemplo',
    };
  }
  if (slot.invalidFormat) {
    return {
      bg: colors.dangerSoft,
      color: colors.danger,
      label: 'Prefijo inválido',
    };
  }
  if (optional) {
    return {
      bg: colors.bg,
      color: colors.textSecondary,
      label: 'Opcional',
    };
  }
  return {
    bg: colors.dangerSoft,
    color: colors.danger,
    label: 'Pendiente',
  };
}

export function ApiKeyManagerCard({
  envStatus,
  onSaved,
  compact = false,
}: ApiKeyManagerCardProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const [freeDraft, setFreeDraft] = useState('');
  const [paidDraft, setPaidDraft] = useState('');
  const [showFree, setShowFree] = useState(false);
  const [showPaid, setShowPaid] = useState(false);
  const [guideExpanded, setGuideExpanded] = useState(!compact);
  const [faqOpen, setFaqOpen] = useState(false);
  const [showPaidField, setShowPaidField] = useState(envStatus.paid.configured);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const freeBadge = describeSlotBadge(envStatus.free, colors, false);
  const paidBadge = describeSlotBadge(envStatus.paid, colors, true);
  const hasDeviceKeys =
    envStatus.free.source === 'secure_store' ||
    envStatus.paid.source === 'secure_store';

  const handleSave = async () => {
    if (busy) return;
    const trimmedFree = freeDraft.trim();
    const trimmedPaid = paidDraft.trim();

    if (!trimmedFree && !trimmedPaid) {
      setStatusMessage({
        kind: 'error',
        text: 'Pega al menos tu clave gratuita o la de respaldo antes de guardar.',
      });
      return;
    }

    setBusy(true);
    setStatusMessage(null);
    try {
      await saveStoredApiKeys({
        freeKey: trimmedFree ? trimmedFree : undefined,
        paidKey: trimmedPaid ? trimmedPaid : undefined,
      });
      setFreeDraft('');
      setPaidDraft('');
      setStatusMessage({
        kind: 'success',
        text: '✅ Clave guardada de forma cifrada en este dispositivo.',
      });
      onSaved?.();
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text:
          err instanceof Error
            ? `❌ ${err.message}`
            : '❌ No se pudo guardar la clave.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleClearDeviceKeys = async () => {
    if (busy) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      await clearStoredApiKeys();
      setFreeDraft('');
      setPaidDraft('');
      setStatusMessage({
        kind: 'success',
        text: 'Claves eliminadas de este teléfono.',
      });
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text:
          err instanceof Error
            ? `❌ ${err.message}`
            : '❌ No se pudieron borrar las claves.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleClearFreeOnly = async () => {
    if (busy) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      await saveStoredApiKeys({ freeKey: null });
      setFreeDraft('');
      setStatusMessage({
        kind: 'success',
        text: 'Clave Free eliminada de este teléfono.',
      });
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text:
          err instanceof Error
            ? `❌ ${err.message}`
            : '❌ No se pudo quitar la clave Free.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleClearPaidOnly = async () => {
    if (busy) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      await saveStoredApiKeys({ paidKey: null });
      setPaidDraft('');
      setStatusMessage({
        kind: 'success',
        text: 'Clave de respaldo (Paid) eliminada de este teléfono.',
      });
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text:
          err instanceof Error
            ? `❌ ${err.message}`
            : '❌ No se pudo quitar la clave de respaldo.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Ionicons name="key-outline" size={19} color={colors.accentText} />
          <Text style={styles.cardTitle}>Clave de Gemini (Tu cuenta Google)</Text>
        </View>
      </View>

      <View style={styles.statusBox}>
        <View style={styles.slotRow}>
          <View style={styles.slotInfo}>
            <Text style={styles.slotTitle}>
              Clave gratuita (recomendada){envStatus.paid.configured ? ' · Opcional' : ''}
            </Text>
            <Text style={styles.slotMeta}>
              {envStatus.free.maskedKey ?? 'No configurada'} ·{' '}
              {formatSourceLabel(envStatus.free.source)}
            </Text>
          </View>
          <View style={[styles.badge, { backgroundColor: freeBadge.bg }]}>
            <Text style={[styles.badgeText, { color: freeBadge.color }]}>
              {freeBadge.label}
            </Text>
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.slotRow}>
          <View style={styles.slotInfo}>
            <Text style={styles.slotTitle}>Clave de pago (opcional)</Text>
            <Text style={styles.slotMeta}>
              {envStatus.paid.maskedKey ?? 'No configurada'} ·{' '}
              {formatSourceLabel(envStatus.paid.source)}
            </Text>
          </View>
          <View style={[styles.badge, { backgroundColor: paidBadge.bg }]}>
            <Text style={[styles.badgeText, { color: paidBadge.color }]}>
              {paidBadge.label}
            </Text>
          </View>
        </View>
      </View>

      {!guideExpanded ? (
        <Pressable
          style={styles.guideToggleBtn}
          onPress={() => setGuideExpanded(true)}
        >
          <Ionicons
            name="help-circle-outline"
            size={18}
            color={colors.accentText}
          />
          <Text style={styles.guideToggleText}>
            ¿Primera vez? Ver guía paso a paso (gratis)
          </Text>
          <Ionicons name="chevron-down" size={16} color={colors.accentText} />
        </Pressable>
      ) : (
        <View style={styles.guideBox}>
          <View style={styles.guideHeaderRow}>
            <Text style={styles.guideTitle}>{API_KEY_GUIDE_SUMMARY.title}</Text>
            <View style={styles.guideFreeBadge}>
              <Text style={styles.guideFreeBadgeText}>
                {API_KEY_GUIDE_SUMMARY.badge}
              </Text>
            </View>
          </View>

          <Text style={styles.guideIntro}>{API_KEY_GUIDE_SUMMARY.intro}</Text>

          <View style={styles.guideStepsList}>
            {API_KEY_GUIDE_STEPS.map((item) => (
              <View key={item.step} style={styles.guideStepRow}>
                <View style={styles.guideStepCircle}>
                  <Text style={styles.guideStepNum}>{item.step}</Text>
                </View>
                <View style={styles.guideStepBody}>
                  <Text style={styles.guideStepTitle}>{item.title}</Text>
                  <Text style={styles.guideLine}>{item.body}</Text>
                  {item.tip ? (
                    <Text style={styles.guideTipText}>💡 {item.tip}</Text>
                  ) : null}
                </View>
              </View>
            ))}
          </View>

          <Pressable
            style={styles.studioPrimaryBtn}
            onPress={() => void Linking.openURL(GOOGLE_AI_STUDIO_APIKEY_URL)}
          >
            <Ionicons name="open-outline" size={16} color={colors.onAccent} />
            <Text style={styles.studioPrimaryBtnText}>
              Abrir Google AI Studio
            </Text>
          </Pressable>

          <Pressable
            style={styles.studioLinkBtn}
            onPress={() => void Linking.openURL(GOOGLE_AI_STUDIO_APIKEY_URL)}
          >
            <Text style={styles.studioLinkText}>aistudio.google.com/apikey</Text>
          </Pressable>

          <View style={styles.divider} />

          <Pressable
            style={styles.faqToggleBtn}
            onPress={() => setFaqOpen((prev) => !prev)}
          >
            <Text style={styles.faqToggleText}>Dudas frecuentes y ayuda</Text>
            <Ionicons
              name={faqOpen ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={colors.accentText}
            />
          </Pressable>

          {faqOpen ? (
            <View style={styles.faqList}>
              {API_KEY_GUIDE_FAQ.map((faq) => (
                <View key={faq.question} style={styles.faqItem}>
                  <Text style={styles.faqQuestion}>{faq.question}</Text>
                  <Text style={styles.faqAnswer}>{faq.answer}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {compact ? (
            <Pressable
              style={styles.collapseGuideBtn}
              onPress={() => setGuideExpanded(false)}
            >
              <Text style={styles.collapseGuideText}>Ocultar guía</Text>
            </Pressable>
          ) : null}
        </View>
      )}

      <View style={styles.inputGroup}>
        <View style={styles.labelRow}>
          <Text style={styles.inputLabel}>
            {envStatus.free.configured
              ? 'Cambiar clave gratuita (recomendada)'
              : 'Pega aquí tu clave gratuita (recomendada)'}
          </Text>
          {envStatus.free.source === 'secure_store' ? (
            <Pressable onPress={() => void handleClearFreeOnly()} disabled={busy}>
              <Text style={styles.clearPaidText}>Quitar Free</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={styles.inputWrap}>
          <TextInput
            style={styles.input}
            value={freeDraft}
            onChangeText={setFreeDraft}
            placeholder="AIzaSy... o AQ...."
            placeholderTextColor={colors.textMuted}
            secureTextEntry={!showFree}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Pressable
            style={styles.eyeBtn}
            onPress={() => setShowFree((prev) => !prev)}
            accessibilityLabel="Mostrar u ocultar clave gratuita"
          >
            <Ionicons
              name={showFree ? 'eye-off-outline' : 'eye-outline'}
              size={18}
              color={colors.textSecondary}
            />
          </Pressable>
        </View>
      </View>

      {showPaidField || envStatus.paid.configured ? (
        <View style={styles.inputGroup}>
          <View style={styles.labelRow}>
            <Text style={styles.inputLabel}>
              Clave de pago (opcional · solo respaldo 429)
            </Text>
            {envStatus.paid.source === 'secure_store' ? (
              <Pressable onPress={() => void handleClearPaidOnly()} disabled={busy}>
                <Text style={styles.clearPaidText}>Quitar Paid</Text>
              </Pressable>
            ) : null}
          </View>
          <View style={styles.inputWrap}>
            <TextInput
              style={styles.input}
              value={paidDraft}
              onChangeText={setPaidDraft}
              placeholder="Opcional: AIzaSy... o AQ...."
              placeholderTextColor={colors.textMuted}
              secureTextEntry={!showPaid}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Pressable
              style={styles.eyeBtn}
              onPress={() => setShowPaid((prev) => !prev)}
              accessibilityLabel="Mostrar u ocultar clave de pago"
            >
              <Ionicons
                name={showPaid ? 'eye-off-outline' : 'eye-outline'}
                size={18}
                color={colors.textSecondary}
              />
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable
          style={styles.advancedPaidToggle}
          onPress={() => setShowPaidField(true)}
        >
          <Ionicons
            name="add-circle-outline"
            size={15}
            color={colors.accentText}
          />
          <Text style={styles.advancedPaidToggleText}>
            ¿Tienes una clave de pago opcional? (Avanzado)
          </Text>
        </Pressable>
      )}

      <Pressable
        style={[styles.primaryBtn, busy && styles.btnDisabled]}
        disabled={busy}
        onPress={() => void handleSave()}
      >
        {busy ? (
          <ActivityIndicator size="small" color={colors.onAccent} />
        ) : (
          <>
            <Ionicons name="shield-checkmark-outline" size={18} color={colors.onAccent} />
            <Text style={styles.primaryBtnText}>Guardar clave en este teléfono</Text>
          </>
        )}
      </Pressable>

      {hasDeviceKeys ? (
        <Pressable
          style={[styles.dangerBtn, busy && styles.btnDisabled]}
          disabled={busy}
          onPress={() => void handleClearDeviceKeys()}
        >
          <Ionicons name="trash-outline" size={16} color={colors.danger} />
          <Text style={styles.dangerBtnText}>
            Borrar claves guardadas en el teléfono
          </Text>
        </Pressable>
      ) : null}

      {statusMessage ? (
        <Text
          style={[
            styles.feedbackText,
            {
              color:
                statusMessage.kind === 'success' ? colors.success : colors.danger,
            },
          ]}
        >
          {statusMessage.text}
        </Text>
      ) : null}

      <Text style={styles.footerNote}>
        Las claves se guardan cifradas en Android (SecureStore) y nunca se
        incluyen en las copias de seguridad JSON.
      </Text>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 14,
      padding: 16,
      gap: 12,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    cardTitle: {
      color: colors.textPrimary,
      fontSize: 15,
      fontWeight: '700',
    },
    statusBox: {
      backgroundColor: colors.bg,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 12,
      padding: 12,
      gap: 10,
    },
    slotRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    slotInfo: {
      flex: 1,
      gap: 2,
    },
    slotTitle: {
      color: colors.textPrimary,
      fontSize: 12,
      fontWeight: '700',
    },
    slotMeta: {
      color: colors.textSecondary,
      fontSize: 12,
      fontFamily: 'monospace',
    },
    divider: {
      height: 1,
      backgroundColor: colors.border,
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
    guideToggleBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      backgroundColor: colors.surface2,
      borderColor: colors.borderButton,
      borderWidth: 1,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    guideToggleText: {
      flex: 1,
      color: colors.accentText,
      fontSize: 13,
      fontWeight: '700',
    },
    guideBox: {
      backgroundColor: colors.bg,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 12,
      padding: 14,
      gap: 10,
    },
    guideHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      flexWrap: 'wrap',
    },
    guideTitle: {
      color: colors.textPrimary,
      fontSize: 14,
      fontWeight: '800',
      flex: 1,
    },
    guideFreeBadge: {
      backgroundColor: colors.successSoft,
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: 999,
    },
    guideFreeBadgeText: {
      color: colors.success,
      fontSize: 11,
      fontWeight: '700',
    },
    guideIntro: {
      color: colors.textSecondary,
      fontSize: 12,
      lineHeight: 18,
    },
    guideStepsList: {
      gap: 10,
      marginTop: 2,
    },
    guideStepRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
    },
    guideStepCircle: {
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: colors.accent,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 1,
    },
    guideStepNum: {
      color: colors.onAccent,
      fontSize: 12,
      fontWeight: '800',
    },
    guideStepBody: {
      flex: 1,
      gap: 2,
    },
    guideStepTitle: {
      color: colors.textPrimary,
      fontSize: 13,
      fontWeight: '700',
    },
    guideLine: {
      color: colors.textSecondary,
      fontSize: 12,
      lineHeight: 17,
    },
    guideTipText: {
      color: colors.textMuted,
      fontSize: 11,
      lineHeight: 16,
      marginTop: 2,
    },
    studioPrimaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.accent,
      borderRadius: 10,
      paddingVertical: 11,
      paddingHorizontal: 14,
      marginTop: 2,
    },
    studioPrimaryBtnText: {
      color: colors.onAccent,
      fontSize: 13,
      fontWeight: '800',
    },
    studioLinkBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      alignSelf: 'center',
    },
    studioLinkText: {
      color: colors.accentText,
      fontSize: 12,
      fontWeight: '700',
    },
    faqToggleBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 4,
    },
    faqToggleText: {
      color: colors.accentText,
      fontSize: 12,
      fontWeight: '700',
    },
    faqList: {
      gap: 8,
    },
    faqItem: {
      backgroundColor: colors.surface2,
      borderRadius: 10,
      padding: 10,
      gap: 4,
    },
    faqQuestion: {
      color: colors.textPrimary,
      fontSize: 12,
      fontWeight: '700',
    },
    faqAnswer: {
      color: colors.textSecondary,
      fontSize: 12,
      lineHeight: 17,
    },
    collapseGuideBtn: {
      alignSelf: 'center',
      paddingVertical: 4,
    },
    collapseGuideText: {
      color: colors.textMuted,
      fontSize: 12,
      fontWeight: '600',
    },
    advancedPaidToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      alignSelf: 'flex-start',
      paddingVertical: 2,
    },
    advancedPaidToggleText: {
      color: colors.accentText,
      fontSize: 12,
      fontWeight: '600',
    },
    mono: {
      color: colors.accentText,
      fontFamily: 'monospace',
    },
    inputGroup: {
      gap: 6,
    },
    labelRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 8,
    },
    inputLabel: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '600',
      flexShrink: 1,
    },
    clearPaidText: {
      color: colors.warning,
      fontSize: 12,
      fontWeight: '700',
    },
    inputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.bg,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 10,
      paddingHorizontal: 10,
    },
    input: {
      flex: 1,
      color: colors.textPrimary,
      fontSize: 13,
      paddingVertical: 10,
      fontFamily: 'monospace',
    },
    eyeBtn: {
      padding: 6,
    },
    primaryBtn: {
      backgroundColor: colors.accent,
      borderRadius: 10,
      paddingVertical: 12,
      paddingHorizontal: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    primaryBtnText: {
      color: colors.onAccent,
      fontSize: 14,
      fontWeight: '800',
    },
    dangerBtn: {
      backgroundColor: colors.dangerSoft,
      borderColor: colors.danger,
      borderWidth: 1,
      borderRadius: 10,
      paddingVertical: 10,
      paddingHorizontal: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    dangerBtnText: {
      color: colors.danger,
      fontSize: 13,
      fontWeight: '700',
    },
    btnDisabled: {
      opacity: 0.6,
    },
    feedbackText: {
      fontSize: 12,
      lineHeight: 17,
      fontWeight: '600',
    },
    footerNote: {
      color: colors.textMuted,
      fontSize: 11,
      lineHeight: 16,
    },
  });
