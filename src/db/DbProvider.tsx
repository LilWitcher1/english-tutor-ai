import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import type { CurriculumStats, CurriculumUnit, UserProfile } from '../domain/types';
import { initializeDatabase } from './client';
import { getCurriculumStats, getCurrentUnit } from './repositories/curriculumRepo';
import { getMistakeCounts } from './repositories/mistakeRepo';
import { getProfile } from './repositories/profileRepo';
import { getMonthlyUsageSummary, type MonthlyUsageSummary } from './repositories/usageRepo';
import type { SqlDatabase } from './types';

export interface DbContextValue {
  db: SqlDatabase | null;
  ready: boolean;
  error: string | null;
  profile: UserProfile | null;
  currentUnit: CurriculumUnit | null;
  stats: CurriculumStats | null;
  mistakeCounts: { total: number; active: number; due: number; resolved: number };
  monthlyUsage: MonthlyUsageSummary | null;
  refresh: () => Promise<void>;
}

const DEFAULT_MISTAKE_COUNTS = { total: 0, active: 0, due: 0, resolved: 0 };

const DbContext = createContext<DbContextValue>({
  db: null,
  ready: false,
  error: null,
  profile: null,
  currentUnit: null,
  stats: null,
  mistakeCounts: DEFAULT_MISTAKE_COUNTS,
  monthlyUsage: null,
  refresh: async () => {},
});

export function DbProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<SqlDatabase | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [currentUnit, setCurrentUnit] = useState<CurriculumUnit | null>(null);
  const [stats, setStats] = useState<CurriculumStats | null>(null);
  const [mistakeCounts, setMistakeCounts] = useState(DEFAULT_MISTAKE_COUNTS);
  const [monthlyUsage, setMonthlyUsage] = useState<MonthlyUsageSummary | null>(null);

  const loadSnapshot = useCallback(async (database: SqlDatabase) => {
    const [nextProfile, nextUnit, nextStats, nextMistakes, nextUsage] =
      await Promise.all([
        getProfile(database),
        getCurrentUnit(database),
        getCurriculumStats(database),
        getMistakeCounts(database),
        getMonthlyUsageSummary(database),
      ]);

    setProfile(nextProfile);
    setCurrentUnit(nextUnit);
    setStats(nextStats);
    setMistakeCounts(nextMistakes);
    setMonthlyUsage(nextUsage);
  }, []);

  const boot = useCallback(async () => {
    try {
      setError(null);
      const database = await initializeDatabase();
      setDb(database);
      await loadSnapshot(database);
      setReady(true);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Error desconocido inicializando SQLite.';
      setError(message);
      setReady(true);
    }
  }, [loadSnapshot]);

  const refresh = useCallback(async () => {
    if (!db) {
      await boot();
      return;
    }
    await loadSnapshot(db);
  }, [boot, db, loadSnapshot]);

  useEffect(() => {
    void boot();
  }, [boot]);

  return (
    <DbContext.Provider
      value={{
        db,
        ready,
        error,
        profile,
        currentUnit,
        stats,
        mistakeCounts,
        monthlyUsage,
        refresh,
      }}
    >
      {children}
    </DbContext.Provider>
  );
}

export function useDb(): DbContextValue {
  return useContext(DbContext);
}
