import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import {
  hasValidGeminiKeyPrefix,
  isPlaceholderApiKey,
  isValidGeminiApiKey,
  maskApiKey,
  resolveDualEnvStatus,
  resolveEnvStatus,
} from '../config/envCore';
import { estimateCallCost } from '../config/pricing';
import {
  getCurriculumStats,
  getLastMasteredUnits,
  getUnitById,
} from '../db/repositories/curriculumRepo';
import {
  getMistakeCounts,
  getPendingMistakes,
  upsertMistake,
} from '../db/repositories/mistakeRepo';
import {
  addXpAndUpdateStreak,
  getProfile,
  updateProfileSettings,
} from '../db/repositories/profileRepo';
import {
  appendActiveTurn,
  getLatestSessionSummary,
  getRecentActiveTurns,
  saveSessionSummary,
} from '../db/repositories/sessionRepo';
import {
  getMonthlyUsageSummary,
  logApiUsage,
} from '../db/repositories/usageRepo';
import {
  applyMigrations,
  MIGRATION_V2_SQL,
  SCHEMA_V1_SQL,
} from '../db/schema';
import { seedDatabase } from '../db/seed';
import { validateCurriculum } from '../domain/curriculumSchema';
import { CEFR_LEVELS } from '../domain/types';
import { NodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

function loadRealCurriculum() {
  const filePath = path.resolve(process.cwd(), 'curriculum_a0_c2.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return validateCurriculum(raw);
}

describe('Phase 1 — SQLite schema, curriculum seed, repos, envCore & pricing', () => {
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

  it('creates all 7 tables and enables foreign_keys pragma', async () => {
    const db = createDb();
    await applyMigrations(db);

    const fkRow = await db.getFirstAsync<{ foreign_keys: number }>(
      'PRAGMA foreign_keys'
    );
    assert.equal(fkRow?.foreign_keys, 1);

    const tables = await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
    );
    const tableNames = new Set(tables.map((t) => t.name));

    for (const expected of [
      'user_profile',
      'curriculum_units',
      'mistake_bank',
      'session_summaries',
      'api_usage_log',
      'active_session_turns',
      'schema_migrations',
    ]) {
      assert.ok(tableNames.has(expected), `Missing table ${expected}`);
    }
  });

  it('validates curriculum_a0_c2.json and seeds 70 units idempotently without overwriting progress', async () => {
    const db = createDb();
    await applyMigrations(db);

    const curriculum = loadRealCurriculum();
    assert.equal(curriculum.total_units, 70);

    const seed1 = await seedDatabase(db, curriculum);
    assert.equal(seed1.totalUnits, 70);
    assert.equal(seed1.insertedUnits, 70);

    const profile = await getProfile(db);
    assert.equal(profile.id, 1);
    assert.equal(profile.cefr_level, 'A0');
    assert.equal(profile.current_unit_id, 'A0-01');
    assert.equal(profile.speech_rate, 0.75);
    assert.equal(profile.placement_completed, false);

    const firstUnit = await getUnitById(db, 'A0-01');
    assert.equal(firstUnit?.status, 'in_progress');

    const stats = await getCurriculumStats(db);
    assert.equal(stats.total, 70);
    assert.equal(stats.inProgress, 1);
    assert.equal(stats.locked, 69);
    for (const lvl of CEFR_LEVELS) {
      assert.equal(stats.byLevel[lvl].total, 10);
    }

    // Simulate user progress on A0-01 and re-seed
    await db.runAsync(
      "UPDATE curriculum_units SET status = 'mastered', mastery_score = 92, completed_at = '2026-11-29T10:00:00.000Z' WHERE id = 'A0-01'"
    );
    await db.runAsync(
      "UPDATE curriculum_units SET status = 'in_progress' WHERE id = 'A0-02'"
    );

    const seed2 = await seedDatabase(db, curriculum);
    assert.equal(seed2.insertedUnits, 0);

    const reloadedA001 = await getUnitById(db, 'A0-01');
    assert.equal(reloadedA001?.status, 'mastered');
    assert.equal(reloadedA001?.mastery_score, 92);
    assert.equal(reloadedA001?.completed_at, '2026-11-29T10:00:00.000Z');
  });

  it('caps getLastMasteredUnits at requested limit (10)', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    await db.runAsync(
      "UPDATE curriculum_units SET status = 'mastered', mastery_score = 90, completed_at = '2026-11-29T10:00:00.000Z' WHERE order_index <= 15"
    );

    const last10 = await getLastMasteredUnits(db, 10);
    assert.equal(last10.length, 10);
    assert.equal(last10[0].order_index, 6);
    assert.equal(last10[9].order_index, 15);
  });

  it('deduplicates repeated mistakes in mistake_bank and tracks SRS counts', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    const m1 = await upsertMistake(db, {
      userSaid: 'I have 25 years',
      corrected: 'I am 25 years old',
      naturalNativeVersion: "I'm 25.",
      explanationEs: 'En inglés la edad se expresa con el verbo to be, no have.',
      category: 'grammar',
      unitId: 'A0-03',
      nowIso: '2026-11-29T10:00:00.000Z',
    });
    assert.equal(m1.times_seen, 1);

    const m2 = await upsertMistake(db, {
      userSaid: 'I have 25 years!',
      corrected: 'I am 25 years old.',
      naturalNativeVersion: "I'm 25.",
      explanationEs: 'Usa to be para la edad.',
      category: 'grammar',
      unitId: 'A0-03',
      nowIso: '2026-11-29T12:00:00.000Z',
    });
    assert.equal(m2.id, m1.id);
    assert.equal(m2.times_seen, 2);

    const pending = await getPendingMistakes(db, 5, '2026-12-01T00:00:00.000Z');
    assert.equal(pending.length, 1);
    assert.equal(pending[0].times_seen, 2);

    const counts = await getMistakeCounts(db, '2026-12-01T00:00:00.000Z');
    assert.equal(counts.total, 1);
    assert.equal(counts.active, 1);
    assert.equal(counts.due, 1);
    assert.equal(counts.resolved, 0);
  });

  it('strictly caps active_session_turns retrieval at 8 turns and saves session summaries', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    for (let i = 1; i <= 12; i += 1) {
      await appendActiveTurn(db, {
        sessionUid: 'sess-1',
        role: i % 2 === 1 ? 'user' : 'tutor',
        textContent: `Turn ${i}`,
      });
    }

    const recent = await getRecentActiveTurns(db, 'sess-1', 20);
    assert.equal(recent.length, 8);
    assert.equal(recent[0].text_content, 'Turn 5');
    assert.equal(recent[7].text_content, 'Turn 12');

    await saveSessionSummary(db, {
      unitId: 'A0-01',
      cefrLevel: 'A0',
      summaryText: 'Practiced alphabet and /h/ sound.',
      understoodWell: 'Name spelling',
      pendingTopics: 'S+consonant onset',
      turnsCount: 12,
      durationSeconds: 180,
      createdAt: '2026-11-29T12:30:00.000Z',
    });

    const latestSummary = await getLatestSessionSummary(db);
    assert.equal(latestSummary?.summary_text, 'Practiced alphabet and /h/ sound.');
  });

  it('logs API usage by key_tier and counts only paid calls toward monthly EUR budget', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    const freeRow = await logApiUsage(db, {
      callType: 'tutor_turn',
      model: 'gemini-3.8-flash',
      keyTier: 'free',
      inputTokens: 1200,
      outputTokens: 400,
      thoughtTokens: 50,
      audioDurationMs: 9500,
      createdAt: '2026-11-29T13:00:00.000Z',
    });
    assert.equal(freeRow.key_tier, 'free');
    assert.equal(freeRow.estimated_cost_eur, 0);

    const paidRow = await logApiUsage(db, {
      callType: 'session_summary',
      model: 'gemini-3.5-flash-lite',
      keyTier: 'paid',
      inputTokens: 500,
      outputTokens: 120,
      thoughtTokens: 30,
      createdAt: '2026-11-29T13:15:00.000Z',
    });
    assert.equal(paidRow.key_tier, 'paid');
    assert.ok(paidRow.estimated_cost_eur > 0);

    const summary = await getMonthlyUsageSummary(db, '2026-11');
    assert.equal(summary.callsCount, 2);
    assert.equal(summary.freeCallsCount, 1);
    assert.equal(summary.paidCallsCount, 1);
    assert.equal(summary.inputTokens, 1700);
    assert.equal(summary.outputTokens, 520);
    assert.equal(summary.thoughtTokens, 80);
    assert.equal(summary.estimatedCostEur, Number(paidRow.estimated_cost_eur.toFixed(6)));

    const afterXp = await addXpAndUpdateStreak(
      db,
      40,
      '2026-11-29T14:00:00.000Z'
    );
    assert.equal(afterXp.xp, 40);
    assert.equal(afterXp.streak_days, 1);

    const nextDay = await addXpAndUpdateStreak(
      db,
      20,
      '2026-11-30T09:00:00.000Z'
    );
    assert.equal(nextDay.xp, 60);
    assert.equal(nextDay.streak_days, 2);
  });

  it('validates envCore prefixes (AQ./AIza), dual status, and pricing calculations', () => {
    assert.equal(isPlaceholderApiKey(''), true);
    assert.equal(isPlaceholderApiKey('pega_aqui_tu_api_key_gratuita'), true);
    assert.equal(hasValidGeminiKeyPrefix('AIzaSyTestPrefix1234567890'), true);
    assert.equal(hasValidGeminiKeyPrefix('AQ.Ab8RN6TestPrefix1234567890'), true);
    assert.equal(hasValidGeminiKeyPrefix('sk-proj-invalidprefix1234567890'), false);

    assert.equal(isValidGeminiApiKey('AIzaSyA12345678901234567890_validKey'), true);
    assert.equal(isValidGeminiApiKey('AQ.Ab8RN612345678901234567890_validKey'), true);
    assert.equal(isValidGeminiApiKey('sk-invalid12345678901234567890_badKey'), false);

    assert.equal(maskApiKey('AQ.Ab8RN678901234567890_abcd'), 'AQ.A...abcd');

    const missing = resolveEnvStatus('', undefined, 'missing');
    assert.equal(missing.configured, false);
    assert.equal(missing.activeModel, 'gemini-3.8-flash');

    const dual = resolveDualEnvStatus({
      freeKey: 'AQ.Ab8RN6RealLookingFreeKey1234567890XYZ',
      freeSource: 'process_env',
      paidKey: 'AIzaSyRealLookingPaidKey1234567890ABCD',
      paidSource: 'expo_extra',
      rawModel: 'gemini-3.5-flash-lite',
    });
    assert.equal(dual.configured, true);
    assert.equal(dual.free.configured, true);
    assert.equal(dual.free.maskedKey, 'AQ.A...0XYZ');
    assert.equal(dual.paid.configured, true);
    assert.equal(dual.paid.maskedKey, 'AIza...ABCD');
    assert.equal(dual.activeModel, 'gemini-3.5-flash-lite');

    const badFormat = resolveDualEnvStatus({
      freeKey: 'invalid-key-without-valid-prefix-1234567890',
      freeSource: 'process_env',
    });
    assert.equal(badFormat.configured, false);
    assert.equal(badFormat.free.invalidFormat, true);

    const cost2026 = estimateCallCost(
      'gemini-3.8-flash',
      1_000_000,
      1_000_000,
      new Date('2026-11-29T00:00:00.000Z')
    );
    assert.equal(cost2026.usd, 4.5);

    const cost2027 = estimateCallCost(
      'gemini-3.8-flash',
      1_000_000,
      1_000_000,
      new Date('2027-01-15T00:00:00.000Z')
    );
    assert.equal(cost2027.usd, 9.0);
  });

  it('upgrades V1->V2->V3 cleanly, widens speech_rate to 1.15, and persists editable tutor preferences', async () => {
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
      '2026-11-28T00:00:00.000Z',
    ]);
    await db.execAsync(MIGRATION_V2_SQL);
    await db.runAsync('INSERT INTO schema_migrations (version, applied_at) VALUES (2, ?)', [
      '2026-11-29T00:00:00.000Z',
    ]);

    await seedDatabase(db, loadRealCurriculum());
    await db.runAsync(
      "UPDATE user_profile SET xp = 250, cefr_level = 'B1' WHERE id = 1"
    );

    // Run V3 migration on populated V2 database
    await applyMigrations(db);

    const upgraded = await getProfile(db);
    assert.equal(upgraded.xp, 250);
    assert.equal(upgraded.cefr_level, 'B1');
    assert.equal(upgraded.base_accent, 'en-US');
    assert.equal(upgraded.uk_notes_enabled, true);
    assert.equal(upgraded.correction_strictness, 'balanced');
    assert.equal(upgraded.audio_first_mode, true);
    assert.equal(upgraded.extra_tutor_instructions, '');

    const updated = await updateProfileSettings(db, {
      base_accent: 'en-GB',
      uk_notes_enabled: false,
      correction_strictness: 'strict',
      speech_rate: 1.15,
      speech_rate_manual_override: true,
      audio_first_mode: false,
      extra_tutor_instructions: '  Enfócate en vocabulario de entrevistas tech.  ',
    });

    assert.equal(updated.base_accent, 'en-GB');
    assert.equal(updated.uk_notes_enabled, false);
    assert.equal(updated.correction_strictness, 'strict');
    assert.equal(updated.speech_rate, 1.15);
    assert.equal(updated.audio_first_mode, false);
    assert.equal(
      updated.extra_tutor_instructions,
      'Enfócate en vocabulario de entrevistas tech.'
    );
  });
});
