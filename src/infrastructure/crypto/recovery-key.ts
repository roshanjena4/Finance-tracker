import { randomBytes, type Bytes } from './bytes';

/**
 * The recovery key: 160 random bits written as 32 Crockford base32 characters, shown in
 * 8 groups of 4. Crockford's alphabet has no I, L, O or U, so it reads aloud and copies by hand
 * without ambiguity; typed I and L are read as 1, and O as 0.
 */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const RECOVERY_KEY_BYTES = 20;
export const RECOVERY_KEY_CHARS = 32;

export function encodeBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET.charAt((value >>> (bits - 5)) & 31);
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET.charAt((value << (5 - bits)) & 31);
  return out;
}

export function decodeBase32(text: string): Bytes | null {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of text) {
    const index = ALPHABET.indexOf(char);
    if (index === -1) return null;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const bytes = new Uint8Array(out.length);
  bytes.set(out);
  return bytes;
}

export interface RecoveryKey {
  bytes: Bytes;
  /** 8 groups of 4 characters, for display. */
  groups: string[];
}

export function generateRecoveryKey(): RecoveryKey {
  const bytes = randomBytes(RECOVERY_KEY_BYTES);
  return { bytes, groups: groupRecoveryKey(encodeBase32(bytes)) };
}

export function groupRecoveryKey(chars: string): string[] {
  return chars.match(/.{1,4}/g) ?? [];
}

/** Reads a typed recovery key: ignores spaces, dashes and case; maps I and L to 1, O to 0. */
export function parseRecoveryKey(input: string): Bytes | null {
  const normalised = input.toUpperCase().replace(/[\s-]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
  if (normalised.length !== RECOVERY_KEY_CHARS) return null;
  const bytes = decodeBase32(normalised);
  return bytes?.length === RECOVERY_KEY_BYTES ? bytes : null;
}
