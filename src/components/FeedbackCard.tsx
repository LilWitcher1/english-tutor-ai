import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { TutorCorrection } from '../domain/tutorSchemas';
import {
  useAppTheme,
  useThemedStyles,
  type ThemeColors,
} from '../theme/colors';

export interface FeedbackCardProps {
  corrections: TutorCorrection[];
  pronunciationTip: string | null;
  ukDifference: string | null;
  connectedSpeechTip: string | null;
  turn8MiniSummary: string | null;
  defaultExpanded?: boolean;
}

export function FeedbackCard({
  corrections,
  pronunciationTip,
  ukDifference,
  connectedSpeechTip,
  turn8MiniSummary,
  defaultExpanded = false,
}: FeedbackCardProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const [expanded, setExpanded] = useState(defaultExpanded);

  const hasContent =
    corrections.length > 0 ||
    Boolean(pronunciationTip) ||
    Boolean(ukDifference) ||
    Boolean(connectedSpeechTip) ||
    Boolean(turn8MiniSummary);

  if (!hasContent) {
    return null;
  }

  const badges: Array<{ label: string; color: string; bg: string }> = [];
  if (corrections.length > 0) {
    badges.push({
      label:
        corrections.length === 1
          ? '1 corrección'
          : `${corrections.length} correcciones`,
      color: colors.warning,
      bg: colors.warningSoft,
    });
  }
  if (pronunciationTip) {
    badges.push({
      label: 'Pronunciación',
      color: colors.accentText,
      bg: colors.accentSoft,
    });
  }
  if (ukDifference) {
    badges.push({
      label: 'Nota UK',
      color: colors.textPrimary,
      bg: colors.bg,
    });
  }
  if (connectedSpeechTip) {
    badges.push({
      label: 'Connected Speech',
      color: colors.success,
      bg: colors.successSoft,
    });
  }
  if (turn8MiniSummary) {
    badges.push({
      label: 'Resumen Turno 8',
      color: colors.accentText,
      bg: colors.accentSoft,
    });
  }

  return (
    <View style={styles.container}>
      <Pressable
        style={styles.header}
        onPress={() => setExpanded((prev) => !prev)}
      >
        <View style={styles.badgesRow}>
          {badges.map((badge) => (
            <View
              key={badge.label}
              style={[styles.badge, { backgroundColor: badge.bg }]}
            >
              <Text style={[styles.badgeText, { color: badge.color }]}>
                {badge.label}
              </Text>
            </View>
          ))}
        </View>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={18}
          color={colors.textSecondary}
        />
      </Pressable>

      {expanded ? (
        <View style={styles.body}>
          {corrections.map((c, idx) => (
            <View key={`${c.original}-${idx}`} style={styles.sectionBox}>
              <Text style={styles.sectionTag}>
                CORRECCIÓN · {c.category.toUpperCase()}
              </Text>
              <Text style={styles.wrongText}>Dijiste: {c.original}</Text>
              <Text style={styles.correctText}>Correcto: {c.corrected}</Text>
              <Text style={styles.nativeText}>Nativo: {c.native_way}</Text>
              <Text style={styles.explainText}>{c.explanation_es}</Text>
            </View>
          ))}

          {pronunciationTip ? (
            <View style={styles.sectionBox}>
              <Text style={styles.tipTag}>FONÉTICA / PRONUNCIACIÓN</Text>
              <Text style={styles.explainText}>{pronunciationTip}</Text>
            </View>
          ) : null}

          {connectedSpeechTip ? (
            <View style={styles.sectionBox}>
              <Text style={styles.connectedTag}>CONNECTED SPEECH (INGLÉS REAL)</Text>
              <Text style={styles.explainText}>{connectedSpeechTip}</Text>
            </View>
          ) : null}

          {ukDifference ? (
            <View style={styles.sectionBox}>
              <Text style={styles.ukTag}>DIFERENCIA EN INGLÉS BRITÁNICO (UK)</Text>
              <Text style={styles.explainText}>{ukDifference}</Text>
            </View>
          ) : null}

          {turn8MiniSummary ? (
            <View style={styles.summaryBox}>
              <Text style={styles.tipTag}>MINI RESUMEN DE RONDA (TURNO 8)</Text>
              <Text style={styles.explainText}>{turn8MiniSummary}</Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      backgroundColor: colors.surface2,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 12,
      overflow: 'hidden',
      marginTop: 6,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      paddingVertical: 10,
      gap: 8,
    },
    badgesRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      flex: 1,
    },
    badge: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
    },
    badgeText: {
      fontSize: 11,
      fontWeight: '700',
    },
    body: {
      borderTopColor: colors.border,
      borderTopWidth: 1,
      padding: 12,
      gap: 10,
    },
    sectionBox: {
      backgroundColor: colors.bg,
      borderRadius: 10,
      padding: 10,
      gap: 3,
    },
    summaryBox: {
      backgroundColor: colors.accentSoft,
      borderColor: colors.userBubbleBorder,
      borderWidth: 1,
      borderRadius: 10,
      padding: 10,
      gap: 4,
    },
    sectionTag: {
      color: colors.warning,
      fontSize: 11,
      fontWeight: '800',
    },
    tipTag: {
      color: colors.accentText,
      fontSize: 11,
      fontWeight: '800',
    },
    connectedTag: {
      color: colors.success,
      fontSize: 11,
      fontWeight: '800',
    },
    ukTag: {
      color: colors.textPrimary,
      fontSize: 11,
      fontWeight: '800',
    },
    wrongText: {
      color: colors.danger,
      fontSize: 13,
    },
    correctText: {
      color: colors.success,
      fontSize: 13,
      fontWeight: '700',
    },
    nativeText: {
      color: colors.textPrimary,
      fontSize: 13,
    },
    explainText: {
      color: colors.textSecondary,
      fontSize: 13,
      lineHeight: 18,
      marginTop: 2,
    },
  });
