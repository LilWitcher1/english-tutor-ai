import type { SqlDatabase } from './types';

export const SCHEMA_VERSION = 11;

export const INIT_PRAGMAS_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
`;

export const SCHEMA_V1_SQL = `
CREATE TABLE IF NOT EXISTS user_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  cefr_level TEXT NOT NULL DEFAULT 'A0'
    CHECK (cefr_level IN ('A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  current_unit_id TEXT REFERENCES curriculum_units(id),
  xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  streak_days INTEGER NOT NULL DEFAULT 0 CHECK (streak_days >= 0),
  speech_rate REAL NOT NULL DEFAULT 0.75
    CHECK (speech_rate >= 0.75 AND speech_rate <= 1.0),
  placement_completed INTEGER NOT NULL DEFAULT 0
    CHECK (placement_completed IN (0, 1)),
  last_session_at TEXT,
  tts_voice_id TEXT,
  preferred_model TEXT NOT NULL DEFAULT 'gemini-3.8-flash'
    CHECK (preferred_model IN ('gemini-3.8-flash', 'gemini-3.5-flash-lite')),
  monthly_budget_eur REAL NOT NULL DEFAULT 10.0 CHECK (monthly_budget_eur > 0),
  hands_free_mode INTEGER NOT NULL DEFAULT 0 CHECK (hands_free_mode IN (0, 1)),
  speech_rate_manual_override INTEGER NOT NULL DEFAULT 0
    CHECK (speech_rate_manual_override IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS curriculum_units (
  id TEXT PRIMARY KEY,
  cefr_level TEXT NOT NULL
    CHECK (cefr_level IN ('A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  order_index INTEGER NOT NULL UNIQUE CHECK (order_index >= 1),
  title TEXT NOT NULL,
  grammar_focus TEXT NOT NULL,
  vocabulary_target TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'locked'
    CHECK (status IN ('locked', 'in_progress', 'mastered')),
  mastery_score INTEGER NOT NULL DEFAULT 0
    CHECK (mastery_score >= 0 AND mastery_score <= 100),
  completed_at TEXT,
  phonetics_focus TEXT NOT NULL,
  speaking_scenario TEXT NOT NULL,
  mini_challenge_prompt TEXT NOT NULL,
  estimated_minutes INTEGER NOT NULL DEFAULT 15
);

CREATE TABLE IF NOT EXISTS mistake_bank (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_said TEXT NOT NULL,
  corrected TEXT NOT NULL,
  natural_native_version TEXT NOT NULL,
  explanation_es TEXT NOT NULL,
  category TEXT NOT NULL
    CHECK (category IN ('pronunciation', 'grammar', 'vocabulary')),
  times_seen INTEGER NOT NULL DEFAULT 1 CHECK (times_seen >= 1),
  next_review_date TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0 CHECK (resolved IN (0, 1)),
  unit_id TEXT REFERENCES curriculum_units(id),
  normalized_key TEXT NOT NULL UNIQUE,
  srs_interval_days INTEGER NOT NULL DEFAULT 1 CHECK (srs_interval_days >= 1),
  consecutive_correct INTEGER NOT NULL DEFAULT 0 CHECK (consecutive_correct >= 0),
  last_seen_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS session_summaries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  unit_id TEXT REFERENCES curriculum_units(id),
  cefr_level TEXT NOT NULL
    CHECK (cefr_level IN ('A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  summary_text TEXT NOT NULL,
  understood_well TEXT,
  pending_topics TEXT,
  turns_count INTEGER NOT NULL DEFAULT 0 CHECK (turns_count >= 0),
  duration_seconds INTEGER NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS api_usage_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  call_type TEXT NOT NULL
    CHECK (call_type IN (
      'tutor_greeting',
      'tutor_turn',
      'placement',
      'session_summary',
      'mistake_drill',
      'health_check'
    )),
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens INTEGER NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  thought_tokens INTEGER NOT NULL DEFAULT 0 CHECK (thought_tokens >= 0),
  audio_duration_ms INTEGER NOT NULL DEFAULT 0 CHECK (audio_duration_ms >= 0),
  estimated_cost_usd REAL NOT NULL DEFAULT 0 CHECK (estimated_cost_usd >= 0),
  estimated_cost_eur REAL NOT NULL DEFAULT 0 CHECK (estimated_cost_eur >= 0),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS active_session_turns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_uid TEXT NOT NULL,
  turn_index INTEGER NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'tutor')),
  text_content TEXT NOT NULL,
  tutor_es_hint TEXT,
  pronunciation_feedback TEXT,
  corrections_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_curriculum_status_order
  ON curriculum_units (status, order_index);

CREATE INDEX IF NOT EXISTS idx_mistakes_due
  ON mistake_bank (resolved, next_review_date, times_seen DESC);

CREATE INDEX IF NOT EXISTS idx_summaries_created
  ON session_summaries (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_usage_month
  ON api_usage_log (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_active_turns_session
  ON active_session_turns (session_uid, turn_index DESC);
`;

export const MIGRATION_V2_SQL = `
ALTER TABLE api_usage_log
  ADD COLUMN key_tier TEXT NOT NULL DEFAULT 'free'
  CHECK (key_tier IN ('free', 'paid'));

CREATE INDEX IF NOT EXISTS idx_usage_month_tier
  ON api_usage_log (created_at DESC, key_tier);
`;

export const MIGRATION_V3_SQL = `
CREATE TABLE user_profile_v3 (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  cefr_level TEXT NOT NULL DEFAULT 'A0'
    CHECK (cefr_level IN ('A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  current_unit_id TEXT REFERENCES curriculum_units(id),
  xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  streak_days INTEGER NOT NULL DEFAULT 0 CHECK (streak_days >= 0),
  speech_rate REAL NOT NULL DEFAULT 0.75
    CHECK (speech_rate >= 0.75 AND speech_rate <= 1.15),
  placement_completed INTEGER NOT NULL DEFAULT 0
    CHECK (placement_completed IN (0, 1)),
  last_session_at TEXT,
  tts_voice_id TEXT,
  preferred_model TEXT NOT NULL DEFAULT 'gemini-3.8-flash'
    CHECK (preferred_model IN ('gemini-3.8-flash', 'gemini-3.5-flash-lite')),
  monthly_budget_eur REAL NOT NULL DEFAULT 10.0 CHECK (monthly_budget_eur > 0),
  hands_free_mode INTEGER NOT NULL DEFAULT 0 CHECK (hands_free_mode IN (0, 1)),
  speech_rate_manual_override INTEGER NOT NULL DEFAULT 0
    CHECK (speech_rate_manual_override IN (0, 1)),
  base_accent TEXT NOT NULL DEFAULT 'en-US'
    CHECK (base_accent IN ('en-US', 'en-GB')),
  uk_notes_enabled INTEGER NOT NULL DEFAULT 1
    CHECK (uk_notes_enabled IN (0, 1)),
  correction_strictness TEXT NOT NULL DEFAULT 'balanced'
    CHECK (correction_strictness IN ('gentle', 'balanced', 'strict')),
  audio_first_mode INTEGER NOT NULL DEFAULT 1
    CHECK (audio_first_mode IN (0, 1)),
  extra_tutor_instructions TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO user_profile_v3 (
  id, cefr_level, current_unit_id, xp, streak_days, speech_rate,
  placement_completed, last_session_at, tts_voice_id, preferred_model,
  monthly_budget_eur, hands_free_mode, speech_rate_manual_override,
  base_accent, uk_notes_enabled, correction_strictness, audio_first_mode,
  extra_tutor_instructions, created_at, updated_at
)
SELECT
  id, cefr_level, current_unit_id, xp, streak_days, speech_rate,
  placement_completed, last_session_at, tts_voice_id, preferred_model,
  monthly_budget_eur, hands_free_mode, speech_rate_manual_override,
  'en-US', 1, 'balanced', 1, '', created_at, updated_at
FROM user_profile;

DROP TABLE user_profile;
ALTER TABLE user_profile_v3 RENAME TO user_profile;
`;

export const MIGRATION_V4_USER_PROFILE_SQL = `
ALTER TABLE user_profile
  ADD COLUMN tts_engine TEXT NOT NULL DEFAULT 'gemini_tts'
  CHECK (tts_engine IN ('gemini_tts', 'local_speech'));

ALTER TABLE user_profile
  ADD COLUMN gemini_tts_voice TEXT NOT NULL DEFAULT 'Kore';
`;

export const MIGRATION_V4_USAGE_LOG_SQL = `
CREATE TABLE api_usage_log_v4 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  call_type TEXT NOT NULL
    CHECK (call_type IN (
      'tutor_greeting',
      'tutor_turn',
      'placement',
      'session_summary',
      'mistake_drill',
      'health_check',
      'tts'
    )),
  model TEXT NOT NULL,
  key_tier TEXT NOT NULL DEFAULT 'free'
    CHECK (key_tier IN ('free', 'paid')),
  input_tokens INTEGER NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens INTEGER NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  thought_tokens INTEGER NOT NULL DEFAULT 0 CHECK (thought_tokens >= 0),
  audio_duration_ms INTEGER NOT NULL DEFAULT 0 CHECK (audio_duration_ms >= 0),
  estimated_cost_usd REAL NOT NULL DEFAULT 0 CHECK (estimated_cost_usd >= 0),
  estimated_cost_eur REAL NOT NULL DEFAULT 0 CHECK (estimated_cost_eur >= 0),
  created_at TEXT NOT NULL
);

INSERT INTO api_usage_log_v4 (
  id, call_type, model, key_tier, input_tokens, output_tokens, thought_tokens,
  audio_duration_ms, estimated_cost_usd, estimated_cost_eur, created_at
)
SELECT
  id, call_type, model, key_tier, input_tokens, output_tokens, thought_tokens,
  audio_duration_ms, estimated_cost_usd, estimated_cost_eur, created_at
FROM api_usage_log;

DROP TABLE api_usage_log;
ALTER TABLE api_usage_log_v4 RENAME TO api_usage_log;

CREATE INDEX IF NOT EXISTS idx_usage_month
  ON api_usage_log (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_usage_month_tier
  ON api_usage_log (created_at DESC, key_tier);
`;

export async function applyMigrations(db: SqlDatabase): Promise<void> {
  await db.execAsync(INIT_PRAGMAS_SQL);
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const row = await db.getFirstAsync<{ current_version: number | null }>(
    'SELECT COALESCE(MAX(version), 0) AS current_version FROM schema_migrations'
  );
  const currentVersion = row?.current_version ?? 0;
  const nowIso = new Date().toISOString();

  if (currentVersion < 1) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(SCHEMA_V1_SQL);
      await db.runAsync(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)',
        [1, nowIso]
      );
    });
  }

  if (currentVersion < 2) {
    await db.withTransactionAsync(async () => {
      const columns = await db.getAllAsync<{ name: string }>(
        'PRAGMA table_info(api_usage_log)'
      );
      const hasKeyTier = columns.some((col) => col.name === 'key_tier');
      if (!hasKeyTier) {
        await db.execAsync(MIGRATION_V2_SQL);
      }
      await db.runAsync(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)',
        [2, nowIso]
      );
    });
  }

  if (currentVersion < 3) {
    await db.withTransactionAsync(async () => {
      const columns = await db.getAllAsync<{ name: string }>(
        'PRAGMA table_info(user_profile)'
      );
      const hasBaseAccent = columns.some((col) => col.name === 'base_accent');
      if (!hasBaseAccent) {
        await db.execAsync(MIGRATION_V3_SQL);
      }
      await db.runAsync(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)',
        [3, nowIso]
      );
    });
  }

  if (currentVersion < 4) {
    await db.withTransactionAsync(async () => {
      const profileColumns = await db.getAllAsync<{ name: string }>(
        'PRAGMA table_info(user_profile)'
      );
      const hasTtsEngine = profileColumns.some(
        (col) => col.name === 'tts_engine'
      );
      const hasGeminiVoice = profileColumns.some(
        (col) => col.name === 'gemini_tts_voice'
      );

      if (!hasTtsEngine) {
        await db.execAsync(
          "ALTER TABLE user_profile ADD COLUMN tts_engine TEXT NOT NULL DEFAULT 'local_speech' CHECK (tts_engine IN ('gemini_tts', 'local_speech'));"
        );
      }
      if (!hasGeminiVoice) {
        await db.execAsync(
          "ALTER TABLE user_profile ADD COLUMN gemini_tts_voice TEXT NOT NULL DEFAULT 'Kore';"
        );
      }

      const usageTable = await db.getFirstAsync<{ sql: string | null }>(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'api_usage_log'"
      );
      if (!usageTable?.sql?.includes("'tts'")) {
        await db.execAsync(MIGRATION_V4_USAGE_LOG_SQL);
      }

      await db.runAsync(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)',
        [4, nowIso]
      );
    });
  }

  if (currentVersion < 5) {
    await db.withTransactionAsync(async () => {
      const profileColumns = await db.getAllAsync<{ name: string }>(
        'PRAGMA table_info(user_profile)'
      );
      const hasAvatarEnabled = profileColumns.some(
        (col) => col.name === 'avatar_enabled'
      );
      const hasAvatarStyle = profileColumns.some(
        (col) => col.name === 'avatar_style'
      );

      if (!hasAvatarEnabled) {
        await db.execAsync(
          'ALTER TABLE user_profile ADD COLUMN avatar_enabled INTEGER NOT NULL DEFAULT 1 CHECK (avatar_enabled IN (0, 1));'
        );
      }
      if (!hasAvatarStyle) {
        await db.execAsync(
          "ALTER TABLE user_profile ADD COLUMN avatar_style TEXT NOT NULL DEFAULT 'alex' CHECK (avatar_style IN ('alex', 'maya', 'nova'));"
        );
      }

      await db.runAsync(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)',
        [5, nowIso]
      );
    });
  }

  if (currentVersion < 6) {
    await db.withTransactionAsync(async () => {
      const profileColumns = await db.getAllAsync<{ name: string }>(
        'PRAGMA table_info(user_profile)'
      );
      const hasApiKeyMode = profileColumns.some(
        (col) => col.name === 'api_key_mode'
      );
      const hasAllowPaidTts = profileColumns.some(
        (col) => col.name === 'allow_paid_tts'
      );

      if (!hasApiKeyMode) {
        await db.execAsync(
          "ALTER TABLE user_profile ADD COLUMN api_key_mode TEXT NOT NULL DEFAULT 'free_first' CHECK (api_key_mode IN ('free_first', 'paid_only', 'free_only'));"
        );
      }
      if (!hasAllowPaidTts) {
        await db.execAsync(
          'ALTER TABLE user_profile ADD COLUMN allow_paid_tts INTEGER NOT NULL DEFAULT 0 CHECK (allow_paid_tts IN (0, 1));'
        );
      }

      // Switch existing installs to instant 0 EUR local Android/BookFusion TTS by default
      await db.runAsync(
        "UPDATE user_profile SET tts_engine = 'local_speech' WHERE id = 1"
      );

      await db.runAsync(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)',
        [6, nowIso]
      );
    });
  }

  if (currentVersion < 7) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS chat_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          day_key TEXT NOT NULL,
          session_uid TEXT NOT NULL,
          unit_id TEXT REFERENCES curriculum_units(id),
          role TEXT NOT NULL CHECK (role IN ('user', 'tutor')),
          text_en TEXT NOT NULL,
          text_es_hint TEXT,
          corrections_json TEXT,
          pronunciation_tip TEXT,
          uk_difference TEXT,
          connected_speech_tip TEXT,
          turn_8_mini_summary TEXT,
          session_chunks_json TEXT,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_chat_history_day_created
          ON chat_history (day_key DESC, id ASC);
      `);

      await db.runAsync(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)',
        [7, nowIso]
      );
    });
  }

  if (currentVersion < 8) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS roleplay_sessions (
          scenario_id TEXT PRIMARY KEY,
          messages_json TEXT NOT NULL,
          turn_number INTEGER NOT NULL DEFAULT 1 CHECK (turn_number >= 1),
          progress_pct INTEGER NOT NULL DEFAULT 0 CHECK (progress_pct >= 0 AND progress_pct <= 100),
          completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
          completed_feedback TEXT,
          xp_awarded_total INTEGER NOT NULL DEFAULT 0 CHECK (xp_awarded_total >= 0),
          updated_at TEXT NOT NULL
        );
      `);

      await db.runAsync(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)',
        [8, nowIso]
      );
    });
  }

  if (currentVersion < 9) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS story_progress (
          story_id TEXT PRIMARY KEY,
          current_step INTEGER NOT NULL DEFAULT 0 CHECK (current_step >= 0),
          completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
          correct_answers INTEGER NOT NULL DEFAULT 0 CHECK (correct_answers >= 0),
          total_questions INTEGER NOT NULL DEFAULT 0 CHECK (total_questions >= 0),
          xp_awarded INTEGER NOT NULL DEFAULT 0 CHECK (xp_awarded >= 0),
          updated_at TEXT NOT NULL
        );
      `);

      await db.runAsync(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)',
        [9, nowIso]
      );
    });
  }

  if (currentVersion < 10) {
    await db.withTransactionAsync(async () => {
      const profileColumns = await db.getAllAsync<{ name: string }>(
        'PRAGMA table_info(user_profile)'
      );
      const hasAppTheme = profileColumns.some(
        (col) => col.name === 'app_theme'
      );

      if (!hasAppTheme) {
        await db.execAsync(
          "ALTER TABLE user_profile ADD COLUMN app_theme TEXT NOT NULL DEFAULT 'oscuro' CHECK (app_theme IN ('oscuro', 'claro', 'claro_calido', 'azul', 'classic_old'));"
        );
      }

      await db.runAsync(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)',
        [10, nowIso]
      );
    });
  }

  if (currentVersion < 11) {
    await db.withTransactionAsync(async () => {
      const profileColumns = await db.getAllAsync<{ name: string }>(
        'PRAGMA table_info(user_profile)'
      );
      const hasLearningGoal = profileColumns.some(
        (col) => col.name === 'learning_goal'
      );
      const hasSubtitlesEnabled = profileColumns.some(
        (col) => col.name === 'subtitles_enabled'
      );

      if (!hasLearningGoal) {
        await db.execAsync(
          "ALTER TABLE user_profile ADD COLUMN learning_goal TEXT NOT NULL DEFAULT 'daily_conversation' CHECK (learning_goal IN ('daily_conversation', 'travel', 'job_interviews', 'professional', 'exams', 'general'));"
        );
      }
      if (!hasSubtitlesEnabled) {
        await db.execAsync(
          'ALTER TABLE user_profile ADD COLUMN subtitles_enabled INTEGER NOT NULL DEFAULT 1 CHECK (subtitles_enabled IN (0, 1));'
        );
      }

      const summaryColumns = await db.getAllAsync<{ name: string }>(
        'PRAGMA table_info(session_summaries)'
      );
      const hasActionableJson = summaryColumns.some(
        (col) => col.name === 'actionable_json'
      );
      if (!hasActionableJson) {
        await db.execAsync(
          'ALTER TABLE session_summaries ADD COLUMN actionable_json TEXT;'
        );
      }

      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS daily_plan_progress (
          day_key TEXT NOT NULL,
          step_id TEXT NOT NULL,
          completed_at TEXT NOT NULL,
          PRIMARY KEY (day_key, step_id)
        );

        CREATE TABLE IF NOT EXISTS pronunciation_practice_log (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          mistake_id INTEGER REFERENCES mistake_bank(id) ON DELETE SET NULL,
          unit_id TEXT REFERENCES curriculum_units(id) ON DELETE SET NULL,
          target_text TEXT NOT NULL,
          pattern_label_es TEXT NOT NULL,
          passed INTEGER NOT NULL DEFAULT 0 CHECK (passed IN (0, 1)),
          used_ai_eval INTEGER NOT NULL DEFAULT 0 CHECK (used_ai_eval IN (0, 1)),
          feedback_es TEXT,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_pron_log_created
          ON pronunciation_practice_log (created_at DESC);

        CREATE TABLE IF NOT EXISTS custom_roleplays (
          id TEXT PRIMARY KEY,
          scenario_json TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);

      await db.runAsync(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)',
        [11, nowIso]
      );
    });
  }
}
