import { NO_LOCKOUT, type LockoutState } from '@/domain/security/lockout';
import type { SqlExecutor } from '../driver';
import { readInteger, readNullableInteger, readString } from '../rows';

export interface PinRecord {
  hash: string;
  salt: string;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
}

export interface NewSecurityRecord {
  pin: PinRecord;
  attachmentKey: string;
  /** Hex SQLCipher passphrase, kept inside the database it opens so a new recovery key can be issued. */
  databaseKey: string;
  now: string;
}

/** The single security_settings row: PIN verifier, lockout state and the attachment key. */
export class SecurityRepository {
  constructor(private readonly db: SqlExecutor) {}

  async exists(): Promise<boolean> {
    const rows = await this.db.query('SELECT 1 AS present FROM security_settings WHERE id = 1');
    return rows.length === 1;
  }

  async create(record: NewSecurityRecord): Promise<void> {
    await this.db.run(
      `INSERT INTO security_settings
        (id, pin_hash, pin_salt, pin_kdf, pin_kdf_iterations, failed_attempts, locked_until, last_failure_at,
         attachment_key, database_key, pin_changed_at, created_at, updated_at)
       VALUES (1, ?, ?, ?, ?, 0, NULL, NULL, ?, ?, ?, ?, ?)`,
      [
        record.pin.hash,
        record.pin.salt,
        record.pin.kdf,
        record.pin.iterations,
        record.attachmentKey,
        record.databaseKey,
        record.now,
        record.now,
        record.now,
      ],
    );
  }

  async getPin(): Promise<PinRecord | null> {
    const [row] = await this.db.query(
      'SELECT pin_hash, pin_salt, pin_kdf, pin_kdf_iterations FROM security_settings WHERE id = 1',
    );
    if (!row) return null;
    const kdf = readString(row, 'pin_kdf');
    if (kdf !== 'PBKDF2-SHA256') throw new Error('Unknown PIN key-derivation function.');
    return {
      hash: readString(row, 'pin_hash'),
      salt: readString(row, 'pin_salt'),
      kdf,
      iterations: readInteger(row, 'pin_kdf_iterations'),
    };
  }

  async updatePin(pin: PinRecord, now: string): Promise<void> {
    await this.db.run(
      `UPDATE security_settings
       SET pin_hash = ?, pin_salt = ?, pin_kdf = ?, pin_kdf_iterations = ?,
           failed_attempts = 0, locked_until = NULL, last_failure_at = NULL,
           pin_changed_at = ?, updated_at = ?
       WHERE id = 1`,
      [pin.hash, pin.salt, pin.kdf, pin.iterations, now, now],
    );
  }

  async getLockout(): Promise<LockoutState> {
    const [row] = await this.db.query(
      'SELECT failed_attempts, locked_until, last_failure_at FROM security_settings WHERE id = 1',
    );
    if (!row) return NO_LOCKOUT;
    return {
      failedAttempts: readInteger(row, 'failed_attempts'),
      lockedUntil: readNullableInteger(row, 'locked_until'),
      lastFailureAt: readNullableInteger(row, 'last_failure_at'),
    };
  }

  async saveLockout(state: LockoutState, now: string): Promise<void> {
    await this.db.run(
      'UPDATE security_settings SET failed_attempts = ?, locked_until = ?, last_failure_at = ?, updated_at = ? WHERE id = 1',
      [state.failedAttempts, state.lockedUntil, state.lastFailureAt, now],
    );
  }

  async getDatabaseKey(): Promise<string> {
    const [row] = await this.db.query('SELECT database_key FROM security_settings WHERE id = 1');
    if (!row) throw new Error('Security settings are missing.');
    return readString(row, 'database_key');
  }

  async getAttachmentKey(): Promise<string> {
    const [row] = await this.db.query('SELECT attachment_key FROM security_settings WHERE id = 1');
    if (!row) throw new Error('Security settings are missing.');
    return readString(row, 'attachment_key');
  }
}
