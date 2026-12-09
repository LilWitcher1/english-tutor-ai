import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ImageSourcePropType,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DailyPlanCard } from '../../src/components/DailyPlanCard';
import { TutorAvatar } from '../../src/components/TutorAvatar';
import { useDb } from '../../src/db/DbProvider';
import { getTodayChatHistory } from '../../src/db/repositories/chatHistoryRepo';
import { getAllUnits } from '../../src/db/repositories/curriculumRepo';
import { listCustomRoleplays } from '../../src/db/repositories/customRoleplayRepo';
import {
  formatLocalDayKey,
  getCompletedDailySteps,
  toggleDailyStepCompleted,
} from '../../src/db/repositories/dailyPlanRepo';
import { getPendingMistakes } from '../../src/db/repositories/mistakeRepo';
import { updateProfileSettings } from '../../src/db/repositories/profileRepo';
import { listTodayPronunciationAttempts } from '../../src/db/repositories/pronunciationRepo';
import {
  listSavedRoleplaySessions,
  type SavedRoleplaySession,
} from '../../src/db/repositories/roleplaySessionRepo';
import { getLatestSessionSummary } from '../../src/db/repositories/sessionRepo';
import { listStoryProgress } from '../../src/db/repositories/storyProgressRepo';
import { getAvatarStyleMeta } from '../../src/domain/avatarConfig';
import {
  buildDailyPlan,
  type DailyPlan,
  type DailyPlanStep,
} from '../../src/domain/dailyPlanEngine';
import {
  getLearningGoalMeta,
  LEARNING_GOAL_OPTIONS,
  rankRoleplayScenariosForGoal,
} from '../../src/domain/learningGoals';
import {
  ROLEPLAY_SCENARIOS,
  type RoleplayScenario,
} from '../../src/domain/roleplayScenarios';
import type { AvatarStyle, LearningGoal } from '../../src/domain/types';
import {
  useAppTheme,
  useThemedStyles,
  type ThemeColors,
} from '../../src/theme/colors';

const MINI_AVATAR: Record<AvatarStyle, ImageSourcePropType> = {
  alex: require('../../assets/avatars/alex.png'),
  maya: require('../../assets/avatars/maya.png'),
  nova: require('../../assets/avatars/nova.png'),
};

export default function HomeScreen() {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const { db, profile, currentUnit, stats, refresh } = useDb();

  const [dailyPlan, setDailyPlan] = useState<DailyPlan | null>(null);
  const [customScenarios, setCustomScenarios] = useState<RoleplayScenario[]>([]);
  const [savedRoleplays, setSavedRoleplays] = useState<SavedRoleplaySession[]>(
    []
  );
  const [activeMistakesCount, setActiveMistakesCount] = useState(0);
  const [goalBusy, setGoalBusy] = useState(false);

  const loadHomeData = useCallback(async () => {
    if (!db || !profile) return;
    try {
      const dayKey = formatLocalDayKey();
      const [
        units,
        pendingMistakes,
        latestSummary,
        manualCompletedStepIds,
        pronLogs,
        todayHistory,
        roleplaySessions,
        customs,
        storyProgress,
      ] = await Promise.all([
        getAllUnits(db),
        getPendingMistakes(db, 30),
        getLatestSessionSummary(db),
        getCompletedDailySteps(db, dayKey),
        listTodayPronunciationAttempts(db, dayKey),
        getTodayChatHistory(db),
        listSavedRoleplaySessions(db),
        listCustomRoleplays(db),
        listStoryProgress(db),
      ]);

      setCustomScenarios(customs);
      setSavedRoleplays(roleplaySessions);
      setActiveMistakesCount(pendingMistakes.filter((m) => !m.resolved).length);
      setDailyPlan(
        buildDailyPlan({
          dayKey,
          profile,
          currentUnit,
          units,
          pendingMistakes,
          latestSummary,
          todayUserTurnsCount: todayHistory.filter((h) => h.role === 'user')
            .length,
          todayPronunciationCount: pronLogs.length,
          roleplaySessions,
          storyProgress,
          customRoleplays: customs,
          manualCompletedStepIds,
          recentPronunciationLogs: pronLogs,
        })
      );
    } catch {
      // Non-fatal
    }
  }, [currentUnit, db, profile]);

  useEffect(() => {
    void loadHomeData();
  }, [loadHomeData, profile?.updated_at]);

  const avatarStyle = profile?.avatar_style ?? 'alex';
  const avatarMeta = getAvatarStyleMeta(avatarStyle);
  const goalMeta = getLearningGoalMeta(profile?.learning_goal);
  const activeTheme = profile?.app_theme ?? 'oscuro';

  const rankedScenarios = useMemo(
    () =>
      rankRoleplayScenariosForGoal(
        [...customScenarios, ...ROLEPLAY_SCENARIOS],
        profile?.learning_goal,
        profile?.cefr_level ?? 'A1'
      ),
    [customScenarios, profile?.learning_goal, profile?.cefr_level]
  );

  const resumeScenario = useMemo(() => {
    const inProgress = savedRoleplays
      .filter((s) => !s.completed && s.messages.length > 0)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    if (inProgress) {
      const found = rankedScenarios.find(
        (r) => r.scenario.id === inProgress.scenarioId
      )?.scenario;
      if (found) return { scenario: found, inProgress: true };
    }
    const top = rankedScenarios[0]?.scenario;
    return top ? { scenario: top, inProgress: false } : null;
  }, [rankedScenarios, savedRoleplays]);

  const handleToggleTheme = async () => {
    if (!db || !profile) return;
    await updateProfileSettings(db, {
      app_theme: profile.app_theme === 'claro' ? 'oscuro' : 'claro',
    });
    await refresh();
  };

  const handleSelectGoal = async (goalId: LearningGoal) => {
    if (!db || !profile || goalBusy || profile.learning_goal === goalId) return;
    setGoalBusy(true);
    try {
      await updateProfileSettings(db, { learning_goal: goalId });
      await refresh();
    } finally {
      setGoalBusy(false);
    }
  };

  const handleToggleDailyStep = async (stepId: string) => {
    if (!db) return;
    await toggleDailyStepCompleted(db, formatLocalDayKey(), stepId);
    await loadHomeData();
  };

  const handleStartDailyStep = (step: DailyPlanStep) => {
    const nonce = String(Date.now());
    switch (step.type) {
      case 'pronunciation':
        router.push({
          pathname: '/(tabs)/mistakes',
          params: { initialMode: 'pronunciation', nonce },
        });
        return;
      case 'mistake_drill':
        if (step.targetParams.mistakeId) {
          router.push({
            pathname: '/(tabs)/tutor',
            params: {
              drillMistakeId: String(step.targetParams.mistakeId),
              drillNonce: nonce,
            },
          });
        } else {
          router.push('/(tabs)/mistakes');
        }
        return;
      case 'roleplay':
        router.push({
          pathname: '/(tabs)/roleplays',
          params: step.targetParams.scenarioId
            ? { scenarioId: step.targetParams.scenarioId, nonce }
            : undefined,
        });
        return;
      case 'story':
        router.push({
          pathname: '/(tabs)/stories',
          params: step.targetParams.storyId
            ? { storyId: step.targetParams.storyId, nonce }
            : undefined,
        });
        return;
      case 'unit_review':
        router.push({
          pathname: '/(tabs)/tutor',
          params: step.targetParams.unitId
            ? {
                reviewUnitId: step.targetParams.unitId,
                practiceNonce: nonce,
              }
            : undefined,
        });
        return;
      case 'shadowing':
      case 'tutor_conversation':
      default:
        router.push('/(tabs)/tutor');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Top Greeting & Streak */}
        <View style={styles.topHeader}>
          <View style={styles.headerLeft}>
            <Image
              source={MINI_AVATAR[avatarStyle] ?? MINI_AVATAR.alex}
              style={styles.miniAvatar}
              accessibilityLabel={`Avatar ${avatarMeta.name}`}
            />
            <View style={styles.flex1}>
              <Text style={styles.brandSubtitle}>English Tutor AI</Text>
              <Text style={styles.greetingTitle} numberOfLines={1}>
                ¡Hola! ¿Listo hoy?
              </Text>
            </View>
          </View>

          <View style={styles.headerRight}>
            <Pressable
              style={styles.themePill}
              onPress={() => void handleToggleTheme()}
              accessibilityLabel="Cambiar entre estilo Claro y Oscuro"
            >
              <Ionicons
                name={activeTheme === 'claro' ? 'moon' : 'sunny'}
                size={15}
                color={colors.textPrimary}
              />
            </Pressable>
            <View style={styles.streakPill}>
              <Ionicons name="flame" size={15} color={colors.successText} />
              <Text style={styles.streakText}>
                {profile?.streak_days ?? 0}d
              </Text>
            </View>
          </View>
        </View>

        {/* Level & Goal Selector Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsScroll}
        >
          <Pressable
            style={[styles.levelChip, styles.levelChipActive]}
            onPress={() => router.push('/(tabs)/roadmap')}
          >
            <Ionicons name="compass" size={14} color={colors.onAccent} />
            <Text style={styles.levelChipTextActive}>
              Nivel {profile?.cefr_level ?? 'A1'} · {profile?.xp ?? 0} XP
            </Text>
          </Pressable>

          {LEARNING_GOAL_OPTIONS.map((goal) => {
            const active = profile?.learning_goal === goal.id;
            return (
              <Pressable
                key={goal.id}
                disabled={goalBusy}
                style={[styles.levelChip, active && styles.goalChipActive]}
                onPress={() => void handleSelectGoal(goal.id)}
              >
                <Text
                  style={[
                    styles.levelChipText,
                    active && styles.goalChipTextActive,
                  ]}
                >
                  {goal.shortLabelEs}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Hero AI Tutor Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <TutorAvatar
              style={avatarStyle}
              state="idle"
              emotion="happy"
              size="hero"
              showMeta={false}
            />
            <View style={styles.heroTextCol}>
              <View style={styles.heroBadge}>
                <Text style={styles.heroBadgeText}>
                  Tutor IA en vivo · {goalMeta.shortLabelEs}
                </Text>
              </View>
              <Text style={styles.heroTitle}>Habla con {avatarMeta.name}</Text>
              <Text style={styles.heroDesc} numberOfLines={2}>
                {currentUnit
                  ? `${currentUnit.id}: ${currentUnit.title}`
                  : 'Practica inglés hablando sin miedo a equivocarte.'}
              </Text>
            </View>
          </View>

          <Pressable
            style={styles.heroCtaBtn}
            onPress={() => router.push('/(tabs)/tutor')}
          >
            <Ionicons name="mic" size={20} color={colors.heroCtaText} />
            <Text style={styles.heroCtaText}>Hablar ahora</Text>
          </Pressable>
        </View>

        {/* Personalized Daily ~10 min Plan */}
        {dailyPlan ? (
          <DailyPlanCard
            plan={dailyPlan}
            onStartStep={handleStartDailyStep}
            onToggleStep={(stepId) => void handleToggleDailyStep(stepId)}
          />
        ) : null}

        {/* 2x2 Large Tactile Mode Buttons */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Elige cómo practicar</Text>
            <Text style={styles.sectionMeta}>
              {dailyPlan
                ? `${dailyPlan.completedCount}/${dailyPlan.totalCount} pasos hoy`
                : 'Listo'}
            </Text>
          </View>

          <View style={styles.modesGrid}>
            <Pressable
              style={styles.modeCard}
              onPress={() => router.push('/(tabs)/tutor')}
            >
              <View
                style={[
                  styles.modeIconBox,
                  { backgroundColor: colors.accentSoft },
                ]}
              >
                <Ionicons
                  name="chatbubbles"
                  size={24}
                  color={colors.accentText}
                />
              </View>
              <View>
                <Text style={styles.modeTitle}>Charla libre</Text>
                <Text style={styles.modeSub}>
                  {currentUnit
                    ? `${currentUnit.id} · ${currentUnit.mastery_score}/100`
                    : 'Con tu tutor IA'}
                </Text>
              </View>
            </Pressable>

            <Pressable
              style={styles.modeCard}
              onPress={() => router.push('/(tabs)/roleplays')}
            >
              <View
                style={[
                  styles.modeIconBox,
                  { backgroundColor: colors.successSoft },
                ]}
              >
                <Ionicons
                  name="people"
                  size={24}
                  color={colors.successText}
                />
              </View>
              <View>
                <Text style={styles.modeTitle}>Situaciones</Text>
                <Text style={styles.modeSub}>
                  Escenas + creador propio
                </Text>
              </View>
            </Pressable>

            <Pressable
              style={styles.modeCard}
              onPress={() =>
                router.push({
                  pathname: '/(tabs)/mistakes',
                  params: {
                    initialMode: 'pronunciation',
                    nonce: String(Date.now()),
                  },
                })
              }
            >
              <View
                style={[
                  styles.modeIconBox,
                  { backgroundColor: colors.warningSoft },
                ]}
              >
                <Ionicons
                  name="volume-high"
                  size={24}
                  color={colors.warningText}
                />
              </View>
              <View>
                <Text style={styles.modeTitle}>Pronunciación</Text>
                <Text style={styles.modeSub}>
                  {activeMistakesCount > 0
                    ? `${activeMistakesCount} puntos SRS`
                    : 'Mejora tu voz'}
                </Text>
              </View>
            </Pressable>

            <Pressable
              style={styles.modeCard}
              onPress={() => router.push('/(tabs)/stories')}
            >
              <View
                style={[
                  styles.modeIconBox,
                  { backgroundColor: colors.surfaceHigh },
                ]}
              >
                <Ionicons name="book" size={24} color={colors.textPrimary} />
              </View>
              <View>
                <Text style={styles.modeTitle}>Mini-historias</Text>
                <Text style={styles.modeSub}>Audio, quiz y giro</Text>
              </View>
            </Pressable>
          </View>
        </View>

        {/* Quick Resume / Goal-Recommended Scenario Pill */}
        {resumeScenario ? (
          <Pressable
            style={styles.resumePillCard}
            onPress={() =>
              router.push({
                pathname: '/(tabs)/roleplays',
                params: {
                  scenarioId: resumeScenario.scenario.id,
                  nonce: String(Date.now()),
                },
              })
            }
          >
            <View style={styles.resumeLeft}>
              <Ionicons
                name="play-circle"
                size={26}
                color={colors.successText}
              />
              <View style={styles.flex1}>
                <Text style={styles.resumeTitle} numberOfLines={1}>
                  {resumeScenario.scenario.titleEs}
                </Text>
                <Text style={styles.resumeSub} numberOfLines={1}>
                  {resumeScenario.inProgress
                    ? 'Continuar escena en curso'
                    : `Recomendado · ${resumeScenario.scenario.cefrHint}`}
                </Text>
              </View>
            </View>
            <Ionicons
              name="arrow-forward"
              size={20}
              color={colors.successText}
            />
          </Pressable>
        ) : null}

        {/* CEFR Roadmap Shortcut */}
        <Pressable
          style={styles.roadmapCard}
          onPress={() => router.push('/(tabs)/roadmap')}
        >
          <View style={styles.resumeLeft}>
            <View
              style={[
                styles.modeIconBox,
                { backgroundColor: colors.accentSoft, width: 42, height: 42 },
              ]}
            >
              <Ionicons name="map" size={20} color={colors.accentText} />
            </View>
            <View style={styles.flex1}>
              <Text style={styles.modeTitle}>Ruta CEFR A0 → C2</Text>
              <Text style={styles.modeSub}>
                {stats
                  ? `${stats.mastered}/${stats.total} unidades dominadas`
                  : 'Explorar unidades'}
              </Text>
            </View>
          </View>
          <Ionicons
            name="chevron-forward"
            size={20}
            color={colors.textSecondary}
          />
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.bg,
    },
    scrollContent: {
      paddingHorizontal: 18,
      paddingTop: 14,
      paddingBottom: 28,
      gap: 18,
    },
    flex1: {
      flex: 1,
    },
    topHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    headerLeft: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    miniAvatar: {
      width: 44,
      height: 44,
      borderRadius: 15,
      backgroundColor: '#6B21A8',
    },
    brandSubtitle: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '600',
    },
    greetingTitle: {
      color: colors.textPrimary,
      fontSize: 22,
      fontWeight: '800',
      letterSpacing: -0.3,
    },
    headerRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    themePill: {
      width: 38,
      height: 38,
      borderRadius: 999,
      backgroundColor: colors.surface1,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    streakPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minHeight: 38,
      paddingHorizontal: 13,
      borderRadius: 999,
      backgroundColor: colors.successSoft,
    },
    streakText: {
      color: colors.successText,
      fontSize: 13,
      fontWeight: '800',
    },
    chipsScroll: {
      gap: 8,
      paddingVertical: 2,
    },
    levelChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 38,
      paddingHorizontal: 14,
      borderRadius: 999,
      backgroundColor: colors.surface1,
      borderWidth: 1,
      borderColor: colors.border,
    },
    levelChipActive: {
      backgroundColor: colors.accent,
      borderColor: colors.accent,
    },
    goalChipActive: {
      backgroundColor: colors.surfaceVariant,
      borderColor: colors.accent,
    },
    levelChipText: {
      color: colors.textPrimary,
      fontSize: 12.5,
      fontWeight: '600',
    },
    levelChipTextActive: {
      color: colors.onAccent,
      fontSize: 12.5,
      fontWeight: '800',
    },
    goalChipTextActive: {
      color: colors.accentText,
      fontWeight: '800',
    },
    heroCard: {
      backgroundColor: colors.heroContainer,
      borderRadius: 26,
      padding: 20,
      gap: 16,
      shadowColor: '#6200A9',
      shadowOpacity: 0.25,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 8 },
      elevation: 6,
    },
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
    },
    heroTextCol: {
      flex: 1,
      gap: 4,
    },
    heroBadge: {
      alignSelf: 'flex-start',
      backgroundColor: 'rgba(108, 248, 187, 0.22)',
      borderRadius: 999,
      paddingHorizontal: 9,
      paddingVertical: 3,
    },
    heroBadgeText: {
      color: '#6CF8BB',
      fontSize: 11,
      fontWeight: '800',
    },
    heroTitle: {
      color: '#FFFFFF',
      fontSize: 21,
      fontWeight: '800',
    },
    heroDesc: {
      color: 'rgba(255,255,255,0.9)',
      fontSize: 13,
      lineHeight: 18,
    },
    heroCtaBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      minHeight: 54,
      borderRadius: 999,
      backgroundColor: colors.heroCtaBg,
      paddingHorizontal: 20,
    },
    heroCtaText: {
      color: colors.heroCtaText,
      fontSize: 15.5,
      fontWeight: '800',
    },
    sectionBlock: {
      gap: 12,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    sectionTitle: {
      color: colors.textPrimary,
      fontSize: 17.5,
      fontWeight: '800',
    },
    sectionMeta: {
      color: colors.textSecondary,
      fontSize: 12.5,
      fontWeight: '600',
    },
    modesGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 12,
    },
    modeCard: {
      width: '48%',
      flexGrow: 1,
      minHeight: 144,
      backgroundColor: colors.surface1,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 15,
      justifyContent: 'space-between',
      gap: 12,
    },
    modeIconBox: {
      width: 48,
      height: 48,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modeTitle: {
      color: colors.textPrimary,
      fontSize: 15,
      fontWeight: '800',
    },
    modeSub: {
      color: colors.textSecondary,
      fontSize: 12.5,
      marginTop: 2,
    },
    resumePillCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      minHeight: 62,
      backgroundColor: colors.successSoft,
      borderRadius: 24,
      paddingHorizontal: 18,
      paddingVertical: 14,
    },
    resumeLeft: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    resumeTitle: {
      color: colors.successText,
      fontSize: 15,
      fontWeight: '800',
    },
    resumeSub: {
      color: colors.successText,
      fontSize: 12.5,
      opacity: 0.85,
    },
    roadmapCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      backgroundColor: colors.surface1,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 15,
    },
  });
