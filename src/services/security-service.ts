import {
  NO_LOCKOUT,
  attemptsBeforeWait,
  recordFailure,
  remainingWait,
  type LockoutState,
} from '@/domain/security/lockout';
import { checkNewPin, isPinFormat, type PinProblem } from '@/domain/security/pin-policy';
import {
  constantTimeEqual,
  fromBase64,
  fromHex,
  randomBytes,
  toBase64,
  toHex,
  utf8,
  wipe,
} from '@/infrastructure/crypto/bytes';
import { DecryptionError } from '@/infrastructure/crypto/aead';
import { PIN_KDF_ITERATIONS, pbkdf2Sha256 } from '@/infrastructure/crypto/kdf';
import {
  createKeyEscrow,
  isKeyEscrow,
  openKeyEscrow,
  type KeyEscrow,
} from '@/infrastructure/crypto/key-escrow';
import { SettingsRepository } from '@/infrastructure/database/repositories/settings-repository';
import { AUTO_LOCK_AFTER_MS, AUTO_LOCK_OPTIONS, parseAutoLock } from '@/domain/security/auto-lock';
import { generateRecoveryKey, parseRecoveryKey } from '@/infrastructure/crypto/recovery-key';
import type { SqlDriver } from '@/infrastructure/database/driver';
import { MIGRATIONS } from '@/infrastructure/database/migrations';
import { migrate } from '@/infrastructure/database/migrator';
import { AuditLogRepository } from '@/infrastructure/database/repositories/audit-log-repository';
import { RecoveryRepository } from '@/infrastructure/database/repositories/recovery-repository';
import {
  SecurityRepository,
  type PinRecord,
} from '@/infrastructure/database/repositories/security-repository';
import type { Platform } from '@/infrastructure/platform/platform';

/** Settings key for the auto-lock time, in milliseconds. */
const AUTO_LOCK_KEY = 'security.autoLockMs';

/** The escrow file: the database key sealed under the recovery key. */
export const ESCROW_FILE = 'key-escrow.json';
const ESCROW_TEMP_FILE = 'key-escrow.json.tmp';

export type SecurityStatus =
  /** First run: no PIN and no data yet. */
  | { kind: 'needs-setup' }
  /** Set up; the PIN is needed. `waitMs` > 0 while a lockout is running. */
  | { kind: 'locked'; waitMs: number; attemptsBeforeWait: number }
  /** Data exists but this phone no longer holds its key; the recovery key is needed. */
  | { kind: 'key-lost' }
  /** Unlocked. `recoveryKeyPending` means the recovery key was never confirmed as saved. */
  | { kind: 'unlocked'; recoveryKeyPending: boolean };

export type UnlockResult =
  | { ok: true }
  | { ok: false; reason: 'wrong-pin'; attemptsBeforeWait: number; waitMs: number }
  | { ok: false; reason: 'locked-out'; waitMs: number }
  | { ok: false; reason: 'invalid-format' };

export type RecoveryResult =
  | { ok: true }
  | {
      ok: false;
      reason: 'invalid-format' | 'wrong-key' | 'missing-escrow' | 'pin-problem';
      pinProblem?: PinProblem;
    };

export class SecurityError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'SecurityError';
  }
}

export interface SecurityServiceOptions {
  /** Epoch milliseconds. Injected so lockout timing can be tested. */
  now?: () => number;
  /** PBKDF2 work factor for new PINs. Lowered only in tests. */
  pinIterations?: number;
}

/**
 * Owns the app's lock: first-run setup, PIN verification with lockout, locking, PIN changes and
 * both recovery paths. See docs/SECURITY_ARCHITECTURE.md.
 *
 * Key hierarchy:
 * - Database key: 256 random bits, the SQLCipher passphrase. Held by the SQLite plugin in
 *   Keystore-backed storage, and inside the database itself.
 * - PIN: verified against a PBKDF2-SHA256 hash stored inside the encrypted database. It gates the
 *   app; it is separate from the database key (MASTER_REQUIREMENTS §18).
 * - Recovery key: 160 random bits. Seals a copy of the database key in the escrow file.
 */
export class SecurityService {
  private driver: SqlDriver | null = null;
  private readonly now: () => number;
  private readonly pinIterations: number;

  constructor(
    private readonly platform: Platform,
    options: SecurityServiceOptions = {},
  ) {
    this.now = options.now ?? (() => Date.now());
    this.pinIterations = options.pinIterations ?? PIN_KDF_ITERATIONS;
  }

  get isDevelopmentPlatform(): boolean {
    return this.platform.kind === 'development';
  }

  /** Private file storage (encrypted attachments). */
  get files(): Platform['files'] {
    return this.platform.files;
  }

  /**
   * How long the app may stay in the background before it locks. Kept in the encrypted database
   * (so it cannot be changed without unlocking) and held in memory while unlocked, for AppLifecycle.
   */
  private autoLockMs = AUTO_LOCK_AFTER_MS;

  get autoLockAfterMs(): number {
    return this.autoLockMs;
  }

  private async loadAutoLock(): Promise<void> {
    if (!this.driver) return;
    this.autoLockMs = parseAutoLock(await new SettingsRepository(this.driver).get(AUTO_LOCK_KEY));
  }

  async setAutoLockAfter(ms: number): Promise<void> {
    if (!AUTO_LOCK_OPTIONS.some((o) => o.value === ms))
      throw new SecurityError('Choose one of the offered times.');
    await new SettingsRepository(this.database).set(AUTO_LOCK_KEY, String(ms), this.iso());
    this.autoLockMs = ms;
  }

  get notifications(): Platform['notifications'] {
    return this.platform.notifications;
  }

  get exports(): Platform['exports'] {
    return this.platform.exports;
  }

  /** The open database, available only while unlocked. */
  get database(): SqlDriver {
    if (!this.driver || !this.unlocked) throw new SecurityError('The app is locked.');
    return this.driver;
  }

  private unlocked = false;

  private iso(): string {
    return new Date(this.now()).toISOString();
  }

  /** Works out where the app stands on start-up, repairing an interrupted setup if needed. */
  async status(): Promise<SecurityStatus> {
    if (this.unlocked) return { kind: 'unlocked', recoveryKeyPending: await this.isRecoveryPending() };

    const exists = await this.platform.databaseExists();
    const hasKey = await this.platform.keyStore.hasKey();
    if (!exists) {
      if (hasKey) await this.platform.discardIncompleteSetup();
      return { kind: 'needs-setup' };
    }
    if (!hasKey) return { kind: 'key-lost' };

    const driver = await this.openDatabase();
    const security = new SecurityRepository(driver);
    if (!(await security.exists())) {
      // Setup created the database but stopped before saving the PIN: it holds no user data.
      await this.closeDatabase();
      await this.platform.discardIncompleteSetup();
      await this.platform.files.delete(ESCROW_FILE);
      return { kind: 'needs-setup' };
    }
    const lockout = await security.getLockout();
    // Read what the lock screen needs, then close again: nothing stays open while locked.
    await this.closeDatabase();
    return this.lockedStatus(lockout);
  }

  private lockedStatus(lockout: LockoutState): SecurityStatus {
    return {
      kind: 'locked',
      waitMs: remainingWait(lockout, this.now()),
      attemptsBeforeWait: attemptsBeforeWait(lockout),
    };
  }

  private async openDatabase(): Promise<SqlDriver> {
    if (this.driver) return this.driver;
    const driver = await this.platform.openDatabase();
    await migrate(driver, MIGRATIONS);
    this.driver = driver;
    return driver;
  }

  private async closeDatabase(): Promise<void> {
    const driver = this.driver;
    this.driver = null;
    this.unlocked = false;
    if (driver) await driver.close();
  }

  private async hashPin(
    pin: string,
    salt: Uint8Array<ArrayBuffer>,
    iterations: number,
  ): Promise<Uint8Array<ArrayBuffer>> {
    return pbkdf2Sha256(utf8(pin), salt, iterations);
  }

  private async newPinRecord(pin: string): Promise<PinRecord> {
    const salt = randomBytes(16);
    const hash = await this.hashPin(pin, salt, this.pinIterations);
    return {
      hash: toBase64(hash),
      salt: toBase64(salt),
      kdf: 'PBKDF2-SHA256',
      iterations: this.pinIterations,
    };
  }

  private async pinMatches(pin: string, record: PinRecord): Promise<boolean> {
    const hash = await this.hashPin(pin, fromBase64(record.salt), record.iterations);
    return constantTimeEqual(hash, fromBase64(record.hash));
  }

  /**
   * Writes the escrow without ever leaving no valid copy: the new one goes to a temporary file
   * first, and readEscrow() falls back to it if the app stops between the two writes.
   */
  private async writeEscrow(escrow: KeyEscrow): Promise<void> {
    const data = utf8(JSON.stringify(escrow));
    await this.platform.files.write(ESCROW_TEMP_FILE, data);
    await this.platform.files.write(ESCROW_FILE, data);
    await this.platform.files.delete(ESCROW_TEMP_FILE);
  }

  private async readEscrowFile(name: string): Promise<KeyEscrow | null> {
    const bytes = await this.platform.files.read(name);
    if (!bytes) return null;
    try {
      const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
      return isKeyEscrow(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  /** The escrow, or the newer copy left by a write that was interrupted. */
  private async readEscrow(): Promise<KeyEscrow | null> {
    return (await this.readEscrowFile(ESCROW_TEMP_FILE)) ?? (await this.readEscrowFile(ESCROW_FILE));
  }

  /** Seals the database key under a new recovery key and returns the key's groups for display. */
  private async issueRecoveryKey(databaseKeyHex: string): Promise<string[]> {
    const recovery = generateRecoveryKey();
    const databaseKey = fromHex(databaseKeyHex);
    try {
      await this.writeEscrow(await createKeyEscrow(databaseKey, recovery.bytes));
    } finally {
      wipe(databaseKey);
      wipe(recovery.bytes);
    }
    return recovery.groups;
  }

  /**
   * First run. Creates the database key, the encrypted database and the PIN, and returns the new
   * recovery key for the person to write down. The app is unlocked afterwards, but setup is only
   * complete once confirmRecoveryKeySaved() is called.
   */
  async setUp(pin: string): Promise<{ recoveryKeyGroups: string[] }> {
    const problem = checkNewPin(pin);
    if (problem) throw new SecurityError(`The PIN does not meet the rules (${problem}).`);
    if (await this.platform.databaseExists()) throw new SecurityError('The app is already set up.');
    if (await this.platform.keyStore.hasKey()) await this.platform.discardIncompleteSetup();

    try {
      return await this.createFirstRun(pin);
    } catch (error) {
      // Nothing the person entered exists yet besides the PIN, so remove everything this attempt
      // created (key, database, escrow). Otherwise the half-made database would stop the app from
      // starting, and "nothing was saved" would not be true.
      await this.discardFailedSetup();
      throw error;
    }
  }

  private async discardFailedSetup(): Promise<void> {
    await this.closeDatabase().catch(() => undefined);
    await this.platform.discardIncompleteSetup().catch(() => undefined);
    await this.platform.files.delete(ESCROW_TEMP_FILE).catch(() => undefined);
    await this.platform.files.delete(ESCROW_FILE).catch(() => undefined);
  }

  private async createFirstRun(pin: string): Promise<{ recoveryKeyGroups: string[] }> {
    const databaseKey = randomBytes(32);
    const databaseKeyHex = toHex(databaseKey);
    wipe(databaseKey);
    await this.platform.keyStore.storeKey(databaseKeyHex);

    const driver = await this.openDatabase();
    if (!driver.encrypted && this.platform.kind === 'android') {
      throw new SecurityError('The database is not encrypted.');
    }
    const pinRecord = await this.newPinRecord(pin);
    const now = this.iso();
    await driver.transaction(async (tx) => {
      await new SecurityRepository(tx).create({
        pin: pinRecord,
        attachmentKey: toBase64(randomBytes(32)),
        databaseKey: databaseKeyHex,
        now,
      });
      await new RecoveryRepository(tx).create(1, now);
      await new AuditLogRepository(tx).append('security.setup_completed', now);
    });
    const recoveryKeyGroups = await this.issueRecoveryKey(databaseKeyHex);
    this.unlocked = true;
    return { recoveryKeyGroups };
  }

  private async isRecoveryPending(): Promise<boolean> {
    if (!this.driver) return false;
    const config = await new RecoveryRepository(this.driver).get();
    return config?.confirmedAt === null;
  }

  /** The person has written the key down (and passed the check in the UI). */
  async confirmRecoveryKeySaved(): Promise<void> {
    const driver = this.database;
    const now = this.iso();
    await driver.transaction(async (tx) => {
      await new RecoveryRepository(tx).confirm(now);
      await new AuditLogRepository(tx).append('security.recovery_key_confirmed', now);
    });
  }

  /**
   * Issues a fresh recovery key, replacing the previous one (used when setup was interrupted
   * before the key was confirmed). The old key stops working.
   */
  async reissueRecoveryKey(): Promise<{ recoveryKeyGroups: string[] }> {
    const driver = this.database;
    const keyHex = await new SecurityRepository(driver).getDatabaseKey();
    return { recoveryKeyGroups: await this.issueRecoveryKey(keyHex) };
  }

  async unlock(pin: string): Promise<UnlockResult> {
    if (!isPinFormat(pin)) return { ok: false, reason: 'invalid-format' };
    const driver = await this.openDatabase();
    const security = new SecurityRepository(driver);
    const lockout = await security.getLockout();
    const wait = remainingWait(lockout, this.now());
    if (wait > 0) return { ok: false, reason: 'locked-out', waitMs: wait };

    const record = await security.getPin();
    if (!record) throw new SecurityError('The app is not set up.');
    // The attempt is counted before the slow check, so killing the app mid-check cannot skip it.
    const next = recordFailure(lockout, this.now());
    await security.saveLockout(next, this.iso());
    if (await this.pinMatches(pin, record)) {
      await security.saveLockout(NO_LOCKOUT, this.iso());
      this.unlocked = true;
      await this.loadAutoLock();
      return { ok: true };
    }

    const now = this.iso();
    await driver.transaction(async (tx) => {
      const audit = new AuditLogRepository(tx);
      await audit.append('security.unlock_failed', now, undefined, { attempt: next.failedAttempts });
      if (next.lockedUntil !== null) await audit.append('security.lockout_started', now);
    });
    return {
      ok: false,
      reason: 'wrong-pin',
      attemptsBeforeWait: attemptsBeforeWait(next),
      waitMs: remainingWait(next, this.now()),
    };
  }

  /**
   * Locks the app and closes the database, so no data stays open in memory. Any export still in
   * the temporary folder is removed too.
   */
  async lock(): Promise<void> {
    await this.closeDatabase();
    await this.platform.exports.clearTemporary().catch((error: unknown) => {
      console.warn('Temporary exports could not be cleared', error instanceof Error ? error.name : 'unknown');
    });
  }

  async changePin(
    currentPin: string,
    newPin: string,
  ): Promise<UnlockResult | { ok: false; reason: 'pin-problem'; pinProblem: PinProblem }> {
    const problem = checkNewPin(newPin);
    if (problem) return { ok: false, reason: 'pin-problem', pinProblem: problem };
    const driver = this.database;
    const security = new SecurityRepository(driver);
    const lockout = await security.getLockout();
    const wait = remainingWait(lockout, this.now());
    if (wait > 0) return { ok: false, reason: 'locked-out', waitMs: wait };
    const record = await security.getPin();
    const next = recordFailure(lockout, this.now());
    await security.saveLockout(next, this.iso()); // counted before the slow check, as in unlock()
    if (!record || !(await this.pinMatches(currentPin, record))) {
      await new AuditLogRepository(driver).append('security.unlock_failed', this.iso(), undefined, {
        attempt: next.failedAttempts,
        during: 'change-pin',
      });
      return {
        ok: false,
        reason: 'wrong-pin',
        attemptsBeforeWait: attemptsBeforeWait(next),
        waitMs: remainingWait(next, this.now()),
      };
    }
    await security.saveLockout(NO_LOCKOUT, this.iso());
    const pinRecord = await this.newPinRecord(newPin);
    const now = this.iso();
    await driver.transaction(async (tx) => {
      await new SecurityRepository(tx).updatePin(pinRecord, now);
      await new AuditLogRepository(tx).append('security.pin_changed', now);
    });
    return { ok: true };
  }

  private async databaseKeyFromRecovery(recoveryText: string): Promise<{ keyHex: string } | RecoveryResult> {
    const recoveryBytes = parseRecoveryKey(recoveryText);
    if (!recoveryBytes) return { ok: false, reason: 'invalid-format' };
    const escrow = await this.readEscrow();
    if (!escrow) return { ok: false, reason: 'missing-escrow' };
    try {
      const key = await openKeyEscrow(escrow, recoveryBytes);
      const keyHex = toHex(key);
      wipe(key);
      return { keyHex };
    } catch (error) {
      if (error instanceof DecryptionError) return { ok: false, reason: 'wrong-key' };
      throw error;
    } finally {
      wipe(recoveryBytes);
    }
  }

  /** Forgotten PIN: the recovery key proves ownership, then a new PIN replaces the old one. */
  async resetPinWithRecoveryKey(recoveryText: string, newPin: string): Promise<RecoveryResult> {
    const problem = checkNewPin(newPin);
    if (problem) return { ok: false, reason: 'pin-problem', pinProblem: problem };
    const recovered = await this.databaseKeyFromRecovery(recoveryText);
    if (!('keyHex' in recovered)) return recovered;
    if (!(await this.platform.keyStore.matches(recovered.keyHex))) return { ok: false, reason: 'wrong-key' };

    const driver = await this.openDatabase();
    const pinRecord = await this.newPinRecord(newPin);
    const now = this.iso();
    await driver.transaction(async (tx) => {
      await new SecurityRepository(tx).updatePin(pinRecord, now);
      await new AuditLogRepository(tx).append('security.pin_reset_with_recovery_key', now);
    });
    this.unlocked = true;
    await this.loadAutoLock();
    return { ok: true };
  }

  /**
   * The phone lost its stored key (for example after a Keystore reset). The recovery key restores
   * it; the existing PIN then unlocks as before.
   */
  async restoreKeyWithRecoveryKey(recoveryText: string): Promise<RecoveryResult> {
    const recovered = await this.databaseKeyFromRecovery(recoveryText);
    if (!('keyHex' in recovered)) return recovered;
    if (await this.platform.keyStore.hasKey()) {
      if (!(await this.platform.keyStore.matches(recovered.keyHex)))
        return { ok: false, reason: 'wrong-key' };
    } else {
      await this.platform.keyStore.storeKey(recovered.keyHex);
    }
    const driver = await this.openDatabase();
    const security = new SecurityRepository(driver);
    if ((await security.getDatabaseKey()) !== recovered.keyHex) {
      throw new SecurityError('The recovered key does not match this data.');
    }
    await new AuditLogRepository(driver).append('security.key_restored_with_recovery_key', this.iso());
    return { ok: true };
  }
}
