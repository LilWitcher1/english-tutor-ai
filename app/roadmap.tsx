import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDb } from '../src/db/DbProvider';
import { getAllUnits } from '../src/db/repositories/curriculumRepo';
import { NORMAL_MASTERY_CAP } from '../src/domain/progressionEngine';
import {
  CEFR_LEVELS,
  type CEFRLevel,
  type CurriculumUnit,
} from '../src/domain/types';
import { useAppTheme, useThemedStyles, type ThemeColors } from '../src/theme/colors';

interface RoadmapSection {
  title: string;
  level: CEFRLevel;
  data: CurriculumUnit[];
}

type LevelFilter = 'ALL' | CEFRLevel;

export default function RoadmapScreen() {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const { db, profile, currentUnit, stats } = useDb();
  const [units, setUnits] = useState<CurriculumUnit[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('ALL');

  const loadUnits = useCallback(async () => {
    if (!db) return;
    const all = await getAllUnits(db);
    setUnits(all);
  }, [db]);

  useEffect(() => {
    void loadUnits();
  }, [loadUnits, stats, currentUnit?.id]);

  const sections = useMemo<RoadmapSection[]>(() => {
    const levelsToShow =
      levelFilter === 'ALL' ? CEFR_LEVELS : ([levelFilter] as const);
    return levelsToShow
      .map((level) => ({
        level,
        title: `Nivel ${level}`,
        data: units.filter((u) => u.cefr_level === level),
      }))
      .filter((s) => s.data.length > 0);
  }, [levelFilter, units]);

  const openUnitInTutor = (unitId: string) => {
    router.push({
      pathname: '/(tabs)/tutor',
      params: {
        reviewUnitId: unitId,
        practiceNonce: String(Date.now()),
      },
    });
  };

  const overallPct = stats?.total
    ? Math.round((stats.mastered / stats.total) * 100)
    : 0;

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace('/(tabs)/home')
          }
          style={{
            alignSelf: 'flex-start',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 12,
            paddingVertical: 5,
            borderRadius: 999,
            backgroundColor: colors.surface2,
            borderWidth: 1,
            borderColor: colors.border,
            marginBottom: 8,
          }}
        >
          <Ionicons name="arrow-back" size={14} color={colors.textPrimary} />
          <Text
            style={{
              color: colors.textPrimary,
              fontSize: 12,
              fontWeight: '700',
            }}
          >
            Inicio
          </Text>
        </Pressable>
        <View style={styles.headerTop}>
          <View style={styles.headerTitleCol}>
            <Text style={styles.title}>Mapa de Progreso A0 → C2</Text>
            <Text style={styles.subtitle}>
              {stats
                ? `${stats.mastered}/${stats.total} dominadas · ${profile?.xp ?? 0} XP · Racha ${profile?.streak_days ?? 0}d`
                : 'Cargando temario...'}
            </Text>
          </View>
          {currentUnit ? (
            <Pressable
              style={styles.activeShortcutBtn}
              onPress={() => openUnitInTutor(currentUnit.id)}
            >
              <Ionicons name="play" size={14} color={colors.onAccent} />
              <Text style={styles.activeShortcutText}>{currentUnit.id}</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.overallTrack}>
          <View
            style={[
              styles.overallFill,
              { width: `${Math.max(overallPct > 0 ? 3 : 0, overallPct)}%` },
            ]}
          />
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          <Pressable
            style={[
              styles.filterPill,
              levelFilter === 'ALL' && styles.filterPillActive,
            ]}
            onPress={() => setLevelFilter('ALL')}
          >
            <Text
              style={[
                styles.filterText,
                levelFilter === 'ALL' && styles.filterTextActive,
              ]}
            >
              Todos ({stats?.total ?? 70})
            </Text>
          </Pressable>
          {CEFR_LEVELS.map((lvl) => {
            const lvlStats = stats?.byLevel[lvl];
            const active = levelFilter === lvl;
            return (
              <Pressable
                key={lvl}
                style={[styles.filterPill, active && styles.filterPillActive]}
                onPress={() => setLevelFilter(lvl)}
              >
                <Text
                  style={[
                    styles.filterText,
                    active && styles.filterTextActive,
                  ]}
                >
                  {lvl} ({lvlStats ? `${lvlStats.mastered}/${lvlStats.total}` : '10'})
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => {
          const lvlStats = stats?.byLevel[section.level];
          return (
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>{section.title}</Text>
              <Text style={styles.sectionMeta}>
                {lvlStats
                  ? `${lvlStats.mastered}/${lvlStats.total} completadas`
                  : `${section.data.length} uds`}
              </Text>
            </View>
          );
        }}
        renderItem={({ item }) => {
          const isExpanded = expandedId === item.id;
          const isChallenge =
            item.status === 'in_progress' &&
            item.mastery_score >= NORMAL_MASTERY_CAP;

          const statusStyle =
            item.status === 'mastered'
              ? {
                  label: `Dominada (${item.mastery_score}%)`,
                  color: colors.success,
                  bg: colors.successSoft,
                  icon: 'checkmark-circle' as const,
                }
              : item.status === 'in_progress'
                ? {
                    label: isChallenge
                      ? `Misión final (${item.mastery_score}%)`
                      : `En curso (${item.mastery_score}%)`,
                    color: isChallenge ? colors.warning : colors.accentText,
                    bg: isChallenge ? colors.warningSoft : colors.accentSoft,
                    icon: 'play-circle' as const,
                  }
                : {
                    label: 'Bloqueada',
                    color: colors.textMuted,
                    bg: colors.bg,
                    icon: 'lock-closed' as const,
                  };

          return (
            <Pressable
              style={[
                styles.unitCard,
                item.status === 'in_progress' && styles.unitCardActive,
              ]}
              onPress={() => setExpandedId(isExpanded ? null : item.id)}
            >
              <View style={styles.unitTop}>
                <View style={styles.unitIdBox}>
                  <Text style={styles.unitId}>{item.id}</Text>
                </View>
                <View style={styles.unitTitleWrap}>
                  <Text style={styles.unitTitle}>{item.title}</Text>
                  <Text
                    style={styles.unitGrammar}
                    numberOfLines={isExpanded ? 4 : 1}
                  >
                    {item.grammar_focus}
                  </Text>
                </View>
              </View>

              {item.status === 'in_progress' ? (
                <View style={styles.unitProgressTrack}>
                  <View
                    style={[
                      styles.unitProgressFill,
                      {
                        width: `${item.mastery_score}%`,
                        backgroundColor: isChallenge
                          ? colors.warning
                          : colors.accent,
                      },
                    ]}
                  />
                </View>
              ) : null}

              <View style={styles.unitFooter}>
                <View
                  style={[
                    styles.statusPill,
                    { backgroundColor: statusStyle.bg },
                  ]}
                >
                  <Ionicons
                    name={statusStyle.icon}
                    size={14}
                    color={statusStyle.color}
                  />
                  <Text
                    style={[styles.statusText, { color: statusStyle.color }]}
                  >
                    {statusStyle.label}
                  </Text>
                </View>

                <View style={styles.footerRight}>
                  <Text style={styles.durationText}>
                    {item.estimated_minutes} min
                  </Text>
                  {item.status === 'in_progress' ? (
                    <Pressable
                      style={styles.practiceNowBtn}
                      onPress={() => openUnitInTutor(item.id)}
                    >
                      <Text style={styles.practiceNowText}>Practicar →</Text>
                    </Pressable>
                  ) : item.status === 'mastered' ? (
                    <Pressable
                      style={styles.reviewNowBtn}
                      onPress={() => openUnitInTutor(item.id)}
                    >
                      <Text style={styles.reviewNowText}>Repasar</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>

              {isExpanded ? (
                <View style={styles.detailBox}>
                  <Text style={styles.detailLabel}>Fonética:</Text>
                  <Text style={styles.detailText}>{item.phonetics_focus}</Text>

                  <Text style={styles.detailLabel}>Escenario oral:</Text>
                  <Text style={styles.detailText}>
                    {item.speaking_scenario}
                  </Text>

                  <Text style={styles.detailLabel}>Vocabulario clave:</Text>
                  <Text style={styles.detailText}>
                    {item.vocabulary_target.join(' · ')}
                  </Text>

                  <Text style={styles.detailLabel}>
                    Misión final (Meta: 80/100):
                  </Text>
                  <Text style={styles.detailText}>
                    {item.mini_challenge_prompt}
                  </Text>

                  {item.completed_at ? (
                    <Text style={styles.completedDateText}>
                      Completada: {item.completed_at.slice(0, 10)}
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    backgroundColor: colors.card,
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerTitleCol: {
    flex: 1,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '800',
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  activeShortcutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.accent,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  activeShortcutText: {
    color: colors.onAccent,
    fontSize: 12,
    fontWeight: '800',
  },
  overallTrack: {
    height: 7,
    borderRadius: 999,
    backgroundColor: colors.bg,
    overflow: 'hidden',
  },
  overallFill: {
    height: '100%',
    backgroundColor: colors.success,
    borderRadius: 999,
  },
  filterRow: {
    gap: 6,
    paddingVertical: 2,
  },
  filterPill: {
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  filterPillActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.userBubbleBorder,
  },
  filterText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  filterTextActive: {
    color: colors.accentText,
  },
  listContent: {
    padding: 16,
    paddingBottom: 32,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 8,
  },
  sectionTitle: {
    color: colors.accentText,
    fontSize: 16,
    fontWeight: '800',
  },
  sectionMeta: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  unitCard: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    gap: 10,
  },
  unitCardActive: {
    borderColor: colors.accent,
    backgroundColor: colors.cardElevated,
  },
  unitTop: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
  },
  unitIdBox: {
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  unitId: {
    color: colors.accentText,
    fontFamily: 'monospace',
    fontSize: 12,
    fontWeight: '700',
  },
  unitTitleWrap: {
    flex: 1,
    gap: 2,
  },
  unitTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  unitGrammar: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  unitProgressTrack: {
    height: 6,
    backgroundColor: colors.bg,
    borderRadius: 999,
    overflow: 'hidden',
  },
  unitProgressFill: {
    height: '100%',
  },
  unitFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  footerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
  },
  durationText: {
    color: colors.textMuted,
    fontSize: 12,
  },
  practiceNowBtn: {
    backgroundColor: colors.accent,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  practiceNowText: {
    color: colors.onAccent,
    fontSize: 12,
    fontWeight: '800',
  },
  reviewNowBtn: {
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  reviewNowText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  detailBox: {
    borderTopColor: colors.border,
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 4,
  },
  detailLabel: {
    color: colors.accentText,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 4,
  },
  detailText: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  completedDateText: {
    color: colors.success,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 6,
  },
});
