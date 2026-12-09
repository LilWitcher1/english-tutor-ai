import type { AudioPlayer, AudioStatus } from 'expo-audio';
import type { SpeechOptions, Voice } from 'expo-speech';
import {
  DEFAULT_GEMINI_TTS_MODEL,
  type GeminiTtsModelId,
} from '../config/envCore';
import type { BaseAccent, TtsEngine } from '../domain/types';
import { base64ToBytes } from './audioUtils';
import type { SynthesizeSpeechResult } from './geminiService';

export const ALLOWED_SPEECH_RATES = [0.75, 1.0, 1.15] as const;
export type SpeechRatePreset = (typeof ALLOWED_SPEECH_RATES)[number];

export const DEFAULT_GEMINI_TTS_VOICE = 'Kore';

export interface GeminiVoiceOption {
  id: string;
  label: string;
  tone: string;
  descriptionEs: string;
}

export const GEMINI_TTS_VOICES: readonly GeminiVoiceOption[] = [
  {
    id: 'Kore',
    label: 'Kore',
    tone: 'Clara y equilibrada',
    descriptionEs: 'Pronunciación nítida y natural (Recomendada).',
  },
  {
    id: 'Zephyr',
    label: 'Zephyr',
    tone: 'Brillante y ágil',
    descriptionEs: 'Ritmo fresco para conversación diaria.',
  },
  {
    id: 'Puck',
    label: 'Puck',
    tone: 'Cercana y animada',
    descriptionEs: 'Tono amigable y expresivo.',
  },
  {
    id: 'Achird',
    label: 'Achird',
    tone: 'Conversacional',
    descriptionEs: 'Fluida y relajada para charlas largas.',
  },
  {
    id: 'Sulafat',
    label: 'Sulafat',
    tone: 'Cálida y paciente',
    descriptionEs: 'Ideal si estás empezando desde A0-A2.',
  },
  {
    id: 'Charon',
    label: 'Charon',
    tone: 'Informativa y pausada',
    descriptionEs: 'Voz grave, clara para explicaciones.',
  },
  {
    id: 'Aoede',
    label: 'Aoede',
    tone: 'Natural y ligera',
    descriptionEs: 'Entonación americana fluida.',
  },
  {
    id: 'Iapetus',
    label: 'Iapetus',
    tone: 'Articulada',
    descriptionEs: 'Énfasis claro para shadowing y fonética.',
  },
] as const;

export interface SpeechModuleLike {
  speak(text: string, options?: SpeechOptions): void;
  stop(): Promise<void>;
  getAvailableVoicesAsync(): Promise<Voice[]>;
}

export interface AudioPlayerLike {
  shouldCorrectPitch: boolean;
  replace(source: string): void;
  seekTo(seconds: number): Promise<void>;
  setPlaybackRate(rate: number): void;
  play(): void;
  pause(): void;
  remove(): void;
  addListener(
    eventName: 'playbackStatusUpdate',
    listener: (status: Pick<AudioStatus, 'didJustFinish' | 'error'>) => void
  ): { remove(): void };
}

export interface TtsCacheStorageLike {
  getFileUriForKey?(fileKey: string): string;
  writeWavBase64(fileKey: string, base64Wav: string): Promise<string>;
  exists(fileUri: string): boolean;
  deleteFile(fileUri: string): void;
}

export interface HybridTtsDependencies {
  getSpeechModule?: () => SpeechModuleLike | null;
  createAudioPlayer?: (source: string) => AudioPlayerLike | null;
  setPlaybackAudioMode?: () => Promise<void>;
  cacheStorage?: TtsCacheStorageLike;
}

export interface GeminiTtsSynthesizer {
  synthesizeSpeech(params: {
    text: string;
    voiceName?: string;
    baseAccent?: BaseAccent;
    modelOverride?: GeminiTtsModelId;
    styleHint?: string;
  }): Promise<SynthesizeSpeechResult>;
}

export interface CachedTtsAudio {
  cacheKey: string;
  fileUri: string;
  text: string;
  voiceName: string;
  language: BaseAccent;
  model: GeminiTtsModelId;
  durationMs: number;
}

export interface SpeakEngineInfo {
  engine: TtsEngine;
  cached: boolean;
  voiceUsed: string | null;
  fallbackReason?: string;
}

export interface SpeakTutorOptions {
  rate: number;
  language: BaseAccent;
  engine?: TtsEngine;
  geminiVoice?: string | null;
  localVoiceId?: string | null;
  /** Backwards-compatible alias for localVoiceId */
  voiceId?: string | null;
  preferredGender?: 'F' | 'M';
  pitch?: number;
  ttsModel?: GeminiTtsModelId;
  geminiService?: GeminiTtsSynthesizer | null;
  onStart?: () => void;
  onDone?: () => void;
  onError?: (err: Error) => void;
  onEngineUsed?: (info: SpeakEngineInfo) => void;
}

const MAX_CACHED_FILES = 60;
const cachedAudioMap = new Map<string, CachedTtsAudio>();
let lastCachedKey: string | null = null;
let lastUserReplayFileUri: string | null = null;
let activeAudioPlayer: AudioPlayerLike | null = null;
let activePlaybackSub: { remove(): void } | null = null;
let overrideDeps: HybridTtsDependencies = {};
let currentSpeakingState = false;
const speakingListeners = new Set<(speaking: boolean) => void>();

function notifySpeakingState(next: boolean): void {
  if (currentSpeakingState === next) return;
  currentSpeakingState = next;
  for (const listener of speakingListeners) {
    try {
      listener(next);
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function isTtsSpeaking(): boolean {
  return currentSpeakingState;
}

export function subscribeTtsSpeaking(
  listener: (isSpeaking: boolean) => void
): () => void {
  speakingListeners.add(listener);
  return () => {
    speakingListeners.delete(listener);
  };
}

function isReactNativeRuntime(): boolean {
  return (
    typeof navigator !== 'undefined' && navigator.product === 'ReactNative'
  );
}

function defaultGetSpeechModule(): SpeechModuleLike | null {
  if (!isReactNativeRuntime()) {
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-speech') as SpeechModuleLike;
  } catch {
    return null;
  }
}

function getExpoAudioModule(): typeof import('expo-audio') | null {
  if (!isReactNativeRuntime()) {
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-audio') as typeof import('expo-audio');
  } catch {
    return null;
  }
}

function getExpoFileSystemModule(): typeof import('expo-file-system') | null {
  if (!isReactNativeRuntime()) {
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-file-system') as typeof import('expo-file-system');
  } catch {
    return null;
  }
}

function defaultCreateAudioPlayer(source: string): AudioPlayerLike | null {
  const audioMod = getExpoAudioModule();
  if (!audioMod) return null;
  const player: AudioPlayer = audioMod.createAudioPlayer(source, {
    updateInterval: 200,
  });
  return player as unknown as AudioPlayerLike;
}

async function defaultSetPlaybackAudioMode(): Promise<void> {
  const audioMod = getExpoAudioModule();
  if (!audioMod) return;
  await audioMod.setAudioModeAsync({
    allowsRecording: false,
    playsInSilentMode: true,
    shouldRouteThroughEarpiece: false,
    interruptionMode: 'duckOthers',
  });
}

async function writeBase64File(
  file: {
    write: (
      content: string | Uint8Array | ArrayBuffer,
      options?: { encoding?: 'base64' | 'utf8' }
    ) => Promise<void>;
  },
  cleanBase64: string
): Promise<void> {
  try {
    await file.write(cleanBase64, { encoding: 'base64' });
  } catch {
    const bytes = base64ToBytes(cleanBase64);
    const arrayBuffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength
    ) as ArrayBuffer;
    await file.write(arrayBuffer);
  }
}

function cleanupLastUserReplayFile(): void {
  if (!lastUserReplayFileUri) return;
  const fsMod = getExpoFileSystemModule();
  if (fsMod) {
    try {
      const prev = new fsMod.File(lastUserReplayFileUri);
      if (prev.exists) {
        prev.delete();
      }
    } catch {
      // Best-effort cleanup
    }
  }
  lastUserReplayFileUri = null;
}

function buildSafeCacheFileName(fileKey: string): string {
  return `tts_${fileKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48)}.wav`;
}

function defaultCacheStorage(): TtsCacheStorageLike {
  return {
    getFileUriForKey(fileKey: string): string {
      const fsMod = getExpoFileSystemModule();
      if (!fsMod) return '';
      return new fsMod.File(fsMod.Paths.cache, buildSafeCacheFileName(fileKey)).uri;
    },
    async writeWavBase64(fileKey: string, base64Wav: string): Promise<string> {
      const fsMod = getExpoFileSystemModule();
      if (!fsMod) {
        throw new Error('expo-file-system no disponible fuera de React Native.');
      }
      const target = new fsMod.File(
        fsMod.Paths.cache,
        buildSafeCacheFileName(fileKey)
      );
      if (target.exists) {
        target.delete();
      }
      target.create({ overwrite: true, intermediates: true });
      await writeBase64File(target, base64Wav);
      return target.uri;
    },
    exists(fileUri: string): boolean {
      const fsMod = getExpoFileSystemModule();
      if (!fsMod) return false;
      try {
        return new fsMod.File(fileUri).exists;
      } catch {
        return false;
      }
    },
    deleteFile(fileUri: string): void {
      const fsMod = getExpoFileSystemModule();
      if (!fsMod) return;
      try {
        const f = new fsMod.File(fileUri);
        if (f.exists) {
          f.delete();
        }
      } catch {
        // Best-effort cleanup
      }
    },
  };
}

function getSpeechModule(): SpeechModuleLike | null {
  return overrideDeps.getSpeechModule
    ? overrideDeps.getSpeechModule()
    : defaultGetSpeechModule();
}

function getCacheStorage(): TtsCacheStorageLike {
  return overrideDeps.cacheStorage ?? defaultCacheStorage();
}

export function configureTtsDependencies(deps: HybridTtsDependencies): void {
  overrideDeps = deps;
}

export function resetTtsDependencies(): void {
  overrideDeps = {};
}

export function clampSpeechRate(rate: number): number {
  return Math.min(1.15, Math.max(0.75, Number(rate.toFixed(2))));
}

function normalizeLocaleTag(locale: string): string {
  return locale.replace('_', '-').toLowerCase().trim();
}

const FEMALE_VOICE_HINTS = [
  'female',
  'woman',
  'af_',
  'bf_',
  'aria',
  'jenny',
  'ava',
  'emma',
  'samantha',
  'karen',
  'serena',
  'libby',
  'sonia',
  'bella',
  'heart',
  'nicole',
  'isabella',
  'kore',
  'aoede',
  'tpf',
  'sfg',
  'iol',
];

const MALE_VOICE_HINTS = [
  'male',
  'man',
  'am_',
  'bm_',
  'guy',
  'andrew',
  'brian',
  'ryan',
  'daniel',
  'oliver',
  'george',
  'lewis',
  'michael',
  'fenrir',
  'charon',
  'puck',
  'iom',
  'tpd',
];

function scoreLocalVoice(
  voice: Voice,
  preferredLangNorm: string,
  preferredGender?: 'F' | 'M'
): number {
  const langNorm = normalizeLocaleTag(voice.language);
  if (!langNorm.startsWith('en')) {
    return -1000;
  }

  let score = 0;
  if (langNorm === preferredLangNorm) {
    score += 120;
  } else if (langNorm.startsWith('en-us')) {
    score += 60;
  } else if (langNorm.startsWith('en-gb')) {
    score += 40;
  } else {
    score += 20;
  }

  if (String(voice.quality).toLowerCase() === 'enhanced') {
    score += 60;
  }

  const hay = `${voice.identifier} ${voice.name}`.toLowerCase();
  if (
    hay.includes('bookfusion') ||
    hay.includes('sherpa') ||
    hay.includes('kokoro') ||
    hay.includes('piper')
  ) {
    score += 45;
  }
  if (hay.includes('-local') || hay.includes('local')) {
    score += 18;
  }
  if (
    hay.includes('en-us-x-') ||
    hay.includes('neural') ||
    hay.includes('natural') ||
    hay.includes('wavenet') ||
    hay.includes('studio')
  ) {
    score += 25;
  }
  if (hay.includes('network')) {
    score -= 8;
  }

  if (preferredGender === 'F') {
    if (FEMALE_VOICE_HINTS.some((h) => hay.includes(h))) score += 55;
    if (MALE_VOICE_HINTS.some((h) => hay.includes(h))) score -= 25;
  } else if (preferredGender === 'M') {
    if (MALE_VOICE_HINTS.some((h) => hay.includes(h))) score += 55;
    if (FEMALE_VOICE_HINTS.some((h) => hay.includes(h))) score -= 25;
  }

  return score;
}

export function selectBestLocalEnglishVoice(
  voices: readonly Voice[],
  preferredLanguage: BaseAccent = 'en-US',
  explicitVoiceId?: string | null,
  preferredGender?: 'F' | 'M'
): Voice | null {
  if (explicitVoiceId) {
    const exact = voices.find((v) => v.identifier === explicitVoiceId);
    if (exact) {
      return exact;
    }
  }

  const preferredNorm = normalizeLocaleTag(preferredLanguage);
  const candidates = voices
    .filter((v) => normalizeLocaleTag(v.language).startsWith('en'))
    .map((voice) => ({
      voice,
      score: scoreLocalVoice(voice, preferredNorm, preferredGender),
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.voice.identifier.localeCompare(b.voice.identifier);
    });

  return candidates[0]?.voice ?? null;
}

export async function listLocalEnglishVoices(
  preferredLanguage: BaseAccent = 'en-US'
): Promise<Voice[]> {
  const speech = getSpeechModule();
  if (!speech) return [];
  try {
    const voices = await speech.getAvailableVoicesAsync();
    const preferredNorm = normalizeLocaleTag(preferredLanguage);
    return voices
      .filter((v) => normalizeLocaleTag(v.language).startsWith('en'))
      .sort((a, b) => {
        const diff =
          scoreLocalVoice(b, preferredNorm) - scoreLocalVoice(a, preferredNorm);
        return diff !== 0 ? diff : a.identifier.localeCompare(b.identifier);
      });
  } catch {
    return [];
  }
}

export async function listEnglishVoices(): Promise<Voice[]> {
  return listLocalEnglishVoices('en-US');
}

function buildCacheKey(params: {
  model: GeminiTtsModelId;
  voiceName: string;
  language: BaseAccent;
  text: string;
}): string {
  return `${params.model}::${params.voiceName}::${params.language}::${params.text}`;
}

function makeShortFileKey(cacheKey: string): string {
  let h1 = 2166136261;
  let h2 = 33554467;
  for (let i = 0; i < cacheKey.length; i += 1) {
    const code = cacheKey.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 16777619);
    h2 ^= code + i;
    h2 = Math.imul(h2, 16777619);
  }
  return `k_${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}_${cacheKey.length}`;
}

function storeCachedEntry(entry: CachedTtsAudio): void {
  const storage = getCacheStorage();
  if (cachedAudioMap.has(entry.cacheKey)) {
    cachedAudioMap.delete(entry.cacheKey);
  }
  cachedAudioMap.set(entry.cacheKey, entry);
  lastCachedKey = entry.cacheKey;

  while (cachedAudioMap.size > MAX_CACHED_FILES) {
    const oldestKey = cachedAudioMap.keys().next().value;
    if (!oldestKey) break;
    const evicted = cachedAudioMap.get(oldestKey);
    cachedAudioMap.delete(oldestKey);
    if (evicted && evicted.fileUri !== entry.fileUri) {
      storage.deleteFile(evicted.fileUri);
    }
  }
}

export function getLastCachedTutorAudio(): CachedTtsAudio | null {
  if (!lastCachedKey) return null;
  const entry = cachedAudioMap.get(lastCachedKey);
  if (!entry) return null;
  if (!getCacheStorage().exists(entry.fileUri)) {
    cachedAudioMap.delete(lastCachedKey);
    lastCachedKey = null;
    return null;
  }
  return entry;
}

export function clearTtsAudioCache(): void {
  const storage = getCacheStorage();
  for (const entry of cachedAudioMap.values()) {
    storage.deleteFile(entry.fileUri);
  }
  cachedAudioMap.clear();
  lastCachedKey = null;
}

function releaseActivePlayer(): void {
  if (activePlaybackSub) {
    try {
      activePlaybackSub.remove();
    } catch {
      // Ignore cleanup errors
    }
    activePlaybackSub = null;
  }
  if (activeAudioPlayer) {
    try {
      activeAudioPlayer.pause();
      activeAudioPlayer.remove();
    } catch {
      // Ignore release errors
    }
    activeAudioPlayer = null;
  }
  notifySpeakingState(false);
}

export async function stopTutorSpeech(): Promise<void> {
  releaseActivePlayer();
  cleanupLastUserReplayFile();
  notifySpeakingState(false);
  const speech = getSpeechModule();
  if (!speech) return;
  try {
    await speech.stop();
  } catch {
    // Ignore stop errors when engine is idle
  }
}

async function playLocalWavFile(
  fileUri: string,
  rate: number,
  callbacks: {
    onStart?: () => void;
    onDone?: () => void;
    onError?: (err: Error) => void;
  },
  deps?: HybridTtsDependencies
): Promise<boolean> {
  const setMode =
    deps?.setPlaybackAudioMode ??
    overrideDeps.setPlaybackAudioMode ??
    defaultSetPlaybackAudioMode;
  const makePlayer =
    deps?.createAudioPlayer ??
    overrideDeps.createAudioPlayer ??
    defaultCreateAudioPlayer;

  await setMode();
  releaseActivePlayer();

  const player = makePlayer(fileUri);
  if (!player) {
    return false;
  }

  activeAudioPlayer = player;
  activePlaybackSub = player.addListener('playbackStatusUpdate', (status) => {
    if (status.error) {
      notifySpeakingState(false);
      callbacks.onError?.(new Error(status.error));
      return;
    }
    if (status.didJustFinish) {
      notifySpeakingState(false);
      callbacks.onDone?.();
    }
  });

  player.shouldCorrectPitch = true;
  try {
    await player.seekTo(0);
  } catch {
    // Brand-new player starts at 0 even if seekTo resolves only after STATE_READY
  }
  player.setPlaybackRate(clampSpeechRate(rate));
  notifySpeakingState(true);
  callbacks.onStart?.();
  player.play();
  return true;
}

async function speakViaLocalSpeech(
  cleanedText: string,
  options: {
    rate: number;
    language: BaseAccent;
    localVoiceId?: string | null;
    preferredGender?: 'F' | 'M';
    pitch?: number;
    onStart?: () => void;
    onDone?: () => void;
    onError?: (err: Error) => void;
  }
): Promise<string | null> {
  const speech = getSpeechModule();
  if (!speech) {
    notifySpeakingState(false);
    return null;
  }

  let selectedVoice: Voice | null = null;
  try {
    const available = await speech.getAvailableVoicesAsync();
    selectedVoice = selectBestLocalEnglishVoice(
      available,
      options.language,
      options.localVoiceId,
      options.preferredGender
    );
  } catch {
    selectedVoice = null;
  }

  const chosenVoiceId = selectedVoice?.identifier ?? options.localVoiceId ?? null;
  const clampedPitch = Math.min(1.15, Math.max(0.85, options.pitch ?? 1.0));
  const speechOpts: SpeechOptions = {
    language: selectedVoice?.language ?? options.language,
    rate: clampSpeechRate(options.rate),
    pitch: clampedPitch,
    ...(chosenVoiceId ? { voice: chosenVoiceId } : {}),
    onStart: () => {
      notifySpeakingState(true);
      options.onStart?.();
    },
    onDone: () => {
      notifySpeakingState(false);
      options.onDone?.();
    },
    onStopped: () => {
      notifySpeakingState(false);
      options.onDone?.();
    },
    onError: (err) => {
      notifySpeakingState(false);
      options.onError?.(err);
    },
  };

  try {
    speech.speak(cleanedText, speechOpts);
  } catch (err) {
    notifySpeakingState(false);
    options.onError?.(
      err instanceof Error ? err : new Error(String(err))
    );
  }
  return chosenVoiceId;
}

export async function speakTutorText(
  text: string,
  options: SpeakTutorOptions
): Promise<SpeakEngineInfo> {
  const cleaned = text.trim();
  if (!cleaned) {
    return {
      engine: 'local_speech',
      cached: false,
      voiceUsed: null,
    };
  }

  await stopTutorSpeech();

  const requestedEngine: TtsEngine =
    options.engine ?? (options.geminiService ? 'gemini_tts' : 'local_speech');
  const ttsModel: GeminiTtsModelId =
    options.ttsModel ?? DEFAULT_GEMINI_TTS_MODEL;
  const geminiVoice = options.geminiVoice?.trim() || DEFAULT_GEMINI_TTS_VOICE;
  const explicitLocalVoiceId = options.localVoiceId ?? options.voiceId ?? null;

  if (requestedEngine === 'gemini_tts' && options.geminiService) {
    const cacheKey = buildCacheKey({
      model: ttsModel,
      voiceName: geminiVoice,
      language: options.language,
      text: cleaned,
    });
    const storage = getCacheStorage();
    const shortKey = makeShortFileKey(cacheKey);
    const existing = cachedAudioMap.get(cacheKey);
    const diskUri =
      !existing || !storage.exists(existing.fileUri)
        ? storage.getFileUriForKey?.(shortKey) ?? null
        : null;
    const reusableUri =
      existing && storage.exists(existing.fileUri)
        ? existing.fileUri
        : diskUri && storage.exists(diskUri)
          ? diskUri
          : null;

    try {
      if (reusableUri) {
        if (!existing || existing.fileUri !== reusableUri) {
          storeCachedEntry({
            cacheKey,
            fileUri: reusableUri,
            text: cleaned,
            voiceName: geminiVoice,
            language: options.language,
            model: ttsModel,
            durationMs: 0,
          });
        } else {
          lastCachedKey = existing.cacheKey;
        }
        const played = await playLocalWavFile(reusableUri, options.rate, {
          onStart: options.onStart,
          onDone: options.onDone,
          onError: options.onError,
        });
        if (played) {
          const info: SpeakEngineInfo = {
            engine: 'gemini_tts',
            cached: true,
            voiceUsed: geminiVoice,
          };
          options.onEngineUsed?.(info);
          return info;
        }
      }

      const synth = await options.geminiService.synthesizeSpeech({
        text: cleaned,
        voiceName: geminiVoice,
        baseAccent: options.language,
        modelOverride: ttsModel,
      });

      const fileUri = await storage.writeWavBase64(
        shortKey,
        synth.audioBase64
      );

      storeCachedEntry({
        cacheKey,
        fileUri,
        text: cleaned,
        voiceName: geminiVoice,
        language: options.language,
        model: synth.model,
        durationMs: synth.audioDurationMs,
      });

      const played = await playLocalWavFile(fileUri, options.rate, {
        onStart: options.onStart,
        onDone: options.onDone,
        onError: options.onError,
      });
      if (played) {
        const info: SpeakEngineInfo = {
          engine: 'gemini_tts',
          cached: false,
          voiceUsed: geminiVoice,
        };
        options.onEngineUsed?.(info);
        return info;
      }
      throw new Error('Reproductor expo-audio no disponible.');
    } catch (err) {
      const reason =
        err instanceof Error ? err.message : 'Fallo en Gemini TTS';
      const fallbackVoiceId = await speakViaLocalSpeech(cleaned, {
        rate: options.rate,
        language: options.language,
        localVoiceId: explicitLocalVoiceId,
        preferredGender: options.preferredGender,
        pitch: options.pitch,
        onStart: options.onStart,
        onDone: options.onDone,
        onError: options.onError,
      });
      const info: SpeakEngineInfo = {
        engine: 'local_speech',
        cached: false,
        voiceUsed: fallbackVoiceId,
        fallbackReason: reason,
      };
      options.onEngineUsed?.(info);
      return info;
    }
  }

  const localVoiceUsed = await speakViaLocalSpeech(cleaned, {
    rate: options.rate,
    language: options.language,
    localVoiceId: explicitLocalVoiceId,
    preferredGender: options.preferredGender,
    pitch: options.pitch,
    onStart: options.onStart,
    onDone: options.onDone,
    onError: options.onError,
  });

  const info: SpeakEngineInfo = {
    engine: 'local_speech',
    cached: false,
    voiceUsed: localVoiceUsed,
  };
  options.onEngineUsed?.(info);
  return info;
}

export async function replayLastTutorAudio(
  rate: number,
  fallback?: Omit<SpeakTutorOptions, 'rate'> & { text?: string }
): Promise<SpeakEngineInfo> {
  const cached = getLastCachedTutorAudio();
  const canReuseCache =
    Boolean(cached) &&
    fallback?.engine !== 'local_speech' &&
    (!fallback?.geminiVoice || cached?.voiceName === fallback.geminiVoice) &&
    (!fallback?.language || cached?.language === fallback.language);

  if (cached && canReuseCache) {
    await stopTutorSpeech();
    try {
      const played = await playLocalWavFile(cached.fileUri, rate, {
        onStart: fallback?.onStart,
        onDone: fallback?.onDone,
        onError: fallback?.onError,
      });
      if (played) {
        const info: SpeakEngineInfo = {
          engine: 'gemini_tts',
          cached: true,
          voiceUsed: cached.voiceName,
        };
        fallback?.onEngineUsed?.(info);
        return info;
      }
    } catch {
      // Fall through to full speakTutorText if cached file playback fails
    }
  }

  if (fallback?.text) {
    return speakTutorText(fallback.text, {
      ...fallback,
      rate,
    });
  }

  return {
    engine: 'local_speech',
    cached: false,
    voiceUsed: null,
  };
}

function extensionForAudioMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('m4a') || lower.includes('mp4')) return 'm4a';
  if (lower.includes('aac')) return 'aac';
  if (lower.includes('webm')) return 'webm';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('mp3') || lower.includes('mpeg')) return 'mp3';
  return 'wav';
}

export async function playUserRecordedBase64(
  params: {
    base64: string;
    mimeType: string;
    rate?: number;
  },
  callbacks?: {
    onStart?: () => void;
    onDone?: () => void;
    onError?: (err: Error) => void;
  },
  deps?: HybridTtsDependencies
): Promise<void> {
  const cleaned = params.base64.trim();
  if (!cleaned) {
    throw new Error('No hay audio grabado disponible para reproducir.');
  }

  await stopTutorSpeech();

  let fileUri = '';
  const fsMod = getExpoFileSystemModule();
  if (fsMod) {
    const ext = extensionForAudioMime(params.mimeType);
    const uniqueName = `user_replay_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 6)}.${ext}`;
    const target = new fsMod.File(fsMod.Paths.cache, uniqueName);
    if (target.exists) {
      target.delete();
    }
    target.create({ overwrite: true, intermediates: true });
    await writeBase64File(target, cleaned);
    fileUri = target.uri;
    lastUserReplayFileUri = fileUri;
  } else {
    const storage = deps?.cacheStorage ?? overrideDeps.cacheStorage;
    if (!storage) {
      throw new Error('Almacenamiento temporal no disponible para reproducir tu voz.');
    }
    fileUri = await storage.writeWavBase64('user_replay_clip', cleaned);
  }

  const played = await playLocalWavFile(
    fileUri,
    params.rate ?? 1.0,
    callbacks ?? {},
    deps
  );
  if (!played) {
    throw new Error('Reproductor de audio no disponible en este dispositivo.');
  }
}
