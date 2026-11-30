import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AudioWaveform } from '../../src/components/AudioWaveform';
import { ChunksGoalBar } from '../../src/components/ChunksGoalBar';
import { FeedbackCard } from '../../src/components/FeedbackCard';
import { MissionCard } from '../../src/components/MissionCard';
import { TutorAvatar } from '../../src/components/TutorAvatar';
import { getEnvStatus } from '../../src/config/env';
import { useDb } from '../../src/db/DbProvider';
import { getUnitById } from '../../src/db/repositories/curriculumRepo';
import { getMistakeById } from '../../src/db/repositories/mistakeRepo';
import { updateProfileSettings } from '../../src/db/repositories/profileRepo';
import {
  appendActiveTurn,
  getRecentActiveTurns,
} from '../../src/db/repositories/sessionRepo';
import {
  buildDefaultRoleplayMission,
  mergeUsedChunks,
  PIMSLEUR_DRILL_MAX_TURNS,
  PIMSLEUR_DRILL_PASS_TARGET,
  ROLEPLAY_MAX_TURNS,
} from '../../src/domain/acquisitionHelpers';
import { resolveAvatarState } from '../../src/domain/avatarConfig';
import { applyTurnProgress } from '../../src/domain/progressionEngine';
import type {
  RoleplayMission,
  SessionChunkItem,
  ShadowingEvalResponse,
  ShadowingPhraseResponse,
  SpeakingHintResponse,
  TutorCorrection,
} from '../../src/domain/tutorSchemas';
import type {
  CurriculumUnit,
  MistakeRecord,
  TutorEmotion,
} from '../../src/domain/types';
import {
  createManualAudioRecorder,
  type RecordedAudioClip,
  type RecordingProgressStatus,
} from '../../src/services/audioService';
import { createGeminiService } from '../../src/services/geminiService';
import {
  buildContextPacketFromDb,
  MAX_HISTORY_TURNS,
} from '../../src/services/promptBuilder';
import { finalizeSessionIfNeeded } from '../../src/services/sessionLifecycle';
import { processTurnMistakes } from '../../src/services/srsService';
import {
  ALLOWED_SPEECH_RATES,
  DEFAULT_GEMINI_TTS_VOICE,
  isTtsSpeaking,
  replayLastTutorAudio,
  speakTutorText,
  stopTutorSpeech,
  subscribeTtsSpeaking,
  type SpeakEngineInfo,
} from '../../src/services/ttsService';
import { COLORS } from '../../src/theme/colors';

interface ChatTurnItem {
  id: string;
  role: 'tutor' | 'user';
  textEn: string;
  textEsHint?: string;
  revealedText: boolean;
  revealedTranslation: boolean;
  corrections: TutorCorrection[];
  pronunciationTip: string | null;
  ukDifference: string | null;
  connectedSpeechTip: string | null;
  turn8MiniSummary: string | null;
}

type CaptureMode = 'tap' | 'hold';
type RecordingTarget = 'chat' | 'shadowing' | null;

function makeUid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function formatVoiceBadge(info: SpeakEngineInfo): string {
  if (info.engine === 'gemini_tts') {
    return info.cached
      ? `Voz ${info.voiceUsed ?? 'IA'} · Caché 0 €`
      : `Voz IA (${info.voiceUsed ?? 'Kore'})`;
  }
  return info.fallbackReason ? 'Respaldo Local (0 €)' : 'Voz Local (0 €)';
}

export default function TutorScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    drillMistakeId?: string;
    drillNonce?: string;
    reviewUnitId?: string;
    practiceNonce?: string;
  }>();
  const { db, profile, currentUnit, refresh } = useDb();
  const envStatus = getEnvStatus();

  const [sessionUid, setSessionUid] = useState(() => makeUid('sess'));
  const [messages, setMessages] = useState<ChatTurnItem[]>([]);
  const [inputText, setInputText] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [voiceBadge, setVoiceBadge] = useState<string>('Voz híbrida');
  const [tutorEmotion, setTutorEmotion] = useState<TutorEmotion>('happy');
  const [isTutorSpeaking, setIsTutorSpeaking] = useState<boolean>(() =>
    isTtsSpeaking()
  );

  useEffect(() => {
    return subscribeTtsSpeaking(setIsTutorSpeaking);
  }, []);

  // Acquisition Method 1: Lexical Approach (Chunking)
  const [sessionChunks, setSessionChunks] = useState<SessionChunkItem[]>([]);
  const [usedChunks, setUsedChunks] = useState<string[]>([]);

  // Acquisition Method 2: TBLT Roleplay Mission (Final Mini-Challenge)
  const [roleplayMission, setRoleplayMission] =
    useState<RoleplayMission | null>(null);
  const [roleplayTurn, setRoleplayTurn] = useState<number>(1);

  // Acquisition Method 3: Pimsleur Oral Active Recall Drill (from mistakes.tsx)
  const [activeDrillMistake, setActiveDrillMistake] =
    useState<MistakeRecord | null>(null);
  const [drillTurn, setDrillTurn] = useState<number>(1);
  const [drillSuccesses, setDrillSuccesses] = useState<number>(0);
  const [drillCompleted, setDrillCompleted] = useState<boolean>(false);

  // Optional review unit launched from Roadmap
  const [reviewUnit, setReviewUnit] = useState<CurriculumUnit | null>(null);

  // Manual recording state (NO VAD)
  const [captureMode, setCaptureMode] = useState<CaptureMode>('tap');
  const [recTarget, setRecTarget] = useState<RecordingTarget>(null);
  const [recStatus, setRecStatus] = useState<RecordingProgressStatus>({
    durationMs: 0,
    level: 0,
  });

  // Quick rescue state
  const [hintBox, setHintBox] = useState<SpeakingHintResponse | null>(null);

  // Shadowing exercise state
  const [shadowingOpen, setShadowingOpen] = useState(false);
  const [shadowingPhrase, setShadowingPhrase] =
    useState<ShadowingPhraseResponse | null>(null);
  const [shadowingInput, setShadowingInput] = useState('');
  const [shadowingResult, setShadowingResult] =
    useState<ShadowingEvalResponse | null>(null);
  const [shadowingTextVisible, setShadowingTextVisible] = useState(false);

  const autoGreetAttemptedRef = useRef(false);
  const handledLaunchRef = useRef<string>('');
  const summarizingRef = useRef(false);
  const sessionStartedAtRef = useRef(Date.now());
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const recorderRef = useRef(createManualAudioRecorder());

  // Latest state refs for AppState lifecycle listener
  const dbRef = useRef(db);
  const profileRef = useRef(profile);
  const activeUnitRef = useRef<CurriculumUnit | null>(null);
  const sessionUidRef = useRef(sessionUid);
  const activeUnit = reviewUnit ?? currentUnit;
  dbRef.current = db;
  profileRef.current = profile;
  activeUnitRef.current = activeUnit;
  sessionUidRef.current = sessionUid;

  const speechRate = profile?.speech_rate ?? 0.75;
  const baseAccent = profile?.base_accent ?? 'en-US';
  const audioFirst = profile?.audio_first_mode ?? true;
  const ttsEngine = profile?.tts_engine ?? 'gemini_tts';
  const geminiVoice = profile?.gemini_tts_voice ?? DEFAULT_GEMINI_TTS_VOICE;
  const localVoiceId = profile?.tts_voice_id ?? null;

  const handleEngineUsed = useCallback((info: SpeakEngineInfo) => {
    setVoiceBadge(formatVoiceBadge(info));
  }, []);

  const buildTtsOptions = useCallback(
    (rateOverride?: number) => {
      const gemini =
        ttsEngine === 'gemini_tts' && db && envStatus.configured
          ? createGeminiService({
              db,
              defaultModel: profile?.preferred_model ?? envStatus.activeModel,
            })
          : null;

      return {
        rate: rateOverride ?? speechRate,
        language: baseAccent,
        engine: ttsEngine,
        geminiVoice,
        localVoiceId,
        geminiService: gemini,
        onEngineUsed: handleEngineUsed,
      };
    },
    [
      baseAccent,
      db,
      envStatus.activeModel,
      envStatus.configured,
      geminiVoice,
      handleEngineUsed,
      localVoiceId,
      profile?.preferred_model,
      speechRate,
      ttsEngine,
    ]
  );

  const speakMessage = useCallback(
    (text: string, rateOverride?: number) => {
      void speakTutorText(text, buildTtsOptions(rateOverride)).then(() => {
        if (ttsEngine === 'gemini_tts' && db) {
          void refresh();
        }
      });
    },
    [buildTtsOptions, db, refresh, ttsEngine]
  );

  const replayMessage = useCallback(
    (text: string, rateOverride?: number) => {
      const opts = buildTtsOptions(rateOverride);
      void replayLastTutorAudio(opts.rate, {
        ...opts,
        text,
      }).then(() => {
        if (ttsEngine === 'gemini_tts' && db) {
          void refresh();
        }
      });
    },
    [buildTtsOptions, db, refresh, ttsEngine]
  );

  const lastTutorMessage = [...messages]
    .reverse()
    .find((m) => m.role === 'tutor');

  const userTurnsCount = messages.filter((m) => m.role === 'user').length;

  const finalizeCurrentSession = useCallback(
    async (options: { rotateSession: boolean; silent?: boolean }) => {
      const activeDb = dbRef.current;
      const activeProfile = profileRef.current;
      if (
        summarizingRef.current ||
        !activeDb ||
        !activeProfile ||
        !envStatus.configured
      ) {
        return;
      }

      summarizingRef.current = true;
      try {
        const gemini = createGeminiService({
          db: activeDb,
          defaultModel: activeProfile.preferred_model,
        });
        const outcome = await finalizeSessionIfNeeded(activeDb, gemini, {
          sessionUid: sessionUidRef.current,
          unit: activeUnitRef.current,
          cefrLevel: activeProfile.cefr_level,
          startedAtMs: sessionStartedAtRef.current,
        });

        if (outcome.summarized && options.rotateSession) {
          setMessages([]);
          setSessionChunks([]);
          setUsedChunks([]);
          setRoleplayMission(null);
          setRoleplayTurn(1);
          setSessionUid(makeUid('sess'));
          sessionStartedAtRef.current = Date.now();
          autoGreetAttemptedRef.current = false;
          if (!options.silent) {
            setStatusBanner(
              'Sesión guardada en tu historial compacto (session_summaries).'
            );
          }
          await refresh();
        } else if (!options.silent) {
          setStatusBanner(
            'La sesión necesita al menos 2 turnos antes de resumirse.'
          );
        }
      } catch (err) {
        if (!options.silent) {
          setErrorBanner(
            err instanceof Error
              ? err.message
              : 'No se pudo generar el resumen de sesión.'
          );
        }
      } finally {
        summarizingRef.current = false;
      }
    },
    [envStatus.configured, refresh]
  );

  const startNormalOrReviewSession = useCallback(
    async (targetUnitOverride?: CurriculumUnit | null) => {
      const targetUnit = targetUnitOverride ?? currentUnit;
      if (!db || !profile || !targetUnit || !envStatus.configured) return;

      setBusy(true);
      setErrorBanner(null);
      setStatusBanner(
        targetUnitOverride
          ? `Iniciando repaso de ${targetUnit.id}...`
          : 'Conectando con tu tutor...'
      );

      const newUid = makeUid('sess');
      setSessionUid(newUid);
      setSessionChunks([]);
      setUsedChunks([]);
      setRoleplayMission(
        !targetUnitOverride && targetUnit.mastery_score >= 75
          ? buildDefaultRoleplayMission(targetUnit)
          : null
      );
      setRoleplayTurn(1);

      try {
        const packet = await buildContextPacketFromDb(db, {
          practiceMode: 'normal_unit',
          turnNumberInWindow: 1,
          overrideUnit: targetUnit,
        });
        const gemini = createGeminiService({
          db,
          defaultModel: profile.preferred_model,
        });
        const res = await gemini.generateGreeting(packet);

        await appendActiveTurn(db, {
          sessionUid: newUid,
          role: 'tutor',
          textContent: res.data.tutor_reply_en,
          tutorEsHint: res.data.tutor_reply_es_hint,
        });

        if (res.data.session_chunks && res.data.session_chunks.length > 0) {
          setSessionChunks(res.data.session_chunks);
        }
        if (res.data.roleplay_mission) {
          setRoleplayMission(res.data.roleplay_mission);
        }
        setTutorEmotion(res.data.tutor_emotion ?? 'happy');

        const newItem: ChatTurnItem = {
          id: makeUid('msg'),
          role: 'tutor',
          textEn: res.data.tutor_reply_en,
          textEsHint: res.data.tutor_reply_es_hint,
          revealedText: !profile.audio_first_mode,
          revealedTranslation: false,
          corrections: [],
          pronunciationTip: null,
          ukDifference: res.data.uk_difference,
          connectedSpeechTip: res.data.connected_speech_tip,
          turn8MiniSummary: null,
        };

        sessionStartedAtRef.current = Date.now();
        setMessages([newItem]);
        setStatusBanner(null);
        speakMessage(res.data.tutor_reply_en);
        await refresh();
      } catch (err) {
        setStatusBanner(null);
        setErrorBanner(
          err instanceof Error
            ? err.message
            : 'No se pudo iniciar el saludo automático.'
        );
      } finally {
        setBusy(false);
      }
    },
    [
      currentUnit,
      db,
      envStatus.configured,
      profile,
      refresh,
      speakMessage,
    ]
  );

  const launchMistakeDrill = useCallback(
    async (mistakeId: number) => {
      if (!db || !profile || !envStatus.configured) return;

      void recorderRef.current.cancelRecording();
      setRecTarget(null);
      void stopTutorSpeech();

      const mistake = await getMistakeById(db, mistakeId);
      if (!mistake) {
        setErrorBanner('No se encontró ese error en mistake_bank.');
        return;
      }

      setShadowingOpen(false);
      setReviewUnit(null);
      setActiveDrillMistake(mistake);
      setDrillTurn(1);
      setDrillSuccesses(0);
      setDrillCompleted(false);
      setSessionChunks([]);
      setUsedChunks([]);
      setRoleplayMission(null);
      setHintBox(null);

      const drillUid = makeUid('drill');
      setSessionUid(drillUid);
      setMessages([]);
      setBusy(true);
      setErrorBanner(null);
      setStatusBanner(
        'Iniciando Recuerdo Activo Oral (estilo Pimsleur): produce la forma correcta de memoria.'
      );

      try {
        const packet = await buildContextPacketFromDb(db, {
          practiceMode: 'mistake_drill',
          focusMistake: mistake,
          drillTurnNumber: 1,
          turnNumberInWindow: 1,
        });
        const gemini = createGeminiService({
          db,
          defaultModel: profile.preferred_model,
        });
        const res = await gemini.startMistakeDrill(packet);

        await appendActiveTurn(db, {
          sessionUid: drillUid,
          role: 'tutor',
          textContent: res.data.tutor_reply_en,
          tutorEsHint: res.data.tutor_reply_es_hint,
        });

        const firstPromptItem: ChatTurnItem = {
          id: makeUid('drillmsg'),
          role: 'tutor',
          textEn: res.data.tutor_reply_en,
          textEsHint: res.data.tutor_reply_es_hint,
          revealedText: !profile.audio_first_mode,
          revealedTranslation: false,
          corrections: [],
          pronunciationTip: null,
          ukDifference: null,
          connectedSpeechTip: res.data.connected_speech_tip,
          turn8MiniSummary: null,
        };

        sessionStartedAtRef.current = Date.now();
        setTutorEmotion(res.data.tutor_emotion ?? 'encouraging');
        setMessages([firstPromptItem]);
        setStatusBanner(null);
        speakMessage(res.data.tutor_reply_en);
        await refresh();
      } catch (err) {
        setStatusBanner(null);
        setErrorBanner(
          err instanceof Error
            ? err.message
            : 'No se pudo iniciar la práctica oral del error.'
        );
      } finally {
        setBusy(false);
      }
    },
    [db, envStatus.configured, profile, refresh, speakMessage]
  );

  const handleExitSpecialMode = useCallback(() => {
    setActiveDrillMistake(null);
    setDrillCompleted(false);
    setDrillTurn(1);
    setDrillSuccesses(0);
    setReviewUnit(null);
    setMessages([]);
    autoGreetAttemptedRef.current = true;
    void startNormalOrReviewSession(null);
  }, [startNormalOrReviewSession]);

  // Handle deep-link launches from Mistakes tab (drillMistakeId) or Roadmap tab (reviewUnitId)
  useEffect(() => {
    if (!db || !profile || !envStatus.configured) return;

    if (params.drillMistakeId) {
      const key = `drill:${params.drillMistakeId}:${params.drillNonce ?? ''}`;
      if (handledLaunchRef.current === key) return;
      handledLaunchRef.current = key;
      const numericId = Number.parseInt(params.drillMistakeId, 10);
      if (Number.isInteger(numericId) && numericId > 0) {
        autoGreetAttemptedRef.current = true;
        void launchMistakeDrill(numericId);
      }
      return;
    }

    if (params.reviewUnitId) {
      const key = `review:${params.reviewUnitId}:${params.practiceNonce ?? ''}`;
      if (handledLaunchRef.current === key) return;
      handledLaunchRef.current = key;
      autoGreetAttemptedRef.current = true;

      if (params.reviewUnitId === currentUnit?.id) {
        setReviewUnit(null);
        setActiveDrillMistake(null);
        void startNormalOrReviewSession(null);
      } else {
        void getUnitById(db, params.reviewUnitId).then((unit) => {
          if (unit) {
            setActiveDrillMistake(null);
            setReviewUnit(unit);
            void startNormalOrReviewSession(unit);
          }
        });
      }
    }
  }, [
    currentUnit?.id,
    db,
    envStatus.configured,
    launchMistakeDrill,
    params.drillMistakeId,
    params.drillNonce,
    params.practiceNonce,
    params.reviewUnitId,
    profile,
    startNormalOrReviewSession,
  ]);

  // Normal initial auto-greeting
  useEffect(() => {
    if (
      db &&
      profile?.placement_completed &&
      currentUnit &&
      envStatus.configured &&
      !params.drillMistakeId &&
      !params.reviewUnitId &&
      !activeDrillMistake &&
      messages.length === 0 &&
      !autoGreetAttemptedRef.current
    ) {
      autoGreetAttemptedRef.current = true;
      void startNormalOrReviewSession(null);
    }
  }, [
    activeDrillMistake,
    currentUnit,
    db,
    envStatus.configured,
    messages.length,
    params.drillMistakeId,
    params.reviewUnitId,
    profile?.placement_completed,
    startNormalOrReviewSession,
  ]);

  useEffect(() => {
    let previousState = AppState.currentState;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (
        previousState === 'active' &&
        (nextState === 'background' || nextState === 'inactive')
      ) {
        void recorderRef.current.cancelRecording();
        setRecTarget(null);
        void stopTutorSpeech();
        void finalizeCurrentSession({ rotateSession: true, silent: true });
      }
      previousState = nextState;
    });

    const recorder = recorderRef.current;
    return () => {
      sub.remove();
      void recorder.cancelRecording();
      void stopTutorSpeech();
    };
  }, [finalizeCurrentSession]);

  const handleSpeedPreset = async (rate: number) => {
    if (!db) return;
    await updateProfileSettings(db, {
      speech_rate: rate,
      speech_rate_manual_override: true,
    });
    await refresh();
    if (lastTutorMessage) {
      replayMessage(lastTutorMessage.textEn, rate);
    }
  };

  const toggleRevealText = (msgId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId ? { ...m, revealedText: !m.revealedText } : m
      )
    );
  };

  const toggleRevealTranslation = (msgId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? { ...m, revealedTranslation: !m.revealedTranslation }
          : m
      )
    );
  };

  const avatarState = resolveAvatarState({
    isRecording: recTarget !== null,
    isThinking: busy,
    isSpeaking: isTutorSpeaking,
  });

  const isChallengeActive =
    !activeDrillMistake &&
    !reviewUnit &&
    (activeUnit?.mastery_score ?? 0) >= 75;

  const handleSendTurn = async (payload?: { audio?: RecordedAudioClip }) => {
    const audioClip = payload?.audio;
    const trimmed = audioClip ? '' : inputText.trim();
    if ((!audioClip && !trimmed) || !db || !profile || !activeUnit || busy) {
      return;
    }

    setBusy(true);
    setErrorBanner(null);
    setHintBox(null);
    if (!audioClip) {
      setInputText('');
    }

    const userMsgId = makeUid('usr');
    const placeholderText = audioClip
      ? `🎤 Analizando audio (${(audioClip.durationMs / 1000).toFixed(1)}s)...`
      : trimmed;

    const userMsg: ChatTurnItem = {
      id: userMsgId,
      role: 'user',
      textEn: placeholderText,
      revealedText: true,
      revealedTranslation: false,
      corrections: [],
      pronunciationTip: null,
      ukDifference: null,
      connectedSpeechTip: null,
      turn8MiniSummary: null,
    };
    setMessages((prev) => [...prev, userMsg]);

    try {
      const isDrill = Boolean(activeDrillMistake);
      const effectiveMode = isDrill
        ? 'mistake_drill'
        : reviewUnit
          ? 'shadowing'
          : 'normal_unit';

      const recentTurns = await getRecentActiveTurns(
        db,
        sessionUid,
        MAX_HISTORY_TURNS - 1
      );
      const turnInWindow = (userTurnsCount % MAX_HISTORY_TURNS) + 1;

      const packet = await buildContextPacketFromDb(db, {
        practiceMode: isDrill ? 'mistake_drill' : 'normal_unit',
        focusMistake: activeDrillMistake,
        turnNumberInWindow: turnInWindow,
        activeSessionChunks: isDrill
          ? undefined
          : sessionChunks.map((c) => c.chunk),
        roleplayTurnNumber: isChallengeActive ? roleplayTurn : undefined,
        drillTurnNumber: isDrill ? drillTurn : undefined,
        overrideUnit: activeUnit,
      });

      const gemini = createGeminiService({
        db,
        defaultModel: profile.preferred_model,
      });

      const res = await gemini.sendTutorTurn({
        packet,
        recentTurns,
        callType: isDrill ? 'mistake_drill' : 'tutor_turn',
        ...(trimmed ? { text: trimmed } : {}),
        ...(audioClip
          ? {
              audio: {
                base64: audioClip.base64,
                mimeType: audioClip.mimeType,
                durationMs: audioClip.durationMs,
              },
            }
          : {}),
        turnNumberInSession: turnInWindow,
      });

      const finalUserText =
        res.data.transcription_user?.trim() ||
        trimmed ||
        `🎤 Audio (${(audioClip!.durationMs / 1000).toFixed(1)}s)`;

      setMessages((prev) =>
        prev.map((m) =>
          m.id === userMsgId ? { ...m, textEn: finalUserText } : m
        )
      );

      await appendActiveTurn(db, {
        sessionUid,
        role: 'user',
        textContent: finalUserText,
        pronunciationFeedback: res.data.pronunciation_feedback,
        correctionsJson: JSON.stringify(res.data.corrections),
      });

      await appendActiveTurn(db, {
        sessionUid,
        role: 'tutor',
        textContent: res.data.tutor_reply_en,
        tutorEsHint: res.data.tutor_reply_es_hint,
      });

      // Update Chunking progress in normal/review conversation
      const bannerParts: string[] = [];
      if (!isDrill && sessionChunks.length > 0) {
        const chunkMerge = mergeUsedChunks(
          sessionChunks,
          res.data.chunks_used_correctly,
          usedChunks
        );
        setUsedChunks(chunkMerge.usedChunks);
        if (chunkMerge.newlyMatched.length > 0) {
          bannerParts.push(
            `🧩 Chunk usado: ${chunkMerge.newlyMatched.join(', ')}`
          );
        }
      }

      // Update Roleplay mission card / turn counter
      if (res.data.roleplay_mission) {
        setRoleplayMission(res.data.roleplay_mission);
      }
      if (isChallengeActive) {
        setRoleplayTurn((t) => Math.min(ROLEPLAY_MAX_TURNS, t + 1));
      }

      // Update SRS Engine
      const drillPassed =
        isDrill &&
        activeDrillMistake !== null &&
        (res.data.drill_turn_passed === true ||
          res.data.resolved_mistake_ids.includes(activeDrillMistake.id));

      const resolvedIds =
        drillPassed && activeDrillMistake
          ? Array.from(
              new Set([...res.data.resolved_mistake_ids, activeDrillMistake.id])
            )
          : res.data.resolved_mistake_ids;

      const mistakeOutcome = await processTurnMistakes(db, {
        unitId: activeUnit.id,
        corrections: res.data.has_errors ? res.data.corrections : [],
        resolvedMistakeIds: resolvedIds,
      });

      if (mistakeOutcome.newlyResolved.length > 0) {
        bannerParts.push(
          `✅ ¡Superaste ${mistakeOutcome.newlyResolved.length} error(es) en SRS!`
        );
      }

      if (isDrill && activeDrillMistake) {
        const nextSucc = drillPassed ? drillSuccesses + 1 : drillSuccesses;
        setDrillSuccesses(nextSucc);
        const reachedEnd =
          nextSucc >= PIMSLEUR_DRILL_PASS_TARGET ||
          drillTurn >= PIMSLEUR_DRILL_MAX_TURNS;

        if (reachedEnd) {
          setDrillCompleted(true);
          bannerParts.push(
            `⚡ Ronda Pimsleur completada (${nextSucc}/${drillTurn} recuerdos exitosos).`
          );
        } else {
          setDrillTurn((t) => t + 1);
        }
      }

      // Apply mastery progression (skip progress delta when in review or mistake_drill)
      const progressOutcome = await applyTurnProgress(db, {
        unitId: activeUnit.id,
        response: res.data,
        practiceMode: effectiveMode === 'normal_unit' ? 'normal_unit' : 'mistake_drill',
      });

      const tutorReply: ChatTurnItem = {
        id: makeUid('tut'),
        role: 'tutor',
        textEn: res.data.tutor_reply_en,
        textEsHint: res.data.tutor_reply_es_hint,
        revealedText: !audioFirst,
        revealedTranslation: false,
        corrections: res.data.corrections,
        pronunciationTip: res.data.pronunciation_tip,
        ukDifference: res.data.uk_difference,
        connectedSpeechTip: res.data.connected_speech_tip,
        turn8MiniSummary: res.data.turn_8_mini_summary,
      };

      setMessages((prev) => [...prev, tutorReply]);
      const fallbackRewardEmotion: TutorEmotion =
        progressOutcome.masteredNow || mistakeOutcome.newlyResolved.length > 0
          ? 'proud'
          : 'happy';
      const nextEmotion =
        res.data.tutor_emotion &&
        !(res.data.tutor_emotion === 'neutral' && fallbackRewardEmotion === 'proud')
          ? res.data.tutor_emotion
          : fallbackRewardEmotion;
      setTutorEmotion(nextEmotion);
      speakMessage(res.data.tutor_reply_en);

      if (progressOutcome.masteredNow) {
        setRoleplayMission(null);
        setRoleplayTurn(1);
        setSessionChunks([]);
        setUsedChunks([]);
        bannerParts.push(
          progressOutcome.nextUnitId
            ? `🎉 ¡Unidad dominada! Desbloqueada ${progressOutcome.nextUnitId} (${progressOutcome.nextCefrLevel}).`
            : '🎉 ¡Has completado todo el currículo hasta C2!'
        );
      } else if (progressOutcome.challengeUnlocked && !isChallengeActive) {
        setRoleplayTurn(1);
        setRoleplayMission(
          res.data.roleplay_mission ?? buildDefaultRoleplayMission(activeUnit)
        );
        bannerParts.push(
          '🎯 ¡75/100 alcanzado! Activado Roleplay final (6–8 turnos, >= 80/100 para avanzar).'
        );
      }

      if (bannerParts.length > 0) {
        setStatusBanner(bannerParts.join(' '));
      }

      await refresh();
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Error al enviar el turno.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleEvaluateShadowing = useCallback(
    async (audioClip?: RecordedAudioClip) => {
      if (!db || !profile || !shadowingPhrase || busy) {
        return;
      }
      const trimmed = audioClip ? '' : shadowingInput.trim();
      if (!audioClip && !trimmed) return;

      setBusy(true);
      setErrorBanner(null);
      try {
        const packet = await buildContextPacketFromDb(db, {
          practiceMode: 'shadowing',
          overrideUnit: activeUnit,
        });
        const gemini = createGeminiService({
          db,
          defaultModel: profile.preferred_model,
        });
        const res = await gemini.evaluateShadowingAttempt({
          packet,
          targetPhrase: shadowingPhrase.phrase_en,
          ...(trimmed ? { text: trimmed } : {}),
          ...(audioClip
            ? {
                audio: {
                  base64: audioClip.base64,
                  mimeType: audioClip.mimeType,
                  durationMs: audioClip.durationMs,
                },
              }
            : {}),
        });
        setShadowingResult(res.data);
        await refresh();
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : 'Error evaluando Shadowing.'
        );
      } finally {
        setBusy(false);
      }
    },
    [activeUnit, busy, db, profile, refresh, shadowingInput, shadowingPhrase]
  );

  const handleStopAndSubmitRecording = useCallback(
    async (targetOverride?: RecordingTarget) => {
      const target = targetOverride ?? recTarget;
      if (!recorderRef.current.isRecording) {
        setRecTarget(null);
        return;
      }

      try {
        const clip = await recorderRef.current.stopRecording();
        setRecTarget(null);
        if (target === 'shadowing') {
          await handleEvaluateShadowing(clip);
        } else {
          await handleSendTurn({ audio: clip });
        }
      } catch (err) {
        setRecTarget(null);
        setErrorBanner(
          err instanceof Error
            ? err.message
            : 'No se pudo procesar el audio grabado.'
        );
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [handleEvaluateShadowing, recTarget]
  );

  const handleStartRecording = async (target: 'chat' | 'shadowing') => {
    if (busy || recTarget !== null) return;
    setErrorBanner(null);
    setRecStatus({ durationMs: 0, level: 0 });
    try {
      await recorderRef.current.startRecording({
        onStatus: setRecStatus,
        onMaxDurationReached: () => {
          void handleStopAndSubmitRecording(target);
        },
      });
      setRecTarget(target);
    } catch (err) {
      setRecTarget(null);
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'No se pudo acceder al micrófono.'
      );
    }
  };

  const handleCancelRecording = async () => {
    await recorderRef.current.cancelRecording();
    setRecTarget(null);
  };

  const handleRephraseSimpler = async () => {
    if (!db || !profile || !lastTutorMessage || busy) return;
    setBusy(true);
    setErrorBanner(null);
    try {
      const packet = await buildContextPacketFromDb(db, {
        overrideUnit: activeUnit,
      });
      const gemini = createGeminiService({
        db,
        defaultModel: profile.preferred_model,
      });
      const res = await gemini.rephraseSimpler({
        packet,
        lastTutorMessageEn: lastTutorMessage.textEn,
      });

      const simplerMsg: ChatTurnItem = {
        id: makeUid('simp'),
        role: 'tutor',
        textEn: res.data.simpler_reply_en,
        textEsHint: res.data.tutor_reply_es_hint,
        revealedText: !audioFirst,
        revealedTranslation: false,
        corrections: [],
        pronunciationTip: null,
        ukDifference: null,
        connectedSpeechTip: res.data.connected_speech_tip,
        turn8MiniSummary: null,
      };

      setMessages((prev) => [...prev, simplerMsg]);
      speakMessage(res.data.simpler_reply_en);
      await refresh();
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'No se pudo reformular.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateHint = async () => {
    if (!db || !profile || !lastTutorMessage || busy) return;
    setBusy(true);
    setErrorBanner(null);
    try {
      const packet = await buildContextPacketFromDb(db, {
        overrideUnit: activeUnit,
      });
      const gemini = createGeminiService({
        db,
        defaultModel: profile.preferred_model,
      });
      const res = await gemini.generateSpeakingHint({
        packet,
        lastTutorMessageEn: lastTutorMessage.textEn,
      });
      setHintBox(res.data);
      await refresh();
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'No se pudo generar pista.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleStartShadowing = async () => {
    if (!db || !profile || busy) return;
    setShadowingOpen(true);
    setShadowingResult(null);
    setShadowingInput('');
    setShadowingTextVisible(!audioFirst);
    setBusy(true);
    setErrorBanner(null);
    try {
      const packet = await buildContextPacketFromDb(db, {
        practiceMode: 'shadowing',
        overrideUnit: activeUnit,
      });
      const gemini = createGeminiService({
        db,
        defaultModel: profile.preferred_model,
      });
      const res = await gemini.generateShadowingPhrase(packet);
      setShadowingPhrase(res.data);
      speakMessage(res.data.phrase_en);
      await refresh();
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'No se pudo generar frase Shadowing.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'android' ? 'height' : undefined}
      >
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <View style={styles.levelBadge}>
              <Text style={styles.levelText}>
                {profile?.cefr_level ?? 'A0'}
              </Text>
            </View>
            <View style={styles.headerTitleBox}>
              <Text style={styles.unitTag}>
                {activeDrillMistake
                  ? `Recuerdo Activo Oral · ${activeDrillMistake.category.toUpperCase()}`
                  : reviewUnit
                    ? `Modo repaso · ${reviewUnit.id}`
                    : activeUnit
                      ? `${activeUnit.id} · ${baseAccent}`
                      : 'Sin unidad'}
              </Text>
              <Text style={styles.unitTitle} numberOfLines={1}>
                {activeDrillMistake
                  ? 'Práctica Pimsleur de memoria (sin respuesta previa)'
                  : activeUnit?.title ?? 'Cargando...'}
              </Text>
            </View>

            {messages.length >= 2 && !activeDrillMistake ? (
              <Pressable
                style={styles.closeSessionBtn}
                disabled={busy}
                onPress={() =>
                  void finalizeCurrentSession({
                    rotateSession: true,
                    silent: false,
                  })
                }
              >
                <Ionicons name="save-outline" size={14} color={COLORS.warning} />
                <Text style={styles.closeSessionText}>Resumir</Text>
              </Pressable>
            ) : null}

            <Pressable
              style={[
                styles.shadowingToggle,
                shadowingOpen && styles.shadowingToggleActive,
              ]}
              onPress={() => {
                if (shadowingOpen) {
                  setShadowingOpen(false);
                } else {
                  void handleStartShadowing();
                }
              }}
            >
              <Ionicons
                name="repeat-outline"
                size={16}
                color={shadowingOpen ? COLORS.bg : COLORS.accent}
              />
              <Text
                style={[
                  styles.shadowingToggleText,
                  shadowingOpen && styles.shadowingToggleTextActive,
                ]}
              >
                Shadowing
              </Text>
            </Pressable>
          </View>

          <View style={styles.progressRow}>
            <View style={styles.track}>
              <View
                style={[
                  styles.fill,
                  {
                    width: `${activeUnit?.mastery_score ?? 0}%`,
                    backgroundColor: isChallengeActive
                      ? COLORS.warning
                      : COLORS.accent,
                  },
                ]}
              />
            </View>
            <Text style={styles.progressText}>
              {activeUnit?.mastery_score ?? 0}/100
              {isChallengeActive ? ' · Roleplay TBLT' : ''}
            </Text>
          </View>

          <View style={styles.speedBar}>
            <View style={styles.speedGroup}>
              {ALLOWED_SPEECH_RATES.map((rate) => {
                const active = Math.abs(speechRate - rate) < 0.03;
                return (
                  <Pressable
                    key={rate}
                    style={[
                      styles.speedPill,
                      active && styles.speedPillActive,
                    ]}
                    onPress={() => void handleSpeedPreset(rate)}
                  >
                    <Text
                      style={[
                        styles.speedPillText,
                        active && styles.speedPillTextActive,
                      ]}
                    >
                      {rate}x
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.voiceBadgeText} numberOfLines={1}>
              {voiceBadge}
            </Text>

            <Pressable
              style={styles.repeatLastBtn}
              disabled={!lastTutorMessage}
              onPress={() =>
                lastTutorMessage && replayMessage(lastTutorMessage.textEn)
              }
            >
              <Ionicons
                name="volume-high-outline"
                size={15}
                color={COLORS.accent}
              />
              <Text style={styles.repeatLastText}>Repetir último</Text>
            </Pressable>
          </View>
        </View>

        {profile?.avatar_enabled !== false ? (
          <TutorAvatar
            style={profile?.avatar_style ?? 'alex'}
            state={avatarState}
            emotion={tutorEmotion}
            audioLevel={recStatus.level}
            size="compact"
          />
        ) : null}

        {/* Pimsleur Active Oral Recall Banner */}
        {activeDrillMistake ? (
          <View style={styles.drillBanner}>
            <View style={styles.drillBannerTop}>
              <Text style={styles.drillTitle}>
                ⚡ Drill Pimsleur · Turno {Math.min(drillTurn, PIMSLEUR_DRILL_MAX_TURNS)}/{PIMSLEUR_DRILL_MAX_TURNS} · Aciertos {drillSuccesses}/{PIMSLEUR_DRILL_PASS_TARGET}
              </Text>
              <Pressable
                style={styles.exitSpecialBtn}
                onPress={handleExitSpecialMode}
              >
                <Text style={styles.exitSpecialText}>Volver a unidad</Text>
              </Pressable>
            </View>
            <Text style={styles.drillSubtitle}>
              Responde en voz alta desde tu memoria (meta oculta hasta que lo intentes).
            </Text>
            {drillCompleted ? (
              <Text style={styles.drillDoneText}>
                Ronda terminada. Puedes volver a tu unidad o seguir repasando otro error.
              </Text>
            ) : null}
          </View>
        ) : null}

        {/* Review Unit Banner */}
        {reviewUnit && !activeDrillMistake ? (
          <View style={styles.reviewBanner}>
            <Text style={styles.reviewText}>
              Repasando unidad dominada: {reviewUnit.id} ({reviewUnit.title})
            </Text>
            <Pressable
              style={styles.exitSpecialBtn}
              onPress={handleExitSpecialMode}
            >
              <Text style={styles.exitSpecialText}>Ir a mi unidad activa</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Lexical Chunking Goal Bar */}
        {!activeDrillMistake && sessionChunks.length > 0 ? (
          <ChunksGoalBar
            chunks={sessionChunks}
            usedChunks={usedChunks}
            onPlayExample={(ex) => speakMessage(ex)}
          />
        ) : null}

        {/* TBLT Roleplay Mission Card */}
        {isChallengeActive && activeUnit ? (
          <MissionCard
            mission={roleplayMission ?? buildDefaultRoleplayMission(activeUnit)}
            currentTurn={roleplayTurn}
            maxTurns={ROLEPLAY_MAX_TURNS}
          />
        ) : null}

        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.chatContent}
          onContentSizeChange={() =>
            scrollRef.current?.scrollToEnd({ animated: true })
          }
        >
          {!envStatus.configured ? (
            <View style={styles.infoCard}>
              <Text style={styles.infoTitle}>Configura tu .env primero</Text>
              <Text style={styles.infoText}>
                Falta GEMINI_API_KEY_FREE en .env para conversar con el tutor.
              </Text>
              <Pressable
                style={styles.smallActionBtn}
                onPress={() => router.push('/env-setup')}
              >
                <Text style={styles.smallActionText}>
                  Ir a configuración .env
                </Text>
              </Pressable>
            </View>
          ) : null}

          {profile && !profile.placement_completed ? (
            <View style={styles.infoCard}>
              <Text style={styles.infoTitle}>Examen de nivel pendiente</Text>
              <Pressable
                style={styles.smallActionBtn}
                onPress={() => router.push('/placement')}
              >
                <Text style={styles.smallActionText}>
                  Hacer examen de nivel ahora
                </Text>
              </Pressable>
            </View>
          ) : null}

          {shadowingOpen ? (
            <View style={styles.shadowingCard}>
              <View style={styles.shadowingHeader}>
                <Text style={styles.shadowingTitle}>
                  Ejercicio de Shadowing (Repetición guiada)
                </Text>
                <Pressable onPress={() => void handleStartShadowing()}>
                  <Text style={styles.refreshShadowText}>Nueva frase</Text>
                </Pressable>
              </View>

              {shadowingPhrase ? (
                <>
                  <Pressable
                    style={styles.playShadowBtn}
                    onPress={() => speakMessage(shadowingPhrase.phrase_en)}
                  >
                    <Ionicons name="play-circle" size={22} color={COLORS.bg} />
                    <Text style={styles.playShadowText}>
                      Escuchar frase modelo ({speechRate}x)
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => setShadowingTextVisible((v) => !v)}
                  >
                    <Text style={styles.toggleShadowLink}>
                      {shadowingTextVisible
                        ? 'Ocultar guía escrita'
                        : 'Ver frase, connected speech y ritmo'}
                    </Text>
                  </Pressable>

                  {shadowingTextVisible ? (
                    <View style={styles.shadowGuideBox}>
                      <Text style={styles.shadowPhraseText}>
                        {shadowingPhrase.phrase_en}
                      </Text>
                      <Text style={styles.shadowMarks}>
                        Enlaces: {shadowingPhrase.connected_speech_marks}
                      </Text>
                      <Text style={styles.shadowMeta}>
                        Ritmo: {shadowingPhrase.rhythm_focus}
                      </Text>
                      <Text style={styles.shadowMeta}>
                        ES: {shadowingPhrase.translation_es}
                      </Text>
                      {shadowingPhrase.uk_difference ? (
                        <Text style={styles.shadowMeta}>
                          UK: {shadowingPhrase.uk_difference}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}

                  {recTarget === 'shadowing' ? (
                    <View style={styles.shadowRecBox}>
                      <AudioWaveform
                        level={recStatus.level}
                        durationMs={recStatus.durationMs}
                        label="Grabando Shadowing"
                      />
                      <View style={styles.shadowRecActions}>
                        <Pressable
                          style={styles.stopSendBtn}
                          onPress={() =>
                            void handleStopAndSubmitRecording('shadowing')
                          }
                        >
                          <Ionicons name="stop" size={16} color={COLORS.bg} />
                          <Text style={styles.stopSendText}>
                            Detener y evaluar audio
                          </Text>
                        </Pressable>
                        <Pressable
                          style={styles.cancelRecBtn}
                          onPress={() => void handleCancelRecording()}
                        >
                          <Text style={styles.cancelRecText}>Cancelar</Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <Pressable
                      style={styles.shadowMicBtn}
                      disabled={busy || recTarget !== null}
                      onPress={() => void handleStartRecording('shadowing')}
                    >
                      <Ionicons name="mic" size={18} color={COLORS.bg} />
                      <Text style={styles.shadowMicText}>
                        Grabar mi voz para Shadowing
                      </Text>
                    </Pressable>
                  )}

                  <TextInput
                    style={styles.shadowInput}
                    value={shadowingInput}
                    onChangeText={setShadowingInput}
                    placeholder="Opcional: escribe tu intento si prefieres no usar micro..."
                    placeholderTextColor={COLORS.textMuted}
                  />
                  <Pressable
                    style={styles.evalShadowBtn}
                    disabled={busy || !shadowingInput.trim()}
                    onPress={() => void handleEvaluateShadowing()}
                  >
                    <Text style={styles.evalShadowText}>
                      Evaluar intento escrito
                    </Text>
                  </Pressable>

                  {shadowingResult ? (
                    <View style={styles.shadowResultBox}>
                      <Text style={styles.shadowScore}>
                        Puntuación: {shadowingResult.overall_score}/100 ·
                        Entonación {shadowingResult.intonation_score} · Ritmo{' '}
                        {shadowingResult.rhythm_score}
                      </Text>
                      <Text style={styles.shadowMeta}>
                        Bien: {shadowingResult.what_sounded_great}
                      </Text>
                      <Text style={styles.shadowMeta}>
                        A mejorar: {shadowingResult.retry_focus_es}
                      </Text>
                      {shadowingResult.pronunciation_tip ? (
                        <Text style={styles.shadowMeta}>
                          Tip: {shadowingResult.pronunciation_tip}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                </>
              ) : (
                <ActivityIndicator color={COLORS.accent} />
              )}
            </View>
          ) : null}

          {messages.length === 0 && !busy && envStatus.configured ? (
            <View style={styles.infoCard}>
              <Text style={styles.infoTitle}>Sesión lista</Text>
              <Text style={styles.infoText}>
                Pulsa abajo para iniciar el saludo hablado del tutor en{' '}
                {activeUnit?.id ?? 'tu unidad actual'}.
              </Text>
              <Pressable
                style={styles.smallActionBtn}
                onPress={() => void startNormalOrReviewSession(reviewUnit)}
              >
                <Text style={styles.smallActionText}>
                  Iniciar sesión por voz
                </Text>
              </Pressable>
            </View>
          ) : null}

          {messages.map((msg) => (
            <View key={msg.id} style={styles.msgGroup}>
              <View
                style={[
                  styles.bubble,
                  msg.role === 'user' ? styles.userBubble : styles.tutorBubble,
                ]}
              >
                {msg.role === 'tutor' && audioFirst && !msg.revealedText ? (
                  <View style={styles.hiddenAudioBox}>
                    <Ionicons
                      name="ear-outline"
                      size={18}
                      color={COLORS.accent}
                    />
                    <Text style={styles.hiddenAudioText}>
                      Modo Oído primero: escucha el audio antes de leer el
                      texto.
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.bubbleText}>{msg.textEn}</Text>
                )}

                {msg.role === 'tutor' &&
                msg.revealedTranslation &&
                msg.textEsHint ? (
                  <View style={styles.translationBox}>
                    <Text style={styles.translationText}>{msg.textEsHint}</Text>
                  </View>
                ) : null}

                {msg.role === 'tutor' ? (
                  <View style={styles.bubbleActions}>
                    <Pressable
                      style={styles.bubbleBtn}
                      onPress={() => speakMessage(msg.textEn)}
                    >
                      <Ionicons
                        name="volume-medium-outline"
                        size={14}
                        color={COLORS.accent}
                      />
                      <Text style={styles.bubbleBtnText}>Escuchar</Text>
                    </Pressable>

                    <Pressable
                      style={styles.bubbleBtn}
                      onPress={() => toggleRevealText(msg.id)}
                    >
                      <Ionicons
                        name={
                          msg.revealedText ? 'eye-off-outline' : 'eye-outline'
                        }
                        size={14}
                        color={COLORS.textPrimary}
                      />
                      <Text style={styles.bubbleBtnText}>
                        {msg.revealedText ? 'Ocultar texto' : 'Ver texto'}
                      </Text>
                    </Pressable>

                    {msg.textEsHint ? (
                      <Pressable
                        style={styles.bubbleBtn}
                        onPress={() => toggleRevealTranslation(msg.id)}
                      >
                        <Ionicons
                          name="language-outline"
                          size={14}
                          color={COLORS.textSecondary}
                        />
                        <Text style={styles.bubbleBtnText}>
                          {msg.revealedTranslation ? 'Ocultar ES' : 'Traducir'}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </View>

              {msg.role === 'tutor' ? (
                <FeedbackCard
                  corrections={msg.corrections}
                  pronunciationTip={msg.pronunciationTip}
                  ukDifference={msg.ukDifference}
                  connectedSpeechTip={msg.connectedSpeechTip}
                  turn8MiniSummary={msg.turn8MiniSummary}
                />
              ) : null}
            </View>
          ))}

          {statusBanner ? (
            <View style={styles.bannerInfo}>
              <Text style={styles.bannerInfoText}>{statusBanner}</Text>
            </View>
          ) : null}

          {errorBanner ? (
            <View style={styles.bannerError}>
              <Text style={styles.bannerErrorText}>{errorBanner}</Text>
            </View>
          ) : null}
        </ScrollView>

        {hintBox ? (
          <View style={styles.hintDrawer}>
            <Text style={styles.hintTip}>{hintBox.tip_es}</Text>
            <View style={styles.hintChips}>
              {hintBox.starters.map((starter, idx) => (
                <Pressable
                  key={`${starter}-${idx}`}
                  style={styles.hintChip}
                  onPress={() => {
                    setInputText(starter);
                    setHintBox(null);
                  }}
                >
                  <Text style={styles.hintChipText}>{starter}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        <View style={styles.footer}>
          <View style={styles.rescueRow}>
            <Pressable
              style={styles.rescueBtn}
              disabled={!lastTutorMessage || busy}
              onPress={() => void handleRephraseSimpler()}
            >
              <Ionicons
                name="sparkles-outline"
                size={14}
                color={COLORS.accent}
              />
              <Text style={styles.rescueText}>Repite más fácil</Text>
            </Pressable>

            <Pressable
              style={styles.rescueBtn}
              disabled={!lastTutorMessage || busy}
              onPress={() => void handleGenerateHint()}
            >
              <Ionicons name="bulb-outline" size={14} color={COLORS.warning} />
              <Text style={styles.rescueText}>Dame una pista</Text>
            </Pressable>

            <Pressable
              style={[
                styles.modeToggleBtn,
                captureMode === 'hold' && styles.modeToggleBtnActive,
              ]}
              onPress={() =>
                setCaptureMode((prev) => (prev === 'tap' ? 'hold' : 'tap'))
              }
            >
              <Text style={styles.modeToggleText}>
                {captureMode === 'tap' ? 'Modo: Tocar' : 'Modo: Mantener'}
              </Text>
            </Pressable>
          </View>

          {recTarget === 'chat' ? (
            <View style={styles.recordingFooter}>
              <AudioWaveform
                level={recStatus.level}
                durationMs={recStatus.durationMs}
                label={
                  captureMode === 'hold'
                    ? 'Suelta para enviar'
                    : 'Grabando respuesta'
                }
              />
              <View style={styles.recordingBtnRow}>
                <Pressable
                  style={styles.stopSendBtn}
                  onPress={() => void handleStopAndSubmitRecording('chat')}
                >
                  <Ionicons name="send" size={16} color={COLORS.bg} />
                  <Text style={styles.stopSendText}>Detener y enviar audio</Text>
                </Pressable>
                <Pressable
                  style={styles.cancelRecBtn}
                  onPress={() => void handleCancelRecording()}
                >
                  <Text style={styles.cancelRecText}>Cancelar</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.inputRow}>
              {captureMode === 'hold' ? (
                <Pressable
                  style={[
                    styles.manualMicBtn,
                    styles.manualMicBtnWide,
                    busy && styles.sendBtnDisabled,
                  ]}
                  disabled={busy || recTarget !== null}
                  onPressIn={() => void handleStartRecording('chat')}
                  onPressOut={() => {
                    if (recorderRef.current.isRecording) {
                      void handleStopAndSubmitRecording('chat');
                    }
                  }}
                >
                  <Ionicons name="mic" size={20} color={COLORS.accent} />
                  <Text style={styles.holdMicLabel}>
                    Mantén pulsado para hablar
                  </Text>
                </Pressable>
              ) : (
                <Pressable
                  style={[styles.manualMicBtn, busy && styles.sendBtnDisabled]}
                  disabled={busy || recTarget !== null}
                  onPress={() => void handleStartRecording('chat')}
                >
                  <Ionicons name="mic-outline" size={22} color={COLORS.accent} />
                </Pressable>
              )}

              <TextInput
                style={styles.textInput}
                value={inputText}
                onChangeText={setInputText}
                placeholder="O escribe en inglés..."
                placeholderTextColor={COLORS.textMuted}
                editable={!busy}
                onSubmitEditing={() => void handleSendTurn()}
              />

              <Pressable
                style={[
                  styles.sendBtn,
                  (!inputText.trim() || busy) && styles.sendBtnDisabled,
                ]}
                disabled={!inputText.trim() || busy}
                onPress={() => void handleSendTurn()}
              >
                {busy ? (
                  <ActivityIndicator size="small" color={COLORS.bg} />
                ) : (
                  <Ionicons name="send" size={18} color={COLORS.bg} />
                )}
              </Pressable>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  flex: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    backgroundColor: COLORS.card,
    borderBottomColor: COLORS.border,
    borderBottomWidth: 1,
    gap: 8,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  levelBadge: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accent,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  levelText: {
    color: COLORS.accent,
    fontSize: 15,
    fontWeight: '800',
  },
  headerTitleBox: {
    flex: 1,
  },
  unitTag: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: '700',
  },
  unitTitle: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  closeSessionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.bg,
    borderColor: COLORS.warning,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  closeSessionText: {
    color: COLORS.warning,
    fontSize: 11,
    fontWeight: '700',
  },
  shadowingToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderColor: COLORS.accent,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  shadowingToggleActive: {
    backgroundColor: COLORS.accent,
  },
  shadowingToggleText: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '700',
  },
  shadowingToggleTextActive: {
    color: COLORS.bg,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  track: {
    flex: 1,
    height: 6,
    backgroundColor: COLORS.bg,
    borderRadius: 999,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
  },
  progressText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  speedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  speedGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  speedPill: {
    backgroundColor: COLORS.bg,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  speedPillActive: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accent,
  },
  speedPillText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  speedPillTextActive: {
    color: COLORS.accent,
  },
  voiceBadgeText: {
    flex: 1,
    textAlign: 'center',
    color: COLORS.textSecondary,
    fontSize: 10,
    fontWeight: '700',
  },
  repeatLastBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: COLORS.bg,
  },
  repeatLastText: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: '700',
  },
  drillBanner: {
    backgroundColor: COLORS.accentSoft,
    borderBottomColor: COLORS.accent,
    borderBottomWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 9,
    gap: 4,
  },
  drillBannerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  drillTitle: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '800',
    flex: 1,
  },
  drillSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 16,
  },
  drillDoneText: {
    color: COLORS.success,
    fontSize: 12,
    fontWeight: '700',
  },
  reviewBanner: {
    backgroundColor: COLORS.cardElevated,
    borderBottomColor: COLORS.border,
    borderBottomWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  reviewText: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  exitSpecialBtn: {
    backgroundColor: COLORS.bg,
    borderColor: COLORS.accent,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  exitSpecialText: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: '700',
  },
  chatContent: {
    padding: 16,
    gap: 14,
    paddingBottom: 24,
  },
  msgGroup: {
    gap: 4,
  },
  bubble: {
    borderRadius: 16,
    padding: 14,
    maxWidth: '92%',
    gap: 8,
  },
  tutorBubble: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.card,
    borderColor: COLORS.border,
    borderWidth: 1,
  },
  userBubble: {
    alignSelf: 'flex-end',
    backgroundColor: COLORS.cardElevated,
    borderColor: COLORS.accent,
    borderWidth: 1,
  },
  bubbleText: {
    color: COLORS.textPrimary,
    fontSize: 15,
    lineHeight: 22,
  },
  hiddenAudioBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.bg,
    borderRadius: 10,
    padding: 10,
  },
  hiddenAudioText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    flex: 1,
    fontStyle: 'italic',
  },
  translationBox: {
    borderTopColor: COLORS.border,
    borderTopWidth: 1,
    paddingTop: 8,
  },
  translationText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  bubbleActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  bubbleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.bg,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  bubbleBtnText: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  shadowingCard: {
    backgroundColor: COLORS.card,
    borderColor: COLORS.accent,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  shadowingHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  shadowingTitle: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '800',
  },
  refreshShadowText: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '700',
  },
  playShadowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.accent,
    borderRadius: 10,
    paddingVertical: 10,
  },
  playShadowText: {
    color: COLORS.bg,
    fontSize: 13,
    fontWeight: '800',
  },
  toggleShadowLink: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  shadowGuideBox: {
    backgroundColor: COLORS.bg,
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  shadowPhraseText: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  shadowMarks: {
    color: COLORS.success,
    fontSize: 13,
    fontWeight: '600',
  },
  shadowMeta: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  shadowMicBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.success,
    borderRadius: 10,
    paddingVertical: 11,
  },
  shadowMicText: {
    color: COLORS.bg,
    fontSize: 13,
    fontWeight: '800',
  },
  shadowRecBox: {
    gap: 8,
  },
  shadowRecActions: {
    flexDirection: 'row',
    gap: 8,
  },
  shadowInput: {
    backgroundColor: COLORS.bg,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 10,
    color: COLORS.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  evalShadowBtn: {
    backgroundColor: COLORS.bg,
    borderColor: COLORS.success,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  evalShadowText: {
    color: COLORS.success,
    fontSize: 12,
    fontWeight: '700',
  },
  shadowResultBox: {
    backgroundColor: COLORS.bg,
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  shadowScore: {
    color: COLORS.accent,
    fontSize: 13,
    fontWeight: '800',
  },
  infoCard: {
    backgroundColor: COLORS.card,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    gap: 8,
    alignItems: 'flex-start',
  },
  infoTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  infoText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  smallActionBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  smallActionText: {
    color: COLORS.bg,
    fontSize: 13,
    fontWeight: '800',
  },
  bannerInfo: {
    backgroundColor: COLORS.accentSoft,
    borderRadius: 10,
    padding: 10,
  },
  bannerInfoText: {
    color: COLORS.accent,
    fontSize: 13,
    fontWeight: '600',
  },
  bannerError: {
    backgroundColor: COLORS.dangerSoft,
    borderRadius: 10,
    padding: 10,
  },
  bannerErrorText: {
    color: COLORS.danger,
    fontSize: 13,
    fontWeight: '600',
  },
  hintDrawer: {
    backgroundColor: COLORS.cardElevated,
    borderTopColor: COLORS.border,
    borderTopWidth: 1,
    padding: 12,
    gap: 8,
  },
  hintTip: {
    color: COLORS.warning,
    fontSize: 12,
    fontWeight: '600',
  },
  hintChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  hintChip: {
    backgroundColor: COLORS.bg,
    borderColor: COLORS.accent,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  hintChipText: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  footer: {
    backgroundColor: COLORS.card,
    borderTopColor: COLORS.border,
    borderTopWidth: 1,
    padding: 12,
    gap: 10,
  },
  rescueRow: {
    flexDirection: 'row',
    gap: 6,
  },
  rescueBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: COLORS.bg,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 6,
  },
  rescueText: {
    color: COLORS.textPrimary,
    fontSize: 11,
    fontWeight: '700',
  },
  modeToggleBtn: {
    backgroundColor: COLORS.bg,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
    justifyContent: 'center',
  },
  modeToggleBtnActive: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.accentSoft,
  },
  modeToggleText: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: '700',
  },
  recordingFooter: {
    gap: 8,
  },
  recordingBtnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  stopSendBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.danger,
    borderRadius: 12,
    paddingVertical: 11,
  },
  stopSendText: {
    color: COLORS.bg,
    fontSize: 13,
    fontWeight: '800',
  },
  cancelRecBtn: {
    backgroundColor: COLORS.bg,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  cancelRecText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  manualMicBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accent,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manualMicBtnWide: {
    width: 'auto',
    paddingHorizontal: 12,
    flexDirection: 'row',
    gap: 6,
  },
  holdMicLabel: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '700',
  },
  textInput: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 12,
    color: COLORS.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
});
