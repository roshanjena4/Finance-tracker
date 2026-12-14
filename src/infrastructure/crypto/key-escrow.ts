import { open, seal, importAesKey } from './aead';
import { fromBase64, randomBytes, toBase64, utf8, wipe, type Bytes } from './bytes';
import { hkdfSha256 } from './kdf';

/**
 * The key escrow: the database key encrypted under the recovery key. It lives outside the
 * database, so the data can be recovered even if the Keystore-held copy of the key is lost,
 * and it travels inside backups. Without the recovery key it is useless.
 */
export interface KeyEscrow {
  format: 'pfm-key-escrow';
  v: 1;
  kdf: 'HKDF-SHA256';
  salt: string;
  sealed: string;
}

const INFO = utf8('pfm/key-escrow/v1');
const AAD = utf8('pfm-key-escrow/v1');

async function wrappingKey(recoveryKey: Bytes, salt: Bytes): Promise<CryptoKey> {
  const raw = await hkdfSha256(recoveryKey, salt, INFO);
  try {
    return await importAesKey(raw);
  } finally {
    wipe(raw);
  }
}

export async function createKeyEscrow(databaseKey: Bytes, recoveryKey: Bytes): Promise<KeyEscrow> {
  const salt = randomBytes(32);
  const sealed = await seal(await wrappingKey(recoveryKey, salt), databaseKey, AAD);
  return {
    format: 'pfm-key-escrow',
    v: 1,
    kdf: 'HKDF-SHA256',
    salt: toBase64(salt),
    sealed: toBase64(sealed),
  };
}

/** Returns the database key, or throws DecryptionError if the recovery key is wrong. */
export async function openKeyEscrow(escrow: KeyEscrow, recoveryKey: Bytes): Promise<Bytes> {
  const key = await wrappingKey(recoveryKey, fromBase64(escrow.salt));
  return open(key, fromBase64(escrow.sealed), AAD);
}

export function isKeyEscrow(value: unknown): value is KeyEscrow {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    v.format === 'pfm-key-escrow' &&
    v.v === 1 &&
    v.kdf === 'HKDF-SHA256' &&
    typeof v.salt === 'string' &&
    typeof v.sealed === 'string'
  );
}
