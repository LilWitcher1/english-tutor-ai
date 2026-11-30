import * as SQLite from 'expo-sqlite';
import { loadCurriculum } from '../data/curriculum';
import { applyMigrations } from './schema';
import { seedDatabase } from './seed';
import type { SqlBindValue, SqlDatabase, SqlRunResult } from './types';

export const DATABASE_NAME = 'english_tutor.db';

function toMutableParams(params?: readonly SqlBindValue[]): SQLite.SQLiteBindValue[] {
  return params ? [...params] : [];
}

export function wrapExpoDatabase(raw: SQLite.SQLiteDatabase): SqlDatabase {
  return {
    execAsync: (sql: string) => raw.execAsync(sql),
    runAsync: async (
      sql: string,
      params?: readonly SqlBindValue[]
    ): Promise<SqlRunResult> => {
      const result = await raw.runAsync(sql, toMutableParams(params));
      return {
        changes: result.changes,
        lastInsertRowId: result.lastInsertRowId,
      };
    },
    getFirstAsync: <T>(
      sql: string,
      params?: readonly SqlBindValue[]
    ): Promise<T | null> => {
      return raw.getFirstAsync<T>(sql, toMutableParams(params));
    },
    getAllAsync: <T>(
      sql: string,
      params?: readonly SqlBindValue[]
    ): Promise<T[]> => {
      return raw.getAllAsync<T>(sql, toMutableParams(params));
    },
    withTransactionAsync: (task: () => Promise<void>) =>
      raw.withTransactionAsync(task),
  };
}

let initPromise: Promise<SqlDatabase> | null = null;

export function initializeDatabase(): Promise<SqlDatabase> {
  if (!initPromise) {
    initPromise = (async () => {
      const rawDb = await SQLite.openDatabaseAsync(DATABASE_NAME);
      const db = wrapExpoDatabase(rawDb);
      await applyMigrations(db);
      await seedDatabase(db, loadCurriculum());
      return db;
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}
