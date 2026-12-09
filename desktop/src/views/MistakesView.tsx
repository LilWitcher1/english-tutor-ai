import {
  CheckCircle2,
  Loader2,
  Mic,
  Sparkles,
  Square,
  Volume2,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  isUnintelligibleAudioResponse,
  NO_AUDIO_LABEL_ES,
} from '../../../src/domain/audioTurnHelpers';
import type { PronunciationExercise } from '../../../src/domain/pronunciationEngine';
import type { ShadowingEvalResponse } from '../../../src/domain/tutorSchemas';
import type {
  MistakeCategory,
  MistakeRecord,
  PronunciationPracticeRecord,
} from '../../../src/domain/types';
import {
  DesktopAudioRecorder,
  formatRecordingDuration,
  type DesktopRecordedClip,
  type DesktopRecordingStatus,
} from '../services/webAudioRecorder';
import {
  playRecordedAudioClip,
  speakTutorText,
  stopTutorSpeech,
} from '../services/webTtsService';
import type { DesktopBootstrapState } from '../types/ipc';

interface MistakesViewProps {
  bootstrap: DesktopBootstrapState;
  onBootstrapChange: (next: DesktopBootstrapState) => void;
  initialMode?: 'pronunciation' | 'srs' | null;
  onClearInitialMode?: () => void;
  onStartDrill: (mistakeId: number) => void;
}

export function MistakesView({
  bootstrap,
  onBootstrapChange,
  initialMode,
  onClearInitialMode,
  onStartDrill,
}: MistakesViewProps) {
  const { profile, envStatus } = bootstrap;
  const [viewMode, setViewMode] = useState<'pronunciation' | 'srs'>(
    initialMode ?? 'pronunciation'
  );
  const [mistakes, setMistakes] = useState<MistakeRecord[]>([]);
  const [catFilter, setCatFilter] = useState<'all' | MistakeCategory>('all');
  const [statusFilter, setStatusFilter] = useState<
    'due' | 'active' | 'resolved' | 'all'
  >('active');

  // Pronunciation practice routine state
  const [exercises, setExercises] = useState<PronunciationExercise[]>([]);
  const [recentLogs, setRecentLogs] = useState<PronunciationPracticeRecord[]>(
    []
  );
  const [selectedExId, setSelectedExId] = useState<string | null>(null);
  const [recordedClip, setRecordedClip] = useState<DesktopRecordedClip | null>(
    null
  );
  const [isRecording, setIsRecording] = useState(false);
  const [recStatus, setRecStatus] = useState<DesktopRecordingStatus>({
    durationMs: 0,
    level: 0,
  });
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [aiEval, setAiEval] = useState<ShadowingEvalResponse | null>(null);
  const [attemptCount, setAttemptCount] = useState(0);
  const [busyPron, setBusyPron] = useState<null | 'eval' | 'save'>(null);
  const [pronStatusMsg, setPronStatusMsg] = useState<string | null>(null);
  const [pronErrorMsg, setPronErrorMsg] = useState<string | null>(null);

  const recorderRef = useRef(new DesktopAudioRecorder());
  const lastSavedClipKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (initialMode) {
      setViewMode(initialMode);
      onClearInitialMode?.();
    }
  }, [initialMode, onClearInitialMode]);

  const reloadData = useCallback(async () => {
    const [mList, pData] = await Promise.all([
      window.tutorApi.listMistakes(),
      window.tutorApi.listPronunciationData(),
    ]);
    setMistakes(mList);
    setExercises(pData.exercises);
    setRecentLogs(pData.recentLogs);
    setSelectedExId((prev) =>
      prev && pData.exercises.some((e) => e.id === prev)
        ? prev
        : pData.exercises[0]?.id ?? null
    );
  }, []);

  useEffect(() => {
    void reloadData();
  }, [
    reloadData,
    bootstrap.mistakeCounts.total,
    bootstrap.mistakeCounts.active,
    bootstrap.profile.current_unit_id,
    bootstrap.profile.cefr_level,
  ]);

  useEffect(() => {
    const rec = recorderRef.current;
    return () => {
      void rec.cancelRecording();
      void stopTutorSpeech();
    };
  }, []);

  const activeExercise =
    exercises.find((e) => e.id === selectedExId) ?? exercises[0] ?? null;

  const resetAttempt = () => {
    setRecordedClip(null);
    setAiEval(null);
    setAttemptCount(0);
    lastSavedClipKeyRef.current = null;
    setPronStatusMsg(null);
    setPronErrorMsg(null);
  };

  const handleSelectExercise = (id: string) => {
    void stopTutorSpeech();
    setSelectedExId(id);
    resetAttempt();
  };

  const handleAdvanceExercise = () => {
    if (exercises.length <= 1) {
      resetAttempt();
      return;
    }
    const idx = exercises.findIndex((e) => e.id === activeExercise?.id);
    const next = exercises[(idx + 1) % exercises.length];
    if (next) {
      handleSelectExercise(next.id);
    }
  };

  const handleListenModel = (rate: number) => {
    if (!activeExercise) return;
    const key = `model-${rate}`;
    if (playingId === key) {
      void stopTutorSpeech();
      setPlayingId(null);
      return;
    }
    setPronErrorMsg(null);
    setPlayingId(key);
    void speakTutorText(activeExercise.targetText, {
      rate,
      language: profile.base_accent,
      engine: profile.tts_engine,
      geminiVoice: profile.gemini_tts_voice,
      localVoiceId: profile.tts_voice_id,
      onDone: () => setPlayingId(null),
      onError: () => setPlayingId(null),
    });
  };

  const handleStartRecord = async () => {
    if (isRecording || busyPron !== null) return;
    setPronErrorMsg(null);
    setPronStatusMsg(null);
    await stopTutorSpeech();
    setRecStatus({ durationMs: 0, level: 0 });
    try {
      await recorderRef.current.startRecording({
        onStatus: setRecStatus,
        onMaxDurationReached: () => void handleStopRecord(),
      });
      setIsRecording(true);
    } catch (err) {
      setIsRecording(false);
      setPronErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo acceder al micrófono.'
      );
    }
  };

  const evaluateClipWithAi = async (clip: DesktopRecordedClip) => {
    if (!activeExercise) return;
    if (!envStatus.configured) {
      setPronErrorMsg(
        'Configura tu clave gratuita de Gemini en Ajustes para que la IA decida si tu pronunciación quedó bien o debes repetirla.'
      );
      return;
    }
    const clipKey = `${activeExercise.id}:${clip.durationMs}:${clip.base64.slice(0, 24)}`;
    setBusyPron('eval');
    setPronErrorMsg(null);
    setPronStatusMsg(null);
    try {
      const res = await window.tutorApi.evaluatePronunciationAudio({
        unitId: activeExercise.unitId,
        targetText: activeExercise.targetText,
        patternFocusEs: `${activeExercise.patternLabelEs}: ${activeExercise.guideEs}`,
        audio: clip,
      });

      const isUnintelligible = isUnintelligibleAudioResponse({
        sentAudio: true,
        audioUnintelligible: res.data.audio_unintelligible,
        transcriptionUser: res.data.transcription_user,
      });
      const approved = !isUnintelligible && res.data.passed === true;

      setAttemptCount((c) => c + 1);
      setAiEval(res.data);

      if (isUnintelligible) {
        onBootstrapChange(res.bootstrap);
        setPronErrorMsg(
          '🔇 No hay audio detectado. Repite la grabación hablando cerca del micrófono.'
        );
        return;
      }

      if (lastSavedClipKeyRef.current !== clipKey) {
        lastSavedClipKeyRef.current = clipKey;
        const saved = await window.tutorApi.recordPronunciationPractice({
          mistakeId: activeExercise.mistakeId,
          unitId: activeExercise.unitId,
          targetText: activeExercise.targetText,
          patternLabelEs: activeExercise.patternLabelEs,
          passed: approved,
          usedAiEval: true,
          feedbackEs: approved
            ? res.data.what_sounded_great
            : res.data.retry_focus_es || res.data.pronunciation_tip || null,
        });
        onBootstrapChange(saved.bootstrap);
        await reloadData();
        if (approved) {
          setPronStatusMsg(
            saved.srsResolved
              ? '✅ ¡Error de pronunciación superado en SRS (+5 XP)!'
              : '✅ ¡Pronunciación aprobada por la IA (+5 XP)!'
          );
        }
      } else {
        onBootstrapChange(res.bootstrap);
      }
    } catch (err) {
      setPronErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo obtener la evaluación de Gemini.'
      );
    } finally {
      setBusyPron(null);
    }
  };

  const handleStopRecord = async () => {
    if (!recorderRef.current.isRecording) {
      setIsRecording(false);
      return;
    }
    try {
      const clip = await recorderRef.current.stopRecording();
      setRecordedClip(clip);
      setAiEval(null);
      setIsRecording(false);
      await evaluateClipWithAi(clip);
    } catch (err) {
      setIsRecording(false);
      setPronErrorMsg(
        err instanceof Error ? err.message : 'Error al guardar tu voz.'
      );
    }
  };

  const handlePlayMyVoice = async () => {
    if (!recordedClip) return;
    if (playingId === 'self') {
      await stopTutorSpeech();
      setPlayingId(null);
      return;
    }
    setPronErrorMsg(null);
    setPlayingId('self');
    try {
      await playRecordedAudioClip(recordedClip, {
        rate: 1.0,
        onDone: () => setPlayingId(null),
        onError: (err) => {
          setPlayingId(null);
          setPronErrorMsg(err.message || 'No se pudo reproducir tu grabación.');
        },
      });
    } catch (err) {
      setPlayingId(null);
      setPronErrorMsg(
        err instanceof Error ? err.message : 'No se pudo reproducir tu grabación.'
      );
    }
  };

  const nowIso = new Date().toISOString();
  const filtered = mistakes.filter((m) => {
    if (catFilter !== 'all' && m.category !== catFilter) return false;
    if (statusFilter === 'active') return !m.resolved;
    if (statusFilter === 'resolved') return m.resolved;
    if (statusFilter === 'due') return !m.resolved && m.next_review_date <= nowIso;
    return true;
  });

  return (
    <div className="view-scroll stack-md">
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2>Pronunciación y Banco de Errores SRS</h2>
          <div className="muted small">
            Activos: {bootstrap.mistakeCounts.active} · Pendientes hoy:{' '}
            {bootstrap.mistakeCounts.due} · Superados:{' '}
            {bootstrap.mistakeCounts.resolved}
          </div>
        </div>

        <div className="chips-row">
          <button
            type="button"
            className={`filter-pill ${
              viewMode === 'pronunciation' ? 'active' : ''
            }`}
            onClick={() => setViewMode('pronunciation')}
          >
            Práctica de pronunciación ({exercises.length})
          </button>
          <button
            type="button"
            className={`filter-pill ${viewMode === 'srs' ? 'active' : ''}`}
            onClick={() => setViewMode('srs')}
          >
            Banco SRS ({bootstrap.mistakeCounts.active})
          </button>
        </div>
      </div>

      {viewMode === 'pronunciation' ? (
        <div className="stack-md">
          <div className="chips-row">
            {exercises.map((ex, idx) => (
              <button
                key={ex.id}
                type="button"
                className={`filter-pill ${
                  activeExercise?.id === ex.id ? 'active' : ''
                }`}
                onClick={() => handleSelectExercise(ex.id)}
              >
                {idx + 1}.{' '}
                {ex.source === 'mistake_bank'
                  ? `Tu error (${ex.timesSeen}x)`
                  : ex.source === 'unit_phonetics'
                    ? `Unidad ${ex.unitId}`
                    : 'Patrón ES→EN'}
              </button>
            ))}
          </div>

          {activeExercise ? (
            <div className="card stack-md">
              <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                <span className="badge badge-info">
                  {activeExercise.patternLabelEs}
                </span>
                <span className="badge badge-warn">
                  Practicado: {activeExercise.practiceCount} · Logrados:{' '}
                  {activeExercise.passedCount}
                </span>
              </div>

              <div className="pron-target-box">
                <div className="tiny muted">FRASE O SONIDO OBJETIVO</div>
                <div className="pron-target-text">{activeExercise.targetText}</div>
                {activeExercise.userPreviousSaid ? (
                  <div className="corr-old small" style={{ marginTop: 4 }}>
                    Antes detectado como: “{activeExercise.userPreviousSaid}”
                  </div>
                ) : null}
              </div>

              <div className="guide-box">
                <div className="tiny" style={{ fontWeight: 700, color: 'var(--accent-text)' }}>
                  Guía práctica de pronunciación
                </div>
                <div className="small" style={{ marginTop: 4 }}>
                  {activeExercise.guideEs}
                </div>
              </div>

              <div className="stack-xs">
                <div className="tiny muted">1. Escucha el modelo (0 € local):</div>
                <div className="row gap-sm" style={{ flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => handleListenModel(1.0)}
                  >
                    <Volume2 size={14} />
                    {playingId === 'model-1' ? 'Detener' : 'Escuchar normal (1.0x)'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => handleListenModel(0.8)}
                  >
                    <Volume2 size={14} />
                    {playingId === 'model-0.8' ? 'Detener' : 'Escuchar despacio (0.8x)'}
                  </button>
                </div>
              </div>

              <div className="stack-xs">
                <div className="tiny muted">
                  2. Graba tu voz (la IA evalúa y decide si quedó bien o si toca repetir):
                </div>
                {isRecording ? (
                  <div className="recording-bar row-between gap-sm">
                    <div className="row gap-sm">
                      <span className="rec-dot" />
                      <strong className="small">
                        Grabando ({formatRecordingDuration(recStatus.durationMs)})
                      </strong>
                    </div>
                    <div className="row gap-xs">
                      <button
                        type="button"
                        className="btn btn-danger"
                        onClick={() => void handleStopRecord()}
                      >
                        <Square size={14} /> Parar y evaluar con IA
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
                  <div className="row gap-sm" style={{ flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-mic-hero"
                      disabled={busyPron !== null}
                      onClick={() => void handleStartRecord()}
                    >
                      <Mic size={16} />{' '}
                      {recordedClip
                        ? aiEval && !aiEval.passed
                          ? 'Repetir pronunciación'
                          : 'Grabar otro intento'
                        : 'Grabar mi voz'}
                    </button>

                    {recordedClip ? (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => void handlePlayMyVoice()}
                      >
                        <Volume2 size={14} />
                        {playingId === 'self' ? 'Detener' : 'Escuchar mi voz'}
                      </button>
                    ) : null}

                    {recordedClip && !aiEval && busyPron === null && envStatus.configured ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => void evaluateClipWithAi(recordedClip)}
                      >
                        <Sparkles size={14} /> Reintentar evaluación IA
                      </button>
                    ) : null}
                  </div>
                )}
              </div>

              {busyPron === 'eval' ? (
                <div className="card row gap-sm" style={{ background: 'var(--bg)' }}>
                  <Loader2 className="spin" size={16} color="var(--accent-text)" />
                  <span className="small">
                    La IA está escuchando y evaluando tu pronunciación...
                  </span>
                </div>
              ) : null}

              {aiEval ? (
                <div
                  className="card stack-xs"
                  style={{
                    background: 'var(--bg)',
                    borderColor: aiEval.passed ? 'var(--success)' : 'var(--warning)',
                  }}
                >
                  <div className="row-between">
                    <strong className="small">
                      Veredicto de la IA · Intento {Math.max(1, attemptCount)}
                    </strong>
                    <span
                      className={`badge ${
                        aiEval.passed ? 'badge-ok' : 'badge-warn'
                      }`}
                    >
                      {aiEval.passed
                        ? '✅ Aprobado por la IA'
                        : '🔁 Repite hasta que quede bien'}
                    </span>
                  </div>
                  <div className="small">
                    <strong>Escuchado:</strong>{' '}
                    {aiEval.transcription_user?.trim()
                      ? `“${aiEval.transcription_user}”`
                      : NO_AUDIO_LABEL_ES}
                  </div>
                  {aiEval.what_sounded_great?.trim() ? (
                    <div className="small" style={{ color: 'var(--success)' }}>
                      <strong>
                        {aiEval.passed ? 'Por qué quedó bien:' : 'Lo que ya sonó bien:'}
                      </strong>{' '}
                      {aiEval.what_sounded_great}
                    </div>
                  ) : null}
                  {!aiEval.passed && aiEval.retry_focus_es?.trim() ? (
                    <div className="small" style={{ color: 'var(--danger)' }}>
                      <strong>Qué debes corregir al repetir:</strong>{' '}
                      {aiEval.retry_focus_es}
                    </div>
                  ) : aiEval.retry_focus_es?.trim() ? (
                    <div className="small muted">
                      <strong>Consejo extra:</strong> {aiEval.retry_focus_es}
                    </div>
                  ) : null}
                  {aiEval.pronunciation_tip?.trim() ? (
                    <div className="tiny muted">
                      <strong>Tip fonético:</strong> {aiEval.pronunciation_tip}
                    </div>
                  ) : null}

                  <div className="row gap-sm" style={{ marginTop: 4, flexWrap: 'wrap' }}>
                    {aiEval.passed ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={handleAdvanceExercise}
                      >
                        <CheckCircle2 size={14} /> Siguiente ejercicio →
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busyPron !== null}
                        onClick={() => void handleStartRecord()}
                      >
                        <Mic size={14} /> Repetir hasta que quede bien
                      </button>
                    )}
                  </div>
                </div>
              ) : null}

              {pronErrorMsg ? (
                <div className="banner-error">{pronErrorMsg}</div>
              ) : null}
              {pronStatusMsg ? (
                <div className="banner-ok">{pronStatusMsg}</div>
              ) : null}
            </div>
          ) : null}

          {recentLogs.length > 0 ? (
            <div className="card stack-xs">
              <strong className="small">Últimas prácticas de pronunciación</strong>
              {recentLogs.slice(0, 5).map((log) => (
                <div key={log.id} className="row-between tiny">
                  <span style={{ minWidth: 0 }}>
                    <strong>{log.target_text}</strong> · {log.pattern_label_es}
                  </span>
                  <span className={log.passed ? 'badge badge-ok' : 'badge badge-warn'}>
                    {log.passed ? 'Logrado' : 'En progreso'}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <div className="chips-row">
            {(
              [
                ['due', 'Pendientes hoy'],
                ['active', 'Activos'],
                ['resolved', 'Resueltos'],
                ['all', 'Todos'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`filter-pill ${statusFilter === val ? 'active' : ''}`}
                onClick={() => setStatusFilter(val)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="chips-row">
            {(
              [
                ['all', 'Todas categorías'],
                ['grammar', 'Gramática'],
                ['pronunciation', 'Pronunciación'],
                ['vocabulary', 'Vocabulario'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`filter-pill ${catFilter === val ? 'active' : ''}`}
                onClick={() => setCatFilter(val)}
              >
                {label}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="card muted small">
              No hay errores en este filtro. ¡Sigue practicando con el tutor!
            </div>
          ) : (
            <div className="stack-sm">
              {filtered.map((m) => (
                <div key={m.id} className="card stack-xs">
                  <div className="row-between">
                    <span className="badge badge-info">
                      {m.category.toUpperCase()} · Visto {m.times_seen}x · SRS{' '}
                      {m.srs_interval_days}d
                    </span>
                    <span
                      className={`badge ${m.resolved ? 'badge-ok' : 'badge-warn'}`}
                    >
                      {m.resolved
                        ? 'Superado (3/3)'
                        : `Racha ${m.consecutive_correct}/3`}
                    </span>
                  </div>
                  <div className="corr-old">Dijiste: “{m.user_said}”</div>
                  <div className="corr-new">Correcto: “{m.corrected}”</div>
                  <div className="corr-native">
                    Nativo: “{m.natural_native_version}”
                  </div>
                  <div className="muted small">{m.explanation_es}</div>
                  <div className="row-between">
                    <span className="muted tiny">
                      Próximo repaso: {m.next_review_date.slice(0, 10)}
                    </span>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => onStartDrill(m.id)}
                    >
                      <Zap size={14} /> Practicar este error ahora
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
