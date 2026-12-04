import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import {
  appendChatHistoryEntry,
  getChatHistoryByDay,
  getLocalDayKey,
  getTodayChatHistory,
  listChatHistoryDays,
  parseHistoryChunks,
  parseHistoryCorrections,
} from '../db/repositories/chatHistoryRepo';
import { getProfile } from '../db/repositories/profileRepo';
import {
  appendActiveTurn,
  countActiveTurns,
  getLatestSessionSummary,
} from '../db/repositories/sessionRepo';
import {
  applyMigrations,
  MIGRATION_V2_SQL,
  MIGRATION_V3_SQL,
  MIGRATION_V4_USAGE_LOG_SQL,
  SCHEMA_V1_SQL,
  SCHEMA_VERSION,
} from '../db/schema';
import { seedDatabase } from '../db/seed';
import { validateCurriculum } from '../domain/curriculumSchema';
import {
  exportDatabaseBackup,
  importDatabaseBackup,
} from '../services/backupService';
import { finalizeSessionIfNeeded } from '../services/sessionLifecycle';
import { NodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

function loadRealCurriculum() {
  const filePath = path.resolve(process.cwd(), 'curriculum_a0_c2.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return validateCurriculum(raw);
}

describe('Phase 9 — Persistent Daily Chat History, Migration V7 & Non-Destructive Session Summaries (100% offline mocks)', () => {
  const openDbs: NodeSqliteAdapter[] = [];

  function createDb(): NodeSqliteAdapter {
    const db = new NodeSqliteAdapter(':memory:');
    openDbs.push(db);
    return db;
  }

  afterEach(() => {
    while (openDbs.length > 0) {
      openDbs.pop()?.close();
    }
  });

  it('upgrades SQLite V6->V7 cleanly, creates chat_history, and round-trips V6 & V7 backups', async () => {
    const db = createDb();
    await db.execAsync('PRAGMA foreign_keys = ON;');
    await db.execAsync(`
      CREATE TABLE schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
    `);
    await db.execAsync(SCHEMA_V1_SQL);
    await db.runAsync('INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?)', [
      '2026-11-29T10:00:00.000Z',
    ]);
    await db.execAsync(MIGRATION_V2_SQL);
    await db.runAsync('INSERT INTO schema_migrations (version, applied_at) VALUES (2, ?)', [
      '2026-11-29T11:00:00.000Z',
    ]);
    await db.execAsync(MIGRATION_V3_SQL);
    await db.runAsync('INSERT INTO schema_migrations (version, applied_at) VALUES (3, ?)', [
      '2026-11-29T12:00:00.000Z',
    ]);
    await db.execAsync(
      "ALTER TABLE user_profile ADD COLUMN tts_engine TEXT NOT NULL DEFAULT 'local_speech' CHECK (tts_engine IN ('gemini_tts', 'local_speech'));"
    );
    await db.execAsync(
      "ALTER TABLE user_profile ADD COLUMN gemini_tts_voice TEXT NOT NULL DEFAULT 'Kore';"
    );
    await db.execAsync(MIGRATION_V4_USAGE_LOG_SQL);
    await db.runAsync('INSERT INTO schema_migrations (version, applied_at) VALUES (4, ?)', [
      '2026-11-30T00:00:00.000Z',
    ]);
    await db.execAsync(
      'ALTER TABLE user_profile ADD COLUMN avatar_enabled INTEGER NOT NULL DEFAULT 1 CHECK (avatar_enabled IN (0, 1));'
    );
    await db.execAsync(
      "ALTER TABLE user_profile ADD COLUMN avatar_style TEXT NOT NULL DEFAULT 'alex' CHECK (avatar_style IN ('alex', 'maya', 'nova'));"
    );
    await db.runAsync('INSERT INTO schema_migrations (version, applied_at) VALUES (5, ?)', [
      '2026-11-30T01:00:00.000Z',
    ]);
    await db.execAsync(
      "ALTER TABLE user_profile ADD COLUMN api_key_mode TEXT NOT NULL DEFAULT 'free_first' CHECK (api_key_mode IN ('free_first', 'paid_only', 'free_only'));"
    );
    await db.execAsync(
      'ALTER TABLE user_profile ADD COLUMN allow_paid_tts INTEGER NOT NULL DEFAULT 0 CHECK (allow_paid_tts IN (0, 1));'
    );
    await db.runAsync('INSERT INTO schema_migrations (version, applied_at) VALUES (6, ?)', [
      '2026-11-30T08:00:00.000Z',
    ]);

    await seedDatabase(db, loadRealCurriculum());
    await db.runAsync("UPDATE user_profile SET xp = 620 WHERE id = 1");

    await applyMigrations(db);
    assert.ok(SCHEMA_VERSION >= 7);

    const profile = await getProfile(db);
    assert.equal(profile.xp, 620);

    await appendChatHistoryEntry(db, {
      dayKey: '2026-11-30',
      sessionUid: 'sess-v7',
      unitId: 'B1-01',
      role: 'tutor',
      textEn: 'What have you been working on lately?',
      textEsHint: '¿En qué has estado trabajando últimamente?',
      connectedSpeechTip: "Notice how 'What have you' blends into 'What'v you'.",
      sessionChunks: [
        {
          chunk: "I've been meaning to",
          meaning_es: 'He tenido la intención de...',
          example_en: "I've been meaning to call you all week.",
        },
      ],
      createdAt: '2026-11-30T09:50:00.000Z',
    });

    const exported = await exportDatabaseBackup(db);
    assert.equal(exported.snapshot.tables.chat_history.length, 1);

    const db2 = createDb();
    await applyMigrations(db2);
    await importDatabaseBackup(db2, exported.json);

    const restoredEntries = await getChatHistoryByDay(db2, '2026-11-30');
    assert.equal(restoredEntries.length, 1);
    assert.equal(
      restoredEntries[0].text_en,
      'What have you been working on lately?'
    );
    assert.equal(parseHistoryChunks(restoredEntries[0].session_chunks_json).length, 1);
  });

  it('persists full multi-day conversations with corrections/chunks and queries days accurately', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    await appendChatHistoryEntry(db, {
      dayKey: '2026-11-28',
      sessionUid: 'sess-day1',
      unitId: 'A2-10',
      role: 'tutor',
      textEn: 'Good morning! How was your weekend?',
      textEsHint: '¡Buenos días! ¿Cómo estuvo tu fin de semana?',
      createdAt: '2026-11-28T10:00:00.000Z',
    });
    await appendChatHistoryEntry(db, {
      dayKey: '2026-11-28',
      sessionUid: 'sess-day1',
      unitId: 'A2-10',
      role: 'user',
      textEn: 'It was good, I went to the park.',
      createdAt: '2026-11-28T10:01:00.000Z',
    });

    const todayKey = getLocalDayKey(new Date('2026-11-30T12:00:00.000Z'));
    await appendChatHistoryEntry(db, {
      dayKey: todayKey,
      sessionUid: 'sess-today',
      unitId: 'B1-01',
      role: 'tutor',
      textEn: 'Tell me about your recent AI app project!',
      textEsHint: '¡Cuéntame sobre tu proyecto reciente de app con IA!',
      corrections: [
        {
          original: 'day at day',
          corrected: 'day-to-day',
          native_way: 'everyday problems',
          explanation_es: 'Se dice day-to-day o everyday.',
          category: 'vocabulary',
        },
      ],
      pronunciationTip: 'Keep the final consonant clear in "projects".',
      ukDifference: 'British speakers often say "mobile app" too.',
      createdAt: '2026-11-30T12:05:00.000Z',
    });

    const days = await listChatHistoryDays(db);
    assert.equal(days.length, 2);
    assert.equal(days[0].day_key, todayKey);
    assert.equal(days[0].message_count, 1);
    assert.equal(days[0].last_unit_id, 'B1-01');
    assert.equal(days[1].day_key, '2026-11-28');
    assert.equal(days[1].message_count, 2);

    const todayRows = await getTodayChatHistory(
      db,
      new Date('2026-11-30T12:00:00.000Z')
    );
    assert.equal(todayRows.length, 1);
    const parsedCorr = parseHistoryCorrections(todayRows[0].corrections_json);
    assert.equal(parsedCorr.length, 1);
    assert.equal(parsedCorr[0].corrected, 'day-to-day');
  });

  it('keeps chat_history intact after finalizeSessionIfNeeded clears active_session_turns', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    const sessionUid = 'sess-keep-history';
    const dayKey = '2026-11-30';

    await appendActiveTurn(db, {
      sessionUid,
      role: 'tutor',
      textContent: 'Hello! What have you been working on?',
      tutorEsHint: '¡Hola! ¿En qué has estado trabajando?',
    });
    await appendActiveTurn(db, {
      sessionUid,
      role: 'user',
      textContent: 'I have been practicing English every morning.',
    });

    await appendChatHistoryEntry(db, {
      dayKey,
      sessionUid,
      unitId: 'B1-01',
      role: 'tutor',
      textEn: 'Hello! What have you been working on?',
      textEsHint: '¡Hola! ¿En qué has estado trabajando?',
      createdAt: '2026-11-30T09:00:00.000Z',
    });
    await appendChatHistoryEntry(db, {
      dayKey,
      sessionUid,
      unitId: 'B1-01',
      role: 'user',
      textEn: 'I have been practicing English every morning.',
      createdAt: '2026-11-30T09:01:00.000Z',
    });

    const outcome = await finalizeSessionIfNeeded(
      db,
      {
        generateSessionSummary: async () => ({
          data: {
            summary_text: 'Practicó Present Perfect Continuous.',
            understood_well: 'Uso de have been + -ing.',
            pending_topics: 'Connected speech.',
          },
          keyTier: 'free',
          model: 'gemini-3.8-flash',
          usage: {
            inputTokens: 100,
            outputTokens: 40,
            thoughtTokens: 0,
            totalTokens: 140,
          },
        }),
      },
      {
        sessionUid,
        unit: null,
        cefrLevel: 'B1',
        startedAtMs: Date.now() - 60_000,
      }
    );

    assert.equal(outcome.summarized, true);
    assert.equal(await countActiveTurns(db, sessionUid), 0);
    const summary = await getLatestSessionSummary(db);
    assert.ok(summary);

    // Daily chat_history remains 100% intact for user review!
    const preserved = await getChatHistoryByDay(db, dayKey);
    assert.equal(preserved.length, 2);
    assert.equal(preserved[0].text_en, 'Hello! What have you been working on?');
    assert.equal(
      preserved[1].text_en,
      'I have been practicing English every morning.'
    );
  });
});
