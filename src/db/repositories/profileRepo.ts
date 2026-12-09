import type { GeminiModelId } from '../../config/envCore';
import type {
  ApiKeyMode,
  AppThemeId,
  AvatarStyle,
  BaseAccent,
  CEFRLevel,
  CorrectionStrictness,
  LearningGoal,
  TtsEngine,
  UserProfile,
} from '../../domain/types';
import { normalizeLearningGoal } from '../../domain/learningGoals';
import { normalizeAppThemeId } from '../../theme/themes';
import type { SqlBindValue, SqlDatabase } from '../types';

interface RawUserProfileRow {
  id: number;
  cefr_level: CEFRLevel;
  current_unit_id: string | null;
  xp: number;
  streak_days: number;
  speech_rate: number;
  placement_completed: number;
  last_session_at: string | null;
  tts_voice_id: string | null;
  tts_engine: TtsEngine;
  gemini_tts_voice: string;
  preferred_model: GeminiModelId;
  api_key_mode: ApiKeyMode;
  allow_paid_tts: number;
  monthly_budget_eur: number;
  hands_free_mode: number;
  speech_rate_manual_override: number;
  base_accent: BaseAccent;
  uk_notes_enabled: number;
  correction_strictness: CorrectionStrictness;
  audio_first_mode: number;
  extra_tutor_instructions: string;
  avatar_enabled: number;
  avatar_style: AvatarStyle;
  app_theme?: AppThemeId;
  learning_goal?: LearningGoal;
  subtitles_enabled?: number;
  created_at: string;
  updated_at: string;
}

export interface ProfileSettingsPatch {
  cefr_level?: CEFRLevel;
  current_unit_id?: string | null;
  speech_rate?: number;
  placement_completed?: boolean;
  last_session_at?: string | null;
  tts_voice_id?: string | null;
  tts_engine?: TtsEngine;
  gemini_tts_voice?: string;
  preferred_model?: GeminiModelId;
  api_key_mode?: ApiKeyMode;
  allow_paid_tts?: boolean;
  monthly_budget_eur?: number;
  hands_free_mode?: boolean;
  speech_rate_manual_override?: boolean;
  base_accent?: BaseAccent;
  uk_notes_enabled?: boolean;
  correction_strictness?: CorrectionStrictness;
  audio_first_mode?: boolean;
  extra_tutor_instructions?: string;
  avatar_enabled?: boolean;
  avatar_style?: AvatarStyle;
  app_theme?: AppThemeId;
  learning_goal?: LearningGoal;
  subtitles_enabled?: boolean;
}

const MAX_EXTRA_INSTRUCTIONS_LENGTH = 600;

function normalizeAvatarStyle(raw: string | undefined | null): AvatarStyle {
  if (raw === 'maya' || raw === 'nova') return raw;
  return 'alex';
}

function normalizeApiKeyMode(raw: string | undefined | null): ApiKeyMode {
  if (raw === 'paid_only' || raw === 'free_only') return raw;
  return 'free_first';
}

function mapProfileRow(row: RawUserProfileRow): UserProfile {
  return {
    id: row.id,
    cefr_level: row.cefr_level,
    current_unit_id: row.current_unit_id,
    xp: row.xp,
    streak_days: row.streak_days,
    speech_rate: row.speech_rate,
    placement_completed: row.placement_completed === 1,
    last_session_at: row.last_session_at,
    tts_voice_id: row.tts_voice_id,
    tts_engine:
      row.tts_engine === 'gemini_tts' ? 'gemini_tts' : 'local_speech',
    gemini_tts_voice:
      row.gemini_tts_voice && row.gemini_tts_voice.trim().length > 0
        ? row.gemini_tts_voice.trim()
        : 'Kore',
    preferred_model: row.preferred_model,
    api_key_mode: normalizeApiKeyMode(row.api_key_mode),
    allow_paid_tts: row.allow_paid_tts === 1,
    monthly_budget_eur: row.monthly_budget_eur,
    hands_free_mode: row.hands_free_mode === 1,
    speech_rate_manual_override: row.speech_rate_manual_override === 1,
    base_accent: row.base_accent === 'en-GB' ? 'en-GB' : 'en-US',
    uk_notes_enabled: row.uk_notes_enabled === 1,
    correction_strictness: row.correction_strictness ?? 'balanced',
    audio_first_mode: row.audio_first_mode === 1,
    extra_tutor_instructions: row.extra_tutor_instructions ?? '',
    avatar_enabled: row.avatar_enabled !== 0,
    avatar_style: normalizeAvatarStyle(row.avatar_style),
    app_theme: normalizeAppThemeId(row.app_theme),
    learning_goal: normalizeLearningGoal(row.learning_goal),
    subtitles_enabled: row.subtitles_enabled !== 0,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function getProfile(db: SqlDatabase): Promise<UserProfile> {
  const row = await db.getFirstAsync<RawUserProfileRow>(
    'SELECT * FROM user_profile WHERE id = 1'
  );
  if (!row) {
    throw new Error('user_profile (id = 1) has not been seeded.');
  }
  return mapProfileRow(row);
}

export async function updateProfileSettings(
  db: SqlDatabase,
  patch: ProfileSettingsPatch
): Promise<UserProfile> {
  const assignments: string[] = [];
  const params: SqlBindValue[] = [];

  if (patch.cefr_level !== undefined) {
    assignments.push('cefr_level = ?');
    params.push(patch.cefr_level);
  }
  if (patch.current_unit_id !== undefined) {
    assignments.push('current_unit_id = ?');
    params.push(patch.current_unit_id);
  }
  if (patch.speech_rate !== undefined) {
    const clamped = Math.min(1.15, Math.max(0.75, Number(patch.speech_rate.toFixed(2))));
    assignments.push('speech_rate = ?');
    params.push(clamped);
  }
  if (patch.placement_completed !== undefined) {
    assignments.push('placement_completed = ?');
    params.push(patch.placement_completed ? 1 : 0);
  }
  if (patch.last_session_at !== undefined) {
    assignments.push('last_session_at = ?');
    params.push(patch.last_session_at);
  }
  if (patch.tts_voice_id !== undefined) {
    assignments.push('tts_voice_id = ?');
    params.push(patch.tts_voice_id);
  }
  if (patch.tts_engine !== undefined) {
    assignments.push('tts_engine = ?');
    params.push(patch.tts_engine);
  }
  if (patch.gemini_tts_voice !== undefined) {
    const safeVoice = patch.gemini_tts_voice.trim() || 'Kore';
    assignments.push('gemini_tts_voice = ?');
    params.push(safeVoice);
  }
  if (patch.preferred_model !== undefined) {
    assignments.push('preferred_model = ?');
    params.push(patch.preferred_model);
  }
  if (patch.api_key_mode !== undefined) {
    assignments.push('api_key_mode = ?');
    params.push(normalizeApiKeyMode(patch.api_key_mode));
  }
  if (patch.allow_paid_tts !== undefined) {
    assignments.push('allow_paid_tts = ?');
    params.push(patch.allow_paid_tts ? 1 : 0);
  }
  if (patch.monthly_budget_eur !== undefined) {
    assignments.push('monthly_budget_eur = ?');
    params.push(Math.max(1, patch.monthly_budget_eur));
  }
  if (patch.hands_free_mode !== undefined) {
    assignments.push('hands_free_mode = ?');
    params.push(patch.hands_free_mode ? 1 : 0);
  }
  if (patch.speech_rate_manual_override !== undefined) {
    assignments.push('speech_rate_manual_override = ?');
    params.push(patch.speech_rate_manual_override ? 1 : 0);
  }
  if (patch.base_accent !== undefined) {
    assignments.push('base_accent = ?');
    params.push(patch.base_accent);
  }
  if (patch.uk_notes_enabled !== undefined) {
    assignments.push('uk_notes_enabled = ?');
    params.push(patch.uk_notes_enabled ? 1 : 0);
  }
  if (patch.correction_strictness !== undefined) {
    assignments.push('correction_strictness = ?');
    params.push(patch.correction_strictness);
  }
  if (patch.audio_first_mode !== undefined) {
    assignments.push('audio_first_mode = ?');
    params.push(patch.audio_first_mode ? 1 : 0);
  }
  if (patch.extra_tutor_instructions !== undefined) {
    assignments.push('extra_tutor_instructions = ?');
    params.push(
      patch.extra_tutor_instructions.trim().slice(0, MAX_EXTRA_INSTRUCTIONS_LENGTH)
    );
  }
  if (patch.avatar_enabled !== undefined) {
    assignments.push('avatar_enabled = ?');
    params.push(patch.avatar_enabled ? 1 : 0);
  }
  if (patch.avatar_style !== undefined) {
    assignments.push('avatar_style = ?');
    params.push(normalizeAvatarStyle(patch.avatar_style));
  }
  if (patch.app_theme !== undefined) {
    assignments.push('app_theme = ?');
    params.push(normalizeAppThemeId(patch.app_theme));
  }
  if (patch.learning_goal !== undefined) {
    assignments.push('learning_goal = ?');
    params.push(normalizeLearningGoal(patch.learning_goal));
  }
  if (patch.subtitles_enabled !== undefined) {
    assignments.push('subtitles_enabled = ?');
    params.push(patch.subtitles_enabled ? 1 : 0);
  }

  if (assignments.length === 0) {
    return getProfile(db);
  }

  const nowIso = new Date().toISOString();
  assignments.push('updated_at = ?');
  params.push(nowIso);

  await db.runAsync(
    `UPDATE user_profile SET ${assignments.join(', ')} WHERE id = 1`,
    params
  );
  return getProfile(db);
}

function toUtcDayStamp(isoString: string): number {
  const dateOnly = isoString.slice(0, 10);
  const parsed = Date.parse(`${dateOnly}T00:00:00.000Z`);
  return Number.isNaN(parsed) ? 0 : Math.floor(parsed / 86_400_000);
}

export async function addXpAndUpdateStreak(
  db: SqlDatabase,
  deltaXp: number,
  nowIso: string = new Date().toISOString()
): Promise<UserProfile> {
  const current = await getProfile(db);
  const safeDelta = Math.max(0, Math.round(deltaXp));

  let nextStreak = current.streak_days;
  if (!current.last_session_at) {
    nextStreak = 1;
  } else {
    const prevDay = toUtcDayStamp(current.last_session_at);
    const today = toUtcDayStamp(nowIso);
    const diffDays = today - prevDay;
    if (diffDays === 1) {
      nextStreak = current.streak_days + 1;
    } else if (diffDays > 1) {
      nextStreak = 1;
    } else if (nextStreak === 0) {
      nextStreak = 1;
    }
  }

  await db.runAsync(
    `UPDATE user_profile
     SET xp = xp + ?, streak_days = ?, last_session_at = ?, updated_at = ?
     WHERE id = 1`,
    [safeDelta, nextStreak, nowIso, nowIso]
  );

  return getProfile(db);
}
