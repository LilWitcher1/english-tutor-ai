import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { DailyPlan, DailyPlanStep } from '../domain/dailyPlanEngine';
import { useAppTheme, useThemedStyles, type ThemeColors } from '../theme/colors';

interface DailyPlanCardProps {
  plan: DailyPlan;
  onStartStep: (step: DailyPlanStep) => void;
  onToggleStep: (stepId: string) => void;
}

const STEP_TYPE_LABEL: Record<DailyPlanStep['type'], string> = {
  pronunciation: 'Pronunciación',
  mistake_drill: 'Repaso SRS',
  tutor_conversation: 'Conversación',
  shadowing: 'Shadowing',
  roleplay: 'Roleplay',
  story: 'Mini-historia',
  unit_review: 'Repaso unidad',
};

export function DailyPlanCard({
  plan,
  onStartStep,
  onToggleStep,
}: DailyPlanCardProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const [expanded, setExpanded] = useState(false);

  const progressPct =
    plan.totalCount > 0
      ? Math.round((plan.completedCount / plan.totalCount) * 100)
      : 0;

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <View style={styles.badgesRow}>
            <Text style={styles.badgeInfo}>
              Plan diario · ~{plan.totalEstimatedMinutes} min
            </Text>
            <Text style={styles.badgeWarn}>
              {plan.allCompleted
                ? 'Completado'
                : `Faltan ${plan.remainingMinutes} min`}
            </Text>
            <Text style={styles.countText}>
              {plan.completedCount}/{plan.totalCount}
            </Text>
          </View>
          <Text style={styles.reasonText}>{plan.summaryReasonEs}</Text>
        </View>

        <Pressable
          style={styles.expandBtn}
          onPress={() => setExpanded((prev) => !prev)}
          accessibilityLabel={expanded ? 'Ocultar pasos del plan' : 'Ver pasos del plan'}
        >
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={colors.textPrimary}
          />
        </Pressable>
      </View>

      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            {
              width: `${progressPct}%`,
              backgroundColor: plan.allCompleted ? colors.success : colors.accent,
            },
          ]}
        />
      </View>

      {!expanded && plan.nextStep ? (
        <View style={styles.nextRow}>
          <View style={styles.nextTextCol}>
            <Text style={styles.nextTitle}>
              Paso {plan.nextStep.order}: {plan.nextStep.titleEs}
            </Text>
            <Text style={styles.nextSub} numberOfLines={2}>
              {plan.nextStep.subtitleEs}
            </Text>
          </View>
          <Pressable
            style={styles.startBtn}
            onPress={() => onStartStep(plan.nextStep!)}
          >
            <Ionicons name="play" size={14} color={colors.onAccent} />
            <Text style={styles.startBtnText}>
              {STEP_TYPE_LABEL[plan.nextStep.type]}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {expanded ? (
        <View style={styles.stepsList}>
          {plan.steps.map((step) => {
            const isNext = plan.nextStep?.id === step.id;
            return (
              <View
                key={step.id}
                style={[
                  styles.stepRow,
                  isNext && styles.stepRowNext,
                  step.completed && styles.stepRowDone,
                ]}
              >
                <Pressable
                  onPress={() => onToggleStep(step.id)}
                  hitSlop={8}
                  accessibilityLabel={`Marcar paso ${step.order} como completado`}
                >
                  <Ionicons
                    name={step.completed ? 'checkmark-circle' : 'ellipse-outline'}
                    size={22}
                    color={step.completed ? colors.success : colors.textMuted}
                  />
                </Pressable>

                <View style={styles.stepBody}>
                  <Text style={styles.stepMeta}>
                    {STEP_TYPE_LABEL[step.type]} · ~{step.estimatedMinutes} min
                    {step.autoDetected && step.completed ? ' · Detectado hoy' : ''}
                  </Text>
                  <Text style={styles.stepTitle}>{step.titleEs}</Text>
                  <Text style={styles.stepSub}>{step.subtitleEs}</Text>
                </View>

                <Pressable
                  style={isNext ? styles.startBtn : styles.ghostActionBtn}
                  onPress={() => onStartStep(step)}
                >
                  <Text
                    style={
                      isNext ? styles.startBtnText : styles.ghostActionText
                    }
                  >
                    {step.completed ? 'Repetir' : 'Ir'}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surface1,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      padding: 12,
      gap: 8,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 8,
    },
    headerText: {
      flex: 1,
      gap: 4,
    },
    badgesRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 6,
    },
    badgeInfo: {
      backgroundColor: colors.accentSoft,
      color: colors.accentText,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
      fontSize: 11,
      fontWeight: '700',
    },
    badgeWarn: {
      backgroundColor: colors.warningSoft,
      color: colors.warning,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
      fontSize: 11,
      fontWeight: '700',
    },
    countText: {
      color: colors.textMuted,
      fontSize: 11,
      fontWeight: '600',
    },
    reasonText: {
      color: colors.textSecondary,
      fontSize: 11.5,
      lineHeight: 16,
    },
    expandBtn: {
      padding: 6,
      borderRadius: 8,
      backgroundColor: colors.surface2,
    },
    track: {
      height: 5,
      borderRadius: 999,
      backgroundColor: colors.surfaceHigh,
      overflow: 'hidden',
    },
    fill: {
      height: '100%',
      borderRadius: 999,
    },
    nextRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      paddingTop: 2,
    },
    nextTextCol: {
      flex: 1,
      gap: 2,
    },
    nextTitle: {
      color: colors.textPrimary,
      fontSize: 13,
      fontWeight: '700',
    },
    nextSub: {
      color: colors.textSecondary,
      fontSize: 11.5,
      lineHeight: 16,
    },
    startBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.accent,
      paddingHorizontal: 11,
      paddingVertical: 8,
      borderRadius: 10,
    },
    startBtnText: {
      color: colors.onAccent,
      fontSize: 12,
      fontWeight: '700',
    },
    stepsList: {
      gap: 8,
      marginTop: 4,
    },
    stepRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: colors.surface2,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      padding: 9,
    },
    stepRowNext: {
      borderColor: colors.accent,
    },
    stepRowDone: {
      opacity: 0.78,
    },
    stepBody: {
      flex: 1,
      gap: 2,
    },
    stepMeta: {
      color: colors.accentText,
      fontSize: 10.5,
      fontWeight: '700',
    },
    stepTitle: {
      color: colors.textPrimary,
      fontSize: 13,
      fontWeight: '700',
    },
    stepSub: {
      color: colors.textSecondary,
      fontSize: 11.5,
      lineHeight: 16,
    },
    ghostActionBtn: {
      backgroundColor: colors.surface1,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    ghostActionText: {
      color: colors.textPrimary,
      fontSize: 12,
      fontWeight: '600',
    },
  });
