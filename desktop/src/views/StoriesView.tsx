import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  Languages,
  Lightbulb,
  Loader2,
  Mic,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { StoryProgressRecord } from '../../../src/db/repositories/storyProgressRepo';
import {
  isUnintelligibleAudioResponse,
  NO_AUDIO_LABEL_ES,
  resolveCorrectedFullSentence,
} from '../../../src/domain/audioTurnHelpers';
import type {
  VocabHighlightItem,
  WordCorrectionItem,
} from '../../../src/domain/interactiveText';
import {
  getStorySpeakerVoice,
  MINI_STORIES,
  STORY_CATEGORIES,
  type MiniStory,
  type StoryCategory,
  type StoryMatchPair,
} from '../../../src/domain/miniStories';
import type {
  ExplainAnswerResponse,
  TutorCorrection,
} from '../../../src/domain/tutorSchemas';
import type { CEFRLevel } from '../../../src/domain/types';
import { CorrectedSentencePracticeCard } from '../components/CorrectedSentencePracticeCard';
import { ExplainAnswerPanel } from '../components/ExplainAnswerPanel';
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

interface StoriesViewProps {
  bootstrap: DesktopBootstrapState;
  onBootstrapChange: (next: DesktopBootstrapState) => void;
  onOpenSetup: () => void;
  initialStoryId?: string | null;
  onClearInitialStory?: () => void;
}

const LEVEL_FILTERS: readonly ('ALL' | 'A1' | 'A2' | 'B1' | 'B2')[] = [
  'ALL',
  'A1',
  'A2',
  'B1',
  'B2',
];

function deterministicShufflePairs(
  pairs: readonly StoryMatchPair[],
  seedStr: string
): StoryMatchPair[] {
  const arr = [...pairs];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i += 1) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) % 1000003;
  }
  for (let i = arr.length - 1; i > 0; i -= 1) {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    const j = seed % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

interface StoryReflectionTurn {
  userText: string;
  userAudio?: DesktopRecordedClip;
  wordCorrections: WordCorrectionItem[];
  corrections: TutorCorrection[];
  correctedFullSentenceEn?: string | null;
  isUnintelligibleAudio?: boolean;
  replyEn: string;
  replyEs: string;
  vocabHighlights: VocabHighlightItem[];
  explanation?: ExplainAnswerResponse;
  showExplanation?: boolean;
}

export function StoriesView({
  bootstrap,
  onBootstrapChange,
  onOpenSetup,
  initialStoryId,
  onClearInitialStory,
}: StoriesViewProps) {
  const { profile, envStatus } = bootstrap;
  const audioFirst = profile.audio_first_mode;

  const [selectedCategory, setSelectedCategory] = useState<
    'ALL' | StoryCategory
  >('ALL');
  const [selectedLevel, setSelectedLevel] = useState<
    'ALL' | 'A1' | 'A2' | 'B1' | 'B2'
  >('ALL');
  const [progressMap, setProgressMap] = useState<
    Record<string, StoryProgressRecord>
  >({});

  const [activeStory, setActiveStory] = useState<MiniStory | null>(null);
  const [currentStep, setCurrentStep] = useState(0);
  const [revealedTextIds, setRevealedTextIds] = useState<Record<string, boolean>>({});
  const [translatedIds, setTranslatedIds] = useState<Record<string, boolean>>({});
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});

  // Match Pairs state
  const [selectedEnId, setSelectedEnId] = useState<string | null>(null);
  const [matchedPairIds, setMatchedPairIds] = useState<Record<string, boolean>>({});
  const [matchErrorId, setMatchErrorId] = useState<string | null>(null);
  const [xpAwardedThisRun, setXpAwardedThisRun] = useState(0);
  const [finaleDone, setFinaleDone] = useState(false);

  // Oral practice (shadowing + optional AI reflection)
  const [shadowClip, setShadowClip] = useState<DesktopRecordedClip | null>(null);
  const [reflectionInput, setReflectionInput] = useState('');
  const [reflectionTurn, setReflectionTurn] =
    useState<StoryReflectionTurn | null>(null);
  const [busyAction, setBusyAction] = useState<
    null | 'reflection' | 'explain' | 'complete'
  >(null);
  const [recTarget, setRecTarget] = useState<null | 'shadow' | 'reflection'>(null);
  const [recStatus, setRecStatus] = useState<DesktopRecordingStatus>({
    durationMs: 0,
    level: 0,
  });
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const recorderRef = useRef(new DesktopAudioRecorder());
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    void window.tutorApi
      .listStoryProgress()
      .then((rows) => {
        if (!active) return;
        const map: Record<string, StoryProgressRecord> = {};
        for (const r of rows) map[r.storyId] = r;
        setProgressMap(map);
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, [bootstrap.profile.updated_at]);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [currentStep, finaleDone, reflectionTurn]);

  useEffect(() => {
    return () => {
      void stopTutorSpeech();
      void recorderRef.current.cancelRecording();
    };
  }, []);

  useEffect(() => {
    if (!initialStoryId) return;
    const match = MINI_STORIES.find((s) => s.id === initialStoryId);
    onClearInitialStory?.();
    if (match) {
      openStory(match, Boolean(progressMap[match.id]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialStoryId]);

  const speakStoryLine = (
    story: MiniStory,
    speakerId: string,
    text: string,
    keyId?: string
  ) => {
    const clean = text.trim();
    if (!clean) return;
    if (keyId && playingId === keyId) {
      void stopTutorSpeech();
      setPlayingId(null);
      setLoadingTtsId(null);
      return;
    }

    if (keyId) setLoadingTtsId(keyId);
    const voice = getStorySpeakerVoice(story, speakerId);
    const useGeminiVoice = profile.tts_engine === 'gemini_tts';
    void speakTutorText(clean, {
      rate: profile.speech_rate,
      language: voice.accent,
      engine: profile.tts_engine,
      geminiVoice: voice.geminiVoice,
      localVoiceId: useGeminiVoice
        ? profile.tts_voice_id
        : voice.kokoroVoiceId,
      preferredGender: voice.gender,
      pitch: voice.pitch,
      onStart: () => {
        setLoadingTtsId(null);
        if (keyId) setPlayingId(keyId);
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

  const speakQuickWord = (story: MiniStory, speakerId: string, text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setLoadingTtsId(null);
    setPlayingId(null);
    const voice = getStorySpeakerVoice(story, speakerId);
    void speakTutorText(clean, {
      rate: profile.speech_rate,
      language: voice.accent,
      engine: 'local_speech',
      localVoiceId: voice.kokoroVoiceId,
      preferredGender: voice.gender,
      pitch: voice.pitch,
    });
  };

  const resetPlayerState = () => {
    setRevealedTextIds({});
    setTranslatedIds({});
    setQuizAnswers({});
    setSelectedEnId(null);
    setMatchedPairIds({});
    setMatchErrorId(null);
    setXpAwardedThisRun(0);
    setFinaleDone(false);
    setShadowClip(null);
    setReflectionInput('');
    setReflectionTurn(null);
    setErrorBanner(null);
  };

  const countQuizResults = (
    story: MiniStory,
    answers: Record<string, number>
  ) => {
    const quizzes = story.steps.filter((s) => s.kind === 'quiz');
    let correct = 0;
    for (const q of quizzes) {
      if (answers[q.id] === q.correctIndex) correct += 1;
    }
    return { correctAnswers: correct, totalQuestions: quizzes.length };
  };

  const persistStepProgress = async (
    story: MiniStory,
    stepIdx: number,
    answers: Record<string, number>,
    completed = false
  ) => {
    const { correctAnswers, totalQuestions } = countQuizResults(story, answers);
    const existing = progressMap[story.id];
    try {
      const saved = await window.tutorApi.saveStoryProgress({
        storyId: story.id,
        currentStep: stepIdx,
        completed: Boolean(completed || existing?.completed),
        correctAnswers,
        totalQuestions,
        xpAwarded: existing?.xpAwarded ?? 0,
      });
      setProgressMap((prev) => ({ ...prev, [story.id]: saved }));
    } catch {
      // Non-fatal
    }
  };

  const openStory = (story: MiniStory, resumeFromSaved: boolean) => {
    void stopTutorSpeech();
    resetPlayerState();
    setActiveStory(story);

    const saved = progressMap[story.id];
    const startIdx =
      resumeFromSaved && saved && saved.currentStep > 0
        ? Math.min(saved.currentStep, story.steps.length)
        : 0;

    setCurrentStep(startIdx);
    if (resumeFromSaved && saved?.completed) {
      setFinaleDone(true);
      const allMatched: Record<string, boolean> = {};
      for (const p of story.matchPairs) allMatched[p.id] = true;
      setMatchedPairIds(allMatched);
    }

    if (!resumeFromSaved) {
      void persistStepProgress(story, 0, {}, false);
    }

    const step = story.steps[startIdx];
    if (step?.kind === 'line') {
      speakStoryLine(story, step.speakerId, step.textEn, step.id);
    } else if (step?.kind === 'quiz' && step.audioLineEn) {
      speakStoryLine(
        story,
        step.speakerId ?? 'narrator',
        step.audioLineEn,
        `${step.id}:audio`
      );
    }
  };

  const handleRepasarStory = async (story: MiniStory) => {
    await stopTutorSpeech();
    try {
      await window.tutorApi.deleteStoryProgress(story.id);
    } catch {
      // Non-fatal
    }
    setProgressMap((prev) => {
      const next = { ...prev };
      delete next[story.id];
      return next;
    });
    openStory(story, false);
  };

  const handleAdvanceStep = () => {
    if (!activeStory) return;
    const nextIdx = Math.min(activeStory.steps.length, currentStep + 1);
    setCurrentStep(nextIdx);
    void persistStepProgress(activeStory, nextIdx, quizAnswers, finaleDone);

    const revealedStep = activeStory.steps[nextIdx];
    if (revealedStep?.kind === 'line') {
      speakStoryLine(
        activeStory,
        revealedStep.speakerId,
        revealedStep.textEn,
        revealedStep.id
      );
    } else if (revealedStep?.kind === 'quiz' && revealedStep.audioLineEn) {
      speakStoryLine(
        activeStory,
        revealedStep.speakerId ?? 'narrator',
        revealedStep.audioLineEn,
        `${revealedStep.id}:audio`
      );
    }
  };

  const handlePickSpanishMatch = async (esPairId: string) => {
    if (!activeStory || !selectedEnId || matchedPairIds[esPairId]) return;
    if (selectedEnId === esPairId) {
      const nextMatched = { ...matchedPairIds, [esPairId]: true };
      setMatchedPairIds(nextMatched);
      setSelectedEnId(null);
      setMatchErrorId(null);

      const allDone = activeStory.matchPairs.every((p) => nextMatched[p.id]);
      if (allDone && !finaleDone) {
        setFinaleDone(true);
        setBusyAction('complete');
        try {
          const { correctAnswers, totalQuestions } = countQuizResults(
            activeStory,
            quizAnswers
          );
          const res = await window.tutorApi.completeStory({
            storyId: activeStory.id,
            totalSteps: activeStory.steps.length,
            correctAnswers,
            totalQuestions,
            xpReward: activeStory.xpReward,
          });
          setProgressMap((prev) => ({
            ...prev,
            [activeStory.id]: res.progress,
          }));
          setXpAwardedThisRun(res.xpAwarded);
          onBootstrapChange(res.bootstrap);
        } catch {
          // Non-fatal
        } finally {
          setBusyAction(null);
        }
      }
    } else {
      setMatchErrorId(esPairId);
      setTimeout(() => setMatchErrorId(null), 550);
    }
  };

  const handleStartRec = async (target: 'shadow' | 'reflection') => {
    if (busyAction !== null || recTarget !== null) return;
    setErrorBanner(null);
    setRecStatus({ durationMs: 0, level: 0 });
    await stopTutorSpeech();
    try {
      await recorderRef.current.startRecording({
        onStatus: setRecStatus,
        onMaxDurationReached: () => void handleStopRec(),
      });
      setRecTarget(target);
    } catch (err) {
      setRecTarget(null);
      setErrorBanner(
        err instanceof Error ? err.message : 'No se pudo acceder al micrófono.'
      );
    }
  };

  const handleStopRec = async () => {
    const target = recTarget;
    if (!recorderRef.current.isRecording) {
      setRecTarget(null);
      return;
    }
    try {
      const clip = await recorderRef.current.stopRecording();
      setRecTarget(null);
      if (target === 'shadow') {
        setShadowClip(clip);
      } else if (target === 'reflection') {
        await submitReflection(clip);
      }
    } catch (err) {
      setRecTarget(null);
      setErrorBanner(
        err instanceof Error ? err.message : 'Error procesando el audio.'
      );
    }
  };

  const submitReflection = async (audioClip?: DesktopRecordedClip) => {
    if (!activeStory || busyAction !== null) return;
    const trimmed = audioClip ? '' : reflectionInput.trim();
    if (!audioClip && !trimmed) return;
    if (!envStatus.configured) {
      onOpenSetup();
      return;
    }

    setBusyAction('reflection');
    setErrorBanner(null);
    if (!audioClip) setReflectionInput('');

    try {
      const res = await window.tutorApi.evaluateStoryReflection({
        storyId: activeStory.id,
        ...(trimmed ? { text: trimmed } : {}),
        ...(audioClip ? { audio: audioClip } : {}),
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
        hasErrors:
          res.response.corrections.length > 0 ||
          res.response.word_corrections.length > 0,
        corrections: res.response.corrections,
        wordCorrections: res.response.word_corrections,
      });

      setReflectionTurn({
        userText: resolvedUserText,
        ...(audioClip ? { userAudio: audioClip } : {}),
        wordCorrections: isUnintelligible ? [] : res.response.word_corrections,
        corrections: isUnintelligible ? [] : res.response.corrections,
        correctedFullSentenceEn,
        isUnintelligibleAudio: isUnintelligible,
        replyEn: res.response.reply_en,
        replyEs: res.response.reply_es,
        vocabHighlights: res.response.vocab_highlights,
      });
      onBootstrapChange(res.bootstrap);
      speakStoryLine(
        activeStory,
        'narrator',
        res.response.reply_en,
        'reflection:reply'
      );
    } catch (err) {
      if (!audioClip && trimmed) setReflectionInput(trimmed);
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'No se pudo enviar tu opinión sobre la historia.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleExplainReflection = async () => {
    if (!activeStory || !reflectionTurn || busyAction !== null) return;
    if (reflectionTurn.explanation) {
      setReflectionTurn((prev) =>
        prev ? { ...prev, showExplanation: !prev.showExplanation } : prev
      );
      return;
    }
    if (!envStatus.configured) {
      onOpenSetup();
      return;
    }

    setBusyAction('explain');
    setErrorBanner(null);
    try {
      const res = await window.tutorApi.explainUserAnswer({
        userMessageEn: reflectionTurn.userText,
        previousBotMessageEn: activeStory.reflectionPromptEn,
        contextLabel: `Mini Historia "${activeStory.titleEs}"`,
        existingCorrections: reflectionTurn.corrections,
      });
      setReflectionTurn((prev) =>
        prev
          ? { ...prev, explanation: res.data, showExplanation: true }
          : prev
      );
      onBootstrapChange(res.bootstrap);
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

  const handlePlayClip = async (clip: DesktopRecordedClip, key: string) => {
    if (playingId === key) {
      await stopTutorSpeech();
      setPlayingId(null);
      return;
    }
    setPlayingId(key);
    try {
      await playRecordedAudioClip(clip, {
        rate: 1.0,
        onDone: () => setPlayingId(null),
        onError: () => setPlayingId(null),
      });
    } catch {
      setPlayingId(null);
    }
  };

  const shuffledEsPairs = useMemo(
    () =>
      activeStory
        ? deterministicShufflePairs(activeStory.matchPairs, activeStory.id)
        : [],
    [activeStory]
  );

  // Catalog view
  if (!activeStory) {
    const visible = MINI_STORIES.filter((s) => {
      const catOk =
        selectedCategory === 'ALL' || s.category === selectedCategory;
      const lvlOk = selectedLevel === 'ALL' || s.cefrLevel === selectedLevel;
      return catOk && lvlOk;
    });

    const completedCount = MINI_STORIES.filter(
      (s) => progressMap[s.id]?.completed
    ).length;

    return (
      <div className="view-scroll stack-md">
        <div className="row-between">
          <div>
            <h2>Mini Historias con Giro Final</h2>
            <div className="muted small">
              Escucha diálogos cotidianos con humor, responde preguntas en medio,
              empareja vocabulario y practica tu pronunciación.
            </div>
          </div>
          <span className="badge badge-ok">
            {completedCount}/{MINI_STORIES.length} completadas
          </span>
        </div>

        <div className="chips-row">
          <button
            type="button"
            className={`filter-pill ${selectedCategory === 'ALL' ? 'active' : ''}`}
            onClick={() => setSelectedCategory('ALL')}
          >
            Todas ({MINI_STORIES.length})
          </button>
          {STORY_CATEGORIES.map((cat) => (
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

        <div className="chips-row">
          {LEVEL_FILTERS.map((lvl: 'ALL' | Extract<CEFRLevel, 'A1' | 'A2' | 'B1' | 'B2'>) => (
            <button
              key={lvl}
              type="button"
              className={`btn-ghost-sm ${selectedLevel === lvl ? 'active' : ''}`}
              onClick={() => setSelectedLevel(lvl)}
            >
              {lvl === 'ALL' ? 'Todos los niveles' : `Nivel ${lvl}`}
            </button>
          ))}
        </div>

        <div className="roleplay-grid">
          {visible.map((story) => {
            const coverChar =
              story.characters.find((c) => c.id === story.coverCharacterId) ??
              story.characters[0];
            const saved = progressMap[story.id];
            const hasProgress = Boolean(
              saved && (saved.currentStep > 0 || saved.completed)
            );
            const pct = saved
              ? saved.completed
                ? 100
                : Math.min(
                    95,
                    Math.round((saved.currentStep / story.steps.length) * 100)
                  )
              : 0;

            return (
              <div key={story.id} className="roleplay-card">
                <div className="row gap-sm" style={{ alignItems: 'flex-start' }}>
                  <RoleplayCharacterIcon character={coverChar} size={50} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="row-between gap-xs">
                      <span className="badge badge-info">
                        {story.cefrLevel} · {story.category} ·{' '}
                        {story.estimatedMinutes} min
                      </span>
                      {hasProgress && saved ? (
                        saved.completed ? (
                          <span className="badge badge-ok">Completada</span>
                        ) : (
                          <span className="badge badge-warn">
                            En curso · {pct}%
                          </span>
                        )
                      ) : (
                        <span className="badge badge-warn">
                          +{story.xpReward} XP
                        </span>
                      )}
                    </div>
                    <div className="small" style={{ marginTop: 6 }}>
                      <strong>{story.titleEs}</strong>
                    </div>
                    <div className="tiny muted">{story.titleEn}</div>
                  </div>
                </div>

                <div className="tiny" style={{ color: 'var(--text-neutral)' }}>
                  {story.teaserEs}
                </div>

                {hasProgress ? (
                  <>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{
                          width: `${pct}%`,
                          background: saved?.completed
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
                        onClick={() => openStory(story, true)}
                      >
                        <Sparkles size={14} />
                        {saved?.completed ? 'Volver a leer' : 'Continuar'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => void handleRepasarStory(story)}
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
                    onClick={() => openStory(story, false)}
                  >
                    <Sparkles size={14} /> Empezar +{story.xpReward} XP
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Active Story Player
  const inFinale = currentStep >= activeStory.steps.length;
  const visibleSteps = activeStory.steps.slice(0, currentStep + 1);
  const currentActiveStep = activeStory.steps[currentStep];
  const waitingForQuiz =
    !inFinale &&
    currentActiveStep?.kind === 'quiz' &&
    quizAnswers[currentActiveStep.id] === undefined;
  const progressPct = inFinale
    ? 100
    : Math.max(
        6,
        Math.round(((currentStep + 1) / activeStory.steps.length) * 95)
      );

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
                setActiveStory(null);
              }}
            >
              <ArrowLeft size={14} /> Historias
            </button>
            <span className="badge badge-info">{activeStory.cefrLevel}</span>
            <strong className="header-unit-title">{activeStory.titleEs}</strong>
            <span className="badge badge-warn">
              {inFinale
                ? 'Reto final'
                : `Paso ${currentStep + 1}/${activeStory.steps.length}`}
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
                onClick={async () => {
                  const next = await window.tutorApi.updateProfile({
                    speech_rate: rate,
                  });
                  onBootstrapChange(next);
                }}
              >
                {rate}x
              </button>
            ))}
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => void handleRepasarStory(activeStory)}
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
              background: finaleDone ? 'var(--success)' : 'var(--accent)',
            }}
          />
        </div>
      </header>

      <div ref={scrollRef} className="chat-scroll stack-md">
        {visibleSteps.map((step) => {
          if (step.kind === 'line') {
            const isNarrator = step.speakerId === 'narrator';
            const speakerChar = !isNarrator
              ? activeStory.characters.find((c) => c.id === step.speakerId)
              : null;
            const textRevealed = !audioFirst || Boolean(revealedTextIds[step.id]);
            const translated = Boolean(translatedIds[step.id]);

            return (
              <div
                key={step.id}
                className={isNarrator ? 'story-narrator' : 'rp-msg-row rp-bot-row'}
              >
                {speakerChar ? (
                  <RoleplayCharacterIcon
                    character={speakerChar}
                    size={38}
                    mood={step.mood ?? 'happy'}
                  />
                ) : null}

                <div
                  className={
                    isNarrator
                      ? 'story-narrator-inner'
                      : 'bubble bubble-tutor'
                  }
                >
                  {speakerChar ? (
                    <div
                      className="tiny"
                      style={{
                        color: 'var(--accent-text)',
                        fontWeight: 700,
                        marginBottom: 4,
                      }}
                    >
                      {speakerChar.name}
                    </div>
                  ) : null}

                  {textRevealed ? (
                    <InteractiveBotText
                      text={step.textEn}
                      vocabHighlights={step.vocabHighlights}
                      onSpeakPhrase={(phrase) =>
                        speakQuickWord(activeStory, step.speakerId, phrase)
                      }
                    />
                  ) : (
                    <div className="muted small">
                      Modo Oído primero: escucha la línea antes de ver el texto.
                    </div>
                  )}

                  {translated ? (
                    <div className="translation-box">{step.textEs}</div>
                  ) : null}

                  <div className="row gap-xs" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn-ghost-sm"
                      onClick={() =>
                        speakStoryLine(
                          activeStory,
                          step.speakerId,
                          step.textEn,
                          step.id
                        )
                      }
                    >
                      {loadingTtsId === step.id ? (
                        <Loader2 className="spin" size={13} />
                      ) : playingId === step.id ? (
                        <Square size={13} />
                      ) : (
                        <Volume2 size={13} />
                      )}
                      {playingId === step.id ? 'Detener' : 'Escuchar'}
                    </button>

                    {audioFirst ? (
                      <button
                        type="button"
                        className="btn-ghost-sm"
                        onClick={() =>
                          setRevealedTextIds((prev) => ({
                            ...prev,
                            [step.id]: !prev[step.id],
                          }))
                        }
                      >
                        {textRevealed ? <EyeOff size={13} /> : <Eye size={13} />}
                        {textRevealed ? 'Ocultar' : 'Ver texto'}
                      </button>
                    ) : null}

                    <button
                      type="button"
                      className="btn-ghost-sm"
                      onClick={() =>
                        setTranslatedIds((prev) => ({
                          ...prev,
                          [step.id]: !prev[step.id],
                        }))
                      }
                    >
                      <Languages size={13} />
                      {translated ? 'Ocultar ES' : 'Traducir'}
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          // Quiz Card
          const chosen = quizAnswers[step.id];
          const answered = chosen !== undefined;
          const audioKey = `${step.id}:audio`;

          return (
            <div key={step.id} className="story-quiz-card">
              <div className="row-between gap-xs">
                <span className="badge badge-info">
                  {step.quizType === 'listening_pick'
                    ? 'Escucha y elige'
                    : step.quizType === 'fill_line'
                    ? 'Expresión clave'
                    : 'Comprensión'}
                </span>
                {step.audioLineEn ? (
                  <button
                    type="button"
                    className="btn-ghost-sm"
                    onClick={() =>
                      speakStoryLine(
                        activeStory,
                        step.speakerId ?? 'narrator',
                        step.audioLineEn!,
                        audioKey
                      )
                    }
                  >
                    {playingId === audioKey ? (
                      <Square size={13} />
                    ) : (
                      <Volume2 size={13} />
                    )}
                    Escuchar frase
                  </button>
                ) : null}
              </div>

              <div className="small">
                <strong>{step.promptEs}</strong>
              </div>
              {step.displayMaskedEn ? (
                <div className="tiny muted">"{step.displayMaskedEn}"</div>
              ) : null}

              <div className="stack-xs">
                {step.options.map((opt, oIdx) => {
                  const isCorrect = oIdx === step.correctIndex;
                  const isPicked = chosen === oIdx;
                  const cls = !answered
                    ? 'story-option-btn'
                    : isCorrect
                    ? 'story-option-btn is-correct'
                    : isPicked
                    ? 'story-option-btn is-wrong'
                    : 'story-option-btn';

                  return (
                    <button
                      key={oIdx}
                      type="button"
                      disabled={answered}
                      className={cls}
                      onClick={() => {
                        const nextAns = { ...quizAnswers, [step.id]: oIdx };
                        setQuizAnswers(nextAns);
                        void persistStepProgress(
                          activeStory,
                          currentStep,
                          nextAns,
                          finaleDone
                        );
                      }}
                    >
                      <span>{opt}</span>
                      {answered && isCorrect ? (
                        <CheckCircle2 size={15} color="var(--success)" />
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {answered ? (
                <div
                  className={
                    chosen === step.correctIndex ? 'banner-ok' : 'banner-warn'
                  }
                >
                  {step.feedbackEs}
                </div>
              ) : null}
            </div>
          );
        })}

        {inFinale ? (
          <div className="stack-md">
            {/* Stage A: Match Pairs */}
            <div className="story-finale-card">
              <div className="row-between">
                <strong className="small">
                  Reto final · Empareja las 5 palabras clave
                </strong>
                <span className="badge badge-info">
                  {Object.keys(matchedPairIds).length}/{activeStory.matchPairs.length}
                </span>
              </div>

              <div className="match-grid">
                <div className="match-col">
                  {activeStory.matchPairs.map((pair) => {
                    const matched = Boolean(matchedPairIds[pair.id]);
                    const selected = selectedEnId === pair.id;
                    return (
                      <button
                        key={pair.id}
                        type="button"
                        className={`match-chip ${matched ? 'is-matched is-playable' : ''} ${
                          selected ? 'is-selected' : ''
                        }`}
                        title={
                          matched
                            ? `Escuchar "${pair.en}"`
                            : `Escuchar "${pair.en}" y seleccionar`
                        }
                        onClick={() => {
                          speakQuickWord(activeStory, 'narrator', pair.en);
                          if (!matched) {
                            setSelectedEnId(selected ? null : pair.id);
                          }
                        }}
                      >
                        <span>{pair.en}</span>
                        <Volume2 size={14} className="match-chip-speaker" />
                      </button>
                    );
                  })}
                </div>

                <div className="match-col">
                  {shuffledEsPairs.map((pair) => {
                    const matched = Boolean(matchedPairIds[pair.id]);
                    const isErr = matchErrorId === pair.id;
                    return (
                      <button
                        key={pair.id}
                        type="button"
                        disabled={matched}
                        className={`match-chip ${matched ? 'is-matched' : ''} ${
                          isErr ? 'is-error' : ''
                        }`}
                        onClick={() => void handlePickSpanishMatch(pair.id)}
                      >
                        {pair.es}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Completion Banner + Curious Fact */}
            {finaleDone ? (
              <div className="banner-ok stack-xs">
                <div className="row gap-xs">
                  <Award size={16} />
                  <strong>
                    ¡Historia completada!{' '}
                    {xpAwardedThisRun > 0 ? `+${xpAwardedThisRun} XP` : ''}
                  </strong>
                </div>
                <div className="small">
                  Ya dominas el giro final y el vocabulario clave de{' '}
                  <strong>{activeStory.titleEs}</strong>.
                </div>
              </div>
            ) : null}

            {finaleDone && activeStory.curiousFactEs ? (
              <div className="story-fact-box">
                <div className="row gap-xs" style={{ color: 'var(--warning)' }}>
                  <Lightbulb size={15} />
                  <strong className="tiny">¿Sabías qué?</strong>
                </div>
                <div className="small">{activeStory.curiousFactEs}</div>
              </div>
            ) : null}

            {/* Stage B: Speaking Practice (Shadowing + Optional AI Reflection) */}
            {finaleDone ? (
              <div className="story-finale-card stack-sm">
                <strong className="small">
                  Práctica oral rápida (opcional)
                </strong>

                <div className="explain-native-box">
                  <div className="tiny muted">1. Repite la frase emblemática:</div>
                  <div className="small">
                    <strong>"{activeStory.shadowingLineEn}"</strong>
                  </div>
                  <div className="tiny muted">{activeStory.shadowingLineEs}</div>
                  <div className="row gap-xs" style={{ marginTop: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn-ghost-sm"
                      onClick={() =>
                        speakStoryLine(
                          activeStory,
                          activeStory.shadowingSpeakerId,
                          activeStory.shadowingLineEn,
                          'shadow:native'
                        )
                      }
                    >
                      <Volume2 size={13} />
                      {playingId === 'shadow:native'
                        ? 'Detener'
                        : 'Escuchar nativo'}
                    </button>

                    {recTarget === 'shadow' ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => void handleStopRec()}
                      >
                        <Square size={13} /> Parar (
                        {formatRecordingDuration(recStatus.durationMs)})
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn-ghost-sm"
                        disabled={recTarget !== null || busyAction !== null}
                        onClick={() => void handleStartRec('shadow')}
                      >
                        <Mic size={13} /> Grabar mi voz
                      </button>
                    )}

                    {shadowClip ? (
                      <button
                        type="button"
                        className="btn-ghost-sm"
                        style={{
                          borderColor: 'var(--success)',
                          color: 'var(--success)',
                        }}
                        onClick={() =>
                          void handlePlayClip(shadowClip, 'shadow:self')
                        }
                      >
                        <Mic size={13} />
                        {playingId === 'shadow:self' ? 'Detener' : 'Mi voz'}
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="explain-native-box stack-xs">
                  <div className="tiny muted">
                    2. Responde en inglés (IA opcional):
                  </div>
                  <div className="small">
                    <strong>{activeStory.reflectionPromptEn}</strong>
                  </div>
                  <div className="tiny muted">
                    {activeStory.reflectionPromptEs}
                  </div>

                  {!reflectionTurn ? (
                    recTarget === 'reflection' ? (
                      <div className="row-between recording-bar">
                        <div className="row gap-sm">
                          <span className="rec-dot" />
                          <span className="small">
                            Grabando opinión (
                            {formatRecordingDuration(recStatus.durationMs)})
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => void handleStopRec()}
                        >
                          <Send size={13} /> Enviar audio
                        </button>
                      </div>
                    ) : (
                      <div className="input-row" style={{ marginTop: 4 }}>
                        <input
                          type="text"
                          className="input"
                          value={reflectionInput}
                          onChange={(e) => setReflectionInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void submitReflection();
                            }
                          }}
                          placeholder="Escribe tu opinión corta en inglés..."
                          disabled={busyAction !== null}
                        />
                        <button
                          type="button"
                          className={`btn ${
                            reflectionInput.trim() ? 'btn-send-active' : 'btn-send-idle'
                          }`}
                          disabled={!reflectionInput.trim() || busyAction !== null}
                          onClick={() => void submitReflection()}
                        >
                          {busyAction === 'reflection' ? (
                            <Loader2 className="spin" size={15} />
                          ) : (
                            <Send size={15} />
                          )}
                        </button>
                        <button
                          type="button"
                          className="btn btn-mic-hero"
                          disabled={busyAction !== null || recTarget !== null}
                          onClick={() => void handleStartRec('reflection')}
                        >
                          <Mic size={15} /> Hablar
                        </button>
                      </div>
                    )
                  ) : (
                    <div className="stack-xs" style={{ marginTop: 6 }}>
                      <div className="bubble bubble-user" style={{ maxWidth: '100%' }}>
                        <InteractiveUserText
                          text={reflectionTurn.userText}
                          wordCorrections={reflectionTurn.wordCorrections}
                          corrections={reflectionTurn.corrections}
                        />
                        <div className="row gap-xs" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                          {reflectionTurn.userAudio ? (
                            <button
                              type="button"
                              className="btn-ghost-sm"
                              style={{
                                borderColor: 'var(--success)',
                                color: 'var(--success)',
                              }}
                              onClick={() =>
                                void handlePlayClip(
                                  reflectionTurn.userAudio!,
                                  'refl:self'
                                )
                              }
                            >
                              <Mic size={13} />
                              {playingId === 'refl:self' ? 'Detener' : 'Mi voz'}
                            </button>
                          ) : null}

                          {!reflectionTurn.isUnintelligibleAudio ? (
                            <button
                              type="button"
                              className="btn-ghost-sm"
                              disabled={busyAction === 'explain'}
                              onClick={() => void handleExplainReflection()}
                            >
                              {busyAction === 'explain' ? (
                                <Loader2 className="spin" size={13} />
                              ) : (
                                <HelpCircle size={13} />
                              )}
                              {reflectionTurn.explanation
                                ? reflectionTurn.showExplanation
                                  ? 'Ocultar explicación'
                                  : 'Ver explicación'
                                : 'Explicar mi respuesta'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn-ghost-sm"
                              disabled={busyAction !== null || recTarget !== null}
                              onClick={() => {
                                setReflectionTurn(null);
                                void handleStartRec('reflection');
                              }}
                            >
                              <Mic size={13} /> Reintentar voz
                            </button>
                          )}
                        </div>
                      </div>

                      {reflectionTurn.correctedFullSentenceEn &&
                      !reflectionTurn.isUnintelligibleAudio ? (
                        <CorrectedSentencePracticeCard
                          sentence={reflectionTurn.correctedFullSentenceEn}
                          isSpeaking={playingId === 'refl:corrected'}
                          disabled={busyAction !== null || recTarget !== null}
                          onListen={() =>
                            speakStoryLine(
                              activeStory,
                              'narrator',
                              reflectionTurn.correctedFullSentenceEn!,
                              'refl:corrected'
                            )
                          }
                          onPracticeVoice={() => {
                            setReflectionTurn(null);
                            void handleStartRec('reflection');
                          }}
                        />
                      ) : null}

                      {reflectionTurn.explanation &&
                      reflectionTurn.showExplanation ? (
                        <ExplainAnswerPanel
                          explanation={reflectionTurn.explanation}
                          onSpeakNatural={(txt) =>
                            speakStoryLine(activeStory, 'narrator', txt)
                          }
                          onClose={() =>
                            setReflectionTurn((prev) =>
                              prev ? { ...prev, showExplanation: false } : prev
                            )
                          }
                        />
                      ) : null}

                      <div className="bubble bubble-tutor" style={{ maxWidth: '100%' }}>
                        <InteractiveBotText
                          text={reflectionTurn.replyEn}
                          vocabHighlights={reflectionTurn.vocabHighlights}
                          onSpeakPhrase={(phrase) =>
                            speakQuickWord(activeStory, 'narrator', phrase)
                          }
                        />
                        <div className="translation-box">
                          {reflectionTurn.replyEs}
                        </div>
                        <div className="row gap-xs" style={{ marginTop: 6 }}>
                          <button
                            type="button"
                            className="btn-ghost-sm"
                            onClick={() =>
                              speakStoryLine(
                                activeStory,
                                'narrator',
                                reflectionTurn.replyEn,
                                'reflection:reply'
                              )
                            }
                          >
                            <Volume2 size={13} /> Escuchar respuesta
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="row gap-sm" style={{ marginTop: 4 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void handleRepasarStory(activeStory)}
                  >
                    <RotateCcw size={14} /> Repasar historia
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      void stopTutorSpeech();
                      setActiveStory(null);
                    }}
                  >
                    Elegir otra historia
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {errorBanner ? <div className="banner-error">{errorBanner}</div> : null}
      </div>

      {!inFinale ? (
        <footer className="tutor-footer">
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%', padding: '11px 16px' }}
            disabled={waitingForQuiz}
            onClick={handleAdvanceStep}
          >
            {waitingForQuiz
              ? 'Elige una respuesta arriba para continuar'
              : currentStep + 1 >= activeStory.steps.length
              ? 'Ir al reto final de vocabulario'
              : 'Continuar'}
          </button>
        </footer>
      ) : null}
    </div>
  );
}
