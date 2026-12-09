import type { BaseAccent, TtsEngine } from '../../../src/domain/types';

export const ALLOWED_SPEECH_RATES = [0.75, 1.0, 1.15] as const;
export const DEFAULT_GEMINI_TTS_VOICE = 'Kore';
export const KOKORO_VOICE_PREFIX = 'kokoro:';

export function isKokoroVoiceId(voiceId?: string | null): boolean {
  return Boolean(voiceId && voiceId.trim().startsWith(KOKORO_VOICE_PREFIX));
}

export const GEMINI_TTS_VOICES = [
  { id: 'Kore', label: 'Kore', tone: 'Clara y equilibrada' },
  { id: 'Zephyr', label: 'Zephyr', tone: 'Brillante y ágil' },
  { id: 'Puck', label: 'Puck', tone: 'Cercana y animada' },
  { id: 'Achird', label: 'Achird', tone: 'Conversacional' },
  { id: 'Sulafat', label: 'Sulafat', tone: 'Cálida y paciente' },
  { id: 'Charon', label: 'Charon', tone: 'Pausada' },
  { id: 'Aoede', label: 'Aoede', tone: 'Fluida US' },
  { id: 'Iapetus', label: 'Iapetus', tone: 'Articulada' },
] as const;

export interface DesktopVoiceItem {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
}

export interface SpeakEngineInfo {
  engine: TtsEngine;
  provider?: 'kokoro' | 'windows_speech' | 'gemini_tts';
  cached: boolean;
  voiceUsed: string | null;
  fallbackReason?: string;
}

export interface DesktopSpeakOptions {
  rate: number;
  language: BaseAccent;
  engine?: TtsEngine;
  geminiVoice?: string | null;
  localVoiceId?: string | null;
  preferredGender?: 'F' | 'M';
  pitch?: number;
  onStart?: () => void;
  onDone?: () => void;
  onError?: (err: Error) => void;
  onEngineUsed?: (info: SpeakEngineInfo) => void;
}

let activeAudioEl: HTMLAudioElement | null = null;
let lastAudioDataUrl: {
  dataUrl: string;
  text: string;
  voice: string;
  language: BaseAccent;
  provider: 'kokoro' | 'gemini_tts';
} | null = null;
let speaking = false;
let speakRequestSeq = 0;
const speakingListeners = new Set<(val: boolean) => void>();

function notifySpeaking(next: boolean): void {
  if (speaking === next) return;
  speaking = next;
  for (const listener of speakingListeners) {
    listener(next);
  }
}

export function isTtsSpeaking(): boolean {
  return speaking;
}

export function subscribeTtsSpeaking(
  listener: (val: boolean) => void
): () => void {
  speakingListeners.add(listener);
  return () => {
    speakingListeners.delete(listener);
  };
}

export function clampSpeechRate(rate: number): number {
  return Math.min(1.15, Math.max(0.75, Number(rate.toFixed(2))));
}

function normalizeLang(lang: string): string {
  return lang.replace('_', '-').toLowerCase().trim();
}

function scoreDesktopVoice(
  voice: SpeechSynthesisVoice,
  preferredLang: BaseAccent,
  preferredGender?: 'F' | 'M'
): number {
  const norm = normalizeLang(voice.lang);
  if (!norm.startsWith('en')) return -1000;

  let score = 0;
  if (norm === preferredLang.toLowerCase()) score += 120;
  else if (norm.startsWith('en-us')) score += 60;
  else if (norm.startsWith('en-gb')) score += 40;
  else score += 20;

  const hay = `${voice.name} ${voice.voiceURI}`.toLowerCase();
  if (hay.includes('natural') || hay.includes('neural')) score += 65;
  if (
    hay.includes('aria') ||
    hay.includes('jenny') ||
    hay.includes('guy') ||
    hay.includes('ava') ||
    hay.includes('andrew') ||
    hay.includes('emma') ||
    hay.includes('brian')
  ) {
    score += 35;
  }
  if (hay.includes('microsoft')) score += 20;
  if (voice.localService) score += 10;

  const femaleHints = ['aria', 'jenny', 'ava', 'emma', 'sonia', 'libby', 'zira', 'hazel', 'female'];
  const maleHints = ['guy', 'andrew', 'brian', 'ryan', 'george', 'david', 'mark', 'male'];
  if (preferredGender === 'F') {
    if (femaleHints.some((h) => hay.includes(h))) score += 50;
    if (maleHints.some((h) => hay.includes(h))) score -= 25;
  } else if (preferredGender === 'M') {
    if (maleHints.some((h) => hay.includes(h))) score += 50;
    if (femaleHints.some((h) => hay.includes(h))) score -= 25;
  }

  return score;
}

export async function listDesktopEnglishVoices(
  preferredLang: BaseAccent = 'en-US'
): Promise<DesktopVoiceItem[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return [];
  }

  let voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) {
    voices = await new Promise<SpeechSynthesisVoice[]>((resolve) => {
      const timer = setTimeout(() => {
        resolve(window.speechSynthesis.getVoices());
      }, 350);
      window.speechSynthesis.onvoiceschanged = () => {
        clearTimeout(timer);
        resolve(window.speechSynthesis.getVoices());
      };
    });
  }

  return voices
    .filter((v) => normalizeLang(v.lang).startsWith('en'))
    .sort(
      (a, b) =>
        scoreDesktopVoice(b, preferredLang) - scoreDesktopVoice(a, preferredLang)
    )
    .map((v) => ({
      voiceURI: v.voiceURI,
      name: v.name,
      lang: v.lang,
      localService: v.localService,
    }));
}

export async function stopTutorSpeech(): Promise<void> {
  speakRequestSeq += 1;
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
    } catch {
      // Ignore cleanup errors
    }
    activeAudioEl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore cancel errors
    }
  }
  notifySpeaking(false);
}

async function playWavDataUrl(
  dataUrl: string,
  rate: number,
  callbacks: Pick<DesktopSpeakOptions, 'onStart' | 'onDone' | 'onError'>
): Promise<void> {
  await stopTutorSpeech();
  const audio = new Audio(dataUrl);
  audio.playbackRate = clampSpeechRate(rate);
  activeAudioEl = audio;

  audio.onended = () => {
    if (activeAudioEl === audio) {
      activeAudioEl = null;
    }
    notifySpeaking(false);
    callbacks.onDone?.();
  };
  audio.onerror = () => {
    if (activeAudioEl === audio) {
      activeAudioEl = null;
    }
    notifySpeaking(false);
    callbacks.onError?.(new Error('No se pudo reproducir el archivo WAV.'));
  };

  notifySpeaking(true);
  callbacks.onStart?.();
  await audio.play();
}

export async function playRecordedAudioClip(
  clip: {
    base64: string;
    mimeType: string;
  },
  options?: {
    rate?: number;
    onStart?: () => void;
    onDone?: () => void;
    onError?: (err: Error) => void;
  }
): Promise<void> {
  const cleaned = clip.base64.trim();
  if (!cleaned) {
    throw new Error('No hay audio grabado disponible para reproducir.');
  }
  const dataUrl = `data:${clip.mimeType || 'audio/webm'};base64,${cleaned}`;
  await playWavDataUrl(dataUrl, options?.rate ?? 1.0, options ?? {});
}

async function speakViaBrowserSpeech(
  cleanedText: string,
  options: DesktopSpeakOptions
): Promise<string | null> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    notifySpeaking(false);
    return null;
  }

  const allVoices = window.speechSynthesis.getVoices();
  let chosen: SpeechSynthesisVoice | null = null;

  if (options.localVoiceId) {
    chosen =
      allVoices.find(
        (v) =>
          v.voiceURI === options.localVoiceId || v.name === options.localVoiceId
      ) ?? null;
  }

  if (!chosen) {
    const sorted = allVoices
      .filter((v) => normalizeLang(v.lang).startsWith('en'))
      .sort(
        (a, b) =>
          scoreDesktopVoice(b, options.language, options.preferredGender) -
          scoreDesktopVoice(a, options.language, options.preferredGender)
      );
    chosen = sorted[0] ?? null;
  }

  const utterance = new SpeechSynthesisUtterance(cleanedText);
  utterance.lang = chosen?.lang ?? options.language;
  utterance.rate = clampSpeechRate(options.rate);
  utterance.pitch = Math.min(1.15, Math.max(0.85, options.pitch ?? 1.0));
  if (chosen) {
    utterance.voice = chosen;
  }

  utterance.onstart = () => {
    notifySpeaking(true);
    options.onStart?.();
  };
  utterance.onend = () => {
    notifySpeaking(false);
    options.onDone?.();
  };
  utterance.onerror = () => {
    notifySpeaking(false);
    options.onError?.(new Error('Error en la síntesis de voz local de Windows.'));
  };

  window.speechSynthesis.speak(utterance);
  return chosen?.name ?? chosen?.voiceURI ?? options.localVoiceId ?? null;
}

export async function speakTutorText(
  text: string,
  options: DesktopSpeakOptions
): Promise<SpeakEngineInfo> {
  const cleaned = text.trim();
  if (!cleaned) {
    return { engine: 'local_speech', cached: false, voiceUsed: null };
  }

  await stopTutorSpeech();
  const mySeq = ++speakRequestSeq;
  const engine: TtsEngine = options.engine ?? 'local_speech';
  const geminiVoice = options.geminiVoice?.trim() || DEFAULT_GEMINI_TTS_VOICE;

  if (engine === 'gemini_tts') {
    try {
      const synth = await window.tutorApi.synthesizeGeminiTts({
        text: cleaned,
        voiceName: geminiVoice,
        baseAccent: options.language,
      });
      if (mySeq !== speakRequestSeq) {
        return { engine: 'gemini_tts', provider: 'gemini_tts', cached: synth.cached, voiceUsed: synth.voiceUsed };
      }
      const dataUrl = `data:audio/wav;base64,${synth.audioBase64}`;
      lastAudioDataUrl = {
        dataUrl,
        text: cleaned,
        voice: synth.voiceUsed,
        language: options.language,
        provider: 'gemini_tts',
      };
      await playWavDataUrl(dataUrl, options.rate, options);
      const info: SpeakEngineInfo = {
        engine: 'gemini_tts',
        provider: 'gemini_tts',
        cached: synth.cached,
        voiceUsed: synth.voiceUsed,
      };
      options.onEngineUsed?.(info);
      return info;
    } catch (err) {
      if (mySeq !== speakRequestSeq) {
        return { engine: 'local_speech', cached: false, voiceUsed: null };
      }
      const reason =
        err instanceof Error ? err.message : 'Fallo en Gemini TTS';
      const voiceUsed = await speakViaBrowserSpeech(cleaned, options);
      const info: SpeakEngineInfo = {
        engine: 'local_speech',
        provider: 'windows_speech',
        cached: false,
        voiceUsed,
        fallbackReason: reason,
      };
      options.onEngineUsed?.(info);
      return info;
    }
  }

  let kokoroFallbackReason: string | undefined;
  const shouldTryKokoro = !options.localVoiceId || isKokoroVoiceId(options.localVoiceId);

  if (
    shouldTryKokoro &&
    typeof window !== 'undefined' &&
    typeof window.tutorApi?.synthesizeKokoroTts === 'function'
  ) {
    try {
      const synth = await window.tutorApi.synthesizeKokoroTts({
        text: cleaned,
        voiceId: options.localVoiceId,
        baseAccent: options.language,
      });
      if (mySeq !== speakRequestSeq) {
        return { engine: 'local_speech', provider: 'kokoro', cached: synth.cached, voiceUsed: synth.voiceUsed };
      }
      const dataUrl = `data:audio/wav;base64,${synth.audioBase64}`;
      lastAudioDataUrl = {
        dataUrl,
        text: cleaned,
        voice: synth.voiceUsed,
        language: options.language,
        provider: 'kokoro',
      };
      await playWavDataUrl(dataUrl, options.rate, options);
      const info: SpeakEngineInfo = {
        engine: 'local_speech',
        provider: 'kokoro',
        cached: synth.cached,
        voiceUsed: synth.voiceUsed,
      };
      options.onEngineUsed?.(info);
      return info;
    } catch (err) {
      if (mySeq !== speakRequestSeq) {
        return { engine: 'local_speech', cached: false, voiceUsed: null };
      }
      kokoroFallbackReason =
        err instanceof Error ? err.message : 'Kokoro local no disponible';
    }
  }

  if (mySeq !== speakRequestSeq) {
    return { engine: 'local_speech', cached: false, voiceUsed: null };
  }
  const voiceUsed = await speakViaBrowserSpeech(cleaned, options);
  const info: SpeakEngineInfo = {
    engine: 'local_speech',
    provider: 'windows_speech',
    cached: false,
    voiceUsed,
    ...(kokoroFallbackReason ? { fallbackReason: kokoroFallbackReason } : {}),
  };
  options.onEngineUsed?.(info);
  return info;
}

export async function replayLastTutorAudio(
  rate: number,
  fallback?: Omit<DesktopSpeakOptions, 'rate'> & { text?: string }
): Promise<SpeakEngineInfo> {
  const targetEngine = fallback?.engine ?? 'local_speech';
  const matchesGemini =
    lastAudioDataUrl?.provider === 'gemini_tts' &&
    targetEngine === 'gemini_tts' &&
    (!fallback?.geminiVoice || lastAudioDataUrl.voice === fallback.geminiVoice);
  const matchesKokoro =
    lastAudioDataUrl?.provider === 'kokoro' &&
    targetEngine === 'local_speech' &&
    (!fallback?.localVoiceId ||
      fallback.localVoiceId === `${KOKORO_VOICE_PREFIX}${lastAudioDataUrl.voice}`);

  if (
    lastAudioDataUrl &&
    (matchesGemini || matchesKokoro) &&
    (!fallback?.language || lastAudioDataUrl.language === fallback.language) &&
    (!fallback?.text || lastAudioDataUrl.text === fallback.text.trim())
  ) {
    try {
      await playWavDataUrl(lastAudioDataUrl.dataUrl, rate, fallback ?? {});
      const info: SpeakEngineInfo = {
        engine: lastAudioDataUrl.provider === 'gemini_tts' ? 'gemini_tts' : 'local_speech',
        provider: lastAudioDataUrl.provider,
        cached: true,
        voiceUsed: lastAudioDataUrl.voice,
      };
      fallback?.onEngineUsed?.(info);
      return info;
    } catch {
      // Fall through
    }
  }

  if (fallback?.text) {
    return speakTutorText(fallback.text, {
      ...fallback,
      rate,
    });
  }

  return { engine: 'local_speech', cached: false, voiceUsed: null };
}
