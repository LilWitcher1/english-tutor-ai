import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BaseAccent } from '../../src/domain/types';
import type {
  DesktopKokoroStatus,
  DesktopKokoroSynthesizeResult,
  DesktopKokoroVoiceOption,
} from '../src/types/ipc';
import { DesktopTtsDiskCache, makeTtsDiskCacheKey } from './ttsDiskCache';

export const KOKORO_MODEL_CACHE_ID = 'kokoro-v1.0';
const KOKORO_READY_TIMEOUT_MS = 30_000;
const KOKORO_SYNTH_TIMEOUT_MS = 25_000;

export const KOKORO_ENGLISH_VOICES: readonly DesktopKokoroVoiceOption[] = [
  {
    id: 'af_heart',
    label: 'Heart (US)',
    accent: 'en-US',
    gender: 'F',
    note: 'Muy natural y cálida',
  },
  {
    id: 'af_bella',
    label: 'Bella (US)',
    accent: 'en-US',
    gender: 'F',
    note: 'Clara y expresiva',
  },
  {
    id: 'af_nicole',
    label: 'Nicole (US)',
    accent: 'en-US',
    gender: 'F',
    note: 'Suave y cercana',
  },
  {
    id: 'am_michael',
    label: 'Michael (US)',
    accent: 'en-US',
    gender: 'M',
    note: 'Conversacional natural',
  },
  {
    id: 'am_fenrir',
    label: 'Fenrir (US)',
    accent: 'en-US',
    gender: 'M',
    note: 'Grave y articulada',
  },
  {
    id: 'bf_emma',
    label: 'Emma (UK)',
    accent: 'en-GB',
    gender: 'F',
    note: 'Británica clara',
  },
  {
    id: 'bf_isabella',
    label: 'Isabella (UK)',
    accent: 'en-GB',
    gender: 'F',
    note: 'Británica elegante',
  },
  {
    id: 'bm_george',
    label: 'George (UK)',
    accent: 'en-GB',
    gender: 'M',
    note: 'Británico clásico',
  },
  {
    id: 'bm_lewis',
    label: 'Lewis (UK)',
    accent: 'en-GB',
    gender: 'M',
    note: 'Británico moderno',
  },
] as const;

export function resolveDefaultKokoroInstallDir(): string {
  const fromEnv = process.env.KOKORO_TTS_HOME?.trim();
  if (fromEnv) {
    return fromEnv;
  }
  const localAppData =
    process.env.LOCALAPPDATA?.trim() ||
    path.join(os.homedir(), 'AppData', 'Local');
  return path.join(localAppData, 'EnglishTutorKokoro');
}

export function resolveKokoroPaths(installDir = resolveDefaultKokoroInstallDir()) {
  return {
    installDir,
    pythonPath: path.join(installDir, 'venv', 'Scripts', 'python.exe'),
    modelPath: path.join(installDir, 'models', 'kokoro-v1.0.onnx'),
    voicesPath: path.join(installDir, 'models', 'voices-v1.0.bin'),
    workerPath: path.join(installDir, 'kokoro_worker.py'),
  };
}

export function resolveKokoroVoice(
  voiceId: string | null | undefined,
  baseAccent: BaseAccent
): {
  voiceName: string;
  lang: 'en-us' | 'en-gb';
  accent: BaseAccent;
} {
  const defaultVoice = baseAccent === 'en-GB' ? 'bf_emma' : 'af_heart';
  const raw = (voiceId ?? '').trim();
  const stripped = raw.startsWith('kokoro:')
    ? raw.slice('kokoro:'.length).trim()
    : raw;

  const matched = KOKORO_ENGLISH_VOICES.find((v) => v.id === stripped);
  const voiceName =
    matched?.id ??
    (/^[ab][fm]_[a-z0-9_]+$/i.test(stripped) ? stripped.toLowerCase() : defaultVoice);

  const isUk = voiceName.startsWith('b');
  return {
    voiceName,
    lang: isUk ? 'en-gb' : 'en-us',
    accent: isUk ? 'en-GB' : 'en-US',
  };
}

export interface KokoroWorkerRunner {
  isAvailable(): { available: boolean; reason?: string };
  synthesize(params: {
    text: string;
    voice: string;
    lang: 'en-us' | 'en-gb';
    speed: number;
  }): Promise<{ audioBase64: string; elapsedMs: number }>;
  dispose(): void;
}

interface PendingRequest {
  resolve: (value: { audioBase64: string; elapsedMs: number }) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

class NodeKokoroWorkerRunner implements KokoroWorkerRunner {
  private readonly paths: ReturnType<typeof resolveKokoroPaths>;
  private child: ChildProcessWithoutNullStreams | null = null;
  private readyPromise: Promise<void> | null = null;
  private stdoutBuffer = '';
  private nextReqId = 1;
  private pending = new Map<string, PendingRequest>();
  private queue: Promise<void> = Promise.resolve();

  constructor(paths: ReturnType<typeof resolveKokoroPaths>) {
    this.paths = paths;
  }

  isAvailable(): { available: boolean; reason?: string } {
    if (!fs.existsSync(this.paths.pythonPath)) {
      return {
        available: false,
        reason: `Falta el entorno Python de Kokoro en ${this.paths.pythonPath}`,
      };
    }
    if (!fs.existsSync(this.paths.modelPath)) {
      return {
        available: false,
        reason: `Falta el modelo kokoro-v1.0.onnx en ${this.paths.modelPath}`,
      };
    }
    if (!fs.existsSync(this.paths.voicesPath)) {
      return {
        available: false,
        reason: `Falta el archivo voices-v1.0.bin en ${this.paths.voicesPath}`,
      };
    }
    if (!fs.existsSync(this.paths.workerPath)) {
      return {
        available: false,
        reason: `Falta kokoro_worker.py en ${this.paths.workerPath}`,
      };
    }
    return { available: true };
  }

  private ensureWorkerReady(): Promise<void> {
    if (this.readyPromise && this.child && !this.child.killed) {
      return this.readyPromise;
    }

    const avail = this.isAvailable();
    if (!avail.available) {
      return Promise.reject(
        new Error(avail.reason ?? 'Kokoro-ONNX no está instalado en este equipo.')
      );
    }

    const child = spawn(
      this.paths.pythonPath,
      [this.paths.workerPath, this.paths.modelPath, this.paths.voicesPath],
      {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      }
    );
    this.child = child;
    this.stdoutBuffer = '';

    let stderrTail = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderrTail = `${stderrTail}${chunk}`.slice(-1200);
    });

    const readyPromise = new Promise<void>((resolveReady, rejectReady) => {
      let settled = false;
      const readyTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.resetWorker(
          new Error('Tiempo de espera agotado al inicializar Kokoro-ONNX.')
        );
        rejectReady(
          new Error('Tiempo de espera agotado al inicializar Kokoro-ONNX.')
        );
      }, KOKORO_READY_TIMEOUT_MS);

      const failStartup = (err: Error) => {
        if (!settled) {
          settled = true;
          clearTimeout(readyTimer);
          rejectReady(err);
        }
        this.resetWorker(err);
      };

      child.on('error', (err) => {
        failStartup(
          new Error(`No se pudo iniciar Kokoro Python worker: ${err.message}`)
        );
      });

      child.on('close', (code) => {
        const msg =
          stderrTail.trim() ||
          `El proceso de Kokoro se cerró inesperadamente (código ${code ?? 'desconocido'}).`;
        failStartup(new Error(msg));
      });

      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        this.stdoutBuffer += chunk;
        let newlineIdx = this.stdoutBuffer.indexOf('\n');
        while (newlineIdx !== -1) {
          const rawLine = this.stdoutBuffer.slice(0, newlineIdx).trim();
          this.stdoutBuffer = this.stdoutBuffer.slice(newlineIdx + 1);
          if (rawLine) {
            try {
              const msg = JSON.parse(rawLine) as {
                ready?: boolean;
                id?: string;
                ok?: boolean;
                audioBase64?: string;
                elapsedMs?: number;
                error?: string;
              };

              if (msg.ready && !settled) {
                settled = true;
                clearTimeout(readyTimer);
                resolveReady();
              } else if (msg.id) {
                const pending = this.pending.get(String(msg.id));
                if (pending) {
                  this.pending.delete(String(msg.id));
                  clearTimeout(pending.timer);
                  if (msg.ok && msg.audioBase64) {
                    pending.resolve({
                      audioBase64: msg.audioBase64,
                      elapsedMs: Number(msg.elapsedMs ?? 0),
                    });
                  } else {
                    pending.reject(
                      new Error(msg.error || 'Error interno en Kokoro TTS.')
                    );
                  }
                }
              }
            } catch {
              // Ignore non-JSON diagnostic lines
            }
          }
          newlineIdx = this.stdoutBuffer.indexOf('\n');
        }
      });
    });

    this.readyPromise = readyPromise;
    return readyPromise;
  }

  private resetWorker(reason: Error): void {
    const active = this.child;
    this.child = null;
    this.readyPromise = null;
    this.stdoutBuffer = '';

    for (const [id, entry] of this.pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(reason);
      this.pending.delete(id);
    }

    if (active && !active.killed) {
      try {
        active.stdin.end();
        active.kill();
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  synthesize(params: {
    text: string;
    voice: string;
    lang: 'en-us' | 'en-gb';
    speed: number;
  }): Promise<{ audioBase64: string; elapsedMs: number }> {
    const run = async () => {
      await this.ensureWorkerReady();
      const activeChild = this.child;
      if (!activeChild || activeChild.killed) {
        throw new Error('Kokoro worker no está activo.');
      }

      const id = `k-${this.nextReqId++}`;
      return await new Promise<{ audioBase64: string; elapsedMs: number }>(
        (resolve, reject) => {
          const timer = setTimeout(() => {
            this.pending.delete(id);
            reject(
              new Error('Kokoro TTS superó el tiempo máximo de respuesta (25 s).')
            );
          }, KOKORO_SYNTH_TIMEOUT_MS);

          this.pending.set(id, { resolve, reject, timer });
          const payload = JSON.stringify({
            id,
            text: params.text,
            voice: params.voice,
            lang: params.lang,
            speed: params.speed,
          });
          activeChild.stdin.write(`${payload}\n`, 'utf8', (err) => {
            if (err) {
              const entry = this.pending.get(id);
              if (entry) {
                clearTimeout(entry.timer);
                this.pending.delete(id);
                entry.reject(
                  new Error(`No se pudo escribir al worker de Kokoro: ${err.message}`)
                );
              }
            }
          });
        }
      );
    };

    const next = this.queue.then(run, run);
    this.queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  dispose(): void {
    this.resetWorker(new Error('Kokoro worker detenido al cerrar la aplicación.'));
  }
}

export class DesktopKokoroTtsService {
  private readonly ttsCache: DesktopTtsDiskCache;
  private readonly paths: ReturnType<typeof resolveKokoroPaths>;
  private readonly runner: KokoroWorkerRunner;

  constructor(options: {
    ttsCache: DesktopTtsDiskCache;
    installDir?: string;
    runner?: KokoroWorkerRunner;
  }) {
    this.ttsCache = options.ttsCache;
    this.paths = resolveKokoroPaths(options.installDir);
    this.runner = options.runner ?? new NodeKokoroWorkerRunner(this.paths);
  }

  getStatus(): DesktopKokoroStatus {
    const avail = this.runner.isAvailable();
    return {
      available: avail.available,
      installDir: this.paths.installDir,
      pythonPath: this.paths.pythonPath,
      modelPath: this.paths.modelPath,
      voicesPath: this.paths.voicesPath,
      workerPath: this.paths.workerPath,
      voices: [...KOKORO_ENGLISH_VOICES],
      ...(avail.reason ? { reason: avail.reason } : {}),
    };
  }

  async synthesize(params: {
    text: string;
    voiceId?: string | null;
    baseAccent?: BaseAccent;
  }): Promise<DesktopKokoroSynthesizeResult> {
    const cleaned = params.text.trim();
    if (!cleaned) {
      throw new Error('No hay texto para sintetizar con Kokoro TTS.');
    }

    const baseAccent: BaseAccent =
      params.baseAccent === 'en-GB' ? 'en-GB' : 'en-US';
    const resolved = resolveKokoroVoice(params.voiceId, baseAccent);

    const cacheKey = makeTtsDiskCacheKey({
      model: KOKORO_MODEL_CACHE_ID,
      voiceName: resolved.voiceName,
      language: resolved.accent,
      text: cleaned,
    });

    const cachedWav = this.ttsCache.get(cacheKey);
    if (cachedWav) {
      return {
        audioBase64: cachedWav,
        mimeType: 'audio/wav',
        cached: true,
        voiceUsed: resolved.voiceName,
        elapsedMs: 0,
      };
    }

    const avail = this.runner.isAvailable();
    if (!avail.available) {
      throw new Error(
        avail.reason ?? 'Kokoro-ONNX no está disponible en este equipo.'
      );
    }

    const res = await this.runner.synthesize({
      text: cleaned,
      voice: resolved.voiceName,
      lang: resolved.lang,
      speed: 1.0,
    });

    this.ttsCache.set(cacheKey, res.audioBase64);
    return {
      audioBase64: res.audioBase64,
      mimeType: 'audio/wav',
      cached: false,
      voiceUsed: resolved.voiceName,
      elapsedMs: res.elapsedMs,
    };
  }

  dispose(): void {
    this.runner.dispose();
  }
}
