import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { TutorCorrection } from '../domain/tutorSchemas';
import { COLORS } from '../theme/colors';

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
      color: COLORS.warning,
      bg: COLORS.warningSoft,
    });
  }
  if (pronunciationTip) {
    badges.push({
      label: 'Pronunciación',
      color: COLORS.accent,
      bg: COLORS.accentSoft,
    });
  }
  if (ukDifference) {
    badges.push({
      label: 'Nota UK',
      color: COLORS.textPrimary,
      bg: COLORS.bg,
    });
  }
  if (connectedSpeechTip) {
    badges.push({
      label: 'Connected Speech',
      color: COLORS.success,
      bg: COLORS.successSoft,
    });
  }
  if (turn8MiniSummary) {
    badges.push({
      label: 'Resumen Turno 8',
      color: COLORS.accent,
      bg: COLORS.accentSoft,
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
          color={COLORS.textSecondary}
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

const styles = StyleSheet.create({
  container: {
    backgroundColor: COLORS.cardElevated,
    borderColor: COLORS.border,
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
    borderTopColor: COLORS.border,
    borderTopWidth: 1,
    padding: 12,
    gap: 10,
  },
  sectionBox: {
    backgroundColor: COLORS.bg,
    borderRadius: 10,
    padding: 10,
    gap: 3,
  },
  summaryBox: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accent,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  sectionTag: {
    color: COLORS.warning,
    fontSize: 11,
    fontWeight: '800',
  },
  tipTag: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: '800',
  },
  connectedTag: {
    color: COLORS.success,
    fontSize: 11,
    fontWeight: '800',
  },
  ukTag: {
    color: COLORS.textPrimary,
    fontSize: 11,
    fontWeight: '800',
  },
  wrongText: {
    color: COLORS.danger,
    fontSize: 13,
  },
  correctText: {
    color: COLORS.success,
    fontSize: 13,
    fontWeight: '700',
  },
  nativeText: {
    color: COLORS.textPrimary,
    fontSize: 13,
  },
  explainText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
});
