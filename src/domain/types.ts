import type { GeminiModelId } from '../config/envCore';

export const CEFR_LEVELS = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export type CEFRLevel = (typeof CEFR_LEVELS)[number];

export type UnitStatus = 'locked' | 'in_progress' | 'mastered';
export type MistakeCategory = 'pronunciation' | 'grammar' | 'vocabulary';
export type ApiKeyTier = 'free' | 'paid';
export type BaseAccent = 'en-US' | 'en-GB';
export type TtsEngine = 'gemini_tts' | 'local_speech';
export const API_KEY_MODES = ['free_first', 'paid_only', 'free_only'] as const;
export type ApiKeyMode = (typeof API_KEY_MODES)[number];
export type CorrectionStrictness = 'gentle' | 'balanced' | 'strict';
export type PracticeMode =
  | 'normal_unit'
  | 'unit_review'
  | 'mistake_drill'
  | 'shadowing';
export const TUTOR_EMOTIONS = [
  'neutral',
  'happy',
  'playful',
  'laughing',
  'encouraging',
  'proud',
  'surprised',
  'thinking',
] as const;
export type TutorEmotion = (typeof TUTOR_EMOTIONS)[number];
export const AVATAR_STYLES = ['alex', 'maya', 'nova'] as const;
export type AvatarStyle = (typeof AVATAR_STYLES)[number];
export type AvatarState = 'idle' | 'listening' | 'thinking' | 'speaking';
export const APP_THEMES = ['oscuro', 'claro'] as const;
export type AppThemeId = (typeof APP_THEMES)[number];
export const LEARNING_GOALS = [
  'daily_conversation',
  'travel',
  'job_interviews',
  'professional',
  'exams',
  'general',
] as const;
export type LearningGoal = (typeof LEARNING_GOALS)[number];
export type ApiCallType =
  | 'tutor_greeting'
  | 'tutor_turn'
  | 'placement'
  | 'session_summary'
  | 'mistake_drill'
  | 'health_check'
  | 'tts';

export interface CurriculumLevelMeta {
  code: CEFRLevel;
  name: string;
  default_speech_rate: number;
  language_policy: string;
  unit_range: [number, number];
}

export interface CurriculumUnitSeed {
  id: string;
  cefr_level: CEFRLevel;
  order_index: number;
  title: string;
  grammar_focus: string;
  vocabulary_target: string[];
  phonetics_focus: string;
  speaking_scenario: string;
  mini_challenge_prompt: string;
  estimated_minutes: number;
}

export interface CurriculumFile {
  version: string;
  language_pair: string;
  total_units: number;
  levels: CurriculumLevelMeta[];
  units: CurriculumUnitSeed[];
}

export interface UserProfile {
  id: number;
  cefr_level: CEFRLevel;
  current_unit_id: string | null;
  xp: number;
  streak_days: number;
  speech_rate: number;
  placement_completed: boolean;
  last_session_at: string | null;
  tts_voice_id: string | null;
  tts_engine: TtsEngine;
  gemini_tts_voice: string;
  preferred_model: GeminiModelId;
  api_key_mode: ApiKeyMode;
  allow_paid_tts: boolean;
  monthly_budget_eur: number;
  hands_free_mode: boolean;
  speech_rate_manual_override: boolean;
  base_accent: BaseAccent;
  uk_notes_enabled: boolean;
  correction_strictness: CorrectionStrictness;
  audio_first_mode: boolean;
  extra_tutor_instructions: string;
  avatar_enabled: boolean;
  avatar_style: AvatarStyle;
  app_theme: AppThemeId;
  learning_goal: LearningGoal;
  subtitles_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface CurriculumUnit {
  id: string;
  cefr_level: CEFRLevel;
  order_index: number;
  title: string;
  grammar_focus: string;
  vocabulary_target: string[];
  status: UnitStatus;
  mastery_score: number;
  completed_at: string | null;
  phonetics_focus: string;
  speaking_scenario: string;
  mini_challenge_prompt: string;
  estimated_minutes: number;
}

export interface MistakeRecord {
  id: number;
  user_said: string;
  corrected: string;
  natural_native_version: string;
  explanation_es: string;
  category: MistakeCategory;
  times_seen: number;
  next_review_date: string;
  resolved: boolean;
  unit_id: string | null;
  normalized_key: string;
  srs_interval_days: number;
  consecutive_correct: number;
  last_seen_at: string;
  created_at: string;
}

export interface SessionReviewItem {
  item: string;
  reason_es: string;
}

export interface ActionableSessionSummary {
  summary_text: string;
  strengths_es: string[];
  improvements_es: string[];
  review_items: SessionReviewItem[];
  next_session_recommendation_es: string;
  source: 'gemini' | 'local';
  factual_stats: {
    duration_seconds: number;
    turns_count: number;
    user_turns_count: number;
    mistakes_logged_count: number;
  };
}

export interface SessionSummary {
  id: number;
  unit_id: string | null;
  cefr_level: CEFRLevel;
  summary_text: string;
  understood_well: string | null;
  pending_topics: string | null;
  actionable_json?: string | null;
  turns_count: number;
  duration_seconds: number;
  created_at: string;
}

export interface PronunciationPracticeRecord {
  id: number;
  mistake_id: number | null;
  unit_id: string | null;
  target_text: string;
  pattern_label_es: string;
  passed: boolean;
  used_ai_eval: boolean;
  feedback_es: string | null;
  created_at: string;
}

export interface DailyPlanStepRecord {
  day_key: string;
  step_id: string;
  completed_at: string;
}

export interface ApiUsageRecord {
  id: number;
  call_type: ApiCallType;
  model: string;
  key_tier: ApiKeyTier;
  input_tokens: number;
  output_tokens: number;
  thought_tokens: number;
  audio_duration_ms: number;
  estimated_cost_usd: number;
  estimated_cost_eur: number;
  created_at: string;
}

export interface ActiveSessionTurn {
  id: number;
  session_uid: string;
  turn_index: number;
  role: 'user' | 'tutor';
  text_content: string;
  tutor_es_hint: string | null;
  pronunciation_feedback: string | null;
  corrections_json: string | null;
  created_at: string;
}

export interface ChatHistoryEntry {
  id: number;
  day_key: string;
  session_uid: string;
  unit_id: string | null;
  role: 'user' | 'tutor';
  text_en: string;
  text_es_hint: string | null;
  corrections_json: string | null;
  pronunciation_tip: string | null;
  uk_difference: string | null;
  connected_speech_tip: string | null;
  turn_8_mini_summary: string | null;
  session_chunks_json: string | null;
  created_at: string;
}

export interface ChatHistoryDaySummary {
  day_key: string;
  message_count: number;
  last_unit_id: string | null;
  first_created_at: string;
  last_created_at: string;
}

export interface CurriculumLevelStats {
  total: number;
  mastered: number;
  inProgress: number;
  locked: number;
}

export interface CurriculumStats {
  total: number;
  mastered: number;
  inProgress: number;
  locked: number;
  byLevel: Record<CEFRLevel, CurriculumLevelStats>;
}
