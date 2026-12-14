import { randomBytes, subtle, type Bytes } from './bytes';

/** AES-256-GCM: authenticated encryption. A wrong key or any tampering makes decryption fail. */

export class DecryptionError extends Error {
  constructor() {
    super('The data could not be decrypted with this key, or it has been altered.');
    this.name = 'DecryptionError';
  }
}

const IV_LENGTH = 12;
const FORMAT_VERSION = 1;

export async function importAesKey(raw: Bytes): Promise<CryptoKey> {
  if (raw.length !== 32) throw new Error('An AES-256 key must be 32 bytes.');
  return subtle().importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

/**
 * Encrypts to one buffer: [version 1 byte][iv 12 bytes][ciphertext + 16-byte tag].
 * `aad` binds the ciphertext to its context (for example an attachment id), so it cannot be
 * swapped for another record's ciphertext.
 */
export async function seal(key: CryptoKey, plaintext: Bytes, aad: Bytes): Promise<Bytes> {
  const iv = randomBytes(IV_LENGTH);
  const ct = new Uint8Array(
    await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, key, plaintext),
  );
  const out = new Uint8Array(1 + IV_LENGTH + ct.length);
  out[0] = FORMAT_VERSION;
  out.set(iv, 1);
  out.set(ct, 1 + IV_LENGTH);
  return out;
}

export async function open(key: CryptoKey, sealed: Bytes, aad: Bytes): Promise<Bytes> {
  if (sealed.length < 1 + IV_LENGTH + 16 || sealed[0] !== FORMAT_VERSION) throw new DecryptionError();
  const iv = sealed.slice(1, 1 + IV_LENGTH);
  const ct = sealed.slice(1 + IV_LENGTH);
  try {
    return new Uint8Array(
      await subtle().decrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, key, ct),
    );
  } catch {
    throw new DecryptionError();
  }
}
