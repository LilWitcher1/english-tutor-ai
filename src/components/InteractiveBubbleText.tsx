import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  buildBotTextSegments,
  buildUserTextSegments,
  type VocabHighlightItem,
  type WordCorrectionItem,
} from '../domain/interactiveText';
import type { TutorCorrection } from '../domain/tutorSchemas';
import {
  useAppTheme,
  useThemedStyles,
  type ThemeColors,
} from '../theme/colors';

interface InteractiveBotTextProps {
  text: string;
  vocabHighlights?: readonly VocabHighlightItem[] | null;
  extraGlossary?: readonly {
    phrase: string;
    translationEs: string;
    noteEs?: string;
  }[] | null;
}

export function InteractiveBotText({
  text,
  vocabHighlights,
  extraGlossary,
}: InteractiveBotTextProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const segments = buildBotTextSegments(text, vocabHighlights, extraGlossary);
  const selectedSeg =
    selectedIdx !== null && segments[selectedIdx]?.kind === 'vocab'
      ? segments[selectedIdx]
      : null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.bubbleText}>
        {segments.map((seg, idx) => {
          if (seg.kind === 'plain') {
            return <Text key={idx}>{seg.text}</Text>;
          }
          const active = selectedIdx === idx;
          return (
            <Text
              key={idx}
              onPress={() => setSelectedIdx(active ? null : idx)}
              style={[styles.vocabWord, active && styles.vocabWordActive]}
            >
              {seg.text}
            </Text>
          );
        })}
      </Text>

      {selectedSeg && selectedSeg.kind === 'vocab' ? (
        <View style={styles.popoverCard}>
          <View style={styles.popoverHeader}>
            <Text style={styles.popoverWord}>{selectedSeg.text}</Text>
            <Pressable onPress={() => setSelectedIdx(null)} hitSlop={8}>
              <Ionicons name="close" size={14} color={colors.textMuted} />
            </Pressable>
          </View>
          <Text style={styles.popoverTranslation}>
            {selectedSeg.translationEs}
          </Text>
          {selectedSeg.noteEs ? (
            <Text style={styles.popoverNote}>{selectedSeg.noteEs}</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

interface InteractiveUserTextProps {
  text: string;
  wordCorrections?: readonly WordCorrectionItem[] | null;
  corrections?: readonly TutorCorrection[] | null;
}

export function InteractiveUserText({
  text,
  wordCorrections,
  corrections,
}: InteractiveUserTextProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const segments = buildUserTextSegments(text, wordCorrections, corrections);
  const selectedSeg =
    selectedIdx !== null && segments[selectedIdx]?.kind === 'wrong'
      ? segments[selectedIdx]
      : null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.bubbleText}>
        {segments.map((seg, idx) => {
          if (seg.kind === 'plain') {
            return <Text key={idx}>{seg.text}</Text>;
          }
          const active = selectedIdx === idx;
          return (
            <Text
              key={idx}
              onPress={() => setSelectedIdx(active ? null : idx)}
              style={[styles.wrongWord, active && styles.wrongWordActive]}
            >
              {seg.text}
            </Text>
          );
        })}
      </Text>

      {selectedSeg && selectedSeg.kind === 'wrong' ? (
        <View style={[styles.popoverCard, styles.popoverCardFix]}>
          <View style={styles.popoverHeader}>
            <Text style={styles.popoverKicker}>Cómo debería decirse</Text>
            <Pressable onPress={() => setSelectedIdx(null)} hitSlop={8}>
              <Ionicons name="close" size={14} color={colors.textMuted} />
            </Pressable>
          </View>
          <Text style={styles.popoverRight}>→ {selectedSeg.rightText}</Text>
          {selectedSeg.explanationEs ? (
            <Text style={styles.popoverNote}>{selectedSeg.explanationEs}</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrap: {
      gap: 8,
    },
    bubbleText: {
      color: colors.textPrimary,
      fontSize: 15,
      lineHeight: 22,
    },
    vocabWord: {
      fontWeight: '800',
      color: colors.textPrimary,
      textDecorationLine: 'underline',
      textDecorationColor: colors.accent,
    },
    vocabWordActive: {
      backgroundColor: colors.accentSoft,
      color: colors.accentText,
    },
    wrongWord: {
      fontWeight: '700',
      color: colors.warningText,
      backgroundColor: colors.warningSoft,
      textDecorationLine: 'underline',
      textDecorationColor: colors.warning,
    },
    wrongWordActive: {
      backgroundColor: colors.warningSoft,
    },
    popoverCard: {
      backgroundColor: colors.bg,
      borderColor: colors.userBubbleBorder,
      borderWidth: 1,
      borderRadius: 10,
      paddingHorizontal: 10,
      paddingVertical: 8,
      gap: 3,
    },
    popoverCardFix: {
      borderColor: colors.warning,
    },
    popoverHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    popoverWord: {
      color: colors.accentText,
      fontSize: 12,
      fontWeight: '800',
    },
    popoverKicker: {
      color: colors.warning,
      fontSize: 10,
      fontWeight: '800',
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    popoverTranslation: {
      color: colors.textPrimary,
      fontSize: 13,
      fontWeight: '700',
    },
    popoverRight: {
      color: colors.success,
      fontSize: 13,
      fontWeight: '800',
    },
    popoverNote: {
      color: colors.textSecondary,
      fontSize: 12,
      lineHeight: 17,
    },
  });
