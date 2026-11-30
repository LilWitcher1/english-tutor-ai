import { getProfile } from '../db/repositories/profileRepo';
import type { SqlDatabase } from '../db/types';
import { defaultSpeechRateForLevel } from './progressionEngine';
import { CEFR_LEVELS, type CEFRLevel } from './types';

export const PLACEMENT_WRITTEN_STEPS = 7;
export const PLACEMENT_SPEAKING_STEPS = 3;
export const PLACEMENT_TOTAL_STEPS =
  PLACEMENT_WRITTEN_STEPS + PLACEMENT_SPEAKING_STEPS;

export interface PlacementQuestion {
  id: string;
  level: CEFRLevel;
  skill: 'comprehension' | 'grammar' | 'vocabulary';
  prompt: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
}

export interface PlacementAnswerRecord {
  questionId: string;
  level: CEFRLevel;
  correct: boolean;
}

export interface PlacementState {
  step: number;
  currentBandIndex: number;
  askedQuestionIds: string[];
  answers: PlacementAnswerRecord[];
  provisionalLevel: CEFRLevel;
  phase: 'written' | 'speaking' | 'completed';
}

export const PLACEMENT_QUESTIONS: readonly PlacementQuestion[] = [
  // A0 (5 questions so downward paths never exhaust)
  {
    id: 'P-A0-1',
    level: 'A0',
    skill: 'grammar',
    prompt: 'Completa la frase: "Hello! I ___ Maria."',
    options: ['am', 'is', 'are', 'have'],
    correctIndex: 0,
  },
  {
    id: 'P-A0-2',
    level: 'A0',
    skill: 'vocabulary',
    prompt: '¿Qué significa "Good morning, nice to meet you"?',
    options: [
      'Buenas noches, hasta mañana',
      'Buenos días, mucho gusto en conocerte',
      '¿Cuánto cuesta esto?',
      '¿Dónde está la estación?',
    ],
    correctIndex: 1,
  },
  {
    id: 'P-A0-3',
    level: 'A0',
    skill: 'grammar',
    prompt: 'Elige la frase correcta para decir tu edad:',
    options: [
      'I have 25 years.',
      'I am 25 years old.',
      'I has 25 years.',
      'Me is 25 years.',
    ],
    correctIndex: 1,
  },
  {
    id: 'P-A0-4',
    level: 'A0',
    skill: 'vocabulary',
    prompt: '¿Cómo pides un café con educación en una cafetería?',
    options: [
      'Give me coffee now.',
      "I'd like a coffee, please.",
      'I want coffee you.',
      'Where is coffee?',
    ],
    correctIndex: 1,
  },
  {
    id: 'P-A0-5',
    level: 'A0',
    skill: 'comprehension',
    prompt: 'Si alguien te dice "Excuse me, could you speak slower?", te pide que:',
    options: [
      'Hables más alto',
      'Repitas tu correo',
      'Hables más despacio',
      'Escribas tu nombre',
    ],
    correctIndex: 2,
  },

  // A1 (3 questions)
  {
    id: 'P-A1-1',
    level: 'A1',
    skill: 'grammar',
    prompt: 'Completa: "She ___ to work by bus every morning."',
    options: ['go', 'goes', 'going', 'to go'],
    correctIndex: 1,
  },
  {
    id: 'P-A1-2',
    level: 'A1',
    skill: 'grammar',
    prompt: 'Completa la pregunta: "___ your brother live in Madrid?"',
    options: ['Do', 'Is', 'Does', 'Are'],
    correctIndex: 2,
  },
  {
    id: 'P-A1-3',
    level: 'A1',
    skill: 'comprehension',
    prompt: 'Read: "There isn\'t any milk left, so we need to buy some." What is true?',
    options: [
      'They have lots of milk.',
      'They have no milk.',
      'They do not like milk.',
      'They bought milk yesterday.',
    ],
    correctIndex: 1,
  },

  // A2 (3 questions)
  {
    id: 'P-A2-1',
    level: 'A2',
    skill: 'grammar',
    prompt: 'Choose the best option: "I ___ to London twice, and I went there last May."',
    options: ['was', 'have been', 'am going', 'went been'],
    correctIndex: 1,
  },
  {
    id: 'P-A2-2',
    level: 'A2',
    skill: 'grammar',
    prompt: 'Choose the right meaning: "You don\'t have to wear a tie on Fridays."',
    options: [
      'It is forbidden to wear a tie.',
      'It is optional; not necessary.',
      'You must wear a tie every Friday.',
      'You shouldn\'t go to work on Fridays.',
    ],
    correctIndex: 1,
  },
  {
    id: 'P-A2-3',
    level: 'A2',
    skill: 'comprehension',
    prompt: 'Read: "If it doesn\'t clear up by noon, we\'ll move the picnic indoors." What is the plan?',
    options: [
      'Cancel the picnic completely.',
      'Eat inside if the weather stays bad.',
      'Go outside even in heavy rain.',
      'Start the picnic before 9 AM.',
    ],
    correctIndex: 1,
  },

  // B1 (3 questions)
  {
    id: 'P-B1-1',
    level: 'B1',
    skill: 'grammar',
    prompt: 'Choose the natural sentence:',
    options: [
      'I am working here since three years.',
      'I have been working here for three years.',
      'I work here since three years ago.',
      'I was working here since three years.',
    ],
    correctIndex: 1,
  },
  {
    id: 'P-B1-2',
    level: 'B1',
    skill: 'vocabulary',
    prompt: 'Select the accurate meaning of "actually" in: "Actually, the meeting was moved to Thursday."',
    options: [
      'Currently / right now',
      'In fact / to correct a misunderstanding',
      'Eventually / after a long wait',
      'Hopefully / maybe',
    ],
    correctIndex: 1,
  },
  {
    id: 'P-B1-3',
    level: 'B1',
    skill: 'grammar',
    prompt: 'Choose the correct structure: "At first the early shift felt weird, but I ___ it now."',
    options: [
      'used to',
      'am used to',
      'use to',
      'am use to',
    ],
    correctIndex: 1,
  },

  // B2 (3 questions)
  {
    id: 'P-B2-1',
    level: 'B2',
    skill: 'grammar',
    prompt: 'Complete: "If I hadn\'t missed that flight, I ___ living in Berlin right now."',
    options: [
      'would not be',
      'would not have been',
      'am not',
      'had not been',
    ],
    correctIndex: 0,
  },
  {
    id: 'P-B2-2',
    level: 'B2',
    skill: 'grammar',
    prompt: 'Choose the logical past deduction: "His lights are off and his car is gone. He ___ already."',
    options: [
      "mustn't leave",
      'must have left',
      "can't have left",
      'should leave',
    ],
    correctIndex: 1,
  },
  {
    id: 'P-B2-3',
    level: 'B2',
    skill: 'vocabulary',
    prompt: 'Which expression best softens disagreement in a professional meeting?',
    options: [
      "You're completely wrong about the timeline.",
      'I see where you are coming from, though I wonder if that timeline is feasible.',
      'We have to reject that immediately.',
      'Actually, nobody agrees with you.',
    ],
    correctIndex: 1,
  },

  // C1 (3 questions)
  {
    id: 'P-C1-1',
    level: 'C1',
    skill: 'grammar',
    prompt: 'Complete with negative inversion: "Not only ___ the budget, but they also beat the deadline."',
    options: [
      'they cut',
      'did they cut',
      'cut they',
      'they did cut',
    ],
    correctIndex: 1,
  },
  {
    id: 'P-C1-2',
    level: 'C1',
    skill: 'grammar',
    prompt: 'Choose the formal inverted conditional: "___ to launch a month earlier, compliance costs would triple."',
    options: [
      'Were we',
      'If we are',
      'Should we had',
      'Was we',
    ],
    correctIndex: 0,
  },
  {
    id: 'P-C1-3',
    level: 'C1',
    skill: 'comprehension',
    prompt: 'What does a British colleague imply by saying: "That estimate seems a bit of a stretch"?',
    options: [
      'The estimate is flexible and helpful.',
      'The estimate is unrealistically optimistic.',
      'The estimate needs minor formatting.',
      'They fully endorse the target.',
    ],
    correctIndex: 1,
  },

  // C2 (3 questions)
  {
    id: 'P-C2-1',
    level: 'C2',
    skill: 'vocabulary',
    prompt: 'Which option carries the most positive connotation for careful spending?',
    options: ['stingy', 'miserly', 'thrifty', 'tight-fisted'],
    correctIndex: 2,
  },
  {
    id: 'P-C2-2',
    level: 'C2',
    skill: 'grammar',
    prompt: 'Choose the most idiomatic ellipsis/substitution: "Did you expect the board to veto it?" — "___, given last quarter."',
    options: [
      'I expected yes',
      'I dare say so',
      'I suppose it',
      'So I did think',
    ],
    correctIndex: 1,
  },
  {
    id: 'P-C2-3',
    level: 'C2',
    skill: 'comprehension',
    prompt: 'In an international negotiation, which framing signals a conditional concession without surrendering leverage?',
    options: [
      'We accept all your terms right away.',
      'We might have some leeway on delivery, provided the liability cap remains intact.',
      'Your demand is impossible; talk to someone else.',
      'Let us table that forever.',
    ],
    correctIndex: 1,
  },
];

export const PLACEMENT_SPEAKING_PROMPTS: Record<
  CEFRLevel,
  [string, string, string]
> = {
  A0: [
    'Say hello, tell me your name, and tell me what city you are from.',
    'Tell me how old you are and spell your first name.',
    'Order a coffee or tea politely using "please".',
  ],
  A1: [
    'Describe your normal morning routine in 3 short sentences.',
    'Tell me two things you can do well and one thing you cannot do.',
    'Tell me what you did last night or last weekend.',
  ],
  A2: [
    'Tell me about a trip or place you have visited and when you went there.',
    'Compare two cities, jobs, or apps and explain which one is better.',
    'What will you do if it rains this weekend?',
  ],
  B1: [
    'Talk about a skill or project you have been working on recently and how long you have been doing it.',
    'Tell a short story about an unexpected problem and how it turned out in the end.',
    'If you could change one thing about your daily schedule, what would you change and why?',
  ],
  B2: [
    'Reflect on a decision from your past that would have changed where you are today.',
    'Give a balanced 3-sentence opinion on remote work versus working in an office.',
    'Politely push back against an unrealistic project deadline proposed by a manager.',
  ],
  C1: [
    'Deliver a brief executive pitch explaining why quality should not be sacrificed for speed, using at least one emphatic structure.',
    'Discuss how AI tools are reshaping learning, conceding one genuine risk while defending the main benefit.',
    'Describe a pivotal turning point in your career or life using vivid, natural storytelling.',
  ],
  C2: [
    'Argue both sides of a complex trade-off between innovation speed and regulatory oversight in 3–4 nuanced sentences.',
    'Reframe a tense disagreement diplomatically while keeping one firm non-negotiable condition.',
    'Explain a technical or abstract idea briefly first for a friend at a café and then for an executive board.',
  ],
};

export function createPlacementState(): PlacementState {
  return {
    step: 1,
    currentBandIndex: 2, // Start at A2
    askedQuestionIds: [],
    answers: [],
    provisionalLevel: 'A2',
    phase: 'written',
  };
}

export function getNextWrittenQuestion(
  state: PlacementState
): PlacementQuestion | null {
  if (state.phase !== 'written') {
    return null;
  }

  const askedSet = new Set(state.askedQuestionIds);
  const targetLevel = CEFR_LEVELS[state.currentBandIndex];

  const exactMatch = PLACEMENT_QUESTIONS.find(
    (q) => q.level === targetLevel && !askedSet.has(q.id)
  );
  if (exactMatch) {
    return exactMatch;
  }

  // Fallback to closest unasked band if exhausted
  for (let offset = 1; offset < CEFR_LEVELS.length; offset += 1) {
    for (const dir of [-1, 1]) {
      const idx = state.currentBandIndex + dir * offset;
      if (idx >= 0 && idx < CEFR_LEVELS.length) {
        const lvl = CEFR_LEVELS[idx];
        const candidate = PLACEMENT_QUESTIONS.find(
          (q) => q.level === lvl && !askedSet.has(q.id)
        );
        if (candidate) {
          return candidate;
        }
      }
    }
  }

  return null;
}

export function submitWrittenAnswer(
  state: PlacementState,
  questionId: string,
  selectedOptionIndex: number
): { nextState: PlacementState; wasCorrect: boolean } {
  const question = PLACEMENT_QUESTIONS.find((q) => q.id === questionId);
  if (!question) {
    throw new Error(`Unknown placement question: ${questionId}`);
  }

  const wasCorrect = selectedOptionIndex === question.correctIndex;
  const nextBandIndex = wasCorrect
    ? Math.min(CEFR_LEVELS.length - 1, state.currentBandIndex + 1)
    : Math.max(0, state.currentBandIndex - 1);

  const answers = [
    ...state.answers,
    { questionId, level: question.level, correct: wasCorrect },
  ];
  const askedQuestionIds = [...state.askedQuestionIds, questionId];

  const finishedWritten = answers.length >= PLACEMENT_WRITTEN_STEPS;
  const provisionalLevel = CEFR_LEVELS[nextBandIndex];

  return {
    wasCorrect,
    nextState: {
      step: finishedWritten ? PLACEMENT_WRITTEN_STEPS + 1 : state.step + 1,
      currentBandIndex: nextBandIndex,
      askedQuestionIds,
      answers,
      provisionalLevel,
      phase: finishedWritten ? 'speaking' : 'written',
    },
  };
}

export function getSpeakingPromptsForLevel(
  level: CEFRLevel
): [string, string, string] {
  return PLACEMENT_SPEAKING_PROMPTS[level];
}

export function computeLocalPlacementLevel(
  state: PlacementState,
  speakingTexts: readonly string[]
): CEFRLevel {
  const baseIdx = CEFR_LEVELS.indexOf(state.provisionalLevel);
  const nonEmpty = speakingTexts
    .map((t) => t.trim())
    .filter((t) => t.length > 0);

  if (nonEmpty.length === 0) {
    return state.provisionalLevel;
  }

  const avgWords =
    nonEmpty.reduce((acc, text) => acc + text.split(/\s+/).length, 0) /
    nonEmpty.length;

  let adjustedIdx = baseIdx;
  if (avgWords < 4 && adjustedIdx > 0) {
    adjustedIdx -= 1;
  } else if (avgWords >= 16 && adjustedIdx < CEFR_LEVELS.length - 1) {
    adjustedIdx += 1;
  }

  return CEFR_LEVELS[adjustedIdx];
}

export interface ApplyPlacementResultOutput {
  cefrLevel: CEFRLevel;
  startUnitId: string;
  masteredCount: number;
  lockedCount: number;
}

export async function applyPlacementResult(
  db: SqlDatabase,
  params: {
    cefrLevel: CEFRLevel;
    startUnitId?: string;
    nowIso?: string;
  }
): Promise<ApplyPlacementResultOutput> {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const profile = await getProfile(db);

  const targetUnit = params.startUnitId
    ? await db.getFirstAsync<{
        id: string;
        cefr_level: CEFRLevel;
        order_index: number;
      }>(
        'SELECT id, cefr_level, order_index FROM curriculum_units WHERE id = ?',
        [params.startUnitId]
      )
    : await db.getFirstAsync<{
        id: string;
        cefr_level: CEFRLevel;
        order_index: number;
      }>(
        'SELECT id, cefr_level, order_index FROM curriculum_units WHERE cefr_level = ? ORDER BY order_index ASC LIMIT 1',
        [params.cefrLevel]
      );

  if (!targetUnit) {
    throw new Error(
      `No se encontró unidad inicial para el nivel ${params.cefrLevel}.`
    );
  }

  let masteredCount = 0;
  let lockedCount = 0;

  await db.withTransactionAsync(async () => {
    const masteredRes = await db.runAsync(
      `UPDATE curriculum_units
       SET status = 'mastered', mastery_score = 100, completed_at = ?
       WHERE order_index < ?`,
      [nowIso, targetUnit.order_index]
    );
    masteredCount = masteredRes.changes;

    await db.runAsync(
      `UPDATE curriculum_units
       SET status = 'in_progress', mastery_score = 0, completed_at = NULL
       WHERE id = ?`,
      [targetUnit.id]
    );

    const lockedRes = await db.runAsync(
      `UPDATE curriculum_units
       SET status = 'locked', mastery_score = 0, completed_at = NULL
       WHERE order_index > ?`,
      [targetUnit.order_index]
    );
    lockedCount = lockedRes.changes;

    const nextRate = profile.speech_rate_manual_override
      ? profile.speech_rate
      : defaultSpeechRateForLevel(targetUnit.cefr_level);

    await db.runAsync(
      `UPDATE user_profile
       SET cefr_level = ?,
           current_unit_id = ?,
           placement_completed = 1,
           speech_rate = ?,
           updated_at = ?
       WHERE id = 1`,
      [targetUnit.cefr_level, targetUnit.id, nextRate, nowIso]
    );
  });

  return {
    cefrLevel: targetUnit.cefr_level,
    startUnitId: targetUnit.id,
    masteredCount,
    lockedCount,
  };
}
