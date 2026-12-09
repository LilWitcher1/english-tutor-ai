import { Download, Palette, RefreshCw, School, Target, Upload, Volume2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { GeminiModelId } from '../../../src/config/envCore';
import { AVATAR_STYLE_OPTIONS } from '../../../src/domain/avatarConfig';
import {
  getLearningGoalMeta,
  LEARNING_GOAL_OPTIONS,
} from '../../../src/domain/learningGoals';
import { APP_THEME_LIST } from '../../../src/theme/themes';
import type {
  ApiKeyMode,
  AvatarState,
  BaseAccent,
  CorrectionStrictness,
  TtsEngine,
  TutorEmotion,
} from '../../../src/domain/types';
import { ApiKeyManagerCard } from '../components/ApiKeyManagerCard';
import { BudgetGauge } from '../components/BudgetGauge';
import { DesktopAvatar } from '../components/DesktopAvatar';
import { DriveSyncCard } from '../components/DriveSyncCard';
import {
  ALLOWED_SPEECH_RATES,
  DEFAULT_GEMINI_TTS_VOICE,
  GEMINI_TTS_VOICES,
  KOKORO_VOICE_PREFIX,
  listDesktopEnglishVoices,
  speakTutorText,
  type DesktopVoiceItem,
} from '../services/webTtsService';
import type { DesktopBootstrapState } from '../types/ipc';

interface SettingsViewProps {
  bootstrap: DesktopBootstrapState;
  onBootstrapChange: (next: DesktopBootstrapState) => void;
  onRedoPlacement: () => void;
}

export function SettingsView({
  bootstrap,
  onBootstrapChange,
  onRedoPlacement,
}: SettingsViewProps) {
  const { profile, monthlyUsage, envStatus, kokoroStatus } = bootstrap;
  const [extraDraft, setExtraDraft] = useState(profile.extra_tutor_instructions);
  const [savedNotice, setSavedNotice] = useState(false);
  const [voices, setVoices] = useState<DesktopVoiceItem[]>([]);
  const [loadingVoices, setLoadingVoices] = useState(false);
  const [testingVoice, setTestingVoice] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [previewEmotion, setPreviewEmotion] = useState<TutorEmotion>('happy');
  const [previewState, setPreviewState] = useState<AvatarState>('idle');

  useEffect(() => {
    setExtraDraft(profile.extra_tutor_instructions);
  }, [profile.extra_tutor_instructions]);

  const reloadVoices = async (accent: BaseAccent = profile.base_accent) => {
    setLoadingVoices(true);
    try {
      const list = await listDesktopEnglishVoices(accent);
      setVoices(list);
    } finally {
      setLoadingVoices(false);
    }
  };

  useEffect(() => {
    void reloadVoices(profile.base_accent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.base_accent]);

  const patchProfile = async (
    patch: Parameters<typeof window.tutorApi.updateProfile>[0]
  ) => {
    const next = await window.tutorApi.updateProfile(patch);
    onBootstrapChange(next);
  };

  const handleTestVoice = async () => {
    if (testingVoice) return;
    setTestingVoice(true);
    setVoiceNote(null);
    try {
      await speakTutorText(
        "Hey there! Let's practice natural American English together on Windows.",
        {
          rate: profile.speech_rate,
          language: profile.base_accent,
          engine: profile.tts_engine,
          geminiVoice: profile.gemini_tts_voice ?? DEFAULT_GEMINI_TTS_VOICE,
          localVoiceId: profile.tts_voice_id,
          onEngineUsed: (info) => {
            setVoiceNote(
              info.engine === 'gemini_tts'
                ? info.cached
                  ? `Reproducido desde caché WAV en disco (0 €) · ${info.voiceUsed}`
                  : `Voz IA Nativa (${info.voiceUsed}) · Guardada en disco`
                : info.provider === 'kokoro'
                  ? info.cached
                    ? `Kokoro Local (${info.voiceUsed}) · Caché en disco (0 €)`
                    : `Kokoro-82M Neural Local (${info.voiceUsed}) · Offline 0 €`
                  : `Voz local Windows (${info.voiceUsed ?? 'predeterminada'}) · 0 €`
            );
          },
          onError: (err) => setVoiceNote(`Error audio: ${err.message}`),
        }
      );
      onBootstrapChange(await window.tutorApi.getBootstrap());
    } finally {
      setTestingVoice(false);
    }
  };

  const handleExportBackup = async () => {
    setBackupMsg(null);
    try {
      const res = await window.tutorApi.saveBackupWithDialog();
      if (res.canceled) {
        setBackupMsg('Exportación cancelada.');
        return;
      }
      setBackupMsg(
        `✅ Copia guardada en ${res.filePath} (${res.counts?.units} uds, ${res.counts?.mistakes} errores SRS). Compatible con Android.`
      );
    } catch (err) {
      setBackupMsg(err instanceof Error ? err.message : 'Error exportando copia.');
    }
  };

  const handleImportBackup = async () => {
    setBackupMsg(null);
    try {
      const res = await window.tutorApi.importBackupWithDialog();
      if (res.canceled || !res.bootstrap) {
        setBackupMsg('Importación cancelada.');
        return;
      }
      onBootstrapChange(res.bootstrap);
      setBackupMsg(
        `✅ Copia restaurada: ${res.counts?.units} uds, ${res.counts?.mistakes} errores SRS, ${res.counts?.summaries} resúmenes.`
      );
    } catch (err) {
      setBackupMsg(err instanceof Error ? err.message : 'Archivo JSON inválido.');
    }
  };

  return (
    <div className="view-scroll stack-md">
      <h2>Ajustes del Tutor y Consumo (Windows)</h2>

      <div className="card stack-sm">
        <div className="row-between">
          <div className="row gap-xs">
            <Palette size={17} color="var(--accent)" />
            <h3>Tema y entorno gráfico</h3>
          </div>
          <span className="badge badge-info">
            {APP_THEME_LIST.find((t) => t.id === profile.app_theme)?.label ?? 'Oscuro'}
          </span>
        </div>
        <div className="muted tiny">
          Elige el aspecto de toda la app. Se guarda automáticamente en tu perfil y se sincroniza con Android y Google Drive.
        </div>
        <div className="theme-grid">
          {APP_THEME_LIST.map((theme) => {
            const active = profile.app_theme === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                className={`theme-card ${active ? 'active' : ''}`}
                onClick={() => void patchProfile({ app_theme: theme.id })}
              >
                <div className="row-between gap-xs">
                  <strong className="small">{theme.label}</strong>
                  {active ? (
                    <span className="badge badge-ok">Activo</span>
                  ) : (
                    <span className="tiny muted">
                      {theme.mode === 'light' ? 'Claro' : 'Oscuro'}
                    </span>
                  )}
                </div>
                <div className="theme-preview-strip">
                  {theme.swatches.map((hex, i) => (
                    <span
                      key={i}
                      className="theme-swatch"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <div className="tiny muted">{theme.subtitleEs}</div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="card stack-sm">
        <h3>Motor de voz del tutor (Híbrido)</h3>
        {(
          [
            [
              'local_speech',
              kokoroStatus.available
                ? 'Voz Neural Local Kokoro-82M (Offline · 0 € · Recomendada)'
                : 'Voz nativa Windows / Microsoft Edge (Instantánea · 0 € · Recomendada)',
              kokoroStatus.available
                ? 'Motor neuronal local Kokoro-ONNX v1.0 instalado en tu PC con caché WAV en disco. Sin internet ni gasto API.'
                : 'Cero latencia y 0 €. Prioriza voces Microsoft Natural/Neural en inglés instaladas en Windows.',
            ],
            [
              'gemini_tts',
              'Voz IA Gemini (Nube · caché WAV en disco · más lenta)',
              'Genera audio WAV en la nube y lo guarda en disco hasta 60 audios para no repetir gasto.',
            ],
          ] as Array<[TtsEngine, string, string]>
        ).map(([val, label, hint]) => (
          <button
            key={val}
            type="button"
            className={`option-btn ${profile.tts_engine === val ? 'active' : ''}`}
            onClick={() => void patchProfile({ tts_engine: val })}
          >
            <div>
              <strong>{label}</strong>
              <div className="muted tiny">{hint}</div>
            </div>
          </button>
        ))}

        {profile.tts_engine === 'gemini_tts' ? (
          <div className="stack-sm">
            <div className="chips-row">
              {GEMINI_TTS_VOICES.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className={`filter-pill ${
                    profile.gemini_tts_voice === v.id ? 'active' : ''
                  }`}
                  onClick={() => void patchProfile({ gemini_tts_voice: v.id })}
                >
                  {v.label} · {v.tone}
                </button>
              ))}
            </div>
            <label className="row-between small">
              <span>
                Permitir usar clave Paid para Voz IA (desactivado por defecto)
              </span>
              <input
                type="checkbox"
                checked={profile.allow_paid_tts}
                onChange={(e) =>
                  void patchProfile({ allow_paid_tts: e.target.checked })
                }
              />
            </label>
          </div>
        ) : (
          <div className="stack-sm">
            <div
              className={kokoroStatus.available ? 'banner-ok' : 'banner-warn'}
            >
              {kokoroStatus.available ? (
                <>
                  <strong>Kokoro-82M neural activo (0 € · Offline)</strong>
                  <div className="tiny muted">
                    Voces US/UK de estudio locales en {kokoroStatus.installDir} con caché WAV en disco.
                  </div>
                </>
              ) : (
                <>
                  <strong>Kokoro local no detectado — usando Windows Speech</strong>
                  <div className="tiny muted">
                    {kokoroStatus.reason ??
                      'Puedes usar las voces de Windows mientras tanto.'}
                  </div>
                </>
              )}
            </div>

            {kokoroStatus.available ? (
              <div className="stack-xs">
                <strong className="small">Voces neurales Kokoro (US & UK)</strong>
                <div className="chips-row">
                  <button
                    type="button"
                    className={`filter-pill ${
                      profile.tts_voice_id === null ? 'active' : ''
                    }`}
                    onClick={() => void patchProfile({ tts_voice_id: null })}
                  >
                    Automática (Kokoro US/UK según acento)
                  </button>
                  {kokoroStatus.voices.map((kv) => {
                    const fullId = `${KOKORO_VOICE_PREFIX}${kv.id}`;
                    return (
                      <button
                        key={kv.id}
                        type="button"
                        className={`filter-pill ${
                          profile.tts_voice_id === fullId ? 'active' : ''
                        }`}
                        title={kv.note}
                        onClick={() => void patchProfile({ tts_voice_id: fullId })}
                      >
                        {kv.label} · {kv.gender}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="stack-xs">
              <div className="row-between">
                <strong className="small">
                  {kokoroStatus.available
                    ? 'Voces de respaldo Windows / Edge'
                    : 'Voces en inglés detectadas en Windows'}
                </strong>
                <button
                  type="button"
                  className="btn-ghost-sm"
                  disabled={loadingVoices}
                  onClick={() => void reloadVoices()}
                >
                  <RefreshCw size={13} />{' '}
                  {loadingVoices ? 'Cargando...' : 'Recargar voces'}
                </button>
              </div>
              <div className="chips-row">
                {!kokoroStatus.available ? (
                  <button
                    type="button"
                    className={`filter-pill ${
                      profile.tts_voice_id === null ? 'active' : ''
                    }`}
                    onClick={() => void patchProfile({ tts_voice_id: null })}
                  >
                    Automática (Mejor en-US)
                  </button>
                ) : null}
                {voices.slice(0, 10).map((v) => (
                  <button
                    key={v.voiceURI}
                    type="button"
                    className={`filter-pill ${
                      profile.tts_voice_id === v.voiceURI ? 'active' : ''
                    }`}
                    onClick={() => void patchProfile({ tts_voice_id: v.voiceURI })}
                  >
                    {v.name} ({v.lang})
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="row gap-sm">
          {ALLOWED_SPEECH_RATES.map((r) => (
            <button
              key={r}
              type="button"
              className={`filter-pill ${
                Math.abs(profile.speech_rate - r) < 0.03 ? 'active' : ''
              }`}
              onClick={() =>
                void patchProfile({
                  speech_rate: r,
                  speech_rate_manual_override: true,
                })
              }
            >
              {r}x
            </button>
          ))}
          <button
            type="button"
            className="btn btn-secondary"
            disabled={testingVoice}
            onClick={() => void handleTestVoice()}
          >
            <Volume2 size={15} />
            {testingVoice ? 'Sintetizando...' : 'Probar voz actual'}
          </button>
        </div>
        {voiceNote ? (
          <div className="small" style={{ color: 'var(--accent-text)' }}>
            {voiceNote}
          </div>
        ) : null}
      </div>

      <div className="card stack-sm">
        <h3>Avatar expresivo 2D (0 €)</h3>
        <label className="row-between small">
          <span>Mostrar avatar animado en el tutor</span>
          <input
            type="checkbox"
            checked={profile.avatar_enabled}
            onChange={(e) =>
              void patchProfile({ avatar_enabled: e.target.checked })
            }
          />
        </label>

        {profile.avatar_enabled ? (
          <div className="stack-sm">
            <DesktopAvatar
              style={profile.avatar_style}
              state={previewState}
              emotion={previewEmotion}
              size="preview"
            />
            <div className="row gap-sm">
              {AVATAR_STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`filter-pill ${
                    profile.avatar_style === opt.id ? 'active' : ''
                  }`}
                  onClick={() => void patchProfile({ avatar_style: opt.id })}
                >
                  {opt.name} · {opt.taglineEs}
                </button>
              ))}
            </div>
            <div className="chips-row">
              {(
                [
                  ['Alegre', 'happy', 'idle'],
                  ['Guiño', 'playful', 'idle'],
                  ['Riendo', 'laughing', 'speaking'],
                  ['Orgulloso', 'proud', 'idle'],
                  ['Pensando', 'thinking', 'thinking'],
                ] as Array<[string, TutorEmotion, AvatarState]>
              ).map(([label, emo, st]) => (
                <button
                  key={label}
                  type="button"
                  className={`filter-pill ${
                    previewEmotion === emo && previewState === st ? 'active' : ''
                  }`}
                  onClick={() => {
                    setPreviewEmotion(emo);
                    setPreviewState(st);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <div className="card stack-sm">
        <h3>Preferencias pedagógicas y modelo</h3>
        <div className="row gap-sm">
          {(
            [
              ['en-US', 'Americano (en-US)'],
              ['en-GB', 'Británico (en-GB)'],
            ] as Array<[BaseAccent, string]>
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              className={`filter-pill ${
                profile.base_accent === val ? 'active' : ''
              }`}
              onClick={() => void patchProfile({ base_accent: val })}
            >
              {label}
            </button>
          ))}

          {(
            [
              ['gentle', 'Suave'],
              ['balanced', 'Equilibrado'],
              ['strict', 'Estricto'],
            ] as Array<[CorrectionStrictness, string]>
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              className={`filter-pill ${
                profile.correction_strictness === val ? 'active' : ''
              }`}
              onClick={() => void patchProfile({ correction_strictness: val })}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="row-between small">
          <span>Notas UK ocasionales (elevator/lift)</span>
          <input
            type="checkbox"
            checked={profile.uk_notes_enabled}
            onChange={(e) =>
              void patchProfile({ uk_notes_enabled: e.target.checked })
            }
          />
        </label>

        <label className="row-between small">
          <span>Modo "Oído primero" (oculta texto al principio)</span>
          <input
            type="checkbox"
            checked={profile.audio_first_mode}
            onChange={(e) =>
              void patchProfile({ audio_first_mode: e.target.checked })
            }
          />
        </label>

        <label className="row-between small">
          <span>Subtítulos por turno en prácticas de voz</span>
          <input
            type="checkbox"
            checked={profile.subtitles_enabled}
            onChange={(e) =>
              void patchProfile({ subtitles_enabled: e.target.checked })
            }
          />
        </label>
      </div>

      <div className="card stack-sm">
        <div className="row-between">
          <div className="row gap-xs">
            <Target size={17} color="var(--accent)" />
            <h3>Objetivo personal y ruta de estudio</h3>
          </div>
          <span className="badge badge-info">
            {getLearningGoalMeta(profile.learning_goal).shortLabelEs}
          </span>
        </div>
        <div className="muted tiny">
          Adapta tu plan diario de ~10 minutos, los ejemplos del tutor y las recomendaciones de roleplays manteniendo tu nivel CEFR ({profile.cefr_level}).
        </div>
        <div className="goal-grid">
          {LEARNING_GOAL_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`goal-card ${
                profile.learning_goal === opt.id ? 'active' : ''
              }`}
              onClick={() => void patchProfile({ learning_goal: opt.id })}
            >
              <strong className="small">{opt.labelEs}</strong>
              <span className="muted tiny">{opt.descriptionEs}</span>
            </button>
          ))}
        </div>

        <textarea
          className="textarea"
          rows={3}
          value={extraDraft}
          onChange={(e) => setExtraDraft(e.target.value)}
          placeholder="Instrucciones extra para el tutor (ej. entrevistas técnicas, inglés de negocios)..."
        />
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            void patchProfile({ extra_tutor_instructions: extraDraft }).then(
              () => {
                setSavedNotice(true);
                setTimeout(() => setSavedNotice(false), 2000);
              }
            );
          }}
        >
          {savedNotice ? '¡Instrucciones guardadas!' : 'Guardar instrucciones'}
        </button>

        <div className="row gap-sm">
          {(
            [
              ['gemini-3.8-flash', '3.8 Flash (Estándar)'],
              ['gemini-3.5-flash-lite', '3.5 Flash-Lite (Eco)'],
            ] as Array<[GeminiModelId, string]>
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              className={`filter-pill ${
                profile.preferred_model === val ? 'active' : ''
              }`}
              onClick={() => void patchProfile({ preferred_model: val })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="card stack-sm">
        <h3>Modo de claves API (Velocidad vs Coste)</h3>
        <div className="muted tiny">
          Si Free devuelve 429 entra en enfriamiento 10 min automáticamente para
          ir directo a Paid sin esperas repetidas.
        </div>
        <div className="row gap-sm">
          {(
            [
              ['free_first', 'Free → Paid'],
              ['paid_only', 'Solo Paid (Rápido)'],
              ['free_only', 'Solo Free (0 €)'],
            ] as Array<[ApiKeyMode, string]>
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              className={`filter-pill ${
                profile.api_key_mode === val ? 'active' : ''
              }`}
              onClick={() => void patchProfile({ api_key_mode: val })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <ApiKeyManagerCard
        envStatus={envStatus}
        compact
        onUpdated={() =>
          void window.tutorApi.getBootstrap().then(onBootstrapChange)
        }
      />

      <div className="card">
        <BudgetGauge
          monthlyUsage={monthlyUsage}
          budgetEur={profile.monthly_budget_eur}
        />
      </div>

      <DriveSyncCard
        bootstrap={bootstrap}
        onBootstrapChange={onBootstrapChange}
      />

      <div className="card stack-sm">
        <h3>Copia de seguridad SQLite (Android ↔ Windows .json)</h3>
        <p className="muted small">
          Exporta o importa el mismo archivo JSON entre tu Android y este PC
          (perfil, 70 unidades, errores SRS, historial por días y consumo; nunca incluye claves).
        </p>
        <div className="row gap-sm">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void handleExportBackup()}
          >
            <Download size={15} /> Exportar copia (.json)
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void handleImportBackup()}
          >
            <Upload size={15} /> Importar copia (.json)
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onRedoPlacement}
          >
            <School size={15} /> Rehacer examen de nivel
          </button>
        </div>
        {backupMsg ? <div className="small">{backupMsg}</div> : null}
      </div>
    </div>
  );
}
