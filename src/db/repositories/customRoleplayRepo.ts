import { RoleplayScenarioZodSchema } from '../../domain/customRoleplay';
import type { RoleplayScenario } from '../../domain/roleplayScenarios';
import type { SqlDatabase } from '../types';

interface RawCustomRoleplayRow {
  id: string;
  scenario_json: string;
  created_at: string;
  updated_at: string;
}

function parseCustomScenarioRow(
  row: RawCustomRoleplayRow
): RoleplayScenario | null {
  try {
    const parsed = JSON.parse(row.scenario_json);
    const validated = RoleplayScenarioZodSchema.safeParse(parsed);
    if (!validated.success) return null;
    return {
      ...validated.data,
      isCustom: true,
      createdAt: validated.data.createdAt ?? row.created_at,
    };
  } catch {
    return null;
  }
}

export async function listCustomRoleplays(
  db: SqlDatabase
): Promise<RoleplayScenario[]> {
  const rows = await db.getAllAsync<RawCustomRoleplayRow>(
    'SELECT * FROM custom_roleplays ORDER BY updated_at DESC, created_at DESC'
  );
  const items: RoleplayScenario[] = [];
  for (const row of rows) {
    const sc = parseCustomScenarioRow(row);
    if (sc) items.push(sc);
  }
  return items;
}

export async function getCustomRoleplayById(
  db: SqlDatabase,
  id: string
): Promise<RoleplayScenario | null> {
  const row = await db.getFirstAsync<RawCustomRoleplayRow>(
    'SELECT * FROM custom_roleplays WHERE id = ?',
    [id]
  );
  return row ? parseCustomScenarioRow(row) : null;
}

/** Persists a validated complete custom roleplay scenario into SQLite. */
export async function saveCustomRoleplay(
  db: SqlDatabase,
  scenario: RoleplayScenario
): Promise<RoleplayScenario> {
  const nowIso = new Date().toISOString();
  const normalized: RoleplayScenario = RoleplayScenarioZodSchema.parse({
    ...scenario,
    isCustom: true,
    createdAt: scenario.createdAt ?? nowIso,
  });

  await db.runAsync(
    `INSERT INTO custom_roleplays (id, scenario_json, created_at, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       scenario_json = excluded.scenario_json,
       updated_at = excluded.updated_at`,
    [
      normalized.id,
      JSON.stringify(normalized),
      normalized.createdAt ?? nowIso,
      nowIso,
    ]
  );

  return normalized;
}

/** Deletes a custom roleplay and any saved chat session associated with it. */
export async function deleteCustomRoleplay(
  db: SqlDatabase,
  id: string
): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM roleplay_sessions WHERE scenario_id = ?', [
      id,
    ]);
    await db.runAsync('DELETE FROM custom_roleplays WHERE id = ?', [id]);
  });
}
