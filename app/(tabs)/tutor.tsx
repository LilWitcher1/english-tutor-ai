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
  Animated,
  AppState,
  KeyboardAvoidingView,
  Modal,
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
import { CorrectedSentencePracticeCard } from '../../src/components/CorrectedSentencePracticeCard';
import { DailyPlanCard } from '../../src/components/DailyPlanCard';
import { ExplainAnswerPanel } from '../../src/components/ExplainAnswerPanel';
import { FeedbackCard } from '../../src/components/FeedbackCard';
import {
  InteractiveBotText,
  InteractiveUserText,
} from '../../src/components/InteractiveBubbleText';
import { MissionCard } from '../../src/components/MissionCard';
import { SessionSummaryModal } from '../../src/components/SessionSummaryModal';
import { TutorAvatar } from '../../src/components/TutorAvatar';
import { useDb } from '../../src/db/DbProvider';
import {
  appendChatHistoryEntry,
  getChatHistoryByDay,
  getLocalDayKey,
  getTodayChatHistory,
  listChatHistoryDays,
  parseHistoryChunks,
  parseHistoryCorrections,
} from '../../src/db/repositories/chatHistoryRepo';
import { getAllUnits, getUnitById } from '../../src/db/repositories/curriculumRepo';
import { listCustomRoleplays } from '../../src/db/repositories/customRoleplayRepo';
import {
  formatLocalDayKey,
  getCompletedDailySteps,
  toggleDailyStepCompleted,
} from '../../src/db/repositories/dailyPlanRepo';
import { getMistakeById, getPendingMistakes } from '../../src/db/repositories/mistakeRepo';
import { updateProfileSettings } from '../../src/db/repositories/profileRepo';
import { listTodayPronunciationAttempts } from '../../src/db/repositories/pronunciationRepo';
import { listSavedRoleplaySessions } from '../../src/db/repositories/roleplaySessionRepo';
import {
  appendActiveTurn,
  getLatestSessionSummary,
  getRecentActiveTurns,
} from '../../src/db/repositories/sessionRepo';
import { listStoryProgress } from '../../src/db/repositories/storyProgressRepo';
import {
  buildDefaultRoleplayMission,
  mergeUsedChunks,
  PIMSLEUR_DRILL_MAX_TURNS,
  PIMSLEUR_DRILL_PASS_TARGET,
  REVIEW_MAX_TURNS,
  ROLEPLAY_MAX_TURNS,
} from '../../src/domain/acquisitionHelpers';
import {
  getAvatarStyleMeta,
  getOtherAvatarNames,
  resolveAvatarState,
} from '../../src/domain/avatarConfig';
import {
  isUnintelligibleAudioResponse,
  NO_AUDIO_LABEL_ES,
  resolveCorrectedFullSentence,
} from '../../src/domain/audioTurnHelpers';
import { enforceSpeakerIdentity } from '../../src/domain/identityGuard';
import {
  buildDailyPlan,
  type DailyPlan,
  type DailyPlanStep,
} from '../../src/domain/dailyPlanEngine';
import type {
  VocabHighlightItem,
  WordCorrectionItem,
} from '../../src/domain/interactiveText';
import { applyTurnProgress } from '../../src/domain/progressionEngine';
import type {
  ExplainAnswerResponse,
  RoleplayMission,
  SessionChunkItem,
  ShadowingEvalResponse,
  ShadowingPhraseResponse,
  SpeakingHintResponse,
  TutorCorrection,
} from '../../src/domain/tutorSchemas';
import type {
  ActionableSessionSummary,
  AvatarStyle,
  ChatHistoryDaySummary,
  ChatHistoryEntry,
  CurriculumUnit,
  MistakeRecord,
  PracticeMode,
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
import {
  finalizeSessionIfNeeded,
  finalizeSessionLocallyFallback,
} from '../../src/services/sessionLifecycle';
import { maybeAutoPushToDrive } from '../../src/services/driveSyncService';
import { processTurnMistakes } from '../../src/services/srsService';
import {
  ALLOWED_SPEECH_RATES,
  DEFAULT_GEMINI_TTS_VOICE,
  isTtsSpeaking,
  playUserRecordedBase64,
  replayLastTutorAudio,
  speakTutorText,
  stopTutorSpeech,
  subscribeTtsSpeaking,
  type SpeakEngineInfo,
} from '../../src/services/ttsService';
import { useAppTheme, useThemedStyles, type ThemeColors } from '../../src/theme/colors';

const MAX_STORED_USER_AUDIO_CLIPS = 20;

interface ChatTurnItem {
  id: string;
  role: 'tutor' | 'user';
  textEn: string;
  textEsHint?: string;
  userAudio?: RecordedAudioClip;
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
  let seenAudio = 0;
  const keepIds = new Set<string>();
  for (let i = items.length - 1; i >= 0; i -= 1) {
    if (items[i].userAudio) {
      seenAudio += 1;
      if (seenAudio <= MAX_STORED_USER_AUDIO_CLIPS) {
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

type CaptureMode = 'tap' | 'hold';
type RecordingTarget = 'chat' | 'shadowing' | null;
type ActiveTutorAction =
  | null
  | 'send'
  | 'greeting'
  | 'rephrase'
  | 'hint'
  | 'shadowing'
  | 'shadowing_eval'
  | 'summarize'
  | 'explain';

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

function mapHistoryEntryToChatTurn(
  entry: ChatHistoryEntry,
  revealedTextDefault: boolean,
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
    revealedText: entry.role === 'user' ? true : revealedTextDefault,
    revealedTranslation: false,
    corrections: parseHistoryCorrections(entry.corrections_json),
    pronunciationTip: entry.pronunciation_tip,
    ukDifference: entry.uk_difference,
    connectedSpeechTip: entry.connected_speech_tip,
    turn8MiniSummary: entry.turn_8_mini_summary,
  };
}

function formatDayChipLabel(dayKey: string): string {
  const today = getLocalDayKey(new Date());
  if (dayKey === today) {
    return `Hoy (${dayKey})`;
  }
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  if (dayKey === getLocalDayKey(yesterdayDate)) {
    return `Ayer (${dayKey})`;
  }
  return dayKey;
}

export default function TutorScreen() {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const params = useLocalSearchParams<{
    drillMistakeId?: string;
    drillNonce?: string;
    reviewUnitId?: string;
    practiceNonce?: string;
  }>();
  const { db, profile, currentUnit, envStatus, refresh } = useDb();

  const [sessionUid, setSessionUid] = useState(() => makeUid('sess'));
  const [messages, setMessages] = useState<ChatTurnItem[]>([]);
  const [inputText, setInputText] = useState('');
  const [activeAction, setActiveAction] = useState<ActiveTutorAction>(null);
  const busy = activeAction !== null;
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);
  const [playingTtsId, setPlayingTtsId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [voiceBadge, setVoiceBadge] = useState<string>('Voz local');
  const [optionsSheetOpen, setOptionsSheetOpen] = useState(false);
  const [dailyPlan, setDailyPlan] = useState<DailyPlan | null>(null);
  const [summaryModalVisible, setSummaryModalVisible] = useState(false);
  const [actionableSummary, setActionableSummary] =
    useState<ActionableSessionSummary | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const holdPressedRef = useRef(false);
  const [tutorEmotion, setTutorEmotion] = useState<TutorEmotion>('happy');
  const [isTutorSpeaking, setIsTutorSpeaking] = useState<boolean>(() =>
    isTtsSpeaking()
  );
  const micPulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    return subscribeTtsSpeaking((speaking) => {
      setIsTutorSpeaking(speaking);
      if (!speaking) {
        setPlayingTtsId(null);
      }
    });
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
  const [reviewTurn, setReviewTurn] = useState<number>(1);

  // Manual recording state (NO VAD)
  const [captureMode, setCaptureMode] = useState<CaptureMode>('tap');
  const [oneShotTapRec, setOneShotTapRec] = useState(false);
  const [recTarget, setRecTarget] = useState<RecordingTarget>(null);
  const [recStatus, setRecStatus] = useState<RecordingProgressStatus>({
    durationMs: 0,
    level: 0,
  });

  useEffect(() => {
    if (recTarget !== 'chat') {
      micPulseAnim.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(micPulseAnim, {
          toValue: 1.12,
          duration: 600,
          useNativeDriver: true,
        }),
        Animated.timing(micPulseAnim, {
          toValue: 1,
          duration: 600,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [micPulseAnim, recTarget]);

  // Persistent daily history + Modal viewer state
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyDays, setHistoryDays] = useState<ChatHistoryDaySummary[]>([]);
  const [selectedHistoryDay, setSelectedHistoryDay] = useState<string | null>(
    null
  );
  const [historyEntries, setHistoryEntries] = useState<ChatHistoryEntry[]>([]);
  const [historyTranslatedIds, setHistoryTranslatedIds] = useState<
    Record<number, boolean>
  >({});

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
  const isRequestingPermissionRef = useRef(false);
  const prevMessageCountRef = useRef(0);
  const sessionStartedAtRef = useRef(Date.now());
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const recorderRef = useRef(createManualAudioRecorder());

  const openHistoryModal = useCallback(async () => {
    if (!db) return;
    setHistoryModalOpen(true);
    setHistoryLoading(true);
    try {
      const days = await listChatHistoryDays(db, 60);
      setHistoryDays(days);
      const todayKey = getLocalDayKey(new Date());
      const defaultDay =
        days.find((d) => d.day_key === todayKey)?.day_key ??
        days[0]?.day_key ??
        todayKey;
      setSelectedHistoryDay(defaultDay);
      const entries = await getChatHistoryByDay(db, defaultDay);
      setHistoryEntries(entries);
    } catch {
      setHistoryEntries([]);
    } finally {
      setHistoryLoading(false);
    }
  }, [db]);

  const selectHistoryDay = useCallback(
    async (dayKey: string) => {
      if (!db) return;
      setSelectedHistoryDay(dayKey);
      setHistoryLoading(true);
      try {
        const entries = await getChatHistoryByDay(db, dayKey);
        setHistoryEntries(entries);
      } finally {
        setHistoryLoading(false);
      }
    },
    [db]
  );

  const toggleHistoryTranslation = useCallback((entryId: number) => {
    setHistoryTranslatedIds((prev) => ({
      ...prev,
      [entryId]: !prev[entryId],
    }));
  }, []);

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

  const loadingTtsIdRef = useRef<string | null>(null);
  const playingTtsIdRef = useRef<string | null>(null);
  loadingTtsIdRef.current = loadingTtsId;
  playingTtsIdRef.current = playingTtsId;

  const speechRate = profile?.speech_rate ?? 0.75;
  const baseAccent = profile?.base_accent ?? 'en-US';
  const audioFirst = profile?.audio_first_mode ?? true;
  const ttsEngine = profile?.tts_engine ?? 'local_speech';
  const apiKeyMode = profile?.api_key_mode ?? 'free_first';
  const allowPaidTts = profile?.allow_paid_tts ?? false;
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
              keyMode: apiKeyMode,
              allowPaidTts,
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
      allowPaidTts,
      apiKeyMode,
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
    (text: string, rateOverride?: number, targetId = 'auto') => {
      if (targetId !== 'auto' && playingTtsIdRef.current === targetId) {
        void stopTutorSpeech();
        setPlayingTtsId(null);
        setLoadingTtsId(null);
        return;
      }
      if (loadingTtsIdRef.current !== null) {
        return;
      }

      setLoadingTtsId(targetId);
      const baseOpts = buildTtsOptions(rateOverride);
      void speakTutorText(text, {
        ...baseOpts,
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
      })
        .then((info) => {
          if (info.engine === 'gemini_tts') {
            setLoadingTtsId((prev) => (prev === targetId ? null : prev));
            if (db) {
              void refresh();
            }
          } else {
            setTimeout(() => {
              setLoadingTtsId((prev) => (prev === targetId ? null : prev));
            }, 1200);
          }
        })
        .catch(() => {
          setLoadingTtsId((prev) => (prev === targetId ? null : prev));
        });
    },
    [buildTtsOptions, db, refresh]
  );

  const speakQuickPhrase = useCallback(
    (phrase: string) => {
      const clean = phrase.trim();
      if (!clean) return;
      setLoadingTtsId(null);
      setPlayingTtsId(null);
      void speakTutorText(clean, {
        rate: speechRate,
        language: baseAccent,
        engine: 'local_speech',
        localVoiceId,
      });
    },
    [baseAccent, localVoiceId, speechRate]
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
        await playUserRecordedBase64(
          {
            base64: msg.userAudio.base64,
            mimeType: msg.userAudio.mimeType,
            rate: speechRate,
          },
          {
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
          }
        );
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

  const replayMessage = useCallback(
    (text: string, rateOverride?: number, targetId = 'repeat_last') => {
      if (playingTtsIdRef.current === targetId && rateOverride === undefined) {
        void stopTutorSpeech();
        setPlayingTtsId(null);
        setLoadingTtsId(null);
        return;
      }
      if (loadingTtsIdRef.current !== null) {
        return;
      }

      setLoadingTtsId(targetId);
      const opts = buildTtsOptions(rateOverride);
      void replayLastTutorAudio(opts.rate, {
        ...opts,
        text,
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
      })
        .then((info) => {
          if (info.engine === 'gemini_tts') {
            setLoadingTtsId((prev) => (prev === targetId ? null : prev));
            if (db) {
              void refresh();
            }
          } else {
            setTimeout(() => {
              setLoadingTtsId((prev) => (prev === targetId ? null : prev));
            }, 1200);
          }
        })
        .catch(() => {
          setLoadingTtsId((prev) => (prev === targetId ? null : prev));
        });
    },
    [buildTtsOptions, db, refresh]
  );

  const lastTutorMessage = [...messages]
    .reverse()
    .find((m) => m.role === 'tutor');

  const lastUserMessage = [...messages]
    .reverse()
    .find((m) => m.role === 'user' && !m.textEn.startsWith('🎤 '));

  const userTurnsCount = messages.filter((m) => m.role === 'user').length;

  const refreshDailyPlan = useCallback(async () => {
    if (!db || !profile) return;
    try {
      const dayKey = formatLocalDayKey();
      const [
        units,
        pendingMistakes,
        latestSummary,
        manualCompletedStepIds,
        pronLogs,
        todayHistory,
        roleplaySessions,
        customRoleplays,
        storyProgress,
      ] = await Promise.all([
        getAllUnits(db),
        getPendingMistakes(db, 30),
        getLatestSessionSummary(db),
        getCompletedDailySteps(db, dayKey),
        listTodayPronunciationAttempts(db, dayKey),
        getTodayChatHistory(db),
        listSavedRoleplaySessions(db),
        listCustomRoleplays(db),
        listStoryProgress(db),
      ]);
      const plan = buildDailyPlan({
        dayKey,
        profile,
        currentUnit,
        units,
        pendingMistakes,
        latestSummary,
        todayUserTurnsCount: todayHistory.filter((h) => h.role === 'user').length,
        todayPronunciationCount: pronLogs.length,
        roleplaySessions,
        storyProgress,
        customRoleplays,
        manualCompletedStepIds,
        recentPronunciationLogs: pronLogs,
      });
      setDailyPlan(plan);
    } catch {
      // Non-fatal local computation
    }
  }, [currentUnit, db, profile]);

  useEffect(() => {
    void refreshDailyPlan();
  }, [refreshDailyPlan, messages.length]);

  const handleToggleDailyStep = useCallback(
    async (stepId: string) => {
      if (!db) return;
      await toggleDailyStepCompleted(db, formatLocalDayKey(), stepId);
      await refreshDailyPlan();
    },
    [db, refreshDailyPlan]
  );

  const finalizeCurrentSession = useCallback(
    async (options: { rotateSession: boolean; silent?: boolean }) => {
      const activeDb = dbRef.current;
      const activeProfile = profileRef.current;
      if (summarizingRef.current || !activeDb || !activeProfile) {
        return;
      }
      if (options.silent && !envStatus.configured) {
        return;
      }

      if (!options.silent) {
        setSummaryModalVisible(true);
        setSummaryError(null);
        setActionableSummary(null);
      }

      if (!envStatus.configured) {
        setSummaryError(
          'Falta configurar una clave API de Gemini. Puedes guardar un resumen local sin IA mientras tanto.'
        );
        return;
      }

      summarizingRef.current = true;
      if (!options.silent) {
        setActiveAction('summarize');
      }
      try {
        const gemini = createGeminiService({
          db: activeDb,
          defaultModel: activeProfile.preferred_model,
          keyMode: activeProfile.api_key_mode,
          allowPaidTts: activeProfile.allow_paid_tts,
        });
        const outcome = await finalizeSessionIfNeeded(activeDb, gemini, {
          sessionUid: sessionUidRef.current,
          unit: activeUnitRef.current,
          cefrLevel: activeProfile.cefr_level,
          learningGoal: activeProfile.learning_goal,
          startedAtMs: sessionStartedAtRef.current,
        });

        if (outcome.summarized) {
          if (!options.silent) {
            setActionableSummary(outcome.actionable ?? null);
          }
          if (options.rotateSession) {
            setSessionUid(makeUid('sess'));
            sessionStartedAtRef.current = Date.now();
          }
          if (!options.silent) {
            setStatusBanner(
              'Resumen guardado. Tu conversación completa sigue disponible en Historial por días.'
            );
          }
          void maybeAutoPushToDrive(activeDb, { deviceName: 'android' });
          await refresh();
          await refreshDailyPlan();
        } else if (!options.silent) {
          setSummaryModalVisible(false);
          setStatusBanner(
            'La sesión necesita al menos 2 turnos antes de resumirse.'
          );
        }
      } catch (err) {
        if (!options.silent) {
          setSummaryError(
            err instanceof Error
              ? err.message
              : 'No se pudo generar el resumen de sesión.'
          );
        }
      } finally {
        summarizingRef.current = false;
        if (!options.silent) {
          setActiveAction((prev) => (prev === 'summarize' ? null : prev));
        }
      }
    },
    [envStatus.configured, refresh, refreshDailyPlan]
  );

  const handleSaveLocalSummaryFallback = useCallback(async () => {
    const activeDb = dbRef.current;
    const activeProfile = profileRef.current;
    if (!activeDb || !activeProfile || summarizingRef.current) return;
    summarizingRef.current = true;
    setActiveAction('summarize');
    try {
      const outcome = await finalizeSessionLocallyFallback(activeDb, {
        sessionUid: sessionUidRef.current,
        unit: activeUnitRef.current,
        cefrLevel: activeProfile.cefr_level,
        startedAtMs: sessionStartedAtRef.current,
      });
      if (outcome.summarized) {
        setActionableSummary(outcome.actionable ?? null);
        setSummaryError(null);
        setSessionUid(makeUid('sess'));
        sessionStartedAtRef.current = Date.now();
        setStatusBanner('Resumen local guardado sin usar Gemini.');
        await refresh();
        await refreshDailyPlan();
      } else {
        setSummaryModalVisible(false);
        setStatusBanner(
          'La sesión necesita al menos 2 turnos reales antes de resumirse.'
        );
      }
    } catch (err) {
      setSummaryError(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar el resumen local.'
      );
    } finally {
      summarizingRef.current = false;
      setActiveAction((prev) => (prev === 'summarize' ? null : prev));
    }
  }, [refresh, refreshDailyPlan]);

  const startNormalOrReviewSession = useCallback(
    async (targetUnitOverride?: CurriculumUnit | null) => {
      const targetUnit = targetUnitOverride ?? currentUnit;
      if (!db || !profile || !targetUnit || !envStatus.configured) return;

      const isReview = Boolean(
        targetUnitOverride && targetUnitOverride.id !== currentUnit?.id
      );

      setActiveAction('greeting');
      setErrorBanner(null);
      setStatusBanner(
        isReview
          ? `Iniciando repaso ${targetUnit.cefr_level} de ${targetUnit.id} (5–6 turnos)...`
          : 'Conectando con tu tutor...'
      );

      const newUid = makeUid('sess');
      setSessionUid(newUid);
      setSessionChunks([]);
      setUsedChunks([]);
      setReviewTurn(1);
      setRoleplayMission(
        !isReview && targetUnit.mastery_score >= 75
          ? buildDefaultRoleplayMission(targetUnit, profile?.avatar_style)
          : null
      );
      setRoleplayTurn(1);

      try {
        const packet = await buildContextPacketFromDb(db, {
          practiceMode: isReview ? 'unit_review' : 'normal_unit',
          turnNumberInWindow: 1,
          reviewTurnNumber: isReview ? 1 : undefined,
          overrideUnit: targetUnit,
        });
        const gemini = createGeminiService({
          db,
          defaultModel: profile.preferred_model,
          keyMode: profile.api_key_mode,
          allowPaidTts: profile.allow_paid_tts,
        });
        const res = await gemini.generateGreeting(packet);

        await appendActiveTurn(db, {
          sessionUid: newUid,
          role: 'tutor',
          textContent: res.data.tutor_reply_en,
          tutorEsHint: res.data.tutor_reply_es_hint,
        });

        await appendChatHistoryEntry(db, {
          sessionUid: newUid,
          unitId: targetUnit.id,
          role: 'tutor',
          textEn: res.data.tutor_reply_en,
          textEsHint: res.data.tutor_reply_es_hint,
          ukDifference: res.data.uk_difference,
          connectedSpeechTip: res.data.connected_speech_tip,
          sessionChunks: res.data.session_chunks ?? null,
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
          vocabHighlights: res.data.vocab_highlights,
          pronunciationTip: null,
          ukDifference: res.data.uk_difference,
          connectedSpeechTip: res.data.connected_speech_tip,
          turn8MiniSummary: null,
        };

        sessionStartedAtRef.current = Date.now();
        setMessages((prev) => [...prev, newItem]);
        setStatusBanner(null);
        speakMessage(res.data.tutor_reply_en, undefined, newItem.id);
        await refresh();
      } catch (err) {
        setStatusBanner(null);
        setErrorBanner(
          err instanceof Error
            ? err.message
            : 'No se pudo iniciar el saludo automático.'
        );
      } finally {
        setActiveAction(null);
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
      setActiveAction('greeting');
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
          keyMode: profile.api_key_mode,
          allowPaidTts: profile.allow_paid_tts,
        });
        const res = await gemini.startMistakeDrill(packet);

        await appendActiveTurn(db, {
          sessionUid: drillUid,
          role: 'tutor',
          textContent: res.data.tutor_reply_en,
          tutorEsHint: res.data.tutor_reply_es_hint,
        });

        await appendChatHistoryEntry(db, {
          sessionUid: drillUid,
          unitId: mistake.unit_id ?? currentUnit?.id ?? null,
          role: 'tutor',
          textEn: res.data.tutor_reply_en,
          textEsHint: res.data.tutor_reply_es_hint,
          connectedSpeechTip: res.data.connected_speech_tip,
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
        speakMessage(res.data.tutor_reply_en, undefined, firstPromptItem.id);
        await refresh();
      } catch (err) {
        setStatusBanner(null);
        setErrorBanner(
          err instanceof Error
            ? err.message
            : 'No se pudo iniciar la práctica oral del error.'
        );
      } finally {
        setActiveAction(null);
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

  // Hydrate today's full conversation + chunks from SQLite before deciding whether to auto-greet
  useEffect(() => {
    if (!db || !profile || historyLoaded) return;
    let cancelled = false;

    void getTodayChatHistory(db)
      .then((entries) => {
        if (cancelled) return;
        if (
          entries.length > 0 &&
          !params.drillMistakeId &&
          !params.reviewUnitId
        ) {
          autoGreetAttemptedRef.current = true;
          const restored = entries.map((entry) =>
            mapHistoryEntryToChatTurn(
              entry,
              !profile.audio_first_mode,
              profile.avatar_style
            )
          );
          setMessages(restored);
          for (let i = entries.length - 1; i >= 0; i -= 1) {
            const chunks = parseHistoryChunks(entries[i].session_chunks_json);
            if (chunks.length > 0) {
              setSessionChunks(chunks);
              break;
            }
          }
        }
      })
      .catch(() => {
        // Non-fatal: fall back to empty session if chat_history read fails
      })
      .finally(() => {
        if (!cancelled) {
          setHistoryLoaded(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [db, historyLoaded, params.drillMistakeId, params.reviewUnitId, profile]);

  // Normal initial auto-greeting (only when today's persisted chat is empty)
  useEffect(() => {
    if (
      db &&
      historyLoaded &&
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
    historyLoaded,
    messages.length,
    params.drillMistakeId,
    params.reviewUnitId,
    profile?.placement_completed,
    startNormalOrReviewSession,
  ]);

  // Auto-scroll ONLY when a new turn is added (never when expanding translations/cards above)
  useEffect(() => {
    if (messages.length > prevMessageCountRef.current) {
      requestAnimationFrame(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      });
    }
    prevMessageCountRef.current = messages.length;
  }, [messages.length]);

  useEffect(() => {
    let previousState = AppState.currentState;
    const sub = AppState.addEventListener('change', (nextState) => {
      // Ignore Android 'inactive' (triggered by mic permission prompts / audio overlays)
      // and NEVER wipe active conversation or chunks when backgrounding.
      if (previousState === 'active' && nextState === 'background') {
        void stopTutorSpeech();
        if (
          recorderRef.current.isRecording &&
          !isRequestingPermissionRef.current
        ) {
          void recorderRef.current.cancelRecording();
          setRecTarget(null);
        }
      }
      previousState = nextState;
    });

    const recorder = recorderRef.current;
    return () => {
      sub.remove();
      void recorder.cancelRecording();
      void stopTutorSpeech();
    };
  }, []);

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

    setActiveAction('send');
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
      ...(audioClip ? { userAudio: audioClip } : {}),
      revealedText: true,
      revealedTranslation: false,
      corrections: [],
      pronunciationTip: null,
      ukDifference: null,
      connectedSpeechTip: null,
      turn8MiniSummary: null,
    };
    setMessages((prev) => capRetainedUserAudio([...prev, userMsg]));

    try {
      const isDrill = Boolean(activeDrillMistake);
      const isReview =
        !isDrill && Boolean(reviewUnit && reviewUnit.id !== currentUnit?.id);
      const effectiveMode: PracticeMode = isDrill
        ? 'mistake_drill'
        : isReview
          ? 'unit_review'
          : 'normal_unit';

      const recentTurns = await getRecentActiveTurns(
        db,
        sessionUid,
        MAX_HISTORY_TURNS - 1
      );
      const turnInWindow = (userTurnsCount % MAX_HISTORY_TURNS) + 1;

      const packet = await buildContextPacketFromDb(db, {
        practiceMode: effectiveMode,
        focusMistake: activeDrillMistake,
        turnNumberInWindow: turnInWindow,
        activeSessionChunks: isDrill
          ? undefined
          : sessionChunks.map((c) => c.chunk),
        roleplayTurnNumber: isChallengeActive ? roleplayTurn : undefined,
        reviewTurnNumber: isReview ? reviewTurn : undefined,
        drillTurnNumber: isDrill ? drillTurn : undefined,
        overrideUnit: activeUnit,
      });

      const gemini = createGeminiService({
        db,
        defaultModel: profile.preferred_model,
        keyMode: profile.api_key_mode,
        allowPaidTts: profile.allow_paid_tts,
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

      const isUnintelligible = isUnintelligibleAudioResponse({
        sentAudio: Boolean(audioClip),
        audioUnintelligible: res.data.audio_unintelligible,
        transcriptionUser: res.data.transcription_user,
      });

      const finalUserText = isUnintelligible
        ? NO_AUDIO_LABEL_ES
        : res.data.transcription_user?.trim() ||
          trimmed ||
          `🎤 Audio (${(audioClip!.durationMs / 1000).toFixed(1)}s)`;

      const correctedFullSentenceEn = resolveCorrectedFullSentence({
        sentAudio: Boolean(audioClip),
        isUnintelligible,
        userText: finalUserText,
        correctedFullSentenceEn: res.data.corrected_full_sentence_en,
        hasErrors: res.data.has_errors,
        corrections: res.data.corrections,
        wordCorrections: res.data.word_corrections,
        pronunciationTip: res.data.pronunciation_tip,
        pronunciationFeedback: res.data.pronunciation_feedback,
      });

      setMessages((prev) =>
        prev.map((m) =>
          m.id === userMsgId
            ? {
                ...m,
                textEn: finalUserText,
                wordCorrections: isUnintelligible ? [] : res.data.word_corrections,
                corrections: isUnintelligible ? [] : res.data.corrections,
                correctedFullSentenceEn,
                isUnintelligibleAudio: isUnintelligible,
              }
            : m
        )
      );

      if (isUnintelligible) {
        const retryReply: ChatTurnItem = {
          id: makeUid('tut'),
          role: 'tutor',
          textEn: res.data.tutor_reply_en,
          textEsHint: res.data.tutor_reply_es_hint,
          revealedText: true,
          revealedTranslation: false,
          corrections: [],
          vocabHighlights: res.data.vocab_highlights,
          pronunciationTip: null,
          ukDifference: null,
          connectedSpeechTip: null,
          turn8MiniSummary: null,
        };
        setMessages((prev) => [...prev, retryReply]);
        setTutorEmotion('encouraging');
        setStatusBanner(
          'No se detectó voz en el audio. Graba de nuevo hablando cerca del micrófono.'
        );
        speakMessage(res.data.tutor_reply_en, undefined, retryReply.id);
        await refresh();
        return;
      }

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

      await appendChatHistoryEntry(db, {
        sessionUid,
        unitId: activeUnit.id,
        role: 'user',
        textEn: finalUserText,
      });

      await appendChatHistoryEntry(db, {
        sessionUid,
        unitId: activeUnit.id,
        role: 'tutor',
        textEn: res.data.tutor_reply_en,
        textEsHint: res.data.tutor_reply_es_hint,
        corrections: res.data.corrections,
        pronunciationTip: res.data.pronunciation_tip,
        ukDifference: res.data.uk_difference,
        connectedSpeechTip: res.data.connected_speech_tip,
        turn8MiniSummary: res.data.turn_8_mini_summary,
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

      const isPause = Boolean(res.data.is_coaching_pause);
      // Update Roleplay mission card / turn counter
      if (res.data.roleplay_mission) {
        setRoleplayMission(res.data.roleplay_mission);
      }
      if (isChallengeActive && !isPause) {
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

      if (effectiveMode === 'unit_review' && !isPause) {
        setReviewTurn((t) => Math.min(REVIEW_MAX_TURNS, t + 1));
      }

      // Apply mastery progression (skip progress delta when in review or mistake_drill)
      const progressOutcome = await applyTurnProgress(db, {
        unitId: activeUnit.id,
        response: res.data,
        practiceMode: effectiveMode,
      });

      const tutorReply: ChatTurnItem = {
        id: makeUid('tut'),
        role: 'tutor',
        textEn: res.data.tutor_reply_en,
        textEsHint: res.data.tutor_reply_es_hint,
        revealedText: !audioFirst || isPause,
        revealedTranslation: isPause,
        corrections: res.data.corrections,
        vocabHighlights: res.data.vocab_highlights,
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
      speakMessage(res.data.tutor_reply_en, undefined, tutorReply.id);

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
          res.data.roleplay_mission ??
            buildDefaultRoleplayMission(activeUnit, profile.avatar_style)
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
      setMessages((prev) => prev.filter((m) => m.id !== userMsgId));
      if (!audioClip && trimmed) {
        setInputText(trimmed);
      }
      setErrorBanner(
        err instanceof Error ? err.message : 'Error al enviar el turno.'
      );
    } finally {
      setActiveAction(null);
    }
  };

  const handleEvaluateShadowing = useCallback(
    async (audioClip?: RecordedAudioClip) => {
      if (!db || !profile || !shadowingPhrase || busy) {
        return;
      }
      const trimmed = audioClip ? '' : shadowingInput.trim();
      if (!audioClip && !trimmed) return;

      setActiveAction('shadowing_eval');
      setErrorBanner(null);
      try {
        const packet = await buildContextPacketFromDb(db, {
          practiceMode: 'shadowing',
          overrideUnit: activeUnit,
        });
        const gemini = createGeminiService({
          db,
          defaultModel: profile.preferred_model,
          keyMode: profile.api_key_mode,
          allowPaidTts: profile.allow_paid_tts,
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
        setActiveAction(null);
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
        setOneShotTapRec(false);
        if (target === 'shadowing') {
          await handleEvaluateShadowing(clip);
        } else {
          await handleSendTurn({ audio: clip });
        }
      } catch (err) {
        setRecTarget(null);
        setOneShotTapRec(false);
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

  const handleStartRecording = async (
    target: 'chat' | 'shadowing',
    fromHold = false,
    options?: { oneShotTap?: boolean }
  ) => {
    if (busy || recTarget !== null || isRequestingPermissionRef.current) return;
    setErrorBanner(null);
    setRecStatus({ durationMs: 0, level: 0 });
    setOneShotTapRec(Boolean(options?.oneShotTap));
    isRequestingPermissionRef.current = true;
    try {
      await recorderRef.current.startRecording({
        onStatus: setRecStatus,
        onMaxDurationReached: () => {
          holdPressedRef.current = false;
          void handleStopAndSubmitRecording(target);
        },
      });
      if (fromHold && !holdPressedRef.current) {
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
          : 'No se pudo acceder al micrófono.'
      );
    } finally {
      isRequestingPermissionRef.current = false;
    }
  };

  const handleCancelRecording = async () => {
    holdPressedRef.current = false;
    setOneShotTapRec(false);
    await recorderRef.current.cancelRecording();
    setRecTarget(null);
  };

  const handleExplainAnswer = async (msgIndex: number) => {
    const msg = messages[msgIndex];
    if (!db || !profile || !activeUnit || !msg || msg.role !== 'user' || busy) {
      return;
    }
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
      const gemini = createGeminiService({
        db,
        defaultModel: profile.preferred_model,
        keyMode: profile.api_key_mode,
        allowPaidTts: profile.allow_paid_tts,
      });
      const res = await gemini.explainUserAnswer({
        userMessageEn: msg.textEn,
        previousBotMessageEn: prevTutor?.textEn,
        contextLabel: `Unidad ${activeUnit.id}: ${activeUnit.title}`,
        cefrLevel: profile.cefr_level,
        existingCorrections: msg.corrections,
      });
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? { ...m, explanation: res.data, explanationOpen: true }
            : m
        )
      );
      await refresh();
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

  const handleRephraseSimpler = async () => {
    if (!db || !profile || !lastTutorMessage || busy) return;
    setActiveAction('rephrase');
    setErrorBanner(null);
    try {
      const packet = await buildContextPacketFromDb(db, {
        overrideUnit: activeUnit,
      });
      const gemini = createGeminiService({
        db,
        defaultModel: profile.preferred_model,
        keyMode: profile.api_key_mode,
        allowPaidTts: profile.allow_paid_tts,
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
      void appendChatHistoryEntry(db, {
        sessionUid,
        unitId: activeUnit?.id ?? null,
        role: 'tutor',
        textEn: res.data.simpler_reply_en,
        textEsHint: res.data.tutor_reply_es_hint,
        connectedSpeechTip: res.data.connected_speech_tip,
      });
      speakMessage(res.data.simpler_reply_en, undefined, simplerMsg.id);
      await refresh();
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'No se pudo reformular.'
      );
    } finally {
      setActiveAction(null);
    }
  };

  const handleGenerateHint = async () => {
    if (!db || !profile || !lastTutorMessage || busy) return;
    setActiveAction('hint');
    setErrorBanner(null);
    try {
      const packet = await buildContextPacketFromDb(db, {
        overrideUnit: activeUnit,
      });
      const gemini = createGeminiService({
        db,
        defaultModel: profile.preferred_model,
        keyMode: profile.api_key_mode,
        allowPaidTts: profile.allow_paid_tts,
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
      setActiveAction(null);
    }
  };

  const handleStartShadowing = async () => {
    if (!db || !profile || busy) return;
    setShadowingOpen(true);
    setShadowingResult(null);
    setShadowingInput('');
    setShadowingTextVisible(!audioFirst);
    setActiveAction('shadowing');
    setErrorBanner(null);
    try {
      const packet = await buildContextPacketFromDb(db, {
        practiceMode: 'shadowing',
        overrideUnit: activeUnit,
      });
      const gemini = createGeminiService({
        db,
        defaultModel: profile.preferred_model,
        keyMode: profile.api_key_mode,
        allowPaidTts: profile.allow_paid_tts,
      });
      const res = await gemini.generateShadowingPhrase(packet);
      setShadowingPhrase(res.data);
      speakMessage(res.data.phrase_en, undefined, 'shadowing_phrase');
      await refresh();
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'No se pudo generar frase Shadowing.'
      );
    } finally {
      setActiveAction(null);
    }
  };

  const handleStartDailyStep = (step: DailyPlanStep) => {
    const nonce = String(Date.now());
    switch (step.type) {
      case 'pronunciation':
        router.push({
          pathname: '/(tabs)/mistakes',
          params: { initialMode: 'pronunciation', nonce },
        });
        return;
      case 'mistake_drill':
        if (step.targetParams.mistakeId) {
          void launchMistakeDrill(step.targetParams.mistakeId);
        } else {
          router.push('/(tabs)/mistakes');
        }
        return;
      case 'shadowing':
        void handleStartShadowing();
        return;
      case 'roleplay':
        router.push({
          pathname: '/(tabs)/roleplays',
          params: step.targetParams.scenarioId
            ? { scenarioId: step.targetParams.scenarioId, nonce }
            : undefined,
        });
        return;
      case 'story':
        router.push({
          pathname: '/stories',
          params: step.targetParams.storyId
            ? { storyId: step.targetParams.storyId, nonce }
            : undefined,
        });
        return;
      case 'unit_review':
        if (db && step.targetParams.unitId) {
          void getUnitById(db, step.targetParams.unitId).then((u) => {
            if (u) {
              setActiveDrillMistake(null);
              setReviewUnit(u);
              void startNormalOrReviewSession(u);
            }
          });
        }
        return;
      case 'tutor_conversation':
      default:
        setShadowingOpen(false);
        setActiveDrillMistake(null);
        setReviewUnit(null);
        if (messages.length === 0) {
          void startNormalOrReviewSession(currentUnit);
        } else {
          scrollRef.current?.scrollToEnd({ animated: true });
        }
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
            <View
              style={[
                styles.levelBadge,
                reviewUnit && !activeDrillMistake && styles.levelBadgeReview,
              ]}
            >
              <Text
                style={[
                  styles.levelText,
                  reviewUnit && !activeDrillMistake && styles.levelTextReview,
                ]}
              >
                {activeUnit?.cefr_level ?? profile?.cefr_level ?? 'A0'}
              </Text>
            </View>
            <View style={styles.headerTitleBox}>
              <Text style={styles.unitTag} numberOfLines={1}>
                {activeDrillMistake
                  ? `Recuerdo oral · ${activeDrillMistake.category.toUpperCase()}`
                  : reviewUnit
                    ? `Repaso ${reviewUnit.cefr_level} · ${reviewUnit.id}`
                    : activeUnit
                      ? `${activeUnit.id} · ${baseAccent}`
                      : 'Sin unidad'}
              </Text>
              <Text style={styles.unitTitle} numberOfLines={1}>
                {activeDrillMistake
                  ? 'Práctica Pimsleur de memoria'
                  : activeUnit?.title ?? 'Cargando...'}
              </Text>
            </View>

            <Text style={styles.progressText}>
              {reviewUnit && !activeDrillMistake
                ? `${Math.min(reviewTurn, REVIEW_MAX_TURNS)}/${REVIEW_MAX_TURNS}`
                : `${activeUnit?.mastery_score ?? 0}/100`}
            </Text>

            <Pressable
              style={[
                styles.headerIconBtn,
                (!lastTutorMessage ||
                  (loadingTtsId !== null && loadingTtsId !== 'repeat_last')) &&
                  styles.sendBtnDisabled,
              ]}
              disabled={
                !lastTutorMessage ||
                (loadingTtsId !== null && loadingTtsId !== 'repeat_last')
              }
              onPress={() =>
                lastTutorMessage &&
                replayMessage(lastTutorMessage.textEn, undefined, 'repeat_last')
              }
            >
              {loadingTtsId === 'repeat_last' ? (
                <ActivityIndicator size="small" color={colors.accentText} />
              ) : (
                <Ionicons
                  name={
                    playingTtsId === 'repeat_last'
                      ? 'stop-circle-outline'
                      : 'volume-high-outline'
                  }
                  size={18}
                  color={colors.textButtonNeutral}
                />
              )}
            </Pressable>


            <Pressable
              style={[
                styles.headerIconBtn,
                shadowingOpen && styles.headerIconBtnActive,
              ]}
              onPress={() => setOptionsSheetOpen(true)}
            >
              <Ionicons
                name="ellipsis-horizontal"
                size={18}
                color={shadowingOpen ? colors.onAccent : colors.textButtonNeutral}
              />
            </Pressable>
          </View>

          <View style={styles.track}>
            <View
              style={[
                styles.fill,
                {
                  width:
                    reviewUnit && !activeDrillMistake
                      ? `${Math.min(100, Math.round((reviewTurn / REVIEW_MAX_TURNS) * 100))}%`
                      : `${activeUnit?.mastery_score ?? 0}%`,
                  backgroundColor:
                    reviewUnit || isChallengeActive
                      ? colors.warning
                      : colors.accent,
                },
              ]}
            />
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
              Repasando {reviewUnit.id} ({reviewUnit.title}) · Nivel{' '}
              {reviewUnit.cefr_level} · Turno{' '}
              {Math.min(reviewTurn, REVIEW_MAX_TURNS)}/{REVIEW_MAX_TURNS}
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
            onPlayExample={(ex) => speakMessage(ex, undefined, 'chunk_example')}
          />
        ) : null}

        {/* TBLT Roleplay Mission Card */}
        {isChallengeActive && activeUnit ? (
          <MissionCard
            mission={
              roleplayMission ??
              buildDefaultRoleplayMission(activeUnit, profile?.avatar_style)
            }
            currentTurn={roleplayTurn}
            maxTurns={ROLEPLAY_MAX_TURNS}
          />
        ) : null}

        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.chatContent}
        >
          {!envStatus.configured ? (
            <View style={styles.infoCard}>
              <Text style={styles.infoTitle}>Configura tu clave API primero</Text>
              <Text style={styles.infoText}>
                Falta configurar una clave de Gemini para conversar con el tutor.
              </Text>
              <Pressable
                style={styles.smallActionBtn}
                onPress={() => router.push('/env-setup')}
              >
                <Text style={styles.smallActionText}>
                  Configurar clave API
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

          {dailyPlan && !activeDrillMistake ? (
            <DailyPlanCard
              plan={dailyPlan}
              onStartStep={handleStartDailyStep}
              onToggleStep={(stepId) => void handleToggleDailyStep(stepId)}
            />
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
                    style={[
                      styles.playShadowBtn,
                      loadingTtsId !== null &&
                        loadingTtsId !== 'shadowing_phrase' &&
                        styles.sendBtnDisabled,
                    ]}
                    disabled={
                      loadingTtsId !== null &&
                      loadingTtsId !== 'shadowing_phrase'
                    }
                    onPress={() =>
                      speakMessage(
                        shadowingPhrase.phrase_en,
                        undefined,
                        'shadowing_phrase'
                      )
                    }
                  >
                    {loadingTtsId === 'shadowing_phrase' ? (
                      <ActivityIndicator size="small" color={colors.onAccent} />
                    ) : (
                      <Ionicons
                        name={
                          playingTtsId === 'shadowing_phrase'
                            ? 'stop-circle'
                            : 'play-circle'
                        }
                        size={22}
                        color={colors.onAccent}
                      />
                    )}
                    <Text style={styles.playShadowText}>
                      {loadingTtsId === 'shadowing_phrase'
                        ? 'Cargando audio...'
                        : playingTtsId === 'shadowing_phrase'
                          ? 'Detener audio'
                          : `Escuchar frase modelo (${speechRate}x)`}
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
                          <Ionicons name="stop" size={16} color={colors.onAccent} />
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
                      <Ionicons name="mic" size={18} color={colors.onAccent} />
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
                    placeholderTextColor={colors.textMuted}
                  />
                  <Pressable
                    style={[
                      styles.evalShadowBtn,
                      (busy || !shadowingInput.trim()) && styles.sendBtnDisabled,
                    ]}
                    disabled={busy || !shadowingInput.trim()}
                    onPress={() => void handleEvaluateShadowing()}
                  >
                    <Text style={styles.evalShadowText}>
                      {activeAction === 'shadowing_eval'
                        ? 'Evaluando intento...'
                        : 'Evaluar intento escrito'}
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
                <ActivityIndicator color={colors.accentText} />
              )}
            </View>
          ) : null}

          {messages.length === 0 && envStatus.configured ? (
            busy ? (
              <View style={styles.infoCard}>
                <ActivityIndicator size="small" color={colors.accentText} />
                <Text style={styles.infoTitle}>Conectando con tu tutor...</Text>
                <Text style={styles.infoText}>
                  Preparando la sesión hablada para{' '}
                  {activeUnit?.id ?? 'tu unidad actual'}.
                </Text>
              </View>
            ) : (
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
            )
          ) : null}

          {messages.map((msg, idx) => (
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
                      color={colors.accentText}
                    />
                    <Text style={styles.hiddenAudioText}>
                      Modo Oído primero: escucha el audio antes de leer el
                      texto.
                    </Text>
                  </View>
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
                  <View style={styles.translationBox}>
                    <Text style={styles.translationText}>{msg.textEsHint}</Text>
                  </View>
                ) : null}

                {msg.role === 'user' &&
                !msg.textEn.startsWith('🎤 Analizando audio') ? (
                  <View style={styles.bubbleActions}>
                    {msg.userAudio ? (
                      <Pressable
                        style={[
                          styles.bubbleBtn,
                          loadingTtsId !== null &&
                            loadingTtsId !== `${msg.id}:self` &&
                            styles.sendBtnDisabled,
                        ]}
                        disabled={
                          loadingTtsId !== null &&
                          loadingTtsId !== `${msg.id}:self`
                        }
                        onPress={() => void playUserClip(msg)}
                      >
                        <Ionicons
                          name={
                            playingTtsId === `${msg.id}:self`
                              ? 'stop-circle-outline'
                              : 'mic-outline'
                          }
                          size={14}
                          color={colors.success}
                        />
                        <Text
                          style={[
                            styles.bubbleBtnText,
                            { color: colors.success },
                          ]}
                        >
                          {playingTtsId === `${msg.id}:self`
                            ? 'Detener'
                            : 'Mi voz'}
                        </Text>
                      </Pressable>
                    ) : null}

                    {!msg.isUnintelligibleAudio ? (
                      <>
                        <Pressable
                          style={[
                            styles.bubbleBtn,
                            loadingTtsId !== null &&
                              loadingTtsId !== `${msg.id}:tts` &&
                              styles.sendBtnDisabled,
                          ]}
                          disabled={
                            loadingTtsId !== null &&
                            loadingTtsId !== `${msg.id}:tts`
                          }
                          onPress={() =>
                            speakMessage(msg.textEn, undefined, `${msg.id}:tts`)
                          }
                        >
                          {loadingTtsId === `${msg.id}:tts` ? (
                            <ActivityIndicator size="small" color={colors.accentText} />
                          ) : (
                            <Ionicons
                              name={
                                playingTtsId === `${msg.id}:tts`
                                  ? 'stop-circle-outline'
                                  : 'volume-medium-outline'
                              }
                              size={14}
                              color={colors.accentText}
                            />
                          )}
                          <Text style={styles.bubbleBtnText}>
                            {loadingTtsId === `${msg.id}:tts`
                              ? 'Cargando...'
                              : playingTtsId === `${msg.id}:tts`
                                ? 'Detener'
                                : 'Escuchar ejemplo'}
                          </Text>
                        </Pressable>

                        <Pressable
                          style={styles.bubbleBtn}
                          disabled={busy}
                          onPress={() => void handleExplainAnswer(idx)}
                        >
                          {activeAction === 'explain' ? (
                            <ActivityIndicator size="small" color={colors.accentText} />
                          ) : (
                            <Ionicons
                              name="help-circle-outline"
                              size={14}
                              color={colors.accentText}
                            />
                          )}
                          <Text style={styles.bubbleBtnText}>
                            {msg.explanation
                              ? msg.explanationOpen
                                ? 'Ocultar explicación'
                                : 'Ver explicación'
                              : 'Explicar mi respuesta'}
                          </Text>
                        </Pressable>
                      </>
                    ) : null}
                  </View>
                ) : null}

                {msg.role === 'tutor' ? (
                  <View style={styles.bubbleActions}>
                    <Pressable
                      style={[
                        styles.bubbleBtn,
                        loadingTtsId !== null &&
                          loadingTtsId !== msg.id &&
                          styles.sendBtnDisabled,
                      ]}
                      disabled={
                        loadingTtsId !== null && loadingTtsId !== msg.id
                      }
                      onPress={() =>
                        speakMessage(msg.textEn, undefined, msg.id)
                      }
                    >
                      {loadingTtsId === msg.id ? (
                        <ActivityIndicator size="small" color={colors.accentText} />
                      ) : (
                        <Ionicons
                          name={
                            playingTtsId === msg.id
                              ? 'stop-circle-outline'
                              : 'volume-medium-outline'
                          }
                          size={14}
                          color={colors.accentText}
                        />
                      )}
                      <Text style={styles.bubbleBtnText}>
                        {loadingTtsId === msg.id
                          ? 'Cargando...'
                          : playingTtsId === msg.id
                            ? 'Detener'
                            : 'Escuchar'}
                      </Text>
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
                        color={colors.textPrimary}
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
                          color={colors.textSecondary}
                        />
                        <Text style={styles.bubbleBtnText}>
                          {msg.revealedTranslation ? 'Ocultar ES' : 'Traducir'}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </View>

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
                    void handleStartRecording('chat', false, { oneShotTap: true })
                  }
                />
              ) : null}

              {msg.role === 'user' && msg.explanation && msg.explanationOpen ? (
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
              style={[
                styles.rescueBtn,
                (!lastTutorMessage || busy) && styles.sendBtnDisabled,
              ]}
              disabled={!lastTutorMessage || busy}
              onPress={() => void handleRephraseSimpler()}
            >
              {activeAction === 'rephrase' ? (
                <ActivityIndicator size="small" color={colors.textButtonNeutral} />
              ) : (
                <Ionicons
                  name="sparkles-outline"
                  size={14}
                  color={colors.textButtonNeutral}
                />
              )}
              <Text style={styles.rescueText}>
                {activeAction === 'rephrase'
                  ? 'Simplificando...'
                  : 'Repite más fácil'}
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.rescueBtn,
                (!lastTutorMessage || busy) && styles.sendBtnDisabled,
              ]}
              disabled={!lastTutorMessage || busy}
              onPress={() => void handleGenerateHint()}
            >
              {activeAction === 'hint' ? (
                <ActivityIndicator size="small" color={colors.warning} />
              ) : (
                <Ionicons name="bulb-outline" size={14} color={colors.textButtonNeutral} />
              )}
              <Text style={styles.rescueText}>
                {activeAction === 'hint' ? 'Pensando...' : 'Dame una pista'}
              </Text>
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
                {captureMode === 'tap' ? 'Modo: Toque' : 'Modo: Mantener'}
              </Text>
            </Pressable>
          </View>

          <Text style={styles.pttPrivacyHint}>
            Micro inactivo salvo al pulsar; tu audio se envía solo a Gemini al soltar.
          </Text>

          {recTarget === 'chat' && (captureMode === 'tap' || oneShotTapRec) ? (
            <View style={styles.recordingFooter}>
              <View style={styles.recordingStatusRow}>
                <Animated.View
                  style={[
                    styles.recordingMicBadge,
                    { transform: [{ scale: micPulseAnim }] },
                  ]}
                >
                  <Ionicons name="mic" size={16} color={colors.onAccent} />
                </Animated.View>
                <View style={styles.flex}>
                  <AudioWaveform
                    level={recStatus.level}
                    durationMs={recStatus.durationMs}
                    label="Grabando respuesta"
                  />
                </View>
              </View>
              <View style={styles.recordingBtnRow}>
                <Pressable
                  style={styles.stopSendBtn}
                  onPress={() => void handleStopAndSubmitRecording('chat')}
                >
                  <Ionicons name="send" size={16} color={colors.onAccent} />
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
            <>
              {recTarget === 'chat' && captureMode === 'hold' ? (
                <View style={styles.recordingFooter}>
                  <View style={styles.recordingStatusRow}>
                    <Animated.View
                      style={[
                        styles.recordingMicBadge,
                        { transform: [{ scale: micPulseAnim }] },
                      ]}
                    >
                      <Ionicons name="mic" size={16} color={colors.onAccent} />
                    </Animated.View>
                    <View style={styles.flex}>
                      <AudioWaveform
                        level={recStatus.level}
                        durationMs={recStatus.durationMs}
                        label="Grabando · suelta para enviar a Gemini"
                      />
                    </View>
                  </View>
                </View>
              ) : null}

              <View style={styles.inputRow}>
                <TextInput
                  style={styles.textInput}
                  value={inputText}
                  onChangeText={setInputText}
                  placeholder="O escribe en inglés..."
                  placeholderTextColor={colors.textMuted}
                  editable={!busy && recTarget === null}
                  onSubmitEditing={() => void handleSendTurn()}
                />

                <Pressable
                  style={[
                    styles.sendBtn,
                    !inputText.trim() || busy || recTarget !== null
                      ? styles.sendBtnIdle
                      : styles.sendBtnActive,
                  ]}
                  disabled={!inputText.trim() || busy || recTarget !== null}
                  onPress={() => void handleSendTurn()}
                >
                  {busy ? (
                    <ActivityIndicator size="small" color={colors.onAccent} />
                  ) : (
                    <Ionicons
                      name="send"
                      size={17}
                      color={
                        inputText.trim() ? colors.onAccent : colors.textMuted
                      }
                    />
                  )}
                </Pressable>

                {recTarget === 'chat' && captureMode === 'hold' ? (
                  <Pressable
                    style={styles.cancelRecBtn}
                    onPress={() => void handleCancelRecording()}
                  >
                    <Text style={styles.cancelRecText}>Cancelar</Text>
                  </Pressable>
                ) : null}

                {captureMode === 'hold' ? (
                  <Pressable
                    style={[
                      styles.manualMicBtn,
                      styles.manualMicBtnWide,
                      recTarget === 'chat' && styles.holdBtnRecording,
                      busy && recTarget !== 'chat' && styles.sendBtnDisabled,
                    ]}
                    disabled={(busy && recTarget !== 'chat') || recTarget === 'shadowing'}
                    onPressIn={() => {
                      if (busy || recTarget !== null) return;
                      holdPressedRef.current = true;
                      void handleStartRecording('chat', true);
                    }}
                    onPressOut={() => {
                      holdPressedRef.current = false;
                      if (recorderRef.current.isRecording) {
                        void handleStopAndSubmitRecording('chat');
                      }
                    }}
                  >
                    <Ionicons name="mic" size={20} color={colors.onAccent} />
                    <Text style={styles.holdMicLabel}>
                      {recTarget === 'chat' ? 'Suelta' : 'Mantén'}
                    </Text>
                  </Pressable>
                ) : (
                  <Pressable
                    style={[styles.manualMicBtn, busy && styles.sendBtnDisabled]}
                    disabled={busy || recTarget !== null}
                    onPress={() => void handleStartRecording('chat', false)}
                  >
                    <Ionicons name="mic" size={22} color={colors.onAccent} />
                  </Pressable>
                )}
              </View>
            </>
          )}
        </View>
      </KeyboardAvoidingView>

      <Modal
        visible={optionsSheetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setOptionsSheetOpen(false)}
      >
        <Pressable
          style={styles.sheetOverlay}
          onPress={() => setOptionsSheetOpen(false)}
        >
          <Pressable style={styles.sheetCard} onPress={() => {}}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Opciones de sesión</Text>
              <Pressable onPress={() => setOptionsSheetOpen(false)}>
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>

            <Text style={styles.sheetLabel}>Velocidad de voz</Text>
            <View style={styles.sheetSpeedRow}>
              {ALLOWED_SPEECH_RATES.map((rate) => {
                const active = Math.abs(speechRate - rate) < 0.03;
                return (
                  <Pressable
                    key={rate}
                    style={[
                      styles.speedPill,
                      active && styles.speedPillActive,
                    ]}
                    onPress={() => {
                      void handleSpeedPreset(rate);
                    }}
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

            <View style={styles.sheetActions}>
              <Pressable
                style={[
                  styles.sheetActionBtn,
                  shadowingOpen && styles.sheetActionBtnActive,
                ]}
                disabled={busy}
                onPress={() => {
                  setOptionsSheetOpen(false);
                  if (shadowingOpen) {
                    setShadowingOpen(false);
                  } else {
                    void handleStartShadowing();
                  }
                }}
              >
                <Ionicons
                  name="repeat-outline"
                  size={18}
                  color={shadowingOpen ? colors.onAccent : colors.accentText}
                />
                <Text
                  style={[
                    styles.sheetActionText,
                    shadowingOpen && { color: colors.onAccent },
                  ]}
                >
                  {shadowingOpen ? 'Cerrar Shadowing' : 'Practicar Shadowing'}
                </Text>
              </Pressable>

              {messages.length >= 2 && !activeDrillMistake ? (
                <Pressable
                  style={styles.sheetActionBtn}
                  disabled={busy}
                  onPress={() => {
                    setOptionsSheetOpen(false);
                    void finalizeCurrentSession({
                      rotateSession: true,
                      silent: false,
                    });
                  }}
                >
                  <Ionicons
                    name="save-outline"
                    size={18}
                    color={colors.warning}
                  />
                  <Text style={styles.sheetActionText}>
                    Finalizar sesión y ver resumen
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                style={styles.sheetActionBtn}
                onPress={() => {
                  setOptionsSheetOpen(false);
                  void openHistoryModal();
                }}
              >
                <Ionicons
                  name="calendar-outline"
                  size={18}
                  color={colors.textButtonNeutral}
                />
                <Text style={styles.sheetActionText}>Historial por días</Text>
              </Pressable>
            </View>

            <Text style={styles.sheetMetaHint}>{voiceBadge}</Text>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={historyModalOpen}
        animationType="slide"
        onRequestClose={() => setHistoryModalOpen(false)}
      >
        <SafeAreaView style={styles.historyModalSafe}>
          <View style={styles.historyModalHeader}>
            <View>
              <Text style={styles.historyModalTitle}>Historial por días</Text>
              <Text style={styles.historyModalSubtitle}>
                Todas tus conversaciones y correcciones guardadas en local
              </Text>
            </View>
            <Pressable
              style={styles.historyCloseBtn}
              onPress={() => setHistoryModalOpen(false)}
            >
              <Ionicons name="close" size={20} color={colors.textPrimary} />
            </Pressable>
          </View>

          {historyDays.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.historyDaysRow}
              style={styles.historyDaysScroller}
            >
              {historyDays.map((day) => {
                const selected = day.day_key === selectedHistoryDay;
                return (
                  <Pressable
                    key={day.day_key}
                    style={[
                      styles.historyDayChip,
                      selected && styles.historyDayChipActive,
                    ]}
                    onPress={() => void selectHistoryDay(day.day_key)}
                  >
                    <Text
                      style={[
                        styles.historyDayChipText,
                        selected && styles.historyDayChipTextActive,
                      ]}
                    >
                      {formatDayChipLabel(day.day_key)} · {day.message_count}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          <ScrollView contentContainerStyle={styles.historyListContent}>
            {historyLoading ? (
              <ActivityIndicator
                size="large"
                color={colors.accentText}
                style={{ marginTop: 32 }}
              />
            ) : historyEntries.length === 0 ? (
              <View style={styles.infoCard}>
                <Text style={styles.infoTitle}>Sin mensajes guardados todavía</Text>
                <Text style={styles.infoText}>
                  Cada turno nuevo con el tutor se guardará aquí automáticamente
                  organizado por día.
                </Text>
              </View>
            ) : (
              historyEntries.map((entry) => {
                const corrections = parseHistoryCorrections(
                  entry.corrections_json
                );
                const showTranslation = Boolean(historyTranslatedIds[entry.id]);
                const ttsKey = `hist-${entry.id}`;
                return (
                  <View key={entry.id} style={styles.msgGroup}>
                    <View
                      style={[
                        styles.bubble,
                        entry.role === 'user'
                          ? styles.userBubble
                          : styles.tutorBubble,
                      ]}
                    >
                      <Text style={styles.historyMetaStamp}>
                        {entry.role === 'user' ? 'Tú' : 'Tutor'} ·{' '}
                        {entry.unit_id ?? 'General'} ·{' '}
                        {entry.created_at.slice(11, 16)}
                      </Text>
                      {entry.role === 'tutor' ? (
                        <InteractiveBotText
                          text={entry.text_en}
                          onSpeakPhrase={speakQuickPhrase}
                        />
                      ) : (
                        <Text style={styles.bubbleText}>{entry.text_en}</Text>
                      )}

                      {entry.role === 'tutor' &&
                      showTranslation &&
                      entry.text_es_hint ? (
                        <View style={styles.translationBox}>
                          <Text style={styles.translationText}>
                            {entry.text_es_hint}
                          </Text>
                        </View>
                      ) : null}

                      {entry.role === 'tutor' ? (
                        <View style={styles.bubbleActions}>
                          <Pressable
                            style={[
                              styles.bubbleBtn,
                              loadingTtsId !== null &&
                                loadingTtsId !== ttsKey &&
                                styles.sendBtnDisabled,
                            ]}
                            disabled={
                              loadingTtsId !== null && loadingTtsId !== ttsKey
                            }
                            onPress={() =>
                              speakMessage(entry.text_en, undefined, ttsKey)
                            }
                          >
                            {loadingTtsId === ttsKey ? (
                              <ActivityIndicator
                                size="small"
                                color={colors.accentText}
                              />
                            ) : (
                              <Ionicons
                                name={
                                  playingTtsId === ttsKey
                                    ? 'stop-circle-outline'
                                    : 'volume-medium-outline'
                                }
                                size={14}
                                color={colors.accentText}
                              />
                            )}
                            <Text style={styles.bubbleBtnText}>
                              {loadingTtsId === ttsKey
                                ? 'Cargando...'
                                : playingTtsId === ttsKey
                                  ? 'Detener'
                                  : 'Escuchar'}
                            </Text>
                          </Pressable>

                          {entry.text_es_hint ? (
                            <Pressable
                              style={styles.bubbleBtn}
                              onPress={() => toggleHistoryTranslation(entry.id)}
                            >
                              <Ionicons
                                name="language-outline"
                                size={14}
                                color={colors.textSecondary}
                              />
                              <Text style={styles.bubbleBtnText}>
                                {showTranslation ? 'Ocultar ES' : 'Traducir'}
                              </Text>
                            </Pressable>
                          ) : null}
                        </View>
                      ) : null}
                    </View>

                    {entry.role === 'tutor' ? (
                      <FeedbackCard
                        corrections={corrections}
                        pronunciationTip={entry.pronunciation_tip}
                        ukDifference={entry.uk_difference}
                        connectedSpeechTip={entry.connected_speech_tip}
                        turn8MiniSummary={entry.turn_8_mini_summary}
                      />
                    ) : null}
                  </View>
                );
              })
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <SessionSummaryModal
        visible={summaryModalVisible}
        summary={actionableSummary}
        errorMessage={summaryError}
        busy={activeAction === 'summarize'}
        onRetryGemini={() =>
          void finalizeCurrentSession({ rotateSession: true, silent: false })
        }
        onSaveLocalFallback={() => void handleSaveLocalSummaryFallback()}
        onClose={() => {
          if (activeAction !== 'summarize') {
            setSummaryModalVisible(false);
          }
        }}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  flex: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 6,
    backgroundColor: colors.surface1,
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    gap: 8,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  levelBadge: {
    backgroundColor: colors.accentSoft,
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  levelBadgeReview: {
    backgroundColor: colors.warningSoft,
  },
  levelText: {
    color: colors.accentText,
    fontSize: 13,
    fontWeight: '800',
  },
  levelTextReview: {
    color: colors.warning,
  },
  headerTitleBox: {
    flex: 1,
  },
  unitTag: {
    color: colors.accentText,
    fontSize: 11,
    fontWeight: '700',
  },
  unitTitle: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  headerIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.surface2,
    borderColor: colors.borderButton,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIconBtnActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  track: {
    height: 3,
    backgroundColor: colors.surface2,
    borderRadius: 999,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
  },
  progressText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  speedPill: {
    backgroundColor: colors.surface2,
    borderColor: colors.borderButton,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  speedPillActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.userBubbleBorder,
  },
  speedPillText: {
    color: colors.textButtonNeutral,
    fontSize: 12,
    fontWeight: '700',
  },
  speedPillTextActive: {
    color: colors.accentText,
  },
  drillBanner: {
    backgroundColor: colors.accentSoft,
    borderBottomColor: colors.accent,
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
    color: colors.accentText,
    fontSize: 12,
    fontWeight: '800',
    flex: 1,
  },
  drillSubtitle: {
    color: colors.textSecondary,
    fontSize: 11,
    lineHeight: 16,
  },
  drillDoneText: {
    color: colors.success,
    fontSize: 12,
    fontWeight: '700',
  },
  reviewBanner: {
    backgroundColor: colors.cardElevated,
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  reviewText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  exitSpecialBtn: {
    backgroundColor: colors.bg,
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  exitSpecialText: {
    color: colors.accentText,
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
    backgroundColor: colors.surface2,
    borderColor: colors.border,
    borderWidth: 1,
  },
  userBubble: {
    alignSelf: 'flex-end',
    backgroundColor: colors.userBubbleBg,
    borderColor: colors.userBubbleBorder,
    borderWidth: 1,
  },
  bubbleText: {
    color: colors.textPrimary,
    fontSize: 15,
    lineHeight: 22,
  },
  hiddenAudioBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.bg,
    borderRadius: 10,
    padding: 10,
  },
  hiddenAudioText: {
    color: colors.textSecondary,
    fontSize: 13,
    flex: 1,
    fontStyle: 'italic',
  },
  translationBox: {
    borderTopColor: colors.border,
    borderTopWidth: 1,
    paddingTop: 8,
  },
  translationText: {
    color: colors.textSecondary,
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
    backgroundColor: colors.bg,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  bubbleBtnText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  shadowingCard: {
    backgroundColor: colors.card,
    borderColor: colors.accent,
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
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '800',
  },
  refreshShadowText: {
    color: colors.accentText,
    fontSize: 12,
    fontWeight: '700',
  },
  playShadowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingVertical: 10,
  },
  playShadowText: {
    color: colors.onAccent,
    fontSize: 13,
    fontWeight: '800',
  },
  toggleShadowLink: {
    color: colors.accentText,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  shadowGuideBox: {
    backgroundColor: colors.bg,
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  shadowPhraseText: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  shadowMarks: {
    color: colors.success,
    fontSize: 13,
    fontWeight: '600',
  },
  shadowMeta: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  shadowMicBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.success,
    borderRadius: 10,
    paddingVertical: 11,
  },
  shadowMicText: {
    color: colors.onAccent,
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
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    color: colors.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  evalShadowBtn: {
    backgroundColor: colors.bg,
    borderColor: colors.success,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  evalShadowText: {
    color: colors.success,
    fontSize: 12,
    fontWeight: '700',
  },
  shadowResultBox: {
    backgroundColor: colors.bg,
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  shadowScore: {
    color: colors.accentText,
    fontSize: 13,
    fontWeight: '800',
  },
  infoCard: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    gap: 8,
    alignItems: 'flex-start',
  },
  infoTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  infoText: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  smallActionBtn: {
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  smallActionText: {
    color: colors.onAccent,
    fontSize: 13,
    fontWeight: '800',
  },
  bannerInfo: {
    backgroundColor: colors.accentSoft,
    borderRadius: 10,
    padding: 10,
  },
  bannerInfoText: {
    color: colors.accentText,
    fontSize: 13,
    fontWeight: '600',
  },
  bannerError: {
    backgroundColor: colors.dangerSoft,
    borderRadius: 10,
    padding: 10,
  },
  bannerErrorText: {
    color: colors.danger,
    fontSize: 13,
    fontWeight: '600',
  },
  hintDrawer: {
    backgroundColor: colors.cardElevated,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    padding: 12,
    gap: 8,
  },
  hintTip: {
    color: colors.warning,
    fontSize: 12,
    fontWeight: '600',
  },
  hintChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  hintChip: {
    backgroundColor: colors.bg,
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  hintChipText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  footer: {
    backgroundColor: colors.surface1,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    padding: 10,
    gap: 8,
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
    backgroundColor: colors.surface2,
    borderColor: colors.borderButton,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 6,
  },
  rescueText: {
    color: colors.textButtonNeutral,
    fontSize: 11,
    fontWeight: '600',
  },
  modeToggleBtn: {
    backgroundColor: colors.surface2,
    borderColor: colors.borderButton,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    justifyContent: 'center',
  },
  modeToggleBtnActive: {
    borderColor: colors.userBubbleBorder,
    backgroundColor: colors.accentSoft,
  },
  modeToggleText: {
    color: colors.textButtonNeutral,
    fontSize: 11,
    fontWeight: '600',
  },
  recordingFooter: {
    gap: 8,
  },
  recordingStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  recordingMicBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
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
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingVertical: 11,
  },
  stopSendText: {
    color: colors.onAccent,
    fontSize: 13,
    fontWeight: '800',
  },
  cancelRecBtn: {
    backgroundColor: colors.surface2,
    borderColor: colors.borderButton,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  cancelRecText: {
    color: colors.textButtonNeutral,
    fontSize: 13,
    fontWeight: '700',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  manualMicBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manualMicBtnWide: {
    width: 'auto',
    paddingHorizontal: 14,
    flexDirection: 'row',
    gap: 6,
  },
  holdMicLabel: {
    color: colors.onAccent,
    fontSize: 12,
    fontWeight: '700',
  },
  textInput: {
    flex: 1,
    backgroundColor: colors.surface2,
    borderColor: colors.borderButton,
    borderWidth: 1,
    borderRadius: 12,
    color: colors.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnIdle: {
    backgroundColor: colors.surface2,
    borderColor: colors.borderButton,
    borderWidth: 1,
  },
  sendBtnActive: {
    backgroundColor: colors.accent,
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
  sheetOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    backgroundColor: colors.surface1,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    padding: 18,
    gap: 12,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '800',
  },
  sheetLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  sheetSpeedRow: {
    flexDirection: 'row',
    gap: 8,
  },
  sheetActions: {
    gap: 8,
    marginTop: 4,
  },
  sheetActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface2,
    borderColor: colors.borderButton,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  sheetActionBtnActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  sheetActionText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  sheetMetaHint: {
    color: colors.textMuted,
    fontSize: 11,
    textAlign: 'center',
  },
  historyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  historyBtnText: {
    color: colors.accentText,
    fontSize: 11,
    fontWeight: '700',
  },
  historyModalSafe: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  historyModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: colors.card,
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    gap: 12,
  },
  historyModalTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '800',
  },
  historyModalSubtitle: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  historyCloseBtn: {
    padding: 8,
    borderRadius: 999,
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderWidth: 1,
  },
  historyDaysScroller: {
    maxHeight: 54,
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    backgroundColor: colors.card,
  },
  historyDaysRow: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
    alignItems: 'center',
  },
  historyDayChip: {
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  historyDayChipActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  historyDayChipText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  historyDayChipTextActive: {
    color: colors.accentText,
  },
  historyListContent: {
    padding: 16,
    gap: 12,
    paddingBottom: 32,
  },
  historyMetaStamp: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 4,
  },
  pttPrivacyHint: {
    color: colors.textMuted,
    fontSize: 10,
    marginBottom: 4,
  },
  holdBtnRecording: {
    backgroundColor: colors.danger,
  },
});
