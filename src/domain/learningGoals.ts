import type { RoleplayCategory, RoleplayScenario } from './roleplayScenarios';
import type { CEFRLevel, LearningGoal } from './types';

export interface LearningGoalOption {
  id: LearningGoal;
  labelEs: string;
  shortLabelEs: string;
  descriptionEs: string;
  promptGuidanceEs: string;
  preferredRoleplayCategories: readonly RoleplayCategory[];
  preferredScenarioIds: readonly string[];
}

export const LEARNING_GOAL_OPTIONS: readonly LearningGoalOption[] = [
  {
    id: 'daily_conversation',
    labelEs: 'Conversación cotidiana',
    shortLabelEs: 'Cotidiano',
    descriptionEs:
      'Charlas reales, pedir en cafeterías, hacer amigos y sonar natural en el día a día.',
    promptGuidanceEs:
      'Prioriza expresiones cotidianas, small talk natural, cafeterías, vida diaria y respuestas coloquiales espontáneas.',
    preferredRoleplayCategories: ['Cotidiano', 'Social'],
    preferredScenarioIds: ['coffee_shop', 'new_roommate', 'first_party', 'flea_market'],
  },
  {
    id: 'travel',
    labelEs: 'Viajar sin bloqueos',
    shortLabelEs: 'Viajes',
    descriptionEs:
      'Aeropuertos, hoteles, restaurantes, moverte por la ciudad y resolver imprevistos viajando.',
    promptGuidanceEs:
      'Enfoca ejemplos y mini-escenarios en aeropuertos, hoteles, restaurantes, indicaciones, transporte e imprevistos de viaje.',
    preferredRoleplayCategories: ['Viajes', 'Cotidiano'],
    preferredScenarioIds: ['airport_checkin', 'hotel_mixup', 'fancy_restaurant', 'doctor_visit'],
  },
  {
    id: 'job_interviews',
    labelEs: 'Entrevistas de trabajo',
    shortLabelEs: 'Entrevistas',
    descriptionEs:
      'Contar tu experiencia con seguridad, responder preguntas difíciles y defender proyectos en inglés.',
    promptGuidanceEs:
      'Orienta ejemplos hacia entrevistas laborales: presentar tu perfil, logros (método STAR), fortalezas, retos superados y preguntas al equipo.',
    preferredRoleplayCategories: ['Trabajo', 'Social'],
    preferredScenarioIds: ['job_interview', 'tech_startup_pitch'],
  },
  {
    id: 'professional',
    labelEs: 'Inglés profesional',
    shortLabelEs: 'Profesional',
    descriptionEs:
      'Reuniones, presentaciones, trato con clientes/compañeros y comunicación clara en el trabajo.',
    promptGuidanceEs:
      'Usa ejemplos de reuniones de trabajo, acuerdos, feedback entre compañeros, pitches cortos y registro profesional cercano.',
    preferredRoleplayCategories: ['Trabajo', 'Viajes'],
    preferredScenarioIds: ['tech_startup_pitch', 'job_interview', 'hotel_mixup'],
  },
  {
    id: 'exams',
    labelEs: 'Exámenes oficiales y precisión',
    shortLabelEs: 'Exámenes',
    descriptionEs:
      'Estructuras limpias, conectores precisos, speaking organizado y control gramatical.',
    promptGuidanceEs:
      'Refuerza conectores lógicos, tiempos verbales exactos, precisión léxica y respuestas orales bien estructuradas acordes a su nivel CEFR.',
    preferredRoleplayCategories: ['Trabajo', 'Social', 'Cotidiano'],
    preferredScenarioIds: ['job_interview', 'fancy_restaurant', 'doctor_visit'],
  },
  {
    id: 'general',
    labelEs: 'Dominio general equilibrado',
    shortLabelEs: 'General',
    descriptionEs:
      'Mezcla equilibrada de conversación, vocabulario útil, historias y situaciones reales.',
    promptGuidanceEs:
      'Combina situaciones cotidianas variadas, vocabulario de alta frecuencia, fluidez oral y comprensión natural.',
    preferredRoleplayCategories: ['Cotidiano', 'Viajes', 'Social', 'Trabajo'],
    preferredScenarioIds: ['coffee_shop', 'airport_checkin', 'job_interview', 'first_party'],
  },
] as const;

export function normalizeLearningGoal(raw: unknown): LearningGoal {
  switch (raw) {
    case 'travel':
    case 'job_interviews':
    case 'professional':
    case 'exams':
    case 'general':
    case 'daily_conversation':
      return raw;
    default:
      return 'daily_conversation';
  }
}

export function getLearningGoalMeta(
  goal: LearningGoal | null | undefined
): LearningGoalOption {
  const safe = normalizeLearningGoal(goal);
  return (
    LEARNING_GOAL_OPTIONS.find((item) => item.id === safe) ??
    LEARNING_GOAL_OPTIONS[0]
  );
}

const CEFR_ORDER: Record<CEFRLevel, number> = {
  A0: 0,
  A1: 1,
  A2: 2,
  B1: 3,
  B2: 4,
  C1: 5,
  C2: 6,
};

export interface RankedRoleplayScenario {
  scenario: RoleplayScenario;
  recommendedForGoal: boolean;
  matchReasonEs: string | null;
}

/**
 * Ranks built-in and custom roleplays according to the user's learning goal and CEFR proximity,
 * preserving all scenarios so nothing is hidden.
 */
export function rankRoleplayScenariosForGoal(
  scenarios: readonly RoleplayScenario[],
  goal: LearningGoal | null | undefined,
  cefrLevel: CEFRLevel
): RankedRoleplayScenario[] {
  const goalMeta = getLearningGoalMeta(goal);
  const userBand = CEFR_ORDER[cefrLevel] ?? 1;

  const scored = scenarios.map((scenario, idx) => {
    const scenarioBand = CEFR_ORDER[scenario.cefrHint] ?? 2;
    const bandDiff = Math.abs(scenarioBand - userBand);
    const matchesScenarioId = goalMeta.preferredScenarioIds.includes(scenario.id);
    const matchesCategory = goalMeta.preferredRoleplayCategories.includes(
      scenario.category
    );

    let score = 0;
    if (scenario.isCustom) score += 25;
    if (matchesScenarioId) score += 40;
    else if (matchesCategory) score += 20;

    if (bandDiff === 0) score += 15;
    else if (bandDiff === 1) score += 10;
    else if (bandDiff >= 3) score -= 5;

    const recommendedForGoal = matchesScenarioId || matchesCategory;
    const matchReasonEs = scenario.isCustom
      ? 'Escenario creado por ti'
      : matchesScenarioId
        ? `Ideal para tu objetivo: ${goalMeta.shortLabelEs}`
        : matchesCategory
          ? `Relacionado con ${goalMeta.shortLabelEs}`
          : null;

    return {
      scenario,
      recommendedForGoal,
      matchReasonEs,
      score,
      idx,
    };
  });

  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);
  return scored.map(({ scenario, recommendedForGoal, matchReasonEs }) => ({
    scenario,
    recommendedForGoal,
    matchReasonEs,
  }));
}
