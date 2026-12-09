import { z } from 'zod';
import {
  ROLEPLAY_CATEGORIES,
  type RoleplayAvatarAppearance,
  type RoleplayCategory,
  type RoleplayScenario,
} from './roleplayScenarios';
import { CEFR_LEVELS, type BaseAccent, type CEFRLevel } from './types';

export const CUSTOM_ROLEPLAY_TONES = [
  'divertido',
  'cotidiano',
  'profesional',
  'desafiante',
] as const;
export type CustomRoleplayTone = (typeof CUSTOM_ROLEPLAY_TONES)[number];

export interface CustomRoleplayDraftInput {
  contextEs: string;
  userGoalEs: string;
  interlocutorEs: string;
  cefrHint?: CEFRLevel;
  accent?: BaseAccent;
  tone?: CustomRoleplayTone;
  category?: RoleplayCategory;
}

export interface CustomRoleplayValidationResult {
  valid: boolean;
  errorEs: string | null;
  normalized: Required<CustomRoleplayDraftInput>;
}

/** Validates minimum required fields before sending a custom roleplay request to Gemini. */
export function validateCustomRoleplayDraft(
  input: CustomRoleplayDraftInput,
  fallbackLevel: CEFRLevel = 'A2',
  fallbackAccent: BaseAccent = 'en-US'
): CustomRoleplayValidationResult {
  const contextEs = input.contextEs.trim();
  const userGoalEs = input.userGoalEs.trim();
  const interlocutorEs = input.interlocutorEs.trim();

  if (contextEs.length < 6) {
    return {
      valid: false,
      errorEs: 'Describe brevemente el contexto o situación (mínimo 6 caracteres).',
      normalized: {
        contextEs,
        userGoalEs,
        interlocutorEs,
        cefrHint: input.cefrHint ?? fallbackLevel,
        accent: input.accent ?? fallbackAccent,
        tone: input.tone ?? 'cotidiano',
        category: input.category ?? 'Cotidiano',
      },
    };
  }
  if (userGoalEs.length < 6) {
    return {
      valid: false,
      errorEs: 'Indica cuál es tu objetivo dentro de la escena (mínimo 6 caracteres).',
      normalized: {
        contextEs,
        userGoalEs,
        interlocutorEs,
        cefrHint: input.cefrHint ?? fallbackLevel,
        accent: input.accent ?? fallbackAccent,
        tone: input.tone ?? 'cotidiano',
        category: input.category ?? 'Cotidiano',
      },
    };
  }
  if (interlocutorEs.length < 3) {
    return {
      valid: false,
      errorEs: 'Indica con quién vas a hablar (ej. médico, vecino, entrevistadora).',
      normalized: {
        contextEs,
        userGoalEs,
        interlocutorEs,
        cefrHint: input.cefrHint ?? fallbackLevel,
        accent: input.accent ?? fallbackAccent,
        tone: input.tone ?? 'cotidiano',
        category: input.category ?? 'Cotidiano',
      },
    };
  }

  return {
    valid: true,
    errorEs: null,
    normalized: {
      contextEs: contextEs.slice(0, 400),
      userGoalEs: userGoalEs.slice(0, 300),
      interlocutorEs: interlocutorEs.slice(0, 180),
      cefrHint: CEFR_LEVELS.includes(input.cefrHint as CEFRLevel)
        ? (input.cefrHint as CEFRLevel)
        : fallbackLevel,
      accent: input.accent === 'en-GB' ? 'en-GB' : fallbackAccent,
      tone: CUSTOM_ROLEPLAY_TONES.includes(input.tone as CustomRoleplayTone)
        ? (input.tone as CustomRoleplayTone)
        : 'cotidiano',
      category: ROLEPLAY_CATEGORIES.includes(input.category as RoleplayCategory)
        ? (input.category as RoleplayCategory)
        : 'Cotidiano',
    },
  };
}

export const RoleplayAvatarAppearanceZodSchema = z.object({
  bgColor: z.string().min(3),
  accentColor: z.string().min(3),
  skinColor: z.string().min(3),
  hairColor: z.string().min(3),
  shirtColor: z.string().min(3),
  hairStyle: z.enum(['short', 'bob', 'curly', 'bun', 'parted', 'spiky']),
  accessory: z
    .enum(['glasses', 'apron', 'headset', 'beret', 'tie', 'stethoscope'])
    .optional(),
});

export const RoleplayScenarioZodSchema = z.object({
  id: z.string().min(3),
  category: z.enum(['Cotidiano', 'Viajes', 'Social', 'Trabajo']),
  cefrHint: z.enum(CEFR_LEVELS),
  titleEs: z.string().min(2),
  subtitleEs: z.string().min(2),
  userGoalEs: z.string().min(2),
  openingContextEn: z.string().min(5),
  xpReward: z.number().int().min(5).max(100),
  maxTurns: z.number().int().min(3).max(10),
  character: z.object({
    id: z.string().min(2),
    name: z.string().min(1),
    roleTitleEs: z.string().min(2),
    taglineEs: z.string().min(2),
    humorStyleEs: z.string().min(2),
    accent: z.enum(['en-US', 'en-GB']),
    kokoroVoiceId: z.string().min(3),
    geminiVoice: z.string().min(2),
    gender: z.enum(['F', 'M']),
    pitch: z.number().min(0.6).max(1.5),
    personalityPromptEn: z.string().min(10),
    avatar: RoleplayAvatarAppearanceZodSchema,
  }),
  keyVocab: z
    .array(
      z.object({
        word: z.string().min(1),
        translationEs: z.string().min(1),
      })
    )
    .min(2),
  isCustom: z.boolean().optional(),
  createdAt: z.string().optional(),
});

export interface GeneratedCustomRoleplayPayload {
  title_es: string;
  subtitle_es: string;
  user_goal_es: string;
  opening_context_en: string;
  character_name: string;
  character_gender: 'F' | 'M';
  role_title_es: string;
  tagline_es: string;
  humor_style_es: string;
  personality_prompt_en: string;
  key_vocab: Array<{ word: string; translation_es: string }>;
}

const HAIR_FEMALE: readonly RoleplayAvatarAppearance['hairStyle'][] = [
  'bob',
  'curly',
  'bun',
];
const HAIR_MALE: readonly RoleplayAvatarAppearance['hairStyle'][] = [
  'short',
  'parted',
  'spiky',
];

function pickCustomAppearance(
  category: RoleplayCategory,
  gender: 'F' | 'M',
  interlocutorEs: string
): RoleplayAvatarAppearance {
  const lower = interlocutorEs.toLowerCase();
  let accessory: RoleplayAvatarAppearance['accessory'];
  if (lower.includes('médic') || lower.includes('medic') || lower.includes('doctor')) {
    accessory = 'stethoscope';
  } else if (lower.includes('camarer') || lower.includes('barista') || lower.includes('chef')) {
    accessory = 'apron';
  } else if (lower.includes('soporte') || lower.includes('agente') || lower.includes('atención')) {
    accessory = 'headset';
  } else if (category === 'Trabajo') {
    accessory = gender === 'M' ? 'tie' : 'glasses';
  } else {
    accessory = 'glasses';
  }

  return {
    bgColor: category === 'Trabajo' ? '#1E293B' : category === 'Viajes' ? '#0F172A' : '#1E1B4B',
    accentColor: '#6366F1',
    skinColor: gender === 'F' ? '#F4C6A0' : '#E8B892',
    hairColor: '#2D2424',
    shirtColor: category === 'Trabajo' ? '#3B82F6' : '#10B981',
    hairStyle: gender === 'F' ? HAIR_FEMALE[0] : HAIR_MALE[1],
    accessory,
  };
}

/** Builds a fully validated RoleplayScenario from normalized draft inputs and Gemini structured output. */
export function buildCustomRoleplayScenarioFromGenerated(params: {
  id: string;
  draft: Required<CustomRoleplayDraftInput>;
  generated: GeneratedCustomRoleplayPayload;
  createdAt?: string;
}): RoleplayScenario {
  const { id, draft, generated } = params;
  const gender: 'F' | 'M' = generated.character_gender === 'F' ? 'F' : 'M';
  const accent: BaseAccent = draft.accent === 'en-GB' ? 'en-GB' : 'en-US';

  const kokoroVoiceId =
    accent === 'en-GB'
      ? gender === 'F'
        ? 'kokoro:bf_emma'
        : 'kokoro:bm_george'
      : gender === 'F'
        ? 'kokoro:af_bella'
        : 'kokoro:am_michael';

  const geminiVoice =
    accent === 'en-GB'
      ? gender === 'F'
        ? 'Kore'
        : 'Iapetus'
      : gender === 'F'
        ? 'Aoede'
        : 'Puck';

  const safeName = generated.character_name.trim() || 'Alex';

  const scenario: RoleplayScenario = {
    id,
    category: draft.category,
    cefrHint: draft.cefrHint,
    titleEs: generated.title_es.trim(),
    subtitleEs: generated.subtitle_es.trim(),
    userGoalEs: generated.user_goal_es.trim() || draft.userGoalEs,
    openingContextEn: generated.opening_context_en.trim(),
    xpReward: 25,
    maxTurns: 6,
    character: {
      id: `${id}_char`,
      name: safeName,
      roleTitleEs: generated.role_title_es.trim(),
      taglineEs: generated.tagline_es.trim(),
      humorStyleEs: generated.humor_style_es.trim(),
      accent,
      kokoroVoiceId,
      geminiVoice,
      gender,
      pitch: gender === 'F' ? 1.03 : 0.96,
      personalityPromptEn: generated.personality_prompt_en.trim(),
      avatar: pickCustomAppearance(draft.category, gender, draft.interlocutorEs),
    },
    keyVocab: generated.key_vocab.slice(0, 6).map((v) => ({
      word: v.word.trim(),
      translationEs: v.translation_es.trim(),
    })),
    isCustom: true,
    createdAt: params.createdAt ?? new Date().toISOString(),
  };

  return RoleplayScenarioZodSchema.parse(scenario);
}
