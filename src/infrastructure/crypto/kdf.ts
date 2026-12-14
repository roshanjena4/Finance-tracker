import { subtle, type Bytes } from './bytes';

/**
 * PBKDF2-HMAC-SHA256. Used for the PIN verifier, where the secret is short, so the work factor
 * matters. 600,000 iterations follows current OWASP guidance for PBKDF2-SHA256.
 */
export const PIN_KDF_ITERATIONS = 600_000;

export async function pbkdf2Sha256(secret: Bytes, salt: Bytes, iterations: number): Promise<Bytes> {
  if (!Number.isSafeInteger(iterations) || iterations < 1) throw new Error('Invalid iteration count.');
  const base = await subtle().importKey('raw', secret, 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, 256);
  return new Uint8Array(bits);
}

/** HKDF-SHA256. Used where the input is already high-entropy (the 160-bit recovery key). */
export async function hkdfSha256(ikm: Bytes, salt: Bytes, info: Bytes): Promise<Bytes> {
  const base = await subtle().importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await subtle().deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, base, 256);
  return new Uint8Array(bits);
}

export async function sha256(data: Bytes): Promise<Bytes> {
  return new Uint8Array(await subtle().digest('SHA-256', data));
}
