import { DecryptionError, importAesKey, open, seal } from './aead';
import { constantTimeEqual, fromHex, randomBytes, toHex, utf8 } from './bytes';
import { createKeyEscrow, isKeyEscrow, openKeyEscrow } from './key-escrow';
import { decodeBase32, encodeBase32, generateRecoveryKey, parseRecoveryKey } from './recovery-key';

describe('AES-256-GCM seal/open', () => {
  it('round-trips and is bound to its context', async () => {
    const key = await importAesKey(randomBytes(32));
    const sealed = await seal(key, utf8('receipt bytes'), utf8('id-1'));
    expect(new TextDecoder().decode(await open(key, sealed, utf8('id-1')))).toBe('receipt bytes');
    await expect(open(key, sealed, utf8('id-2'))).rejects.toBeInstanceOf(DecryptionError);
  });

  it('rejects a wrong key and any tampering', async () => {
    const key = await importAesKey(randomBytes(32));
    const other = await importAesKey(randomBytes(32));
    const sealed = await seal(key, utf8('data'), utf8('ctx'));
    await expect(open(other, sealed, utf8('ctx'))).rejects.toBeInstanceOf(DecryptionError);
    const tampered = sealed.slice();
    tampered[tampered.length - 1] = (tampered[tampered.length - 1] ?? 0) ^ 1;
    await expect(open(key, tampered, utf8('ctx'))).rejects.toBeInstanceOf(DecryptionError);
  });

  it('uses a fresh IV every time', async () => {
    const key = await importAesKey(randomBytes(32));
    const a = await seal(key, utf8('same'), utf8('ctx'));
    const b = await seal(key, utf8('same'), utf8('ctx'));
    expect(toHex(a)).not.toBe(toHex(b));
  });

  it('refuses keys of the wrong size', async () => {
    await expect(importAesKey(randomBytes(16))).rejects.toThrow();
  });
});

describe('recovery key', () => {
  it('is 160 bits shown as 8 groups of 4 Crockford base32 characters', () => {
    const key = generateRecoveryKey();
    expect(key.bytes).toHaveLength(20);
    expect(key.groups).toHaveLength(8);
    expect(key.groups.every((g) => /^[0-9A-HJKMNP-TV-Z]{4}$/.test(g))).toBe(true);
  });

  it('parses what a person types: spaces, dashes, lower case, I/L as 1 and O as 0', () => {
    const key = generateRecoveryKey();
    const typed = key.groups.join('-').toLowerCase();
    expect(toHex(parseRecoveryKey(typed) ?? new Uint8Array())).toBe(toHex(key.bytes));
    const withAmbiguous = '0000 0000 0000 0000 0000 0000 0000 0001';
    expect(parseRecoveryKey(withAmbiguous.replace(/0/g, 'O').replace(/1/g, 'l'))).toEqual(
      parseRecoveryKey(withAmbiguous),
    );
  });

  it('rejects the wrong length or foreign characters', () => {
    expect(parseRecoveryKey('ABCD')).toBeNull();
    expect(parseRecoveryKey('U'.repeat(32))).toBeNull();
  });

  it('base32 round-trips', () => {
    const bytes = fromHex('00ff10a5c3');
    expect(decodeBase32(encodeBase32(bytes))).toEqual(bytes);
  });
});

describe('key escrow', () => {
  it('returns the database key only for the right recovery key', async () => {
    const databaseKey = randomBytes(32);
    const recovery = generateRecoveryKey();
    const escrow = await createKeyEscrow(databaseKey, recovery.bytes);
    expect(isKeyEscrow(JSON.parse(JSON.stringify(escrow)))).toBe(true);
    expect(JSON.stringify(escrow)).not.toContain(toHex(databaseKey));
    expect(constantTimeEqual(await openKeyEscrow(escrow, recovery.bytes), databaseKey)).toBe(true);
    await expect(openKeyEscrow(escrow, generateRecoveryKey().bytes)).rejects.toBeInstanceOf(DecryptionError);
  });
});
