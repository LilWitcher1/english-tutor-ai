import fs from 'node:fs';
import path from 'node:path';
import type { BaseAccent } from '../../src/domain/types';

const MAX_CACHED_WAV_FILES = 60;

export function makeTtsDiskCacheKey(params: {
  model: string;
  voiceName: string;
  language: BaseAccent;
  text: string;
}): string {
  const composite = `${params.model}::${params.voiceName}::${params.language}::${params.text.trim()}`;
  let h1 = 2166136261;
  let h2 = 33554467;
  for (let i = 0; i < composite.length; i += 1) {
    const code = composite.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 16777619);
    h2 ^= code + i;
    h2 = Math.imul(h2, 16777619);
  }
  return `tts_${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}_${composite.length}.wav`;
}

/**
 * Persistent WAV disk cache in Electron userData/tts-cache so replaying synthesized AI speech costs 0 EUR.
 */
export class DesktopTtsDiskCache {
  private readonly dirPath: string;

  constructor(dirPath: string) {
    this.dirPath = dirPath;
    fs.mkdirSync(this.dirPath, { recursive: true });
  }

  get(filename: string): string | null {
    const full = path.join(this.dirPath, filename);
    if (!fs.existsSync(full)) return null;
    try {
      const buf = fs.readFileSync(full);
      // Touch mtime so LRU eviction keeps recently replayed items
      const now = new Date();
      fs.utimesSync(full, now, now);
      return buf.toString('base64');
    } catch {
      return null;
    }
  }

  set(filename: string, base64Wav: string): void {
    fs.mkdirSync(this.dirPath, { recursive: true });
    const full = path.join(this.dirPath, filename);
    fs.writeFileSync(full, Buffer.from(base64Wav, 'base64'));
    this.pruneOldest();
  }

  private pruneOldest(): void {
    try {
      const entries = fs
        .readdirSync(this.dirPath)
        .filter((f) => f.endsWith('.wav'))
        .map((name) => {
          const full = path.join(this.dirPath, name);
          return { full, mtimeMs: fs.statSync(full).mtimeMs };
        })
        .sort((a, b) => b.mtimeMs - a.mtimeMs);

      for (const stale of entries.slice(MAX_CACHED_WAV_FILES)) {
        fs.unlinkSync(stale.full);
      }
    } catch {
      // Best-effort cleanup
    }
  }
}
