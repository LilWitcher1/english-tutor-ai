import {
  ArrowLeft,
  Award,
  Eye,
  EyeOff,
  HelpCircle,
  Languages,
  Loader2,
  Mic,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  PersistedRoleplayMessage,
  SavedRoleplaySession,
} from '../../../src/db/repositories/roleplaySessionRepo';
import {
  isUnintelligibleAudioResponse,
  NO_AUDIO_LABEL_ES,
  resolveCorrectedFullSentence,
} from '../../../src/domain/audioTurnHelpers';
import {
  CUSTOM_ROLEPLAY_TONES,
  validateCustomRoleplayDraft,
  type CustomRoleplayTone,
} from '../../../src/domain/customRoleplay';
import type {
  VocabHighlightItem,
  WordCorrectionItem,
} from '../../../src/domain/interactiveText';
import { rankRoleplayScenariosForGoal } from '../../../src/domain/learningGoals';
import {
  ROLEPLAY_CATEGORIES,
  ROLEPLAY_SCENARIOS,
  type RoleplayCategory,
  type RoleplayScenario,
} from '../../../src/domain/roleplayScenarios';
import type {
  ExplainAnswerResponse,
  TutorCorrection,
} from '../../../src/domain/tutorSchemas';
import {
  CEFR_LEVELS,
  type BaseAccent,
  type CEFRLevel,
  type TutorEmotion,
} from '../../../src/domain/types';
import { CorrectedSentencePracticeCard } from '../components/CorrectedSentencePracticeCard';
import { ExplainAnswerPanel } from '../components/ExplainAnswerPanel';
import { FeedbackCard } from '../components/FeedbackCard';
import {
  InteractiveBotText,
  InteractiveUserText,
} from '../components/InteractiveBubbleText';
import { RoleplayCharacterIcon } from '../components/RoleplayCharacterIcon';
import {
  DesktopAudioRecorder,
  formatRecordingDuration,
  type DesktopRecordedClip,
  type DesktopRecordingStatus,
} from '../services/webAudioRecorder';
import {
  ALLOWED_SPEECH_RATES,
  playRecordedAudioClip,
  speakTutorText,
  stopTutorSpeech,
} from '../services/webTtsService';
import type { DesktopBootstrapState } from '../types/ipc';

interface RoleplayMessage {
  id: string;
  role: 'bot' | 'user';
  textEn: string;
  textEsHint?: string;
  mood?: TutorEmotion;
  userAudio?: DesktopRecordedClip;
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

interface RoleplaysViewProps {
  bootstrap: DesktopBootstrapState;
  onBootstrapChange: (next: DesktopBootstrapState) => void;
  onOpenSetup: () => void;
  initialScenarioId?: string | null;
  onClearInitialScenario?: () => void;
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

export function RoleplaysView({
  bootstrap,
  onBootstrapChange,
  onOpenSetup,
  initialScenarioId,
  onClearInitialScenario,
}: RoleplaysViewProps) {
  const { profile, envStatus } = bootstrap;
  const [selectedCategory, setSelectedCategory] = useState<
    'ALL' | 'CUSTOM' | RoleplayCategory
  >('ALL');
  const [customScenarios, setCustomScenarios] = useState<RoleplayScenario[]>([]);
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [draftContext, setDraftContext] = useState('');
  const [draftGoal, setDraftGoal] = useState('');
  const [draftInterlocutor, setDraftInterlocutor] = useState('');
  const [draftCefr, setDraftCefr] = useState<CEFRLevel>(profile.cefr_level);
  const [draftAccent, setDraftAccent] = useState<BaseAccent>(profile.base_accent);
  const [draftTone, setDraftTone] = useState<CustomRoleplayTone>('cotidiano');
  const [draftCategory, setDraftCategory] = useState<RoleplayCategory>('Cotidiano');
  const [creatingScenario, setCreatingScenario] = useState(false);
  const [creatorError, setCreatorError] = useState<string | null>(null);

  const [activeScenario, setActiveScenario] = useState<RoleplayScenario | null>(
    null
  );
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

  const recorderRef = useRef(new DesktopAudioRecorder());
  const holdPressedRef = useRef(false);
  const [captureMode, setCaptureMode] = useState<'tap' | 'hold'>('hold');
  const [oneShotTapRec, setOneShotTapRec] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recStatus, setRecStatus] = useState<DesktopRecordingStatus>({
    durationMs: 0,
    level: 0,
  });
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const audioFirst = profile.audio_first_mode;

  useEffect(() => {
    let active = true;
    void Promise.all([
      window.tutorApi.listRoleplaySessions(),
      window.tutorApi.listCustomRoleplays(),
    ])
      .then(([rows, customs]) => {
        if (!active) return;
        const next: Record<string, SavedRoleplaySession> = {};
        for (const r of rows) {
          next[r.scenarioId] = r;
        }
        setSavedSessions(next);
        setCustomScenarios(customs);
      })
      .catch(() => {
        // Non-fatal if DB isn't ready yet
      });
    return () => {
      active = false;
    };
  }, [bootstrap.profile.updated_at]);

  const persistSession = async (params: {
    scenarioId: string;
    messages: RoleplayMessage[];
    turnNumber: number;
    progressPct: number;
    completed: boolean;
    completedFeedback: string | null;
    xpAwardedTotal: number;
  }) => {
    const cleanMessages = toPersistedMessages(params.messages);
    try {
      const saved = await window.tutorApi.saveRoleplaySession({
        scenarioId: params.scenarioId,
        messages: cleanMessages,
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
      // Persistence failure shouldn't block the conversation
    }
  };

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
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
    if (!clean) return;
    if (msgId && playingId === msgId) {
      void stopTutorSpeech();
      setPlayingId(null);
      setLoadingTtsId(null);
      return;
    }

    if (msgId) setLoadingTtsId(msgId);
    const useGeminiVoice = profile.tts_engine === 'gemini_tts';
    void speakTutorText(clean, {
      rate: profile.speech_rate,
      language: scenario.character.accent,
      engine: profile.tts_engine,
      geminiVoice: scenario.character.geminiVoice,
      localVoiceId: useGeminiVoice
        ? profile.tts_voice_id
        : scenario.character.kokoroVoiceId,
      preferredGender: scenario.character.gender,
      pitch: scenario.character.pitch,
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
    if (!clean) return;
    setLoadingTtsId(null);
    setPlayingId(null);
    void speakTutorText(clean, {
      rate: profile.speech_rate,
      language: scenario.character.accent,
      engine: 'local_speech',
      localVoiceId: scenario.character.kokoroVoiceId,
      preferredGender: scenario.character.gender,
      pitch: scenario.character.pitch,
    });
  };

  const handleStartScenario = async (scenario: RoleplayScenario) => {
    if (!envStatus.configured) {
      onOpenSetup();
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
      const res = await window.tutorApi.startScenarioRoleplay(scenario.id);
      const botMsg: RoleplayMessage = {
        id: makeUid('rp-bot'),
        role: 'bot',
        textEn: res.response.bot_reply_en,
        textEsHint: res.response.bot_reply_es_hint,
        mood: res.response.character_mood,
        revealedText: !audioFirst,
        revealedTranslation: false,
        vocabHighlights: res.response.vocab_highlights,
        corrections: [],
      };
      setMessages([botMsg]);
      setProgressPct(res.response.mission_progress);
      onBootstrapChange(res.bootstrap);
      await persistSession({
        scenarioId: scenario.id,
        messages: [botMsg],
        turnNumber: 1,
        progressPct: res.response.mission_progress,
        completed: false,
        completedFeedback: null,
        xpAwardedTotal: 0,
      });
      speakForScenario(scenario, res.response.bot_reply_en, botMsg.id);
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
    try {
      await window.tutorApi.deleteRoleplaySession(scenario.id);
    } catch {
      // Non-fatal
    }
    setSavedSessions((prev) => {
      const next = { ...prev };
      delete next[scenario.id];
      return next;
    });
    await handleStartScenario(scenario);
  };

  const handleSendTurn = async (audioClip?: DesktopRecordedClip) => {
    if (!activeScenario || busyAction !== null) return;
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
      const res = await window.tutorApi.sendScenarioRoleplayTurn({
        scenarioId: scenario.id,
        history: priorHistory,
        turnNumber,
        ...(trimmed ? { text: trimmed } : {}),
        ...(audioClip ? { audio: audioClip } : {}),
        awardXp: xpAwardedTotal === 0,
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

      const correctedFullSentenceEn = resolveCorrectedFullSentence({
        sentAudio: Boolean(audioClip),
        isUnintelligible,
        userText: resolvedUserText,
        correctedFullSentenceEn: res.response.corrected_full_sentence_en,
        hasErrors: res.response.has_errors,
        corrections: res.response.corrections,
        wordCorrections: res.response.word_corrections,
        pronunciationTip: res.response.pronunciation_tip,
      });

      const isPause = Boolean(res.response.is_coaching_pause) || isUnintelligible;
      const botMsg: RoleplayMessage = {
        id: makeUid('rp-bot'),
        role: 'bot',
        textEn: res.response.bot_reply_en,
        textEsHint: res.response.bot_reply_es_hint,
        mood: isUnintelligible ? 'encouraging' : res.response.character_mood,
        revealedText: !audioFirst || isPause,
        revealedTranslation: isPause && !isUnintelligible,
        vocabHighlights: res.response.vocab_highlights,
        corrections: isUnintelligible ? [] : res.response.corrections,
        pronunciationTip: isUnintelligible ? null : res.response.pronunciation_tip ?? null,
        isCoachingPause: Boolean(res.response.is_coaching_pause),
      };

      const userTurnMsg: RoleplayMessage = {
        ...optimisticMsg,
        textEn: resolvedUserText,
        wordCorrections: isUnintelligible ? [] : res.response.word_corrections,
        corrections: isUnintelligible ? [] : res.response.corrections,
        correctedFullSentenceEn,
        isUnintelligibleAudio: isUnintelligible,
      };
      const priorMsgsSnapshot = messages;
      const nextMessages: RoleplayMessage[] = [...priorMsgsSnapshot, userTurnMsg, botMsg];
      setMessages(nextMessages);

      if (isUnintelligible) {
        onBootstrapChange(res.bootstrap);
        setErrorBanner(
          'No se detectó voz en el audio. Graba de nuevo hablando cerca del micrófono.'
        );
        speakForScenario(scenario, res.response.bot_reply_en, botMsg.id);
        return;
      }

      const nextTurnNumber = isPause
        ? turnNumber
        : Math.min(scenario.maxTurns, turnNumber + 1);
      const nextProgressPct = isPause
        ? progressPct
        : Math.max(progressPct, res.response.mission_progress);
      const nextXpAwardedTotal =
        res.xpAwarded > 0 ? xpAwardedTotal + res.xpAwarded : xpAwardedTotal;
      const nextCompleted = Boolean(
        (!isPause && res.response.mission_completed) || completedFeedback
      );
      const nextCompletedFeedback =
        !isPause && res.response.mission_completed
          ? res.response.completion_feedback_es ??
            `¡Genial! Completaste "${scenario.titleEs}" con ${scenario.character.name}.`
          : completedFeedback;

      setProgressPct(nextProgressPct);
      setTurnNumber(nextTurnNumber);
      if (res.xpAwarded > 0) {
        setXpAwardedTotal(nextXpAwardedTotal);
      }
      if (!isPause && res.response.mission_completed && nextCompletedFeedback) {
        setCompletedFeedback(nextCompletedFeedback);
      }
      onBootstrapChange(res.bootstrap);
      await persistSession({
        scenarioId: scenario.id,
        messages: nextMessages,
        turnNumber: nextTurnNumber,
        progressPct: nextProgressPct,
        completed: nextCompleted,
        completedFeedback: nextCompletedFeedback,
        xpAwardedTotal: nextXpAwardedTotal,
      });
      speakForScenario(scenario, res.response.bot_reply_en, botMsg.id);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      if (!audioClip && trimmed) setInputText(trimmed);
      setErrorBanner(
        err instanceof Error ? err.message : 'Error al enviar tu respuesta.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleExplainAnswer = async (msgIndex: number) => {
    if (!activeScenario || busyAction !== null) return;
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
      const res = await window.tutorApi.explainUserAnswer({
        userMessageEn: msg.textEn,
        previousBotMessageEn: prevBot?.textEn,
        contextLabel: `Roleplay "${activeScenario.titleEs}" con ${activeScenario.character.name}`,
        existingCorrections: msg.corrections,
      });
      const nextMessages = messages.map((m) =>
        m.id === msg.id
          ? { ...m, explanation: res.data, revealedTranslation: true }
          : m
      );
      setMessages(nextMessages);
      onBootstrapChange(res.bootstrap);
      await persistSession({
        scenarioId: activeScenario.id,
        messages: nextMessages,
        turnNumber,
        progressPct,
        completed: Boolean(completedFeedback),
        completedFeedback,
        xpAwardedTotal,
      });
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

  const handleStartRec = async (options?: { oneShotTap?: boolean }) => {
    if (busyAction !== null || isRecording) return;
    setErrorBanner(null);
    setRecStatus({ durationMs: 0, level: 0 });
    const useOneShot = Boolean(options?.oneShotTap);
    setOneShotTapRec(useOneShot);
    await stopTutorSpeech();
    try {
      await recorderRef.current.startRecording({
        onStatus: setRecStatus,
        onMaxDurationReached: () => void handleStopRec(),
      });
      if (captureMode === 'hold' && !useOneShot && !holdPressedRef.current) {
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
        err instanceof Error ? err.message : 'No se pudo acceder al micrófono.'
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

  useEffect(() => {
    if (!initialScenarioId) return;
    const all = [...customScenarios, ...ROLEPLAY_SCENARIOS];
    const target = all.find((s) => s.id === initialScenarioId);
    if (!target) return;
    onClearInitialScenario?.();
    const saved = savedSessions[target.id];
    if (saved && saved.messages.length > 0) {
      handleContinueScenario(target);
    } else {
      void handleStartScenario(target);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialScenarioId, customScenarios.length]);

  const handleCreateCustomScenario = async () => {
    if (!envStatus.configured) {
      setCreatorError(
        'Falta una clave Gemini configurada para crear escenarios con IA.'
      );
      return;
    }
    const check = validateCustomRoleplayDraft(
      {
        contextEs: draftContext,
        userGoalEs: draftGoal,
        interlocutorEs: draftInterlocutor,
        cefrHint: draftCefr,
        accent: draftAccent,
        tone: draftTone,
        category: draftCategory,
      },
      profile.cefr_level,
      profile.base_accent
    );
    if (!check.valid) {
      setCreatorError(check.errorEs);
      return;
    }
    setCreatingScenario(true);
    setCreatorError(null);
    try {
      const res = await window.tutorApi.createCustomRoleplay(check.normalized);
      setCustomScenarios((prev) => [res.scenario, ...prev]);
      onBootstrapChange(res.bootstrap);
      setCreatorOpen(false);
      setDraftContext('');
      setDraftGoal('');
      setDraftInterlocutor('');
      await handleStartScenario(res.scenario);
    } catch (err) {
      setCreatorError(
        err instanceof Error
          ? err.message
          : 'No se pudo crear el escenario con Gemini. Tus datos siguen aquí para reintentar.'
      );
    } finally {
      setCreatingScenario(false);
    }
  };

  const handleDeleteCustom = async (scenarioId: string) => {
    const next = await window.tutorApi.deleteCustomRoleplay(scenarioId);
    setCustomScenarios((prev) => prev.filter((c) => c.id !== scenarioId));
    setSavedSessions((prev) => {
      const copy = { ...prev };
      delete copy[scenarioId];
      return copy;
    });
    onBootstrapChange(next);
  };

  const handleRateChange = async (rate: number) => {
    const next = await window.tutorApi.updateProfile({ speech_rate: rate });
    onBootstrapChange(next);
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
      await playRecordedAudioClip(msg.userAudio, {
        rate: 1.0,
        onDone: () => setPlayingId(null),
        onError: () => setPlayingId(null),
      });
    } catch {
      setPlayingId(null);
    }
  };

  if (!activeScenario) {
    const allScenarios = [...customScenarios, ...ROLEPLAY_SCENARIOS];
    const ranked = rankRoleplayScenariosForGoal(
      allScenarios,
      profile.learning_goal,
      profile.cefr_level
    );
    const visible = ranked.filter(({ scenario }) => {
      if (selectedCategory === 'CUSTOM') return Boolean(scenario.isCustom);
      if (selectedCategory === 'ALL') return true;
      return scenario.category === selectedCategory;
    });

    return (
      <div className="view-scroll stack-md">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2>Roleplays con IA</h2>
            <div className="muted small">
              Ordenados según tu objetivo y nivel ({profile.cefr_level}). Pasa
              el cursor sobre palabras en <strong>negrita</strong> o errores para
              ver detalles.
            </div>
          </div>
          <div className="row gap-sm">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setCreatorError(null);
                setCreatorOpen(true);
              }}
            >
              <Plus size={15} /> Crear roleplay propio
            </button>
            {!envStatus.configured ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onOpenSetup}
              >
                Configurar clave Gemini
              </button>
            ) : null}
          </div>
        </div>

        <div className="chips-row">
          <button
            type="button"
            className={`filter-pill ${selectedCategory === 'ALL' ? 'active' : ''}`}
            onClick={() => setSelectedCategory('ALL')}
          >
            Todos ({allScenarios.length})
          </button>
          <button
            type="button"
            className={`filter-pill ${selectedCategory === 'CUSTOM' ? 'active' : ''}`}
            onClick={() => setSelectedCategory('CUSTOM')}
          >
            Mis roleplays ({customScenarios.length})
          </button>
          {ROLEPLAY_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`filter-pill ${selectedCategory === cat ? 'active' : ''}`}
              onClick={() => setSelectedCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="roleplay-grid">
          {visible.map(({ scenario: sc, recommendedForGoal, matchReasonEs }) => {
            const saved = savedSessions[sc.id];
            const hasSaved = Boolean(saved && saved.messages.length > 0);
            return (
              <div key={sc.id} className="roleplay-card">
                <div className="row gap-sm" style={{ alignItems: 'flex-start' }}>
                  <RoleplayCharacterIcon character={sc.character} size={52} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="row-between gap-xs" style={{ flexWrap: 'wrap' }}>
                      <span className="badge badge-info">
                        {sc.cefrHint} · {sc.character.accent}
                      </span>
                      {hasSaved && saved ? (
                        saved.completed ? (
                          <span className="badge badge-ok">Completado</span>
                        ) : (
                          <span className="badge badge-warn">
                            En curso · {saved.progressPct}%
                          </span>
                        )
                      ) : (
                        <span className="badge badge-warn">
                          +{sc.xpReward} XP
                        </span>
                      )}
                    </div>
                    {recommendedForGoal || sc.isCustom ? (
                      <div style={{ marginTop: 4 }}>
                        <span className="badge badge-ok">
                          {matchReasonEs ?? 'Recomendado'}
                        </span>
                      </div>
                    ) : null}
                    <div className="small" style={{ marginTop: 6 }}>
                      <strong>{sc.titleEs}</strong>
                    </div>
                    <div className="tiny muted">
                      {sc.character.name} · {sc.character.roleTitleEs}
                    </div>
                  </div>
                </div>

                <div className="tiny" style={{ color: 'var(--text-neutral)' }}>
                  {sc.subtitleEs}
                </div>

                <div className="tiny muted">{sc.character.humorStyleEs}</div>

                {hasSaved && saved ? (
                  <>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{
                          width: `${saved.progressPct}%`,
                          background: saved.completed
                            ? 'var(--success)'
                            : 'var(--accent)',
                        }}
                      />
                    </div>
                    <div className="row gap-xs" style={{ marginTop: 'auto' }}>
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ flex: 1 }}
                        onClick={() => handleContinueScenario(sc)}
                      >
                        <Sparkles size={14} />
                        {saved.completed ? 'Ver chat' : 'Continuar'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={busyAction !== null}
                        title="Reiniciar el chat desde el principio"
                        onClick={() => void handleRepasarScenario(sc)}
                      >
                        <RotateCcw size={14} /> Repasar
                      </button>
                      {sc.isCustom ? (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          title="Eliminar escenario propio"
                          onClick={() => void handleDeleteCustom(sc.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <div className="row gap-xs" style={{ marginTop: 'auto' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ flex: 1 }}
                      onClick={() => void handleStartScenario(sc)}
                    >
                      <Sparkles size={14} /> Empezar +{sc.xpReward} XP
                    </button>
                    {sc.isCustom ? (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        title="Eliminar escenario propio"
                        onClick={() => void handleDeleteCustom(sc.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    ) : null}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {creatorOpen ? (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Crear roleplay propio"
          >
            <div className="modal-card stack-md">
              <div className="row-between">
                <div>
                  <div className="kicker">ESCENARIO PERSONALIZADO CON IA</div>
                  <h3>Crear roleplay propio</h3>
                </div>
                <button
                  type="button"
                  className="btn-ghost-sm"
                  onClick={() => setCreatorOpen(false)}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="stack-xs">
                <label className="small">
                  <strong>Contexto o situación *</strong>
                </label>
                <input
                  className="input"
                  value={draftContext}
                  onChange={(e) => setDraftContext(e.target.value)}
                  placeholder="Ej: Devolución de unas zapatillas sin ticket en una tienda de Londres"
                  disabled={creatingScenario}
                />
              </div>

              <div className="stack-xs">
                <label className="small">
                  <strong>Tu objetivo en inglés *</strong>
                </label>
                <input
                  className="input"
                  value={draftGoal}
                  onChange={(e) => setDraftGoal(e.target.value)}
                  placeholder="Ej: Explicar el problema con cortesía y conseguir un vale o cambio"
                  disabled={creatingScenario}
                />
              </div>

              <div className="stack-xs">
                <label className="small">
                  <strong>Tipo de interlocutor *</strong>
                </label>
                <input
                  className="input"
                  value={draftInterlocutor}
                  onChange={(e) => setDraftInterlocutor(e.target.value)}
                  placeholder="Ej: Encargado/a amable pero estricto con las normas"
                  disabled={creatingScenario}
                />
              </div>

              <div className="stack-xs">
                <span className="tiny muted">Nivel sugerido, acento, categoría y tono:</span>
                <div className="chips-row">
                  {CEFR_LEVELS.map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      className={`filter-pill ${draftCefr === lvl ? 'active' : ''}`}
                      onClick={() => setDraftCefr(lvl)}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
                <div className="chips-row">
                  {(['en-US', 'en-GB'] as BaseAccent[]).map((acc) => (
                    <button
                      key={acc}
                      type="button"
                      className={`filter-pill ${draftAccent === acc ? 'active' : ''}`}
                      onClick={() => setDraftAccent(acc)}
                    >
                      {acc === 'en-GB' ? 'Británico (en-GB)' : 'Americano (en-US)'}
                    </button>
                  ))}
                  {ROLEPLAY_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`filter-pill ${draftCategory === cat ? 'active' : ''}`}
                      onClick={() => setDraftCategory(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <div className="chips-row">
                  {CUSTOM_ROLEPLAY_TONES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={`filter-pill ${draftTone === t ? 'active' : ''}`}
                      onClick={() => setDraftTone(t)}
                    >
                      Tono: {t}
                    </button>
                  ))}
                </div>
              </div>

              {creatorError ? (
                <div className="banner-error">{creatorError}</div>
              ) : null}

              <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={creatingScenario}
                  onClick={() => setCreatorOpen(false)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={creatingScenario}
                  onClick={() => void handleCreateCustomScenario()}
                >
                  {creatingScenario ? (
                    <>
                      <Loader2 className="spin" size={14} /> Preparando con Gemini...
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} /> Generar y empezar
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  const glossary = activeScenario.keyVocab.map((v) => ({
    phrase: v.word,
    translationEs: v.translationEs,
  }));

  return (
    <div className="tutor-center">
      <header className="tutor-header">
        <div className="header-main-row">
          <div className="header-title-group">
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => {
                void stopTutorSpeech();
                setActiveScenario(null);
              }}
            >
              <ArrowLeft size={14} /> Escenarios
            </button>
            <RoleplayCharacterIcon
              character={activeScenario.character}
              size={34}
              mood={
                [...messages].reverse().find((m) => m.role === 'bot')?.mood ??
                'happy'
              }
            />
            <span className="badge badge-info">{activeScenario.cefrHint}</span>
            <strong className="header-unit-title">
              {activeScenario.character.name} · {activeScenario.titleEs}
            </strong>
            <span className="badge badge-warn">
              Turno {Math.min(turnNumber, activeScenario.maxTurns)}/
              {activeScenario.maxTurns} · {progressPct}%
            </span>
          </div>

          <div className="header-actions-group">
            {ALLOWED_SPEECH_RATES.map((rate) => (
              <button
                key={rate}
                type="button"
                className={`btn-ghost-sm ${
                  Math.abs(profile.speech_rate - rate) < 0.03 ? 'active' : ''
                }`}
                onClick={() => void handleRateChange(rate)}
              >
                {rate}x
              </button>
            ))}
            <button
              type="button"
              className="btn-ghost-sm"
              disabled={busyAction !== null}
              onClick={() => void handleRepasarScenario(activeScenario)}
            >
              <RotateCcw size={13} /> Reiniciar
            </button>
          </div>
        </div>

        <div className="progress-track" style={{ marginTop: 8 }}>
          <div
            className="progress-fill"
            style={{
              width: `${progressPct}%`,
              background: completedFeedback ? 'var(--success)' : 'var(--accent)',
            }}
          />
        </div>
      </header>

      <div className="rp-goal-bar">
        <span className="tiny">
          <strong>Tu misión:</strong> {activeScenario.userGoalEs}
        </span>
        <span className="tiny muted">
          Pasa el cursor sobre <strong>negrita</strong> (traducción) o{' '}
          <span style={{ color: 'var(--warning)' }}>errores</span> (corrección)
        </span>
      </div>

      <div ref={scrollRef} className="chat-scroll stack-md">
        {messages.length === 0 && busyAction === 'start' ? (
          <div className="card row gap-sm">
            <Loader2 className="spin" size={18} color="var(--accent-text)" />
            <span className="small">
              Preparando escena con {activeScenario.character.name}...
            </span>
          </div>
        ) : null}

        {messages.map((msg, idx) => {
          const isBot = msg.role === 'bot';
          const ttsKey = `${msg.id}:tts`;
          return (
            <div key={msg.id} className="stack-xs">
              <div className={`rp-msg-row ${isBot ? 'rp-bot-row' : 'rp-user-row'}`}>
                {/* Character icon ONLY on bot bubbles, never on user bubbles */}
                {isBot ? (
                  <RoleplayCharacterIcon
                    character={activeScenario.character}
                    size={40}
                    mood={msg.mood ?? 'happy'}
                  />
                ) : null}

                <div
                  className={`bubble ${isBot ? 'bubble-tutor' : 'bubble-user'}`}
                >
                  {isBot && msg.isCoachingPause ? (
                    <div style={{ marginBottom: 6 }}>
                      <span className="badge badge-info">Modo tutor · Pausa del rol</span>
                    </div>
                  ) : null}
                  {isBot ? (
                    audioFirst && !msg.revealedText ? (
                      <div className="muted small">
                        Modo Oído primero: escucha a {activeScenario.character.name} antes de ver el texto.
                      </div>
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
                    <div className="translation-box">{msg.textEsHint}</div>
                  ) : null}

                  {isBot ? (
                    <div className="row gap-xs" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn-ghost-sm"
                        onClick={() =>
                          speakForScenario(activeScenario, msg.textEn, msg.id)
                        }
                      >
                        {loadingTtsId === msg.id ? (
                          <Loader2 className="spin" size={13} />
                        ) : playingId === msg.id ? (
                          <Square size={13} />
                        ) : (
                          <Volume2 size={13} />
                        )}
                        {playingId === msg.id ? 'Detener' : 'Escuchar'}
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
                        {msg.revealedText ? 'Ocultar' : 'Ver texto'}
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
                  ) : !msg.textEn.startsWith('🎤 Analizando audio') ? (
                    <div className="row gap-xs" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                      {msg.userAudio ? (
                        <button
                          type="button"
                          className="btn-ghost-sm"
                          style={{
                            borderColor: 'var(--success)',
                            color: 'var(--success)',
                          }}
                          onClick={() => void handlePlayUserClip(msg)}
                        >
                          {playingId === `${msg.id}:self` ? (
                            <Square size={13} />
                          ) : (
                            <Mic size={13} />
                          )}
                          {playingId === `${msg.id}:self` ? 'Detener' : 'Mi voz'}
                        </button>
                      ) : null}

                      {!msg.isUnintelligibleAudio ? (
                        <>
                          <button
                            type="button"
                            className="btn-ghost-sm"
                            onClick={() =>
                              speakForScenario(activeScenario, msg.textEn, ttsKey)
                            }
                          >
                            <Volume2 size={13} />
                            {playingId === ttsKey ? 'Detener' : 'Escuchar ejemplo'}
                          </button>

                          <button
                            type="button"
                            className="btn-ghost-sm"
                            disabled={busyAction === `explain:${msg.id}`}
                            onClick={() => void handleExplainAnswer(idx)}
                          >
                            {busyAction === `explain:${msg.id}` ? (
                              <Loader2 className="spin" size={13} />
                            ) : (
                              <HelpCircle size={13} />
                            )}
                            {msg.explanation
                              ? msg.revealedTranslation
                                ? 'Ocultar explicación'
                                : 'Ver explicación'
                              : 'Explicar mi respuesta'}
                          </button>
                        </>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>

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
                  onPracticeVoice={() => void handleStartRec({ oneShotTap: true })}
                />
              ) : null}

              {!isBot && msg.explanation && msg.revealedTranslation ? (
                <div style={{ alignSelf: 'flex-end', maxWidth: '82%' }}>
                  <ExplainAnswerPanel
                    explanation={msg.explanation}
                    onSpeakNatural={(txt) => speakForScenario(activeScenario, txt)}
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
                </div>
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
            </div>
          );
        })}

        {completedFeedback ? (
          <div className="banner-ok stack-xs">
            <div className="row gap-xs">
              <Award size={16} />
              <strong>
                ¡Roleplay completado!{' '}
                {xpAwardedTotal > 0 ? `+${xpAwardedTotal} XP` : ''}
              </strong>
            </div>
            <div className="small">{completedFeedback}</div>
            <div className="row gap-sm" style={{ marginTop: 4 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleRepasarScenario(activeScenario)}
              >
                <RotateCcw size={14} /> Repetir escena
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  void stopTutorSpeech();
                  setActiveScenario(null);
                }}
              >
                Elegir otro personaje
              </button>
            </div>
          </div>
        ) : null}

        {errorBanner ? <div className="banner-error">{errorBanner}</div> : null}
      </div>

      <footer className="tutor-footer stack-xs">
        <div className="row gap-sm" style={{ flexWrap: 'wrap' }}>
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
          <span className="muted tiny">
            Micrófono apagado · Solo se envía audio a Gemini al enviarlo
          </span>
        </div>

        {isRecording && (captureMode === 'tap' || oneShotTapRec) ? (
          <div className="row-between recording-bar">
            <div className="row gap-sm">
              <span className="rec-dot" />
              <strong className="small">
                Grabando para {activeScenario.character.name}... (
                {formatRecordingDuration(recStatus.durationMs)})
              </strong>
            </div>
            <div className="row gap-xs">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleStopRec()}
              >
                <Send size={14} /> Enviar audio
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void handleCancelRec()}
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <div className="input-row">
            <input
              type="text"
              className="input"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendTurn();
                }
              }}
              placeholder={`Responde en inglés a ${activeScenario.character.name}...`}
              disabled={busyAction !== null}
            />
            <button
              type="button"
              className={`btn ${
                inputText.trim().length > 0 && busyAction === null
                  ? 'btn-send-active'
                  : 'btn-send-idle'
              }`}
              disabled={busyAction !== null || !inputText.trim()}
              onClick={() => void handleSendTurn()}
            >
              {busyAction === 'send' ? (
                <Loader2 className="spin" size={16} />
              ) : (
                <Send size={16} />
              )}
            </button>

            {captureMode === 'hold' && isRecording ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void handleCancelRec()}
              >
                Cancelar
              </button>
            ) : null}

            {captureMode === 'hold' ? (
              <button
                type="button"
                className={`btn ${isRecording ? 'btn-danger' : 'btn-mic-hero'}`}
                disabled={busyAction !== null}
                onPointerDown={(e) => {
                  if (busyAction !== null || isRecording) return;
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  holdPressedRef.current = true;
                  void handleStartRec();
                }}
                onPointerUp={() => {
                  holdPressedRef.current = false;
                  if (recorderRef.current.isRecording) {
                    void handleStopRec();
                  }
                }}
                onPointerCancel={() => {
                  holdPressedRef.current = false;
                  void handleCancelRec();
                }}
              >
                <Mic size={16} />
                {isRecording
                  ? `Grabando ${formatRecordingDuration(recStatus.durationMs)} · Suelta`
                  : 'Mantén pulsado'}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-mic-hero"
                disabled={busyAction !== null}
                onClick={() => void handleStartRec()}
              >
                <Mic size={16} /> Hablar
              </button>
            )}
          </div>
        )}
      </footer>
    </div>
  );
}
