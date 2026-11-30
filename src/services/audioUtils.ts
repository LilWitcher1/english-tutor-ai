const BASE64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const BASE64_LOOKUP = (() => {
  const table = new Uint8Array(256);
  table.fill(255);
  for (let i = 0; i < BASE64_ALPHABET.length; i += 1) {
    table[BASE64_ALPHABET.charCodeAt(i)] = i;
  }
  return table;
})();

export function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  if (!clean) {
    return new Uint8Array(0);
  }
  if (clean.length % 4 !== 0) {
    throw new Error('Longitud base64 inválida para flujo de audio.');
  }

  const padLen = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const outLen = Math.max(0, Math.floor((clean.length * 3) / 4) - padLen);
  const out = new Uint8Array(outLen);

  let outIdx = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = BASE64_LOOKUP[clean.charCodeAt(i)];
    const c1 = BASE64_LOOKUP[clean.charCodeAt(i + 1)];
    const c2 = clean[i + 2] === '=' ? 0 : BASE64_LOOKUP[clean.charCodeAt(i + 2)];
    const c3 = clean[i + 3] === '=' ? 0 : BASE64_LOOKUP[clean.charCodeAt(i + 3)];

    if (c0 === 255 || c1 === 255 || c2 === 255 || c3 === 255) {
      throw new Error('Caracter base64 inválido en flujo de audio.');
    }

    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (outIdx < outLen) out[outIdx++] = (triple >> 16) & 0xff;
    if (outIdx < outLen) out[outIdx++] = (triple >> 8) & 0xff;
    if (outIdx < outLen) out[outIdx++] = triple & 0xff;
  }

  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  let result = '';

  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;

    const triple = (b0 << 16) | (b1 << 8) | b2;
    result += BASE64_ALPHABET[(triple >> 18) & 0x3f];
    result += BASE64_ALPHABET[(triple >> 12) & 0x3f];
    result += hasB1 ? BASE64_ALPHABET[(triple >> 6) & 0x3f] : '=';
    result += hasB2 ? BASE64_ALPHABET[triple & 0x3f] : '=';
  }

  return result;
}

export function hasWavRiffHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  return (
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x41 && // A
    bytes[10] === 0x56 && // V
    bytes[11] === 0x45 // E
  );
}

export function wrapPcm16ToWav(
  pcmBytes: Uint8Array,
  sampleRate: number = 24000,
  channels: number = 1
): Uint8Array {
  const safeChannels = Math.max(1, Math.min(2, Math.round(channels)));
  const safeRate = Math.max(8000, Math.round(sampleRate));
  const bitsPerSample = 16;
  const blockAlign = safeChannels * (bitsPerSample / 8);
  const byteRate = safeRate * blockAlign;
  const dataSize = pcmBytes.byteLength;

  const wav = new Uint8Array(44 + dataSize);
  const view = new DataView(wav.buffer);

  // "RIFF"
  wav[0] = 0x52;
  wav[1] = 0x49;
  wav[2] = 0x46;
  wav[3] = 0x46;
  view.setUint32(4, 36 + dataSize, true);
  // "WAVE"
  wav[8] = 0x57;
  wav[9] = 0x41;
  wav[10] = 0x56;
  wav[11] = 0x45;
  // "fmt "
  wav[12] = 0x66;
  wav[13] = 0x6d;
  wav[14] = 0x74;
  wav[15] = 0x20;
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, safeChannels, true);
  view.setUint32(24, safeRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  // "data"
  wav[36] = 0x64;
  wav[37] = 0x61;
  wav[38] = 0x74;
  wav[39] = 0x61;
  view.setUint32(40, dataSize, true);

  wav.set(pcmBytes, 44);
  return wav;
}

export function parseSampleRateFromMime(
  mimeType: string | undefined | null,
  fallbackRate: number = 24000
): number {
  if (!mimeType) return fallbackRate;
  const match = /rate=(\d{4,6})/i.exec(mimeType);
  if (!match) return fallbackRate;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed >= 8000 ? parsed : fallbackRate;
}

export interface NormalizedWavResult {
  base64Wav: string;
  wavBytes: Uint8Array;
  byteLength: number;
  estimatedDurationMs: number;
  wrappedFromPcm: boolean;
}

export function ensurePlayableWavBase64(
  base64Audio: string,
  mimeType?: string,
  defaultSampleRate: number = 24000
): NormalizedWavResult {
  const bytes = base64ToBytes(base64Audio);
  if (bytes.length === 0) {
    throw new Error('Gemini TTS devolvió audio vacío.');
  }

  if (hasWavRiffHeader(bytes)) {
    let hdrRate = defaultSampleRate;
    let hdrChannels = 1;
    if (bytes.length >= 28) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const parsedChannels = view.getUint16(22, true);
      const parsedRate = view.getUint32(24, true);
      if (parsedChannels >= 1 && parsedChannels <= 2) {
        hdrChannels = parsedChannels;
      }
      if (parsedRate >= 8000 && parsedRate <= 96000) {
        hdrRate = parsedRate;
      }
    }
    const pcmPayloadBytes = Math.max(0, bytes.length - 44);
    const bytesPerSecond = hdrRate * hdrChannels * 2;
    const estimatedDurationMs =
      bytesPerSecond > 0
        ? Math.round((pcmPayloadBytes / bytesPerSecond) * 1000)
        : 0;

    return {
      base64Wav: bytesToBase64(bytes),
      wavBytes: bytes,
      byteLength: bytes.length,
      estimatedDurationMs,
      wrappedFromPcm: false,
    };
  }

  const resolvedRate = parseSampleRateFromMime(mimeType, defaultSampleRate);
  const wavBytes = wrapPcm16ToWav(bytes, resolvedRate, 1);
  const estimatedDurationMs = Math.round((bytes.length / (resolvedRate * 2)) * 1000);

  return {
    base64Wav: bytesToBase64(wavBytes),
    wavBytes,
    byteLength: wavBytes.length,
    estimatedDurationMs,
    wrappedFromPcm: true,
  };
}
