import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { RoleplayMission } from '../domain/tutorSchemas';
import {
  useAppTheme,
  useThemedStyles,
  type ThemeColors,
} from '../theme/colors';

interface MissionCardProps {
  mission: RoleplayMission;
  currentTurn: number;
  maxTurns: number;
}

export function MissionCard({
  mission,
  currentTurn,
  maxTurns,
}: MissionCardProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const [expanded, setExpanded] = useState(false);
  const clampedTurn = Math.min(currentTurn, maxTurns);
  const pct = Math.min(100, Math.round((clampedTurn / maxTurns) * 100));

  return (
    <View style={styles.card}>
      <Pressable
        style={styles.header}
        onPress={() => setExpanded((v) => !v)}
      >
        <View style={styles.titleRow}>
          <Ionicons name="flag" size={14} color={colors.warning} />
          <Text style={styles.title} numberOfLines={1}>
            Tu misión · {clampedTurn}/{maxTurns}
          </Text>
        </View>
        <View style={styles.rightRow}>
          <View style={styles.metaPill}>
            <Text style={styles.metaPillText}>Meta: 80/100</Text>
          </View>
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={15}
            color={colors.warning}
          />
        </View>
      </Pressable>

      {expanded ? (
        <View style={styles.body}>
          <View style={styles.turnTrack}>
            <View style={[styles.turnFill, { width: `${pct}%` }]} />
          </View>
          <Text style={styles.persona}>
            Personaje:{' '}
            <Text style={styles.personaValue}>{mission.tutor_persona}</Text>
          </Text>
          <Text style={styles.missionText}>{mission.user_mission_es}</Text>
          <Text style={styles.criteria}>
            Objetivo: {mission.success_criteria_es}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surface1,
      borderBottomColor: colors.border,
      borderBottomWidth: 1,
      paddingHorizontal: 14,
      paddingVertical: 6,
      gap: 8,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flex: 1,
    },
    title: {
      color: colors.warning,
      fontSize: 12,
      fontWeight: '800',
    },
    rightRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    metaPill: {
      backgroundColor: colors.warningSoft,
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    metaPillText: {
      color: colors.warning,
      fontSize: 10,
      fontWeight: '800',
    },
    body: {
      backgroundColor: colors.surface2,
      borderRadius: 12,
      padding: 10,
      gap: 4,
    },
    turnTrack: {
      height: 4,
      backgroundColor: colors.bg,
      borderRadius: 999,
      overflow: 'hidden',
      marginBottom: 4,
    },
    turnFill: {
      height: '100%',
      backgroundColor: colors.warning,
    },
    persona: {
      color: colors.textSecondary,
      fontSize: 12,
    },
    personaValue: {
      color: colors.textPrimary,
      fontWeight: '700',
    },
    missionText: {
      color: colors.textPrimary,
      fontSize: 13,
      fontWeight: '700',
      lineHeight: 18,
    },
    criteria: {
      color: colors.textSecondary,
      fontSize: 11,
      lineHeight: 16,
    },
  });
