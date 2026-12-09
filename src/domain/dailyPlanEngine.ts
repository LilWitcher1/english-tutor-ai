import type { SavedRoleplaySession } from '../db/repositories/roleplaySessionRepo';
import type { StoryProgressRecord } from '../db/repositories/storyProgressRepo';
import { getLearningGoalMeta, rankRoleplayScenariosForGoal } from './learningGoals';
import { MINI_STORIES } from './miniStories';
import { ROLEPLAY_SCENARIOS, type RoleplayScenario } from './roleplayScenarios';
import type {
  CEFRLevel,
  CurriculumUnit,
  MistakeRecord,
  PronunciationPracticeRecord,
  SessionSummary,
  UserProfile,
} from './types';

export type DailyPlanActivityType =
  | 'pronunciation'
  | 'mistake_drill'
  | 'tutor_conversation'
  | 'shadowing'
  | 'roleplay'
  | 'story'
  | 'unit_review';

export interface DailyPlanStep {
  id: string;
  order: number;
  type: DailyPlanActivityType;
  titleEs: string;
  subtitleEs: string;
  estimatedMinutes: number;
  completed: boolean;
  autoDetected: boolean;
  targetParams: {
    unitId?: string;
    mistakeId?: number;
    scenarioId?: string;
    storyId?: string;
  };
}

export interface DailyPlan {
  dayKey: string;
  goalLabelEs: string;
  cefrLevel: CEFRLevel;
  totalEstimatedMinutes: number;
  remainingMinutes: number;
  completedCount: number;
  totalCount: number;
  allCompleted: boolean;
  summaryReasonEs: string;
  steps: DailyPlanStep[];
  nextStep: DailyPlanStep | null;
}

export interface BuildDailyPlanInput {
  dayKey: string;
  profile: Pick<UserProfile, 'cefr_level' | 'learning_goal' | 'current_unit_id'>;
  currentUnit: CurriculumUnit | null;
  units?: readonly CurriculumUnit[];
  pendingMistakes: readonly MistakeRecord[];
  latestSummary?: SessionSummary | null;
  todayUserTurnsCount: number;
  todayPronunciationCount?: number;
  roleplaySessions?: readonly SavedRoleplaySession[];
  storyProgress?: readonly StoryProgressRecord[];
  customRoleplays?: readonly RoleplayScenario[];
  manualCompletedStepIds?: readonly string[];
  recentPronunciationLogs?: readonly PronunciationPracticeRecord[];
}

function isSameDayIso(iso: string | null | undefined, dayKey: string): boolean {
  return Boolean(iso && iso.slice(0, 10) === dayKey);
}

/**
 * Generates a concrete ~10-minute 4-step daily learning sequence using existing app activities.
 * Works 100% locally with zero network requirements and sensible defaults on fresh profiles.
 */
export function buildDailyPlan(input: BuildDailyPlanInput): DailyPlan {
  const goalMeta = getLearningGoalMeta(input.profile.learning_goal);
  const manualSet = new Set(input.manualCompletedStepIds ?? []);
  const unit = input.currentUnit;

  const activeMistakes = input.pendingMistakes.filter((m) => !m.resolved);
  const pronMistake = activeMistakes
    .filter((m) => m.category === 'pronunciation')
    .sort((a, b) => b.times_seen - a.times_seen)[0];
  const topSrsMistake = activeMistakes
    .slice()
    .sort((a, b) => {
      if (b.times_seen !== a.times_seen) return b.times_seen - a.times_seen;
      return a.next_review_date.localeCompare(b.next_review_date);
    })[0];

  const allScenarios: RoleplayScenario[] = [
    ...(input.customRoleplays ?? []),
    ...ROLEPLAY_SCENARIOS,
  ];
  const rankedScenarios = rankRoleplayScenariosForGoal(
    allScenarios,
    input.profile.learning_goal,
    input.profile.cefr_level
  );
  const recommendedScenario = rankedScenarios[0]?.scenario ?? ROLEPLAY_SCENARIOS[0];

  const todayRoleplayDone = (input.roleplaySessions ?? []).some(
    (s) => isSameDayIso(s.updatedAt, input.dayKey) && s.turnNumber >= 2
  );
  const todayStoryDone = (input.storyProgress ?? []).some(
    (st) => isSameDayIso(st.updatedAt, input.dayKey) && (st.completed || st.currentStep >= 2)
  );
  const todayPronDone =
    (input.todayPronunciationCount ?? 0) > 0 ||
    (input.recentPronunciationLogs ?? []).some((l) =>
      isSameDayIso(l.created_at, input.dayKey)
    );

  const levelNearbyStory =
    MINI_STORIES.find((s) => s.cefrLevel === input.profile.cefr_level) ??
    MINI_STORIES[0];

  const masteredUnits = (input.units ?? []).filter(
    (u) => u.status === 'mastered'
  );
  const reviewCandidateUnit =
    masteredUnits.length > 0 ? masteredUnits[masteredUnits.length - 1] : null;

  const steps: DailyPlanStep[] = [];

  // Step 1 (~2 min): Priority warm-up (recurrent pronunciation OR SRS drill OR unit shadowing)
  if (pronMistake) {
    const id = 'step-warmup-pron';
    const done = todayPronDone || manualSet.has(id);
    steps.push({
      id,
      order: 1,
      type: 'pronunciation',
      titleEs: 'Ajuste rápido de pronunciación',
      subtitleEs: `Refuerza "${pronMistake.natural_native_version || pronMistake.corrected}" (${pronMistake.times_seen}x en tu historial).`,
      estimatedMinutes: 2,
      completed: done,
      autoDetected: todayPronDone,
      targetParams: { mistakeId: pronMistake.id },
    });
  } else if (topSrsMistake) {
    const id = 'step-warmup-srs';
    const done = manualSet.has(id);
    steps.push({
      id,
      order: 1,
      type: 'mistake_drill',
      titleEs: 'Repaso SRS pendiente (Pimsleur)',
      subtitleEs: `Recuerda en voz alta "${topSrsMistake.corrected}" sin leer pistas.`,
      estimatedMinutes: 2,
      completed: done,
      autoDetected: false,
      targetParams: { mistakeId: topSrsMistake.id },
    });
  } else {
    const id = 'step-warmup-shadowing';
    const done = manualSet.has(id);
    steps.push({
      id,
      order: 1,
      type: 'shadowing',
      titleEs: 'Calentamiento con Shadowing',
      subtitleEs: unit
        ? `Imita ritmo y enlaces de la unidad ${unit.id} (${unit.phonetics_focus}).`
        : 'Escucha y repite una frase natural para soltar el oído.',
      estimatedMinutes: 2,
      completed: done,
      autoDetected: false,
      targetParams: unit ? { unitId: unit.id } : {},
    });
  }

  // Step 2 (~4 min): Main conversation / unit practice tailored to CEFR + goal
  {
    const id = 'step-main-tutor';
    const auto = input.todayUserTurnsCount >= 2;
    const done = auto || manualSet.has(id);
    steps.push({
      id,
      order: 2,
      type: 'tutor_conversation',
      titleEs: unit
        ? `Charla guiada · ${unit.id} ${unit.title}`
        : 'Charla guiada con tu tutor IA',
      subtitleEs: unit
        ? `Enfoque "${goalMeta.shortLabelEs}" (${unit.cefr_level}): ${unit.speaking_scenario}`
        : `Práctica hablada adaptada a nivel ${input.profile.cefr_level} y objetivo ${goalMeta.shortLabelEs}.`,
      estimatedMinutes: 4,
      completed: done,
      autoDetected: auto,
      targetParams: unit ? { unitId: unit.id } : {},
    });
  }

  // Step 3 (~2 min): Roleplay matched to goal + CEFR
  {
    const id = 'step-goal-roleplay';
    const done = todayRoleplayDone || manualSet.has(id);
    steps.push({
      id,
      order: 3,
      type: 'roleplay',
      titleEs: `Roleplay: ${recommendedScenario.titleEs}`,
      subtitleEs: `${recommendedScenario.character.name} (${recommendedScenario.cefrHint}) · Afinado para ${goalMeta.shortLabelEs}.`,
      estimatedMinutes: 2,
      completed: done,
      autoDetected: todayRoleplayDone,
      targetParams: { scenarioId: recommendedScenario.id },
    });
  }

  // Step 4 (~2 min): Closing consolidation (Pronunciation if step 1 wasn't, else Mini-Story or Unit Review)
  if (steps[0]?.type !== 'pronunciation') {
    const id = 'step-close-pron';
    const done = todayPronDone || manualSet.has(id);
    steps.push({
      id,
      order: 4,
      type: 'pronunciation',
      titleEs: 'Rutina breve de pronunciación',
      subtitleEs: unit
        ? `Practica sonidos clave de ${unit.id} y patrones comunes del inglés.`
        : 'Escucha el modelo, repite en voz alta y consolida tu sonido.',
      estimatedMinutes: 2,
      completed: done,
      autoDetected: todayPronDone,
      targetParams: unit ? { unitId: unit.id } : {},
    });
  } else if (reviewCandidateUnit) {
    const id = 'step-close-review';
    const done = manualSet.has(id);
    steps.push({
      id,
      order: 4,
      type: 'unit_review',
      titleEs: `Repaso rápido de ${reviewCandidateUnit.id}`,
      subtitleEs: `Refresca "${reviewCandidateUnit.title}" o escucha una mini-historia.`,
      estimatedMinutes: 2,
      completed: done,
      autoDetected: false,
      targetParams: { unitId: reviewCandidateUnit.id },
    });
  } else {
    const id = 'step-close-story';
    const done = todayStoryDone || manualSet.has(id);
    steps.push({
      id,
      order: 4,
      type: 'story',
      titleEs: `Mini-historia: ${levelNearbyStory.titleEs}`,
      subtitleEs: `Cierra con listening y vocabulario rápido (${levelNearbyStory.cefrLevel}).`,
      estimatedMinutes: 2,
      completed: done,
      autoDetected: todayStoryDone,
      targetParams: { storyId: levelNearbyStory.id },
    });
  }

  const totalEstimatedMinutes = steps.reduce(
    (sum, s) => sum + s.estimatedMinutes,
    0
  );
  const remainingMinutes = steps
    .filter((s) => !s.completed)
    .reduce((sum, s) => sum + s.estimatedMinutes, 0);
  const completedCount = steps.filter((s) => s.completed).length;
  const nextStep = steps.find((s) => !s.completed) ?? null;

  const pendingNote =
    activeMistakes.length > 0
      ? `${activeMistakes.length} error(es) en tu banco SRS`
      : 'sin errores atrasados';
  const summaryReasonEs = `Adaptado a ${input.profile.cefr_level} · Objetivo: ${goalMeta.labelEs} · ${pendingNote}.`;

  return {
    dayKey: input.dayKey,
    goalLabelEs: goalMeta.labelEs,
    cefrLevel: input.profile.cefr_level,
    totalEstimatedMinutes,
    remainingMinutes,
    completedCount,
    totalCount: steps.length,
    allCompleted: completedCount === steps.length,
    summaryReasonEs,
    steps,
    nextStep,
  };
}
