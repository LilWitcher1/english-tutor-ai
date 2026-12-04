import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CHUNK_GOAL_TARGET } from '../domain/acquisitionHelpers';
import type { SessionChunkItem } from '../domain/tutorSchemas';
import {
  useAppTheme,
  useThemedStyles,
  type ThemeColors,
} from '../theme/colors';

interface ChunksGoalBarProps {
  chunks: readonly SessionChunkItem[];
  usedChunks: readonly string[];
  onPlayExample?: (text: string) => void;
}

export function ChunksGoalBar({
  chunks,
  usedChunks,
  onPlayExample,
}: ChunksGoalBarProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const [expanded, setExpanded] = useState(false);
  const [inspectedIdx, setInspectedIdx] = useState<number | null>(null);

  if (chunks.length === 0) {
    return null;
  }

  const usedCount = chunks.filter((c) => usedChunks.includes(c.chunk)).length;
  const goalMet = usedCount >= CHUNK_GOAL_TARGET;

  return (
    <View style={styles.container}>
      <Pressable
        style={styles.headerRow}
        onPress={() => setExpanded((v) => !v)}
      >
        <View style={styles.titleWrap}>
          <Ionicons
            name={goalMet ? 'checkmark-circle' : 'layers-outline'}
            size={14}
            color={goalMet ? colors.success : colors.accentText}
          />
          <Text style={styles.title} numberOfLines={1}>
            Chunks reales ({usedCount}/{chunks.length})
          </Text>
        </View>
        <View style={styles.rightMeta}>
          {goalMet ? (
            <Text style={styles.goalMetBadge}>¡Meta!</Text>
          ) : (
            <Text style={styles.metaHint}>Meta: ≥ {CHUNK_GOAL_TARGET}</Text>
          )}
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={15}
            color={colors.textSecondary}
          />
        </View>
      </Pressable>

      {expanded ? (
        <View style={styles.body}>
          <View style={styles.chipsRow}>
            {chunks.map((item, idx) => {
              const isUsed = usedChunks.includes(item.chunk);
              const isInspected = inspectedIdx === idx;
              return (
                <Pressable
                  key={`${item.chunk}-${idx}`}
                  style={[
                    styles.chip,
                    isUsed && styles.chipUsed,
                    isInspected && styles.chipInspected,
                  ]}
                  onPress={() =>
                    setInspectedIdx((prev) => (prev === idx ? null : idx))
                  }
                >
                  <Ionicons
                    name={isUsed ? 'checkmark-circle' : 'ellipse-outline'}
                    size={13}
                    color={isUsed ? colors.success : colors.textMuted}
                  />
                  <Text
                    style={[
                      styles.chipText,
                      isUsed && styles.chipTextUsed,
                    ]}
                  >
                    {item.chunk}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {inspectedIdx !== null && chunks[inspectedIdx] ? (
            <View style={styles.detailBox}>
              <Text style={styles.detailMeaning}>
                ES: {chunks[inspectedIdx].meaning_es}
              </Text>
              <View style={styles.exampleRow}>
                <Text style={styles.detailExample}>
                  “{chunks[inspectedIdx].example_en}”
                </Text>
                {onPlayExample ? (
                  <Pressable
                    style={styles.playTinyBtn}
                    onPress={() =>
                      onPlayExample(chunks[inspectedIdx].example_en)
                    }
                  >
                    <Ionicons
                      name="volume-high-outline"
                      size={14}
                      color={colors.accent}
                    />
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : (
            <Text style={styles.tapHint}>
              Toca un bloque para ver significado y ejemplo nativo.
            </Text>
          )}
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      backgroundColor: colors.surface1,
      borderBottomColor: colors.border,
      borderBottomWidth: 1,
      paddingHorizontal: 14,
      paddingVertical: 6,
      gap: 8,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    titleWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flex: 1,
    },
    title: {
      color: colors.textPrimary,
      fontSize: 12,
      fontWeight: '700',
    },
    rightMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    metaHint: {
      color: colors.textSecondary,
      fontSize: 11,
      fontWeight: '600',
    },
    goalMetBadge: {
      color: colors.success,
      backgroundColor: colors.successSoft,
      fontSize: 10,
      fontWeight: '800',
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 999,
    },
    body: {
      gap: 6,
    },
    chipsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.surface2,
      borderColor: colors.borderButton,
      borderWidth: 1,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    chipUsed: {
      backgroundColor: colors.successSoft,
      borderColor: 'transparent',
    },
    chipInspected: {
      borderColor: colors.accentText,
    },
    chipText: {
      color: colors.textPrimary,
      fontSize: 12,
      fontWeight: '700',
    },
    chipTextUsed: {
      color: colors.success,
    },
    detailBox: {
      backgroundColor: colors.bg,
      borderRadius: 8,
      padding: 8,
      gap: 3,
    },
    detailMeaning: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '600',
    },
    exampleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    detailExample: {
      color: colors.textPrimary,
      fontSize: 12,
      fontStyle: 'italic',
      flex: 1,
    },
    playTinyBtn: {
      padding: 4,
      borderRadius: 999,
      backgroundColor: colors.accentSoft,
    },
    tapHint: {
      color: colors.textMuted,
      fontSize: 11,
    },
  });
