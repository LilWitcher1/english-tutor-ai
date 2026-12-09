import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { getProfile, updateProfileSettings } from '../db/repositories/profileRepo';
import {
  applyMigrations,
  MIGRATION_V2_SQL,
  MIGRATION_V3_SQL,
  MIGRATION_V4_USAGE_LOG_SQL,
  SCHEMA_V1_SQL,
  SCHEMA_VERSION,
} from '../db/schema';
import { seedDatabase } from '../db/seed';
import {
  AVATAR_STYLE_OPTIONS,
  getAvatarStyleMeta,
  getExpressionGeometry,
  resolveAvatarState,
} from '../domain/avatarConfig';
import { validateCurriculum } from '../domain/curriculumSchema';
import { TutorTurnResponseZodSchema } from '../domain/tutorSchemas';
import { TUTOR_EMOTIONS } from '../domain/types';
import { wrapPcm16ToWav } from '../services/audioUtils';
import { bytesToBase64 } from '../services/audioUtils';
import {
  exportDatabaseBackup,
  importDatabaseBackup,
} from '../services/backupService';
import {
  buildContextPacketFromDb,
  buildTutorSystemInstruction,
} from '../services/promptBuilder';
import {
  clearTtsAudioCache,
  configureTtsDependencies,
  isTtsSpeaking,
  resetTtsDependencies,
  speakTutorText,
  stopTutorSpeech,
  subscribeTtsSpeaking,
} from '../services/ttsService';
import { NodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

function loadRealCurriculum() {
  const filePath = path.resolve(process.cwd(), 'curriculum_a0_c2.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return validateCurriculum(raw);
}

describe('Phase 6 — Expressive 2D Avatar, Tutor Emotions/Humor, Migration V5 & Live TTS State (100% offline mocks)', () => {
  const openDbs: NodeSqliteAdapter[] = [];

  function createDb(): NodeSqliteAdapter {
    const db = new NodeSqliteAdapter(':memory:');
    openDbs.push(db);
    return db;
  }

  afterEach(async () => {
    await stopTutorSpeech();
    resetTtsDependencies();
    clearTtsAudioCache();
    while (openDbs.length > 0) {
      openDbs.pop()?.close();
    }
  });

  it('upgrades SQLite V4->V5 cleanly, defaults avatar prefs, persists changes, and round-trips V4/V5 backups', async () => {
    const db = createDb();
    await db.execAsync('PRAGMA foreign_keys = ON;');
    await db.execAsync(`
      CREATE TABLE schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
    `);
    await db.execAsync(SCHEMA_V1_SQL);
    await db.runAsync('INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?)', [
      '2026-11-28T00:00:00.000Z',
    ]);
    await db.execAsync(MIGRATION_V2_SQL);
    await db.runAsync('INSERT INTO schema_migrations (version, applied_at) VALUES (2, ?)', [
      '2026-11-29T00:00:00.000Z',
    ]);
    await db.execAsync(MIGRATION_V3_SQL);
    await db.runAsync('INSERT INTO schema_migrations (version, applied_at) VALUES (3, ?)', [
      '2026-11-29T12:00:00.000Z',
    ]);
    await db.execAsync(
      "ALTER TABLE user_profile ADD COLUMN tts_engine TEXT NOT NULL DEFAULT 'gemini_tts' CHECK (tts_engine IN ('gemini_tts', 'local_speech'));"
    );
    await db.execAsync(
      "ALTER TABLE user_profile ADD COLUMN gemini_tts_voice TEXT NOT NULL DEFAULT 'Kore';"
    );
    await db.execAsync(MIGRATION_V4_USAGE_LOG_SQL);
    await db.runAsync('INSERT INTO schema_migrations (version, applied_at) VALUES (4, ?)', [
      '2026-11-30T00:00:00.000Z',
    ]);

    await seedDatabase(db, loadRealCurriculum());
    await db.runAsync("UPDATE user_profile SET xp = 510 WHERE id = 1");

    await applyMigrations(db);
    assert.ok(SCHEMA_VERSION >= 5);

    const upgraded = await getProfile(db);
    assert.equal(upgraded.xp, 510);
    assert.equal(upgraded.avatar_enabled, true);
    assert.equal(upgraded.avatar_style, 'alex');

    const updated = await updateProfileSettings(db, {
      avatar_enabled: false,
      avatar_style: 'nova',
    });
    assert.equal(updated.avatar_enabled, false);
    assert.equal(updated.avatar_style, 'nova');

    // Backup round-trip preserves V5 avatar fields
    const exported = await exportDatabaseBackup(db);
    const destDb = createDb();
    await applyMigrations(destDb);
    await importDatabaseBackup(destDb, exported.json);
    const restored = await getProfile(destDb);
    assert.equal(restored.avatar_enabled, false);
    assert.equal(restored.avatar_style, 'nova');

    // Older V4 backup JSON without avatar_enabled/avatar_style also imports cleanly
    const legacySnapshot = JSON.parse(exported.json) as {
      tables: { user_profile: Array<Record<string, unknown>> };
    };
    delete legacySnapshot.tables.user_profile[0].avatar_enabled;
    delete legacySnapshot.tables.user_profile[0].avatar_style;
    const legacyDb = createDb();
    await applyMigrations(legacyDb);
    await importDatabaseBackup(legacyDb, JSON.stringify(legacySnapshot));
    const legacyRestored = await getProfile(legacyDb);
    assert.equal(legacyRestored.avatar_enabled, true);
    assert.equal(legacyRestored.avatar_style, 'alex');
  });

  it('validates all 8 tutor_emotion values in TutorTurnResponseZodSchema and includes humor rule in promptBuilder', async () => {
    for (const emotion of TUTOR_EMOTIONS) {
      const parsed = TutorTurnResponseZodSchema.parse({
        tutor_reply_en: 'No worries, even coffee needs a second try!',
        tutor_reply_es_hint: 'Sin problema, hasta el café necesita otro intento.',
        transcription_user: 'I go yesterday.',
        has_errors: true,
        corrections: [],
        pronunciation_feedback: '',
        tutor_emotion: emotion,
        unit_progress_delta: 10,
        unit_mastered: false,
        mini_challenge_score: 0,
        resolved_mistake_ids: [],
      });
      assert.equal(parsed.tutor_emotion, emotion);
    }

    // Null or omitted remains optional/backwards-compatible
    const withoutEmotion = TutorTurnResponseZodSchema.parse({
      tutor_reply_en: 'Hello!',
      tutor_reply_es_hint: '¡Hola!',
      transcription_user: '',
      has_errors: false,
      corrections: [],
      pronunciation_feedback: '',
      tutor_emotion: null,
      unit_progress_delta: 0,
      unit_mastered: false,
      mini_challenge_score: 0,
      resolved_mistake_ids: [],
    });
    assert.equal(withoutEmotion.tutor_emotion, undefined);

    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());
    const packet = await buildContextPacketFromDb(db);
    const instruction = buildTutorSystemInstruction(packet);
    assert.ok(instruction.includes('HUMOR NATURAL Y "tutor_emotion"'));
    assert.ok(instruction.includes('playful'));
    assert.ok(instruction.includes('laughing'));
  });

  it('resolves avatar live states (listening > thinking > speaking > idle) and expressive geometries cleanly', () => {
    assert.equal(AVATAR_STYLE_OPTIONS.length, 3);
    assert.equal(getAvatarStyleMeta('maya').name, 'Maya');
    assert.equal(getAvatarStyleMeta('nova').isBot, true);

    assert.equal(
      resolveAvatarState({ isRecording: true, isThinking: true, isSpeaking: true }),
      'listening'
    );
    assert.equal(
      resolveAvatarState({ isRecording: false, isThinking: true, isSpeaking: true }),
      'thinking'
    );
    assert.equal(
      resolveAvatarState({ isRecording: false, isThinking: false, isSpeaking: true }),
      'speaking'
    );
    assert.equal(
      resolveAvatarState({ isRecording: false, isThinking: false, isSpeaking: false }),
      'idle'
    );

    const playfulIdle = getExpressionGeometry('idle', 'playful', false, 0);
    assert.equal(playfulIdle.rightEye, 'wink');
    assert.equal(playfulIdle.mouthShape, 'smirk');

    const laughingIdle = getExpressionGeometry('idle', 'laughing', false, 0);
    assert.equal(laughingIdle.leftEye, 'happyArc');
    assert.equal(laughingIdle.mouthShape, 'laughOpen');
    assert.equal(laughingIdle.sparkleVisible, true);

    const proudIdle = getExpressionGeometry('idle', 'proud', false, 0);
    assert.equal(proudIdle.sparkleVisible, true);
    assert.ok(proudIdle.blushOpacity > 0);

    const surprisedIdle = getExpressionGeometry('idle', 'surprised', false, 0);
    assert.equal(surprisedIdle.leftEye, 'wide');
    assert.equal(surprisedIdle.mouthShape, 'surprisedO');

    const thinkingState = getExpressionGeometry('thinking', 'neutral', false, 0);
    assert.equal(thinkingState.thoughtDotsVisible, true);
    assert.equal(thinkingState.mouthShape, 'flat');

    // Blinking closes open/wide eyes
    const blinked = getExpressionGeometry('listening', 'neutral', true, 0);
    assert.equal(blinked.leftEye, 'closed');
    assert.equal(blinked.rightEye, 'closed');

    // Speaking cycles mouth phases smoothly
    const speak1 = getExpressionGeometry('speaking', 'happy', false, 1);
    const speak2 = getExpressionGeometry('speaking', 'happy', false, 2);
    assert.equal(speak1.mouthShape, 'speakMedium');
    assert.equal(speak2.mouthShape, 'speakWide');
  });

  it('emits real-time TTS speaking state via subscribeTtsSpeaking on start, finish, and stop interruption', async () => {
    const sampleWavBase64 = bytesToBase64(
      wrapPcm16ToWav(new Uint8Array(2400), 24000, 1)
    );
    let capturedListener:
      | ((status: { didJustFinish: boolean; error: string | null }) => void)
      | null = null;
    const transitions: boolean[] = [];
    const unsubscribe = subscribeTtsSpeaking((val) => {
      transitions.push(val);
    });

    configureTtsDependencies({
      setPlaybackAudioMode: async () => {},
      cacheStorage: {
        writeWavBase64: async (k) => `file:///mock/${k}.wav`,
        exists: () => false,
        deleteFile: () => {},
      },
      createAudioPlayer: () => ({
        shouldCorrectPitch: false,
        replace: () => {},
        seekTo: async () => {},
        setPlaybackRate: () => {},
        play: () => {},
        pause: () => {},
        remove: () => {},
        addListener: (_evt, cb) => {
          capturedListener = cb;
          return { remove: () => {} };
        },
      }),
    });

    assert.equal(isTtsSpeaking(), false);

    await speakTutorText('Humor makes English stick better!', {
      rate: 1.0,
      language: 'en-US',
      engine: 'gemini_tts',
      geminiVoice: 'Kore',
      geminiService: {
        synthesizeSpeech: async () => ({
          audioBase64: sampleWavBase64,
          mimeType: 'audio/wav',
          keyTier: 'free',
          model: 'gemini-3.8-flash-lite-tts',
          usage: {
            inputTokens: 10,
            outputTokens: 30,
            thoughtTokens: 0,
            totalTokens: 40,
          },
          audioDurationMs: 800,
        }),
      },
    });

    assert.equal(isTtsSpeaking(), true);
    assert.deepEqual(transitions, [true]);

    // Natural playback completion sets speaking=false
    const emitPlaybackStatus = capturedListener as
      | ((status: { didJustFinish: boolean; error: string | null }) => void)
      | null;
    emitPlaybackStatus?.({ didJustFinish: true, error: null });
    assert.equal(isTtsSpeaking(), false);
    assert.deepEqual(transitions, [true, false]);

    // Replay / new playback interrupted by stopTutorSpeech() also resets speaking=false
    await speakTutorText('Another playful phrase!', {
      rate: 1.0,
      language: 'en-US',
      engine: 'gemini_tts',
      geminiVoice: 'Kore',
      geminiService: {
        synthesizeSpeech: async () => ({
          audioBase64: sampleWavBase64,
          mimeType: 'audio/wav',
          keyTier: 'free',
          model: 'gemini-3.8-flash-lite-tts',
          usage: {
            inputTokens: 10,
            outputTokens: 30,
            thoughtTokens: 0,
            totalTokens: 40,
          },
          audioDurationMs: 800,
        }),
      },
    });
    assert.equal(isTtsSpeaking(), true);
    await stopTutorSpeech();
    assert.equal(isTtsSpeaking(), false);
    assert.deepEqual(transitions, [true, false, true, false]);

    unsubscribe();
  });

  it('injects active avatar miniature identity (Alex/Maya/Nova) into tutor prompts and TBLT roleplay mission', async () => {
    const db = createDb();
    await applyMigrations(db);
    const curriculum = loadRealCurriculum();
    await seedDatabase(db, curriculum);

    const { buildDefaultRoleplayMission } = await import(
      '../domain/acquisitionHelpers'
    );

    // Default avatar is Alex
    const alexPacket = await buildContextPacketFromDb(db);
    assert.equal(alexPacket.preferencias_tutor.avatar_style, 'alex');
    assert.equal(alexPacket.preferencias_tutor.tutor_name, 'Alex');
    const alexInstruction = buildTutorSystemInstruction(alexPacket);
    assert.ok(alexInstruction.includes('Eres Alex,'));
    assert.ok(alexInstruction.includes('miniatura que el alumno ve ahora mismo es "Alex"'));
    assert.ok(alexInstruction.includes('Maya ni Nova'));

    // Switching miniature to Maya updates packet + prompt identity cleanly
    await updateProfileSettings(db, { avatar_style: 'maya' });
    const mayaPacket = await buildContextPacketFromDb(db);
    assert.equal(mayaPacket.preferencias_tutor.avatar_style, 'maya');
    assert.equal(mayaPacket.preferencias_tutor.tutor_name, 'Maya');
    const mayaInstruction = buildTutorSystemInstruction(mayaPacket);
    assert.ok(mayaInstruction.includes('Eres Maya,'));
    assert.ok(mayaInstruction.includes('miniatura que el alumno ve ahora mismo es "Maya"'));
    assert.ok(mayaInstruction.includes('Alex ni Nova'));

    // Challenge-mode TBLT mission also keeps the active avatar name (Nova)
    await updateProfileSettings(db, { avatar_style: 'nova' });
    const challengeUnit = {
      ...curriculum.units[0],
      mastery_score: 85,
      status: 'in_progress' as const,
      completed_at: null,
    };
    const novaPacket = await buildContextPacketFromDb(db, {
      overrideUnit: challengeUnit,
      roleplayTurnNumber: 1,
    });
    const novaInstruction = buildTutorSystemInstruction(novaPacket);
    assert.ok(novaInstruction.includes('MANTENIENDO tu nombre visible "Nova"'));
    const defaultMission = buildDefaultRoleplayMission(challengeUnit, 'maya');
    assert.ok(defaultMission.tutor_persona.startsWith('Maya · '));
  });
});
