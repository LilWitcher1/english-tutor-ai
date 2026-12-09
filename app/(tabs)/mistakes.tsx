import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AudioWaveform } from '../../src/components/AudioWaveform';
import { useDb } from '../../src/db/DbProvider';
import { getCurrentUnit } from '../../src/db/repositories/curriculumRepo';
import { getAllMistakes } from '../../src/db/repositories/mistakeRepo';
import { addXpAndUpdateStreak } from '../../src/db/repositories/profileRepo';
import {
  listRecentPronunciationAttempts,
  recordPronunciationAttempt,
} from '../../src/db/repositories/pronunciationRepo';
import {
  buildPronunciationExercises,
  type PronunciationExercise,
} from '../../src/domain/pronunciationEngine';
import type { ShadowingEvalResponse } from '../../src/domain/tutorSchemas';
import type {
  CurriculumUnit,
  MistakeCategory,
  MistakeRecord,
  PronunciationPracticeRecord,
} from '../../src/domain/types';
import {
  ManualAudioRecorder,
  type RecordedAudioClip,
  type RecordingProgressStatus,
} from '../../src/services/audioService';
import { createGeminiService } from '../../src/services/geminiService';
import { buildContextPacketFromDb } from '../../src/services/promptBuilder';
import {
  recordMistakeSuccess,
  SRS_RESOLVE_CONSECUTIVE_TARGET,
} from '../../src/services/srsService';
import {
  playUserRecordedBase64,
  speakTutorText,
  stopTutorSpeech,
} from '../../src/services/ttsService';
import {
  useAppTheme,
  useThemedStyles,
  type ThemeColors,
} from '../../src/theme/colors';

type StatusFilter = 'due' | 'active' | 'resolved' | 'all';
type CategoryFilter = 'all' | MistakeCategory;

const STATUS_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'due', label: 'Pendientes hoy' },
  { value: 'active', label: 'Activos' },
  { value: 'resolved', label: 'Resueltos' },
  { value: 'all', label: 'Todos' },
];

const CATEGORY_OPTIONS: Array<{ value: CategoryFilter; label: string }> = [
  { value: 'all', label: 'Todas' },
  { value: 'pronunciation', label: 'Pronunciación' },
  { value: 'grammar', label: 'Gramática' },
  { value: 'vocabulary', label: 'Vocabulario' },
];

function formatCategoryEs(category: MistakeCategory): string {
  switch (category) {
    case 'pronunciation':
      return 'PRONUNCIACIÓN';
    case 'grammar':
      return 'GRAMÁTICA';
    case 'vocabulary':
      return 'VOCABULARIO';
  }
}

export default function MistakesScreen() {
  const params = useLocalSearchParams<{ initialMode?: string; nonce?: string }>();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const { db, profile, envStatus, mistakeCounts, refresh } = useDb();

  const [viewMode, setViewMode] = useState<'pronunciation' | 'srs'>(
    params.initialMode === 'srs' ? 'srs' : 'pronunciation'
  );
  const [mistakes, setMistakes] = useState<MistakeRecord[]>([]);
  const [currentUnit, setCurrentUnit] = useState<CurriculumUnit | null>(null);
  const [recentPronLogs, setRecentPronLogs] = useState<
    PronunciationPracticeRecord[]
  >([]);
  const [selectedExId, setSelectedExId] = useState<string | null>(null);
  const [recordedClip, setRecordedClip] = useState<RecordedAudioClip | null>(
    null
  );
  const [isRecording, setIsRecording] = useState(false);
  const [recStatus, setRecStatus] = useState<RecordingProgressStatus>({
    durationMs: 0,
    level: 0,
  });
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [aiEval, setAiEval] = useState<ShadowingEvalResponse | null>(null);
  const [busyPron, setBusyPron] = useState<null | 'eval' | 'save'>(null);
  const [pronStatusMsg, setPronStatusMsg] = useState<string | null>(null);
  const [pronErrorMsg, setPronErrorMsg] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');

  const recorderRef = useRef(new ManualAudioRecorder());

  useEffect(() => {
    if (params.initialMode === 'pronunciation' || params.initialMode === 'srs') {
      setViewMode(params.initialMode);
    }
  }, [params.initialMode, params.nonce]);

  const loadAll = useCallback(async () => {
    if (!db) return;
    const [mRows, unitRow, pronRows] = await Promise.all([
      getAllMistakes(db),
      getCurrentUnit(db),
      listRecentPronunciationAttempts(db, 60),
    ]);
    setMistakes(mRows);
    setCurrentUnit(unitRow);
    setRecentPronLogs(pronRows);
  }, [db]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, mistakeCounts, profile?.current_unit_id, profile?.cefr_level]);

  useEffect(() => {
    const rec = recorderRef.current;
    return () => {
      void rec.cancelRecording();
      void stopTutorSpeech();
    };
  }, []);

  const exercises = useMemo<PronunciationExercise[]>(
    () =>
      buildPronunciationExercises({
        cefrLevel: profile?.cefr_level ?? 'A0',
        currentUnit,
        mistakes,
        recentLogs: recentPronLogs,
      }),
    [currentUnit, mistakes, profile?.cefr_level, recentPronLogs]
  );

  useEffect(() => {
    if (!selectedExId || !exercises.some((e) => e.id === selectedExId)) {
      setSelectedExId(exercises[0]?.id ?? null);
    }
  }, [exercises, selectedExId]);

  const activeExercise =
    exercises.find((e) => e.id === selectedExId) ?? exercises[0] ?? null;

  const nowIso = new Date().toISOString();

  const filteredMistakes = useMemo(() => {
    return mistakes.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      if (statusFilter === 'due') {
        return !item.resolved && item.next_review_date <= nowIso;
      }
      if (statusFilter === 'active') {
        return !item.resolved;
      }
      if (statusFilter === 'resolved') {
        return item.resolved;
      }
      return true;
    });
  }, [categoryFilter, mistakes, nowIso, statusFilter]);

  const handlePracticeMistake = (mistakeId: number) => {
    router.push({
      pathname: '/(tabs)/tutor',
      params: {
        drillMistakeId: String(mistakeId),
        drillNonce: String(Date.now()),
      },
    });
  };

  const resetAttempt = () => {
    setRecordedClip(null);
    setAiEval(null);
    setPronStatusMsg(null);
    setPronErrorMsg(null);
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
      language: profile?.base_accent ?? 'en-US',
      engine: profile?.tts_engine ?? 'local_speech',
      geminiVoice: profile?.gemini_tts_voice ?? 'Kore',
      localVoiceId: profile?.tts_voice_id,
      onDone: () => setPlayingId(null),
      onError: () => setPlayingId(null),
    });
  };

  const handleStopRecording = async () => {
    if (!recorderRef.current.isRecording) {
      setIsRecording(false);
      return;
    }
    try {
      const clip = await recorderRef.current.stopRecording();
      setRecordedClip(clip);
      setAiEval(null);
    } catch (err) {
      setPronErrorMsg(
        err instanceof Error ? err.message : 'Error guardando tu audio.'
      );
    } finally {
      setIsRecording(false);
    }
  };

  const handleStartRecording = async () => {
    if (isRecording || busyPron !== null) return;
    setPronErrorMsg(null);
    setPronStatusMsg(null);
    await stopTutorSpeech();
    setRecStatus({ durationMs: 0, level: 0 });
    try {
      await recorderRef.current.startRecording({
        onStatus: setRecStatus,
        onMaxDurationReached: () => void handleStopRecording(),
      });
      setIsRecording(true);
    } catch (err) {
      setIsRecording(false);
      setPronErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo acceder al micrófono del dispositivo.'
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
    setPlayingId('self');
    try {
      await playUserRecordedBase64(
        {
          base64: recordedClip.base64,
          mimeType: recordedClip.mimeType,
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

  const handleEvaluateWithAi = async () => {
    if (!db || !profile || !activeExercise || !recordedClip || busyPron !== null) {
      return;
    }
    setBusyPron('eval');
    setPronErrorMsg(null);
    setPronStatusMsg(null);
    try {
      const packet = await buildContextPacketFromDb(db, {
        practiceMode: 'shadowing',
      });
      const gemini = createGeminiService({
        db,
        defaultModel: profile.preferred_model,
        keyMode: profile.api_key_mode,
        allowPaidTts: profile.allow_paid_tts,
      });
      const res = await gemini.evaluateShadowingAttempt({
        packet,
        targetPhrase: activeExercise.targetText,
        audio: {
          base64: recordedClip.base64,
          mimeType: recordedClip.mimeType,
          durationMs: recordedClip.durationMs,
        },
      });
      setAiEval(res.data);
      await refresh();
    } catch (err) {
      setPronErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo obtener feedback orientativo de Gemini.'
      );
    } finally {
      setBusyPron(null);
    }
  };

  const handleSavePractice = async (passed: boolean) => {
    if (!db || !activeExercise || busyPron !== null) return;
    setBusyPron('save');
    setPronErrorMsg(null);
    try {
      await recordPronunciationAttempt(db, {
        mistakeId: activeExercise.mistakeId,
        unitId: activeExercise.unitId,
        targetText: activeExercise.targetText,
        patternLabelEs: activeExercise.patternLabelEs,
        passed,
        usedAiEval: Boolean(aiEval),
        feedbackEs:
          aiEval?.retry_focus_es ?? aiEval?.pronunciation_tip ?? null,
      });

      let srsResolved = false;
      if (passed && activeExercise.mistakeId) {
        const updated = await recordMistakeSuccess(db, activeExercise.mistakeId);
        srsResolved = Boolean(updated?.resolved);
      }
      if (passed) {
        await addXpAndUpdateStreak(db, 5);
      }

      await refresh();
      await loadAll();
      setPronStatusMsg(
        srsResolved
          ? '¡Error de pronunciación superado en SRS (+5 XP)!'
          : passed
            ? 'Práctica guardada como lograda (+5 XP).'
            : 'Intento registrado. Repítelo cuando quieras.'
      );
    } catch (err) {
      setPronErrorMsg(
        err instanceof Error ? err.message : 'No se pudo guardar el progreso.'
      );
    } finally {
      setBusyPron(null);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Text style={styles.title}>Pronunciación y Errores SRS</Text>
        <Text style={styles.subtitle}>
          {mistakeCounts.active} activos · {mistakeCounts.due} para repasar hoy ·{' '}
          {mistakeCounts.resolved} resueltos
        </Text>

        <View style={styles.modeSwitchRow}>
          <Pressable
            style={[
              styles.modeBtn,
              viewMode === 'pronunciation' && styles.modeBtnActive,
            ]}
            onPress={() => setViewMode('pronunciation')}
          >
            <Text
              style={[
                styles.modeBtnText,
                viewMode === 'pronunciation' && styles.filterTextActive,
              ]}
            >
              Pronunciación ({exercises.length})
            </Text>
          </Pressable>
          <Pressable
            style={[styles.modeBtn, viewMode === 'srs' && styles.modeBtnActive]}
            onPress={() => setViewMode('srs')}
          >
            <Text
              style={[
                styles.modeBtnText,
                viewMode === 'srs' && styles.filterTextActive,
              ]}
            >
              Banco SRS ({mistakeCounts.active})
            </Text>
          </Pressable>
        </View>

        {viewMode === 'srs' ? (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              {STATUS_OPTIONS.map((opt) => {
                const active = statusFilter === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    style={[
                      styles.filterPill,
                      active && styles.filterPillActive,
                    ]}
                    onPress={() => setStatusFilter(opt.value)}
                  >
                    <Text
                      style={[
                        styles.filterText,
                        active && styles.filterTextActive,
                      ]}
                    >
                      {opt.label}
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
              {CATEGORY_OPTIONS.map((opt) => {
                const active = categoryFilter === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    style={[
                      styles.categoryPill,
                      active && styles.categoryPillActive,
                    ]}
                    onPress={() => setCategoryFilter(opt.value)}
                  >
                    <Text
                      style={[
                        styles.filterText,
                        active && styles.categoryTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
        ) : null}
      </View>

      {viewMode === 'pronunciation' ? (
        <ScrollView contentContainerStyle={styles.container}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {exercises.map((ex, idx) => {
              const active = activeExercise?.id === ex.id;
              return (
                <Pressable
                  key={ex.id}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                  onPress={() => {
                    void stopTutorSpeech();
                    setSelectedExId(ex.id);
                    resetAttempt();
                  }}
                >
                  <Text
                    style={[
                      styles.filterText,
                      active && styles.filterTextActive,
                    ]}
                  >
                    {idx + 1}.{' '}
                    {ex.source === 'mistake_bank'
                      ? `Tu error (${ex.timesSeen}x)`
                      : ex.source === 'unit_phonetics'
                        ? `Unidad ${ex.unitId}`
                        : 'Patrón ES→EN'}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {activeExercise ? (
            <View style={styles.card}>
              <View style={styles.cardTopRow}>
                <Text style={styles.category}>
                  {activeExercise.patternLabelEs}
                </Text>
                <Text style={styles.seenBadge}>
                  Practicado {activeExercise.practiceCount} · Logrados{' '}
                  {activeExercise.passedCount}
                </Text>
              </View>

              <View style={styles.pronTargetBox}>
                <Text style={styles.pronTargetKicker}>
                  FRASE O SONIDO OBJETIVO
                </Text>
                <Text style={styles.pronTargetText}>
                  {activeExercise.targetText}
                </Text>
                {activeExercise.userPreviousSaid ? (
                  <Text style={styles.wrong}>
                    Antes detectado: “{activeExercise.userPreviousSaid}”
                  </Text>
                ) : null}
              </View>

              <View style={styles.guideBox}>
                <Text style={styles.guideTitle}>
                  Guía práctica de pronunciación
                </Text>
                <Text style={styles.expl}>{activeExercise.guideEs}</Text>
              </View>

              <Text style={styles.srsMetaText}>1. Escucha el modelo (0 € local):</Text>
              <View style={styles.actionsWrap}>
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => handleListenModel(1.0)}
                >
                  <Ionicons
                    name={playingId === 'model-1' ? 'stop' : 'volume-medium-outline'}
                    size={15}
                    color={colors.accentText}
                  />
                  <Text style={styles.secondaryBtnText}>
                    {playingId === 'model-1' ? 'Detener' : 'Normal (1.0x)'}
                  </Text>
                </Pressable>
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => handleListenModel(0.8)}
                >
                  <Ionicons
                    name={playingId === 'model-0.8' ? 'stop' : 'volume-low-outline'}
                    size={15}
                    color={colors.accentText}
                  />
                  <Text style={styles.secondaryBtnText}>
                    {playingId === 'model-0.8' ? 'Detener' : 'Despacio (0.8x)'}
                  </Text>
                </Pressable>
              </View>

              <Text style={styles.srsMetaText}>
                2. Repite en voz alta (solo se envía audio si pides feedback con IA):
              </Text>
              {isRecording ? (
                <View style={styles.recBox}>
                  <AudioWaveform
                    level={recStatus.level}
                    durationMs={recStatus.durationMs}
                    label="Grabando tu intento"
                  />
                  <View style={styles.actionsWrap}>
                    <Pressable
                      style={styles.stopRecBtn}
                      onPress={() => void handleStopRecording()}
                    >
                      <Text style={styles.drillBtnText}>Parar grabación</Text>
                    </Pressable>
                    <Pressable
                      style={styles.secondaryBtn}
                      onPress={() => {
                        void recorderRef.current.cancelRecording();
                        setIsRecording(false);
                      }}
                    >
                      <Text style={styles.secondaryBtnText}>Cancelar</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <View style={styles.actionsWrap}>
                  <Pressable
                    style={styles.drillBtn}
                    onPress={() => void handleStartRecording()}
                  >
                    <Ionicons name="mic" size={16} color={colors.onAccent} />
                    <Text style={styles.drillBtnText}>
                      {recordedClip ? 'Grabar otro intento' : 'Grabar mi voz'}
                    </Text>
                  </Pressable>
                  {recordedClip ? (
                    <Pressable
                      style={styles.secondaryBtn}
                      onPress={() => void handlePlayMyVoice()}
                    >
                      <Ionicons
                        name={playingId === 'self' ? 'stop' : 'play'}
                        size={15}
                        color={colors.accentText}
                      />
                      <Text style={styles.secondaryBtnText}>
                        {playingId === 'self' ? 'Detener' : 'Escuchar mi voz'}
                      </Text>
                    </Pressable>
                  ) : null}
                  {recordedClip && envStatus.configured ? (
                    <Pressable
                      style={styles.secondaryBtn}
                      disabled={busyPron !== null}
                      onPress={() => void handleEvaluateWithAi()}
                    >
                      {busyPron === 'eval' ? (
                        <ActivityIndicator size="small" color={colors.accentText} />
                      ) : (
                        <Ionicons
                          name="sparkles-outline"
                          size={15}
                          color={colors.accentText}
                        />
                      )}
                      <Text style={styles.secondaryBtnText}>
                        {busyPron === 'eval'
                          ? 'Analizando...'
                          : 'Feedback orientativo IA'}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              )}

              {aiEval ? (
                <View style={styles.aiFeedbackBox}>
                  <View style={styles.cardTopRow}>
                    <Text style={styles.guideTitle}>
                      Feedback cualitativo orientativo (IA)
                    </Text>
                    <Text
                      style={
                        aiEval.passed ? styles.right : styles.wrong
                      }
                    >
                      {aiEval.passed ? 'Claro' : 'Repetir'}
                    </Text>
                  </View>
                  <Text style={styles.srsMetaText}>
                    Nota: es orientación cualitativa de Gemini, no una medición fonética exacta.
                  </Text>
                  {aiEval.transcription_user ? (
                    <Text style={styles.native}>
                      Escuchado: “{aiEval.transcription_user}”
                    </Text>
                  ) : null}
                  <Text style={styles.right}>Bien: {aiEval.what_sounded_great}</Text>
                  <Text style={styles.expl}>Ajusta: {aiEval.retry_focus_es}</Text>
                </View>
              ) : null}

              {pronErrorMsg ? (
                <Text style={styles.wrong}>{pronErrorMsg}</Text>
              ) : null}
              {pronStatusMsg ? (
                <Text style={styles.right}>{pronStatusMsg}</Text>
              ) : null}

              <View style={styles.actionsWrap}>
                <Pressable
                  style={styles.drillBtn}
                  disabled={busyPron !== null}
                  onPress={() => void handleSavePractice(true)}
                >
                  <Text style={styles.drillBtnText}>Me salió claro (+5 XP)</Text>
                </Pressable>
                <Pressable
                  style={styles.secondaryBtn}
                  disabled={busyPron !== null}
                  onPress={() => void handleSavePractice(false)}
                >
                  <Text style={styles.secondaryBtnText}>Seguir practicando</Text>
                </Pressable>
                <Pressable style={styles.secondaryBtn} onPress={resetAttempt}>
                  <Text style={styles.secondaryBtnText}>Reintentar</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {recentPronLogs.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.guideTitle}>Últimas prácticas</Text>
              {recentPronLogs.slice(0, 5).map((log) => (
                <View key={log.id} style={styles.cardTopRow}>
                  <Text style={styles.native} numberOfLines={1}>
                    {log.target_text}
                  </Text>
                  <Text style={log.passed ? styles.right : styles.srsMetaText}>
                    {log.passed ? 'Logrado' : 'En curso'}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.container}>
          {filteredMistakes.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons
                name="checkmark-done-circle-outline"
                size={44}
                color={colors.success}
              />
              <Text style={styles.emptyTitle}>
                {mistakes.length === 0
                  ? 'Sin errores registrados aún'
                  : 'No hay errores en este filtro'}
              </Text>
              <Text style={styles.emptyBody}>
                {mistakes.length === 0
                  ? 'A medida que converses con el tutor, tus fallos reales de pronunciación, gramática o vocabulario aparecerán aquí con repaso espaciado y drill oral estilo Pimsleur.'
                  : 'Prueba cambiando el filtro superior a "Activos" o "Todos" para revisar el historial completo.'}
              </Text>
            </View>
          ) : (
            filteredMistakes.map((item) => {
              const isDue = !item.resolved && item.next_review_date <= nowIso;
              const nextDateLabel = item.resolved
                ? 'Superado'
                : isDue
                  ? 'Hoy (pendiente)'
                  : item.next_review_date.slice(0, 10);

              return (
                <View key={item.id} style={styles.card}>
                  <View style={styles.cardTopRow}>
                    <Text style={styles.category}>
                      {formatCategoryEs(item.category)}
                    </Text>
                    <View style={styles.badgesRight}>
                      <Text style={styles.seenBadge}>Visto {item.times_seen}x</Text>
                      <View
                        style={[
                          styles.stateBadge,
                          item.resolved
                            ? styles.stateResolved
                            : isDue
                              ? styles.stateDue
                              : styles.stateActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.stateBadgeText,
                            {
                              color: item.resolved
                                ? colors.success
                                : isDue
                                  ? colors.warning
                                  : colors.accentText,
                            },
                          ]}
                        >
                          {item.resolved
                            ? 'Resuelto'
                            : isDue
                              ? 'Repaso hoy'
                              : `Intervalo ${item.srs_interval_days}d`}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <Text style={styles.wrong}>Dijiste: {item.user_said}</Text>
                  <Text style={styles.right}>Correcto: {item.corrected}</Text>
                  <Text style={styles.native}>
                    Nativo: {item.natural_native_version}
                  </Text>
                  <Text style={styles.expl}>{item.explanation_es}</Text>

                  <View style={styles.srsMetaRow}>
                    <Text style={styles.srsMetaText}>
                      Aciertos SRS: {item.consecutive_correct}/
                      {SRS_RESOLVE_CONSECUTIVE_TARGET} · Próximo repaso:{' '}
                      {nextDateLabel}
                    </Text>
                  </View>

                  <Pressable
                    style={styles.drillBtn}
                    onPress={() => handlePracticeMistake(item.id)}
                  >
                    <Ionicons
                      name="mic-outline"
                      size={16}
                      color={colors.onAccent}
                    />
                    <Text style={styles.drillBtnText}>
                      Practicar este error ahora (Recuerdo oral)
                    </Text>
                  </Pressable>
                </View>
              );
            })
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.bg,
    },
    header: {
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 10,
      backgroundColor: colors.card,
      borderBottomColor: colors.border,
      borderBottomWidth: 1,
      gap: 8,
    },
    title: {
      color: colors.textPrimary,
      fontSize: 21,
      fontWeight: '800',
    },
    subtitle: {
      color: colors.textSecondary,
      fontSize: 12,
    },
    modeSwitchRow: {
      flexDirection: 'row',
      gap: 8,
    },
    modeBtn: {
      flex: 1,
      backgroundColor: colors.bg,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 10,
      paddingVertical: 8,
      alignItems: 'center',
    },
    modeBtnActive: {
      backgroundColor: colors.accentSoft,
      borderColor: colors.accent,
    },
    modeBtnText: {
      color: colors.textSecondary,
      fontSize: 12.5,
      fontWeight: '700',
    },
    filterRow: {
      gap: 6,
      paddingVertical: 1,
    },
    filterPill: {
      backgroundColor: colors.bg,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 999,
      paddingHorizontal: 11,
      paddingVertical: 5,
    },
    filterPillActive: {
      backgroundColor: colors.accentSoft,
      borderColor: colors.accent,
    },
    categoryPill: {
      backgroundColor: colors.bg,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 999,
      paddingHorizontal: 11,
      paddingVertical: 4,
    },
    categoryPillActive: {
      backgroundColor: colors.warningSoft,
      borderColor: colors.warning,
    },
    filterText: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '700',
    },
    filterTextActive: {
      color: colors.accent,
    },
    categoryTextActive: {
      color: colors.warning,
    },
    container: {
      padding: 16,
      gap: 12,
      paddingBottom: 32,
    },
    emptyCard: {
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 16,
      padding: 24,
      alignItems: 'center',
      gap: 10,
      marginTop: 8,
    },
    emptyTitle: {
      color: colors.textPrimary,
      fontSize: 16,
      fontWeight: '700',
    },
    emptyBody: {
      color: colors.textSecondary,
      fontSize: 13,
      textAlign: 'center',
      lineHeight: 19,
    },
    card: {
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 14,
      padding: 14,
      gap: 8,
    },
    cardTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    category: {
      flex: 1,
      color: colors.accentText,
      fontSize: 11,
      fontWeight: '800',
    },
    badgesRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    seenBadge: {
      color: colors.textSecondary,
      backgroundColor: colors.bg,
      fontSize: 11,
      fontWeight: '700',
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
    },
    stateBadge: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
    },
    stateResolved: {
      backgroundColor: colors.successSoft,
    },
    stateDue: {
      backgroundColor: colors.warningSoft,
    },
    stateActive: {
      backgroundColor: colors.accentSoft,
    },
    stateBadgeText: {
      fontSize: 11,
      fontWeight: '700',
    },
    wrong: {
      color: colors.danger,
      fontSize: 13.5,
    },
    right: {
      color: colors.success,
      fontSize: 13.5,
      fontWeight: '700',
    },
    native: {
      color: colors.textPrimary,
      fontSize: 13,
    },
    expl: {
      color: colors.textSecondary,
      fontSize: 13,
      lineHeight: 18,
    },
    srsMetaRow: {
      borderTopColor: colors.border,
      borderTopWidth: 1,
      paddingTop: 6,
      marginTop: 2,
    },
    srsMetaText: {
      color: colors.textMuted,
      fontSize: 11,
      fontWeight: '600',
    },
    drillBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.accent,
      borderRadius: 10,
      paddingVertical: 10,
      paddingHorizontal: 14,
    },
    drillBtnText: {
      color: colors.onAccent,
      fontSize: 13,
      fontWeight: '800',
    },
    pronTargetBox: {
      backgroundColor: colors.bg,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 10,
      padding: 12,
      gap: 4,
    },
    pronTargetKicker: {
      color: colors.textMuted,
      fontSize: 10,
      fontWeight: '800',
    },
    pronTargetText: {
      color: colors.textPrimary,
      fontSize: 17,
      fontWeight: '800',
    },
    guideBox: {
      backgroundColor: colors.surface2,
      borderRadius: 10,
      padding: 10,
      gap: 3,
    },
    guideTitle: {
      color: colors.accentText,
      fontSize: 12,
      fontWeight: '800',
    },
    actionsWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    secondaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.surface2,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 10,
      paddingVertical: 9,
      paddingHorizontal: 12,
    },
    secondaryBtnText: {
      color: colors.textPrimary,
      fontSize: 12.5,
      fontWeight: '700',
    },
    recBox: {
      gap: 8,
    },
    stopRecBtn: {
      backgroundColor: colors.danger,
      borderRadius: 10,
      paddingVertical: 9,
      paddingHorizontal: 14,
    },
    aiFeedbackBox: {
      backgroundColor: colors.bg,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 10,
      padding: 10,
      gap: 4,
    },
  });
