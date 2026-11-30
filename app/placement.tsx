import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AudioWaveform } from '../src/components/AudioWaveform';
import { getEnvStatus } from '../src/config/env';
import { useDb } from '../src/db/DbProvider';
import {
  applyPlacementResult,
  computeLocalPlacementLevel,
  createPlacementState,
  getNextWrittenQuestion,
  getSpeakingPromptsForLevel,
  PLACEMENT_SPEAKING_STEPS,
  PLACEMENT_TOTAL_STEPS,
  PLACEMENT_WRITTEN_STEPS,
  submitWrittenAnswer,
  type ApplyPlacementResultOutput,
  type PlacementState,
} from '../src/domain/placementEngine';
import type { CEFRLevel } from '../src/domain/types';
import {
  createManualAudioRecorder,
  type RecordedAudioClip,
  type RecordingProgressStatus,
} from '../src/services/audioService';
import { createGeminiService } from '../src/services/geminiService';
import {
  DEFAULT_GEMINI_TTS_VOICE,
  speakTutorText,
  stopTutorSpeech,
} from '../src/services/ttsService';
import { COLORS } from '../src/theme/colors';

type ScreenStage = 'intro' | 'test' | 'evaluating' | 'result';

interface PlacementSpeakingSubmission {
  text?: string;
  audio?: RecordedAudioClip;
}

export default function PlacementScreen() {
  const router = useRouter();
  const { db, profile, refresh } = useDb();
  const envStatus = getEnvStatus();

  const [stage, setStage] = useState<ScreenStage>('intro');
  const [state, setState] = useState<PlacementState>(() =>
    createPlacementState()
  );
  const [speakingIndex, setSpeakingIndex] = useState(0);
  const [speakingDraft, setSpeakingDraft] = useState('');
  const [currentAudioClip, setCurrentAudioClip] =
    useState<RecordedAudioClip | null>(null);
  const [speakingSubmissions, setSpeakingSubmissions] = useState<
    PlacementSpeakingSubmission[]
  >([]);

  const [isRecording, setIsRecording] = useState(false);
  const [recStatus, setRecStatus] = useState<RecordingProgressStatus>({
    durationMs: 0,
    level: 0,
  });

  const [resultInfo, setResultInfo] = useState<{
    applied: ApplyPlacementResultOutput;
    rationale: string;
  } | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const recorderRef = useRef(createManualAudioRecorder());

  useEffect(() => {
    const recorder = recorderRef.current;
    return () => {
      void recorder.cancelRecording();
      void stopTutorSpeech();
    };
  }, []);

  const currentQuestion = useMemo(
    () => getNextWrittenQuestion(state),
    [state]
  );

  const speakingPrompts = useMemo(
    () => getSpeakingPromptsForLevel(state.provisionalLevel),
    [state.provisionalLevel]
  );

  const speakPrompt = useCallback(
    (promptText: string) => {
      const gemini =
        (profile?.tts_engine ?? 'gemini_tts') === 'gemini_tts' &&
        envStatus.configured &&
        db
          ? createGeminiService({
              db,
              defaultModel: profile?.preferred_model ?? envStatus.activeModel,
            })
          : null;

      void speakTutorText(promptText, {
        rate: profile?.speech_rate ?? 0.9,
        language: profile?.base_accent ?? 'en-US',
        engine: profile?.tts_engine ?? 'gemini_tts',
        geminiVoice: profile?.gemini_tts_voice ?? DEFAULT_GEMINI_TTS_VOICE,
        localVoiceId: profile?.tts_voice_id,
        geminiService: gemini,
      });
    },
    [
      db,
      envStatus.activeModel,
      envStatus.configured,
      profile?.base_accent,
      profile?.gemini_tts_voice,
      profile?.preferred_model,
      profile?.speech_rate,
      profile?.tts_engine,
      profile?.tts_voice_id,
    ]
  );

  const handleStopRecording = useCallback(async () => {
    if (!recorderRef.current.isRecording) return;
    try {
      const clip = await recorderRef.current.stopRecording();
      setCurrentAudioClip(clip);
      setErrorText(null);
    } catch (err) {
      setErrorText(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar la grabación.'
      );
    } finally {
      setIsRecording(false);
    }
  }, []);

  const handleStartRecording = async () => {
    if (isRecording) {
      await handleStopRecording();
      return;
    }
    setErrorText(null);
    setRecStatus({ durationMs: 0, level: 0 });
    try {
      await recorderRef.current.startRecording({
        onStatus: setRecStatus,
        onMaxDurationReached: () => {
          void handleStopRecording();
        },
      });
      setIsRecording(true);
    } catch (err) {
      setIsRecording(false);
      setErrorText(
        err instanceof Error
          ? err.message
          : 'No se pudo iniciar la grabación de micrófono.'
      );
    }
  };

  const handleCancelRecording = async () => {
    await recorderRef.current.cancelRecording();
    setIsRecording(false);
  };

  const handleStartFromScratchA0 = async () => {
    if (!db) return;
    setErrorText(null);
    setStage('evaluating');
    try {
      const applied = await applyPlacementResult(db, { cefrLevel: 'A0' });
      await refresh();
      setResultInfo({
        applied,
        rationale:
          'Has elegido empezar desde cero absoluto (A0). Desbloqueamos A0-01 para construir bases sólidas desde el primer sonido.',
      });
      setStage('result');
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : 'Error guardando nivel A0.'
      );
      setStage('intro');
    }
  };

  const handleStartAdaptive = () => {
    setErrorText(null);
    setState(createPlacementState());
    setSpeakingIndex(0);
    setSpeakingDraft('');
    setCurrentAudioClip(null);
    setSpeakingSubmissions([]);
    setStage('test');
  };

  const handleWrittenOption = (optionIndex: number) => {
    if (!currentQuestion) return;
    const { nextState } = submitWrittenAnswer(
      state,
      currentQuestion.id,
      optionIndex
    );
    setState(nextState);
    if (nextState.phase === 'speaking') {
      const firstPrompt = getSpeakingPromptsForLevel(
        nextState.provisionalLevel
      )[0];
      speakPrompt(firstPrompt);
    }
  };

  const handleSubmitSpeakingStep = async () => {
    if (isRecording) {
      setErrorText('Detén la grabación actual antes de continuar.');
      return;
    }

    const trimmed = speakingDraft.trim();
    if (!currentAudioClip && !trimmed) {
      setErrorText(
        'Graba una respuesta de voz o escribe brevemente en inglés para continuar.'
      );
      return;
    }

    setErrorText(null);
    const nextSubmissions: PlacementSpeakingSubmission[] = [
      ...speakingSubmissions,
      {
        ...(trimmed ? { text: trimmed } : {}),
        ...(currentAudioClip ? { audio: currentAudioClip } : {}),
      },
    ];
    setSpeakingSubmissions(nextSubmissions);
    setSpeakingDraft('');
    setCurrentAudioClip(null);

    if (speakingIndex + 1 < PLACEMENT_SPEAKING_STEPS) {
      const nextIdx = speakingIndex + 1;
      setSpeakingIndex(nextIdx);
      speakPrompt(speakingPrompts[nextIdx]);
      return;
    }

    if (!db) return;
    setStage('evaluating');

    const localTextFallbacks = nextSubmissions.map(
      (sub) =>
        sub.text ??
        (sub.audio
          ? 'Spoken audio sample provided by learner for oral placement check.'
          : '')
    );

    let finalLevel: CEFRLevel = computeLocalPlacementLevel(
      state,
      localTextFallbacks
    );
    let rationale = `Nivel estimado en base a tu examen adaptativo (banda provisional ${state.provisionalLevel}) y tus 3 respuestas de producción oral.`;

    if (envStatus.configured) {
      try {
        const gemini = createGeminiService({
          db,
          defaultModel: profile?.preferred_model ?? envStatus.activeModel,
        });
        const aiEval = await gemini.evaluatePlacementSpeaking({
          provisionalLevel: state.provisionalLevel,
          promptsAndAnswers: speakingPrompts.map((prompt, idx) => ({
            prompt,
            textAnswer: nextSubmissions[idx]?.text,
            audio: nextSubmissions[idx]?.audio
              ? {
                  base64: nextSubmissions[idx].audio.base64,
                  mimeType: nextSubmissions[idx].audio.mimeType,
                  durationMs: nextSubmissions[idx].audio.durationMs,
                }
              : undefined,
          })),
        });
        finalLevel = aiEval.data.estimated_cefr;
        rationale = `${aiEval.data.rationale_es} (Pronunciación ${aiEval.data.pronunciation_score}/100 · Fluidez ${aiEval.data.fluency_score}/100 · Gramática ${aiEval.data.grammar_score}/100)`;
      } catch {
        // Offline / quota-safe fallback: keep deterministic local placement result
      }
    }

    const applied = await applyPlacementResult(db, { cefrLevel: finalLevel });
    await refresh();
    setResultInfo({ applied, rationale });
    setStage('result');
  };

  const currentStepNumber =
    state.phase === 'written'
      ? state.answers.length + 1
      : PLACEMENT_WRITTEN_STEPS + speakingIndex + 1;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        {stage === 'intro' ? (
          <View style={styles.block}>
            <Text style={styles.kicker}>ONBOARDING · EXAMEN DE NIVEL</Text>
            <Text style={styles.title}>¿Cuál es tu punto de partida?</Text>
            <Text style={styles.subtitle}>
              Para no hacerte repetir temas que ya dominas, haremos un examen
              adaptativo rápido de 10 pasos (7 preguntas escalonadas + 3
              respuestas habladas por micrófono). Las unidades por debajo de tu
              nivel quedarán marcadas automáticamente como dominadas.
            </Text>

            <Pressable
              style={styles.primaryButton}
              onPress={handleStartAdaptive}
            >
              <Ionicons name="sparkles-outline" size={20} color={COLORS.bg} />
              <Text style={styles.primaryButtonText}>
                Iniciar examen adaptativo (10 pasos)
              </Text>
            </Pressable>

            <Pressable
              style={styles.secondaryButton}
              onPress={() => void handleStartFromScratchA0()}
            >
              <Text style={styles.secondaryButtonText}>
                Empiezo desde cero absoluto (A0)
              </Text>
            </Pressable>

            {errorText ? (
              <Text style={styles.errorText}>{errorText}</Text>
            ) : null}
          </View>
        ) : null}

        {stage === 'test' ? (
          <View style={styles.block}>
            <View style={styles.progressTop}>
              <Text style={styles.stepLabel}>
                Paso {currentStepNumber} de {PLACEMENT_TOTAL_STEPS}
              </Text>
              <Text style={styles.bandBadge}>
                {state.phase === 'written'
                  ? `Evaluando ${currentQuestion?.level ?? state.provisionalLevel}`
                  : `Producción oral · ${state.provisionalLevel}`}
              </Text>
            </View>
            <View style={styles.track}>
              <View
                style={[
                  styles.fill,
                  {
                    width: `${Math.round(
                      (currentStepNumber / PLACEMENT_TOTAL_STEPS) * 100
                    )}%`,
                  },
                ]}
              />
            </View>

            {state.phase === 'written' && currentQuestion ? (
              <View style={styles.card}>
                <Text style={styles.skillTag}>
                  {currentQuestion.skill.toUpperCase()}
                </Text>
                <Text style={styles.questionPrompt}>
                  {currentQuestion.prompt}
                </Text>
                <View style={styles.optionsList}>
                  {currentQuestion.options.map((opt, idx) => (
                    <Pressable
                      key={`${currentQuestion.id}-${idx}`}
                      style={styles.optionButton}
                      onPress={() => handleWrittenOption(idx)}
                    >
                      <Text style={styles.optionLetter}>
                        {String.fromCharCode(65 + idx)}
                      </Text>
                      <Text style={styles.optionText}>{opt}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            {state.phase === 'speaking' ? (
              <View style={styles.card}>
                <View style={styles.speakingHeader}>
                  <Text style={styles.skillTag}>
                    RESPUESTA HABLADA {speakingIndex + 1} /{' '}
                    {PLACEMENT_SPEAKING_STEPS}
                  </Text>
                  <Pressable
                    style={styles.listenSmall}
                    onPress={() => speakPrompt(speakingPrompts[speakingIndex])}
                  >
                    <Ionicons
                      name="volume-high-outline"
                      size={16}
                      color={COLORS.accent}
                    />
                    <Text style={styles.listenSmallText}>Escuchar</Text>
                  </Pressable>
                </View>

                <Text style={styles.questionPrompt}>
                  {speakingPrompts[speakingIndex]}
                </Text>

                {isRecording ? (
                  <View style={styles.recordingBox}>
                    <AudioWaveform
                      level={recStatus.level}
                      durationMs={recStatus.durationMs}
                      label="Grabando audio..."
                    />
                    <View style={styles.recordingActions}>
                      <Pressable
                        style={styles.stopRecordBtn}
                        onPress={() => void handleStopRecording()}
                      >
                        <Ionicons name="stop" size={16} color={COLORS.bg} />
                        <Text style={styles.stopRecordText}>
                          Detener y guardar audio
                        </Text>
                      </Pressable>
                      <Pressable
                        style={styles.cancelRecordBtn}
                        onPress={() => void handleCancelRecording()}
                      >
                        <Text style={styles.cancelRecordText}>Cancelar</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <View style={styles.micSection}>
                    <Pressable
                      style={styles.recordVoiceBtn}
                      onPress={() => void handleStartRecording()}
                    >
                      <Ionicons name="mic" size={20} color={COLORS.bg} />
                      <Text style={styles.recordVoiceText}>
                        {currentAudioClip
                          ? 'Volver a grabar respuesta por voz'
                          : 'Tocar para grabar respuesta (Voz)'}
                      </Text>
                    </Pressable>

                    {currentAudioClip ? (
                      <View style={styles.clipReadyPill}>
                        <Ionicons
                          name="checkmark-circle"
                          size={16}
                          color={COLORS.success}
                        />
                        <Text style={styles.clipReadyText}>
                          Audio listo (
                          {(currentAudioClip.durationMs / 1000).toFixed(1)}s ·
                          M4A 16 kHz)
                        </Text>
                      </View>
                    ) : null}
                  </View>
                )}

                <Text style={styles.helperNote}>
                  Opcional (respaldo escrito): puedes complementar o responder en
                  texto si no puedes usar el micrófono ahora.
                </Text>

                <TextInput
                  style={styles.textArea}
                  value={speakingDraft}
                  onChangeText={setSpeakingDraft}
                  placeholder="Optional text backup in English..."
                  placeholderTextColor={COLORS.textMuted}
                  multiline
                  textAlignVertical="top"
                />

                {errorText ? (
                  <Text style={styles.errorText}>{errorText}</Text>
                ) : null}

                <Pressable
                  style={styles.primaryButton}
                  onPress={() => void handleSubmitSpeakingStep()}
                >
                  <Text style={styles.primaryButtonText}>
                    {speakingIndex + 1 < PLACEMENT_SPEAKING_STEPS
                      ? 'Siguiente pregunta →'
                      : 'Finalizar examen y calcular nivel'}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : null}

        {stage === 'evaluating' ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={COLORS.accent} />
            <Text style={styles.title}>Calibrando tu nivel MCER...</Text>
            <Text style={styles.subtitle}>
              Analizando tu pronunciación real y desbloqueando tu unidad inicial
              exacta en SQLite.
            </Text>
          </View>
        ) : null}

        {stage === 'result' && resultInfo ? (
          <View style={styles.block}>
            <View style={styles.resultBadge}>
              <Text style={styles.resultLevel}>
                {resultInfo.applied.cefrLevel}
              </Text>
              <Text style={styles.resultSub}>Nivel MCER asignado</Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.resultHeading}>
                Unidad inicial: {resultInfo.applied.startUnitId}
              </Text>
              <Text style={styles.subtitle}>{resultInfo.rationale}</Text>
              <View style={styles.statsRow}>
                <View style={styles.statPill}>
                  <Text style={styles.statNum}>
                    {resultInfo.applied.masteredCount}
                  </Text>
                  <Text style={styles.statLabel}>Unidades ya dominadas</Text>
                </View>
                <View style={styles.statPill}>
                  <Text style={styles.statNum}>
                    {resultInfo.applied.lockedCount}
                  </Text>
                  <Text style={styles.statLabel}>Próximas por delante</Text>
                </View>
              </View>
            </View>

            <Pressable
              style={styles.primaryButton}
              onPress={() => router.replace('/(tabs)/tutor')}
            >
              <Text style={styles.primaryButtonText}>
                Ir a mi Sesión de Tutor →
              </Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  container: {
    padding: 20,
    flexGrow: 1,
    justifyContent: 'center',
  },
  block: {
    gap: 16,
  },
  centerBox: {
    alignItems: 'center',
    gap: 12,
    paddingVertical: 40,
  },
  kicker: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 26,
    fontWeight: '800',
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontSize: 14,
    lineHeight: 21,
  },
  progressTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stepLabel: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  bandBadge: {
    color: COLORS.accent,
    backgroundColor: COLORS.accentSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    fontSize: 12,
    fontWeight: '700',
  },
  track: {
    height: 8,
    backgroundColor: COLORS.card,
    borderRadius: 999,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    backgroundColor: COLORS.accent,
  },
  card: {
    backgroundColor: COLORS.card,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 18,
    gap: 14,
  },
  skillTag: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  questionPrompt: {
    color: COLORS.textPrimary,
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 24,
  },
  optionsList: {
    gap: 10,
  },
  optionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.bg,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  optionLetter: {
    color: COLORS.accent,
    fontWeight: '800',
    fontSize: 14,
    width: 20,
  },
  optionText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    flex: 1,
    lineHeight: 20,
  },
  speakingHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  listenSmall: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.accentSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  listenSmallText: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '700',
  },
  micSection: {
    gap: 8,
  },
  recordVoiceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 14,
  },
  recordVoiceText: {
    color: COLORS.bg,
    fontSize: 14,
    fontWeight: '800',
  },
  recordingBox: {
    gap: 8,
  },
  recordingActions: {
    flexDirection: 'row',
    gap: 8,
  },
  stopRecordBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.danger,
    borderRadius: 10,
    paddingVertical: 11,
  },
  stopRecordText: {
    color: COLORS.bg,
    fontSize: 13,
    fontWeight: '800',
  },
  cancelRecordBtn: {
    backgroundColor: COLORS.bg,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  cancelRecordText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  clipReadyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.successSoft,
    borderColor: COLORS.success,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  clipReadyText: {
    color: COLORS.success,
    fontSize: 12,
    fontWeight: '700',
  },
  helperNote: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  textArea: {
    backgroundColor: COLORS.bg,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 12,
    color: COLORS.textPrimary,
    fontSize: 14,
    minHeight: 84,
    padding: 12,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 15,
    paddingHorizontal: 16,
  },
  primaryButtonText: {
    color: COLORS.bg,
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
  },
  secondaryButton: {
    backgroundColor: COLORS.card,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  resultBadge: {
    alignSelf: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.successSoft,
    borderColor: COLORS.success,
    borderWidth: 2,
    borderRadius: 20,
    paddingHorizontal: 28,
    paddingVertical: 16,
  },
  resultLevel: {
    color: COLORS.success,
    fontSize: 38,
    fontWeight: '900',
  },
  resultSub: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  resultHeading: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '800',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  statPill: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
  },
  statNum: {
    color: COLORS.accent,
    fontSize: 22,
    fontWeight: '800',
  },
  statLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
    textAlign: 'center',
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 13,
    fontWeight: '600',
  },
});
