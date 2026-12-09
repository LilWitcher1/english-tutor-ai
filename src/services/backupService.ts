import { z } from 'zod';
import { SCHEMA_VERSION } from '../db/schema';
import type { SqlDatabase } from '../db/types';
import {
  API_KEY_MODES,
  AVATAR_STYLES,
  CEFR_LEVELS,
  LEARNING_GOALS,
} from '../domain/types';
import { normalizeAppThemeId } from '../theme/themes';

export const BACKUP_FORMAT_ID = 'english_tutor_sqlite_backup' as const;

const BackupProfileRowZod = z.object({
  id: z.literal(1).default(1),
  cefr_level: z.enum(CEFR_LEVELS),
  current_unit_id: z.string().nullable(),
  xp: z.number().int().min(0),
  streak_days: z.number().int().min(0),
  speech_rate: z.number().min(0.75).max(1.15),
  placement_completed: z.union([z.number().int().min(0).max(1), z.boolean()]),
  last_session_at: z.string().nullable(),
  tts_voice_id: z.string().nullable(),
  tts_engine: z.enum(['gemini_tts', 'local_speech']).optional().default('local_speech'),
  gemini_tts_voice: z.string().min(1).optional().default('Kore'),
  preferred_model: z.enum(['gemini-3.8-flash', 'gemini-3.5-flash-lite']),
  api_key_mode: z.enum(API_KEY_MODES).optional().default('free_first'),
  allow_paid_tts: z
    .union([z.number().int().min(0).max(1), z.boolean()])
    .optional()
    .default(0),
  monthly_budget_eur: z.number().positive(),
  hands_free_mode: z.union([z.number().int().min(0).max(1), z.boolean()]),
  speech_rate_manual_override: z.union([
    z.number().int().min(0).max(1),
    z.boolean(),
  ]),
  base_accent: z.enum(['en-US', 'en-GB']).optional().default('en-US'),
  uk_notes_enabled: z
    .union([z.number().int().min(0).max(1), z.boolean()])
    .optional()
    .default(1),
  correction_strictness: z
    .enum(['gentle', 'balanced', 'strict'])
    .optional()
    .default('balanced'),
  audio_first_mode: z
    .union([z.number().int().min(0).max(1), z.boolean()])
    .optional()
    .default(1),
  extra_tutor_instructions: z.string().optional().default(''),
  avatar_enabled: z
    .union([z.number().int().min(0).max(1), z.boolean()])
    .optional()
    .default(1),
  avatar_style: z.enum(AVATAR_STYLES).optional().default('alex'),
  app_theme: z
    .string()
    .optional()
    .transform((v) => normalizeAppThemeId(v)),
  learning_goal: z.enum(LEARNING_GOALS).optional().default('daily_conversation'),
  subtitles_enabled: z
    .union([z.number().int().min(0).max(1), z.boolean()])
    .optional()
    .default(1),
  created_at: z.string(),
  updated_at: z.string(),
});

const BackupUnitRowZod = z.object({
  id: z.string().min(1),
  cefr_level: z.enum(CEFR_LEVELS),
  order_index: z.number().int().min(1),
  title: z.string().min(1),
  grammar_focus: z.string(),
  vocabulary_target: z.union([z.string(), z.array(z.string())]),
  status: z.enum(['locked', 'in_progress', 'mastered']),
  mastery_score: z.number().int().min(0).max(100),
  completed_at: z.string().nullable(),
  phonetics_focus: z.string(),
  speaking_scenario: z.string(),
  mini_challenge_prompt: z.string(),
  estimated_minutes: z.number().int().positive(),
});

const BackupMistakeRowZod = z.object({
  id: z.number().int().positive(),
  user_said: z.string(),
  corrected: z.string(),
  natural_native_version: z.string(),
  explanation_es: z.string(),
  category: z.enum(['pronunciation', 'grammar', 'vocabulary']),
  times_seen: z.number().int().min(1),
  next_review_date: z.string(),
  resolved: z.union([z.number().int().min(0).max(1), z.boolean()]),
  unit_id: z.string().nullable(),
  normalized_key: z.string().min(1),
  srs_interval_days: z.number().int().min(1),
  consecutive_correct: z.number().int().min(0),
  last_seen_at: z.string(),
  created_at: z.string(),
});

const BackupSummaryRowZod = z.object({
  id: z.number().int().positive(),
  unit_id: z.string().nullable(),
  cefr_level: z.enum(CEFR_LEVELS),
  summary_text: z.string(),
  understood_well: z.string().nullable(),
  pending_topics: z.string().nullable(),
  actionable_json: z.string().nullable().optional().default(null),
  turns_count: z.number().int().min(0),
  duration_seconds: z.number().int().min(0),
  created_at: z.string(),
});

const BackupUsageRowZod = z.object({
  id: z.number().int().positive(),
  call_type: z.enum([
    'tutor_greeting',
    'tutor_turn',
    'placement',
    'session_summary',
    'mistake_drill',
    'health_check',
    'tts',
  ]),
  model: z.string().min(1),
  key_tier: z.enum(['free', 'paid']).optional().default('free'),
  input_tokens: z.number().int().min(0),
  output_tokens: z.number().int().min(0),
  thought_tokens: z.number().int().min(0),
  audio_duration_ms: z.number().int().min(0),
  estimated_cost_usd: z.number().min(0),
  estimated_cost_eur: z.number().min(0),
  created_at: z.string(),
});

const BackupChatHistoryRowZod = z.object({
  id: z.number().int().positive(),
  day_key: z.string().min(1),
  session_uid: z.string().min(1),
  unit_id: z.string().nullable(),
  role: z.enum(['user', 'tutor']),
  text_en: z.string(),
  text_es_hint: z.string().nullable().optional().default(null),
  corrections_json: z.string().nullable().optional().default(null),
  pronunciation_tip: z.string().nullable().optional().default(null),
  uk_difference: z.string().nullable().optional().default(null),
  connected_speech_tip: z.string().nullable().optional().default(null),
  turn_8_mini_summary: z.string().nullable().optional().default(null),
  session_chunks_json: z.string().nullable().optional().default(null),
  created_at: z.string(),
});

const BackupRoleplaySessionRowZod = z.object({
  scenario_id: z.string().min(1),
  messages_json: z.string(),
  turn_number: z.number().int().min(1),
  progress_pct: z.number().int().min(0).max(100),
  completed: z.union([z.number().int().min(0).max(1), z.boolean()]),
  completed_feedback: z.string().nullable().optional().default(null),
  xp_awarded_total: z.number().int().min(0).optional().default(0),
  updated_at: z.string(),
});

const BackupStoryProgressRowZod = z.object({
  story_id: z.string().min(1),
  current_step: z.number().int().min(0),
  completed: z.union([z.number().int().min(0).max(1), z.boolean()]),
  correct_answers: z.number().int().min(0),
  total_questions: z.number().int().min(0),
  xp_awarded: z.number().int().min(0).optional().default(0),
  updated_at: z.string(),
});

const BackupDailyPlanProgressRowZod = z.object({
  day_key: z.string().min(1),
  step_id: z.string().min(1),
  completed_at: z.string(),
});

const BackupPronunciationLogRowZod = z.object({
  id: z.number().int().positive(),
  mistake_id: z.number().int().positive().nullable().optional().default(null),
  unit_id: z.string().nullable().optional().default(null),
  target_text: z.string(),
  pattern_label_es: z.string(),
  passed: z.union([z.number().int().min(0).max(1), z.boolean()]),
  used_ai_eval: z.union([z.number().int().min(0).max(1), z.boolean()]),
  feedback_es: z.string().nullable().optional().default(null),
  created_at: z.string(),
});

const BackupCustomRoleplayRowZod = z.object({
  id: z.string().min(1),
  scenario_json: z.string().min(2),
  created_at: z.string(),
  updated_at: z.string(),
});

export const BackupSnapshotZodSchema = z.object({
  format: z.literal(BACKUP_FORMAT_ID),
  schema_version: z.number().int().min(1),
  exported_at: z.string().min(1),
  tables: z.object({
    user_profile: z.array(BackupProfileRowZod).min(1),
    curriculum_units: z.array(BackupUnitRowZod).min(1),
    mistake_bank: z.array(BackupMistakeRowZod),
    session_summaries: z.array(BackupSummaryRowZod),
    api_usage_log: z.array(BackupUsageRowZod),
    chat_history: z.array(BackupChatHistoryRowZod).optional().default([]),
    roleplay_sessions: z
      .array(BackupRoleplaySessionRowZod)
      .optional()
      .default([]),
    story_progress: z
      .array(BackupStoryProgressRowZod)
      .optional()
      .default([]),
    daily_plan_progress: z
      .array(BackupDailyPlanProgressRowZod)
      .optional()
      .default([]),
    pronunciation_practice_log: z
      .array(BackupPronunciationLogRowZod)
      .optional()
      .default([]),
    custom_roleplays: z
      .array(BackupCustomRoleplayRowZod)
      .optional()
      .default([]),
  }),
});

export type BackupSnapshot = z.infer<typeof BackupSnapshotZodSchema>;

export interface BackupTableCounts {
  units: number;
  mistakes: number;
  summaries: number;
  usageLogs: number;
}

function toIntFlag(val: number | boolean | undefined, fallback: 0 | 1): 0 | 1 {
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (val === 0 || val === 1) return val;
  return fallback;
}

function isReactNativeRuntime(): boolean {
  return (
    typeof navigator !== 'undefined' && navigator.product === 'ReactNative'
  );
}

export async function exportDatabaseBackup(db: SqlDatabase): Promise<{
  json: string;
  snapshot: BackupSnapshot;
  counts: BackupTableCounts;
}> {
  const [
    userProfileRows,
    curriculumRows,
    mistakeRows,
    summaryRows,
    usageRows,
    chatHistoryRows,
    roleplaySessionRows,
    storyProgressRows,
    dailyPlanRows,
    pronunciationLogRows,
    customRoleplayRows,
  ] = await Promise.all([
    db.getAllAsync<Record<string, unknown>>('SELECT * FROM user_profile WHERE id = 1'),
    db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM curriculum_units ORDER BY order_index ASC'
    ),
    db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM mistake_bank ORDER BY id ASC'
    ),
    db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM session_summaries ORDER BY id ASC'
    ),
    db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM api_usage_log ORDER BY id ASC'
    ),
    db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM chat_history ORDER BY id ASC'
    ),
    db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM roleplay_sessions ORDER BY updated_at DESC'
    ),
    db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM story_progress ORDER BY updated_at DESC'
    ),
    db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM daily_plan_progress ORDER BY day_key DESC, step_id ASC'
    ),
    db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM pronunciation_practice_log ORDER BY id ASC'
    ),
    db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM custom_roleplays ORDER BY updated_at DESC'
    ),
  ]);

  const rawSnapshot = {
    format: BACKUP_FORMAT_ID,
    schema_version: SCHEMA_VERSION,
    exported_at: new Date().toISOString(),
    tables: {
      user_profile: userProfileRows,
      curriculum_units: curriculumRows,
      mistake_bank: mistakeRows,
      session_summaries: summaryRows,
      api_usage_log: usageRows,
      chat_history: chatHistoryRows,
      roleplay_sessions: roleplaySessionRows,
      story_progress: storyProgressRows,
      daily_plan_progress: dailyPlanRows,
      pronunciation_practice_log: pronunciationLogRows,
      custom_roleplays: customRoleplayRows,
    },
  };

  const snapshot = BackupSnapshotZodSchema.parse(rawSnapshot);
  const counts: BackupTableCounts = {
    units: snapshot.tables.curriculum_units.length,
    mistakes: snapshot.tables.mistake_bank.length,
    summaries: snapshot.tables.session_summaries.length,
    usageLogs: snapshot.tables.api_usage_log.length,
  };

  return {
    json: JSON.stringify(snapshot, null, 2),
    snapshot,
    counts,
  };
}

export async function importDatabaseBackup(
  db: SqlDatabase,
  rawJson: string
): Promise<BackupTableCounts> {
  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawJson);
  } catch {
    throw new Error('El archivo no contiene JSON válido.');
  }

  const parsedResult = BackupSnapshotZodSchema.safeParse(parsedRaw);
  if (!parsedResult.success) {
    throw new Error(
      'El archivo de copia de seguridad no coincide con el formato válido de English Tutor AI.'
    );
  }

  const snapshot = parsedResult.data;
  const unitIds = new Set(snapshot.tables.curriculum_units.map((u) => u.id));

  await db.withTransactionAsync(async () => {
    // Delete in strict FK child-to-parent order
    await db.execAsync(`
      DELETE FROM pronunciation_practice_log;
      DELETE FROM daily_plan_progress;
      DELETE FROM custom_roleplays;
      DELETE FROM story_progress;
      DELETE FROM roleplay_sessions;
      DELETE FROM chat_history;
      DELETE FROM active_session_turns;
      DELETE FROM api_usage_log;
      DELETE FROM session_summaries;
      DELETE FROM mistake_bank;
      DELETE FROM user_profile;
      DELETE FROM curriculum_units;
    `);

    for (const unit of snapshot.tables.curriculum_units) {
      const vocabJson =
        typeof unit.vocabulary_target === 'string'
          ? unit.vocabulary_target
          : JSON.stringify(unit.vocabulary_target);

      await db.runAsync(
        `INSERT INTO curriculum_units (
          id, cefr_level, order_index, title, grammar_focus, vocabulary_target,
          status, mastery_score, completed_at, phonetics_focus,
          speaking_scenario, mini_challenge_prompt, estimated_minutes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          unit.id,
          unit.cefr_level,
          unit.order_index,
          unit.title,
          unit.grammar_focus,
          vocabJson,
          unit.status,
          unit.mastery_score,
          unit.completed_at,
          unit.phonetics_focus,
          unit.speaking_scenario,
          unit.mini_challenge_prompt,
          unit.estimated_minutes,
        ]
      );
    }

    const p = snapshot.tables.user_profile[0];
    const safeCurrentUnitId =
      p.current_unit_id && unitIds.has(p.current_unit_id)
        ? p.current_unit_id
        : snapshot.tables.curriculum_units[0]?.id ?? null;

    await db.runAsync(
      `INSERT INTO user_profile (
        id, cefr_level, current_unit_id, xp, streak_days, speech_rate,
        placement_completed, last_session_at, tts_voice_id, tts_engine,
        gemini_tts_voice, preferred_model, api_key_mode, allow_paid_tts,
        monthly_budget_eur, hands_free_mode,
        speech_rate_manual_override, base_accent, uk_notes_enabled,
        correction_strictness, audio_first_mode, extra_tutor_instructions,
        avatar_enabled, avatar_style, app_theme, learning_goal,
        subtitles_enabled, created_at, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        p.cefr_level,
        safeCurrentUnitId,
        p.xp,
        p.streak_days,
        p.speech_rate,
        toIntFlag(p.placement_completed, 0),
        p.last_session_at,
        p.tts_voice_id,
        p.tts_engine ?? 'local_speech',
        p.gemini_tts_voice ?? 'Kore',
        p.preferred_model,
        p.api_key_mode ?? 'free_first',
        toIntFlag(p.allow_paid_tts, 0),
        p.monthly_budget_eur,
        toIntFlag(p.hands_free_mode, 0),
        toIntFlag(p.speech_rate_manual_override, 0),
        p.base_accent ?? 'en-US',
        toIntFlag(p.uk_notes_enabled, 1),
        p.correction_strictness ?? 'balanced',
        toIntFlag(p.audio_first_mode, 1),
        p.extra_tutor_instructions ?? '',
        toIntFlag(p.avatar_enabled, 1),
        p.avatar_style ?? 'alex',
        p.app_theme ?? 'oscuro',
        p.learning_goal ?? 'daily_conversation',
        toIntFlag(p.subtitles_enabled, 1),
        p.created_at,
        p.updated_at,
      ]
    );

    for (const m of snapshot.tables.mistake_bank) {
      const safeUnitId = m.unit_id && unitIds.has(m.unit_id) ? m.unit_id : null;
      await db.runAsync(
        `INSERT INTO mistake_bank (
          id, user_said, corrected, natural_native_version, explanation_es,
          category, times_seen, next_review_date, resolved, unit_id,
          normalized_key, srs_interval_days, consecutive_correct,
          last_seen_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          m.id,
          m.user_said,
          m.corrected,
          m.natural_native_version,
          m.explanation_es,
          m.category,
          m.times_seen,
          m.next_review_date,
          toIntFlag(m.resolved, 0),
          safeUnitId,
          m.normalized_key,
          m.srs_interval_days,
          m.consecutive_correct,
          m.last_seen_at,
          m.created_at,
        ]
      );
    }

    const mistakeIds = new Set(snapshot.tables.mistake_bank.map((m) => m.id));

    for (const s of snapshot.tables.session_summaries) {
      const safeUnitId = s.unit_id && unitIds.has(s.unit_id) ? s.unit_id : null;
      await db.runAsync(
        `INSERT INTO session_summaries (
          id, unit_id, cefr_level, summary_text, understood_well,
          pending_topics, actionable_json, turns_count, duration_seconds, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          s.id,
          safeUnitId,
          s.cefr_level,
          s.summary_text,
          s.understood_well,
          s.pending_topics,
          s.actionable_json ?? null,
          s.turns_count,
          s.duration_seconds,
          s.created_at,
        ]
      );
    }

    for (const u of snapshot.tables.api_usage_log) {
      await db.runAsync(
        `INSERT INTO api_usage_log (
          id, call_type, model, key_tier, input_tokens, output_tokens,
          thought_tokens, audio_duration_ms, estimated_cost_usd,
          estimated_cost_eur, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          u.id,
          u.call_type,
          u.model,
          u.key_tier ?? 'free',
          u.input_tokens,
          u.output_tokens,
          u.thought_tokens,
          u.audio_duration_ms,
          u.estimated_cost_usd,
          u.estimated_cost_eur,
          u.created_at,
        ]
      );
    }

    for (const h of snapshot.tables.chat_history) {
      const safeUnitId = h.unit_id && unitIds.has(h.unit_id) ? h.unit_id : null;
      await db.runAsync(
        `INSERT INTO chat_history (
          id, day_key, session_uid, unit_id, role, text_en, text_es_hint,
          corrections_json, pronunciation_tip, uk_difference,
          connected_speech_tip, turn_8_mini_summary, session_chunks_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          h.id,
          h.day_key,
          h.session_uid,
          safeUnitId,
          h.role,
          h.text_en,
          h.text_es_hint ?? null,
          h.corrections_json ?? null,
          h.pronunciation_tip ?? null,
          h.uk_difference ?? null,
          h.connected_speech_tip ?? null,
          h.turn_8_mini_summary ?? null,
          h.session_chunks_json ?? null,
          h.created_at,
        ]
      );
    }

    for (const r of snapshot.tables.roleplay_sessions) {
      await db.runAsync(
        `INSERT INTO roleplay_sessions (
          scenario_id, messages_json, turn_number, progress_pct, completed,
          completed_feedback, xp_awarded_total, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          r.scenario_id,
          r.messages_json,
          r.turn_number,
          r.progress_pct,
          toIntFlag(r.completed, 0),
          r.completed_feedback ?? null,
          r.xp_awarded_total ?? 0,
          r.updated_at,
        ]
      );
    }

    for (const st of snapshot.tables.story_progress) {
      await db.runAsync(
        `INSERT INTO story_progress (
          story_id, current_step, completed, correct_answers, total_questions,
          xp_awarded, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          st.story_id,
          st.current_step,
          toIntFlag(st.completed, 0),
          st.correct_answers,
          st.total_questions,
          st.xp_awarded ?? 0,
          st.updated_at,
        ]
      );
    }

    for (const dp of snapshot.tables.daily_plan_progress) {
      await db.runAsync(
        `INSERT INTO daily_plan_progress (day_key, step_id, completed_at)
         VALUES (?, ?, ?)`,
        [dp.day_key, dp.step_id, dp.completed_at]
      );
    }

    for (const pr of snapshot.tables.pronunciation_practice_log) {
      const safeMistakeId =
        pr.mistake_id && mistakeIds.has(pr.mistake_id) ? pr.mistake_id : null;
      const safeUnitId = pr.unit_id && unitIds.has(pr.unit_id) ? pr.unit_id : null;
      await db.runAsync(
        `INSERT INTO pronunciation_practice_log (
          id, mistake_id, unit_id, target_text, pattern_label_es,
          passed, used_ai_eval, feedback_es, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          pr.id,
          safeMistakeId,
          safeUnitId,
          pr.target_text,
          pr.pattern_label_es,
          toIntFlag(pr.passed, 0),
          toIntFlag(pr.used_ai_eval, 0),
          pr.feedback_es ?? null,
          pr.created_at,
        ]
      );
    }

    for (const cr of snapshot.tables.custom_roleplays) {
      await db.runAsync(
        `INSERT INTO custom_roleplays (id, scenario_json, created_at, updated_at)
         VALUES (?, ?, ?, ?)`,
        [cr.id, cr.scenario_json, cr.created_at, cr.updated_at]
      );
    }
  });

  return {
    units: snapshot.tables.curriculum_units.length,
    mistakes: snapshot.tables.mistake_bank.length,
    summaries: snapshot.tables.session_summaries.length,
    usageLogs: snapshot.tables.api_usage_log.length,
  };
}

function makeBackupFilename(): string {
  const stamp = new Date()
    .toISOString()
    .replace(/[:.]/g, '-')
    .slice(0, 19);
  return `english-tutor-backup-${stamp}.json`;
}

export async function exportBackupToAndroidFile(
  db: SqlDatabase,
  options?: { pickFolder?: boolean; openShareSheet?: boolean }
): Promise<{
  filename: string;
  fileUri: string;
  json: string;
  counts: BackupTableCounts;
}> {
  if (!isReactNativeRuntime()) {
    throw new Error('Exportación de archivo solo disponible en Android.');
  }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fsMod = require('expo-file-system') as typeof import('expo-file-system');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const rnMod = require('react-native') as typeof import('react-native');

  const { json, counts } = await exportDatabaseBackup(db);
  const filename = makeBackupFilename();
  let fileUri: string;

  if (options?.pickFolder) {
    const dir = await fsMod.Directory.pickDirectoryAsync();
    const outFile = dir.createFile(filename, 'application/json');
    await outFile.write(json);
    fileUri = outFile.uri;
  } else {
    const docFile = new fsMod.File(fsMod.Paths.document, filename);
    docFile.create({ overwrite: true, intermediates: true });
    await docFile.write(json);
    fileUri = docFile.uri;

    if (options?.openShareSheet !== false) {
      try {
        await rnMod.Share.share({
          title: filename,
          message: json,
        });
      } catch {
        // Share sheet dismissal is non-fatal; file is saved in Documents
      }
    }
  }

  return { filename, fileUri, json, counts };
}

export async function importBackupFromAndroidFilePicker(
  db: SqlDatabase
): Promise<BackupTableCounts | null> {
  if (!isReactNativeRuntime()) {
    throw new Error('Selector de archivo solo disponible en Android.');
  }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fsMod = require('expo-file-system') as typeof import('expo-file-system');
  const picked = await fsMod.File.pickFileAsync({
    mimeTypes: ['application/json', 'text/plain', '*/*'],
  });

  if (picked.canceled || !picked.result) {
    return null;
  }

  const rawText = await picked.result.text();
  return importDatabaseBackup(db, rawText);
}
