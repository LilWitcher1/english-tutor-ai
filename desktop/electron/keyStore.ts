import fs from 'node:fs';
import path from 'node:path';
import type { SecureKeyStorageAdapter } from '../../src/config/apiKeyStore';

export interface DesktopCryptoAdapter {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

interface EncryptedStorePayload {
  encrypted: Record<string, string>;
}

/**
 * Persists API keys encrypted with Windows DPAPI (via Electron safeStorage) on disk.
 * Accepts an injectable crypto adapter so unit tests run cleanly without Electron GUI.
 */
export function createDesktopKeyStorageAdapter(
  filePath: string,
  cryptoAdapter: DesktopCryptoAdapter
): SecureKeyStorageAdapter {
  const readPayload = (): EncryptedStorePayload => {
    try {
      if (!fs.existsSync(filePath)) {
        return { encrypted: {} };
      }
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<EncryptedStorePayload>;
      if (parsed && typeof parsed.encrypted === 'object' && parsed.encrypted) {
        return { encrypted: { ...parsed.encrypted } };
      }
    } catch {
      // Ignore corrupt or missing key file
    }
    return { encrypted: {} };
  };

  const writePayload = (payload: EncryptedStorePayload): void => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
  };

  return {
    async getItemAsync(key: string): Promise<string | null> {
      const payload = readPayload();
      const encoded = payload.encrypted[key];
      if (!encoded) return null;

      try {
        const buf = Buffer.from(encoded, 'base64');
        if (cryptoAdapter.isEncryptionAvailable()) {
          return cryptoAdapter.decryptString(buf);
        }
        return buf.toString('utf8');
      } catch {
        return null;
      }
    },

    async setItemAsync(key: string, value: string): Promise<void> {
      const payload = readPayload();
      if (cryptoAdapter.isEncryptionAvailable()) {
        const cipher = cryptoAdapter.encryptString(value);
        payload.encrypted[key] = cipher.toString('base64');
      } else {
        throw new Error(
          'El cifrado seguro de Windows (safeStorage) no está disponible en este sistema.'
        );
      }
      writePayload(payload);
    },

    async deleteItemAsync(key: string): Promise<void> {
      const payload = readPayload();
      if (key in payload.encrypted) {
        delete payload.encrypted[key];
        writePayload(payload);
      }
    },
  };
}
