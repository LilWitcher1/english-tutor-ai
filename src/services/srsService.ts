import {
  getMistakeById,
  updateMistakeSrsProgress,
  upsertMistake,
  type UpsertMistakeInput,
} from '../db/repositories/mistakeRepo';
import type { SqlDatabase } from '../db/types';
import type { TutorCorrection } from '../domain/tutorSchemas';
import type { MistakeRecord } from '../domain/types';

export const SRS_INTERVAL_DAYS = [1, 3, 7, 14, 30] as const;
export const SRS_RESOLVE_CONSECUTIVE_TARGET = 3;

function addDaysIso(baseIso: string, days: number): string {
  const parsed = Date.parse(baseIso);
  const validMs = Number.isNaN(parsed) ? Date.now() : parsed;
  return new Date(validMs + days * 86_400_000).toISOString();
}

export function computeNextSrsIntervalDays(currentDays: number): number {
  for (const step of SRS_INTERVAL_DAYS) {
    if (step > currentDays) {
      return step;
    }
  }
  return SRS_INTERVAL_DAYS[SRS_INTERVAL_DAYS.length - 1];
}

export async function recordMistakeSuccess(
  db: SqlDatabase,
  mistakeId: number,
  nowIso: string = new Date().toISOString()
): Promise<MistakeRecord | null> {
  const existing = await getMistakeById(db, mistakeId);
  if (!existing || existing.resolved) {
    return null;
  }

  const nextConsecutive = existing.consecutive_correct + 1;
  const nextIntervalDays = computeNextSrsIntervalDays(
    existing.srs_interval_days
  );
  const resolved = nextConsecutive >= SRS_RESOLVE_CONSECUTIVE_TARGET;
  const nextReviewDate = addDaysIso(nowIso, nextIntervalDays);

  return updateMistakeSrsProgress(db, {
    id: existing.id,
    srsIntervalDays: nextIntervalDays,
    consecutiveCorrect: nextConsecutive,
    nextReviewDate,
    resolved,
    lastSeenAt: nowIso,
  });
}

export async function applyResolvedMistakes(
  db: SqlDatabase,
  resolvedIds: readonly number[],
  nowIso: string = new Date().toISOString()
): Promise<{
  advanced: MistakeRecord[];
  newlyResolved: MistakeRecord[];
}> {
  const uniqueIds = Array.from(
    new Set(
      resolvedIds.filter((id) => Number.isInteger(id) && id > 0)
    )
  );

  const advanced: MistakeRecord[] = [];
  const newlyResolved: MistakeRecord[] = [];

  for (const id of uniqueIds) {
    const updated = await recordMistakeSuccess(db, id, nowIso);
    if (!updated) continue;
    advanced.push(updated);
    if (updated.resolved) {
      newlyResolved.push(updated);
    }
  }

  return { advanced, newlyResolved };
}

export async function recordMistakeRecurrence(
  db: SqlDatabase,
  input: UpsertMistakeInput
): Promise<MistakeRecord> {
  return upsertMistake(db, input);
}

export async function processTurnMistakes(
  db: SqlDatabase,
  params: {
    unitId: string | null;
    corrections: readonly TutorCorrection[];
    resolvedMistakeIds: readonly number[];
    nowIso?: string;
  }
): Promise<{
  recorded: MistakeRecord[];
  advanced: MistakeRecord[];
  newlyResolved: MistakeRecord[];
}> {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const recorded: MistakeRecord[] = [];

  for (const corr of params.corrections) {
    const saved = await recordMistakeRecurrence(db, {
      userSaid: corr.original,
      corrected: corr.corrected,
      naturalNativeVersion: corr.native_way,
      explanationEs: corr.explanation_es,
      category: corr.category,
      unitId: params.unitId,
      nowIso,
    });
    recorded.push(saved);
  }

  const { advanced, newlyResolved } = await applyResolvedMistakes(
    db,
    params.resolvedMistakeIds,
    nowIso
  );

  return {
    recorded,
    advanced,
    newlyResolved,
  };
}
