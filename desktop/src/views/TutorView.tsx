import {
  Ear,
  Eye,
  EyeOff,
  HelpCircle,
  Languages,
  Lightbulb,
  Loader2,
  Mic,
  PanelRightClose,
  PanelRightOpen,
  Repeat,
  Save,
  Send,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildDefaultRoleplayMission,
  PIMSLEUR_DRILL_MAX_TURNS,
  PIMSLEUR_DRILL_PASS_TARGET,
  REVIEW_MAX_TURNS,
  ROLEPLAY_MAX_TURNS,
} from '../../../src/domain/acquisitionHelpers';
import {
  getAvatarStyleMeta,
  getOtherAvatarNames,
  resolveAvatarState,
} from '../../../src/domain/avatarConfig';
import {
  isUnintelligibleAudioResponse,
  NO_AUDIO_LABEL_ES,
  resolveCorrectedFullSentence,
} from '../../../src/domain/audioTurnHelpers';
import { enforceSpeakerIdentity } from '../../../src/domain/identityGuard';
import type { DailyPlanStep } from '../../../src/domain/dailyPlanEngine';
import type {
  VocabHighlightItem,
  WordCorrectionItem,
} from '../../../src/domain/interactiveText';
import { parseHistoryCorrections } from '../../../src/db/repositories/chatHistoryRepo';
import type {
  ExplainAnswerResponse,
  RoleplayMission,
  SessionChunkItem,
  ShadowingEvalResponse,
  ShadowingPhraseResponse,
  SpeakingHintResponse,
  TutorCorrection,
} from '../../../src/domain/tutorSchemas';
import type {
  ActionableSessionSummary,
  AvatarStyle,
  ChatHistoryEntry,
  CurriculumUnit,
  MistakeRecord,
  TutorEmotion,
} from '../../../src/domain/types';
import { ChunksGoalBar } from '../components/ChunksGoalBar';
import { CorrectedSentencePracticeCard } from '../components/CorrectedSentencePracticeCard';
import { DailyPlanCard } from '../components/DailyPlanCard';
import { DesktopAvatar } from '../components/DesktopAvatar';
import { ExplainAnswerPanel } from '../components/ExplainAnswerPanel';
import { FeedbackCard } from '../components/FeedbackCard';
import {
  InteractiveBotText,
  InteractiveUserText,
} from '../components/InteractiveBubbleText';
import { MissionCard } from '../components/MissionCard';
import { SessionSummaryModal } from '../components/SessionSummaryModal';
import {
  DesktopAudioRecorder,
  formatRecordingDuration,
  type DesktopRecordedClip,
  type DesktopRecordingStatus,
} from '../services/webAudioRecorder';
import {
  ALLOWED_SPEECH_RATES,
  DEFAULT_GEMINI_TTS_VOICE,
  isTtsSpeaking,
  playRecordedAudioClip,
  replayLastTutorAudio,
  speakTutorText,
  stopTutorSpeech,
  subscribeTtsSpeaking,
  type SpeakEngineInfo,
} from '../services/webTtsService';
import type { DesktopBootstrapState } from '../types/ipc';

const MAX_STORED_USER_AUDIO_CLIPS = 20;

interface ChatTurnItem {
  id: string;
  role: 'tutor' | 'user';
  textEn: string;
  textEsHint?: string;
  userAudio?: DesktopRecordedClip;
  revealedText: boolean;
  revealedTranslation: boolean;
  corrections: TutorCorrection[];
  vocabHighlights?: VocabHighlightItem[];
  wordCorrections?: WordCorrectionItem[];
  correctedFullSentenceEn?: string | null;
  isUnintelligibleAudio?: boolean;
  explanation?: ExplainAnswerResponse;
  explanationOpen?: boolean;
  pronunciationTip: string | null;
  ukDifference: string | null;
  connectedSpeechTip: string | null;
  turn8MiniSummary: string | null;
}

function capRetainedUserAudio(items: ChatTurnItem[]): ChatTurnItem[] {
  let seen = 0;
  const keepIds = new Set<string>();
  for (let i = items.length - 1; i >= 0; i -= 1) {
    if (items[i].userAudio) {
      seen += 1;
      if (seen <= MAX_STORED_USER_AUDIO_CLIPS) {
        keepIds.add(items[i].id);
      }
    }
  }
  return items.map((item) =>
    item.userAudio && !keepIds.has(item.id)
      ? { ...item, userAudio: undefined }
      : item
  );
}

type ActiveAction =
  | null
  | 'greeting'
  | 'send'
  | 'rephrase'
  | 'hint'
  | 'shadowing'
  | 'shadowing_eval'
  | 'summarize'
  | 'explain';

interface TutorViewProps {
  bootstrap: DesktopBootstrapState;
  onBootstrapChange: (next: DesktopBootstrapState) => void;
  pendingDrillMistakeId: number | null;
  pendingReviewUnitId: string | null;
  onClearPendingLaunch: () => void;
  onOpenRoleplay: (scenarioId?: string) => void;
  onOpenStory: (storyId?: string) => void;
  onOpenPronunciation: () => void;
  onOpenSetup: () => void;
  onOpenPlacement: () => void;
}

function makeUid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function mapEntryToTurn(
  entry: ChatHistoryEntry,
  revealedDefault: boolean,
  avatarStyle: AvatarStyle = 'alex'
): ChatTurnItem {
  const avatarMeta = getAvatarStyleMeta(avatarStyle);
  const otherNames = getOtherAvatarNames(avatarMeta.id);
  const textEn =
    entry.role === 'tutor'
      ? enforceSpeakerIdentity(entry.text_en, avatarMeta.name, otherNames)
      : entry.text_en;
  const textEsHint =
    entry.role === 'tutor' && entry.text_es_hint
      ? enforceSpeakerIdentity(entry.text_es_hint, avatarMeta.name, otherNames)
      : entry.text_es_hint ?? undefined;

  return {
    id: `hist-${entry.id}`,
    role: entry.role,
    textEn,
    textEsHint,
    revealedText: entry.role === 'user' ? true : revealedDefault,
    revealedTranslation: false,
    corrections: parseHistoryCorrections(entry.corrections_json),
    pronunciationTip: entry.pronunciation_tip,
    ukDifference: entry.uk_difference,
    connectedSpeechTip: entry.connected_speech_tip,
    turn8MiniSummary: entry.turn_8_mini_summary,
  };
}

export function TutorView({
  bootstrap,
  onBootstrapChange,
  pendingDrillMistakeId,
  pendingReviewUnitId,
  onClearPendingLaunch,
  onOpenRoleplay,
  onOpenStory,
  onOpenPronunciation,
  onOpenSetup,
  onOpenPlacement,
}: TutorViewProps) {
  const { profile, currentUnit, envStatus } = bootstrap;
  const [sessionUid, setSessionUid] = useState(() => makeUid('sess'));
  const [messages, setMessages] = useState<ChatTurnItem[]>(() =>
    bootstrap.todayHistory.map((e) =>
      mapEntryToTurn(e, !profile.audio_first_mode, profile.avatar_style)
    )
  );
  const [sessionChunks, setSessionChunks] = useState<SessionChunkItem[]>(
    () => bootstrap.latestTodayChunks
  );
  const [usedChunks, setUsedChunks] = useState<string[]>([]);
  const [roleplayMission, setRoleplayMission] =
    useState<RoleplayMission | null>(null);
  const [roleplayTurn, setRoleplayTurn] = useState(1);

  const [activeDrillMistake, setActiveDrillMistake] =
    useState<MistakeRecord | null>(null);
  const [drillTurn, setDrillTurn] = useState(1);
  const [drillSuccesses, setDrillSuccesses] = useState(0);
  const [drillCompleted, setDrillCompleted] = useState(false);

  const [reviewUnit, setReviewUnit] = useState<CurriculumUnit | null>(null);
  const [reviewTurn, setReviewTurn] = useState(1);
  const [inputText, setInputText] = useState('');
  const [activeAction, setActiveAction] = useState<ActiveAction>(null);
  const busy = activeAction !== null;

  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);
  const [playingTtsId, setPlayingTtsId] = useState<string | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(() => isTtsSpeaking());
  const [voiceBadge, setVoiceBadge] = useState('Voz local');
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [tutorEmotion, setTutorEmotion] = useState<TutorEmotion>('happy');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [hintBox, setHintBox] = useState<SpeakingHintResponse | null>(null);
  const [shadowingOpen, setShadowingOpen] = useState(false);
  const [shadowingPhrase, setShadowingPhrase] =
    useState<ShadowingPhraseResponse | null>(null);
  const [shadowingInput, setShadowingInput] = useState('');
  const [shadowingResult, setShadowingResult] =
    useState<ShadowingEvalResponse | null>(null);
  const [shadowingTextVisible, setShadowingTextVisible] = useState(false);

  const [captureMode, setCaptureMode] = useState<'tap' | 'hold'>('hold');
  const [oneShotTapRec, setOneShotTapRec] = useState(false);
  const [recTarget, setRecTarget] = useState<'chat' | 'shadowing' | null>(null);
  const [recStatus, setRecStatus] = useState<DesktopRecordingStatus>({
    durationMs: 0,
    level: 0,
  });
  const [summaryModalOpen, setSummaryModalOpen] = useState(false);
  const [summaryData, setSummaryData] =
    useState<ActionableSessionSummary | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const sessionStartedAtRef = useRef(Date.now());
  const autoGreetAttemptedRef = useRef(bootstrap.todayHistory.length > 0);
  const holdPressedRef = useRef(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const prevCountRef = useRef(messages.length);
  const recorderRef = useRef(new DesktopAudioRecorder());
  const loadingTtsIdRef = useRef<string | null>(null);
  const playingTtsIdRef = useRef<string | null>(null);
  loadingTtsIdRef.current = loadingTtsId;
  playingTtsIdRef.current = playingTtsId;

  const activeUnit = reviewUnit ?? currentUnit;
  const speechRate = profile.speech_rate;
  const audioFirst = profile.audio_first_mode;
  const isChallengeActive =
    !activeDrillMistake && !reviewUnit && (activeUnit?.mastery_score ?? 0) >= 75;

  useEffect(() => {
    return subscribeTtsSpeaking((val) => {
      setIsSpeaking(val);
      if (!val) setPlayingTtsId(null);
    });
  }, []);

  useEffect(() => {
    const rec = recorderRef.current;
    return () => {
      void rec.cancelRecording();
      void stopTutorSpeech();
    };
  }, []);

  // Auto-scroll ONLY when a new message is added
  useEffect(() => {
    if (messages.length > prevCountRef.current && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop =
        scrollContainerRef.current.scrollHeight;
    }
    prevCountRef.current = messages.length;
  }, [messages.length]);

  const handleEngineUsed = useCallback((info: SpeakEngineInfo) => {
    if (info.engine === 'gemini_tts') {
      setVoiceBadge(
        info.cached
          ? `Voz ${info.voiceUsed ?? 'IA'} · Caché 0 €`
          : `Voz IA (${info.voiceUsed ?? 'Kore'})`
      );
    } else if (info.provider === 'kokoro') {
      setVoiceBadge(
        info.cached
          ? `Kokoro Local (${info.voiceUsed ?? 'af_heart'}) · Caché`
          : `Kokoro Local (${info.voiceUsed ?? 'af_heart'}) · 0 €`
      );
    } else {
      setVoiceBadge(
        info.voiceUsed
          ? `Windows TTS (${info.voiceUsed})`
          : 'Voz local (0 €)'
      );
    }
  }, []);

  const speakMessage = useCallback(
    (text: string, rateOverride?: number, targetId = 'auto') => {
      if (targetId !== 'auto' && playingTtsIdRef.current === targetId) {
        void stopTutorSpeech();
        setPlayingTtsId(null);
        setLoadingTtsId(null);
        return;
      }
      if (loadingTtsIdRef.current !== null) return;

      setLoadingTtsId(targetId);
      void speakTutorText(text, {
        rate: rateOverride ?? profile.speech_rate,
        language: profile.base_accent,
        engine: profile.tts_engine,
        geminiVoice: profile.gemini_tts_voice ?? DEFAULT_GEMINI_TTS_VOICE,
        localVoiceId: profile.tts_voice_id,
        onEngineUsed: handleEngineUsed,
        onStart: () => {
          setLoadingTtsId((prev) => (prev === targetId ? null : prev));
          setPlayingTtsId(targetId);
        },
        onDone: () => {
          setLoadingTtsId((prev) => (prev === targetId ? null : prev));
          setPlayingTtsId((prev) => (prev === targetId ? null : prev));
        },
        onError: () => {
          setLoadingTtsId((prev) => (prev === targetId ? null : prev));
          setPlayingTtsId((prev) => (prev === targetId ? null : prev));
        },
      }).then((info) => {
        if (info.engine === 'gemini_tts' || info.provider === 'kokoro') {
          setLoadingTtsId((prev) => (prev === targetId ? null : prev));
          if (info.engine === 'gemini_tts') {
            void window.tutorApi.getBootstrap().then(onBootstrapChange);
          }
        } else {
          setTimeout(() => {
            setLoadingTtsId((prev) => (prev === targetId ? null : prev));
          }, 1200);
        }
      });
    },
    [
      handleEngineUsed,
      onBootstrapChange,
      profile.base_accent,
      profile.gemini_tts_voice,
      profile.speech_rate,
      profile.tts_engine,
      profile.tts_voice_id,
    ]
  );

  const speakQuickPhrase = useCallback(
    (phrase: string) => {
      const clean = phrase.trim();
      if (!clean) return;
      setLoadingTtsId(null);
      setPlayingTtsId(null);
      void speakTutorText(clean, {
        rate: profile.speech_rate,
        language: profile.base_accent,
        engine: 'local_speech',
        localVoiceId: profile.tts_voice_id,
      });
    },
    [profile.base_accent, profile.speech_rate, profile.tts_voice_id]
  );

  const playUserClip = useCallback(
    async (msg: ChatTurnItem) => {
      if (!msg.userAudio) return;
      const targetId = `${msg.id}:self`;
      if (playingTtsIdRef.current === targetId) {
        await stopTutorSpeech();
        setPlayingTtsId(null);
        setLoadingTtsId(null);
        return;
      }
      if (loadingTtsIdRef.current !== null) return;

      setLoadingTtsId(targetId);
      try {
        await playRecordedAudioClip(msg.userAudio, {
          rate: speechRate,
          onStart: () => {
            setLoadingTtsId((prev) => (prev === targetId ? null : prev));
            setPlayingTtsId(targetId);
          },
          onDone: () => {
            setLoadingTtsId((prev) => (prev === targetId ? null : prev));
            setPlayingTtsId((prev) => (prev === targetId ? null : prev));
          },
          onError: (err) => {
            setLoadingTtsId((prev) => (prev === targetId ? null : prev));
            setPlayingTtsId((prev) => (prev === targetId ? null : prev));
            setErrorBanner(err.message);
          },
        });
      } catch (err) {
        setLoadingTtsId((prev) => (prev === targetId ? null : prev));
        setPlayingTtsId((prev) => (prev === targetId ? null : prev));
        setErrorBanner(
          err instanceof Error
            ? err.message
            : 'No se pudo reproducir tu grabación.'
        );
      }
    },
    [speechRate]
  );

  const replayLast = useCallback(
    (text: string, rateOverride?: number) => {
      const targetId = 'repeat_last';
      if (playingTtsIdRef.current === targetId && rateOverride === undefined) {
        void stopTutorSpeech();
        setPlayingTtsId(null);
        setLoadingTtsId(null);
        return;
      }
      if (loadingTtsIdRef.current !== null) return;

      setLoadingTtsId(targetId);
      void replayLastTutorAudio(rateOverride ?? profile.speech_rate, {
        text,
        language: profile.base_accent,
        engine: profile.tts_engine,
        geminiVoice: profile.gemini_tts_voice ?? DEFAULT_GEMINI_TTS_VOICE,
        localVoiceId: profile.tts_voice_id,
        onEngineUsed: handleEngineUsed,
        onStart: () => {
          setLoadingTtsId((prev) => (prev === targetId ? null : prev));
          setPlayingTtsId(targetId);
        },
        onDone: () => {
          setLoadingTtsId((prev) => (prev === targetId ? null : prev));
          setPlayingTtsId((prev) => (prev === targetId ? null : prev));
        },
        onError: () => {
          setLoadingTtsId((prev) => (prev === targetId ? null : prev));
          setPlayingTtsId((prev) => (prev === targetId ? null : prev));
        },
      }).then((info) => {
        if (info.engine === 'gemini_tts' || info.provider === 'kokoro') {
          setLoadingTtsId((prev) => (prev === targetId ? null : prev));
        } else {
          setTimeout(() => {
            setLoadingTtsId((prev) => (prev === targetId ? null : prev));
          }, 1200);
        }
      });
    },
    [
      handleEngineUsed,
      profile.base_accent,
      profile.gemini_tts_voice,
      profile.speech_rate,
      profile.tts_engine,
      profile.tts_voice_id,
    ]
  );

  const startSession = useCallback(
    async (reviewUnitId?: string | null) => {
      if (!envStatus.configured || busy) return;
      setActiveAction('greeting');
      setErrorBanner(null);
      setStatusBanner(
        reviewUnitId
          ? `Iniciando repaso de ${reviewUnitId} (5–6 turnos guiados)...`
          : 'Conectando con tu tutor...'
      );
      try {
        const opened = await window.tutorApi.startTutorSession({
          reviewUnitId: reviewUnitId ?? null,
        });
        const isReview = Boolean(
          reviewUnitId && opened.unit.id !== currentUnit?.id
        );
        setSessionUid(opened.sessionUid);
        setReviewUnit(isReview ? opened.unit : null);
        setReviewTurn(1);
        setActiveDrillMistake(null);
        if (opened.response.session_chunks?.length) {
          setSessionChunks(opened.response.session_chunks);
          setUsedChunks([]);
        }
        if (!isReview && opened.response.roleplay_mission) {
          setRoleplayMission(opened.response.roleplay_mission);
        } else {
          setRoleplayMission(null);
        }
        setRoleplayTurn(1);
        setTutorEmotion(opened.response.tutor_emotion ?? 'happy');
        const turn: ChatTurnItem = {
          ...mapEntryToTurn(opened.historyEntry, !audioFirst),
          vocabHighlights: opened.response.vocab_highlights,
        };
        sessionStartedAtRef.current = Date.now();
        setMessages((prev) => [...prev, turn]);
        setStatusBanner(null);
        onBootstrapChange(opened.bootstrap);
        speakMessage(opened.response.tutor_reply_en, undefined, turn.id);
      } catch (err) {
        setStatusBanner(null);
        setErrorBanner(
          err instanceof Error
            ? err.message
            : 'No se pudo iniciar la conversación.'
        );
      } finally {
        setActiveAction(null);
      }
    },
    [audioFirst, busy, envStatus.configured, onBootstrapChange, speakMessage]
  );

  const startDrill = useCallback(
    async (mistakeId: number) => {
      if (!envStatus.configured || busy) return;
      setActiveAction('greeting');
      setErrorBanner(null);
      setShadowingOpen(false);
      setReviewUnit(null);
      setHintBox(null);
      setStatusBanner(
        'Iniciando Recuerdo Activo Oral (estilo Pimsleur): produce la forma correcta de memoria.'
      );
      try {
        const res = await window.tutorApi.startMistakeDrill(mistakeId);
        setSessionUid(res.sessionUid);
        setActiveDrillMistake(res.mistake);
        setDrillTurn(1);
        setDrillSuccesses(0);
        setDrillCompleted(false);
        setSessionChunks([]);
        setUsedChunks([]);
        setRoleplayMission(null);
        setTutorEmotion(res.response.tutor_emotion ?? 'encouraging');
        const firstTurn = mapEntryToTurn(res.historyEntry, !audioFirst);
        sessionStartedAtRef.current = Date.now();
        setMessages([firstTurn]);
        setStatusBanner(null);
        onBootstrapChange(res.bootstrap);
        speakMessage(res.response.tutor_reply_en, undefined, firstTurn.id);
      } catch (err) {
        setStatusBanner(null);
        setErrorBanner(
          err instanceof Error
            ? err.message
            : 'No se pudo iniciar la práctica del error.'
        );
      } finally {
        setActiveAction(null);
      }
    },
    [audioFirst, busy, envStatus.configured, onBootstrapChange, speakMessage]
  );

  // Handle launches from Roadmap / Mistakes tabs
  useEffect(() => {
    if (!envStatus.configured) return;
    if (pendingDrillMistakeId !== null) {
      autoGreetAttemptedRef.current = true;
      onClearPendingLaunch();
      void startDrill(pendingDrillMistakeId);
      return;
    }
    if (pendingReviewUnitId !== null) {
      autoGreetAttemptedRef.current = true;
      onClearPendingLaunch();
      void startSession(
        pendingReviewUnitId === currentUnit?.id ? null : pendingReviewUnitId
      );
    }
  }, [
    currentUnit?.id,
    envStatus.configured,
    onClearPendingLaunch,
    pendingDrillMistakeId,
    pendingReviewUnitId,
    startDrill,
    startSession,
  ]);

  // Initial auto-greet ONLY when today's persisted chat is empty
  useEffect(() => {
    if (
      envStatus.configured &&
      profile.placement_completed &&
      currentUnit &&
      messages.length === 0 &&
      !autoGreetAttemptedRef.current &&
      pendingDrillMistakeId === null &&
      pendingReviewUnitId === null
    ) {
      autoGreetAttemptedRef.current = true;
      void startSession(null);
    }
  }, [
    currentUnit,
    envStatus.configured,
    messages.length,
    pendingDrillMistakeId,
    pendingReviewUnitId,
    profile.placement_completed,
    startSession,
  ]);

  const handleSendTurn = async (audioClip?: DesktopRecordedClip) => {
    const trimmed = audioClip ? '' : inputText.trim();
    if ((!audioClip && !trimmed) || !activeUnit || busy) return;

    setActiveAction('send');
    setErrorBanner(null);
    setHintBox(null);
    if (!audioClip) setInputText('');

    const optimisticId = makeUid('usr');
    const optimisticMsg: ChatTurnItem = {
      id: optimisticId,
      role: 'user',
      textEn: audioClip
        ? `🎤 Analizando audio (${(audioClip.durationMs / 1000).toFixed(1)}s)...`
        : trimmed,
      ...(audioClip ? { userAudio: audioClip } : {}),
      revealedText: true,
      revealedTranslation: false,
      corrections: [],
      pronunciationTip: null,
      ukDifference: null,
      connectedSpeechTip: null,
      turn8MiniSummary: null,
    };
    setMessages((prev) => capRetainedUserAudio([...prev, optimisticMsg]));

    try {
      const userTurnCount = messages.filter((m) => m.role === 'user').length;
      const turnInWindow = (userTurnCount % 8) + 1;
      const isReviewActive = Boolean(reviewUnit && !activeDrillMistake);
      const res = await window.tutorApi.sendTutorTurn({
        sessionUid,
        unitId: activeUnit.id,
        ...(trimmed ? { text: trimmed } : {}),
        ...(audioClip ? { audio: audioClip } : {}),
        activeSessionChunks: activeDrillMistake ? undefined : sessionChunks,
        usedChunks,
        roleplayTurn,
        drillMistakeId: activeDrillMistake?.id ?? null,
        drillTurn,
        isReviewMode: isReviewActive,
        ...(isReviewActive ? { reviewTurn } : {}),
        turnNumberInSession: turnInWindow,
      });

      const isUnintelligible =
        Boolean(res.audioUnintelligible) ||
        isUnintelligibleAudioResponse({
          sentAudio: Boolean(audioClip),
          audioUnintelligible: res.response.audio_unintelligible,
          transcriptionUser: res.response.transcription_user,
        });

      const resolvedUserText = isUnintelligible
        ? NO_AUDIO_LABEL_ES
        : res.finalUserText;

      if (isUnintelligible) {
        const retryTurn: ChatTurnItem = {
          id: makeUid('tut'),
          role: 'tutor',
          textEn: res.response.tutor_reply_en,
          textEsHint: res.response.tutor_reply_es_hint,
          revealedText: true,
          revealedTranslation: false,
          corrections: [],
          vocabHighlights: res.response.vocab_highlights,
          pronunciationTip: null,
          ukDifference: null,
          connectedSpeechTip: null,
          turn8MiniSummary: null,
        };
        setMessages((prev) => [
          ...prev.map((m) =>
            m.id === optimisticId
              ? {
                  ...m,
                  textEn: resolvedUserText,
                  wordCorrections: [],
                  corrections: [],
                  correctedFullSentenceEn: null,
                  isUnintelligibleAudio: true,
                }
              : m
          ),
          retryTurn,
        ]);
        setTutorEmotion('encouraging');
        setStatusBanner(
          'No se detectó voz en el audio. Graba de nuevo hablando cerca del micrófono.'
        );
        onBootstrapChange(res.bootstrap);
        speakMessage(res.response.tutor_reply_en, undefined, retryTurn.id);
        return;
      }

      const isPause = Boolean(res.response.is_coaching_pause);
      if (isReviewActive && !isPause) {
        setReviewTurn((t) => Math.min(REVIEW_MAX_TURNS, t + 1));
      }

      setUsedChunks(res.updatedUsedChunks);
      if (res.roleplayMission) setRoleplayMission(res.roleplayMission);
      if (isChallengeActive && !isPause) {
        setRoleplayTurn((t) => Math.min(ROLEPLAY_MAX_TURNS, t + 1));
      }

      if (activeDrillMistake) {
        const nextSucc = res.drillPassed ? drillSuccesses + 1 : drillSuccesses;
        setDrillSuccesses(nextSucc);
        if (
          nextSucc >= PIMSLEUR_DRILL_PASS_TARGET ||
          drillTurn >= PIMSLEUR_DRILL_MAX_TURNS
        ) {
          setDrillCompleted(true);
        } else {
          setDrillTurn((t) => t + 1);
        }
      }

      const correctedFullSentenceEn = resolveCorrectedFullSentence({
        sentAudio: Boolean(audioClip),
        isUnintelligible: false,
        userText: resolvedUserText,
        correctedFullSentenceEn: res.response.corrected_full_sentence_en,
        hasErrors: res.response.has_errors,
        corrections: res.response.corrections,
        wordCorrections: res.response.word_corrections,
        pronunciationTip: res.response.pronunciation_tip,
        pronunciationFeedback: res.response.pronunciation_feedback,
      });

      const tutorTurn: ChatTurnItem = {
        ...(res.tutorHistoryEntry
          ? mapEntryToTurn(
              res.tutorHistoryEntry,
              !audioFirst || isPause,
              profile.avatar_style
            )
          : {
              id: makeUid('tut'),
              role: 'tutor',
              textEn: res.response.tutor_reply_en,
              textEsHint: res.response.tutor_reply_es_hint,
              revealedText: !audioFirst || isPause,
              revealedTranslation: false,
              corrections: res.response.corrections,
              pronunciationTip: res.response.pronunciation_tip ?? null,
              ukDifference: res.response.uk_difference ?? null,
              connectedSpeechTip: res.response.connected_speech_tip ?? null,
              turn8MiniSummary: res.response.turn_8_mini_summary ?? null,
            }),
        ...(isPause ? { revealedTranslation: true } : {}),
        vocabHighlights: res.response.vocab_highlights,
      };
      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === optimisticId
            ? {
                ...m,
                textEn: resolvedUserText,
                wordCorrections: res.response.word_corrections,
                corrections: res.response.corrections,
                correctedFullSentenceEn,
                isUnintelligibleAudio: false,
              }
            : m
        ),
        tutorTurn,
      ]);

      const banners: string[] = [];
      if (res.newlyMatchedChunks.length > 0) {
        banners.push(`🧩 Chunk usado: ${res.newlyMatchedChunks.join(', ')}`);
      }
      if (res.newlyResolvedMistakeIds.length > 0) {
        banners.push(
          `✅ ¡Superaste ${res.newlyResolvedMistakeIds.length} error(es) en SRS!`
        );
      }
      if (res.progressOutcome.masteredNow) {
        setRoleplayMission(null);
        setRoleplayTurn(1);
        setSessionChunks([]);
        setUsedChunks([]);
        banners.push(
          res.progressOutcome.nextUnitId
            ? `🎉 ¡Unidad dominada! Desbloqueada ${res.progressOutcome.nextUnitId}.`
            : '🎉 ¡Has completado todo el currículo hasta C2!'
        );
      } else if (res.progressOutcome.challengeUnlocked && !isChallengeActive) {
        setRoleplayTurn(1);
        setRoleplayMission(
          res.roleplayMission ??
            buildDefaultRoleplayMission(activeUnit, profile.avatar_style)
        );
        banners.push('🎯 ¡75/100 alcanzado! Activado Roleplay final.');
      }
      setStatusBanner(banners.length > 0 ? banners.join(' ') : null);
      setTutorEmotion(
        res.response.tutor_emotion ??
          (res.progressOutcome.masteredNow ? 'proud' : 'happy')
      );

      onBootstrapChange(res.bootstrap);
      speakMessage(res.response.tutor_reply_en, undefined, tutorTurn.id);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      if (!audioClip && trimmed) setInputText(trimmed);
      setErrorBanner(
        err instanceof Error ? err.message : 'Error al enviar el turno.'
      );
    } finally {
      setActiveAction(null);
    }
  };

  const handleExplainAnswer = async (msgIndex: number) => {
    const msg = messages[msgIndex];
    if (!msg || msg.role !== 'user' || !activeUnit || busy) return;
    if (msg.explanation) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id ? { ...m, explanationOpen: !m.explanationOpen } : m
        )
      );
      return;
    }

    const prevTutor = [...messages.slice(0, msgIndex)]
      .reverse()
      .find((m) => m.role === 'tutor');

    setActiveAction('explain');
    setErrorBanner(null);
    try {
      const res = await window.tutorApi.explainUserAnswer({
        userMessageEn: msg.textEn,
        previousBotMessageEn: prevTutor?.textEn,
        contextLabel: `Unidad ${activeUnit.id}: ${activeUnit.title}`,
        existingCorrections: msg.corrections,
      });
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? { ...m, explanation: res.data, explanationOpen: true }
            : m
        )
      );
      onBootstrapChange(res.bootstrap);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'No se pudo explicar tu respuesta.'
      );
    } finally {
      setActiveAction(null);
    }
  };

  const handleStartRecording = async (
    target: 'chat' | 'shadowing',
    options?: { oneShotTap?: boolean }
  ) => {
    if (busy || recTarget !== null) return;
    setErrorBanner(null);
    setRecStatus({ durationMs: 0, level: 0 });
    const useOneShot = Boolean(options?.oneShotTap);
    setOneShotTapRec(useOneShot);
    await stopTutorSpeech();
    try {
      await recorderRef.current.startRecording({
        onStatus: setRecStatus,
        onMaxDurationReached: () => void handleStopRecording(target),
      });
      if (target === 'chat' && captureMode === 'hold' && !useOneShot && !holdPressedRef.current) {
        await recorderRef.current.cancelRecording();
        setRecTarget(null);
        setOneShotTapRec(false);
        return;
      }
      setRecTarget(target);
    } catch (err) {
      holdPressedRef.current = false;
      setRecTarget(null);
      setOneShotTapRec(false);
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'No se pudo acceder al micrófono del PC.'
      );
    }
  };

  const handleStopRecording = async (targetOverride?: 'chat' | 'shadowing') => {
    const target = targetOverride ?? recTarget;
    holdPressedRef.current = false;
    setOneShotTapRec(false);
    if (!recorderRef.current.isRecording) {
      setRecTarget(null);
      return;
    }
    try {
      const clip = await recorderRef.current.stopRecording();
      setRecTarget(null);
      if (target === 'shadowing') {
        await handleEvalShadowing(clip);
      } else {
        await handleSendTurn(clip);
      }
    } catch (err) {
      setRecTarget(null);
      setErrorBanner(
        err instanceof Error ? err.message : 'Error procesando el audio.'
      );
    }
  };

  const handleCancelRecording = async () => {
    holdPressedRef.current = false;
    setOneShotTapRec(false);
    await recorderRef.current.cancelRecording();
    setRecTarget(null);
  };

  const handleRephrase = async () => {
    const lastTutor = [...messages].reverse().find((m) => m.role === 'tutor');
    if (!lastTutor || !activeUnit || busy) return;
    setActiveAction('rephrase');
    setErrorBanner(null);
    try {
      const res = await window.tutorApi.rephraseSimpler({
        sessionUid,
        unitId: activeUnit.id,
        lastTutorMessageEn: lastTutor.textEn,
      });
      const turn = mapEntryToTurn(res.historyEntry, !audioFirst);
      setMessages((prev) => [...prev, turn]);
      onBootstrapChange(res.bootstrap);
      speakMessage(res.data.simpler_reply_en, undefined, turn.id);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'No se pudo simplificar.'
      );
    } finally {
      setActiveAction(null);
    }
  };

  const handleHint = async () => {
    const lastTutor = [...messages].reverse().find((m) => m.role === 'tutor');
    if (!lastTutor || !activeUnit || busy) return;
    setActiveAction('hint');
    setErrorBanner(null);
    try {
      const res = await window.tutorApi.generateSpeakingHint({
        unitId: activeUnit.id,
        lastTutorMessageEn: lastTutor.textEn,
      });
      setHintBox(res.data);
      onBootstrapChange(res.bootstrap);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'No se pudo generar pista.'
      );
    } finally {
      setActiveAction(null);
    }
  };

  const handleStartShadowing = async () => {
    if (!activeUnit || busy) return;
    setShadowingOpen(true);
    setShadowingResult(null);
    setShadowingInput('');
    setShadowingTextVisible(!audioFirst);
    setActiveAction('shadowing');
    setErrorBanner(null);
    try {
      const res = await window.tutorApi.generateShadowingPhrase({
        unitId: activeUnit.id,
      });
      setShadowingPhrase(res.data);
      onBootstrapChange(res.bootstrap);
      speakMessage(res.data.phrase_en, undefined, 'shadowing_phrase');
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'No se pudo generar frase Shadowing.'
      );
    } finally {
      setActiveAction(null);
    }
  };

  const handleEvalShadowing = async (clip?: DesktopRecordedClip) => {
    if (!activeUnit || !shadowingPhrase || busy) return;
    const trimmed = clip ? '' : shadowingInput.trim();
    if (!clip && !trimmed) return;
    setActiveAction('shadowing_eval');
    setErrorBanner(null);
    try {
      const res = await window.tutorApi.evaluateShadowingAttempt({
        unitId: activeUnit.id,
        targetPhrase: shadowingPhrase.phrase_en,
        ...(trimmed ? { text: trimmed } : {}),
        ...(clip ? { audio: clip } : {}),
      });
      setShadowingResult(res.data);
      onBootstrapChange(res.bootstrap);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Error evaluando Shadowing.'
      );
    } finally {
      setActiveAction(null);
    }
  };

  const handleSummarize = async () => {
    if (busy || messages.length < 2) return;
    setSummaryModalOpen(true);
    setSummaryError(null);
    setSummaryData(null);
    setActiveAction('summarize');
    setErrorBanner(null);
    try {
      const res = await window.tutorApi.summarizeSession({
        sessionUid,
        unitId: activeUnit?.id ?? null,
        startedAtMs: sessionStartedAtRef.current,
      });
      setSessionUid(res.newSessionUid);
      sessionStartedAtRef.current = Date.now();
      onBootstrapChange(res.bootstrap);
      if (res.summarized && res.actionable) {
        setSummaryData(res.actionable);
        setStatusBanner(
          'Resumen accionable guardado. Tu conversación completa sigue intacta aquí y en Historial.'
        );
      } else {
        setSummaryModalOpen(false);
        setStatusBanner(
          'Se necesitan al menos 2 turnos en esta ronda para resumir.'
        );
      }
    } catch (err) {
      setSummaryError(
        err instanceof Error ? err.message : 'No se pudo generar el resumen.'
      );
    } finally {
      setActiveAction(null);
    }
  };

  const handleSaveLocalSummaryFallback = async () => {
    setActiveAction('summarize');
    setSummaryError(null);
    try {
      const res = await window.tutorApi.saveLocalSessionSummary({
        sessionUid,
        unitId: activeUnit?.id ?? null,
        startedAtMs: sessionStartedAtRef.current,
      });
      setSessionUid(res.newSessionUid);
      sessionStartedAtRef.current = Date.now();
      onBootstrapChange(res.bootstrap);
      if (res.summarized && res.actionable) {
        setSummaryData(res.actionable);
      }
    } catch (err) {
      setSummaryError(
        err instanceof Error ? err.message : 'No se pudo guardar el resumen local.'
      );
    } finally {
      setActiveAction(null);
    }
  };

  const handleToggleDailyPlanStep = async (stepId: string) => {
    const next = await window.tutorApi.toggleDailyPlanStep({
      dayKey: bootstrap.dailyPlan.dayKey,
      stepId,
    });
    onBootstrapChange(next);
  };

  const handleLaunchDailyStep = (step: DailyPlanStep) => {
    switch (step.type) {
      case 'pronunciation':
        onOpenPronunciation();
        break;
      case 'roleplay':
        onOpenRoleplay(step.targetParams.scenarioId);
        break;
      case 'story':
        onOpenStory(step.targetParams.storyId);
        break;
      case 'mistake_drill':
        if (step.targetParams.mistakeId) {
          void startDrill(step.targetParams.mistakeId);
        }
        break;
      case 'shadowing':
        if (!shadowingOpen) void handleStartShadowing();
        break;
      case 'unit_review':
        if (step.targetParams.unitId) {
          void startSession(step.targetParams.unitId);
        }
        break;
      case 'tutor_conversation':
      default:
        if (messages.length === 0) {
          void startSession(null);
        } else {
          scrollContainerRef.current?.scrollTo({
            top: scrollContainerRef.current.scrollHeight,
            behavior: 'smooth',
          });
        }
        break;
    }
  };

  const handleSpeedPreset = async (rate: number) => {
    const updated = await window.tutorApi.updateProfile({
      speech_rate: rate,
      speech_rate_manual_override: true,
    });
    onBootstrapChange(updated);
    const lastTutor = [...messages].reverse().find((m) => m.role === 'tutor');
    if (lastTutor) replayLast(lastTutor.textEn, rate);
  };

  const lastTutorMessage = [...messages]
    .reverse()
    .find((m) => m.role === 'tutor');

  const avatarState = resolveAvatarState({
    isRecording: recTarget !== null,
    isThinking: busy,
    isSpeaking,
  });

  const showAside =
    rightPanelOpen &&
    (profile.avatar_enabled ||
      Boolean(activeDrillMistake) ||
      Boolean(reviewUnit) ||
      (isChallengeActive && Boolean(activeUnit)) ||
      (!activeDrillMistake && sessionChunks.length > 0));

  return (
    <div className="tutor-shell">
      <div className="tutor-center">
        <div className="tutor-header">
          <div className="header-main-row">
            <div className="header-title-group">
              <span
                className={`level-pill ${
                  reviewUnit && !activeDrillMistake ? 'level-pill-review' : ''
                }`}
              >
                {activeUnit?.cefr_level ?? profile.cefr_level}
              </span>
              <div style={{ minWidth: 0 }}>
                <div
                  className="tiny"
                  style={{
                    color:
                      reviewUnit && !activeDrillMistake
                        ? 'var(--warning)'
                        : 'var(--accent-text)',
                    fontWeight: 700,
                  }}
                >
                  {activeDrillMistake
                    ? `Recuerdo Oral · ${activeDrillMistake.category.toUpperCase()}`
                    : reviewUnit
                      ? `Repaso ${reviewUnit.cefr_level} · ${reviewUnit.id}`
                      : activeUnit
                        ? `${activeUnit.id} · ${profile.base_accent}`
                        : 'Sin unidad'}
                </div>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: 14,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {activeDrillMistake
                    ? 'Práctica Pimsleur de memoria'
                    : activeUnit?.title ?? 'Cargando...'}
                </div>
              </div>

              <div className="header-progress-inline">
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{
                      width:
                        reviewUnit && !activeDrillMistake
                          ? `${Math.min(100, Math.round((reviewTurn / REVIEW_MAX_TURNS) * 100))}%`
                          : `${activeUnit?.mastery_score ?? 0}%`,
                      backgroundColor:
                        reviewUnit || isChallengeActive
                          ? 'var(--warning)'
                          : 'var(--accent)',
                    }}
                  />
                </div>
                <span className="muted tiny" style={{ whiteSpace: 'nowrap' }}>
                  {reviewUnit && !activeDrillMistake
                    ? `${Math.min(reviewTurn, REVIEW_MAX_TURNS)}/${REVIEW_MAX_TURNS}`
                    : `${activeUnit?.mastery_score ?? 0}/100`}
                </span>
              </div>
            </div>

            <div className="header-controls-group">
              <div className="row gap-xs">
                {ALLOWED_SPEECH_RATES.map((rate) => {
                  const active = Math.abs(speechRate - rate) < 0.03;
                  return (
                    <button
                      key={rate}
                      type="button"
                      className={`filter-pill ${active ? 'active' : ''}`}
                      onClick={() => void handleSpeedPreset(rate)}
                    >
                      {rate}x
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                className="btn-ghost-sm"
                title={voiceBadge}
                disabled={
                  !lastTutorMessage ||
                  (loadingTtsId !== null && loadingTtsId !== 'repeat_last')
                }
                onClick={() =>
                  lastTutorMessage && replayLast(lastTutorMessage.textEn)
                }
              >
                {loadingTtsId === 'repeat_last' ? (
                  <Loader2 className="spin" size={14} />
                ) : playingTtsId === 'repeat_last' ? (
                  <Square size={14} />
                ) : (
                  <Volume2 size={14} />
                )}
                {loadingTtsId === 'repeat_last'
                  ? 'Cargando...'
                  : playingTtsId === 'repeat_last'
                    ? 'Detener'
                    : 'Repetir último'}
              </button>

              {messages.length >= 2 && !activeDrillMistake ? (
                <button
                  type="button"
                  className="btn-ghost-sm"
                  disabled={busy}
                  onClick={() => void handleSummarize()}
                >
                  {activeAction === 'summarize' ? (
                    <Loader2 className="spin" size={14} />
                  ) : (
                    <Save size={14} color="var(--warning)" />
                  )}
                  {activeAction === 'summarize' ? 'Finalizando...' : 'Finalizar sesión'}
                </button>
              ) : null}

              <button
                type="button"
                className={`btn-ghost-sm ${shadowingOpen ? 'active' : ''}`}
                disabled={busy}
                onClick={() => {
                  if (shadowingOpen) setShadowingOpen(false);
                  else void handleStartShadowing();
                }}
              >
                {activeAction === 'shadowing' ? (
                  <Loader2 className="spin" size={14} />
                ) : (
                  <Repeat size={14} />
                )}
                {activeAction === 'shadowing' ? 'Cargando...' : 'Shadowing'}
              </button>

              <button
                type="button"
                className={`btn-ghost-sm ${rightPanelOpen ? 'active' : ''}`}
                title={
                  rightPanelOpen
                    ? 'Ocultar panel de compañera y chunks'
                    : 'Mostrar panel de compañera y chunks'
                }
                onClick={() => setRightPanelOpen((v) => !v)}
              >
                {rightPanelOpen ? (
                  <PanelRightClose size={14} />
                ) : (
                  <PanelRightOpen size={14} />
                )}
              </button>
            </div>
          </div>
        </div>

        <div className="chat-scroll stack-sm" ref={scrollContainerRef}>
        <DailyPlanCard
          plan={bootstrap.dailyPlan}
          onStartStep={handleLaunchDailyStep}
          onToggleStep={(stepId) => void handleToggleDailyPlanStep(stepId)}
        />

        {!envStatus.configured ? (
          <div className="card stack-xs">
            <strong>Configura tu clave API primero</strong>
            <p className="muted small">
              Falta una clave Gemini para iniciar sesiones con el tutor.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={onOpenSetup}
            >
              Configurar clave API
            </button>
          </div>
        ) : null}

        {!profile.placement_completed ? (
          <div className="card stack-xs">
            <strong>Examen de nivel pendiente</strong>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onOpenPlacement}
            >
              Hacer examen de nivel ahora
            </button>
          </div>
        ) : null}

        {shadowingOpen ? (
          <div className="card stack-sm" style={{ borderColor: 'var(--accent)' }}>
            <div className="row-between">
              <strong style={{ color: 'var(--accent-text)' }}>
                Ejercicio de Shadowing
              </strong>
              <button
                type="button"
                className="btn-ghost-sm"
                onClick={() => void handleStartShadowing()}
              >
                Nueva frase
              </button>
            </div>
            {shadowingPhrase ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() =>
                    speakMessage(
                      shadowingPhrase.phrase_en,
                      undefined,
                      'shadowing_phrase'
                    )
                  }
                >
                  <Volume2 size={15} /> Escuchar frase modelo ({speechRate}x)
                </button>
                <button
                  type="button"
                  className="btn-link"
                  onClick={() => setShadowingTextVisible((v) => !v)}
                >
                  {shadowingTextVisible
                    ? 'Ocultar guía escrita'
                    : 'Ver frase, connected speech y ritmo'}
                </button>
                {shadowingTextVisible ? (
                  <div className="guide-box stack-xs">
                    <strong>{shadowingPhrase.phrase_en}</strong>
                    <div className="tiny">
                      Enlaces: {shadowingPhrase.connected_speech_marks}
                    </div>
                    <div className="muted tiny">
                      Ritmo: {shadowingPhrase.rhythm_focus}
                    </div>
                    <div className="muted tiny">
                      ES: {shadowingPhrase.translation_es}
                    </div>
                  </div>
                ) : null}

                <div className="row gap-sm">
                  {recTarget === 'shadowing' ? (
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={() => void handleStopRecording('shadowing')}
                    >
                      <Square size={14} /> Evaluar audio (
                      {formatRecordingDuration(recStatus.durationMs)})
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={busy || recTarget !== null}
                      onClick={() => void handleStartRecording('shadowing')}
                    >
                      <Mic size={14} /> Grabar mi voz para Shadowing
                    </button>
                  )}
                </div>

                <div className="row gap-sm">
                  <input
                    className="input"
                    value={shadowingInput}
                    onChange={(e) => setShadowingInput(e.target.value)}
                    placeholder="O escribe tu intento..."
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busy || !shadowingInput.trim()}
                    onClick={() => void handleEvalShadowing()}
                  >
                    {activeAction === 'shadowing_eval'
                      ? 'Evaluando...'
                      : 'Evaluar'}
                  </button>
                </div>

                {shadowingResult ? (
                  <div className="guide-box stack-xs">
                    <strong>
                      Puntuación: {shadowingResult.overall_score}/100 · Entonación{' '}
                      {shadowingResult.intonation_score} · Ritmo{' '}
                      {shadowingResult.rhythm_score}
                    </strong>
                    <div className="tiny">{shadowingResult.what_sounded_great}</div>
                    <div className="tiny muted">
                      Mejorar: {shadowingResult.retry_focus_es}
                    </div>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="row gap-sm">
                <Loader2 className="spin" size={16} /> Generando frase...
              </div>
            )}
          </div>
        ) : null}

        {messages.length === 0 && envStatus.configured ? (
          <div className="card stack-xs">
            {busy ? (
              <div className="row gap-sm">
                <Loader2 className="spin" size={18} color="var(--accent)" />
                <strong>Conectando con tu tutor...</strong>
              </div>
            ) : (
              <>
                <strong>Sesión lista</strong>
                <div className="muted small">
                  Pulsa abajo para iniciar la conversación por voz en{' '}
                  {activeUnit?.id ?? 'tu unidad actual'}.
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void startSession(reviewUnit?.id ?? null)}
                >
                  Iniciar sesión por voz
                </button>
              </>
            )}
          </div>
        ) : null}

        {messages.map((msg, idx) => (
          <div key={msg.id} className="stack-xs">
            <div
              className={`bubble ${
                msg.role === 'user' ? 'bubble-user' : 'bubble-tutor'
              }`}
            >
              {msg.role === 'tutor' && audioFirst && !msg.revealedText ? (
                <div className="row gap-sm muted small">
                  <Ear size={16} color="var(--accent)" />
                  Modo Oído primero: escucha el audio antes de leer el texto.
                </div>
              ) : msg.role === 'tutor' ? (
                <InteractiveBotText
                  text={msg.textEn}
                  vocabHighlights={msg.vocabHighlights}
                  extraGlossary={sessionChunks.map((c) => ({
                    phrase: c.chunk,
                    translationEs: c.meaning_es,
                    noteEs: c.example_en,
                  }))}
                  onSpeakPhrase={speakQuickPhrase}
                />
              ) : (
                <InteractiveUserText
                  text={msg.textEn}
                  wordCorrections={msg.wordCorrections}
                  corrections={msg.corrections}
                />
              )}

              {msg.role === 'tutor' &&
              msg.revealedTranslation &&
              msg.textEsHint ? (
                <div className="translation-box">{msg.textEsHint}</div>
              ) : null}

              {msg.role === 'user' &&
              !msg.textEn.startsWith('🎤 Analizando audio') ? (
                <div className="row gap-xs" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                  {msg.userAudio ? (
                    <button
                      type="button"
                      className="btn-ghost-sm"
                      style={{
                        borderColor: 'var(--success)',
                        color: 'var(--success)',
                      }}
                      disabled={
                        loadingTtsId !== null && loadingTtsId !== `${msg.id}:self`
                      }
                      onClick={() => void playUserClip(msg)}
                    >
                      {playingTtsId === `${msg.id}:self` ? (
                        <Square size={13} />
                      ) : (
                        <Mic size={13} />
                      )}
                      {playingTtsId === `${msg.id}:self` ? 'Detener' : 'Mi voz'}
                    </button>
                  ) : null}

                  {!msg.isUnintelligibleAudio ? (
                    <>
                      <button
                        type="button"
                        className="btn-ghost-sm"
                        disabled={
                          loadingTtsId !== null && loadingTtsId !== `${msg.id}:tts`
                        }
                        onClick={() =>
                          speakMessage(msg.textEn, undefined, `${msg.id}:tts`)
                        }
                      >
                        {loadingTtsId === `${msg.id}:tts` ? (
                          <Loader2 className="spin" size={13} />
                        ) : playingTtsId === `${msg.id}:tts` ? (
                          <Square size={13} />
                        ) : (
                          <Volume2 size={13} />
                        )}
                        {loadingTtsId === `${msg.id}:tts`
                          ? 'Cargando...'
                          : playingTtsId === `${msg.id}:tts`
                            ? 'Detener'
                            : 'Escuchar ejemplo'}
                      </button>

                      <button
                        type="button"
                        className="btn-ghost-sm"
                        disabled={busy}
                        onClick={() => void handleExplainAnswer(idx)}
                      >
                        {activeAction === 'explain' ? (
                          <Loader2 className="spin" size={13} />
                        ) : (
                          <HelpCircle size={13} />
                        )}
                        {msg.explanation
                          ? msg.explanationOpen
                            ? 'Ocultar explicación'
                            : 'Ver explicación'
                          : 'Explicar mi respuesta'}
                      </button>
                    </>
                  ) : null}
                </div>
              ) : null}

              {msg.role === 'tutor' ? (
                <div className="row gap-xs" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn-ghost-sm"
                    disabled={loadingTtsId !== null && loadingTtsId !== msg.id}
                    onClick={() => speakMessage(msg.textEn, undefined, msg.id)}
                  >
                    {loadingTtsId === msg.id ? (
                      <Loader2 className="spin" size={13} />
                    ) : playingTtsId === msg.id ? (
                      <Square size={13} />
                    ) : (
                      <Volume2 size={13} />
                    )}
                    {loadingTtsId === msg.id
                      ? 'Cargando...'
                      : playingTtsId === msg.id
                        ? 'Detener'
                        : 'Escuchar'}
                  </button>

                  <button
                    type="button"
                    className="btn-ghost-sm"
                    onClick={() =>
                      setMessages((prev) =>
                        prev.map((m) =>
                          m.id === msg.id
                            ? { ...m, revealedText: !m.revealedText }
                            : m
                        )
                      )
                    }
                  >
                    {msg.revealedText ? <EyeOff size={13} /> : <Eye size={13} />}
                    {msg.revealedText ? 'Ocultar texto' : 'Ver texto'}
                  </button>

                  {msg.textEsHint ? (
                    <button
                      type="button"
                      className="btn-ghost-sm"
                      onClick={() =>
                        setMessages((prev) =>
                          prev.map((m) =>
                            m.id === msg.id
                              ? {
                                  ...m,
                                  revealedTranslation: !m.revealedTranslation,
                                }
                              : m
                          )
                        )
                      }
                    >
                      <Languages size={13} />
                      {msg.revealedTranslation ? 'Ocultar ES' : 'Traducir'}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>

            {msg.role === 'user' &&
            msg.correctedFullSentenceEn &&
            !msg.isUnintelligibleAudio ? (
              <CorrectedSentencePracticeCard
                sentence={msg.correctedFullSentenceEn}
                isSpeaking={playingTtsId === `${msg.id}:corrected`}
                isLoadingTts={loadingTtsId === `${msg.id}:corrected`}
                disabled={busy || recTarget !== null}
                onListen={() =>
                  speakMessage(
                    msg.correctedFullSentenceEn!,
                    undefined,
                    `${msg.id}:corrected`
                  )
                }
                onPracticeVoice={() =>
                  void handleStartRecording('chat', { oneShotTap: true })
                }
              />
            ) : null}

            {msg.role === 'user' && msg.explanation && msg.explanationOpen ? (
              <div style={{ alignSelf: 'flex-end', maxWidth: '82%' }}>
                <ExplainAnswerPanel
                  explanation={msg.explanation}
                  onSpeakNatural={(txt) => speakMessage(txt)}
                  onClose={() =>
                    setMessages((prev) =>
                      prev.map((m) =>
                        m.id === msg.id ? { ...m, explanationOpen: false } : m
                      )
                    )
                  }
                />
              </div>
            ) : null}

            {msg.role === 'tutor' ? (
              <FeedbackCard
                corrections={msg.corrections}
                pronunciationTip={msg.pronunciationTip}
                ukDifference={msg.ukDifference}
                connectedSpeechTip={msg.connectedSpeechTip}
                turn8MiniSummary={msg.turn8MiniSummary}
              />
            ) : null}
          </div>
        ))}

        {statusBanner ? <div className="banner-info">{statusBanner}</div> : null}
        {errorBanner ? <div className="banner-error">{errorBanner}</div> : null}
      </div>

      {hintBox ? (
        <div className="hint-drawer stack-xs">
          <div className="row-between">
            <span className="small" style={{ color: 'var(--warning)' }}>
              {hintBox.tip_es}
            </span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setHintBox(null)}
            >
              <X size={14} />
            </button>
          </div>
          <div className="chips-row">
            {hintBox.starters.map((s, idx) => (
              <button
                key={`${s}-${idx}`}
                type="button"
                className="filter-pill"
                onClick={() => {
                  setInputText(s);
                  setHintBox(null);
                }}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="tutor-footer stack-xs">
        <div className="row gap-sm" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-ghost-sm"
            disabled={!lastTutorMessage || busy}
            onClick={() => void handleRephrase()}
          >
            {activeAction === 'rephrase' ? (
              <Loader2 className="spin" size={14} />
            ) : (
              <Sparkles size={14} color="var(--accent)" />
            )}
            {activeAction === 'rephrase' ? 'Simplificando...' : 'Repite más fácil'}
          </button>

          <button
            type="button"
            className="btn-ghost-sm"
            disabled={!lastTutorMessage || busy}
            onClick={() => void handleHint()}
          >
            {activeAction === 'hint' ? (
              <Loader2 className="spin" size={14} />
            ) : (
              <Lightbulb size={14} color="var(--warning)" />
            )}
            {activeAction === 'hint' ? 'Pensando...' : 'Dame una pista'}
          </button>

          <button
            type="button"
            className={`btn-ghost-sm ${captureMode === 'hold' ? 'active' : ''}`}
            onClick={() =>
              setCaptureMode((m) => (m === 'tap' ? 'hold' : 'tap'))
            }
          >
            {captureMode === 'hold'
              ? 'Voz: Pulsar para hablar'
              : 'Voz: Tocar ON/OFF'}
          </button>
        </div>

        <div className="muted tiny">
          Micrófono cerrado por defecto · Solo graba cuando lo activas y envía tu audio a Gemini al enviarlo.
        </div>

        {recTarget === 'chat' && (captureMode === 'tap' || oneShotTapRec) ? (
          <div className="recording-bar row-between gap-sm">
            <div className="row gap-sm" style={{ flex: 1 }}>
              <span className="rec-dot" />
              <strong className="small">
                Grabando {formatRecordingDuration(recStatus.durationMs)}
              </strong>
              <div className="progress-track" style={{ flex: 1 }}>
                <div
                  className="progress-fill"
                  style={{
                    width: `${Math.min(100, Math.round(recStatus.level * 100))}%`,
                    backgroundColor: 'var(--success)',
                  }}
                />
              </div>
            </div>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => void handleStopRecording('chat')}
            >
              <Send size={14} /> Detener y enviar
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void handleCancelRecording()}
            >
              Cancelar
            </button>
          </div>
        ) : (
            <div className="row gap-sm">
              <input
                className="input"
                value={inputText}
                disabled={busy}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendTurn();
                  }
                }}
                placeholder="O escribe tu respuesta en inglés..."
              />

              <button
                type="button"
                className={`btn ${
                  inputText.trim() && !busy ? 'btn-send-active' : 'btn-send-idle'
                }`}
                disabled={!inputText.trim() || busy}
                onClick={() => void handleSendTurn()}
              >
                {busy ? (
                  <Loader2 className="spin" size={16} />
                ) : (
                  <Send size={16} />
                )}
                {activeAction === 'send' ? 'Enviando...' : 'Enviar'}
              </button>

              {captureMode === 'hold' && recTarget === 'chat' ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void handleCancelRecording()}
                >
                  Cancelar
                </button>
              ) : null}

              {captureMode === 'hold' ? (
                <button
                  type="button"
                  className={`btn ${
                    recTarget === 'chat' ? 'btn-danger' : 'btn-mic-hero'
                  }`}
                  disabled={busy}
                  onPointerDown={(e) => {
                    if (busy || recTarget !== null) return;
                    e.currentTarget.setPointerCapture?.(e.pointerId);
                    holdPressedRef.current = true;
                    void handleStartRecording('chat');
                  }}
                  onPointerUp={() => {
                    holdPressedRef.current = false;
                    if (recorderRef.current.isRecording) {
                      void handleStopRecording('chat');
                    }
                  }}
                  onPointerCancel={() => {
                    holdPressedRef.current = false;
                    void handleCancelRecording();
                  }}
                >
                  <Mic size={17} />
                  {recTarget === 'chat'
                    ? `Grabando ${formatRecordingDuration(recStatus.durationMs)} · Suelta`
                    : 'Mantén pulsado'}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-mic-hero"
                  disabled={busy}
                  onClick={() => void handleStartRecording('chat')}
                  title="Hablar con el micrófono"
                >
                  <Mic size={17} /> Hablar
                </button>
              )}
            </div>
          )}
        </div>

        <SessionSummaryModal
          open={summaryModalOpen}
          summary={summaryData}
          errorMessage={summaryError}
          busy={activeAction === 'summarize'}
          onRetryGemini={() => void handleSummarize()}
          onSaveLocalFallback={() => void handleSaveLocalSummaryFallback()}
          onClose={() => {
            setSummaryModalOpen(false);
            setSummaryError(null);
          }}
        />
      </div>

      {showAside ? (
        <aside className="tutor-aside">
          {profile.avatar_enabled ? (
            <DesktopAvatar
              style={profile.avatar_style}
              state={avatarState}
              emotion={tutorEmotion}
              audioLevel={recStatus.level}
              size="compact"
            />
          ) : null}

          {activeDrillMistake ? (
            <div className="aside-status-card aside-drill-card">
              <strong style={{ color: 'var(--accent-text)' }}>
                ⚡ Drill Pimsleur · {Math.min(drillTurn, PIMSLEUR_DRILL_MAX_TURNS)}/{PIMSLEUR_DRILL_MAX_TURNS}
              </strong>
              <div className="tiny muted">
                Aciertos: {drillSuccesses}/{PIMSLEUR_DRILL_PASS_TARGET} ·{' '}
                {drillCompleted
                  ? 'Ronda completada.'
                  : 'Responde en voz alta desde tu memoria.'}
              </div>
              <button
                type="button"
                className="btn-ghost-sm"
                onClick={() => {
                  setActiveDrillMistake(null);
                  void startSession(null);
                }}
              >
                Volver a unidad
              </button>
            </div>
          ) : null}

          {reviewUnit && !activeDrillMistake ? (
            <div className="aside-status-card">
              <strong style={{ color: 'var(--warning)' }}>
                🔁 Repasando {reviewUnit.id} ({reviewUnit.cefr_level})
              </strong>
              <div className="small">{reviewUnit.title}</div>
              <div className="tiny muted">
                Turno {Math.min(reviewTurn, REVIEW_MAX_TURNS)}/{REVIEW_MAX_TURNS} adaptado al nivel {reviewUnit.cefr_level} (tu perfil: {profile.cefr_level}).
              </div>
              <button
                type="button"
                className="btn-ghost-sm"
                onClick={() => {
                  setReviewUnit(null);
                  void startSession(null);
                }}
              >
                Volver a mi unidad ({currentUnit?.id ?? 'actual'})
              </button>
            </div>
          ) : null}

          {isChallengeActive && activeUnit ? (
            <MissionCard
              mission={
                roleplayMission ??
                buildDefaultRoleplayMission(activeUnit, profile.avatar_style)
              }
              currentTurn={roleplayTurn}
              maxTurns={ROLEPLAY_MAX_TURNS}
            />
          ) : null}

          {!activeDrillMistake && sessionChunks.length > 0 ? (
            <ChunksGoalBar
              chunks={sessionChunks}
              usedChunks={usedChunks}
              onPlayExample={(ex) => speakMessage(ex, undefined, 'chunk_example')}
            />
          ) : null}
        </aside>
      ) : null}
    </div>
  );
}
