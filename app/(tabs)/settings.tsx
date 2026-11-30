import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import type { Voice } from 'expo-speech';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BudgetGauge } from '../../src/components/BudgetGauge';
import { TutorAvatar } from '../../src/components/TutorAvatar';
import { getEnvStatus, type GeminiModelId } from '../../src/config/env';
import { useDb } from '../../src/db/DbProvider';
import { updateProfileSettings } from '../../src/db/repositories/profileRepo';
import { AVATAR_STYLE_OPTIONS } from '../../src/domain/avatarConfig';
import type {
  AvatarState,
  BaseAccent,
  CorrectionStrictness,
  TtsEngine,
  TutorEmotion,
} from '../../src/domain/types';
import {
  exportBackupToAndroidFile,
  exportDatabaseBackup,
  importBackupFromAndroidFilePicker,
  importDatabaseBackup,
} from '../../src/services/backupService';
import { createGeminiService } from '../../src/services/geminiService';
import {
  ALLOWED_SPEECH_RATES,
  DEFAULT_GEMINI_TTS_VOICE,
  GEMINI_TTS_VOICES,
  listLocalEnglishVoices,
  replayLastTutorAudio,
  speakTutorText,
} from '../../src/services/ttsService';
import { COLORS } from '../../src/theme/colors';

const STRICTNESS_OPTIONS: Array<{
  value: CorrectionStrictness;
  label: string;
}> = [
  { value: 'gentle', label: 'Suave' },
  { value: 'balanced', label: 'Equilibrado' },
  { value: 'strict', label: 'Estricto' },
];

const ACCENT_OPTIONS: Array<{ value: BaseAccent; label: string }> = [
  { value: 'en-US', label: 'Americano (en-US)' },
  { value: 'en-GB', label: 'Británico (en-GB)' },
];

const MODEL_OPTIONS: Array<{ value: GeminiModelId; label: string }> = [
  { value: 'gemini-3.8-flash', label: '3.8 Flash (Estándar)' },
  { value: 'gemini-3.5-flash-lite', label: '3.5 Flash-Lite (Eco)' },
];

const TTS_ENGINE_OPTIONS: Array<{
  value: TtsEngine;
  label: string;
  hint: string;
}> = [
  {
    value: 'gemini_tts',
    label: 'Voz IA Nativa (Recomendada)',
    hint: 'Gemini TTS en inglés americano + caché local y respaldo offline.',
  },
  {
    value: 'local_speech',
    label: 'Voz local gratuita (Offline)',
    hint: 'expo-speech 100 % en el dispositivo (0 € y sin llamadas de red).',
  },
];

const SAMPLE_PREVIEW_TEXT =
  "Hey there! Let's practice natural American English together at your pace.";

export default function SettingsScreen() {
  const router = useRouter();
  const { db, profile, monthlyUsage, refresh } = useDb();
  const envStatus = getEnvStatus();

  const [extraDraft, setExtraDraft] = useState(
    profile?.extra_tutor_instructions ?? ''
  );
  const [savedFlag, setSavedFlag] = useState(false);
  const [localVoices, setLocalVoices] = useState<Voice[]>([]);
  const [loadingVoices, setLoadingVoices] = useState(false);
  const [testingVoice, setTestingVoice] = useState(false);
  const [voicePreviewNote, setVoicePreviewNote] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [manualJsonVisible, setManualJsonVisible] = useState(false);
  const [manualJsonDraft, setManualJsonDraft] = useState('');
  const [previewEmotion, setPreviewEmotion] = useState<TutorEmotion>('happy');
  const [previewState, setPreviewState] = useState<AvatarState>('idle');

  const ttsEngine: TtsEngine = profile?.tts_engine ?? 'gemini_tts';
  const avatarEnabled = profile?.avatar_enabled ?? true;
  const avatarStyle = profile?.avatar_style ?? 'alex';
  const baseAccent: BaseAccent = profile?.base_accent ?? 'en-US';
  const geminiVoice = profile?.gemini_tts_voice ?? DEFAULT_GEMINI_TTS_VOICE;
  const localVoiceId = profile?.tts_voice_id ?? null;

  useEffect(() => {
    setExtraDraft(profile?.extra_tutor_instructions ?? '');
  }, [profile?.extra_tutor_instructions]);

  useEffect(() => {
    let active = true;
    setLoadingVoices(true);
    void listLocalEnglishVoices(baseAccent)
      .then((voices) => {
        if (active) {
          setLocalVoices(voices);
        }
      })
      .finally(() => {
        if (active) {
          setLoadingVoices(false);
        }
      });
    return () => {
      active = false;
    };
  }, [baseAccent, ttsEngine]);

  const applyPatch = async (
    patch: Parameters<typeof updateProfileSettings>[1]
  ) => {
    if (!db) return;
    await updateProfileSettings(db, patch);
    await refresh();
  };

  const handleSaveInstructions = async () => {
    await applyPatch({ extra_tutor_instructions: extraDraft });
    setSavedFlag(true);
    setTimeout(() => setSavedFlag(false), 2000);
  };

  const handleTestVoice = async (rateOverride?: number) => {
    if (testingVoice) return;
    setTestingVoice(true);
    setVoicePreviewNote(null);

    try {
      const rate = rateOverride ?? profile?.speech_rate ?? 0.75;
      const gemini =
        ttsEngine === 'gemini_tts' && envStatus.configured && db
          ? createGeminiService({
              db,
              defaultModel: profile?.preferred_model ?? envStatus.activeModel,
            })
          : null;

      const speaker = rateOverride !== undefined ? replayLastTutorAudio : speakTutorText;
      const commonOpts = {
        language: baseAccent,
        engine: ttsEngine,
        geminiVoice,
        localVoiceId,
        geminiService: gemini,
        text: SAMPLE_PREVIEW_TEXT,
        onEngineUsed: (info: {
          engine: TtsEngine;
          cached: boolean;
          voiceUsed: string | null;
          fallbackReason?: string;
        }) => {
          if (info.engine === 'gemini_tts') {
            setVoicePreviewNote(
              info.cached
                ? `Reproduciendo desde caché local (0 llamadas API) · Voz ${info.voiceUsed ?? geminiVoice}`
                : `Voz IA Nativa (${info.voiceUsed ?? geminiVoice}) · Guardada en caché`
            );
          } else if (info.fallbackReason) {
            setVoicePreviewNote(
              `Respaldo automático expo-speech (0 €): ${info.voiceUsed ?? 'mejor en-US'}`
            );
          } else {
            setVoicePreviewNote(
              `Voz local gratuita (0 €): ${info.voiceUsed ?? 'en-US por defecto'}`
            );
          }
        },
        onError: (err: Error) => {
          setVoicePreviewNote(`Error de audio: ${err.message}`);
        },
      };

      if (speaker === replayLastTutorAudio) {
        await replayLastTutorAudio(rate, commonOpts);
      } else {
        await speakTutorText(SAMPLE_PREVIEW_TEXT, {
          ...commonOpts,
          rate,
        });
      }
      await refresh();
    } catch (err) {
      setVoicePreviewNote(
        err instanceof Error ? err.message : 'No se pudo probar la voz.'
      );
    } finally {
      setTestingVoice(false);
    }
  };

  const budgetEur = profile?.monthly_budget_eur ?? 10.0;

  const handleExportShare = async () => {
    if (!db || backupBusy) return;
    setBackupBusy(true);
    setBackupStatus(null);
    try {
      const res = await exportBackupToAndroidFile(db, { openShareSheet: true });
      setBackupStatus(
        `✅ Copia exportada (${res.counts.units} uds, ${res.counts.mistakes} errores SRS, ${res.counts.summaries} resúmenes) en ${res.filename}.`
      );
    } catch (err) {
      setBackupStatus(
        err instanceof Error ? `❌ ${err.message}` : '❌ Error exportando copia.'
      );
    } finally {
      setBackupBusy(false);
    }
  };

  const handleExportFolder = async () => {
    if (!db || backupBusy) return;
    setBackupBusy(true);
    setBackupStatus(null);
    try {
      const res = await exportBackupToAndroidFile(db, { pickFolder: true });
      setBackupStatus(
        `✅ Guardada en carpeta elegida: ${res.filename} (${res.counts.mistakes} errores, ${res.counts.summaries} resúmenes).`
      );
    } catch (err) {
      setBackupStatus(
        err instanceof Error
          ? `❌ ${err.message}`
          : '❌ No se pudo guardar en la carpeta.'
      );
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportPicker = async () => {
    if (!db || backupBusy) return;
    setBackupBusy(true);
    setBackupStatus(null);
    try {
      const restored = await importBackupFromAndroidFilePicker(db);
      if (!restored) {
        setBackupStatus('Importación cancelada.');
        return;
      }
      await refresh();
      setBackupStatus(
        `✅ Copia restaurada: ${restored.units} uds, ${restored.mistakes} errores SRS, ${restored.summaries} resúmenes.`
      );
    } catch (err) {
      setBackupStatus(
        err instanceof Error ? `❌ ${err.message}` : '❌ Error importando copia.'
      );
    } finally {
      setBackupBusy(false);
    }
  };

  const handleLoadManualExport = async () => {
    if (!db || backupBusy) return;
    setBackupBusy(true);
    setBackupStatus(null);
    try {
      const res = await exportDatabaseBackup(db);
      setManualJsonDraft(res.json);
      setManualJsonVisible(true);
      setBackupStatus(
        `JSON generado (${res.counts.units} uds, ${res.counts.mistakes} errores SRS). Sin claves API.`
      );
    } catch (err) {
      setBackupStatus(
        err instanceof Error ? `❌ ${err.message}` : '❌ Error generando JSON.'
      );
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportManualJson = async () => {
    if (!db || backupBusy || !manualJsonDraft.trim()) return;
    setBackupBusy(true);
    setBackupStatus(null);
    try {
      const restored = await importDatabaseBackup(db, manualJsonDraft);
      await refresh();
      setBackupStatus(
        `✅ JSON restaurado: ${restored.units} uds, ${restored.mistakes} errores SRS, ${restored.summaries} resúmenes.`
      );
    } catch (err) {
      setBackupStatus(
        err instanceof Error ? `❌ ${err.message}` : '❌ JSON inválido.'
      );
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>Ajustes del Tutor y Consumo</Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Motor de voz del tutor (Híbrido)</Text>
          <View style={styles.engineColumn}>
            {TTS_ENGINE_OPTIONS.map((opt) => {
              const active = ttsEngine === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  style={[
                    styles.engineOptionCard,
                    active && styles.engineOptionCardActive,
                  ]}
                  onPress={() => {
                    setVoicePreviewNote(null);
                    void applyPatch({ tts_engine: opt.value });
                  }}
                >
                  <View style={styles.engineOptionHeader}>
                    <Ionicons
                      name={active ? 'radio-button-on' : 'radio-button-off'}
                      size={18}
                      color={active ? COLORS.accent : COLORS.textSecondary}
                    />
                    <Text
                      style={[
                        styles.engineOptionTitle,
                        active && styles.segmentTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </View>
                  <Text style={styles.cardSubtitle}>{opt.hint}</Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.voicePickerBlock}>
            <Text style={styles.subLabel}>
              {ttsEngine === 'gemini_tts'
                ? 'Voz nativa de Gemini (Inglés americano)'
                : 'Voz local del dispositivo (en-US)'}
            </Text>

            {ttsEngine === 'gemini_tts' ? (
              <View style={styles.voiceGrid}>
                {GEMINI_TTS_VOICES.map((voice) => {
                  const selected = geminiVoice === voice.id;
                  return (
                    <Pressable
                      key={voice.id}
                      style={[
                        styles.voiceChip,
                        selected && styles.voiceChipActive,
                      ]}
                      onPress={() =>
                        void applyPatch({ gemini_tts_voice: voice.id })
                      }
                    >
                      <Text
                        style={[
                          styles.voiceChipName,
                          selected && styles.segmentTextActive,
                        ]}
                      >
                        {voice.label}
                      </Text>
                      <Text style={styles.voiceChipTone} numberOfLines={1}>
                        {voice.tone}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : loadingVoices ? (
              <ActivityIndicator color={COLORS.accent} />
            ) : (
              <View style={styles.voiceGrid}>
                <Pressable
                  style={[
                    styles.voiceChip,
                    localVoiceId === null && styles.voiceChipActive,
                  ]}
                  onPress={() => void applyPatch({ tts_voice_id: null })}
                >
                  <Text
                    style={[
                      styles.voiceChipName,
                      localVoiceId === null && styles.segmentTextActive,
                    ]}
                  >
                    Automática (Mejor en-US)
                  </Text>
                  <Text style={styles.voiceChipTone}>Selección inteligente</Text>
                </Pressable>
                {localVoices.slice(0, 8).map((v) => {
                  const selected = localVoiceId === v.identifier;
                  return (
                    <Pressable
                      key={v.identifier}
                      style={[
                        styles.voiceChip,
                        selected && styles.voiceChipActive,
                      ]}
                      onPress={() =>
                        void applyPatch({ tts_voice_id: v.identifier })
                      }
                    >
                      <Text
                        style={[
                          styles.voiceChipName,
                          selected && styles.segmentTextActive,
                        ]}
                        numberOfLines={1}
                      >
                        {v.name || v.identifier}
                      </Text>
                      <Text style={styles.voiceChipTone} numberOfLines={1}>
                        {v.language} · {v.quality ?? 'Default'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>

          <Text style={styles.subLabel}>Velocidad de reproducción</Text>
          <View style={styles.segmentRow}>
            {ALLOWED_SPEECH_RATES.map((rate) => {
              const active =
                Math.abs((profile?.speech_rate ?? 0.75) - rate) < 0.03;
              return (
                <Pressable
                  key={rate}
                  style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                  onPress={() =>
                    void applyPatch({
                      speech_rate: rate,
                      speech_rate_manual_override: true,
                    })
                  }
                >
                  <Text
                    style={[
                      styles.segmentText,
                      active && styles.segmentTextActive,
                    ]}
                  >
                    {rate}x
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            style={styles.secondaryBtn}
            disabled={testingVoice}
            onPress={() => void handleTestVoice()}
          >
            {testingVoice ? (
              <ActivityIndicator size="small" color={COLORS.accent} />
            ) : (
              <Ionicons
                name="volume-high-outline"
                size={18}
                color={COLORS.accent}
              />
            )}
            <Text style={styles.secondaryBtnText}>
              {testingVoice ? 'Sintetizando voz...' : 'Probar voz actual'}
            </Text>
          </Pressable>

          {voicePreviewNote ? (
            <Text style={styles.previewNote}>{voicePreviewNote}</Text>
          ) : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Acento base y notas británicas</Text>
          <View style={styles.segmentRow}>
            {ACCENT_OPTIONS.map((opt) => {
              const active = baseAccent === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                  onPress={() => void applyPatch({ base_accent: opt.value })}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      active && styles.segmentTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.switchRow}>
            <View style={styles.switchTextWrap}>
              <Text style={styles.switchLabel}>
                Mostrar notas de inglés británico (uk_difference)
              </Text>
              <Text style={styles.cardSubtitle}>
                Solo cuando aparezcan diferencias relevantes (ej. elevator/lift).
              </Text>
            </View>
            <Switch
              value={profile?.uk_notes_enabled ?? true}
              onValueChange={(val) =>
                void applyPatch({ uk_notes_enabled: val })
              }
              trackColor={{ false: COLORS.border, true: COLORS.accent }}
            />
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Exigencia en las correcciones</Text>
          <Text style={styles.cardSubtitle}>
            El tutor mantiene siempre la charla fluida y agrupa 1–2 correcciones aparte.
          </Text>
          <View style={styles.segmentRow}>
            {STRICTNESS_OPTIONS.map((opt) => {
              const active =
                (profile?.correction_strictness ?? 'balanced') === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                  onPress={() =>
                    void applyPatch({ correction_strictness: opt.value })
                  }
                >
                  <Text
                    style={[
                      styles.segmentText,
                      active && styles.segmentTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.switchRow}>
            <View style={styles.switchTextWrap}>
              <Text style={styles.switchLabel}>Modo "Oído primero"</Text>
              <Text style={styles.cardSubtitle}>
                Oculta el texto inglés del tutor por defecto para entrenar primero el listening.
              </Text>
            </View>
            <Switch
              value={profile?.audio_first_mode ?? true}
              onValueChange={(val) =>
                void applyPatch({ audio_first_mode: val })
              }
              trackColor={{ false: COLORS.border, true: COLORS.accent }}
            />
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.switchRow}>
            <View style={styles.switchTextWrap}>
              <Text style={styles.cardTitle}>Avatar expresivo del tutor (2D · 0 €)</Text>
              <Text style={styles.cardSubtitle}>
                Reacciones en vivo (escucha, pensamiento, habla) y humor natural sin consumo de vídeo.
              </Text>
            </View>
            <Switch
              value={avatarEnabled}
              onValueChange={(val) =>
                void applyPatch({ avatar_enabled: val })
              }
              trackColor={{ false: COLORS.border, true: COLORS.accent }}
            />
          </View>

          <TutorAvatar
            style={avatarStyle}
            state={previewState}
            emotion={previewEmotion}
            audioLevel={previewState === 'listening' ? 0.65 : 0}
            size="preview"
          />

          <Text style={styles.subLabel}>Estilo del avatar</Text>
          <View style={styles.segmentRow}>
            {AVATAR_STYLE_OPTIONS.map((opt) => {
              const active = avatarStyle === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                  onPress={() => void applyPatch({ avatar_style: opt.id })}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      active && styles.segmentTextActive,
                    ]}
                  >
                    {opt.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.cardSubtitle}>
            {AVATAR_STYLE_OPTIONS.find((s) => s.id === avatarStyle)?.taglineEs}
          </Text>

          <Text style={styles.subLabel}>Probar expresiones y estados</Text>
          <View style={styles.demoRow}>
            {(
              [
                { label: 'Alegre', emotion: 'happy', state: 'idle' },
                { label: 'Guiño', emotion: 'playful', state: 'idle' },
                { label: 'Riendo', emotion: 'laughing', state: 'speaking' },
                { label: 'Orgulloso', emotion: 'proud', state: 'idle' },
                { label: 'Hablando', emotion: 'encouraging', state: 'speaking' },
                { label: 'Pensando', emotion: 'thinking', state: 'thinking' },
              ] as const
            ).map((demo) => {
              const selected =
                previewEmotion === demo.emotion && previewState === demo.state;
              return (
                <Pressable
                  key={demo.label}
                  style={[styles.demoPill, selected && styles.demoPillActive]}
                  onPress={() => {
                    setPreviewEmotion(demo.emotion);
                    setPreviewState(demo.state);
                  }}
                >
                  <Text
                    style={[
                      styles.demoPillText,
                      selected && styles.segmentTextActive,
                    ]}
                  >
                    {demo.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Instrucciones extra para el tutor</Text>
          <Text style={styles.cardSubtitle}>
            Se inyectan siempre en el system prompt sin recompilar la app.
          </Text>
          <TextInput
            style={styles.textArea}
            value={extraDraft}
            onChangeText={setExtraDraft}
            placeholder="Ej: Enfócate en entrevistas técnicas, viajes o phrasal verbs de oficina..."
            placeholderTextColor={COLORS.textMuted}
            multiline
            textAlignVertical="top"
            maxLength={600}
          />
          <Pressable
            style={styles.primaryBtn}
            onPress={() => void handleSaveInstructions()}
          >
            <Text style={styles.primaryBtnText}>
              {savedFlag ? '¡Instrucciones guardadas!' : 'Guardar instrucciones'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Modelo de IA por defecto</Text>
          <View style={styles.segmentRow}>
            {MODEL_OPTIONS.map((opt) => {
              const active =
                (profile?.preferred_model ?? envStatus.activeModel) ===
                opt.value;
              return (
                <Pressable
                  key={opt.value}
                  style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                  onPress={() =>
                    void applyPatch({ preferred_model: opt.value })
                  }
                >
                  <Text
                    style={[
                      styles.segmentText,
                      active && styles.segmentTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.card}>
          <BudgetGauge monthlyUsage={monthlyUsage} budgetEur={budgetEur} />
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            Copia de seguridad SQLite (JSON local)
          </Text>
          <Text style={styles.cardSubtitle}>
            Exporta o restaura tu perfil, las 70 unidades, tu banco SRS,
            resúmenes y registro de consumo (nunca incluye claves del .env).
          </Text>

          <Pressable
            style={styles.secondaryBtn}
            disabled={backupBusy}
            onPress={() => void handleExportShare()}
          >
            <Ionicons name="share-outline" size={18} color={COLORS.accent} />
            <Text style={styles.secondaryBtnText}>
              Exportar y compartir (.json)
            </Text>
          </Pressable>

          <Pressable
            style={styles.secondaryBtn}
            disabled={backupBusy}
            onPress={() => void handleExportFolder()}
          >
            <Ionicons
              name="folder-open-outline"
              size={18}
              color={COLORS.accent}
            />
            <Text style={styles.secondaryBtnText}>
              Guardar en carpeta de Android
            </Text>
          </Pressable>

          <Pressable
            style={styles.secondaryBtn}
            disabled={backupBusy}
            onPress={() => void handleImportPicker()}
          >
            <Ionicons
              name="cloud-download-outline"
              size={18}
              color={COLORS.success}
            />
            <Text
              style={[styles.secondaryBtnText, { color: COLORS.success }]}
            >
              Importar copia desde archivo (.json)
            </Text>
          </Pressable>

          <Pressable
            style={styles.linkToggleBtn}
            onPress={() => {
              if (!manualJsonVisible && !manualJsonDraft) {
                void handleLoadManualExport();
              } else {
                setManualJsonVisible((v) => !v);
              }
            }}
          >
            <Text style={styles.linkToggleText}>
              {manualJsonVisible
                ? 'Ocultar editor JSON manual'
                : 'Generar / pegar JSON manualmente'}
            </Text>
          </Pressable>

          {manualJsonVisible ? (
            <View style={styles.manualBackupBox}>
              <TextInput
                style={styles.textArea}
                value={manualJsonDraft}
                onChangeText={setManualJsonDraft}
                placeholder="Pega aquí tu JSON de copia de seguridad..."
                placeholderTextColor={COLORS.textMuted}
                multiline
                textAlignVertical="top"
              />
              <View style={styles.segmentRow}>
                <Pressable
                  style={styles.segmentBtn}
                  onPress={() => void handleLoadManualExport()}
                >
                  <Text style={styles.segmentText}>Cargar actual</Text>
                </Pressable>
                <Pressable
                  style={[styles.segmentBtn, styles.segmentBtnActive]}
                  disabled={backupBusy || !manualJsonDraft.trim()}
                  onPress={() => void handleImportManualJson()}
                >
                  <Text
                    style={[styles.segmentText, styles.segmentTextActive]}
                  >
                    Restaurar JSON
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {backupStatus ? (
            <Text style={styles.previewNote}>{backupStatus}</Text>
          ) : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Onboarding y Diagnóstico</Text>
          <Pressable
            style={styles.secondaryBtn}
            onPress={() => router.push('/placement')}
          >
            <Ionicons name="school-outline" size={18} color={COLORS.accent} />
            <Text style={styles.secondaryBtnText}>Rehacer examen de nivel</Text>
          </Pressable>
          <Pressable
            style={styles.secondaryBtn}
            onPress={() => router.push('/env-setup')}
          >
            <Ionicons
              name="construct-outline"
              size={18}
              color={COLORS.accent}
            />
            <Text style={styles.secondaryBtnText}>
              Estado de claves .env ({envStatus.free.maskedKey ?? 'pendiente'})
            </Text>
          </Pressable>
        </View>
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
    gap: 14,
    paddingBottom: 32,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 22,
    fontWeight: '800',
  },
  card: {
    backgroundColor: COLORS.card,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    gap: 10,
  },
  cardTitle: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  subLabel: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
  },
  cardSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  engineColumn: {
    gap: 8,
  },
  engineOptionCard: {
    backgroundColor: COLORS.bg,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  engineOptionCardActive: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accent,
  },
  engineOptionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  engineOptionTitle: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  voicePickerBlock: {
    gap: 8,
  },
  voiceGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  voiceChip: {
    width: '48%',
    backgroundColor: COLORS.bg,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    gap: 2,
  },
  voiceChipActive: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accent,
  },
  voiceChipName: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  voiceChipTone: {
    color: COLORS.textSecondary,
    fontSize: 11,
  },
  previewNote: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '600',
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accent,
  },
  segmentText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  segmentTextActive: {
    color: COLORS.accent,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  switchTextWrap: {
    flex: 1,
    gap: 2,
  },
  switchLabel: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  textArea: {
    backgroundColor: COLORS.bg,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 10,
    color: COLORS.textPrimary,
    fontSize: 13,
    minHeight: 84,
    padding: 10,
  },
  primaryBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: COLORS.bg,
    fontWeight: '800',
    fontSize: 14,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.bg,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 11,
  },
  secondaryBtnText: {
    color: COLORS.accent,
    fontWeight: '700',
    fontSize: 13,
  },
  linkToggleBtn: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  linkToggleText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  manualBackupBox: {
    gap: 8,
  },
  demoRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  demoPill: {
    backgroundColor: COLORS.bg,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  demoPillActive: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accent,
  },
  demoPillText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
});
