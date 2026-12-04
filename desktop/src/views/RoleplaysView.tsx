import {
  ArrowLeft,
  Award,
  Eye,
  EyeOff,
  HelpCircle,
  Languages,
  Loader2,
  Mic,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  PersistedRoleplayMessage,
  SavedRoleplaySession,
} from '../../../src/db/repositories/roleplaySessionRepo';
import type {
  VocabHighlightItem,
  WordCorrectionItem,
} from '../../../src/domain/interactiveText';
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
import type { TutorEmotion } from '../../../src/domain/types';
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
  corrections: TutorCorrection[];
  explanation?: ExplainAnswerResponse;
}

interface RoleplaysViewProps {
  bootstrap: DesktopBootstrapState;
  onBootstrapChange: (next: DesktopBootstrapState) => void;
  onOpenSetup: () => void;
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
}: RoleplaysViewProps) {
  const { profile, envStatus } = bootstrap;
  const [selectedCategory, setSelectedCategory] = useState<
    'ALL' | RoleplayCategory
  >('ALL');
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
  const [isRecording, setIsRecording] = useState(false);
  const [recStatus, setRecStatus] = useState<DesktopRecordingStatus>({
    durationMs: 0,
    level: 0,
  });
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const audioFirst = profile.audio_first_mode;

  useEffect(() => {
    let active = true;
    void window.tutorApi
      .listRoleplaySessions()
      .then((rows) => {
        if (!active) return;
        const next: Record<string, SavedRoleplaySession> = {};
        for (const r of rows) {
          next[r.scenarioId] = r;
        }
        setSavedSessions(next);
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

      const botMsg: RoleplayMessage = {
        id: makeUid('rp-bot'),
        role: 'bot',
        textEn: res.response.bot_reply_en,
        textEsHint: res.response.bot_reply_es_hint,
        mood: res.response.character_mood,
        revealedText: !audioFirst,
        revealedTranslation: false,
        vocabHighlights: res.response.vocab_highlights,
        corrections: res.response.corrections,
      };

      const userTurnMsg: RoleplayMessage = {
        ...optimisticMsg,
        textEn: res.finalUserText,
        wordCorrections: res.response.word_corrections,
        corrections: res.response.corrections,
      };
      const priorMsgsSnapshot = messages;
      const nextMessages: RoleplayMessage[] = [...priorMsgsSnapshot, userTurnMsg, botMsg];
      setMessages(nextMessages);

      const nextTurnNumber = Math.min(scenario.maxTurns, turnNumber + 1);
      const nextProgressPct = res.response.mission_progress;
      const nextXpAwardedTotal =
        res.xpAwarded > 0 ? xpAwardedTotal + res.xpAwarded : xpAwardedTotal;
      const nextCompleted = Boolean(
        res.response.mission_completed || completedFeedback
      );
      const nextCompletedFeedback = res.response.mission_completed
        ? res.response.completion_feedback_es ??
          `¡Genial! Completaste "${scenario.titleEs}" con ${scenario.character.name}.`
        : completedFeedback;

      setProgressPct(nextProgressPct);
      setTurnNumber(nextTurnNumber);
      if (res.xpAwarded > 0) {
        setXpAwardedTotal(nextXpAwardedTotal);
      }
      if (res.response.mission_completed && nextCompletedFeedback) {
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

  const handleStartRec = async () => {
    if (busyAction !== null || isRecording) return;
    setErrorBanner(null);
    setRecStatus({ durationMs: 0, level: 0 });
    await stopTutorSpeech();
    try {
      await recorderRef.current.startRecording({
        onStatus: setRecStatus,
        onMaxDurationReached: () => void handleStopRec(),
      });
      setIsRecording(true);
    } catch (err) {
      setIsRecording(false);
      setErrorBanner(
        err instanceof Error ? err.message : 'No se pudo acceder al micrófono.'
      );
    }
  };

  const handleStopRec = async () => {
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
    const visible =
      selectedCategory === 'ALL'
        ? ROLEPLAY_SCENARIOS
        : ROLEPLAY_SCENARIOS.filter((s) => s.category === selectedCategory);

    return (
      <div className="view-scroll stack-md">
        <div className="row-between">
          <div>
            <h2>Roleplays con IA</h2>
            <div className="muted small">
              Escenarios cotidianos con personajes con personalidad, humor y voz
              propia. Pasa el cursor sobre palabras en <strong>negrita</strong>{' '}
              o errores para ver detalles.
            </div>
          </div>
          {!envStatus.configured ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={onOpenSetup}
            >
              Configurar clave Gemini
            </button>
          ) : null}
        </div>

        <div className="chips-row">
          <button
            type="button"
            className={`filter-pill ${selectedCategory === 'ALL' ? 'active' : ''}`}
            onClick={() => setSelectedCategory('ALL')}
          >
            Todos ({ROLEPLAY_SCENARIOS.length})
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
          {visible.map((sc) => {
            const saved = savedSessions[sc.id];
            const hasSaved = Boolean(saved && saved.messages.length > 0);
            return (
              <div key={sc.id} className="roleplay-card">
                <div className="row gap-sm" style={{ alignItems: 'flex-start' }}>
                  <RoleplayCharacterIcon character={sc.character} size={52} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="row-between gap-xs">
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
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ marginTop: 'auto' }}
                    onClick={() => void handleStartScenario(sc)}
                  >
                    <Sparkles size={14} /> Empezar +{sc.xpReward} XP
                  </button>
                )}
              </div>
            );
          })}
        </div>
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
                    </div>
                  ) : null}
                </div>
              </div>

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

              {isBot && msg.corrections.length > 0 ? (
                <FeedbackCard
                  corrections={msg.corrections}
                  pronunciationTip={null}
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

      <footer className="tutor-footer">
        {isRecording ? (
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
                onClick={() => {
                  void recorderRef.current.cancelRecording();
                  setIsRecording(false);
                }}
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <div className="input-row">
            <button
              type="button"
              className="btn btn-mic-hero"
              disabled={busyAction !== null}
              onClick={() => void handleStartRec()}
            >
              <Mic size={16} /> Hablar
            </button>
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
          </div>
        )}
      </footer>
    </div>
  );
}
