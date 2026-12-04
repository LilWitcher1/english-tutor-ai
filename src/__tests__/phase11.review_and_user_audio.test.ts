import assert from 'node:assert/strict';
import type { AudioStatus } from 'expo-audio';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { resetStoredApiKeysMemoryForTests } from '../config/apiKeyStore';
import { getUnitById } from '../db/repositories/curriculumRepo';
import { getProfile } from '../db/repositories/profileRepo';
import { applyMigrations, INIT_PRAGMAS_SQL } from '../db/schema';
import { seedDatabase } from '../db/seed';
import {
  REVIEW_MAX_TURNS,
  REVIEW_MIN_TURNS,
} from '../domain/acquisitionHelpers';
import { validateCurriculum } from '../domain/curriculumSchema';
import { applyPlacementResult } from '../domain/placementEngine';
import { applyTurnProgress } from '../domain/progressionEngine';
import {
  createGeminiService,
  resetFreeKeyCooldownForTests,
  type GeminiClientFactory,
  type GeminiClientLike,
} from '../services/geminiService';
import {
  buildContextPacketFromDb,
  buildTutorSystemInstruction,
} from '../services/promptBuilder';
import {
  playUserRecordedBase64,
  stopTutorSpeech,
  type AudioPlayerLike,
  type TtsCacheStorageLike,
} from '../services/ttsService';
import { NodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

function loadRealCurriculum() {
  const filePath = path.resolve(process.cwd(), 'curriculum_a0_c2.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return validateCurriculum(raw);
}

async function createB1Db(): Promise<NodeSqliteAdapter> {
  const db = new NodeSqliteAdapter(':memory:');
  await db.execAsync(INIT_PRAGMAS_SQL);
  await applyMigrations(db);
  await seedDatabase(db, loadRealCurriculum());
  await applyPlacementResult(db, { cefrLevel: 'B1' });
  return db;
}

const dbs: NodeSqliteAdapter[] = [];
let prevFreeKey: string | undefined;

afterEach(async () => {
  await stopTutorSpeech();
  while (dbs.length > 0) {
    dbs.pop()?.close();
  }
  resetFreeKeyCooldownForTests();
  resetStoredApiKeysMemoryForTests();
  if (prevFreeKey !== undefined) {
    process.env.GEMINI_API_KEY_FREE = prevFreeKey;
    prevFreeKey = undefined;
  } else {
    delete process.env.GEMINI_API_KEY_FREE;
  }
});

describe('Phase 11 — Guided Multi-Turn Unit Review (at Lesson CEFR) & User Voice Playback', () => {
  it('calibrates unit_review context strictly to the reviewed unit CEFR level and prevents 1-turn finish', async () => {
    const db = await createB1Db();
    dbs.push(db);

    const a0Unit = await getUnitById(db, 'A0-01');
    assert.ok(a0Unit);
    assert.equal(a0Unit.status, 'mastered');
    assert.equal(a0Unit.cefr_level, 'A0');

    const packet = await buildContextPacketFromDb(db, {
      practiceMode: 'unit_review',
      reviewTurnNumber: 2,
      overrideUnit: a0Unit,
    });

    assert.equal(packet.modo_practica, 'unit_review');
    assert.equal(packet.nivel_actual, 'A0');
    assert.ok(packet.politica_idioma.includes('A0-A1'));
    assert.equal(packet.unidad_en_curso.challenge_mode, false);
    assert.equal(
      packet.ultimas_10_unidades_dominadas_NO_REPETIR.some((s) =>
        s.startsWith('A0-01 ')
      ),
      false
    );
    assert.deepEqual(packet.review_state, {
      active: true,
      current_turn: 2,
      min_turns: REVIEW_MIN_TURNS,
      max_turns: REVIEW_MAX_TURNS,
      student_profile_level: 'B1',
    });

    const systemText = buildTutorSystemInstruction(packet);
    assert.ok(systemText.includes('MODO REPASO GUIADO MULTI-TURNO'));
    assert.ok(systemText.includes('PROHIBIDO dar por terminado el repaso tras 1–4 respuestas'));
    assert.ok(systemText.includes('NO subas la dificultad'));

    // applyTurnProgress in unit_review grants side XP without altering A0-01 mastery_score (100)
    const beforeXp = (await getProfile(db)).xp;
    const prog = await applyTurnProgress(db, {
      unitId: 'A0-01',
      practiceMode: 'unit_review',
      response: {
        tutor_reply_en: 'Great! What is your name?',
        tutor_reply_es_hint: '¡Genial! ¿Cómo te llamas?',
        transcription_user: 'Hello!',
        has_errors: false,
        corrections: [],
        pronunciation_feedback: '',
        pronunciation_tip: null,
        uk_difference: null,
        connected_speech_tip: null,
        turn_8_mini_summary: null,
        session_chunks: undefined,
        chunks_used_correctly: [],
        roleplay_mission: null,
        drill_turn_passed: null,
        tutor_emotion: 'happy',
        unit_progress_delta: 25,
        unit_mastered: true,
        mini_challenge_score: 95,
        resolved_mistake_ids: [],
      },
    });
    assert.equal(prog.newScore, 100);
    assert.equal(prog.masteredNow, false);
    assert.equal((await getProfile(db)).xp, beforeXp + 10);
  });

  it('injects multi-turn review cues in geminiService greeting and turn 2 vs final turn 6', async () => {
    const db = await createB1Db();
    dbs.push(db);
    prevFreeKey = process.env.GEMINI_API_KEY_FREE;
    process.env.GEMINI_API_KEY_FREE = 'AIzaSyFakeFreeKeyPhase11Test1234567890';

    const capturedPrompts: string[] = [];
    const fakeFactory: GeminiClientFactory = (): GeminiClientLike => ({
      models: {
        async generateContent(params) {
          capturedPrompts.push(JSON.stringify(params.contents));
          return {
            text: JSON.stringify({
              tutor_reply_en: 'Hello! How do you say good morning?',
              tutor_reply_es_hint: '¡Hola! ¿Cómo se dice buenos días?',
              transcription_user: 'Good morning!',
              has_errors: false,
              corrections: [],
              pronunciation_feedback: '',
              pronunciation_tip: null,
              uk_difference: null,
              connected_speech_tip: null,
              turn_8_mini_summary: null,
              session_chunks: null,
              chunks_used_correctly: [],
              roleplay_mission: null,
              drill_turn_passed: null,
              tutor_emotion: 'happy',
              unit_progress_delta: 0,
              unit_mastered: false,
              mini_challenge_score: 0,
              resolved_mistake_ids: [],
            }),
            usageMetadata: {
              promptTokenCount: 50,
              candidatesTokenCount: 25,
              totalTokenCount: 75,
            },
          };
        },
      },
    });

    const a0Unit = await getUnitById(db, 'A0-01');
    assert.ok(a0Unit);
    const service = createGeminiService({
      db,
      clientFactory: fakeFactory,
    });

    const packet1 = await buildContextPacketFromDb(db, {
      practiceMode: 'unit_review',
      reviewTurnNumber: 1,
      overrideUnit: a0Unit,
    });
    await service.generateGreeting(packet1);
    assert.ok(capturedPrompts[0].includes('GUIDED REVIEW MODE (A0-01, level A0)'));

    const packet2 = await buildContextPacketFromDb(db, {
      practiceMode: 'unit_review',
      reviewTurnNumber: 2,
      overrideUnit: a0Unit,
    });
    await service.sendTutorTurn({
      packet: packet2,
      recentTurns: [],
      text: 'Hello!',
      turnNumberInSession: 2,
    });
    assert.ok(capturedPrompts[1].includes('NO cierres aún el repaso'));

    const packet6 = await buildContextPacketFromDb(db, {
      practiceMode: 'unit_review',
      reviewTurnNumber: REVIEW_MAX_TURNS,
      overrideUnit: a0Unit,
    });
    await service.sendTutorTurn({
      packet: packet6,
      recentTurns: [],
      text: 'See you tomorrow!',
      turnNumberInSession: 6,
    });
    assert.ok(capturedPrompts[2].includes(`Turno final ${REVIEW_MAX_TURNS}/${REVIEW_MAX_TURNS}`));
  });

  it('plays and stops a recorded user voice clip cleanly via playUserRecordedBase64', async () => {
    let writtenKey = '';
    let playedRate = 0;
    let playCalled = false;
    let paused = false;
    let removed = false;
    const playbackListeners: Array<
      (status: Pick<AudioStatus, 'didJustFinish' | 'error'>) => void
    > = [];

    const fakeStorage: TtsCacheStorageLike = {
      async writeWavBase64(fileKey) {
        writtenKey = fileKey;
        return 'file:///mock/user_replay_clip.m4a';
      },
      exists: () => true,
      deleteFile: () => {},
    };

    const fakePlayer: AudioPlayerLike = {
      shouldCorrectPitch: false,
      replace: () => {},
      seekTo: async () => {},
      setPlaybackRate: (rate) => {
        playedRate = rate;
      },
      play: () => {
        playCalled = true;
      },
      pause: () => {
        paused = true;
      },
      remove: () => {
        removed = true;
      },
      addListener: (_evt, cb) => {
        playbackListeners.push(cb);
        return { remove: () => {} };
      },
    };

    let started = false;
    let done = false;
    await playUserRecordedBase64(
      {
        base64: Buffer.from('mock-m4a-bytes').toString('base64'),
        mimeType: 'audio/m4a',
        rate: 0.75,
      },
      {
        onStart: () => {
          started = true;
        },
        onDone: () => {
          done = true;
        },
      },
      {
        cacheStorage: fakeStorage,
        setPlaybackAudioMode: async () => {},
        createAudioPlayer: () => fakePlayer,
      }
    );

    assert.equal(writtenKey, 'user_replay_clip');
    assert.equal(playedRate, 0.75);
    assert.equal(playCalled, true);
    assert.equal(started, true);

    for (const cb of playbackListeners) {
      cb({ didJustFinish: true, error: null as unknown as string });
    }
    assert.equal(done, true);

    await stopTutorSpeech();
    assert.equal(paused, true);
    assert.equal(removed, true);
  });
});
