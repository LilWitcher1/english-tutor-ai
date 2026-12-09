import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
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
import { AudioWaveform } from '../src/components/AudioWaveform';
import { CorrectedSentencePracticeCard } from '../src/components/CorrectedSentencePracticeCard';
import { ExplainAnswerPanel } from '../src/components/ExplainAnswerPanel';
import {
  InteractiveBotText,
  InteractiveUserText,
} from '../src/components/InteractiveBubbleText';
import { RoleplayCharacterIcon } from '../src/components/RoleplayCharacterIcon';
import { useDb } from '../src/db/DbProvider';
import { addXpAndUpdateStreak } from '../src/db/repositories/profileRepo';
import {
  deleteStoryProgress,
  getStoryProgress,
  listStoryProgress,
  saveStoryProgress,
  type StoryProgressRecord,
} from '../src/db/repositories/storyProgressRepo';
import {
  isUnintelligibleAudioResponse,
  NO_AUDIO_LABEL_ES,
  resolveCorrectedFullSentence,
} from '../src/domain/audioTurnHelpers';
import type {
  VocabHighlightItem,
  WordCorrectionItem,
} from '../src/domain/interactiveText';
import {
  getStorySpeakerVoice,
  MINI_STORIES,
  STORY_CATEGORIES,
  type MiniStory,
  type StoryCategory,
  type StoryMatchPair,
} from '../src/domain/miniStories';
import type {
  ExplainAnswerResponse,
  TutorCorrection,
} from '../src/domain/tutorSchemas';
import {
  ManualAudioRecorder,
  type RecordedAudioClip,
  type RecordingProgressStatus,
} from '../src/services/audioService';
import { createGeminiService } from '../src/services/geminiService';
import {
  ALLOWED_SPEECH_RATES,
  playUserRecordedBase64,
  speakTutorText,
  stopTutorSpeech,
} from '../src/services/ttsService';
import { useAppTheme, useThemedStyles, type ThemeColors } from '../src/theme/colors';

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
  userAudio?: RecordedAudioClip;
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

export default function StoriesScreen() {
  const params = useLocalSearchParams<{ storyId?: string; nonce?: string }>();
  const router = useRouter();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const { db, profile, envStatus, refresh } = useDb();
  const audioFirst = profile?.audio_first_mode ?? false;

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
  const [revealedTextIds, setRevealedTextIds] = useState<
    Record<string, boolean>
  >({});
  const [translatedIds, setTranslatedIds] = useState<Record<string, boolean>>(
    {}
  );
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});

  // Match pairs
  const [selectedEnId, setSelectedEnId] = useState<string | null>(null);
  const [matchedPairIds, setMatchedPairIds] = useState<Record<string, boolean>>(
    {}
  );
  const [matchErrorId, setMatchErrorId] = useState<string | null>(null);
  const [xpAwardedThisRun, setXpAwardedThisRun] = useState(0);
  const [finaleDone, setFinaleDone] = useState(false);

  // Oral practice
  const [shadowClip, setShadowClip] = useState<RecordedAudioClip | null>(null);
  const [reflectionInput, setReflectionInput] = useState('');
  const [reflectionTurn, setReflectionTurn] =
    useState<StoryReflectionTurn | null>(null);
  const [busyAction, setBusyAction] = useState<
    null | 'reflection' | 'explain' | 'complete'
  >(null);
  const [recTarget, setRecTarget] = useState<null | 'shadow' | 'reflection'>(
    null
  );
  const [recStatus, setRecStatus] = useState<RecordingProgressStatus>({
    durationMs: 0,
    level: 0,
  });
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const recorderRef = useRef(new ManualAudioRecorder());
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    if (!db) return;
    let active = true;
    void listStoryProgress(db)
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
  }, [db, profile?.updated_at]);

  useEffect(() => {
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 80);
  }, [currentStep, finaleDone, reflectionTurn]);

  useEffect(() => {
    return () => {
      void stopTutorSpeech();
      void recorderRef.current.cancelRecording();
    };
  }, []);

  useEffect(() => {
    const requested =
      typeof params.storyId === 'string' ? params.storyId.trim() : '';
    if (!requested) return;
    const match = MINI_STORIES.find((s) => s.id === requested);
    if (match) {
      openStory(match, Boolean(progressMap[match.id]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.storyId, params.nonce]);

  const speakStoryLine = (
    story: MiniStory,
    speakerId: string,
    text: string,
    keyId?: string
  ) => {
    const clean = text.trim();
    if (!clean || !profile) return;
    if (keyId && playingId === keyId) {
      void stopTutorSpeech();
      setPlayingId(null);
      setLoadingTtsId(null);
      return;
    }

    if (keyId) setLoadingTtsId(keyId);
    const voice = getStorySpeakerVoice(story, speakerId);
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
      language: voice.accent,
      engine: profile.tts_engine,
      geminiVoice: voice.geminiVoice,
      preferredGender: voice.gender,
      pitch: voice.pitch,
      geminiService: gemini,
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
    if (!clean || !profile) return;
    setLoadingTtsId(null);
    setPlayingId(null);
    const voice = getStorySpeakerVoice(story, speakerId);
    void speakTutorText(clean, {
      rate: profile.speech_rate,
      language: voice.accent,
      engine: 'local_speech',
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
    if (!db) return;
    const { correctAnswers, totalQuestions } = countQuizResults(story, answers);
    const existing = progressMap[story.id];
    try {
      const saved = await saveStoryProgress(db, {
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
    if (db) {
      try {
        await deleteStoryProgress(db, story.id);
      } catch {
        // Non-fatal
      }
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
        if (db) {
          setBusyAction('complete');
          try {
            const existing = await getStoryProgress(db, activeStory.id);
            const shouldAward = !existing || existing.xpAwarded === 0;
            const xpAwarded = shouldAward ? activeStory.xpReward : 0;
            if (xpAwarded > 0) {
              await addXpAndUpdateStreak(db, xpAwarded);
            }
            const { correctAnswers, totalQuestions } = countQuizResults(
              activeStory,
              quizAnswers
            );
            const saved = await saveStoryProgress(db, {
              storyId: activeStory.id,
              currentStep: activeStory.steps.length,
              completed: true,
              correctAnswers,
              totalQuestions,
              xpAwarded:
                existing && existing.xpAwarded > 0
                  ? existing.xpAwarded
                  : xpAwarded,
            });
            setProgressMap((prev) => ({ ...prev, [activeStory.id]: saved }));
            setXpAwardedThisRun(xpAwarded);
            await refresh();
          } catch {
            // Non-fatal
          } finally {
            setBusyAction(null);
          }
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
        err instanceof Error ? err.message : 'No se pudo usar el micrófono.'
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

  const submitReflection = async (audioClip?: RecordedAudioClip) => {
    if (!db || !profile || !activeStory || busyAction !== null) return;
    const trimmed = audioClip ? '' : reflectionInput.trim();
    if (!audioClip && !trimmed) return;
    if (!envStatus.configured) {
      setErrorBanner(
        'Configura tu clave gratuita de Gemini en Ajustes para usar la opinión con IA.'
      );
      return;
    }

    setBusyAction('reflection');
    setErrorBanner(null);
    if (!audioClip) setReflectionInput('');

    try {
      const gemini = createGeminiService({
        db,
        defaultModel: profile.preferred_model,
        keyMode: profile.api_key_mode,
        allowPaidTts: profile.allow_paid_tts,
      });
      const res = await gemini.evaluateStoryReflection({
        story: activeStory,
        cefrLevel: profile.cefr_level,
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
        : res.data.transcription_user.trim() || trimmed || '(Audio)';

      const correctedFullSentenceEn = resolveCorrectedFullSentence({
        sentAudio: Boolean(audioClip),
        isUnintelligible,
        userText: finalUserText,
        correctedFullSentenceEn: res.data.corrected_full_sentence_en,
        hasErrors:
          res.data.corrections.length > 0 || res.data.word_corrections.length > 0,
        corrections: res.data.corrections,
        wordCorrections: res.data.word_corrections,
      });

      setReflectionTurn({
        userText: finalUserText,
        ...(audioClip ? { userAudio: audioClip } : {}),
        wordCorrections: isUnintelligible ? [] : res.data.word_corrections,
        corrections: isUnintelligible ? [] : res.data.corrections,
        correctedFullSentenceEn,
        isUnintelligibleAudio: isUnintelligible,
        replyEn: res.data.reply_en,
        replyEs: res.data.reply_es,
        vocabHighlights: res.data.vocab_highlights,
      });
      await refresh();
      speakStoryLine(
        activeStory,
        'narrator',
        res.data.reply_en,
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
    if (
      !db ||
      !profile ||
      !activeStory ||
      !reflectionTurn ||
      busyAction !== null
    )
      return;
    if (reflectionTurn.explanation) {
      setReflectionTurn((prev) =>
        prev ? { ...prev, showExplanation: !prev.showExplanation } : prev
      );
      return;
    }
    if (!envStatus.configured) {
      setErrorBanner(
        'Configura tu clave gratuita de Gemini en Ajustes para explicar tu respuesta.'
      );
      return;
    }

    setBusyAction('explain');
    setErrorBanner(null);
    try {
      const gemini = createGeminiService({
        db,
        defaultModel: profile.preferred_model,
        keyMode: profile.api_key_mode,
        allowPaidTts: profile.allow_paid_tts,
      });
      const res = await gemini.explainUserAnswer({
        userMessageEn: reflectionTurn.userText,
        previousBotMessageEn: activeStory.reflectionPromptEn,
        contextLabel: `Mini Historia "${activeStory.titleEs}"`,
        cefrLevel: profile.cefr_level,
        existingCorrections: reflectionTurn.corrections,
      });
      setReflectionTurn((prev) =>
        prev ? { ...prev, explanation: res.data, showExplanation: true } : prev
      );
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

  const handlePlayClip = async (clip: RecordedAudioClip, key: string) => {
    if (playingId === key) {
      await stopTutorSpeech();
      setPlayingId(null);
      return;
    }
    setPlayingId(key);
    try {
      await playUserRecordedBase64(
        {
          base64: clip.base64,
          mimeType: clip.mimeType,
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

  const shuffledEsPairs = useMemo(
    () =>
      activeStory
        ? deterministicShufflePairs(activeStory.matchPairs, activeStory.id)
        : [],
    [activeStory]
  );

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
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView contentContainerStyle={styles.catalogContent}>
          <Pressable
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace('/(tabs)/home')
            }
            style={{
              alignSelf: 'flex-start',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 999,
              backgroundColor: colors.surface1,
              borderWidth: 1,
              borderColor: colors.border,
            }}
          >
            <Ionicons name="arrow-back" size={14} color={colors.textPrimary} />
            <Text
              style={{
                color: colors.textPrimary,
                fontSize: 12,
                fontWeight: '700',
              }}
            >
              Inicio
            </Text>
          </Pressable>
          <View style={styles.catalogHeader}>
            <View style={styles.flex1}>
              <Text style={styles.catalogTitle}>Mini Historias</Text>
              <Text style={styles.catalogSubtitle}>
                Diálogos cotidianos con giro final, audio por personaje,
                preguntas rápidas y vocabulario interactivo.
              </Text>
            </View>
            <View style={styles.doneBadge}>
              <Text style={styles.doneBadgeText}>
                {completedCount}/{MINI_STORIES.length}
              </Text>
            </View>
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
                Todas ({MINI_STORIES.length})
              </Text>
            </Pressable>
            {STORY_CATEGORIES.map((cat) => {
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

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {LEVEL_FILTERS.map((lvl) => {
              const active = selectedLevel === lvl;
              return (
                <Pressable
                  key={lvl}
                  style={[styles.speedChip, active && styles.speedChipActive]}
                  onPress={() => setSelectedLevel(lvl)}
                >
                  <Text
                    style={[
                      styles.speedText,
                      active && styles.speedTextActive,
                    ]}
                  >
                    {lvl === 'ALL' ? 'Todos' : lvl}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.cardsStack}>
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
                <View key={story.id} style={styles.storyCard}>
                  <View style={styles.storyTop}>
                    <RoleplayCharacterIcon character={coverChar} size={46} />
                    <View style={styles.storyHeadMeta}>
                      <View style={styles.badgeRow}>
                        <View style={styles.levelBadge}>
                          <Text style={styles.levelBadgeText}>
                            {story.cefrLevel} · {story.category} ·{' '}
                            {story.estimatedMinutes}m
                          </Text>
                        </View>
                        {hasProgress && saved ? (
                          saved.completed ? (
                            <View style={styles.doneBadge}>
                              <Text style={styles.doneBadgeText}>
                                Completada
                              </Text>
                            </View>
                          ) : (
                            <View style={styles.xpBadge}>
                              <Text style={styles.xpBadgeText}>
                                En curso · {pct}%
                              </Text>
                            </View>
                          )
                        ) : (
                          <View style={styles.xpBadge}>
                            <Text style={styles.xpBadgeText}>
                              +{story.xpReward} XP
                            </Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.storyTitle}>{story.titleEs}</Text>
                      <Text style={styles.storyEnSub}>{story.titleEn}</Text>
                    </View>
                  </View>

                  <Text style={styles.storyTeaser}>{story.teaserEs}</Text>

                  {hasProgress ? (
                    <>
                      <View style={styles.cardProgressTrack}>
                        <View
                          style={[
                            styles.cardProgressFill,
                            {
                              width: `${pct}%`,
                              backgroundColor: saved?.completed
                                ? colors.success
                                : colors.accent,
                            },
                          ]}
                        />
                      </View>
                      <View style={styles.cardActionsRow}>
                        <Pressable
                          style={[styles.startBtn, styles.flex1]}
                          onPress={() => openStory(story, true)}
                        >
                          <Ionicons
                            name="book"
                            size={15}
                            color={colors.onAccent}
                          />
                          <Text style={styles.startBtnText}>
                            {saved?.completed ? 'Volver a leer' : 'Continuar'}
                          </Text>
                        </Pressable>
                        <Pressable
                          style={styles.repasarBtn}
                          onPress={() => void handleRepasarStory(story)}
                        >
                          <Ionicons
                            name="refresh"
                            size={15}
                            color={colors.textButtonNeutral}
                          />
                          <Text style={styles.repasarBtnText}>Repasar</Text>
                        </Pressable>
                      </View>
                    </>
                  ) : (
                    <Pressable
                      style={styles.startBtn}
                      onPress={() => openStory(story, false)}
                    >
                      <Ionicons
                        name="sparkles"
                        size={15}
                        color={colors.onAccent}
                      />
                      <Text style={styles.startBtnText}>
                        Empezar +{story.xpReward} XP
                      </Text>
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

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
                setActiveStory(null);
              }}
            >
              <Ionicons name="close" size={18} color={colors.textSecondary} />
            </Pressable>
            <View style={styles.flex1}>
              <Text style={styles.headerTitle} numberOfLines={1}>
                {activeStory.titleEs}
              </Text>
              <Text style={styles.headerSub} numberOfLines={1}>
                {activeStory.cefrLevel} ·{' '}
                {inFinale
                  ? 'Reto final'
                  : `Paso ${currentStep + 1}/${activeStory.steps.length}`}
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
                        '../src/db/repositories/profileRepo'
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
              onPress={() => void handleRepasarStory(activeStory)}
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
                  backgroundColor: finaleDone ? colors.success : colors.accent,
                },
              ]}
            />
          </View>
        </View>

        <ScrollView ref={scrollRef} contentContainerStyle={styles.chatContent}>
          {visibleSteps.map((step) => {
            if (step.kind === 'line') {
              const isNarrator = step.speakerId === 'narrator';
              const speakerChar = !isNarrator
                ? activeStory.characters.find((c) => c.id === step.speakerId)
                : null;
              const textRevealed =
                !audioFirst || Boolean(revealedTextIds[step.id]);
              const translated = Boolean(translatedIds[step.id]);

              return (
                <View
                  key={step.id}
                  style={isNarrator ? styles.narratorCard : styles.msgRow}
                >
                  {speakerChar ? (
                    <RoleplayCharacterIcon
                      character={speakerChar}
                      size={36}
                      mood={step.mood ?? 'happy'}
                    />
                  ) : null}

                  <View
                    style={
                      isNarrator
                        ? styles.flex1
                        : [styles.bubble, styles.botBubble]
                    }
                  >
                    {speakerChar ? (
                      <Text style={styles.speakerName}>{speakerChar.name}</Text>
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
                      <Text style={styles.hiddenAudioText}>
                        Modo Oído primero: escucha antes de ver el texto.
                      </Text>
                    )}

                    {translated ? (
                      <View style={styles.translationBox}>
                        <Text style={styles.translationText}>
                          {step.textEs}
                        </Text>
                      </View>
                    ) : null}

                    <View style={styles.bubbleActions}>
                      <Pressable
                        style={styles.bubbleBtn}
                        onPress={() =>
                          speakStoryLine(
                            activeStory,
                            step.speakerId,
                            step.textEn,
                            step.id
                          )
                        }
                      >
                        {loadingTtsId === step.id ? (
                          <ActivityIndicator
                            size="small"
                            color={colors.accentText}
                          />
                        ) : (
                          <Ionicons
                            name={
                              playingId === step.id ? 'stop' : 'volume-medium'
                            }
                            size={14}
                            color={colors.accentText}
                          />
                        )}
                        <Text style={styles.bubbleBtnText}>
                          {playingId === step.id ? 'Detener' : 'Escuchar'}
                        </Text>
                      </Pressable>

                      {audioFirst ? (
                        <Pressable
                          style={styles.bubbleBtn}
                          onPress={() =>
                            setRevealedTextIds((prev) => ({
                              ...prev,
                              [step.id]: !prev[step.id],
                            }))
                          }
                        >
                          <Ionicons
                            name={textRevealed ? 'eye-off' : 'eye'}
                            size={14}
                            color={colors.textSecondary}
                          />
                          <Text style={styles.bubbleBtnText}>
                            {textRevealed ? 'Ocultar' : 'Ver texto'}
                          </Text>
                        </Pressable>
                      ) : null}

                      <Pressable
                        style={styles.bubbleBtn}
                        onPress={() =>
                          setTranslatedIds((prev) => ({
                            ...prev,
                            [step.id]: !prev[step.id],
                          }))
                        }
                      >
                        <Ionicons
                          name="language"
                          size={14}
                          color={colors.accentText}
                        />
                        <Text style={styles.bubbleBtnText}>
                          {translated ? 'Ocultar ES' : 'Traducir'}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              );
            }

            // Quiz card
            const chosen = quizAnswers[step.id];
            const answered = chosen !== undefined;
            const audioKey = `${step.id}:audio`;

            return (
              <View key={step.id} style={styles.quizCard}>
                <View style={styles.badgeRow}>
                  <View style={styles.levelBadge}>
                    <Text style={styles.levelBadgeText}>
                      {step.quizType === 'listening_pick'
                        ? 'Escucha y elige'
                        : step.quizType === 'fill_line'
                        ? 'Expresión clave'
                        : 'Comprensión'}
                    </Text>
                  </View>
                  {step.audioLineEn ? (
                    <Pressable
                      style={styles.bubbleBtn}
                      onPress={() =>
                        speakStoryLine(
                          activeStory,
                          step.speakerId ?? 'narrator',
                          step.audioLineEn!,
                          audioKey
                        )
                      }
                    >
                      <Ionicons
                        name={playingId === audioKey ? 'stop' : 'volume-high'}
                        size={14}
                        color={colors.accentText}
                      />
                      <Text style={styles.bubbleBtnText}>Escuchar</Text>
                    </Pressable>
                  ) : null}
                </View>

                <Text style={styles.quizPrompt}>{step.promptEs}</Text>
                {step.displayMaskedEn ? (
                  <Text style={styles.maskedLine}>"{step.displayMaskedEn}"</Text>
                ) : null}

                <View style={styles.optionsCol}>
                  {step.options.map((opt, oIdx) => {
                    const isCorrect = oIdx === step.correctIndex;
                    const isPicked = chosen === oIdx;
                    return (
                      <Pressable
                        key={oIdx}
                        disabled={answered}
                        style={[
                          styles.optionBtn,
                          answered && isCorrect && styles.optionBtnCorrect,
                          answered &&
                            isPicked &&
                            !isCorrect &&
                            styles.optionBtnWrong,
                        ]}
                        onPress={() => {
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
                        <Text
                          style={[
                            styles.optionText,
                            answered && isCorrect && { color: colors.success },
                            answered &&
                              isPicked &&
                              !isCorrect && { color: colors.warning },
                          ]}
                        >
                          {opt}
                        </Text>
                        {answered && isCorrect ? (
                          <Ionicons
                            name="checkmark-circle"
                            size={16}
                            color={colors.success}
                          />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>

                {answered ? (
                  <View
                    style={
                      chosen === step.correctIndex
                        ? styles.feedbackOk
                        : styles.feedbackWarn
                    }
                  >
                    <Text
                      style={[
                        styles.feedbackText,
                        {
                          color:
                            chosen === step.correctIndex
                              ? colors.success
                              : colors.warning,
                        },
                      ]}
                    >
                      {step.feedbackEs}
                    </Text>
                  </View>
                ) : null}
              </View>
            );
          })}

          {inFinale ? (
            <View style={styles.finaleWrap}>
              <View style={styles.finaleCard}>
                <View style={styles.badgeRow}>
                  <Text style={styles.finaleTitle}>
                    Empareja el vocabulario
                  </Text>
                  <View style={styles.levelBadge}>
                    <Text style={styles.levelBadgeText}>
                      {Object.keys(matchedPairIds).length}/
                      {activeStory.matchPairs.length}
                    </Text>
                  </View>
                </View>

                <View style={styles.matchColumns}>
                  <View style={[styles.flex1, styles.matchCol]}>
                    {activeStory.matchPairs.map((pair) => {
                      const matched = Boolean(matchedPairIds[pair.id]);
                      const selected = selectedEnId === pair.id;
                      return (
                        <Pressable
                          key={pair.id}
                          style={[
                            styles.matchChip,
                            selected && styles.matchChipSelected,
                            matched && styles.matchChipMatched,
                          ]}
                          onPress={() => {
                            speakQuickWord(activeStory, 'narrator', pair.en);
                            if (!matched) {
                              setSelectedEnId(selected ? null : pair.id);
                            }
                          }}
                        >
                          <Text
                            style={[
                              styles.matchChipText,
                              styles.flex1,
                              selected && { color: colors.accentText },
                              matched && { color: colors.success },
                            ]}
                          >
                            {pair.en}
                          </Text>
                          <Ionicons
                            name="volume-medium-outline"
                            size={15}
                            color={
                              matched
                                ? colors.success
                                : selected
                                  ? colors.accentText
                                  : colors.textMuted
                            }
                          />
                        </Pressable>
                      );
                    })}
                  </View>

                  <View style={[styles.flex1, styles.matchCol]}>
                    {shuffledEsPairs.map((pair) => {
                      const matched = Boolean(matchedPairIds[pair.id]);
                      const isErr = matchErrorId === pair.id;
                      return (
                        <Pressable
                          key={pair.id}
                          disabled={matched}
                          style={[
                            styles.matchChip,
                            matched && styles.matchChipMatched,
                            isErr && styles.matchChipError,
                          ]}
                          onPress={() => void handlePickSpanishMatch(pair.id)}
                        >
                          <Text
                            style={[
                              styles.matchChipText,
                              matched && { color: colors.success },
                              isErr && { color: colors.danger },
                            ]}
                          >
                            {pair.es}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </View>

              {finaleDone ? (
                <>
                  <View style={styles.completeCard}>
                    <Text style={styles.completeTitle}>
                      ¡Historia completada!{' '}
                      {xpAwardedThisRun > 0 ? `+${xpAwardedThisRun} XP` : ''}
                    </Text>
                    <Text style={styles.completeText}>
                      Has terminado "{activeStory.titleEs}" y fijado las 5
                      palabras clave.
                    </Text>
                  </View>

                  {activeStory.curiousFactEs ? (
                    <View style={styles.factBox}>
                      <Text style={styles.factKicker}>¿SABÍAS QUÉ?</Text>
                      <Text style={styles.factText}>
                        {activeStory.curiousFactEs}
                      </Text>
                    </View>
                  ) : null}

                  <View style={styles.finaleCard}>
                    <Text style={styles.finaleTitle}>
                      Práctica oral rápida (opcional)
                    </Text>

                    <View style={styles.subBox}>
                      <Text style={styles.subLabel}>
                        1. Repite la frase emblemática:
                      </Text>
                      <Text style={styles.subQuote}>
                        "{activeStory.shadowingLineEn}"
                      </Text>
                      <Text style={styles.subHint}>
                        {activeStory.shadowingLineEs}
                      </Text>
                      <View style={styles.bubbleActions}>
                        <Pressable
                          style={styles.bubbleBtn}
                          onPress={() =>
                            speakStoryLine(
                              activeStory,
                              activeStory.shadowingSpeakerId,
                              activeStory.shadowingLineEn,
                              'shadow:native'
                            )
                          }
                        >
                          <Ionicons
                            name={
                              playingId === 'shadow:native'
                                ? 'stop'
                                : 'volume-high'
                            }
                            size={14}
                            color={colors.accentText}
                          />
                          <Text style={styles.bubbleBtnText}>Nativo</Text>
                        </Pressable>

                        {recTarget === 'shadow' ? (
                          <Pressable
                            style={[
                              styles.bubbleBtn,
                              { backgroundColor: colors.accent },
                            ]}
                            onPress={() => void handleStopRec()}
                          >
                            <Ionicons
                              name="stop"
                              size={14}
                              color={colors.onAccent}
                            />
                            <Text
                              style={[
                                styles.bubbleBtnText,
                                { color: colors.onAccent },
                              ]}
                            >
                              Parar ({(recStatus.durationMs / 1000).toFixed(1)}s)
                            </Text>
                          </Pressable>
                        ) : (
                          <Pressable
                            style={styles.bubbleBtn}
                            disabled={
                              recTarget !== null || busyAction !== null
                            }
                            onPress={() => void handleStartRec('shadow')}
                          >
                            <Ionicons
                              name="mic"
                              size={14}
                              color={colors.accentText}
                            />
                            <Text style={styles.bubbleBtnText}>Grabar</Text>
                          </Pressable>
                        )}

                        {shadowClip ? (
                          <Pressable
                            style={[
                              styles.bubbleBtn,
                              {
                                borderColor: colors.success,
                                borderWidth: 1,
                              },
                            ]}
                            onPress={() =>
                              void handlePlayClip(shadowClip, 'shadow:self')
                            }
                          >
                            <Ionicons
                              name="mic"
                              size={14}
                              color={colors.success}
                            />
                            <Text
                              style={[
                                styles.bubbleBtnText,
                                { color: colors.success },
                              ]}
                            >
                              {playingId === 'shadow:self'
                                ? 'Detener'
                                : 'Mi voz'}
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>
                    </View>

                    <View style={styles.subBox}>
                      <Text style={styles.subLabel}>
                        2. Responde en inglés (IA opcional):
                      </Text>
                      <Text style={styles.subQuote}>
                        {activeStory.reflectionPromptEn}
                      </Text>
                      <Text style={styles.subHint}>
                        {activeStory.reflectionPromptEs}
                      </Text>

                      {!reflectionTurn ? (
                        recTarget === 'reflection' ? (
                          <View style={styles.recBox}>
                            <AudioWaveform
                              level={recStatus.level}
                              durationMs={recStatus.durationMs}
                              label="Grabando tu opinión..."
                            />
                            <Pressable
                              style={styles.startBtn}
                              onPress={() => void handleStopRec()}
                            >
                              <Ionicons
                                name="send"
                                size={14}
                                color={colors.onAccent}
                              />
                              <Text style={styles.startBtnText}>
                                Enviar audio
                              </Text>
                            </Pressable>
                          </View>
                        ) : (
                          <View style={styles.reflInputRow}>
                            <TextInput
                              style={styles.textInput}
                              value={reflectionInput}
                              onChangeText={setReflectionInput}
                              placeholder="Tu opinión en inglés..."
                              placeholderTextColor={colors.textMuted}
                              editable={busyAction === null}
                            />
                            <Pressable
                              style={[
                                styles.sendMiniBtn,
                                reflectionInput.trim()
                                  ? { backgroundColor: colors.accent }
                                  : {
                                      backgroundColor: colors.surface1,
                                      borderColor: colors.borderButton,
                                      borderWidth: 1,
                                    },
                              ]}
                              disabled={
                                !reflectionInput.trim() || busyAction !== null
                              }
                              onPress={() => void submitReflection()}
                            >
                              {busyAction === 'reflection' ? (
                                <ActivityIndicator
                                  size="small"
                                  color={colors.onAccent}
                                />
                              ) : (
                                <Ionicons
                                  name="send"
                                  size={16}
                                  color={
                                    reflectionInput.trim()
                                      ? colors.onAccent
                                      : colors.textMuted
                                  }
                                />
                              )}
                            </Pressable>
                            <Pressable
                              style={styles.micMiniBtn}
                              disabled={
                                busyAction !== null || recTarget !== null
                              }
                              onPress={() => void handleStartRec('reflection')}
                            >
                              <Ionicons
                                name="mic"
                                size={18}
                                color={colors.onAccent}
                              />
                            </Pressable>
                          </View>
                        )
                      ) : (
                        <View style={styles.reflChatStack}>
                          <View style={[styles.bubble, styles.userBubble]}>
                            <InteractiveUserText
                              text={reflectionTurn.userText}
                              wordCorrections={reflectionTurn.wordCorrections}
                              corrections={reflectionTurn.corrections}
                            />
                            <View style={styles.bubbleActions}>
                              {reflectionTurn.userAudio ? (
                                <Pressable
                                  style={styles.bubbleBtn}
                                  onPress={() =>
                                    void handlePlayClip(
                                      reflectionTurn.userAudio!,
                                      'refl:self'
                                    )
                                  }
                                >
                                  <Ionicons
                                    name="mic"
                                    size={13}
                                    color={colors.success}
                                  />
                                  <Text
                                    style={[
                                      styles.bubbleBtnText,
                                      { color: colors.success },
                                    ]}
                                  >
                                    Mi voz
                                  </Text>
                                </Pressable>
                              ) : null}

                              {!reflectionTurn.isUnintelligibleAudio ? (
                                <Pressable
                                  style={styles.bubbleBtn}
                                  disabled={busyAction === 'explain'}
                                  onPress={() => void handleExplainReflection()}
                                >
                                  {busyAction === 'explain' ? (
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
                                    {reflectionTurn.explanation
                                      ? reflectionTurn.showExplanation
                                        ? 'Ocultar'
                                        : 'Ver explicación'
                                      : 'Explicar mi respuesta'}
                                  </Text>
                                </Pressable>
                              ) : (
                                <Pressable
                                  style={styles.bubbleBtn}
                                  disabled={busyAction !== null || recTarget !== null}
                                  onPress={() => {
                                    setReflectionTurn(null);
                                    void handleStartRec('reflection');
                                  }}
                                >
                                  <Ionicons
                                    name="mic"
                                    size={14}
                                    color={colors.accentText}
                                  />
                                  <Text style={styles.bubbleBtnText}>
                                    Reintentar voz
                                  </Text>
                                </Pressable>
                              )}
                            </View>
                          </View>

                          {reflectionTurn.correctedFullSentenceEn &&
                          !reflectionTurn.isUnintelligibleAudio ? (
                            <CorrectedSentencePracticeCard
                              sentence={reflectionTurn.correctedFullSentenceEn}
                              isSpeaking={playingId === 'refl:corrected'}
                              isLoadingTts={loadingTtsId === 'refl:corrected'}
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
                                  prev
                                    ? { ...prev, showExplanation: false }
                                    : prev
                                )
                              }
                            />
                          ) : null}

                          <View style={[styles.bubble, styles.botBubble]}>
                            <InteractiveBotText
                              text={reflectionTurn.replyEn}
                              vocabHighlights={reflectionTurn.vocabHighlights}
                              onSpeakPhrase={(phrase) =>
                                speakQuickWord(activeStory, 'narrator', phrase)
                              }
                            />
                            <View style={styles.translationBox}>
                              <Text style={styles.translationText}>
                                {reflectionTurn.replyEs}
                              </Text>
                            </View>
                          </View>
                        </View>
                      )}
                    </View>

                    <View style={styles.cardActionsRow}>
                      <Pressable
                        style={[styles.startBtn, styles.flex1]}
                        onPress={() => void handleRepasarStory(activeStory)}
                      >
                        <Ionicons
                          name="refresh"
                          size={15}
                          color={colors.onAccent}
                        />
                        <Text style={styles.startBtnText}>Repasar</Text>
                      </Pressable>
                      <Pressable
                        style={styles.repasarBtn}
                        onPress={() => {
                          void stopTutorSpeech();
                          setActiveStory(null);
                        }}
                      >
                        <Text style={styles.repasarBtnText}>
                          Otras historias
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                </>
              ) : null}
            </View>
          ) : null}

          {errorBanner ? (
            <View style={styles.bannerError}>
              <Text style={styles.bannerErrorText}>{errorBanner}</Text>
            </View>
          ) : null}
        </ScrollView>

        {!inFinale ? (
          <View style={styles.footer}>
            <Pressable
              style={[
                styles.startBtn,
                waitingForQuiz && { backgroundColor: colors.surface2 },
              ]}
              disabled={waitingForQuiz}
              onPress={handleAdvanceStep}
            >
              <Text
                style={[
                  styles.startBtnText,
                  waitingForQuiz && { color: colors.textMuted },
                ]}
              >
                {waitingForQuiz
                  ? 'Elige una respuesta para continuar'
                  : currentStep + 1 >= activeStory.steps.length
                  ? 'Ir al reto final'
                  : 'Continuar'}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.bg },
  flex1: { flex: 1 },
  catalogContent: { padding: 16, gap: 14, paddingBottom: 32 },
  catalogHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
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
    marginTop: 4,
  },
  filterRow: { gap: 8 },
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
  cardsStack: { gap: 12 },
  storyCard: {
    backgroundColor: colors.surface2,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  storyTop: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  storyHeadMeta: { flex: 1, gap: 3 },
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
    paddingVertical: 3,
  },
  doneBadgeText: {
    color: colors.success,
    fontSize: 11,
    fontWeight: '800',
  },
  storyTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '800',
    marginTop: 2,
  },
  storyEnSub: { color: colors.textSecondary, fontSize: 12 },
  storyTeaser: {
    color: colors.textButtonNeutral,
    fontSize: 13,
    lineHeight: 18,
  },
  cardProgressTrack: {
    height: 4,
    backgroundColor: colors.surface1,
    borderRadius: 999,
    overflow: 'hidden',
  },
  cardProgressFill: { height: '100%', borderRadius: 999 },
  cardActionsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  startBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  startBtnText: { color: colors.onAccent, fontSize: 13, fontWeight: '800' },
  repasarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: colors.surface1,
    borderColor: colors.borderButton,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 12,
  },
  repasarBtnText: {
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
  headerTitle: { color: colors.textPrimary, fontSize: 13, fontWeight: '800' },
  headerSub: { color: colors.textSecondary, fontSize: 11 },
  speedRow: { flexDirection: 'row', gap: 4 },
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
  speedTextActive: { color: colors.accentText },
  track: { height: 3, backgroundColor: colors.surface2 },
  fill: { height: '100%' },
  chatContent: { padding: 14, gap: 12, paddingBottom: 24 },
  narratorCard: {
    backgroundColor: colors.surface1,
    borderColor: colors.border,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 14,
    padding: 12,
  },
  msgRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  bubble: { borderRadius: 16, padding: 12, gap: 6 },
  botBubble: {
    flex: 1,
    backgroundColor: colors.surface2,
    borderColor: colors.border,
    borderWidth: 1,
  },
  userBubble: {
    backgroundColor: colors.userBubbleBg,
    borderColor: colors.userBubbleBorder,
    borderWidth: 1,
  },
  speakerName: {
    color: colors.accentText,
    fontSize: 11,
    fontWeight: '800',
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
    marginTop: 4,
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
  bubbleBtnText: { color: colors.textPrimary, fontSize: 11, fontWeight: '600' },
  quizCard: {
    backgroundColor: colors.surface1,
    borderColor: colors.userBubbleBorder,
    borderWidth: 1,
    borderRadius: 14,
    padding: 13,
    gap: 10,
  },
  quizPrompt: { color: colors.textPrimary, fontSize: 14, fontWeight: '700' },
  maskedLine: { color: colors.textSecondary, fontSize: 13, fontStyle: 'italic' },
  optionsCol: { gap: 7 },
  optionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: colors.surface2,
    borderColor: colors.borderButton,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  optionBtnCorrect: {
    backgroundColor: colors.successSoft,
    borderColor: colors.success,
  },
  optionBtnWrong: {
    backgroundColor: colors.warningSoft,
    borderColor: colors.warning,
  },
  optionText: { color: colors.textPrimary, fontSize: 13, flex: 1 },
  feedbackOk: {
    backgroundColor: colors.successSoft,
    borderRadius: 8,
    padding: 8,
  },
  feedbackWarn: {
    backgroundColor: colors.warningSoft,
    borderRadius: 8,
    padding: 8,
  },
  feedbackText: { fontSize: 12, fontWeight: '600', lineHeight: 17 },
  finaleWrap: { gap: 12 },
  finaleCard: {
    backgroundColor: colors.surface1,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 10,
  },
  finaleTitle: { color: colors.textPrimary, fontSize: 14, fontWeight: '800' },
  matchColumns: { flexDirection: 'row', gap: 8 },
  matchCol: { gap: 7 },
  matchChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    backgroundColor: colors.surface2,
    borderColor: colors.borderButton,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  matchChipSelected: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  matchChipMatched: {
    backgroundColor: colors.successSoft,
    borderColor: 'transparent',
    opacity: 0.72,
  },
  matchChipError: {
    backgroundColor: colors.dangerSoft,
    borderColor: colors.danger,
  },
  matchChipText: { color: colors.textPrimary, fontSize: 12, fontWeight: '700' },
  completeCard: {
    backgroundColor: colors.successSoft,
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  completeTitle: { color: colors.success, fontSize: 15, fontWeight: '800' },
  completeText: { color: colors.textPrimary, fontSize: 13, lineHeight: 19 },
  factBox: {
    backgroundColor: colors.warningSoft,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  factKicker: { color: colors.warning, fontSize: 11, fontWeight: '800' },
  factText: { color: colors.textPrimary, fontSize: 13, lineHeight: 18 },
  subBox: {
    backgroundColor: colors.surface2,
    borderRadius: 10,
    padding: 10,
    gap: 5,
  },
  subLabel: { color: colors.textSecondary, fontSize: 11, fontWeight: '700' },
  subQuote: { color: colors.textPrimary, fontSize: 13, fontWeight: '700' },
  subHint: { color: colors.textMuted, fontSize: 12 },
  recBox: { gap: 8, marginTop: 4 },
  reflInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  micMiniBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textInput: {
    flex: 1,
    backgroundColor: colors.bg,
    borderColor: colors.borderButton,
    borderWidth: 1,
    borderRadius: 10,
    color: colors.textPrimary,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
  },
  sendMiniBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reflChatStack: { gap: 8, marginTop: 6 },
  bannerError: {
    backgroundColor: colors.dangerSoft,
    borderRadius: 10,
    padding: 10,
  },
  bannerErrorText: { color: colors.danger, fontSize: 13, fontWeight: '600' },
  footer: {
    backgroundColor: colors.surface1,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    padding: 10,
  },
});
