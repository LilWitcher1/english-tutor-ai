import { Mic, Send, Square, Volume2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LEARNING_GOAL_OPTIONS } from '../../../src/domain/learningGoals';
import {
  createPlacementState,
  getNextWrittenQuestion,
  getSpeakingPromptsForLevel,
  PLACEMENT_SPEAKING_STEPS,
  PLACEMENT_TOTAL_STEPS,
  PLACEMENT_WRITTEN_STEPS,
  submitWrittenAnswer,
  type PlacementState,
} from '../../../src/domain/placementEngine';
import type { CEFRLevel, LearningGoal } from '../../../src/domain/types';
import {
  DesktopAudioRecorder,
  formatRecordingDuration,
  type DesktopRecordedClip,
  type DesktopRecordingStatus,
} from '../services/webAudioRecorder';
import {
  DEFAULT_GEMINI_TTS_VOICE,
  speakTutorText,
  stopTutorSpeech,
} from '../services/webTtsService';
import type { DesktopBootstrapState } from '../types/ipc';

interface PlacementViewProps {
  bootstrap: DesktopBootstrapState;
  onFinished: (nextBootstrap: DesktopBootstrapState) => void;
  onSkipToRoadmap?: () => void;
}

export function PlacementView({
  bootstrap,
  onFinished,
  onSkipToRoadmap,
}: PlacementViewProps) {
  const { profile } = bootstrap;
  const [selectedGoal, setSelectedGoal] = useState<LearningGoal>(
    profile.learning_goal
  );
  const [savingGoal, setSavingGoal] = useState(false);
  const [stage, setStage] = useState<'intro' | 'test' | 'evaluating' | 'result'>(
    'intro'
  );
  const [state, setState] = useState<PlacementState>(() => createPlacementState());
  const [speakingIdx, setSpeakingIdx] = useState(0);
  const [speakingDraft, setSpeakingDraft] = useState('');
  const [clip, setClip] = useState<DesktopRecordedClip | null>(null);
  const [submissions, setSubmissions] = useState<
    Array<{ prompt: string; textAnswer?: string; audio?: DesktopRecordedClip }>
  >([]);
  const [isRecording, setIsRecording] = useState(false);
  const [recStatus, setRecStatus] = useState<DesktopRecordingStatus>({
    durationMs: 0,
    level: 0,
  });
  const [errorText, setErrorText] = useState<string | null>(null);
  const [resultInfo, setResultInfo] = useState<{
    level: CEFRLevel;
    rationale: string;
    usedAi: boolean;
  } | null>(null);

  const recorderRef = useRef(new DesktopAudioRecorder());

  useEffect(() => {
    const rec = recorderRef.current;
    return () => {
      void rec.cancelRecording();
      void stopTutorSpeech();
    };
  }, []);

  const currentQuestion = useMemo(() => getNextWrittenQuestion(state), [state]);
  const speakingPrompts = useMemo(
    () => getSpeakingPromptsForLevel(state.provisionalLevel),
    [state.provisionalLevel]
  );

  const handleStartMic = async () => {
    setErrorText(null);
    setRecStatus({ durationMs: 0, level: 0 });
    try {
      await recorderRef.current.startRecording({
        onStatus: setRecStatus,
        onMaxDurationReached: () => void handleStopMic(),
      });
      setIsRecording(true);
    } catch (err) {
      setIsRecording(false);
      setErrorText(
        err instanceof Error ? err.message : 'No se pudo acceder al micrófono.'
      );
    }
  };

  const handleStopMic = async () => {
    try {
      const recorded = await recorderRef.current.stopRecording();
      setClip(recorded);
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : 'Error al detener grabación.'
      );
    } finally {
      setIsRecording(false);
    }
  };

  const handleAnswerWritten = (selectedIdx: number) => {
    if (!currentQuestion) return;
    const { nextState } = submitWrittenAnswer(
      state,
      currentQuestion.id,
      selectedIdx
    );
    setState(nextState);
  };

  const handleSubmitSpeakingStep = async () => {
    if (!clip && !speakingDraft.trim()) {
      setErrorText('Graba tu respuesta con el micrófono o escribe al menos una frase.');
      return;
    }
    setErrorText(null);

    const promptText = speakingPrompts[speakingIdx] ?? speakingPrompts[0];
    const nextSubs = [
      ...submissions,
      {
        prompt: promptText,
        ...(speakingDraft.trim() ? { textAnswer: speakingDraft.trim() } : {}),
        ...(clip ? { audio: clip } : {}),
      },
    ];
    setSubmissions(nextSubs);
    setSpeakingDraft('');
    setClip(null);

    if (speakingIdx + 1 < PLACEMENT_SPEAKING_STEPS) {
      setSpeakingIdx((i) => i + 1);
      return;
    }

    setStage('evaluating');
    try {
      const res = await window.tutorApi.evaluatePlacementSpeaking({
        placementState: state,
        promptsAndAnswers: nextSubs,
      });
      setResultInfo({
        level: res.finalLevel,
        rationale: res.rationale,
        usedAi: res.usedAi,
      });
      setStage('result');
      // Keep fresh bootstrap on continue
      setLatestBootstrap(res.bootstrap);
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : 'No se pudo evaluar el examen.'
      );
      setStage('test');
    }
  };

  const [latestBootstrap, setLatestBootstrap] =
    useState<DesktopBootstrapState | null>(null);

  const speakPrompt = (text: string) => {
    void speakTutorText(text, {
      rate: profile.speech_rate,
      language: profile.base_accent,
      engine: profile.tts_engine,
      geminiVoice: profile.gemini_tts_voice ?? DEFAULT_GEMINI_TTS_VOICE,
      localVoiceId: profile.tts_voice_id,
    });
  };

  const currentStepNum =
    state.phase === 'written'
      ? state.step + 1
      : PLACEMENT_WRITTEN_STEPS + speakingIdx + 1;

  return (
    <div className="setup-shell">
      <div className="setup-container">
        {stage === 'intro' ? (
          <div className="card stack-md">
            <div className="kicker">DIAGNÓSTICO ADAPTATIVO A0–C2</div>
            <h2>Examen rápido de nivel (10 pasos)</h2>
            <p className="muted">
              • 7 preguntas escritas adaptativas según tus aciertos y errores.
              <br />
              • 3 turnos hablados (o escritos) para evaluar pronunciación y fluidez.
              <br />
              • Desbloquea exactamente tu unidad inicial sin repetir temas que ya dominas.
            </p>

            <div className="stack-xs">
              <strong className="small">
                1. ¿Para qué quieres mejorar tu inglés principalmente?
              </strong>
              <div className="goal-grid">
                {LEARNING_GOAL_OPTIONS.map((opt) => {
                  const active = selectedGoal === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`goal-card ${active ? 'active' : ''}`}
                      onClick={() => setSelectedGoal(opt.id)}
                    >
                      <strong className="small">{opt.labelEs}</strong>
                      <span className="muted tiny">{opt.descriptionEs}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="row gap-sm">
              <button
                type="button"
                className="btn btn-primary"
                disabled={savingGoal}
                onClick={() => {
                  setSavingGoal(true);
                  void window.tutorApi
                    .updateProfile({ learning_goal: selectedGoal })
                    .catch(() => undefined)
                    .finally(() => {
                      setSavingGoal(false);
                      setStage('test');
                    });
                }}
              >
                {savingGoal ? 'Guardando...' : 'Comenzar examen'}
              </button>
              {onSkipToRoadmap ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={savingGoal}
                  onClick={() => {
                    void window.tutorApi
                      .updateProfile({ learning_goal: selectedGoal })
                      .catch(() => undefined);
                    onSkipToRoadmap();
                  }}
                >
                  Ver temario antes
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {stage === 'test' ? (
          <div className="card stack-md">
            <div className="row-between">
              <strong>
                Paso {Math.min(currentStepNum, PLACEMENT_TOTAL_STEPS)} de{' '}
                {PLACEMENT_TOTAL_STEPS}
              </strong>
              <span className="badge badge-info">
                Nivel provisional: {state.provisionalLevel}
              </span>
            </div>

            {state.phase === 'written' && currentQuestion ? (
              <div className="stack-md">
                <div className="muted tiny">
                  BLOQUE ESCRITO · {currentQuestion.level}
                </div>
                <h3>{currentQuestion.prompt}</h3>
                <div className="stack-sm">
                  {currentQuestion.options.map((opt, idx) => (
                    <button
                      key={`${currentQuestion.id}-${idx}`}
                      type="button"
                      className="option-btn"
                      onClick={() => handleAnswerWritten(idx)}
                    >
                      {String.fromCharCode(65 + idx)}. {opt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="stack-md">
                <div className="row-between">
                  <span className="muted tiny">
                    BLOQUE ORAL ({speakingIdx + 1}/{PLACEMENT_SPEAKING_STEPS})
                  </span>
                  <button
                    type="button"
                    className="btn-ghost-sm"
                    onClick={() =>
                      speakPrompt(speakingPrompts[speakingIdx] ?? '')
                    }
                  >
                    <Volume2 size={14} /> Escuchar pregunta
                  </button>
                </div>

                <h3>{speakingPrompts[speakingIdx]}</h3>

                <div className="row gap-sm">
                  {isRecording ? (
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={() => void handleStopMic()}
                    >
                      <Square size={15} /> Detener ({formatRecordingDuration(recStatus.durationMs)})
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => void handleStartMic()}
                    >
                      <Mic size={15} /> Grabar con micrófono del PC
                    </button>
                  )}

                  {clip ? (
                    <span className="badge badge-ok">
                      Audio listo ({(clip.durationMs / 1000).toFixed(1)}s)
                    </span>
                  ) : null}
                </div>

                <textarea
                  className="textarea"
                  rows={3}
                  value={speakingDraft}
                  onChange={(e) => setSpeakingDraft(e.target.value)}
                  placeholder="O escribe tu respuesta en inglés..."
                />

                {errorText ? (
                  <div className="banner-error">{errorText}</div>
                ) : null}

                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void handleSubmitSpeakingStep()}
                >
                  <Send size={15} />
                  {speakingIdx + 1 < PLACEMENT_SPEAKING_STEPS
                    ? 'Siguiente turno oral'
                    : 'Finalizar y calcular nivel'}
                </button>
              </div>
            )}
          </div>
        ) : null}

        {stage === 'evaluating' ? (
          <div className="card stack-sm" style={{ textAlign: 'center' }}>
            <h3>Evaluando nivel MCER...</h3>
            <p className="muted">
              Calculando unidad inicial exacta y actualizando SQLite local.
            </p>
          </div>
        ) : null}

        {stage === 'result' && resultInfo ? (
          <div className="card stack-md">
            <div className="kicker">DIAGNÓSTICO COMPLETADO</div>
            <h1>Nivel asignado: {resultInfo.level}</h1>
            <p className="small">{resultInfo.rationale}</p>
            <span className="badge badge-info">
              {resultInfo.usedAi
                ? 'Evaluación multimodal Gemini'
                : 'Evaluación adaptativa local'}
            </span>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onFinished(latestBootstrap ?? bootstrap)}
            >
              Entrar al Tutor de Voz →
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
