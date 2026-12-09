import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { getProfile, updateProfileSettings } from '../db/repositories/profileRepo';
import { applyMigrations, INIT_PRAGMAS_SQL, SCHEMA_VERSION } from '../db/schema';
import { seedDatabase } from '../db/seed';
import { validateCurriculum } from '../domain/curriculumSchema';
import { APP_THEMES } from '../domain/types';
import {
  exportDatabaseBackup,
  importDatabaseBackup,
} from '../services/backupService';
import { applyActiveAppTheme, COLORS } from '../theme/ThemeProvider';
import {
  APP_THEME_CATALOG,
  APP_THEME_LIST,
  DEFAULT_APP_THEME,
  normalizeAppThemeId,
} from '../theme/themes';
import { NodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

const dbs: NodeSqliteAdapter[] = [];

function loadRealCurriculum() {
  const filePath = path.resolve(process.cwd(), 'curriculum_a0_c2.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return validateCurriculum(raw);
}

afterEach(() => {
  applyActiveAppTheme(DEFAULT_APP_THEME);
  while (dbs.length > 0) {
    dbs.pop()?.close();
  }
});

describe('Phase 14 — Multi-Theme System, SQLite V10 & Backup Sync (100% offline)', () => {
  it('defines oscuro as default, exposes the 2 Stitch themes (oscuro & claro), and normalizes legacy theme IDs cleanly', () => {
    assert.equal(DEFAULT_APP_THEME, 'oscuro');
    assert.deepEqual([...APP_THEMES], ['oscuro', 'claro']);
    assert.equal(APP_THEME_LIST.length, 2);
    assert.deepEqual(
      APP_THEME_LIST.map((t) => [t.id, t.label]),
      [
        ['oscuro', 'Oscuro'],
        ['claro', 'Claro'],
      ]
    );

    assert.equal(normalizeAppThemeId(undefined), 'oscuro');
    assert.equal(normalizeAppThemeId(null), 'oscuro');
    assert.equal(normalizeAppThemeId('neon_pink'), 'oscuro');
    assert.equal(normalizeAppThemeId('azul'), 'oscuro');
    assert.equal(normalizeAppThemeId('classic_old'), 'oscuro');
    assert.equal(normalizeAppThemeId('claro_calido'), 'claro');
    assert.equal(normalizeAppThemeId('claro'), 'claro');

    applyActiveAppTheme('claro');
    assert.equal(COLORS.bg, APP_THEME_CATALOG.claro.colors.bg);
    assert.equal(COLORS.accent, APP_THEME_CATALOG.claro.colors.accent);
    assert.equal(COLORS.textPrimary, APP_THEME_CATALOG.claro.colors.textPrimary);

    applyActiveAppTheme('oscuro');
    assert.equal(COLORS.bg, APP_THEME_CATALOG.oscuro.colors.bg);
    assert.equal(COLORS.surface1, APP_THEME_CATALOG.oscuro.colors.surface1);
  });

  it('defaults app_theme to oscuro in V10, persists claro & oscuro, and normalizes legacy themes in JSON backups', async () => {
    const db1 = new NodeSqliteAdapter(':memory:');
    dbs.push(db1);
    await db1.execAsync(INIT_PRAGMAS_SQL);
    await applyMigrations(db1);
    assert.ok(SCHEMA_VERSION >= 10);
    await seedDatabase(db1, loadRealCurriculum());

    const initial = await getProfile(db1);
    assert.equal(initial.app_theme, 'oscuro');

    for (const themeId of APP_THEMES) {
      await updateProfileSettings(db1, { app_theme: themeId });
      const updated = await getProfile(db1);
      assert.equal(updated.app_theme, themeId);
    }

    const backup = await exportDatabaseBackup(db1);
    const parsed = JSON.parse(backup.json) as {
      tables: { user_profile: Array<Record<string, unknown>> };
    };
    assert.equal(parsed.tables.user_profile[0].app_theme, 'claro');

    // Fresh DB restores 'claro' from backup
    const db2 = new NodeSqliteAdapter(':memory:');
    dbs.push(db2);
    await db2.execAsync(INIT_PRAGMAS_SQL);
    await applyMigrations(db2);
    await seedDatabase(db2, loadRealCurriculum());

    await importDatabaseBackup(db2, backup.json);
    const restored = await getProfile(db2);
    assert.equal(restored.app_theme, 'claro');

    // Legacy backup containing deprecated 'classic_old' maps cleanly to 'oscuro'
    parsed.tables.user_profile[0].app_theme = 'classic_old';
    await importDatabaseBackup(db2, JSON.stringify(parsed));
    const migratedFromLegacy = await getProfile(db2);
    assert.equal(migratedFromLegacy.app_theme, 'oscuro');

    // Legacy backup without app_theme defaults cleanly to 'oscuro'
    delete parsed.tables.user_profile[0].app_theme;
    await importDatabaseBackup(db2, JSON.stringify(parsed));
    const migratedFromMissing = await getProfile(db2);
    assert.equal(migratedFromMissing.app_theme, 'oscuro');
  });
});
