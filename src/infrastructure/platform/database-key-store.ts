import type { SQLiteConnection } from '@capacitor-community/sqlite';

/**
 * Where the database key (the SQLCipher passphrase) is held between sessions.
 * On Android this is the SQLite plugin's Keystore-backed EncryptedSharedPreferences.
 */
export interface DatabaseKeyStore {
  hasKey(): Promise<boolean>;
  /** Stores the key. Fails if a key is already stored. */
  storeKey(keyHex: string): Promise<void>;
  /** True when the given key equals the stored key. */
  matches(keyHex: string): Promise<boolean>;
  /** Removes the stored key. Only ever called when no database exists (an interrupted setup). */
  clear(): Promise<void>;
}

export class PluginDatabaseKeyStore implements DatabaseKeyStore {
  constructor(private readonly sqlite: SQLiteConnection) {}

  async hasKey(): Promise<boolean> {
    return (await this.sqlite.isSecretStored()).result === true;
  }

  async storeKey(keyHex: string): Promise<void> {
    await this.sqlite.setEncryptionSecret(keyHex);
  }

  async matches(keyHex: string): Promise<boolean> {
    if (!(await this.hasKey())) return false;
    return (await this.sqlite.checkEncryptionSecret(keyHex)).result === true;
  }

  async clear(): Promise<void> {
    await this.sqlite.clearEncryptionSecret();
  }
}

/** For tests and the browser development build only. */
export class MemoryDatabaseKeyStore implements DatabaseKeyStore {
  private key: string | null = null;

  hasKey(): Promise<boolean> {
    return Promise.resolve(this.key !== null);
  }

  storeKey(keyHex: string): Promise<void> {
    if (this.key !== null) return Promise.reject(new Error('A database key is already stored.'));
    this.key = keyHex;
    return Promise.resolve();
  }

  matches(keyHex: string): Promise<boolean> {
    return Promise.resolve(this.key === keyHex);
  }

  clear(): Promise<void> {
    this.key = null;
    return Promise.resolve();
  }

  /** Simulates the Keystore-held key being lost (for tests of the recovery path). */
  forget(): void {
    this.key = null;
  }
}
