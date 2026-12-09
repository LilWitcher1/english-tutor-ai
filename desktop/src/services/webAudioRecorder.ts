import type { SupportedAudioMimeType } from '../../../src/services/promptBuilder';

export const MAX_RECORDING_DURATION_MS = 45_000;
export const MIN_RECORDING_DURATION_MS = 350;
export const DESKTOP_SILENCE_PEAK_THRESHOLD = 0.035;

export interface DesktopRecordedClip {
  base64: string;
  mimeType: SupportedAudioMimeType;
  durationMs: number;
}

export interface DesktopRecordingStatus {
  durationMs: number;
  level: number;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function pickSupportedRecorderMime(): {
  recorderMime: string | undefined;
  geminiMime: SupportedAudioMimeType;
} {
  if (typeof MediaRecorder === 'undefined') {
    return { recorderMime: undefined, geminiMime: 'audio/webm' };
  }
  const candidates: Array<{ rec: string; api: SupportedAudioMimeType }> = [
    { rec: 'audio/webm;codecs=opus', api: 'audio/webm' },
    { rec: 'audio/webm', api: 'audio/webm' },
    { rec: 'audio/ogg;codecs=opus', api: 'audio/ogg' },
    { rec: 'audio/mp4', api: 'audio/mp4' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.rec)) {
      return { recorderMime: c.rec, geminiMime: c.api };
    }
  }
  return { recorderMime: undefined, geminiMime: 'audio/webm' };
}

export class DesktopAudioRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];
  private startedAtMs = 0;
  private geminiMime: SupportedAudioMimeType = 'audio/webm';
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private maxReached = false;
  private peakLevel = 0;
  private levelSampleCount = 0;

  get isRecording(): boolean {
    return this.recorder !== null && this.recorder.state === 'recording';
  }

  private cleanupStreamAndMeter(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
      this.analyser = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
  }

  async startRecording(callbacks?: {
    onStatus?: (status: DesktopRecordingStatus) => void;
    onMaxDurationReached?: () => void;
  }): Promise<void> {
    if (this.isRecording) return;

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        'No se detectó acceso al micrófono en este entorno de Windows.'
      );
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        sampleRate: 16000,
        echoCancellation: true,
        noiseSuppression: true,
      },
    });

    const { recorderMime, geminiMime } = pickSupportedRecorderMime();
    const recorder = new MediaRecorder(
      stream,
      recorderMime ? { mimeType: recorderMime } : undefined
    );

    this.stream = stream;
    this.recorder = recorder;
    this.chunks = [];
    this.geminiMime = geminiMime;
    this.startedAtMs = Date.now();
    this.maxReached = false;
    this.peakLevel = 0;
    this.levelSampleCount = 0;

    try {
      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      this.audioCtx = ctx;
      this.analyser = analyser;
    } catch {
      this.audioCtx = null;
      this.analyser = null;
    }

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        this.chunks.push(ev.data);
      }
    };

    recorder.start(200);

    const dataArray = this.analyser
      ? new Uint8Array(this.analyser.frequencyBinCount)
      : null;

    this.pollTimer = setInterval(() => {
      const durationMs = Math.max(0, Date.now() - this.startedAtMs);
      let level = 0.2;
      if (this.analyser && dataArray) {
        this.analyser.getByteTimeDomainData(dataArray);
        let sumSq = 0;
        for (let i = 0; i < dataArray.length; i += 1) {
          const centered = (dataArray[i] - 128) / 128;
          sumSq += centered * centered;
        }
        const rms = Math.sqrt(sumSq / dataArray.length);
        level = Math.max(0, Math.min(1, Number((rms * 4.5).toFixed(3))));
        this.levelSampleCount += 1;
        this.peakLevel = Math.max(this.peakLevel, level);
      }
      callbacks?.onStatus?.({ durationMs, level });

      if (durationMs >= MAX_RECORDING_DURATION_MS && !this.maxReached) {
        this.maxReached = true;
        callbacks?.onMaxDurationReached?.();
      }
    }, 100);
  }

  async stopRecording(): Promise<DesktopRecordedClip> {
    const rec = this.recorder;
    if (!rec) {
      throw new Error('No hay ninguna grabación activa.');
    }

    const durationMs = Math.max(0, Date.now() - this.startedAtMs);
    const mimeType = this.geminiMime;

    if (this.analyser) {
      const sampleBuf = new Uint8Array(this.analyser.frequencyBinCount);
      this.analyser.getByteTimeDomainData(sampleBuf);
      let sumSq = 0;
      for (let i = 0; i < sampleBuf.length; i += 1) {
        const centered = (sampleBuf[i] - 128) / 128;
        sumSq += centered * centered;
      }
      const rms = Math.sqrt(sumSq / sampleBuf.length);
      const instantLevel = Math.max(0, Math.min(1, Number((rms * 4.5).toFixed(3))));
      this.levelSampleCount += 1;
      this.peakLevel = Math.max(this.peakLevel, instantLevel);
    }

    const hadSamples = this.levelSampleCount > 0;
    const peak = this.peakLevel;

    const blob = await new Promise<Blob>((resolve, reject) => {
      rec.onstop = () => {
        resolve(new Blob(this.chunks, { type: rec.mimeType || mimeType }));
      };
      rec.onerror = () => {
        reject(new Error('Error al finalizar la grabación de audio.'));
      };
      try {
        rec.stop();
      } catch (err) {
        reject(err);
      }
    }).finally(() => {
      this.recorder = null;
      this.cleanupStreamAndMeter();
    });

    if (durationMs < MIN_RECORDING_DURATION_MS) {
      throw new Error(
        'Grabación demasiado corta. Habla al menos medio segundo antes de detener.'
      );
    }

    if (hadSamples && peak < DESKTOP_SILENCE_PEAK_THRESHOLD) {
      throw new Error(
        'No se detectó voz en el audio (silencio). Comprueba tu micrófono y vuelve a intentarlo.'
      );
    }

    const buffer = await blob.arrayBuffer();
    const base64 = arrayBufferToBase64(buffer);
    if (!base64 || base64.length < 16) {
      throw new Error('No se capturó audio válido desde el micrófono.');
    }

    return { base64, mimeType, durationMs };
  }

  async cancelRecording(): Promise<void> {
    const rec = this.recorder;
    this.recorder = null;
    this.chunks = [];
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // Ignore stop errors during cancel
      }
    }
    this.cleanupStreamAndMeter();
  }
}

export function formatRecordingDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
