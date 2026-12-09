import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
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
import { CorrectedSentencePracticeCard } from '../../src/components/CorrectedSentencePracticeCard';
import { ExplainAnswerPanel } from '../../src/components/ExplainAnswerPanel';
import { FeedbackCard } from '../../src/components/FeedbackCard';
import {
  InteractiveBotText,
  InteractiveUserText,
} from '../../src/components/InteractiveBubbleText';
import { RoleplayCharacterIcon } from '../../src/components/RoleplayCharacterIcon';
import {
  deleteCustomRoleplay,
  listCustomRoleplays,
  saveCustomRoleplay,
} from '../../src/db/repositories/customRoleplayRepo';
import { addXpAndUpdateStreak } from '../../src/db/repositories/profileRepo';
import {
  deleteRoleplaySession,
  listSavedRoleplaySessions,
  saveRoleplaySession,
  type PersistedRoleplayMessage,
  type SavedRoleplaySession,
} from '../../src/db/repositories/roleplaySessionRepo';
import { useDb } from '../../src/db/DbProvider';
import {
  isUnintelligibleAudioResponse,
  NO_AUDIO_LABEL_ES,
  resolveCorrectedFullSentence,
} from '../../src/domain/audioTurnHelpers';
import type {
  VocabHighlightItem,
  WordCorrectionItem,
} from '../../src/domain/interactiveText';
import {
  CUSTOM_ROLEPLAY_TONES,
  validateCustomRoleplayDraft,
  type CustomRoleplayTone,
} from '../../src/domain/customRoleplay';
import {
  getLearningGoalMeta,
  rankRoleplayScenariosForGoal,
} from '../../src/domain/learningGoals';
import {
  ROLEPLAY_CATEGORIES,
  ROLEPLAY_SCENARIOS,
  type RoleplayCategory,
  type RoleplayScenario,
} from '../../src/domain/roleplayScenarios';
import type {
  ExplainAnswerResponse,
  TutorCorrection,
} from '../../src/domain/tutorSchemas';
import {
  CEFR_LEVELS,
  type BaseAccent,
  type CEFRLevel,
  type TutorEmotion,
} from '../../src/domain/types';
import {
  ManualAudioRecorder,
  type RecordedAudioClip,
  type RecordingProgressStatus,
} from '../../src/services/audioService';
import { createGeminiService } from '../../src/services/geminiService';
import {
  ALLOWED_SPEECH_RATES,
  playUserRecordedBase64,
  speakTutorText,
  stopTutorSpeech,
} from '../../src/services/ttsService';
import { useAppTheme, useThemedStyles, type ThemeColors } from '../../src/theme/colors';

interface RoleplayMessage {
  id: string;
  role: 'bot' | 'user';
  textEn: string;
  textEsHint?: string;
  mood?: TutorEmotion;
  userAudio?: RecordedAudioClip;
  revealedText: boolean;
  revealedTranslation: boolean;
  vocabHighlights?: VocabHighlightItem[];
  wordCorrections?: WordCorrectionItem[];
  correctedFullSentenceEn?: string | null;
  isUnintelligibleAudio?: boolean;
  corrections: TutorCorrection[];
  pronunciationTip?: string | null;
  isCoachingPause?: boolean;
  explanation?: ExplainAnswerResponse;
}

function makeUid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function toPersistedMessages(
  msgs: readonly RoleplayMessage[]
): PersistedRoleplayMessage[] {
  return msgs
    .filter((m) => !m.textEn.startsWith('🎤 Analizando audio'))
    .map(({ userAudio: _audio, ...rest }) => rest);
}

export default function RoleplaysScreen() {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const { db, profile, envStatus, refresh } = useDb();
  const routeParams = useLocalSearchParams<{
    scenarioId?: string;
    nonce?: string;
  }>();
  const [selectedCategory, setSelectedCategory] = useState<
    'ALL' | 'CUSTOM' | RoleplayCategory
  >('ALL');
  const [customScenarios, setCustomScenarios] = useState<RoleplayScenario[]>([]);
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [creatorContext, setCreatorContext] = useState('');
  const [creatorGoal, setCreatorGoal] = useState('');
  const [creatorInterlocutor, setCreatorInterlocutor] = useState('');
  const [creatorLevel, setCreatorLevel] = useState<CEFRLevel>('A2');
  const [creatorAccent, setCreatorAccent] = useState<BaseAccent>('en-US');
  const [creatorTone, setCreatorTone] = useState<CustomRoleplayTone>('cotidiano');
  const [creatorCategory, setCreatorCategory] =
    useState<RoleplayCategory>('Cotidiano');
  const [creatorBusy, setCreatorBusy] = useState(false);
  const [creatorError, setCreatorError] = useState<string | null>(null);
  const [activeScenario, setActiveScenario] = useState<RoleplayScenario | null>(
    null
  );
  const [captureMode, setCaptureMode] = useState<'hold' | 'tap'>('hold');
  const [oneShotTapRec, setOneShotTapRec] = useState(false);
  const holdPressedRef = useRef(false);
  const handledLaunchRef = useRef('');
  const [messages, setMessages] = useState<RoleplayMessage[]>([]);
  const [turnNumber, setTurnNumber] = useState(1);
  const [progressPct, setProgressPct] = useState(0);
  const [completedFeedback, setCompletedFeedback] = useState<string | null>(
    null
  );
  const [xpAwardedTotal, setXpAwardedTotal] = useState(0);
  const [inputText, setInputText] = useState('');
  const [busyAction, setBusyAction] = useState<
    null | 'start' | 'send' | `explain:${string}`
  >(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);
  const [savedSessions, setSavedSessions] = useState<
    Record<string, SavedRoleplaySession>
  >({});

  const recorderRef = useRef(new ManualAudioRecorder());
  const [isRecording, setIsRecording] = useState(false);
  const [recStatus, setRecStatus] = useState<RecordingProgressStatus>({
    durationMs: 0,
    level: 0,
  });
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const audioFirst = profile?.audio_first_mode ?? false;

  useEffect(() => {
    if (!db) return;
    let active = true;
    void listSavedRoleplaySessions(db)
      .then((rows) => {
        if (!active) return;
        const next: Record<string, SavedRoleplaySession> = {};
        for (const r of rows) {
          next[r.scenarioId] = r;
        }
        setSavedSessions(next);
      })
      .catch(() => {
        // Non-fatal
      });
    void listCustomRoleplays(db)
      .then((items) => {
        if (!active) return;
        setCustomScenarios(items);
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, [db, profile?.updated_at]);

  const rankedAllScenarios = useMemo(
    () =>
      rankRoleplayScenariosForGoal(
        [...customScenarios, ...ROLEPLAY_SCENARIOS],
        profile?.learning_goal,
        profile?.cefr_level ?? 'A1'
      ),
    [customScenarios, profile?.learning_goal, profile?.cefr_level]
  );

  const openCreatorModal = () => {
    setCreatorLevel(profile?.cefr_level ?? 'A2');
    setCreatorAccent(profile?.base_accent ?? 'en-US');
    setCreatorError(null);
    setCreatorOpen(true);
  };

  const handleGenerateCustomRoleplay = async () => {
    if (!db || !profile) return;
    setCreatorError(null);
    const validated = validateCustomRoleplayDraft(
      {
        contextEs: creatorContext,
        userGoalEs: creatorGoal,
        interlocutorEs: creatorInterlocutor,
        cefrHint: creatorLevel,
        accent: creatorAccent,
        tone: creatorTone,
        category: creatorCategory,
      },
      profile.cefr_level,
      profile.base_accent
    );
    if (!validated.valid) {
      setCreatorError(validated.errorEs ?? 'Completa los campos obligatorios.');
      return;
    }
    if (!envStatus.configured) {
      setCreatorError(
        'Falta configurar una clave API de Gemini en Ajustes para crear un escenario con IA.'
      );
      return;
    }

    setCreatorBusy(true);
    try {
      const gemini = createGeminiService({
        db,
        defaultModel: profile.preferred_model,
        keyMode: profile.api_key_mode,
        allowPaidTts: profile.allow_paid_tts,
      });
      const result = await gemini.generateCustomRoleplay({
        draft: validated.normalized,
        cefrLevel: profile.cefr_level,
        baseAccent: profile.base_accent,
        learningGoal: profile.learning_goal,
      });
      const saved = await saveCustomRoleplay(db, result.data);
      setCustomScenarios((prev) => [saved, ...prev.filter((s) => s.id !== saved.id)]);
      setCreatorContext('');
      setCreatorGoal('');
      setCreatorInterlocutor('');
      setCreatorOpen(false);
      setSelectedCategory('ALL');
      await refresh();
    } catch (err) {
      setCreatorError(
        err instanceof Error
          ? err.message
          : 'No se pudo generar el roleplay. Revisa tu clave o conexión e inténtalo de nuevo.'
      );
    } finally {
      setCreatorBusy(false);
    }
  };

  const handleDeleteCustomRoleplay = async (scenario: RoleplayScenario) => {
    if (!db || !scenario.isCustom) return;
    try {
      await deleteCustomRoleplay(db, scenario.id);
      setCustomScenarios((prev) => prev.filter((s) => s.id !== scenario.id));
      setSavedSessions((prev) => {
        const next = { ...prev };
        delete next[scenario.id];
        return next;
      });
      if (activeScenario?.id === scenario.id) {
        await stopTutorSpeech();
        setActiveScenario(null);
      }
      await refresh();
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'No se pudo eliminar el roleplay.'
      );
    }
  };

  const persistSession = async (params: {
    scenarioId: string;
    messages: RoleplayMessage[];
    turnNumber: number;
    progressPct: number;
    completed: boolean;
    completedFeedback: string | null;
    xpAwardedTotal: number;
  }) => {
    if (!db) return;
    try {
      const saved = await saveRoleplaySession(db, {
        scenarioId: params.scenarioId,
        messages: toPersistedMessages(params.messages),
        turnNumber: params.turnNumber,
        progressPct: params.progressPct,
        completed: params.completed,
        completedFeedback: params.completedFeedback,
        xpAwardedTotal: params.xpAwardedTotal,
      });
      setSavedSessions((prev) => ({
        ...prev,
        [params.scenarioId]: saved,
      }));
    } catch {
      // Non-fatal
    }
  };

  useEffect(() => {
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 80);
  }, [messages.length, completedFeedback]);

  useEffect(() => {
    return () => {
      void stopTutorSpeech();
      void recorderRef.current.cancelRecording();
    };
  }, []);

  const speakForScenario = (
    scenario: RoleplayScenario,
    text: string,
    msgId?: string
  ) => {
    const clean = text.trim();
    if (!clean || !profile) return;
    if (msgId && playingId === msgId) {
      void stopTutorSpeech();
      setPlayingId(null);
      setLoadingTtsId(null);
      return;
    }

    if (msgId) setLoadingTtsId(msgId);
    const gemini =
      db && envStatus.configured
        ? createGeminiService({
            db,
            defaultModel: profile.preferred_model,
            keyMode: profile.api_key_mode,
            allowPaidTts: profile.allow_paid_tts,
          })
        : null;

    void speakTutorText(clean, {
      rate: profile.speech_rate,
      language: scenario.character.accent,
      engine: profile.tts_engine,
      geminiVoice: scenario.character.geminiVoice,
      preferredGender: scenario.character.gender,
      pitch: scenario.character.pitch,
      geminiService: gemini,
      onStart: () => {
        setLoadingTtsId(null);
        if (msgId) setPlayingId(msgId);
      },
      onDone: () => {
        setLoadingTtsId(null);
        setPlayingId(null);
      },
      onError: () => {
        setLoadingTtsId(null);
        setPlayingId(null);
      },
    });
  };

  const speakQuickPhrase = (scenario: RoleplayScenario, phrase: string) => {
    const clean = phrase.trim();
    if (!clean || !profile) return;
    setLoadingTtsId(null);
    setPlayingId(null);
    void speakTutorText(clean, {
      rate: profile.speech_rate,
      language: scenario.character.accent,
      engine: 'local_speech',
      preferredGender: scenario.character.gender,
      pitch: scenario.character.pitch,
    });
  };

  const handleStartScenario = async (scenario: RoleplayScenario) => {
    if (!db || !profile || !envStatus.configured) {
      setErrorBanner(
        'Configura tu clave gratuita de Gemini en Ajustes para iniciar el roleplay.'
      );
      return;
    }

    await stopTutorSpeech();
    setActiveScenario(scenario);
    setMessages([]);
    setTurnNumber(1);
    setProgressPct(10);
    setCompletedFeedback(null);
    setXpAwardedTotal(0);
    setErrorBanner(null);
    setBusyAction('start');
    try {
      const gemini = createGeminiService({
        db,
        defaultModel: profile.preferred_model,
        keyMode: profile.api_key_mode,
        allowPaidTts: profile.allow_paid_tts,
      });
      const res = await gemini.startScenarioRoleplay({
        scenario,
        cefrLevel: profile.cefr_level,
        extraInstructions: profile.extra_tutor_instructions,
        tutorAvatarStyle: profile.avatar_style,
      });
      const botMsg: RoleplayMessage = {
        id: makeUid('rp-bot'),
        role: 'bot',
        textEn: res.data.bot_reply_en,
        textEsHint: res.data.bot_reply_es_hint,
        mood: res.data.character_mood,
        revealedText: !audioFirst,
        revealedTranslation: false,
        vocabHighlights: res.data.vocab_highlights,
        corrections: [],
      };
      setMessages([botMsg]);
      setProgressPct(res.data.mission_progress);
      await persistSession({
        scenarioId: scenario.id,
        messages: [botMsg],
        turnNumber: 1,
        progressPct: res.data.mission_progress,
        completed: false,
        completedFeedback: null,
        xpAwardedTotal: 0,
      });
      await refresh();
      speakForScenario(scenario, res.data.bot_reply_en, botMsg.id);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'No se pudo iniciar este roleplay.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleContinueScenario = (scenario: RoleplayScenario) => {
    const saved = savedSessions[scenario.id];
    if (!saved || saved.messages.length === 0) {
      void handleStartScenario(scenario);
      return;
    }
    void stopTutorSpeech();
    setActiveScenario(scenario);
    setMessages(saved.messages.map((m) => ({ ...m })));
    setTurnNumber(saved.turnNumber);
    setProgressPct(saved.progressPct);
    setCompletedFeedback(saved.completedFeedback);
    setXpAwardedTotal(saved.xpAwardedTotal);
    setErrorBanner(null);
  };

  const handleRepasarScenario = async (scenario: RoleplayScenario) => {
    if (busyAction !== null) return;
    await stopTutorSpeech();
    if (db) {
      try {
        await deleteRoleplaySession(db, scenario.id);
      } catch {
        // Non-fatal
      }
    }
    setSavedSessions((prev) => {
      const next = { ...prev };
      delete next[scenario.id];
      return next;
    });
    await handleStartScenario(scenario);
  };

  const handleSendTurn = async (audioClip?: RecordedAudioClip) => {
    if (!db || !profile || !activeScenario || busyAction !== null) return;
    const trimmed = audioClip ? '' : inputText.trim();
    if (!audioClip && !trimmed) return;

    const scenario = activeScenario;
    setBusyAction('send');
    setErrorBanner(null);
    if (!audioClip) setInputText('');

    const optimisticId = makeUid('rp-usr');
    const optimisticMsg: RoleplayMessage = {
      id: optimisticId,
      role: 'user',
      textEn: audioClip
        ? `🎤 Analizando audio (${(audioClip.durationMs / 1000).toFixed(1)}s)...`
        : trimmed,
      ...(audioClip ? { userAudio: audioClip } : {}),
      revealedText: true,
      revealedTranslation: false,
      corrections: [],
    };
    const priorHistory = messages.map((m) => ({
      role: m.role,
      text: m.textEn,
    }));
    setMessages((prev) => [...prev, optimisticMsg]);

    try {
      const gemini = createGeminiService({
        db,
        defaultModel: profile.preferred_model,
        keyMode: profile.api_key_mode,
        allowPaidTts: profile.allow_paid_tts,
      });
      const res = await gemini.sendScenarioRoleplayTurn({
        scenario,
        cefrLevel: profile.cefr_level,
        history: priorHistory,
        turnNumber,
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
        extraInstructions: profile.extra_tutor_instructions,
        tutorAvatarStyle: profile.avatar_style,
      });

      const isUnintelligible = isUnintelligibleAudioResponse({
        sentAudio: Boolean(audioClip),
        audioUnintelligible: res.data.audio_unintelligible,
        transcriptionUser: res.data.transcription_user,
      });

      const finalUserText = isUnintelligible
        ? NO_AUDIO_LABEL_ES
        : res.data.transcription_user.trim() || trimmed || '(Respuesta de voz)';

      const correctedFullSentenceEn = resolveCorrectedFullSentence({
        sentAudio: Boolean(audioClip),
        isUnintelligible,
        userText: finalUserText,
        correctedFullSentenceEn: res.data.corrected_full_sentence_en,
        hasErrors: res.data.has_errors,
        corrections: res.data.corrections,
        wordCorrections: res.data.word_corrections,
        pronunciationTip: res.data.pronunciation_tip,
      });

      const isPause = Boolean(res.data.is_coaching_pause) || isUnintelligible;
      const botMsg: RoleplayMessage = {
        id: makeUid('rp-bot'),
        role: 'bot',
        textEn: res.data.bot_reply_en,
        textEsHint: res.data.bot_reply_es_hint,
        mood: isUnintelligible ? 'encouraging' : res.data.character_mood,
        revealedText: !audioFirst || isPause,
        revealedTranslation: isPause && !isUnintelligible,
        vocabHighlights: res.data.vocab_highlights,
        corrections: isUnintelligible ? [] : res.data.corrections,
        pronunciationTip: isUnintelligible ? null : res.data.pronunciation_tip ?? null,
        isCoachingPause: Boolean(res.data.is_coaching_pause),
      };

      const userTurnMsg: RoleplayMessage = {
        ...optimisticMsg,
        textEn: finalUserText,
        wordCorrections: isUnintelligible ? [] : res.data.word_corrections,
        corrections: isUnintelligible ? [] : res.data.corrections,
        correctedFullSentenceEn,
        isUnintelligibleAudio: isUnintelligible,
      };
      const priorMsgsSnapshot = messages;
      const nextMessages: RoleplayMessage[] = [...priorMsgsSnapshot, userTurnMsg, botMsg];
      setMessages(nextMessages);

      if (isUnintelligible) {
        setErrorBanner(
          'No se detectó voz en el audio. Pulsa el micrófono y habla cerca.'
        );
        speakForScenario(scenario, res.data.bot_reply_en, botMsg.id);
        return;
      }

      const nextTurnNumber = isPause
        ? turnNumber
        : Math.min(scenario.maxTurns, turnNumber + 1);
      const nextProgressPct = isPause
        ? progressPct
        : Math.max(progressPct, res.data.mission_progress);
      let nextXpAwardedTotal = xpAwardedTotal;
      const nextCompleted = Boolean(
        (!isPause && res.data.mission_completed) || completedFeedback
      );
      const nextCompletedFeedback =
        !isPause && res.data.mission_completed
          ? res.data.completion_feedback_es ??
            `¡Genial! Completaste "${scenario.titleEs}" con ${scenario.character.name}.`
          : completedFeedback;

      setProgressPct(nextProgressPct);
      setTurnNumber(nextTurnNumber);

      if (res.data.mission_completed) {
        if (xpAwardedTotal === 0) {
          await addXpAndUpdateStreak(db, scenario.xpReward);
          nextXpAwardedTotal = scenario.xpReward;
          setXpAwardedTotal(scenario.xpReward);
        }
        if (nextCompletedFeedback) {
          setCompletedFeedback(nextCompletedFeedback);
        }
      }

      await persistSession({
        scenarioId: scenario.id,
        messages: nextMessages,
        turnNumber: nextTurnNumber,
        progressPct: nextProgressPct,
        completed: nextCompleted,
        completedFeedback: nextCompletedFeedback,
        xpAwardedTotal: nextXpAwardedTotal,
      });

      await refresh();
      speakForScenario(scenario, res.data.bot_reply_en, botMsg.id);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      if (!audioClip && trimmed) setInputText(trimmed);
      setErrorBanner(
        err instanceof Error ? err.message : 'Error enviando respuesta.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleExplainAnswer = async (msgIndex: number) => {
    if (!db || !profile || !activeScenario || busyAction !== null) return;
    const msg = messages[msgIndex];
    if (!msg || msg.role !== 'user') return;

    if (msg.explanation) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? { ...m, revealedTranslation: !m.revealedTranslation }
            : m
        )
      );
      return;
    }

    const prevBot = [...messages.slice(0, msgIndex)]
      .reverse()
      .find((m) => m.role === 'bot');

    setBusyAction(`explain:${msg.id}`);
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
        previousBotMessageEn: prevBot?.textEn,
        contextLabel: `Roleplay "${activeScenario.titleEs}" con ${activeScenario.character.name}`,
        cefrLevel: profile.cefr_level,
        existingCorrections: msg.corrections,
      });
      const nextMessages = messages.map((m) =>
        m.id === msg.id
          ? { ...m, explanation: res.data, revealedTranslation: true }
          : m
      );
      setMessages(nextMessages);
      await persistSession({
        scenarioId: activeScenario.id,
        messages: nextMessages,
        turnNumber,
        progressPct,
        completed: Boolean(completedFeedback),
        completedFeedback,
        xpAwardedTotal,
      });
      await refresh();
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'No se pudo explicar esta respuesta.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartRec = async (
    fromHold = false,
    options?: { oneShotTap?: boolean }
  ) => {
    if (busyAction !== null || isRecording) return;
    setErrorBanner(null);
    setRecStatus({ durationMs: 0, level: 0 });
    setOneShotTapRec(Boolean(options?.oneShotTap));
    await stopTutorSpeech();
    try {
      await recorderRef.current.startRecording({
        onStatus: setRecStatus,
        onMaxDurationReached: () => {
          holdPressedRef.current = false;
          void handleStopRec();
        },
      });
      if (fromHold && !holdPressedRef.current) {
        await recorderRef.current.cancelRecording();
        setIsRecording(false);
        setOneShotTapRec(false);
        return;
      }
      setIsRecording(true);
    } catch (err) {
      holdPressedRef.current = false;
      setIsRecording(false);
      setOneShotTapRec(false);
      setErrorBanner(
        err instanceof Error ? err.message : 'No se pudo usar el micrófono.'
      );
    }
  };

  const handleStopRec = async () => {
    holdPressedRef.current = false;
    setOneShotTapRec(false);
    if (!recorderRef.current.isRecording) {
      setIsRecording(false);
      return;
    }
    try {
      const clip = await recorderRef.current.stopRecording();
      setIsRecording(false);
      await handleSendTurn(clip);
    } catch (err) {
      setIsRecording(false);
      setErrorBanner(
        err instanceof Error ? err.message : 'Error procesando el audio.'
      );
    }
  };

  const handleCancelRec = async () => {
    holdPressedRef.current = false;
    setOneShotTapRec(false);
    await recorderRef.current.cancelRecording();
    setIsRecording(false);
  };

  const handlePlayUserClip = async (msg: RoleplayMessage) => {
    if (!msg.userAudio) return;
    const key = `${msg.id}:self`;
    if (playingId === key) {
      await stopTutorSpeech();
      setPlayingId(null);
      return;
    }
    setPlayingId(key);
    try {
      await playUserRecordedBase64(
        {
          base64: msg.userAudio.base64,
          mimeType: msg.userAudio.mimeType,
          rate: 1.0,
        },
        {
          onDone: () => setPlayingId(null),
          onError: () => setPlayingId(null),
        }
      );
    } catch {
      setPlayingId(null);
    }
  };

  useEffect(() => {
    const scenarioId = routeParams.scenarioId;
    if (!scenarioId || !db || !profile) return;
    const key = `${scenarioId}:${routeParams.nonce ?? ''}`;
    if (handledLaunchRef.current === key) return;
    const match = rankedAllScenarios.find((s) => s.scenario.id === scenarioId)?.scenario;
    if (!match) return;
    handledLaunchRef.current = key;
    const saved = savedSessions[match.id];
    if (saved && saved.messages.length > 0) {
      handleContinueScenario(match);
    } else {
      void handleStartScenario(match);
    }
  }, [
    routeParams.scenarioId,
    routeParams.nonce,
    db,
    profile,
    rankedAllScenarios,
    savedSessions,
  ]);

  if (!activeScenario) {
    const goalMeta = getLearningGoalMeta(profile?.learning_goal);
    const visible = rankedAllScenarios.filter(({ scenario }) => {
      if (selectedCategory === 'ALL') return true;
      if (selectedCategory === 'CUSTOM') return Boolean(scenario.isCustom);
      return scenario.category === selectedCategory;
    });

    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView contentContainerStyle={styles.catalogContent}>
          <View style={styles.catalogHeadRow}>
            <View style={styles.flex1}>
              <Text style={styles.catalogTitle}>Roleplays con IA</Text>
              <Text style={styles.catalogSubtitle}>
                Objetivo actual: {goalMeta.labelEs} · Toca palabras para ver
                traducción y escucharlas.
              </Text>
            </View>
            <Pressable style={styles.creatorOpenBtn} onPress={openCreatorModal}>
              <Ionicons name="add-circle" size={16} color={colors.onAccent} />
              <Text style={styles.creatorOpenBtnText}>Crear propio</Text>
            </Pressable>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            <Pressable
              style={[
                styles.filterPill,
                selectedCategory === 'ALL' && styles.filterPillActive,
              ]}
              onPress={() => setSelectedCategory('ALL')}
            >
              <Text
                style={[
                  styles.filterText,
                  selectedCategory === 'ALL' && styles.filterTextActive,
                ]}
              >
                Todos ({rankedAllScenarios.length})
              </Text>
            </Pressable>
            <Pressable
              style={[
                styles.filterPill,
                selectedCategory === 'CUSTOM' && styles.filterPillActive,
              ]}
              onPress={() => setSelectedCategory('CUSTOM')}
            >
              <Text
                style={[
                  styles.filterText,
                  selectedCategory === 'CUSTOM' && styles.filterTextActive,
                ]}
              >
                Mis roleplays ({customScenarios.length})
              </Text>
            </Pressable>
            {ROLEPLAY_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <Pressable
                  key={cat}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                  onPress={() => setSelectedCategory(cat)}
                >
                  <Text
                    style={[
                      styles.filterText,
                      active && styles.filterTextActive,
                    ]}
                  >
                    {cat}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {errorBanner ? (
            <View style={styles.bannerError}>
              <Text style={styles.bannerErrorText}>{errorBanner}</Text>
            </View>
          ) : null}

          <View style={styles.cardsStack}>
            {visible.length === 0 ? (
              <View style={styles.scenarioCard}>
                <Text style={styles.scenarioTitle}>
                  Aún no hay escenarios en esta categoría
                </Text>
                <Text style={styles.scenarioDesc}>
                  Crea tu primer roleplay personalizado describiendo la situación,
                  tu objetivo y con quién hablarás.
                </Text>
                <Pressable style={styles.startBtn} onPress={openCreatorModal}>
                  <Ionicons name="add-circle" size={16} color={colors.onAccent} />
                  <Text style={styles.startBtnText}>Crear roleplay propio</Text>
                </Pressable>
              </View>
            ) : null}

            {visible.map(({ scenario: sc, recommendedForGoal }) => {
              const saved = savedSessions[sc.id];
              const hasSaved = Boolean(saved && saved.messages.length > 0);
              return (
                <View key={sc.id} style={styles.scenarioCard}>
                  <View style={styles.scenarioTop}>
                    <RoleplayCharacterIcon character={sc.character} size={48} />
                    <View style={styles.scenarioHeadMeta}>
                      <View style={styles.badgeRow}>
                        <View style={styles.levelBadge}>
                          <Text style={styles.levelBadgeText}>
                            {sc.cefrHint} · {sc.character.accent}
                          </Text>
                        </View>
                        {sc.isCustom ? (
                          <View style={styles.customRpBadge}>
                            <Text style={styles.customRpBadgeText}>Propio</Text>
                          </View>
                        ) : null}
                        {recommendedForGoal ? (
                          <View style={styles.goalMatchBadge}>
                            <Text style={styles.goalMatchBadgeText}>
                              Recomendado
                            </Text>
                          </View>
                        ) : null}
                        {hasSaved && saved ? (
                          saved.completed ? (
                            <View style={styles.doneBadge}>
                              <Text style={styles.doneBadgeText}>
                                Completado
                              </Text>
                            </View>
                          ) : (
                            <View style={styles.xpBadge}>
                              <Text style={styles.xpBadgeText}>
                                En curso · {saved.progressPct}%
                              </Text>
                            </View>
                          )
                        ) : (
                          <View style={styles.xpBadge}>
                            <Text style={styles.xpBadgeText}>
                              +{sc.xpReward} XP
                            </Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.scenarioTitle}>{sc.titleEs}</Text>
                      <Text style={styles.scenarioChar}>
                        {sc.character.name} · {sc.character.roleTitleEs}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.scenarioDesc}>{sc.subtitleEs}</Text>
                  <Text style={styles.scenarioHumor}>
                    {sc.character.humorStyleEs}
                  </Text>

                  {hasSaved && saved ? (
                    <>
                      <View style={styles.cardProgressTrack}>
                        <View
                          style={[
                            styles.cardProgressFill,
                            {
                              width: `${saved.progressPct}%`,
                              backgroundColor: saved.completed
                                ? colors.success
                                : colors.accent,
                            },
                          ]}
                        />
                      </View>
                      <View style={styles.cardActionsRow}>
                        <Pressable
                          style={[styles.startBtn, styles.flex1]}
                          onPress={() => handleContinueScenario(sc)}
                        >
                          <Ionicons
                            name="sparkles"
                            size={15}
                            color={colors.onAccent}
                          />
                          <Text style={styles.startBtnText}>
                            {saved.completed ? 'Ver chat' : 'Continuar'}
                          </Text>
                        </Pressable>
                        <Pressable
                          style={styles.repasarBtn}
                          disabled={busyAction !== null}
                          onPress={() => void handleRepasarScenario(sc)}
                        >
                          <Ionicons
                            name="refresh"
                            size={15}
                            color={colors.textButtonNeutral}
                          />
                          <Text style={styles.secondaryBtnText}>Repasar</Text>
                        </Pressable>
                        {sc.isCustom ? (
                          <Pressable
                            style={styles.customRpDeleteBtn}
                            onPress={() => void handleDeleteCustomRoleplay(sc)}
                            accessibilityLabel={`Eliminar ${sc.titleEs}`}
                          >
                            <Ionicons
                              name="trash-outline"
                              size={16}
                              color={colors.dangerText}
                            />
                          </Pressable>
                        ) : null}
                      </View>
                    </>
                  ) : (
                    <View style={styles.cardActionsRow}>
                      <Pressable
                        style={[styles.startBtn, styles.flex1]}
                        onPress={() => void handleStartScenario(sc)}
                      >
                        <Ionicons
                          name="sparkles"
                          size={15}
                          color={colors.onAccent}
                        />
                        <Text style={styles.startBtnText}>
                          Empezar +{sc.xpReward} XP
                        </Text>
                      </Pressable>
                      {sc.isCustom ? (
                        <Pressable
                          style={styles.customRpDeleteBtn}
                          onPress={() => void handleDeleteCustomRoleplay(sc)}
                          accessibilityLabel={`Eliminar ${sc.titleEs}`}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={16}
                            color={colors.dangerText}
                          />
                        </Pressable>
                      ) : null}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        </ScrollView>

        <Modal
          visible={creatorOpen}
          transparent
          animationType="slide"
          onRequestClose={() => {
            if (!creatorBusy) setCreatorOpen(false);
          }}
        >
          <View style={styles.creatorModalBackdrop}>
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
              style={styles.creatorModalWrap}
            >
              <View style={styles.creatorModalCard}>
                <View style={styles.creatorModalHeader}>
                  <Text style={styles.creatorModalTitle}>
                    Crear roleplay personalizado
                  </Text>
                  <Pressable
                    disabled={creatorBusy}
                    onPress={() => setCreatorOpen(false)}
                    hitSlop={8}
                  >
                    <Ionicons
                      name="close"
                      size={22}
                      color={colors.textSecondary}
                    />
                  </Pressable>
                </View>

                <ScrollView contentContainerStyle={styles.creatorModalBody}>
                  <Text style={styles.creatorFieldLabel}>
                    Contexto de la escena *
                  </Text>
                  <TextInput
                    style={[styles.textInput, styles.creatorMultiline]}
                    value={creatorContext}
                    onChangeText={setCreatorContext}
                    placeholder="Ej.: Devolución de un abrigo defectuoso en Londres sin ticket de papel."
                    placeholderTextColor={colors.textMuted}
                    multiline
                    editable={!creatorBusy}
                  />

                  <Text style={styles.creatorFieldLabel}>
                    Tu objetivo en la conversación *
                  </Text>
                  <TextInput
                    style={styles.textInput}
                    value={creatorGoal}
                    onChangeText={setCreatorGoal}
                    placeholder="Ej.: Conseguir el reembolso completo con educación y firmeza."
                    placeholderTextColor={colors.textMuted}
                    editable={!creatorBusy}
                  />

                  <Text style={styles.creatorFieldLabel}>
                    Tipo de interlocutor *
                  </Text>
                  <TextInput
                    style={styles.textInput}
                    value={creatorInterlocutor}
                    onChangeText={setCreatorInterlocutor}
                    placeholder="Ej.: Encargada de tienda ocupada pero justa"
                    placeholderTextColor={colors.textMuted}
                    editable={!creatorBusy}
                  />

                  <Text style={styles.creatorFieldLabel}>Nivel CEFR</Text>
                  <View style={styles.creatorChipRow}>
                    {CEFR_LEVELS.map((lvl) => (
                      <Pressable
                        key={lvl}
                        disabled={creatorBusy}
                        style={[
                          styles.creatorChip,
                          creatorLevel === lvl && styles.creatorChipActive,
                        ]}
                        onPress={() => setCreatorLevel(lvl)}
                      >
                        <Text
                          style={[
                            styles.creatorChipText,
                            creatorLevel === lvl && styles.creatorChipTextActive,
                          ]}
                        >
                          {lvl}
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  <Text style={styles.creatorFieldLabel}>Acento</Text>
                  <View style={styles.creatorChipRow}>
                    {(['en-US', 'en-GB'] as const).map((acc) => (
                      <Pressable
                        key={acc}
                        disabled={creatorBusy}
                        style={[
                          styles.creatorChip,
                          creatorAccent === acc && styles.creatorChipActive,
                        ]}
                        onPress={() => setCreatorAccent(acc)}
                      >
                        <Text
                          style={[
                            styles.creatorChipText,
                            creatorAccent === acc && styles.creatorChipTextActive,
                          ]}
                        >
                          {acc === 'en-US' ? 'EE. UU. (en-US)' : 'Reino Unido (en-GB)'}
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  <Text style={styles.creatorFieldLabel}>Tono del personaje</Text>
                  <View style={styles.creatorChipRow}>
                    {CUSTOM_ROLEPLAY_TONES.map((tone) => (
                      <Pressable
                        key={tone}
                        disabled={creatorBusy}
                        style={[
                          styles.creatorChip,
                          creatorTone === tone && styles.creatorChipActive,
                        ]}
                        onPress={() => setCreatorTone(tone)}
                      >
                        <Text
                          style={[
                            styles.creatorChipText,
                            creatorTone === tone && styles.creatorChipTextActive,
                          ]}
                        >
                          {tone.charAt(0).toUpperCase() + tone.slice(1)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  <Text style={styles.creatorFieldLabel}>Categoría</Text>
                  <View style={styles.creatorChipRow}>
                    {ROLEPLAY_CATEGORIES.map((cat) => (
                      <Pressable
                        key={cat}
                        disabled={creatorBusy}
                        style={[
                          styles.creatorChip,
                          creatorCategory === cat && styles.creatorChipActive,
                        ]}
                        onPress={() => setCreatorCategory(cat)}
                      >
                        <Text
                          style={[
                            styles.creatorChipText,
                            creatorCategory === cat &&
                              styles.creatorChipTextActive,
                          ]}
                        >
                          {cat}
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  {creatorError ? (
                    <View style={styles.bannerError}>
                      <Text style={styles.bannerErrorText}>{creatorError}</Text>
                    </View>
                  ) : null}

                  <View style={styles.creatorModalActions}>
                    <Pressable
                      style={[styles.repasarBtn, styles.flex1]}
                      disabled={creatorBusy}
                      onPress={() => setCreatorOpen(false)}
                    >
                      <Text style={styles.secondaryBtnText}>Cancelar</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.startBtn, styles.flex1]}
                      disabled={creatorBusy}
                      onPress={() => void handleGenerateCustomRoleplay()}
                    >
                      {creatorBusy ? (
                        <ActivityIndicator size="small" color={colors.onAccent} />
                      ) : (
                        <Ionicons
                          name="sparkles"
                          size={15}
                          color={colors.onAccent}
                        />
                      )}
                      <Text style={styles.startBtnText}>
                        {creatorBusy
                          ? 'Creando con IA...'
                          : creatorError
                            ? 'Reintentar'
                            : 'Generar escenario'}
                      </Text>
                    </Pressable>
                  </View>
                </ScrollView>
              </View>
            </KeyboardAvoidingView>
          </View>
        </Modal>
      </SafeAreaView>
    );
  }

  const glossary = activeScenario.keyVocab.map((v) => ({
    phrase: v.word,
    translationEs: v.translationEs,
  }));

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <KeyboardAvoidingView
        style={styles.flex1}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.headerShell}>
          <View style={styles.headerTopRow}>
            <Pressable
              style={styles.backBtn}
              onPress={() => {
                void stopTutorSpeech();
                setActiveScenario(null);
              }}
            >
              <Ionicons name="close" size={18} color={colors.textSecondary} />
            </Pressable>
            <RoleplayCharacterIcon
              character={activeScenario.character}
              size={32}
              mood={
                [...messages].reverse().find((m) => m.role === 'bot')?.mood ??
                'happy'
              }
            />
            <View style={styles.flex1}>
              <Text style={styles.headerCharTitle} numberOfLines={1}>
                {activeScenario.character.name} · {activeScenario.titleEs}
              </Text>
              <Text style={styles.headerSub} numberOfLines={1}>
                Turno {Math.min(turnNumber, activeScenario.maxTurns)}/
                {activeScenario.maxTurns} · {progressPct}%
              </Text>
            </View>
            <View style={styles.speedRow}>
              {ALLOWED_SPEECH_RATES.map((rate) => {
                const active =
                  Math.abs((profile?.speech_rate ?? 1.0) - rate) < 0.03;
                return (
                  <Pressable
                    key={rate}
                    style={[styles.speedChip, active && styles.speedChipActive]}
                    onPress={async () => {
                      if (!db) return;
                      const { updateProfileSettings } = await import(
                        '../../src/db/repositories/profileRepo'
                      );
                      await updateProfileSettings(db, { speech_rate: rate });
                      await refresh();
                    }}
                  >
                    <Text
                      style={[
                        styles.speedText,
                        active && styles.speedTextActive,
                      ]}
                    >
                      {rate}x
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable
              style={styles.backBtn}
              disabled={busyAction !== null}
              onPress={() => void handleRepasarScenario(activeScenario)}
            >
              <Ionicons
                name="refresh"
                size={16}
                color={colors.textSecondary}
              />
            </Pressable>
          </View>

          <View style={styles.track}>
            <View
              style={[
                styles.fill,
                {
                  width: `${progressPct}%`,
                  backgroundColor: completedFeedback
                    ? colors.success
                    : colors.accent,
                },
              ]}
            />
          </View>
        </View>

        <View style={styles.goalStrip}>
          <Text style={styles.goalStripText} numberOfLines={2}>
            <Text style={styles.goalLabel}>Misión: </Text>
            {activeScenario.userGoalEs}
          </Text>
        </View>

        <ScrollView ref={scrollRef} contentContainerStyle={styles.chatContent}>
          {messages.length === 0 && busyAction === 'start' ? (
            <View style={styles.loadingCard}>
              <ActivityIndicator size="small" color={colors.accentText} />
              <Text style={styles.loadingText}>
                Conectando con {activeScenario.character.name}...
              </Text>
            </View>
          ) : null}

          {messages.map((msg, idx) => {
            const isBot = msg.role === 'bot';
            const ttsKey = `${msg.id}:tts`;
            return (
              <View key={msg.id} style={styles.msgGroup}>
                <View
                  style={[
                    styles.msgRow,
                    isBot ? styles.msgRowBot : styles.msgRowUser,
                  ]}
                >
                  {/* Bot icon ONLY on bot messages, nothing on user bubbles */}
                  {isBot ? (
                    <RoleplayCharacterIcon
                      character={activeScenario.character}
                      size={36}
                      mood={msg.mood ?? 'happy'}
                    />
                  ) : null}

                  <View
                    style={[
                      styles.bubble,
                      isBot ? styles.botBubble : styles.userBubble,
                    ]}
                  >
                    {isBot && msg.isCoachingPause ? (
                      <View style={styles.coachingPauseBadge}>
                        <Text style={styles.coachingPauseBadgeText}>
                          Modo tutor · Pausa del rol
                        </Text>
                      </View>
                    ) : null}
                    {isBot ? (
                      audioFirst && !msg.revealedText ? (
                        <Text style={styles.hiddenAudioText}>
                          Modo Oído primero: escucha antes de leer.
                        </Text>
                      ) : (
                        <InteractiveBotText
                          text={msg.textEn}
                          vocabHighlights={msg.vocabHighlights}
                          extraGlossary={glossary}
                          onSpeakPhrase={(phrase) =>
                            speakQuickPhrase(activeScenario, phrase)
                          }
                        />
                      )
                    ) : (
                      <InteractiveUserText
                        text={msg.textEn}
                        wordCorrections={msg.wordCorrections}
                        corrections={msg.corrections}
                      />
                    )}

                    {isBot && msg.revealedTranslation && msg.textEsHint ? (
                      <View style={styles.translationBox}>
                        <Text style={styles.translationText}>
                          {msg.textEsHint}
                        </Text>
                      </View>
                    ) : null}

                    {isBot ? (
                      <View style={styles.bubbleActions}>
                        <Pressable
                          style={styles.bubbleBtn}
                          onPress={() =>
                            speakForScenario(activeScenario, msg.textEn, msg.id)
                          }
                        >
                          {loadingTtsId === msg.id ? (
                            <ActivityIndicator
                              size="small"
                              color={colors.accentText}
                            />
                          ) : (
                            <Ionicons
                              name={
                                playingId === msg.id
                                  ? 'stop-circle-outline'
                                  : 'volume-medium-outline'
                              }
                              size={14}
                              color={colors.accentText}
                            />
                          )}
                          <Text style={styles.bubbleBtnText}>
                            {playingId === msg.id ? 'Detener' : 'Escuchar'}
                          </Text>
                        </Pressable>

                        <Pressable
                          style={styles.bubbleBtn}
                          onPress={() =>
                            setMessages((prev) =>
                              prev.map((m) =>
                                m.id === msg.id
                                  ? { ...m, revealedText: !m.revealedText }
                                  : m
                              )
                            )
                          }
                        >
                          <Ionicons
                            name={
                              msg.revealedText
                                ? 'eye-off-outline'
                                : 'eye-outline'
                            }
                            size={14}
                            color={colors.textPrimary}
                          />
                          <Text style={styles.bubbleBtnText}>
                            {msg.revealedText ? 'Ocultar' : 'Ver'}
                          </Text>
                        </Pressable>

                        {msg.textEsHint ? (
                          <Pressable
                            style={styles.bubbleBtn}
                            onPress={() =>
                              setMessages((prev) =>
                                prev.map((m) =>
                                  m.id === msg.id
                                    ? {
                                        ...m,
                                        revealedTranslation:
                                          !m.revealedTranslation,
                                      }
                                    : m
                                )
                              )
                            }
                          >
                            <Ionicons
                              name="language-outline"
                              size={14}
                              color={colors.textSecondary}
                            />
                            <Text style={styles.bubbleBtnText}>
                              {msg.revealedTranslation
                                ? 'Ocultar ES'
                                : 'Traducir'}
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>
                    ) : !msg.textEn.startsWith('🎤 Analizando audio') ? (
                      <View style={styles.bubbleActions}>
                        {msg.userAudio ? (
                          <Pressable
                            style={styles.bubbleBtn}
                            onPress={() => void handlePlayUserClip(msg)}
                          >
                            <Ionicons
                              name={
                                playingId === `${msg.id}:self`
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
                              {playingId === `${msg.id}:self`
                                ? 'Detener'
                                : 'Mi voz'}
                            </Text>
                          </Pressable>
                        ) : null}

                        {!msg.isUnintelligibleAudio ? (
                          <>
                            <Pressable
                              style={styles.bubbleBtn}
                              onPress={() =>
                                speakForScenario(activeScenario, msg.textEn, ttsKey)
                              }
                            >
                              <Ionicons
                                name="volume-medium-outline"
                                size={14}
                                color={colors.accentText}
                              />
                              <Text style={styles.bubbleBtnText}>
                                {playingId === ttsKey
                                  ? 'Detener'
                                  : 'Escuchar ejemplo'}
                              </Text>
                            </Pressable>

                            <Pressable
                              style={styles.bubbleBtn}
                              disabled={busyAction === `explain:${msg.id}`}
                              onPress={() => void handleExplainAnswer(idx)}
                            >
                              {busyAction === `explain:${msg.id}` ? (
                                <ActivityIndicator
                                  size="small"
                                  color={colors.accentText}
                                />
                              ) : (
                                <Ionicons
                                  name="help-circle-outline"
                                  size={14}
                                  color={colors.accentText}
                                />
                              )}
                              <Text style={styles.bubbleBtnText}>
                                {msg.explanation
                                  ? msg.revealedTranslation
                                    ? 'Ocultar explicación'
                                    : 'Ver explicación'
                                  : 'Explicar mi respuesta'}
                              </Text>
                            </Pressable>
                          </>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                </View>

                {!isBot &&
                msg.correctedFullSentenceEn &&
                !msg.isUnintelligibleAudio ? (
                  <CorrectedSentencePracticeCard
                    sentence={msg.correctedFullSentenceEn}
                    isSpeaking={playingId === `${msg.id}:corrected`}
                    isLoadingTts={loadingTtsId === `${msg.id}:corrected`}
                    disabled={busyAction !== null || isRecording}
                    onListen={() =>
                      speakForScenario(
                        activeScenario,
                        msg.correctedFullSentenceEn!,
                        `${msg.id}:corrected`
                      )
                    }
                    onPracticeVoice={() =>
                      void handleStartRec(false, { oneShotTap: true })
                    }
                  />
                ) : null}

                {!isBot && msg.explanation && msg.revealedTranslation ? (
                  <ExplainAnswerPanel
                    explanation={msg.explanation}
                    onSpeakNatural={(txt) =>
                      speakForScenario(activeScenario, txt)
                    }
                    onClose={() =>
                      setMessages((prev) =>
                        prev.map((m) =>
                          m.id === msg.id
                            ? { ...m, revealedTranslation: false }
                            : m
                        )
                      )
                    }
                  />
                ) : null}

                {isBot && (msg.corrections.length > 0 || Boolean(msg.pronunciationTip)) ? (
                  <FeedbackCard
                    corrections={msg.corrections}
                    pronunciationTip={msg.pronunciationTip ?? null}
                    ukDifference={null}
                    connectedSpeechTip={null}
                    turn8MiniSummary={null}
                  />
                ) : null}
              </View>
            );
          })}

          {completedFeedback ? (
            <View style={styles.completeCard}>
              <Text style={styles.completeTitle}>
                ¡Roleplay completado!{' '}
                {xpAwardedTotal > 0 ? `+${xpAwardedTotal} XP` : ''}
              </Text>
              <Text style={styles.completeText}>{completedFeedback}</Text>
              <View style={styles.completeBtns}>
                <Pressable
                  style={styles.startBtn}
                  onPress={() => void handleRepasarScenario(activeScenario)}
                >
                  <Ionicons
                    name="refresh"
                    size={15}
                    color={colors.onAccent}
                  />
                  <Text style={styles.startBtnText}>Repetir escena</Text>
                </Pressable>
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => {
                    void stopTutorSpeech();
                    setActiveScenario(null);
                  }}
                >
                  <Text style={styles.secondaryBtnText}>Otros roles</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {errorBanner ? (
            <View style={styles.bannerError}>
              <Text style={styles.bannerErrorText}>{errorBanner}</Text>
            </View>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          <View style={styles.pttModeRow}>
            <View style={styles.pttToggleGroup}>
              <Pressable
                style={[
                  styles.pttModeBtn,
                  captureMode === 'hold' && styles.pttModeBtnActive,
                ]}
                onPress={() => setCaptureMode('hold')}
              >
                <Text
                  style={[
                    styles.pttModeText,
                    captureMode === 'hold' && styles.pttModeTextActive,
                  ]}
                >
                  Pulsar para hablar
                </Text>
              </Pressable>
              <Pressable
                style={[
                  styles.pttModeBtn,
                  captureMode === 'tap' && styles.pttModeBtnActive,
                ]}
                onPress={() => setCaptureMode('tap')}
              >
                <Text
                  style={[
                    styles.pttModeText,
                    captureMode === 'tap' && styles.pttModeTextActive,
                  ]}
                >
                  Toque manual
                </Text>
              </Pressable>
            </View>
            <Text style={styles.pttPrivacyText} numberOfLines={1}>
              Micro inactivo salvo al grabar; audio enviado solo a Gemini
            </Text>
          </View>

          {isRecording && (captureMode === 'tap' || oneShotTapRec) ? (
            <View style={styles.recBox}>
              <AudioWaveform
                level={recStatus.level}
                durationMs={recStatus.durationMs}
                label={`Hablando con ${activeScenario.character.name}...`}
              />
              <View style={styles.recActions}>
                <Pressable
                  style={styles.sendAudioBtn}
                  onPress={() => void handleStopRec()}
                >
                  <Ionicons name="send" size={16} color={colors.onAccent} />
                  <Text style={styles.sendAudioText}>Enviar audio</Text>
                </Pressable>
                <Pressable
                  style={styles.cancelRecBtn}
                  onPress={() => void handleCancelRec()}
                >
                  <Text style={styles.cancelRecText}>Cancelar</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <>
              {isRecording && captureMode === 'hold' ? (
                <View style={styles.recBox}>
                  <AudioWaveform
                    level={recStatus.level}
                    durationMs={recStatus.durationMs}
                    label={`Grabando para ${activeScenario.character.name}... suelta para enviar`}
                  />
                </View>
              ) : null}

              <View style={styles.inputRow}>
                <TextInput
                  style={styles.textInput}
                  value={inputText}
                  onChangeText={setInputText}
                  placeholder={`Responde a ${activeScenario.character.name}...`}
                  placeholderTextColor={colors.textMuted}
                  editable={busyAction === null && !isRecording}
                />
                <Pressable
                  style={[
                    styles.sendBtn,
                    inputText.trim().length > 0 && busyAction === null
                      ? styles.sendBtnActive
                      : styles.sendBtnIdle,
                  ]}
                  disabled={busyAction !== null || !inputText.trim() || isRecording}
                  onPress={() => void handleSendTurn()}
                >
                  {busyAction === 'send' ? (
                    <ActivityIndicator size="small" color={colors.onAccent} />
                  ) : (
                    <Ionicons
                      name="send"
                      size={17}
                      color={
                        inputText.trim().length > 0
                          ? colors.onAccent
                          : colors.textMuted
                      }
                    />
                  )}
                </Pressable>

                {isRecording && captureMode === 'hold' ? (
                  <Pressable
                    style={styles.cancelRecBtn}
                    onPress={() => void handleCancelRec()}
                  >
                    <Text style={styles.cancelRecText}>Cancelar</Text>
                  </Pressable>
                ) : null}

                {captureMode === 'hold' ? (
                  <Pressable
                    style={[
                      styles.pttHoldBtn,
                      isRecording && styles.pttHoldBtnRecording,
                    ]}
                    disabled={busyAction !== null && !isRecording}
                    onPressIn={() => {
                      if (busyAction !== null || isRecording) return;
                      holdPressedRef.current = true;
                      void handleStartRec(true);
                    }}
                    onPressOut={() => {
                      holdPressedRef.current = false;
                      if (recorderRef.current.isRecording) {
                        void handleStopRec();
                      }
                    }}
                  >
                    <Ionicons name="mic" size={18} color={colors.onAccent} />
                    <Text style={styles.pttHoldBtnText}>
                      {isRecording ? 'Suelta' : 'Mantén'}
                    </Text>
                  </Pressable>
                ) : (
                  <Pressable
                    style={styles.micHeroBtn}
                    disabled={busyAction !== null}
                    onPress={() => void handleStartRec(false)}
                  >
                    <Ionicons name="mic" size={22} color={colors.onAccent} />
                  </Pressable>
                )}
              </View>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  flex1: {
    flex: 1,
  },
  catalogContent: {
    padding: 16,
    gap: 14,
    paddingBottom: 32,
  },
  catalogTitle: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '800',
  },
  catalogSubtitle: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  filterRow: {
    gap: 8,
  },
  filterPill: {
    backgroundColor: colors.surface2,
    borderColor: colors.borderButton,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterPillActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.userBubbleBorder,
  },
  filterText: {
    color: colors.textButtonNeutral,
    fontSize: 12,
    fontWeight: '600',
  },
  filterTextActive: {
    color: colors.accentText,
    fontWeight: '700',
  },
  cardsStack: {
    gap: 12,
  },
  scenarioCard: {
    backgroundColor: colors.surface2,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  scenarioTop: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
  },
  scenarioHeadMeta: {
    flex: 1,
    gap: 3,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  levelBadge: {
    backgroundColor: colors.accentSoft,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  coachingPauseBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.accentSoft,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginBottom: 4,
  },
  coachingPauseBadgeText: {
    color: colors.accentText,
    fontSize: 10,
    fontWeight: '800',
  },
  levelBadgeText: {
    color: colors.accentText,
    fontSize: 11,
    fontWeight: '700',
  },
  xpBadge: {
    backgroundColor: colors.warningSoft,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  xpBadgeText: {
    color: colors.warning,
    fontSize: 11,
    fontWeight: '700',
  },
  doneBadge: {
    backgroundColor: colors.successSoft,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  doneBadgeText: {
    color: colors.success,
    fontSize: 11,
    fontWeight: '700',
  },
  cardProgressTrack: {
    height: 4,
    backgroundColor: colors.surface1,
    borderRadius: 999,
    overflow: 'hidden',
  },
  cardProgressFill: {
    height: '100%',
    borderRadius: 999,
  },
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  repasarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: colors.surface1,
    borderColor: colors.borderButton,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  scenarioTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '800',
    marginTop: 2,
  },
  scenarioChar: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  scenarioDesc: {
    color: colors.textButtonNeutral,
    fontSize: 13,
    lineHeight: 18,
  },
  scenarioHumor: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
  },
  startBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  startBtnText: {
    color: colors.onAccent,
    fontSize: 13,
    fontWeight: '800',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface2,
    borderColor: colors.borderButton,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  secondaryBtnText: {
    color: colors.textButtonNeutral,
    fontSize: 13,
    fontWeight: '700',
  },
  headerShell: {
    backgroundColor: colors.surface1,
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.surface2,
    borderColor: colors.borderButton,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCharTitle: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '800',
  },
  headerSub: {
    color: colors.textSecondary,
    fontSize: 11,
  },
  speedRow: {
    flexDirection: 'row',
    gap: 4,
  },
  speedChip: {
    backgroundColor: colors.surface2,
    borderColor: colors.borderButton,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  speedChipActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.userBubbleBorder,
  },
  speedText: {
    color: colors.textButtonNeutral,
    fontSize: 11,
    fontWeight: '700',
  },
  speedTextActive: {
    color: colors.accentText,
  },
  track: {
    height: 3,
    backgroundColor: colors.surface2,
  },
  fill: {
    height: '100%',
  },
  goalStrip: {
    backgroundColor: colors.surface1,
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  goalStripText: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
  },
  goalLabel: {
    color: colors.warning,
    fontWeight: '800',
  },
  chatContent: {
    padding: 14,
    gap: 12,
    paddingBottom: 24,
  },
  loadingCard: {
    backgroundColor: colors.surface2,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  msgGroup: {
    gap: 6,
  },
  msgRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  msgRowBot: {
    justifyContent: 'flex-start',
  },
  msgRowUser: {
    justifyContent: 'flex-end',
  },
  bubble: {
    borderRadius: 16,
    padding: 12,
    maxWidth: '84%',
    gap: 6,
  },
  botBubble: {
    backgroundColor: colors.surface2,
    borderColor: colors.border,
    borderWidth: 1,
  },
  userBubble: {
    backgroundColor: colors.userBubbleBg,
    borderColor: colors.userBubbleBorder,
    borderWidth: 1,
  },
  hiddenAudioText: {
    color: colors.textSecondary,
    fontSize: 13,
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
    lineHeight: 18,
  },
  bubbleActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  bubbleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.bg,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  bubbleBtnText: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: '600',
  },
  completeCard: {
    backgroundColor: colors.successSoft,
    borderRadius: 14,
    padding: 14,
    gap: 8,
  },
  completeTitle: {
    color: colors.success,
    fontSize: 15,
    fontWeight: '800',
  },
  completeText: {
    color: colors.textPrimary,
    fontSize: 13,
    lineHeight: 19,
  },
  completeBtns: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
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
  footer: {
    backgroundColor: colors.surface1,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    padding: 10,
  },
  recBox: {
    gap: 8,
  },
  recActions: {
    flexDirection: 'row',
    gap: 8,
  },
  sendAudioBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingVertical: 11,
  },
  sendAudioText: {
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
  micHeroBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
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
  catalogHeadRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  creatorOpenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  creatorOpenBtnText: {
    color: colors.onAccent,
    fontSize: 12,
    fontWeight: '700',
  },
  customRpBadge: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  customRpBadgeText: {
    color: colors.accentText,
    fontSize: 10,
    fontWeight: '700',
  },
  goalMatchBadge: {
    backgroundColor: colors.successSoft,
    borderColor: colors.success,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  goalMatchBadgeText: {
    color: colors.successText,
    fontSize: 10,
    fontWeight: '700',
  },
  customRpDeleteBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.dangerSoft,
    borderColor: colors.danger,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  creatorModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
  },
  creatorModalWrap: {
    width: '100%',
  },
  creatorModalCard: {
    backgroundColor: colors.surface1,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderColor: colors.border,
    borderWidth: 1,
    maxHeight: '88%',
    paddingTop: 14,
    paddingHorizontal: 16,
    paddingBottom: 20,
  },
  creatorModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  creatorModalTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '800',
  },
  creatorModalBody: {
    gap: 10,
    paddingBottom: 16,
  },
  creatorFieldLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  creatorMultiline: {
    minHeight: 74,
    textAlignVertical: 'top',
  },
  creatorChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  creatorChip: {
    backgroundColor: colors.surface2,
    borderColor: colors.borderButton,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  creatorChipActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  creatorChipText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  creatorChipTextActive: {
    color: colors.accentText,
    fontWeight: '700',
  },
  creatorModalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  pttModeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 6,
  },
  pttToggleGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  pttModeBtn: {
    backgroundColor: colors.surface2,
    borderColor: colors.borderButton,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  pttModeBtnActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  pttModeText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  pttModeTextActive: {
    color: colors.accentText,
    fontWeight: '700',
  },
  pttPrivacyText: {
    flex: 1,
    textAlign: 'right',
    color: colors.textMuted,
    fontSize: 10,
  },
  pttHoldBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.accent,
    borderRadius: 22,
    paddingHorizontal: 12,
    height: 44,
  },
  pttHoldBtnRecording: {
    backgroundColor: colors.danger,
  },
  pttHoldBtnText: {
    color: colors.onAccent,
    fontSize: 12,
    fontWeight: '800',
  },
});
