import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { RoleplayMission } from '../domain/tutorSchemas';
import { COLORS } from '../theme/colors';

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
  const [expanded, setExpanded] = useState(true);

  return (
    <View style={styles.card}>
      <Pressable
        style={styles.header}
        onPress={() => setExpanded((v) => !v)}
      >
        <View style={styles.titleRow}>
          <Ionicons name="flag" size={15} color={COLORS.warning} />
          <Text style={styles.title}>
            Tu misión · Roleplay ({Math.min(currentTurn, maxTurns)}/{maxTurns}{' '}
            turnos)
          </Text>
        </View>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={16}
          color={COLORS.warning}
        />
      </Pressable>

      {expanded ? (
        <View style={styles.body}>
          <Text style={styles.persona}>
            Personaje del tutor:{' '}
            <Text style={styles.personaValue}>{mission.tutor_persona}</Text>
          </Text>
          <Text style={styles.missionText}>{mission.user_mission_es}</Text>
          <Text style={styles.criteria}>
            Objetivo (&gt;= 80/100): {mission.success_criteria_es}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.warningSoft,
    borderBottomColor: COLORS.warning,
    borderBottomWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 9,
    gap: 6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    color: COLORS.warning,
    fontSize: 12,
    fontWeight: '800',
  },
  body: {
    gap: 3,
  },
  persona: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },
  personaValue: {
    color: COLORS.textPrimary,
    fontWeight: '700',
  },
  missionText: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  criteria: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 16,
  },
});
