import type { RecorderState, RecordingOptions } from 'expo-audio';
import type { SupportedAudioMimeType } from './promptBuilder';
import { stopTutorSpeech } from './ttsService';

export const VAD_ENABLED = false as const;
export const MAX_RECORDING_DURATION_MS = 45_000;
export const MIN_RECORDING_DURATION_MS = 350;
export const SILENCE_PEAK_LEVEL_THRESHOLD = 0.06;
export const RECORDING_MIME_TYPE: SupportedAudioMimeType = 'audio/m4a';

export class AudioSilenceError extends Error {
  constructor(
    message = 'No se detectó audio (silencio). Mantén pulsado el micrófono y habla con claridad.'
  ) {
    super(message);
    this.name = 'AudioSilenceError';
  }
}

export const ANDROID_RECORDING_CONFIG: RecordingOptions = {
  directory: 'cache',
  extension: '.m4a',
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 32000,
  isMeteringEnabled: true,
  android: {
    extension: '.m4a',
    sampleRate: 16000,
    outputFormat: 'mpeg4',
    audioEncoder: 'aac',
    audioSource: 'voice_recognition',
  },
  ios: {
    extension: '.m4a',
    sampleRate: 16000,
    audioQuality: 32,
  },
  web: {
    mimeType: 'audio/mp4',
    bitsPerSecond: 32000,
  },
};

export interface RecordedAudioClip {
  base64: string;
  mimeType: SupportedAudioMimeType;
  durationMs: number;
}

export interface RecordingProgressStatus {
  durationMs: number;
  level: number;
}

export interface NativeRecorderInstanceLike {
  isRecording: boolean;
  uri: string | null;
  prepareToRecordAsync(options?: Partial<RecordingOptions>): Promise<void>;
  record(): void;
  stop(): Promise<void>;
  getStatus(): Pick<
    RecorderState,
    'isRecording' | 'durationMillis' | 'metering' | 'url'
  >;
}

export interface AudioRecorderNativeAdapter {
  requestPermission(): Promise<boolean>;
  setAudioModeRecording(recording: boolean): Promise<void>;
  createRecorder(): NativeRecorderInstanceLike;
  readFileAsBase64(fileUri: string): Promise<string>;
  deleteFile(fileUri: string): void;
}

function isReactNativeRuntime(): boolean {
  return (
    typeof navigator !== 'undefined' && navigator.product === 'ReactNative'
  );
}

function defaultNativeAdapter(): AudioRecorderNativeAdapter {
  const getAudioMod = () => {
    if (!isReactNativeRuntime()) {
      throw new Error('expo-audio solo está disponible en el runtime móvil.');
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-audio') as typeof import('expo-audio');
  };

  const getFsMod = () => {
    if (!isReactNativeRuntime()) {
      throw new Error(
        'expo-file-system solo está disponible en el runtime móvil.'
      );
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-file-system') as typeof import('expo-file-system');
  };

  return {
    async requestPermission(): Promise<boolean> {
      const audioMod = getAudioMod();
      if (typeof audioMod.getRecordingPermissionsAsync === 'function') {
        const current = await audioMod.getRecordingPermissionsAsync();
        if (current.granted) {
          return true;
        }
      }
      const res = await audioMod.requestRecordingPermissionsAsync();
      return Boolean(res.granted);
    },
    async setAudioModeRecording(recording: boolean): Promise<void> {
      const audioMod = getAudioMod();
      await audioMod.setAudioModeAsync({
        allowsRecording: recording,
        playsInSilentMode: true,
        interruptionMode: recording ? 'doNotMix' : 'duckOthers',
      });
    },
    createRecorder(): NativeRecorderInstanceLike {
      const audioMod = getAudioMod();
      return new audioMod.AudioModule.AudioRecorder({});
    },
    async readFileAsBase64(fileUri: string): Promise<string> {
      const fsMod = getFsMod();
      const file = new fsMod.File(fileUri);
      return await file.base64();
    },
    deleteFile(fileUri: string): void {
      const fsMod = getFsMod();
      try {
        const file = new fsMod.File(fileUri);
        if (file.exists) {
          file.delete();
        }
      } catch {
        // Ignore temp file cleanup failures
      }
    },
  };
}

export function normalizeMeteringDb(
  meteringDb: number | undefined | null
): number {
  if (typeof meteringDb !== 'number' || !Number.isFinite(meteringDb)) {
    return 0;
  }
  const normalized = (meteringDb + 60) / 60;
  return Math.max(0, Math.min(1, Number(normalized.toFixed(3))));
}

export function formatRecordingDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function validateRecordedClip(
  durationMs: number,
  base64: string,
  options?: { peakLevel?: number; meteringSampleCount?: number }
): { ok: true } | { ok: false; error: string; isSilent?: boolean } {
  if (durationMs < MIN_RECORDING_DURATION_MS) {
    return {
      ok: false,
      error:
        'Grabación demasiado corta. Mantén pulsado o habla al menos 1 segundo.',
    };
  }
  if (!base64 || base64.trim().length < 16) {
    return {
      ok: false,
      error: 'No se capturó audio válido desde el micrófono.',
    };
  }
  if (
    options &&
    (options.meteringSampleCount ?? 0) > 0 &&
    (options.peakLevel ?? 0) < SILENCE_PEAK_LEVEL_THRESHOLD
  ) {
    return {
      ok: false,
      error:
        'No se detectó audio (silencio). Mantén pulsado el micrófono y habla con claridad.',
      isSilent: true,
    };
  }
  return { ok: true };
}

export class ManualAudioRecorder {
  public readonly vadEnabled = VAD_ENABLED;
  private readonly adapter: AudioRecorderNativeAdapter;
  private activeRecorder: NativeRecorderInstanceLike | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private startedAtMs: number = 0;
  private maxReachedTriggered = false;
  private peakLevel = 0;
  private meteringSampleCount = 0;

  constructor(adapter?: AudioRecorderNativeAdapter) {
    this.adapter = adapter ?? defaultNativeAdapter();
  }

  get isRecording(): boolean {
    return Boolean(this.activeRecorder);
  }

  private clearPoll(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  async requestPermission(): Promise<boolean> {
    return this.adapter.requestPermission();
  }

  async startRecording(callbacks?: {
    onStatus?: (status: RecordingProgressStatus) => void;
    onMaxDurationReached?: () => void;
  }): Promise<void> {
    if (this.activeRecorder) {
      return;
    }

    await stopTutorSpeech();

    const granted = await this.adapter.requestPermission();
    if (!granted) {
      throw new Error(
        'Permiso de micrófono denegado. Actívalo en Ajustes de Android para hablar con el tutor.'
      );
    }

    await this.adapter.setAudioModeRecording(true);

    const recorder = this.adapter.createRecorder();
    await recorder.prepareToRecordAsync(ANDROID_RECORDING_CONFIG);
    recorder.record();

    this.activeRecorder = recorder;
    this.startedAtMs = Date.now();
    this.maxReachedTriggered = false;
    this.peakLevel = 0;
    this.meteringSampleCount = 0;

    this.pollTimer = setInterval(() => {
      if (!this.activeRecorder) return;
      const status = this.activeRecorder.getStatus();
      const durationMs =
        status.durationMillis > 0
          ? status.durationMillis
          : Math.max(0, Date.now() - this.startedAtMs);
      const level = normalizeMeteringDb(status.metering);
      if (typeof status.metering === 'number' && Number.isFinite(status.metering)) {
        this.meteringSampleCount += 1;
        this.peakLevel = Math.max(this.peakLevel, level);
      }
      callbacks?.onStatus?.({ durationMs, level });

      if (
        durationMs >= MAX_RECORDING_DURATION_MS &&
        !this.maxReachedTriggered
      ) {
        this.maxReachedTriggered = true;
        callbacks?.onMaxDurationReached?.();
      }
    }, 120);
  }

  async stopRecording(): Promise<RecordedAudioClip> {
    const recorder = this.activeRecorder;
    if (!recorder) {
      throw new Error('No hay ninguna grabación activa.');
    }

    this.clearPoll();
    this.activeRecorder = null;

    const preStopStatus = recorder.getStatus();
    if (
      typeof preStopStatus.metering === 'number' &&
      Number.isFinite(preStopStatus.metering)
    ) {
      this.meteringSampleCount += 1;
      this.peakLevel = Math.max(
        this.peakLevel,
        normalizeMeteringDb(preStopStatus.metering)
      );
    }
    try {
      await recorder.stop();
    } finally {
      await this.adapter.setAudioModeRecording(false).catch(() => undefined);
    }

    const postStatus = recorder.getStatus();
    const durationMs = Math.max(
      preStopStatus.durationMillis,
      postStatus.durationMillis,
      Date.now() - this.startedAtMs
    );
    const uri = recorder.uri ?? postStatus.url ?? preStopStatus.url;

    if (!uri) {
      throw new Error('No se encontró el archivo de audio grabado.');
    }

    let base64 = '';
    try {
      base64 = await this.adapter.readFileAsBase64(uri);
    } finally {
      this.adapter.deleteFile(uri);
    }

    const check = validateRecordedClip(durationMs, base64, {
      peakLevel: this.peakLevel,
      meteringSampleCount: this.meteringSampleCount,
    });
    if (!check.ok) {
      if (check.isSilent) {
        throw new AudioSilenceError(check.error);
      }
      throw new Error(check.error);
    }

    return {
      base64: base64.trim(),
      mimeType: RECORDING_MIME_TYPE,
      durationMs: Math.min(MAX_RECORDING_DURATION_MS, Math.round(durationMs)),
    };
  }

  async cancelRecording(): Promise<void> {
    const recorder = this.activeRecorder;
    this.clearPoll();
    this.activeRecorder = null;
    if (!recorder) return;

    const preUri = recorder.uri ?? recorder.getStatus().url;
    try {
      await recorder.stop();
    } catch {
      // Ignore stop errors during cancellation
    } finally {
      await this.adapter.setAudioModeRecording(false).catch(() => undefined);
      const finalUri = recorder.uri ?? preUri;
      if (finalUri) {
        this.adapter.deleteFile(finalUri);
      }
    }
  }
}

export function createManualAudioRecorder(
  adapter?: AudioRecorderNativeAdapter
): ManualAudioRecorder {
  return new ManualAudioRecorder(adapter);
}
