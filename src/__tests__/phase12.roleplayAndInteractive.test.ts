import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { resetStoredApiKeysMemoryForTests } from '../config/apiKeyStore';
import {
  deleteRoleplaySession,
  getSavedRoleplaySession,
  listSavedRoleplaySessions,
  saveRoleplaySession,
} from '../db/repositories/roleplaySessionRepo';
import { applyMigrations, INIT_PRAGMAS_SQL } from '../db/schema';
import { seedDatabase } from '../db/seed';
import {
  exportDatabaseBackup,
  importDatabaseBackup,
} from '../services/backupService';
import { validateCurriculum } from '../domain/curriculumSchema';
import {
  buildBotTextSegments,
  buildUserTextSegments,
} from '../domain/interactiveText';
import {
  getRoleplayScenarioById,
  ROLEPLAY_SCENARIOS,
} from '../domain/roleplayScenarios';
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

describe('Phase 12 — Duolingo-style Roleplays, Interactive Vocab/Errors & Answer Explainer (100% offline)', () => {
  it('exposes 10 humorous scenarios with unique IDs, distinct character voices & key vocab', () => {
    assert.equal(ROLEPLAY_SCENARIOS.length, 10);
    const ids = new Set(ROLEPLAY_SCENARIOS.map((s) => s.id));
    assert.equal(ids.size, 10);

    for (const sc of ROLEPLAY_SCENARIOS) {
      assert.ok(sc.character.kokoroVoiceId.startsWith('kokoro:'));
      assert.ok(sc.character.geminiVoice.length > 0);
      assert.ok(sc.character.personalityPromptEn.length > 30);
      assert.ok(sc.keyVocab.length >= 5);
      assert.equal(getRoleplayScenarioById(sc.id)?.id, sc.id);
    }
    assert.equal(getRoleplayScenarioById('does_not_exist'), null);
  });

  it('builds bold vocab segments (longest match, case-insensitive, glossary fallback)', () => {
    const segments = buildBotTextSegments(
      'Hey! Want an iced latte with oat milk, for here or to go?',
      [
        { phrase: 'oat milk', translation_es: 'leche de avena' },
        { phrase: 'iced', translation_es: 'helado' },
      ],
      [
        {
          phrase: 'for here or to go',
          translationEs: 'para tomar aquí o para llevar',
        },
        { phrase: 'iced latte', translationEs: 'latte con hielo' },
      ]
    );

    const vocab = segments.filter((s) => s.kind === 'vocab');
    assert.equal(vocab.length, 3);
    assert.equal(vocab[0].text, 'iced latte');
    if (vocab[0].kind === 'vocab') {
      assert.equal(vocab[0].translationEs, 'latte con hielo');
    }
    assert.equal(vocab[1].text, 'oat milk');
    assert.equal(vocab[2].text, 'for here or to go');
  });

  it('highlights explicit word_corrections and narrows long sentence diffs to wrong words only', () => {
    const explicit = buildUserTextSegments(
      'I am work in software yesterday',
      [
        {
          wrong: 'am work',
          right: 'worked',
          explanation_es: 'Usa pasado simple para acciones terminadas.',
        },
      ],
      []
    );
    const explicitWrong = explicit.filter((s) => s.kind === 'wrong');
    assert.equal(explicitWrong.length, 1);
    assert.equal(explicitWrong[0].text, 'am work');
    if (explicitWrong[0].kind === 'wrong') {
      assert.equal(explicitWrong[0].rightText, 'worked');
    }

    // Fallback: sentence-level correction -> word-level diff extracts only "have" vs "has"
    const diffed = buildUserTextSegments(
      'My neighbor have cheap prices at her shop',
      [],
      [
        {
          original: 'My neighbor have cheap prices at her shop',
          corrected: 'My neighbor has cheap prices at her shop',
          native_way: 'My neighbor has much cheaper prices.',
          explanation_es: 'Tercera persona singular lleva "has".',
          category: 'grammar',
        },
      ]
    );
    const diffWrong = diffed.filter((s) => s.kind === 'wrong');
    assert.equal(diffWrong.length, 1);
    assert.equal(diffWrong[0].text, 'have');
    if (diffWrong[0].kind === 'wrong') {
      assert.equal(diffWrong[0].rightText, 'has');
    }
  });

  it('runs startScenarioRoleplay, sendScenarioRoleplayTurn, and explainUserAnswer offline with 0 real API calls', async () => {
    prevFreeKey = process.env.GEMINI_API_KEY_FREE;
    process.env.GEMINI_API_KEY_FREE = 'AIzaSyFakeOfflineTestKey1234567890';

    const db = new NodeSqliteAdapter(':memory:');
    dbs.push(db);
    await db.execAsync(INIT_PRAGMAS_SQL);
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());

    let callNum = 0;
    const clientFactory: GeminiClientFactory = () => ({
      models: {
        generateContent: async () => {
          callNum += 1;
          if (callNum === 1) {
            return {
              text: JSON.stringify({
                bot_reply_en:
                  "Morning! Welcome to Bean There. Want an iced latte with oat milk, or something strong enough to wake a bear?",
                bot_reply_es_hint:
                  '¡Buenos días! Bienvenido a Bean There. ¿Quieres un latte con hielo y leche de avena o algo lo bastante fuerte para despertar a un oso?',
                transcription_user: '',
                character_mood: 'playful',
                has_errors: false,
                word_corrections: [],
                corrections: [],
                vocab_highlights: [
                  { phrase: 'iced latte', translation_es: 'latte con hielo' },
                  { phrase: 'oat milk', translation_es: 'leche de avena' },
                ],
                mission_progress: 15,
                mission_completed: false,
                completion_feedback_es: null,
              }),
              usageMetadata: {
                promptTokenCount: 100,
                candidatesTokenCount: 60,
                totalTokenCount: 160,
              },
            };
          }
          if (callNum === 2) {
            return {
              text: JSON.stringify({
                bot_reply_en:
                  "Haha, noted—zero sugar! One oat-milk iced latte coming up, no bear required.",
                bot_reply_es_hint:
                  'Jaja, anotado: ¡cero azúcar! Un latte con leche de avena en camino, sin necesidad de oso.',
                transcription_user: 'I want a coffee with oat milk without sugar',
                character_mood: 'laughing',
                has_errors: true,
                word_corrections: [
                  {
                    wrong: 'I want',
                    right: "I'd like / Can I get",
                    explanation_es: 'En cafeterías suena mucho más natural "I\'d like" o "Can I get".',
                  },
                ],
                corrections: [
                  {
                    original: 'I want a coffee',
                    corrected: "I'd like a coffee",
                    native_way: 'Can I get an iced latte with oat milk, sugar-free?',
                    explanation_es: '"I want" suena un poco brusco al pedir.',
                    category: 'vocabulary',
                  },
                ],
                vocab_highlights: [
                  { phrase: 'oat-milk', translation_es: 'de leche de avena' },
                ],
                mission_progress: 100,
                mission_completed: true,
                completion_feedback_es: '¡Pedido resuelto con naturalidad y buen humor!',
              }),
              usageMetadata: {
                promptTokenCount: 120,
                candidatesTokenCount: 70,
                totalTokenCount: 190,
              },
            };
          }
          return {
            text: JSON.stringify({
              verdict_badge: 'almost',
              summary_es:
                'Se entiende perfectamente tu pedido, solo conviene suavizar "I want" por "I\'d like" o "Can I get".',
              natural_version_en: 'Can I get an iced latte with oat milk, sugar-free?',
              breakdown: [
                {
                  phrase: 'I want a coffee',
                  better_way: "I'd like a coffee",
                  reason_es: 'Más cortés y habitual en tiendas.',
                },
              ],
              tip_es: 'En inglés al pedir comida o bebida, usa casi siempre "I\'d like..." o "Can I get...".',
            }),
            usageMetadata: {
              promptTokenCount: 80,
              candidatesTokenCount: 55,
              totalTokenCount: 135,
            },
          };
        },
      },
    });

    const scenario = getRoleplayScenarioById('coffee_shop')!;
    const gemini = createGeminiService({ db, clientFactory });

    const start = await gemini.startScenarioRoleplay({
      scenario,
      cefrLevel: 'A2',
    });
    assert.equal(start.data.character_mood, 'playful');
    assert.equal(start.data.vocab_highlights.length, 2);

    const turn = await gemini.sendScenarioRoleplayTurn({
      scenario,
      cefrLevel: 'A2',
      history: [{ role: 'bot', text: start.data.bot_reply_en }],
      turnNumber: 2,
      text: 'I want a coffee with oat milk without sugar',
    });
    assert.equal(turn.data.mission_completed, true);
    assert.equal(turn.data.word_corrections[0].wrong, 'I want');

    const explain = await gemini.explainUserAnswer({
      userMessageEn: 'I want a coffee with oat milk without sugar',
      previousBotMessageEn: start.data.bot_reply_en,
      contextLabel: 'Roleplay cafetería',
      cefrLevel: 'A2',
      existingCorrections: turn.data.corrections,
    });
    assert.equal(explain.data.verdict_badge, 'almost');
    assert.equal(explain.data.breakdown.length, 1);
  });

  it('persists roleplay chat sessions in SQLite, survives JSON backup/restore, and deletes cleanly on Repasar', async () => {
    const db1 = new NodeSqliteAdapter(':memory:');
    dbs.push(db1);
    await db1.execAsync(INIT_PRAGMAS_SQL);
    await applyMigrations(db1);
    await seedDatabase(db1, loadRealCurriculum());

    const saved = await saveRoleplaySession(db1, {
      scenarioId: 'coffee_shop',
      messages: [
        {
          id: 'm1',
          role: 'bot',
          textEn: 'Morning! Want an iced latte?',
          mood: 'playful',
          revealedText: true,
          revealedTranslation: false,
          vocabHighlights: [
            { phrase: 'iced latte', translation_es: 'latte con hielo' },
          ],
          corrections: [],
        },
        {
          id: 'm2',
          role: 'user',
          textEn: 'I want an iced latte please',
          revealedText: true,
          revealedTranslation: false,
          wordCorrections: [
            {
              wrong: 'I want',
              right: "I'd like",
              explanation_es: 'Más amable en cafeterías.',
            },
          ],
          corrections: [],
        },
      ],
      turnNumber: 2,
      progressPct: 45,
      completed: false,
      completedFeedback: null,
      xpAwardedTotal: 0,
    });

    assert.equal(saved.scenarioId, 'coffee_shop');
    assert.equal(saved.progressPct, 45);
    assert.equal(saved.messages.length, 2);

    const list1 = await listSavedRoleplaySessions(db1);
    assert.equal(list1.length, 1);
    assert.equal(list1[0].turnNumber, 2);

    const backup = await exportDatabaseBackup(db1);
    assert.equal(backup.snapshot.tables.roleplay_sessions.length, 1);

    const db2 = new NodeSqliteAdapter(':memory:');
    dbs.push(db2);
    await db2.execAsync(INIT_PRAGMAS_SQL);
    await applyMigrations(db2);
    await importDatabaseBackup(db2, backup.json);

    const restored = await getSavedRoleplaySession(db2, 'coffee_shop');
    assert.ok(restored);
    assert.equal(restored.progressPct, 45);
    assert.equal(restored.messages[1].wordCorrections?.[0]?.wrong, 'I want');

    await deleteRoleplaySession(db2, 'coffee_shop');
    assert.equal(await getSavedRoleplaySession(db2, 'coffee_shop'), null);
    assert.equal((await listSavedRoleplaySessions(db2)).length, 0);
  });
});
