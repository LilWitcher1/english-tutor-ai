import type { SqlDatabase } from '../types';

export interface StoryProgressRecord {
  storyId: string;
  currentStep: number;
  completed: boolean;
  correctAnswers: number;
  totalQuestions: number;
  xpAwarded: number;
  updatedAt: string;
}

export type SaveStoryProgressInput = Omit<StoryProgressRecord, 'updatedAt'>;

interface StoryProgressRow {
  story_id: string;
  current_step: number;
  completed: number;
  correct_answers: number;
  total_questions: number;
  xp_awarded: number;
  updated_at: string;
}

function mapRow(row: StoryProgressRow): StoryProgressRecord {
  return {
    storyId: row.story_id,
    currentStep: row.current_step,
    completed: row.completed === 1,
    correctAnswers: row.correct_answers,
    totalQuestions: row.total_questions,
    xpAwarded: row.xp_awarded,
    updatedAt: row.updated_at,
  };
}

export async function listStoryProgress(
  db: SqlDatabase
): Promise<StoryProgressRecord[]> {
  const rows = await db.getAllAsync<StoryProgressRow>(
    'SELECT * FROM story_progress ORDER BY updated_at DESC'
  );
  return rows.map(mapRow);
}

export async function getStoryProgress(
  db: SqlDatabase,
  storyId: string
): Promise<StoryProgressRecord | null> {
  const row = await db.getFirstAsync<StoryProgressRow>(
    'SELECT * FROM story_progress WHERE story_id = ?',
    [storyId]
  );
  return row ? mapRow(row) : null;
}

export async function saveStoryProgress(
  db: SqlDatabase,
  input: SaveStoryProgressInput
): Promise<StoryProgressRecord> {
  const nowIso = new Date().toISOString();
  const safeStep = Math.max(0, Math.round(input.currentStep));
  const safeCorrect = Math.max(0, Math.round(input.correctAnswers));
  const safeTotal = Math.max(0, Math.round(input.totalQuestions));
  const safeXp = Math.max(0, Math.round(input.xpAwarded));

  await db.runAsync(
    `INSERT INTO story_progress (
      story_id, current_step, completed, correct_answers, total_questions,
      xp_awarded, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(story_id) DO UPDATE SET
      current_step = excluded.current_step,
      completed = excluded.completed,
      correct_answers = excluded.correct_answers,
      total_questions = excluded.total_questions,
      xp_awarded = excluded.xp_awarded,
      updated_at = excluded.updated_at`,
    [
      input.storyId,
      safeStep,
      input.completed ? 1 : 0,
      safeCorrect,
      safeTotal,
      safeXp,
      nowIso,
    ]
  );

  return {
    storyId: input.storyId,
    currentStep: safeStep,
    completed: input.completed,
    correctAnswers: safeCorrect,
    totalQuestions: safeTotal,
    xpAwarded: safeXp,
    updatedAt: nowIso,
  };
}

export async function deleteStoryProgress(
  db: SqlDatabase,
  storyId: string
): Promise<void> {
  await db.runAsync('DELETE FROM story_progress WHERE story_id = ?', [storyId]);
}
