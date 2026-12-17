import initSqlJs, { type SqlJsStatic } from 'sql.js';
import { createMemoryPlatform } from '@/infrastructure/platform/memory-platform';
import { ESCROW_FILE, SecurityService } from './security-service';

let SQL: SqlJsStatic;
beforeAll(async () => {
  SQL = await initSqlJs();
});

const PIN = '482913';
const OPTIONS = { pinIterations: 1000 };

function setup(now = { t: 1_000_000 }) {
  const platform = createMemoryPlatform(SQL);
  const service = new SecurityService(platform, { ...OPTIONS, now: () => now.t });
  return { platform, service, now };
}

describe('SecurityService', () => {
  it('starts in setup, then is unlocked with a recovery key waiting to be confirmed', async () => {
    const { service } = setup();
    expect(await service.status()).toEqual({ kind: 'needs-setup' });
    const { recoveryKeyGroups } = await service.setUp(PIN);
    expect(recoveryKeyGroups).toHaveLength(8);
    expect(await service.status()).toEqual({ kind: 'unlocked', recoveryKeyPending: true });
    await service.confirmRecoveryKeySaved();
    expect(await service.status()).toEqual({ kind: 'unlocked', recoveryKeyPending: false });
  });

  it('rejects weak PINs at setup', async () => {
    const { service } = setup();
    await expect(service.setUp('123456')).rejects.toThrow();
    await expect(service.setUp('12345')).rejects.toThrow();
  });

  it('never stores the PIN or the recovery key in plain text', async () => {
    const { service, platform } = setup();
    const { recoveryKeyGroups } = await service.setUp(PIN);
    const rows = await service.database.query('SELECT * FROM security_settings');
    expect(JSON.stringify(rows)).not.toContain(PIN);
    const audit = await service.database.query('SELECT * FROM audit_logs');
    expect(JSON.stringify(audit)).not.toContain(PIN);
    const escrow = new TextDecoder().decode((await platform.files.read(ESCROW_FILE)) ?? new Uint8Array());
    expect(escrow).not.toContain(recoveryKeyGroups.join(''));
  });

  it('locks, then unlocks only with the right PIN', async () => {
    const { service } = setup();
    await service.setUp(PIN);
    await service.lock();
    expect(await service.status()).toMatchObject({ kind: 'locked', waitMs: 0, attemptsBeforeWait: 5 });
    expect(() => service.database).toThrow('locked');
    expect(await service.unlock('000001')).toMatchObject({
      ok: false,
      reason: 'wrong-pin',
      attemptsBeforeWait: 4,
    });
    expect(await service.unlock(PIN)).toEqual({ ok: true });
    expect(await service.status()).toMatchObject({ kind: 'unlocked' });
  });

  it('applies the lockout schedule and keeps it across restarts', async () => {
    const { service, platform, now } = setup();
    await service.setUp(PIN);
    await service.lock();
    for (let i = 0; i < 4; i += 1) await service.unlock('000001');
    expect(await service.unlock('000001')).toMatchObject({ reason: 'wrong-pin', waitMs: 30_000 });
    expect(await service.unlock(PIN)).toMatchObject({ ok: false, reason: 'locked-out', waitMs: 30_000 });

    // A "restart": a new service over the same device storage.
    await service.lock();
    const restarted = new SecurityService(platform, { ...OPTIONS, now: () => now.t });
    expect(await restarted.status()).toMatchObject({ kind: 'locked', waitMs: 30_000 });
    now.t += 30_000;
    expect(await restarted.unlock('000001')).toMatchObject({ reason: 'wrong-pin', waitMs: 60_000 });
    now.t += 60_000;
    expect(await restarted.unlock(PIN)).toEqual({ ok: true });
    await restarted.lock();
    expect(await restarted.status()).toMatchObject({ kind: 'locked', attemptsBeforeWait: 5 });
  });

  it('changes the PIN after checking the current one', async () => {
    const { service } = setup();
    await service.setUp(PIN);
    expect(await service.changePin('000001', '759302')).toMatchObject({ ok: false, reason: 'wrong-pin' });
    expect(await service.changePin(PIN, '111111')).toMatchObject({
      ok: false,
      reason: 'pin-problem',
      pinProblem: 'repeated',
    });
    expect(await service.changePin(PIN, '759302')).toEqual({ ok: true });
    await service.lock();
    expect(await service.unlock(PIN)).toMatchObject({ ok: false });
    expect(await service.unlock('759302')).toEqual({ ok: true });
  });

  it('resets a forgotten PIN with the recovery key', async () => {
    const { service } = setup();
    const { recoveryKeyGroups } = await service.setUp(PIN);
    await service.lock();
    expect(
      await service.resetPinWithRecoveryKey('0000 0000 0000 0000 0000 0000 0000 0000', '759302'),
    ).toEqual({
      ok: false,
      reason: 'wrong-key',
    });
    expect(await service.resetPinWithRecoveryKey('ABC', '759302')).toEqual({
      ok: false,
      reason: 'invalid-format',
    });
    expect(await service.resetPinWithRecoveryKey(recoveryKeyGroups.join(' '), '759302')).toEqual({
      ok: true,
    });
    await service.lock();
    expect(await service.unlock('759302')).toEqual({ ok: true });
  });

  it('restores a lost device key with the recovery key, keeping the data and the PIN', async () => {
    const { service, platform } = setup();
    const { recoveryKeyGroups } = await service.setUp(PIN);
    await service.database.run(
      "INSERT INTO app_settings (key, value, updated_at) VALUES ('probe', 'kept', 'now')",
    );
    await service.lock();
    platform.keyStore.forget();
    expect(await service.status()).toEqual({ kind: 'key-lost' });
    expect(await service.restoreKeyWithRecoveryKey(recoveryKeyGroups.join(''))).toEqual({ ok: true });
    expect(await service.status()).toMatchObject({ kind: 'locked' });
    expect(await service.unlock(PIN)).toEqual({ ok: true });
    expect(await service.database.query("SELECT value FROM app_settings WHERE key = 'probe'")).toEqual([
      { value: 'kept' },
    ]);
  });

  it('issues a new recovery key that replaces the old one', async () => {
    const { service } = setup();
    const first = await service.setUp(PIN);
    const second = await service.reissueRecoveryKey();
    await service.lock();
    expect(await service.resetPinWithRecoveryKey(first.recoveryKeyGroups.join(''), '759302')).toMatchObject({
      reason: 'wrong-key',
    });
    expect(await service.resetPinWithRecoveryKey(second.recoveryKeyGroups.join(''), '759302')).toEqual({
      ok: true,
    });
  });

  it('repairs a setup that stopped after storing the key', async () => {
    const { service, platform } = setup();
    await platform.keyStore.storeKey('a'.repeat(64));
    expect(await service.status()).toEqual({ kind: 'needs-setup' });
    expect(await platform.keyStore.hasKey()).toBe(false);
    await service.setUp(PIN);
    expect(await service.status()).toMatchObject({ kind: 'unlocked' });
  });

  it('repairs a setup that stopped after creating the database but before saving the PIN', async () => {
    const { service, platform } = setup();
    await platform.keyStore.storeKey('b'.repeat(64));
    await platform.openDatabase();
    expect(await service.status()).toEqual({ kind: 'needs-setup' });
    expect(await platform.databaseExists()).toBe(false);
    await service.setUp(PIN);
    expect(await service.status()).toMatchObject({ kind: 'unlocked' });
  });

  it('a failed setup removes what it created, so the next start offers setup again', async () => {
    const { service, platform } = setup();
    const write = platform.files.write.bind(platform.files);
    let failWrites = true;
    platform.files.write = (name, data) =>
      failWrites ? Promise.reject(new Error('disk full')) : write(name, data);

    await expect(service.setUp(PIN)).rejects.toThrow('disk full');
    expect(await platform.databaseExists()).toBe(false);
    expect(await platform.keyStore.hasKey()).toBe(false);
    expect(await platform.files.read(ESCROW_FILE)).toBeNull();

    const restarted = new SecurityService(platform, OPTIONS);
    expect(await restarted.status()).toEqual({ kind: 'needs-setup' });
    failWrites = false;
    await restarted.setUp(PIN);
    expect(await restarted.status()).toMatchObject({ kind: 'unlocked' });
  });
});

describe('keys are generated, never hardcoded (MASTER_REQUIREMENTS §24)', () => {
  it('two installs get different database and attachment keys', async () => {
    const { createUnlockedSecurity } = await import('@/test-utils/security');
    const { SecurityRepository } = await import('@/infrastructure/database/repositories/security-repository');
    const a = await createUnlockedSecurity();
    const b = await createUnlockedSecurity();
    const ra = new SecurityRepository(a.service.database);
    const rb = new SecurityRepository(b.service.database);
    expect(await ra.getDatabaseKey()).not.toBe(await rb.getDatabaseKey());
    expect(await ra.getAttachmentKey()).not.toBe(await rb.getAttachmentKey());
    expect(a.recoveryKey).not.toBe(b.recoveryKey);
    expect((await ra.getDatabaseKey()).length).toBe(64); // 256 bits as hex
  });

  it('locking closes the database and keeps it closed on the lock screen', async () => {
    const { createUnlockedSecurity } = await import('@/test-utils/security');
    const { service } = await createUnlockedSecurity();
    await service.lock();
    expect(await service.status()).toMatchObject({ kind: 'locked' });
    expect(() => service.database).toThrow();
  });
});

describe('auto-lock time', () => {
  it('is kept in the encrypted settings, survives locking, and accepts only the offered times', async () => {
    const { service } = setup();
    await service.setUp(PIN);
    expect(service.autoLockAfterMs).toBe(30_000);
    await service.setAutoLockAfter(300_000);
    await expect(service.setAutoLockAfter(12_345)).rejects.toThrow();
    await service.lock();
    expect(await service.unlock(PIN)).toMatchObject({ ok: true });
    expect(service.autoLockAfterMs).toBe(300_000);
  });
});
