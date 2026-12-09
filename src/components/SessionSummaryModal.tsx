import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { ActionableSessionSummary } from '../domain/types';
import { useAppTheme, useThemedStyles, type ThemeColors } from '../theme/colors';

interface SessionSummaryModalProps {
  visible: boolean;
  summary: ActionableSessionSummary | null;
  errorMessage: string | null;
  busy: boolean;
  onRetryGemini: () => void;
  onSaveLocalFallback: () => void;
  onClose: () => void;
}

export function SessionSummaryModal({
  visible,
  summary,
  errorMessage,
  busy,
  onRetryGemini,
  onSaveLocalFallback,
  onClose,
}: SessionSummaryModalProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);

  const mins = summary
    ? Math.max(1, Math.round(summary.factual_stats.duration_seconds / 60))
    : 0;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View>
              <Text style={styles.kicker}>CIERRE DE SESIÓN</Text>
              <Text style={styles.title}>Resumen accionable</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            {busy ? (
              <View style={styles.loadingCard}>
                <ActivityIndicator size="small" color={colors.accent} />
                <Text style={styles.bodyText}>
                  Analizando tus turnos reales para preparar el resumen...
                </Text>
              </View>
            ) : null}

            {errorMessage && !busy ? (
              <View style={styles.errorCard}>
                <Text style={styles.errorTitle}>
                  No se pudo generar el resumen con Gemini
                </Text>
                <Text style={styles.errorBody}>{errorMessage}</Text>
                <Text style={styles.helperText}>
                  Tus turnos siguen guardados. Puedes reintentar o guardar un resumen local sin IA.
                </Text>
                <View style={styles.actionsRow}>
                  <Pressable style={styles.primaryBtn} onPress={onRetryGemini}>
                    <Text style={styles.primaryBtnText}>Reintentar IA</Text>
                  </Pressable>
                  <Pressable
                    style={styles.secondaryBtn}
                    onPress={onSaveLocalFallback}
                  >
                    <Text style={styles.secondaryBtnText}>Resumen local</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {summary && !busy ? (
              <View style={styles.summaryStack}>
                <View style={styles.badgesRow}>
                  <Text style={styles.badgeInfo}>
                    {summary.source === 'gemini'
                      ? 'Validado con Gemini'
                      : 'Resumen local'}
                  </Text>
                  <Text style={styles.badgeWarn}>
                    {summary.factual_stats.user_turns_count} intervenciones · {mins} min
                  </Text>
                  <Text style={styles.badgeOk}>
                    {summary.factual_stats.mistakes_logged_count} correcciones
                  </Text>
                </View>

                <View style={styles.quoteBox}>
                  <Text style={styles.bodyText}>{summary.summary_text}</Text>
                </View>

                {summary.strengths_es.length > 0 ? (
                  <View style={[styles.section, styles.sectionOk]}>
                    <Text style={styles.sectionTitle}>Qué hiciste bien</Text>
                    {summary.strengths_es.map((item, idx) => (
                      <Text key={idx} style={styles.bulletText}>
                        • {item}
                      </Text>
                    ))}
                  </View>
                ) : null}

                {summary.improvements_es.length > 0 ? (
                  <View style={[styles.section, styles.sectionImprove]}>
                    <Text style={styles.sectionTitle}>
                      Aspectos concretos para mejorar
                    </Text>
                    {summary.improvements_es.map((item, idx) => (
                      <Text key={idx} style={styles.bulletText}>
                        • {item}
                      </Text>
                    ))}
                  </View>
                ) : null}

                {summary.review_items.length > 0 ? (
                  <View style={[styles.section, styles.sectionReview]}>
                    <Text style={styles.sectionTitle}>
                      Errores o expresiones para repasar
                    </Text>
                    {summary.review_items.map((rev, idx) => (
                      <View key={idx} style={styles.reviewItem}>
                        <Text style={styles.reviewMain}>{rev.item}</Text>
                        <Text style={styles.helperText}>{rev.reason_es}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                <View style={[styles.section, styles.sectionNext]}>
                  <Text style={styles.sectionTitle}>
                    Recomendación para la próxima sesión
                  </Text>
                  <Text style={styles.bodyText}>
                    {summary.next_session_recommendation_es}
                  </Text>
                </View>
              </View>
            ) : null}
          </ScrollView>

          <Pressable style={styles.closeBtn} onPress={onClose}>
            <Text style={styles.primaryBtnText}>Continuar</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.65)',
      justifyContent: 'flex-end',
    },
    sheet: {
      maxHeight: '88%',
      backgroundColor: colors.surface1,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      padding: 18,
      gap: 12,
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    kicker: {
      color: colors.accentText,
      fontSize: 10.5,
      fontWeight: '800',
      letterSpacing: 0.7,
    },
    title: {
      color: colors.textPrimary,
      fontSize: 18,
      fontWeight: '800',
    },
    body: {
      gap: 10,
      paddingBottom: 8,
    },
    loadingCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: colors.surface2,
      padding: 12,
      borderRadius: 12,
    },
    errorCard: {
      backgroundColor: colors.dangerSoft,
      borderWidth: 1,
      borderColor: colors.danger,
      borderRadius: 12,
      padding: 12,
      gap: 6,
    },
    errorTitle: {
      color: colors.danger,
      fontWeight: '800',
      fontSize: 13.5,
    },
    errorBody: {
      color: colors.textPrimary,
      fontSize: 12.5,
    },
    actionsRow: {
      flexDirection: 'row',
      gap: 8,
      marginTop: 4,
    },
    summaryStack: {
      gap: 10,
    },
    badgesRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    badgeInfo: {
      backgroundColor: colors.accentSoft,
      color: colors.accentText,
      fontSize: 11,
      fontWeight: '700',
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
    },
    badgeWarn: {
      backgroundColor: colors.warningSoft,
      color: colors.warning,
      fontSize: 11,
      fontWeight: '700',
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
    },
    badgeOk: {
      backgroundColor: colors.successSoft,
      color: colors.success,
      fontSize: 11,
      fontWeight: '700',
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
    },
    quoteBox: {
      backgroundColor: colors.surface2,
      borderRadius: 10,
      padding: 10,
    },
    section: {
      backgroundColor: colors.surface2,
      borderRadius: 10,
      padding: 10,
      gap: 4,
      borderLeftWidth: 3,
    },
    sectionOk: { borderLeftColor: colors.success },
    sectionImprove: { borderLeftColor: colors.warning },
    sectionReview: { borderLeftColor: colors.accent },
    sectionNext: { borderLeftColor: colors.accentText },
    sectionTitle: {
      color: colors.textPrimary,
      fontSize: 12.5,
      fontWeight: '800',
    },
    bodyText: {
      color: colors.textPrimary,
      fontSize: 13,
      lineHeight: 19,
    },
    bulletText: {
      color: colors.textSecondary,
      fontSize: 12.5,
      lineHeight: 18,
    },
    reviewItem: {
      backgroundColor: colors.surface1,
      borderRadius: 8,
      padding: 8,
      gap: 2,
    },
    reviewMain: {
      color: colors.textPrimary,
      fontSize: 12.5,
      fontWeight: '700',
    },
    helperText: {
      color: colors.textMuted,
      fontSize: 11.5,
      lineHeight: 16,
    },
    primaryBtn: {
      backgroundColor: colors.accent,
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: 10,
    },
    primaryBtnText: {
      color: colors.onAccent,
      fontWeight: '700',
      fontSize: 13,
      textAlign: 'center',
    },
    secondaryBtn: {
      backgroundColor: colors.surface2,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: 10,
    },
    secondaryBtnText: {
      color: colors.textPrimary,
      fontWeight: '600',
      fontSize: 13,
    },
    closeBtn: {
      backgroundColor: colors.accent,
      borderRadius: 12,
      paddingVertical: 12,
      alignItems: 'center',
    },
  });
