import { Type, type Schema } from '@google/genai';
import { z } from 'zod';
import { CEFR_LEVELS, TUTOR_EMOTIONS } from './types';

const optionalNullableString = z
  .string()
  .nullish()
  .transform((value) => {
    if (!value) return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  });

export const TUTOR_TURN_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: [
    'tutor_reply_en',
    'tutor_reply_es_hint',
    'transcription_user',
    'has_errors',
    'corrections',
    'pronunciation_feedback',
    'unit_progress_delta',
    'unit_mastered',
    'mini_challenge_score',
    'resolved_mistake_ids',
  ],
  propertyOrdering: [
    'tutor_reply_en',
    'tutor_reply_es_hint',
    'transcription_user',
    'has_errors',
    'corrections',
    'pronunciation_feedback',
    'pronunciation_tip',
    'uk_difference',
    'connected_speech_tip',
    'turn_8_mini_summary',
    'session_chunks',
    'chunks_used_correctly',
    'roleplay_mission',
    'vocab_highlights',
    'word_corrections',
    'drill_turn_passed',
    'tutor_emotion',
    'unit_progress_delta',
    'unit_mastered',
    'mini_challenge_score',
    'resolved_mistake_ids',
  ],
  properties: {
    tutor_reply_en: {
      type: Type.STRING,
      description:
        'Natural spoken reply in English from the tutor, keeping conversation flowing without interrupting with lectures.',
    },
    tutor_reply_es_hint: {
      type: Type.STRING,
      description:
        'Complete, faithful, natural Spanish translation of EVERY sentence in tutor_reply_en. Never summarize, shorten, or omit any part of tutor_reply_en.',
    },
    transcription_user: {
      type: Type.STRING,
      description:
        'Accurate verbatim transcription of what the student said in the audio or text input.',
    },
    has_errors: {
      type: Type.BOOLEAN,
      description:
        'True if grammar, vocabulary, or noticeable pronunciation errors were detected.',
    },
    corrections: {
      type: Type.ARRAY,
      description:
        'Up to 2 highest-impact corrections kept separate from the main conversational reply.',
      items: {
        type: Type.OBJECT,
        required: [
          'original',
          'corrected',
          'native_way',
          'explanation_es',
          'category',
        ],
        propertyOrdering: [
          'original',
          'corrected',
          'native_way',
          'explanation_es',
          'category',
        ],
        properties: {
          original: {
            type: Type.STRING,
            description: 'Exact erroneous phrase produced by the student.',
          },
          corrected: {
            type: Type.STRING,
            description: 'Grammatically and lexically accurate version.',
          },
          native_way: {
            type: Type.STRING,
            description: 'How a native speaker would say it naturally.',
          },
          explanation_es: {
            type: Type.STRING,
            description:
              'Brief actionable explanation (in Spanish for A0-B1; in English or concise hint for B2-C2).',
          },
          category: {
            type: Type.STRING,
            format: 'enum',
            enum: ['pronunciation', 'grammar', 'vocabulary'],
            description: 'Error classification category.',
          },
        },
      },
    },
    pronunciation_feedback: {
      type: Type.STRING,
      description:
        'Short observation on pronunciation, stress, or intonation from the audio; empty string if clear.',
    },
    pronunciation_tip: {
      type: Type.STRING,
      nullable: true,
      description:
        'Optional specific tip for Spanish-speaker pronunciation/intonation pitfalls heard in native audio (e.g. ship/sheep, aspirated /h/, s+consonant like school, -ed, rhythm); null if none.',
    },
    uk_difference: {
      type: Type.STRING,
      nullable: true,
      description:
        'Optional brief note ONLY when uk_notes_enabled is true and a relevant US vs UK difference appears (e.g. elevator/lift, apartment/flat); null otherwise.',
    },
    connected_speech_tip: {
      type: Type.STRING,
      nullable: true,
      description:
        'Optional occasional tip showing real fast-speech linking/reductions relevant to the turn (e.g. "going to" -> "gonna", "what did you" -> "whadja"); null otherwise.',
    },
    turn_8_mini_summary: {
      type: Type.STRING,
      nullable: true,
      description:
        'Compact closing summary of the 8-turn round ONLY when is_turn_8_wrapup is true; null on turns 1-7.',
    },
    session_chunks: {
      type: Type.ARRAY,
      nullable: true,
      description:
        'ONLY on session opening greeting (or when proposing unit chunks): 3 natural multi-word conversational chunks/collocations used by native speakers (never isolated words).',
      items: {
        type: Type.OBJECT,
        required: ['chunk', 'meaning_es', 'example_en'],
        propertyOrdering: ['chunk', 'meaning_es', 'example_en'],
        properties: {
          chunk: {
            type: Type.STRING,
            description:
              'Multi-word native conversational chunk (e.g. "I\'m about to...", "It turns out that...", "Would you mind...").',
          },
          meaning_es: {
            type: Type.STRING,
            description: 'Concise natural meaning in Spanish.',
          },
          example_en: {
            type: Type.STRING,
            description: 'Short natural English example using this chunk.',
          },
        },
      },
    },
    chunks_used_correctly: {
      type: Type.ARRAY,
      description:
        'Exact strings from active_session_chunks that the student produced naturally and accurately in this turn.',
      items: {
        type: Type.STRING,
      },
    },
    roleplay_mission: {
      type: Type.OBJECT,
      nullable: true,
      description:
        'Populated when challenge_mode is true: TBLT realistic 6-8 turn roleplay mission with concrete persona and goal.',
      required: ['tutor_persona', 'user_mission_es', 'success_criteria_es'],
      propertyOrdering: [
        'tutor_persona',
        'user_mission_es',
        'success_criteria_es',
      ],
      properties: {
        tutor_persona: {
          type: Type.STRING,
          description:
            'Realistic everyday character played by the tutor (e.g. hotel receptionist, barista, colleague, tech support).',
        },
        user_mission_es: {
          type: Type.STRING,
          description:
            'Concrete task/mission in Spanish the student must solve in English before turn 8.',
        },
        success_criteria_es: {
          type: Type.STRING,
          description:
            'Brief clear condition in Spanish defining how the mission is passed (>= 80/100).',
        },
      },
    },
    vocab_highlights: {
      type: Type.ARRAY,
      nullable: true,
      description:
        'Up to 6 key English words or multi-word expressions from the active unit appearing verbatim in tutor_reply_en, with Spanish translation.',
      items: {
        type: Type.OBJECT,
        required: ['phrase', 'translation_es'],
        propertyOrdering: ['phrase', 'translation_es', 'note_es'],
        properties: {
          phrase: { type: Type.STRING },
          translation_es: { type: Type.STRING },
          note_es: { type: Type.STRING, nullable: true },
        },
      },
    },
    word_corrections: {
      type: Type.ARRAY,
      nullable: true,
      description:
        'Up to 5 exact erroneous word(s)/short phrases copied verbatim from transcription_user, with how they should be said naturally and a concise reason in Spanish.',
      items: {
        type: Type.OBJECT,
        required: ['wrong', 'right', 'explanation_es'],
        propertyOrdering: ['wrong', 'right', 'explanation_es'],
        properties: {
          wrong: { type: Type.STRING },
          right: { type: Type.STRING },
          explanation_es: { type: Type.STRING },
        },
      },
    },
    drill_turn_passed: {
      type: Type.BOOLEAN,
      nullable: true,
      description:
        'ONLY in mistake_drill (Pimsleur recall) mode: true if the student produced the target structure accurately from memory in this turn; false otherwise; null outside mistake_drill.',
    },
    tutor_emotion: {
      type: Type.STRING,
      format: 'enum',
      enum: [...TUTOR_EMOTIONS],
      nullable: true,
      description:
        'Facial expression for the animated tutor avatar matching the warmth, encouragement, surprise, or light humor in tutor_reply_en.',
    },
    unit_progress_delta: {
      type: Type.INTEGER,
      description:
        'Progress points added toward mastering the active unit (integer between 0 and 25).',
    },
    unit_mastered: {
      type: Type.BOOLEAN,
      description:
        'True ONLY when challenge_mode is active and mini_challenge_score >= 80.',
    },
    mini_challenge_score: {
      type: Type.INTEGER,
      description:
        'Score from 0 to 100 during final mini-challenge evaluation; 0 in regular conversation turns.',
    },
    resolved_mistake_ids: {
      type: Type.ARRAY,
      description:
        'IDs from errores_objetivo_silenciosos_mistake_bank that the student produced accurately in this turn.',
      items: {
        type: Type.INTEGER,
      },
    },
  },
};

export const SessionChunkZodSchema = z.object({
  chunk: z.string().min(1),
  meaning_es: z.string().min(1),
  example_en: z.string().min(1),
});

export type SessionChunkItem = z.infer<typeof SessionChunkZodSchema>;

export const RoleplayMissionZodSchema = z.object({
  tutor_persona: z.string().min(1),
  user_mission_es: z.string().min(1),
  success_criteria_es: z.string().min(1),
});

export type RoleplayMission = z.infer<typeof RoleplayMissionZodSchema>;

export const TutorCorrectionZodSchema = z.object({
  original: z.string(),
  corrected: z.string(),
  native_way: z.string(),
  explanation_es: z.string(),
  category: z.enum(['pronunciation', 'grammar', 'vocabulary']),
});

export const VocabHighlightZodSchema = z.object({
  phrase: z.string().min(1),
  translation_es: z.string().min(1),
  note_es: optionalNullableString,
});

export const WordCorrectionZodSchema = z.object({
  wrong: z.string().min(1),
  right: z.string().min(1),
  explanation_es: z.string(),
});

export const TutorTurnResponseZodSchema = z.object({
  tutor_reply_en: z.string().min(1),
  tutor_reply_es_hint: z.string(),
  transcription_user: z.string(),
  has_errors: z.boolean(),
  corrections: z
    .array(TutorCorrectionZodSchema)
    .transform((items) => items.slice(0, 2)),
  pronunciation_feedback: z.string(),
  pronunciation_tip: optionalNullableString,
  uk_difference: optionalNullableString,
  connected_speech_tip: optionalNullableString,
  turn_8_mini_summary: optionalNullableString,
  session_chunks: z
    .array(SessionChunkZodSchema)
    .nullish()
    .transform((items) => (items ? items.slice(0, 3) : undefined))
    .optional(),
  chunks_used_correctly: z
    .array(z.string())
    .nullish()
    .transform((items) =>
      items ? items.map((s) => s.trim()).filter(Boolean) : undefined
    )
    .optional(),
  roleplay_mission: RoleplayMissionZodSchema.nullish().optional(),
  vocab_highlights: z
    .array(VocabHighlightZodSchema)
    .nullish()
    .transform((items) => (items ? items.slice(0, 6) : undefined))
    .optional(),
  word_corrections: z
    .array(WordCorrectionZodSchema)
    .nullish()
    .transform((items) => (items ? items.slice(0, 5) : undefined))
    .optional(),
  drill_turn_passed: z.boolean().nullish().optional(),
  tutor_emotion: z
    .enum(TUTOR_EMOTIONS)
    .nullish()
    .transform((v) => v ?? undefined)
    .optional(),
  unit_progress_delta: z
    .number()
    .transform((n) => Math.max(0, Math.min(25, Math.round(n)))),
  unit_mastered: z.boolean(),
  mini_challenge_score: z
    .number()
    .transform((n) => Math.max(0, Math.min(100, Math.round(n)))),
  resolved_mistake_ids: z
    .array(z.number().transform((n) => Math.round(n)))
    .transform((ids) => ids.filter((id) => id > 0)),
});

export type TutorCorrection = z.infer<typeof TutorCorrectionZodSchema>;
export type TutorTurnResponse = z.infer<typeof TutorTurnResponseZodSchema>;

export const SHADOWING_PHRASE_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: [
    'phrase_en',
    'translation_es',
    'rhythm_focus',
    'connected_speech_marks',
  ],
  propertyOrdering: [
    'phrase_en',
    'translation_es',
    'rhythm_focus',
    'connected_speech_marks',
    'uk_difference',
  ],
  properties: {
    phrase_en: {
      type: Type.STRING,
      description:
        'Natural spoken sentence aligned with the current unit and student CEFR level.',
    },
    translation_es: {
      type: Type.STRING,
      description: 'Natural Spanish translation.',
    },
    rhythm_focus: {
      type: Type.STRING,
      description:
        'Short explanation of stressed words, pausing, and intonation contour.',
    },
    connected_speech_marks: {
      type: Type.STRING,
      description:
        'Visual pronunciation guide marking linking and reductions (e.g. "I\'m_gonna grab_a coffee").',
    },
    uk_difference: {
      type: Type.STRING,
      nullable: true,
      description: 'Optional US vs UK note if relevant.',
    },
  },
};

export const ShadowingPhraseZodSchema = z.object({
  phrase_en: z.string().min(1),
  translation_es: z.string().min(1),
  rhythm_focus: z.string().min(1),
  connected_speech_marks: z.string().min(1),
  uk_difference: optionalNullableString,
});

export type ShadowingPhraseResponse = z.infer<typeof ShadowingPhraseZodSchema>;

export const SHADOWING_EVAL_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: [
    'transcription_user',
    'overall_score',
    'intonation_score',
    'rhythm_score',
    'what_sounded_great',
    'retry_focus_es',
    'passed',
  ],
  propertyOrdering: [
    'transcription_user',
    'overall_score',
    'intonation_score',
    'rhythm_score',
    'pronunciation_tip',
    'connected_speech_tip',
    'what_sounded_great',
    'retry_focus_es',
    'passed',
  ],
  properties: {
    transcription_user: { type: Type.STRING },
    overall_score: { type: Type.INTEGER },
    intonation_score: { type: Type.INTEGER },
    rhythm_score: { type: Type.INTEGER },
    pronunciation_tip: { type: Type.STRING, nullable: true },
    connected_speech_tip: { type: Type.STRING, nullable: true },
    what_sounded_great: { type: Type.STRING },
    retry_focus_es: { type: Type.STRING },
    passed: { type: Type.BOOLEAN },
  },
};

export const ShadowingEvalZodSchema = z.object({
  transcription_user: z.string(),
  overall_score: z
    .number()
    .transform((n) => Math.max(0, Math.min(100, Math.round(n)))),
  intonation_score: z
    .number()
    .transform((n) => Math.max(0, Math.min(100, Math.round(n)))),
  rhythm_score: z
    .number()
    .transform((n) => Math.max(0, Math.min(100, Math.round(n)))),
  pronunciation_tip: optionalNullableString,
  connected_speech_tip: optionalNullableString,
  what_sounded_great: z.string(),
  retry_focus_es: z.string(),
  passed: z.boolean(),
});

export type ShadowingEvalResponse = z.infer<typeof ShadowingEvalZodSchema>;

export const REPHRASE_SIMPLER_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['simpler_reply_en', 'tutor_reply_es_hint'],
  propertyOrdering: [
    'simpler_reply_en',
    'tutor_reply_es_hint',
    'connected_speech_tip',
  ],
  properties: {
    simpler_reply_en: {
      type: Type.STRING,
      description:
        'Clearer, shorter English reformulation of the tutor question without switching to Spanish.',
    },
    tutor_reply_es_hint: {
      type: Type.STRING,
      description: 'Optional Spanish translation for the translation button.',
    },
    connected_speech_tip: {
      type: Type.STRING,
      nullable: true,
    },
  },
};

export const RephraseSimplerZodSchema = z.object({
  simpler_reply_en: z.string().min(1),
  tutor_reply_es_hint: z.string(),
  connected_speech_tip: optionalNullableString,
});

export type RephraseSimplerResponse = z.infer<typeof RephraseSimplerZodSchema>;

export const SPEAKING_HINT_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['starters', 'tip_es'],
  propertyOrdering: ['starters', 'tip_es'],
  properties: {
    starters: {
      type: Type.ARRAY,
      description: '2 or 3 short English words or sentence starters.',
      items: { type: Type.STRING },
    },
    tip_es: {
      type: Type.STRING,
      description: 'Brief encouraging cue in Spanish.',
    },
  },
};

export const SpeakingHintZodSchema = z.object({
  starters: z
    .array(z.string().min(1))
    .min(1)
    .transform((arr) => arr.slice(0, 3)),
  tip_es: z.string().min(1),
});

export type SpeakingHintResponse = z.infer<typeof SpeakingHintZodSchema>;

export const PLACEMENT_SPEAKING_EVAL_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: [
    'estimated_cefr',
    'pronunciation_score',
    'fluency_score',
    'grammar_score',
    'rationale_es',
  ],
  propertyOrdering: [
    'estimated_cefr',
    'pronunciation_score',
    'fluency_score',
    'grammar_score',
    'rationale_es',
  ],
  properties: {
    estimated_cefr: {
      type: Type.STRING,
      format: 'enum',
      enum: [...CEFR_LEVELS],
    },
    pronunciation_score: { type: Type.INTEGER },
    fluency_score: { type: Type.INTEGER },
    grammar_score: { type: Type.INTEGER },
    rationale_es: { type: Type.STRING },
  },
};

export const PlacementSpeakingEvalZodSchema = z.object({
  estimated_cefr: z.enum(CEFR_LEVELS),
  pronunciation_score: z
    .number()
    .transform((n) => Math.max(0, Math.min(100, Math.round(n)))),
  fluency_score: z
    .number()
    .transform((n) => Math.max(0, Math.min(100, Math.round(n)))),
  grammar_score: z
    .number()
    .transform((n) => Math.max(0, Math.min(100, Math.round(n)))),
  rationale_es: z.string().min(1),
});

export type PlacementSpeakingEvalResponse = z.infer<
  typeof PlacementSpeakingEvalZodSchema
>;

export const SESSION_SUMMARY_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['summary_text', 'understood_well', 'pending_topics'],
  propertyOrdering: ['summary_text', 'understood_well', 'pending_topics'],
  properties: {
    summary_text: {
      type: Type.STRING,
      description:
        'Compact summary in Spanish (maximum 100 words) of what was practiced, mastered, and pending.',
    },
    understood_well: {
      type: Type.STRING,
      description: 'Short note on concepts the student handled accurately.',
    },
    pending_topics: {
      type: Type.STRING,
      description: 'Short note on points to reinforce next session.',
    },
  },
};

export const SessionSummaryResponseZodSchema = z.object({
  summary_text: z.string().min(1),
  understood_well: z.string(),
  pending_topics: z.string(),
});

export type GeneratedSessionSummary = z.infer<
  typeof SessionSummaryResponseZodSchema
>;

export const HEALTH_CHECK_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['ok', 'reply'],
  propertyOrdering: ['ok', 'reply'],
  properties: {
    ok: {
      type: Type.BOOLEAN,
      description: 'True when the model successfully processed the health check.',
    },
    reply: {
      type: Type.STRING,
      description: 'Short confirmation string.',
    },
  },
};

export const HealthCheckResponseZodSchema = z.object({
  ok: z.boolean(),
  reply: z.string().min(1),
});

export type HealthCheckResponse = z.infer<typeof HealthCheckResponseZodSchema>;

export const ROLEPLAY_TURN_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: [
    'bot_reply_en',
    'bot_reply_es_hint',
    'transcription_user',
    'character_mood',
    'has_errors',
    'word_corrections',
    'corrections',
    'vocab_highlights',
    'mission_progress',
    'mission_completed',
  ],
  propertyOrdering: [
    'bot_reply_en',
    'bot_reply_es_hint',
    'transcription_user',
    'character_mood',
    'has_errors',
    'word_corrections',
    'corrections',
    'vocab_highlights',
    'mission_progress',
    'mission_completed',
    'completion_feedback_es',
  ],
  properties: {
    bot_reply_en: {
      type: Type.STRING,
      description:
        'Relaxed, witty, in-character English reply matching the persona and humor style (2-4 natural spoken sentences).',
    },
    bot_reply_es_hint: {
      type: Type.STRING,
      description:
        'Complete, natural Spanish translation of EVERY sentence in bot_reply_en.',
    },
    transcription_user: {
      type: Type.STRING,
      description: 'Exact verbatim transcript of what the learner said.',
    },
    character_mood: {
      type: Type.STRING,
      format: 'enum',
      enum: [...TUTOR_EMOTIONS],
    },
    has_errors: { type: Type.BOOLEAN },
    word_corrections: {
      type: Type.ARRAY,
      description:
        'Up to 5 exact erroneous words or short substrings from transcription_user with corrected replacement and concise Spanish explanation.',
      items: {
        type: Type.OBJECT,
        required: ['wrong', 'right', 'explanation_es'],
        propertyOrdering: ['wrong', 'right', 'explanation_es'],
        properties: {
          wrong: { type: Type.STRING },
          right: { type: Type.STRING },
          explanation_es: { type: Type.STRING },
        },
      },
    },
    corrections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: [
          'original',
          'corrected',
          'native_way',
          'explanation_es',
          'category',
        ],
        propertyOrdering: [
          'original',
          'corrected',
          'native_way',
          'explanation_es',
          'category',
        ],
        properties: {
          original: { type: Type.STRING },
          corrected: { type: Type.STRING },
          native_way: { type: Type.STRING },
          explanation_es: { type: Type.STRING },
          category: {
            type: Type.STRING,
            format: 'enum',
            enum: ['pronunciation', 'grammar', 'vocabulary'],
          },
        },
      },
    },
    vocab_highlights: {
      type: Type.ARRAY,
      description:
        'Up to 6 key English words/expressions appearing verbatim inside bot_reply_en with natural Spanish translation.',
      items: {
        type: Type.OBJECT,
        required: ['phrase', 'translation_es'],
        propertyOrdering: ['phrase', 'translation_es', 'note_es'],
        properties: {
          phrase: { type: Type.STRING },
          translation_es: { type: Type.STRING },
          note_es: { type: Type.STRING, nullable: true },
        },
      },
    },
    mission_progress: {
      type: Type.INTEGER,
      description: 'Percentage progress toward completing the roleplay mission (0..100).',
    },
    mission_completed: {
      type: Type.BOOLEAN,
      description: 'True when the user goal is reasonably accomplished or at final turn.',
    },
    completion_feedback_es: {
      type: Type.STRING,
      nullable: true,
      description: 'Friendly wrap-up celebration and feedback in Spanish when mission_completed is true.',
    },
  },
};

export const RoleplayTurnResponseZodSchema = z.object({
  bot_reply_en: z.string().min(1),
  bot_reply_es_hint: z.string(),
  transcription_user: z.string(),
  character_mood: z
    .enum(TUTOR_EMOTIONS)
    .nullish()
    .transform((v) => v ?? 'happy'),
  has_errors: z.boolean(),
  word_corrections: z
    .array(WordCorrectionZodSchema)
    .transform((items) => items.slice(0, 5)),
  corrections: z
    .array(TutorCorrectionZodSchema)
    .transform((items) => items.slice(0, 2)),
  vocab_highlights: z
    .array(VocabHighlightZodSchema)
    .transform((items) => items.slice(0, 6)),
  mission_progress: z
    .number()
    .transform((n) => Math.max(0, Math.min(100, Math.round(n)))),
  mission_completed: z.boolean(),
  completion_feedback_es: optionalNullableString,
});

export type RoleplayTurnResponse = z.infer<typeof RoleplayTurnResponseZodSchema>;

export const EXPLAIN_ANSWER_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: [
    'verdict_badge',
    'summary_es',
    'natural_version_en',
    'breakdown',
    'tip_es',
  ],
  propertyOrdering: [
    'verdict_badge',
    'summary_es',
    'natural_version_en',
    'breakdown',
    'tip_es',
  ],
  properties: {
    verdict_badge: {
      type: Type.STRING,
      format: 'enum',
      enum: ['natural', 'almost', 'needs_fix'],
    },
    summary_es: {
      type: Type.STRING,
      description:
        'Clear, friendly explanation in Spanish of why the user answer worked well or what felt unnatural/wrong.',
    },
    natural_version_en: {
      type: Type.STRING,
      description:
        'How a relaxed native speaker would say the exact same idea naturally.',
    },
    breakdown: {
      type: Type.ARRAY,
      description: 'Up to 4 phrase-by-phrase comparisons showing better phrasing.',
      items: {
        type: Type.OBJECT,
        required: ['phrase', 'better_way', 'reason_es'],
        propertyOrdering: ['phrase', 'better_way', 'reason_es'],
        properties: {
          phrase: { type: Type.STRING },
          better_way: { type: Type.STRING },
          reason_es: { type: Type.STRING },
        },
      },
    },
    tip_es: {
      type: Type.STRING,
      description: 'One practical takeaway rule in Spanish to remember next time.',
    },
  },
};

export const ExplainAnswerZodSchema = z.object({
  verdict_badge: z.enum(['natural', 'almost', 'needs_fix']),
  summary_es: z.string().min(1),
  natural_version_en: z.string().min(1),
  breakdown: z
    .array(
      z.object({
        phrase: z.string().min(1),
        better_way: z.string().min(1),
        reason_es: z.string().min(1),
      })
    )
    .transform((items) => items.slice(0, 4)),
  tip_es: z.string().min(1),
});

export type ExplainAnswerResponse = z.infer<typeof ExplainAnswerZodSchema>;

export const STORY_REFLECTION_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: [
    'transcription_user',
    'reply_en',
    'reply_es',
    'word_corrections',
    'corrections',
    'vocab_highlights',
  ],
  propertyOrdering: [
    'transcription_user',
    'reply_en',
    'reply_es',
    'word_corrections',
    'corrections',
    'vocab_highlights',
  ],
  properties: {
    transcription_user: {
      type: Type.STRING,
      description:
        'Exact transcription if the user sent audio, or empty string if text was provided.',
    },
    reply_en: {
      type: Type.STRING,
      description:
        'Warm, witty 2-3 sentence reaction in natural English commenting on what the learner said about the story.',
    },
    reply_es: {
      type: Type.STRING,
      description: 'Complete faithful Spanish translation of reply_en.',
    },
    word_corrections: {
      type: Type.ARRAY,
      description:
        'Up to 4 exact erroneous substrings copied verbatim from transcription_user, with natural fix and brief Spanish reason.',
      items: {
        type: Type.OBJECT,
        required: ['wrong', 'right', 'explanation_es'],
        propertyOrdering: ['wrong', 'right', 'explanation_es'],
        properties: {
          wrong: { type: Type.STRING },
          right: { type: Type.STRING },
          explanation_es: { type: Type.STRING },
        },
      },
    },
    corrections: {
      type: Type.ARRAY,
      description: 'Up to 2 helpful corrections if needed.',
      items: {
        type: Type.OBJECT,
        required: [
          'original',
          'corrected',
          'native_way',
          'explanation_es',
          'category',
        ],
        propertyOrdering: [
          'original',
          'corrected',
          'native_way',
          'explanation_es',
          'category',
        ],
        properties: {
          original: { type: Type.STRING },
          corrected: { type: Type.STRING },
          native_way: { type: Type.STRING },
          explanation_es: { type: Type.STRING },
          category: {
            type: Type.STRING,
            format: 'enum',
            enum: ['pronunciation', 'grammar', 'vocabulary'],
          },
        },
      },
    },
    vocab_highlights: {
      type: Type.ARRAY,
      description:
        'Up to 4 useful words or expressions appearing verbatim in reply_en with Spanish translations.',
      items: {
        type: Type.OBJECT,
        required: ['phrase', 'translation_es'],
        propertyOrdering: ['phrase', 'translation_es', 'note_es'],
        properties: {
          phrase: { type: Type.STRING },
          translation_es: { type: Type.STRING },
          note_es: { type: Type.STRING, nullable: true },
        },
      },
    },
  },
};

export const StoryReflectionResponseZodSchema = z.object({
  transcription_user: z.string(),
  reply_en: z.string().min(1),
  reply_es: z.string(),
  word_corrections: z
    .array(WordCorrectionZodSchema)
    .transform((items) => items.slice(0, 4)),
  corrections: z
    .array(TutorCorrectionZodSchema)
    .transform((items) => items.slice(0, 2)),
  vocab_highlights: z
    .array(VocabHighlightZodSchema)
    .transform((items) => items.slice(0, 4)),
});

export type StoryReflectionResponse = z.infer<
  typeof StoryReflectionResponseZodSchema
>;
