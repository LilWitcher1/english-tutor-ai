import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ExplainAnswerResponse } from '../domain/tutorSchemas';
import {
  useAppTheme,
  useThemedStyles,
  type ThemeColors,
} from '../theme/colors';

interface ExplainAnswerPanelProps {
  explanation: ExplainAnswerResponse;
  onSpeakNatural?: (text: string) => void;
  onClose?: () => void;
}

function getVerdictMeta(
  verdict: ExplainAnswerResponse['verdict_badge'],
  colors: ThemeColors
) {
  switch (verdict) {
    case 'natural':
      return {
        bg: colors.successSoft,
        color: colors.success,
        label: 'Suena natural',
      };
    case 'almost':
      return {
        bg: colors.warningSoft,
        color: colors.warning,
        label: 'Casi perfecto',
      };
    default:
      return {
        bg: colors.warningSoft,
        color: colors.warning,
        label: 'Conviene corregir',
      };
  }
}

export function ExplainAnswerPanel({
  explanation,
  onSpeakNatural,
  onClose,
}: ExplainAnswerPanelProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const verdict = getVerdictMeta(explanation.verdict_badge, colors);

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Ionicons name="sparkles-outline" size={14} color={colors.accentText} />
          <Text style={styles.titleText}>Explicación de tu respuesta</Text>
          <View style={[styles.badge, { backgroundColor: verdict.bg }]}>
            <Text style={[styles.badgeText, { color: verdict.color }]}>
              {verdict.label}
            </Text>
          </View>
        </View>
        {onClose ? (
          <Pressable onPress={onClose} hitSlop={8}>
            <Ionicons name="close" size={16} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <Text style={styles.summaryText}>{explanation.summary_es}</Text>

      <View style={styles.nativeBox}>
        <Text style={styles.nativeKicker}>Versión natural recomendada:</Text>
        <View style={styles.nativeRow}>
          <Text style={styles.nativeText}>“{explanation.natural_version_en}”</Text>
          {onSpeakNatural ? (
            <Pressable
              style={styles.listenBtn}
              onPress={() => onSpeakNatural(explanation.natural_version_en)}
            >
              <Ionicons
                name="volume-high-outline"
                size={14}
                color={colors.accentText}
              />
              <Text style={styles.listenBtnText}>Escuchar</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {explanation.breakdown.length > 0 ? (
        <View style={styles.breakdownList}>
          {explanation.breakdown.map((item, idx) => (
            <View key={idx} style={styles.breakdownRow}>
              <Text style={styles.breakdownLine}>
                <Text style={styles.breakdownBad}>{item.phrase}</Text>
                {' → '}
                <Text style={styles.breakdownGood}>{item.better_way}</Text>
              </Text>
              <Text style={styles.breakdownReason}>{item.reason_es}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <Text style={styles.tipText}>💡 {explanation.tip_es}</Text>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surface1,
      borderColor: colors.userBubbleBorder,
      borderWidth: 1,
      borderRadius: 14,
      padding: 12,
      gap: 8,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    titleRow: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
    },
    titleText: {
      color: colors.textPrimary,
      fontSize: 13,
      fontWeight: '800',
    },
    badge: {
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    badgeText: {
      fontSize: 10,
      fontWeight: '700',
    },
    summaryText: {
      color: colors.textButtonNeutral,
      fontSize: 13,
      lineHeight: 19,
    },
    nativeBox: {
      backgroundColor: colors.surface2,
      borderRadius: 10,
      padding: 10,
      gap: 5,
    },
    nativeKicker: {
      color: colors.textMuted,
      fontSize: 11,
    },
    nativeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    nativeText: {
      flex: 1,
      color: colors.success,
      fontSize: 13,
      fontWeight: '800',
    },
    listenBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.bg,
      borderRadius: 999,
      paddingHorizontal: 9,
      paddingVertical: 5,
    },
    listenBtnText: {
      color: colors.accentText,
      fontSize: 11,
      fontWeight: '700',
    },
    breakdownList: {
      gap: 6,
    },
    breakdownRow: {
      backgroundColor: colors.surface2,
      borderRadius: 8,
      padding: 8,
      gap: 2,
    },
    breakdownLine: {
      color: colors.textPrimary,
      fontSize: 12,
      lineHeight: 17,
    },
    breakdownBad: {
      color: colors.warning,
    },
    breakdownGood: {
      color: colors.success,
      fontWeight: '800',
    },
    breakdownReason: {
      color: colors.textSecondary,
      fontSize: 11,
      lineHeight: 16,
    },
    tipText: {
      color: colors.accentText,
      fontSize: 12,
      lineHeight: 17,
      fontWeight: '600',
    },
  });
