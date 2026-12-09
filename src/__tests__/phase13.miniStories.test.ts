import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { resetStoredApiKeysMemoryForTests } from '../config/apiKeyStore';
import {
  deleteStoryProgress,
  getStoryProgress,
  listStoryProgress,
  saveStoryProgress,
} from '../db/repositories/storyProgressRepo';
import { applyMigrations, INIT_PRAGMAS_SQL, SCHEMA_VERSION } from '../db/schema';
import { seedDatabase } from '../db/seed';
import { validateCurriculum } from '../domain/curriculumSchema';
import {
  getMiniStoryById,
  getStorySpeakerVoice,
  MINI_STORIES,
} from '../domain/miniStories';
import {
  exportDatabaseBackup,
  importDatabaseBackup,
} from '../services/backupService';
import {
  createGeminiService,
  resetFreeKeyCooldownForTests,
  type GeminiClientFactory,
} from '../services/geminiService';
import { NodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

const dbs: NodeSqliteAdapter[] = [];
let prevFreeKey: string | undefined;

function loadRealCurriculum() {
  const filePath = path.resolve(process.cwd(), 'curriculum_a0_c2.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return validateCurriculum(raw);
}

afterEach(() => {
  while (dbs.length > 0) {
    dbs.pop()?.close();
  }
  resetFreeKeyCooldownForTests();
  resetStoredApiKeysMemoryForTests();
  if (prevFreeKey !== undefined) {
    process.env.GEMINI_API_KEY_FREE = prevFreeKey;
  } else {
    delete process.env.GEMINI_API_KEY_FREE;
  }
});

describe('Phase 13 — Interactive Plot-Twist Mini-Stories, SQLite V9 & Reflection (100% offline)', () => {
  it('exposes 14 valid mini-stories with unique IDs, >= 2 quizzes, 5 matchPairs, and speaker voices', () => {
    assert.equal(MINI_STORIES.length, 14);
    const ids = new Set(MINI_STORIES.map((s) => s.id));
    assert.equal(ids.size, 14);

    for (const story of MINI_STORIES) {
      assert.ok(story.steps.length >= 7, `${story.id} too short`);
      assert.equal(story.matchPairs.length, 5, `${story.id} needs 5 pairs`);
      const quizzes = story.steps.filter((s) => s.kind === 'quiz');
      assert.ok(quizzes.length >= 2, `${story.id} needs >= 2 quizzes`);
      for (const q of quizzes) {
        assert.ok(q.correctIndex >= 0 && q.correctIndex < q.options.length);
      }

      const narratorVoice = getStorySpeakerVoice(story, 'narrator');
      assert.ok(narratorVoice.kokoroVoiceId.startsWith('kokoro:'));
      for (const ch of story.characters) {
        const chVoice = getStorySpeakerVoice(story, ch.id);
        assert.equal(chVoice.name, ch.name);
        assert.ok(chVoice.kokoroVoiceId.startsWith('kokoro:'));
      }
      assert.equal(getMiniStoryById(story.id)?.id, story.id);
    }

    assert.equal(getMiniStoryById('non_existent_story'), null);
  });

  it('persists story_progress in SQLite V9, round-trips JSON backup/restore, and deletes cleanly on Repasar', async () => {
    const db1 = new NodeSqliteAdapter(':memory:');
    dbs.push(db1);
    await db1.execAsync(INIT_PRAGMAS_SQL);
    await applyMigrations(db1);
    assert.ok(SCHEMA_VERSION >= 9);
    await seedDatabase(db1, loadRealCurriculum());

    const saved = await saveStoryProgress(db1, {
      storyId: 'five_star_dinner',
      currentStep: 5,
      completed: false,
      correctAnswers: 1,
      totalQuestions: 2,
      xpAwarded: 0,
    });
    assert.equal(saved.storyId, 'five_star_dinner');
    assert.equal(saved.currentStep, 5);
    assert.equal(saved.completed, false);

    const list1 = await listStoryProgress(db1);
    assert.equal(list1.length, 1);

    const backup = await exportDatabaseBackup(db1);
    assert.equal(backup.snapshot.tables.story_progress.length, 1);

    const db2 = new NodeSqliteAdapter(':memory:');
    dbs.push(db2);
    await db2.execAsync(INIT_PRAGMAS_SQL);
    await applyMigrations(db2);
    await importDatabaseBackup(db2, backup.json);

    const restored = await getStoryProgress(db2, 'five_star_dinner');
    assert.ok(restored);
    assert.equal(restored.currentStep, 5);
    assert.equal(restored.correctAnswers, 1);

    await deleteStoryProgress(db2, 'five_star_dinner');
    assert.equal(await getStoryProgress(db2, 'five_star_dinner'), null);
  });

  it('runs gemini.evaluateStoryReflection offline with 0 real API calls', async () => {
    prevFreeKey = process.env.GEMINI_API_KEY_FREE;
    process.env.GEMINI_API_KEY_FREE = 'AIzaSyFakeOfflineStoryTestKey12345678';

    const db = new NodeSqliteAdapter(':memory:');
    dbs.push(db);
    await db.execAsync(INIT_PRAGMAS_SQL);
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    const capturedPrompts: string[] = [];
    const clientFactory: GeminiClientFactory = () => ({
      models: {
        generateContent: async (req) => {
          capturedPrompts.push(JSON.stringify(req.contents));
          return {
            text: JSON.stringify({
              transcription_user: 'I once fooled my brother with cheap coffee',
              reply_en:
                'Haha, classic trick! Half of flavor is pure expectation anyway.',
              reply_es:
                'Jaja, ¡truco clásico! La mitad del sabor es pura expectativa de todas formas.',
              word_corrections: [],
              corrections: [],
              vocab_highlights: [
                { phrase: 'expectation', translation_es: 'expectativa' },
              ],
            }),
            usageMetadata: {
              promptTokenCount: 90,
              candidatesTokenCount: 45,
              totalTokenCount: 135,
            },
          };
        },
      },
    });

    const story = getMiniStoryById('five_star_dinner')!;
    const gemini = createGeminiService({ db, clientFactory });
    const res = await gemini.evaluateStoryReflection({
      story,
      cefrLevel: 'A2',
      text: 'I once fooled my brother with cheap coffee',
      tutorAvatarStyle: 'alex',
    });

    assert.equal(res.data.reply_en.includes('classic trick'), true);
    assert.equal(res.data.vocab_highlights.length, 1);
    assert.ok(capturedPrompts[0].includes('You are Alex'));
    assert.ok(capturedPrompts[0].includes('never call yourself Maya or Nova'));

    await gemini.evaluateStoryReflection({
      story,
      cefrLevel: 'A2',
      text: 'Same story!',
      tutorAvatarStyle: 'nova',
    });
    assert.ok(capturedPrompts[1].includes('You are Nova'));
  });
});
