import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type {
  SqlBindValue,
  SqlDatabase,
  SqlRunResult,
} from '../../src/db/types';

function toNodeParams(params?: readonly SqlBindValue[]): SQLInputValue[] {
  if (!params) return [];
  return params.map((value) => value as SQLInputValue);
}

/**
 * Persistent SQLite adapter for Electron main process backed by Node built-in node:sqlite.
 */
export class DesktopSqliteAdapter implements SqlDatabase {
  public readonly raw: DatabaseSync;
  public readonly filePath: string;
  private inTransaction = false;

  constructor(filename: string = ':memory:') {
    if (filename !== ':memory:') {
      fs.mkdirSync(path.dirname(filename), { recursive: true });
    }
    this.filePath = filename;
    this.raw = new DatabaseSync(filename);
  }

  async execAsync(sql: string): Promise<void> {
    this.raw.exec(sql);
  }

  async runAsync(
    sql: string,
    params?: readonly SqlBindValue[]
  ): Promise<SqlRunResult> {
    const stmt = this.raw.prepare(sql);
    const result = stmt.run(...toNodeParams(params));
    return {
      changes: Number(result.changes),
      lastInsertRowId: Number(result.lastInsertRowid),
    };
  }

  async getFirstAsync<T>(
    sql: string,
    params?: readonly SqlBindValue[]
  ): Promise<T | null> {
    const stmt = this.raw.prepare(sql);
    const row = stmt.get(...toNodeParams(params));
    return (row as T | undefined) ?? null;
  }

  async getAllAsync<T>(
    sql: string,
    params?: readonly SqlBindValue[]
  ): Promise<T[]> {
    const stmt = this.raw.prepare(sql);
    return stmt.all(...toNodeParams(params)) as T[];
  }

  async withTransactionAsync(task: () => Promise<void>): Promise<void> {
    if (this.inTransaction) {
      await task();
      return;
    }

    this.inTransaction = true;
    this.raw.exec('BEGIN IMMEDIATE');
    try {
      await task();
      this.raw.exec('COMMIT');
    } catch (error) {
      this.raw.exec('ROLLBACK');
      throw error;
    } finally {
      this.inTransaction = false;
    }
  }

  close(): void {
    this.raw.close();
  }
}
