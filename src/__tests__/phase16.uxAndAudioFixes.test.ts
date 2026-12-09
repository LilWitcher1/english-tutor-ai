import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { updateProfileSettings } from '../db/repositories/profileRepo';
import { applyMigrations } from '../db/schema';
import { seedDatabase } from '../db/seed';
import {
  isUnintelligibleAudioResponse,
  NO_AUDIO_LABEL_ES,
  resolveCorrectedFullSentence,
} from '../domain/audioTurnHelpers';
import { validateCurriculum } from '../domain/curriculumSchema';
import {
  enforceSpeakerIdentity,
  sanitizeRoleplayMissionPersona,
} from '../domain/identityGuard';
import {
  AudioSilenceError,
  createManualAudioRecorder,
  SILENCE_PEAK_LEVEL_THRESHOLD,
} from '../services/audioService';
import {
  createGeminiService,
  resetFreeKeyCooldownForTests,
} from '../services/geminiService';
import { buildContextPacketFromDb } from '../services/promptBuilder';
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

describe('Phase 16 — Avatar Identity Guard, Audio Silence & Corrected Sentence Practice (100% offline mocks)', () => {
  const openDbs: NodeSqliteAdapter[] = [];

  function createDb(): NodeSqliteAdapter {
    const db = new NodeSqliteAdapter(':memory:');
    openDbs.push(db);
    return db;
  }

  afterEach(() => {
    resetFreeKeyCooldownForTests();
    while (openDbs.length > 0) {
      openDbs.pop()?.close();
    }
  });

  it('enforceSpeakerIdentity fixes self-introduction mismatches in EN/ES without touching third-person mentions', () => {
    const greetingEn =
      "Hey there! Welcome. I'm your new manager, Alex, and I heard you just moved.";
    const fixedEn = enforceSpeakerIdentity(greetingEn, 'Maya', ['Alex', 'Nova']);
    assert.equal(
      fixedEn,
      "Hey there! Welcome. I'm your new manager, Maya, and I heard you just moved."
    );

    const greetingEs = '¡Hola! Soy tu nuevo gerente, Alex, bienvenido.';
    const fixedEs = enforceSpeakerIdentity(greetingEs, 'Maya', ['Alex', 'Nova']);
    assert.equal(
      fixedEs,
      '¡Hola! Soy tu nuevo gerente, Maya, bienvenido.'
    );

    const thirdPerson = 'My friend Alex called yesterday to check on me.';
    assert.equal(
      enforceSpeakerIdentity(thirdPerson, 'Maya', ['Alex', 'Nova']),
      thirdPerson
    );

    const missionPersona = sanitizeRoleplayMissionPersona(
      'Alex, café barista',
      'Sam',
      ['Alex', 'Maya', 'Nova']
    );
    assert.equal(missionPersona, 'Sam, café barista');
  });

  it('GeminiService reinforces active Maya identity in challenge_mode greetings and sanitizes model slip-ups', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());
    await updateProfileSettings(db, { avatar_style: 'maya' });
    await db.runAsync(
      "UPDATE curriculum_units SET mastery_score = 75 WHERE id = 'A0-01'"
    );

    const packet = await buildContextPacketFromDb(db, {
      practiceMode: 'normal_unit',
      turnNumberInWindow: 1,
    });
    assert.equal(packet.preferencias_tutor.tutor_name, 'Maya');
    assert.equal(packet.unidad_en_curso.challenge_mode, true);

    let seenPrompt = '';
    const gemini = createGeminiService({
      db,
      keysProvider: () => ({ freeKey: 'mock-free-key', paidKey: null }),
      clientFactory: () => ({
        models: {
          generateContent: async (params) => {
            seenPrompt = Array.isArray(params.contents)
              ? params.contents
                  .map((c) => {
                    if (typeof c === 'string') return c;
                    if (c && typeof c === 'object' && 'parts' in c && Array.isArray(c.parts)) {
                      return c.parts
                        .map((p) =>
                          p && typeof p === 'object' && 'text' in p
                            ? String(p.text ?? '')
                            : ''
                        )
                        .join(' ');
                    }
                    if (c && typeof c === 'object' && 'text' in c) {
                      return String(c.text ?? '');
                    }
                    return '';
                  })
                  .join('\n')
              : String(params.contents);
            return {
              text: JSON.stringify({
                tutor_reply_en:
                  "Hey there! Welcome. I'm your new manager, Alex, how are you holding up?",
                tutor_reply_es_hint:
                  '¡Hola! Bienvenido. Soy tu nuevo gerente, Alex, ¿cómo lo llevas?',
                transcription_user: '',
                audio_unintelligible: false,
                has_errors: false,
                corrected_full_sentence_en: null,
                corrections: [],
                pronunciation_feedback: '',
                roleplay_mission: {
                  tutor_persona: 'Alex, office manager',
                  user_mission_es: 'Preséntate en la oficina.',
                  success_criteria_es: 'Completa la charla.',
                },
                tutor_emotion: 'happy',
                unit_progress_delta: 0,
                unit_mastered: false,
                mini_challenge_score: 0,
                resolved_mistake_ids: [],
              }),
              usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50 },
            };
          },
        },
      }),
    });

    const greeting = await gemini.generateGreeting(packet);
    assert.ok(seenPrompt.includes('You are "Maya"'));
    assert.ok(greeting.data.tutor_reply_en.includes('manager, Maya'));
    assert.ok(!greeting.data.tutor_reply_en.includes('Alex'));
    assert.ok(greeting.data.tutor_reply_es_hint.includes('gerente, Maya'));
    assert.equal(
      greeting.data.roleplay_mission?.tutor_persona,
      'Maya, office manager'
    );
  });

  it('GeminiService clamps progress/drill on audio_unintelligible=true and parses corrected_full_sentence_en', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());
    const packet = await buildContextPacketFromDb(db, {
      practiceMode: 'mistake_drill',
      turnNumberInWindow: 1,
    });

    let mode: 'silent' | 'corrected' = 'silent';
    const gemini = createGeminiService({
      db,
      keysProvider: () => ({ freeKey: 'mock-free-key', paidKey: null }),
      clientFactory: () => ({
        models: {
          generateContent: async () => ({
            text:
              mode === 'silent'
                ? JSON.stringify({
                    tutor_reply_en: "I couldn't hear anything. Please try again!",
                    tutor_reply_es_hint: 'No escuché nada. ¡Inténtalo de nuevo!',
                    transcription_user: '',
                    audio_unintelligible: true,
                    has_errors: true,
                    corrected_full_sentence_en: 'Hallucinated answer',
                    corrections: [],
                    pronunciation_feedback: '',
                    drill_turn_passed: true,
                    unit_progress_delta: 20,
                    unit_mastered: true,
                    mini_challenge_score: 95,
                    resolved_mistake_ids: [1, 2],
                  })
                : JSON.stringify({
                    tutor_reply_en: 'Almost there! Try using present perfect continuous.',
                    tutor_reply_es_hint: '¡Casi! Prueba con present perfect continuous.',
                    transcription_user: 'I learn English since last year.',
                    audio_unintelligible: false,
                    has_errors: true,
                    corrected_full_sentence_en:
                      "I've been learning English since last year.",
                    corrections: [
                      {
                        original: 'I learn',
                        corrected: 'I have been learning',
                        native_way: "I've been learning",
                        explanation_es: 'Usa present perfect continuous con since.',
                        category: 'grammar',
                      },
                    ],
                    pronunciation_feedback: '',
                    drill_turn_passed: false,
                    unit_progress_delta: 10,
                    unit_mastered: false,
                    mini_challenge_score: 0,
                    resolved_mistake_ids: [],
                  }),
            usageMetadata: { promptTokenCount: 90, candidatesTokenCount: 40 },
          }),
        },
      }),
    });

    const silentRes = await gemini.sendTutorTurn({
      packet,
      recentTurns: [],
      audio: { base64: 'QUFBQUFBQUFBQUFBQUFB', mimeType: 'audio/m4a', durationMs: 1200 },
    });
    assert.equal(silentRes.data.audio_unintelligible, true);
    assert.equal(silentRes.data.transcription_user, '');
    assert.equal(silentRes.data.unit_progress_delta, 0);
    assert.equal(silentRes.data.unit_mastered, false);
    assert.equal(silentRes.data.mini_challenge_score, 0);
    assert.equal(silentRes.data.drill_turn_passed, false);
    assert.deepEqual(silentRes.data.resolved_mistake_ids, []);
    assert.equal(silentRes.data.corrected_full_sentence_en, null);

    mode = 'corrected';
    const fixedRes = await gemini.sendTutorTurn({
      packet,
      recentTurns: [],
      audio: { base64: 'QUFBQUFBQUFBQUFBQUFB', mimeType: 'audio/m4a', durationMs: 2100 },
    });
    assert.equal(fixedRes.data.audio_unintelligible, false);
    assert.equal(
      fixedRes.data.corrected_full_sentence_en,
      "I've been learning English since last year."
    );
  });

  it('ManualAudioRecorder rejects completely silent metering with AudioSilenceError while allowing spoken or unmetered clips', async () => {
    const createMockRecorder = (metering: number | undefined) =>
      createManualAudioRecorder({
        requestPermission: async () => true,
        setAudioModeRecording: async () => {},
        createRecorder: () => {
          let rec = false;
          return {
            isRecording: rec,
            uri: 'file:///cache/test.m4a',
            prepareToRecordAsync: async () => {},
            record: () => {
              rec = true;
            },
            stop: async () => {
              rec = false;
            },
            getStatus: () => ({
              isRecording: rec,
              durationMillis: 1400,
              metering,
              url: 'file:///cache/test.m4a',
            }),
          };
        },
        readFileAsBase64: async () => 'QUFBQUFBQUFBQUFBQUFBQQ==',
        deleteFile: () => {},
      });

    assert.ok(SILENCE_PEAK_LEVEL_THRESHOLD > 0);

    const silentRecorder = createMockRecorder(-60);
    await silentRecorder.startRecording();
    await assert.rejects(
      () => silentRecorder.stopRecording(),
      (err: unknown) => err instanceof AudioSilenceError
    );

    const spokenRecorder = createMockRecorder(-20);
    await spokenRecorder.startRecording();
    const spokenClip = await spokenRecorder.stopRecording();
    assert.equal(spokenClip.durationMs, 1400);

    const unmeteredRecorder = createMockRecorder(undefined);
    await unmeteredRecorder.startRecording();
    const unmeteredClip = await unmeteredRecorder.stopRecording();
    assert.equal(unmeteredClip.durationMs, 1400);
  });

  it('isUnintelligibleAudioResponse and resolveCorrectedFullSentence handle silent, corrected, and clean turns accurately', () => {
    assert.equal(
      isUnintelligibleAudioResponse({
        sentAudio: true,
        audioUnintelligible: false,
        transcriptionUser: '[Sin audio detectado]',
      }),
      true
    );
    assert.equal(
      isUnintelligibleAudioResponse({
        sentAudio: false,
        audioUnintelligible: false,
        transcriptionUser: '',
      }),
      false
    );
    assert.equal(NO_AUDIO_LABEL_ES.includes('No hay audio'), true);

    assert.equal(
      resolveCorrectedFullSentence({
        sentAudio: true,
        isUnintelligible: true,
        userText: NO_AUDIO_LABEL_ES,
        correctedFullSentenceEn: "I've been learning English.",
      }),
      null
    );

    assert.equal(
      resolveCorrectedFullSentence({
        sentAudio: true,
        isUnintelligible: false,
        userText: 'I am agree with you.',
        correctedFullSentenceEn: null,
        hasErrors: true,
        wordCorrections: [
          {
            wrong: 'am agree',
            right: 'agree',
            explanation_es: 'Agree no lleva to be.',
          },
        ],
      }),
      'I agree with you.'
    );

    assert.equal(
      resolveCorrectedFullSentence({
        sentAudio: true,
        isUnintelligible: false,
        userText: 'I live in a small house.',
        correctedFullSentenceEn: null,
        hasErrors: false,
        pronunciationTip: 'Aspira ligeramente la /h/ inicial en house.',
      }),
      'I live in a small house.'
    );

    assert.equal(
      resolveCorrectedFullSentence({
        sentAudio: true,
        isUnintelligible: false,
        userText: 'Good morning!',
        correctedFullSentenceEn: 'Good morning!',
        hasErrors: false,
      }),
      null
    );
  });

  it('playUserRecordedBase64 tolerates seekTo rejection on a newly created player and still starts playback', async () => {
    let playCalled = false;
    let started = false;
    let errored: Error | null = null;
    let writtenKey = '';
    const listeners: Array<(status: { didJustFinish?: boolean; playing?: boolean }) => void> = [];

    const cacheStorage: TtsCacheStorageLike = {
      exists: () => false,
      writeWavBase64: async (key) => {
        writtenKey = key;
        return `file:///cache/${key}.wav`;
      },
      deleteFile: () => {},
    };

    const player: AudioPlayerLike = {
      shouldCorrectPitch: true,
      replace: () => {},
      play: () => {
        playCalled = true;
      },
      pause: () => {},
      seekTo: async () => {
        throw new Error('Not ready to seek before STATE_READY');
      },
      setPlaybackRate: () => {},
      addListener: (_event, listener) => {
        listeners.push(
          listener as (status: { didJustFinish?: boolean; playing?: boolean }) => void
        );
        return { remove: () => {} };
      },
      remove: () => {},
    };

    await playUserRecordedBase64(
      {
        base64: 'QUFBQUFBQUE=',
        mimeType: 'audio/m4a',
        rate: 1.0,
      },
      {
        onStart: () => {
          started = true;
        },
        onError: (err) => {
          errored = err;
        },
      },
      {
        setPlaybackAudioMode: async () => {},
        cacheStorage,
        createAudioPlayer: () => player,
      }
    );

    assert.equal(writtenKey, 'user_replay_clip');
    assert.equal(started, true);
    assert.equal(playCalled, true);
    assert.equal(errored, null);
    assert.equal(listeners.length, 1);

    await stopTutorSpeech();
  });

  it('evaluateShadowingAttempt forwards patternFocusEs, enforces Spanish verdict guidance, and clamps unintelligible audio', async () => {
    const db = createDb();
    await applyMigrations(db);
    await seedDatabase(db, loadRealCurriculum());
    await updateProfileSettings(db, { cefr_level: 'B1', avatar_style: 'maya' });
    const packet = await buildContextPacketFromDb(db, { practiceMode: 'shadowing' });

    const capturedPrompts: string[] = [];
    let responseMode: 'silent' | 'passed' = 'silent';

    const gemini = createGeminiService({
      db,
      keysProvider: () => ({ freeKey: 'mock-free-key', paidKey: null }),
      clientFactory: () => ({
        models: {
          generateContent: async (req) => {
            const promptText = JSON.stringify(req.contents ?? '');
            capturedPrompts.push(promptText);
            return {
              text:
                responseMode === 'silent'
                  ? JSON.stringify({
                      transcription_user: '',
                      audio_unintelligible: true,
                      overall_score: 88,
                      intonation_score: 85,
                      rhythm_score: 82,
                      passed: true,
                      what_sounded_great: 'Should be cleared',
                      retry_focus_es: '',
                      pronunciation_tip: 'Habla más claro.',
                      connected_speech_tip: 'Enlaza stop y and.',
                    })
                  : JSON.stringify({
                      transcription_user: 'Stop and speak slowly before starting school.',
                      audio_unintelligible: false,
                      overall_score: 91,
                      intonation_score: 89,
                      rhythm_score: 90,
                      passed: true,
                      what_sounded_great:
                        'Articulaste directamente la /s/ inicial en stop, speak y school sin añadir una "e" delante.',
                      retry_focus_es: '',
                      pronunciation_tip: 'Excelente control de sibilantes iniciales.',
                      connected_speech_tip: 'Buen enlace fluido en stop and speak.',
                    }),
              usageMetadata: { promptTokenCount: 80, candidatesTokenCount: 45 },
            };
          },
        },
      }),
    });

    const silentRes = await gemini.evaluateShadowingAttempt({
      packet,
      targetPhrase: 'Stop and speak slowly before starting school.',
      patternFocusEs: 'S inicial sin /e/ delante (school, speak, start)',
      audio: { base64: 'QUFBQUFBQUFBQUFBQUFB', mimeType: 'audio/m4a', durationMs: 1600 },
    });

    assert.ok(capturedPrompts[0].includes('S inicial sin /e/ delante'));
    assert.ok(capturedPrompts[0].includes('MUST BE IN SPANISH'));
    assert.equal(silentRes.data.audio_unintelligible, true);
    assert.equal(silentRes.data.passed, false);
    assert.equal(silentRes.data.overall_score, 0);
    assert.equal(silentRes.data.what_sounded_great, '');
    assert.ok(silentRes.data.retry_focus_es.length > 0);

    responseMode = 'passed';
    const passedRes = await gemini.evaluateShadowingAttempt({
      packet,
      targetPhrase: 'Stop and speak slowly before starting school.',
      patternFocusEs: 'S inicial sin /e/ delante (school, speak, start)',
      audio: { base64: 'QUFBQUFBQUFBQUFBQUFB', mimeType: 'audio/m4a', durationMs: 2100 },
    });

    assert.equal(passedRes.data.audio_unintelligible, false);
    assert.equal(passedRes.data.passed, true);
    assert.equal(passedRes.data.overall_score, 91);
    assert.ok(passedRes.data.what_sounded_great.includes('Articulaste'));
  });
});
