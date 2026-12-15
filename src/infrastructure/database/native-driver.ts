import type { SQLiteConnection, SQLiteDBConnection } from '@capacitor-community/sqlite';
import {
  DatabaseError,
  SerialQueue,
  type RunResult,
  type SqlDriver,
  type SqlExecutor,
  type SqlRow,
  type SqlValue,
} from './driver';

export const DATABASE_NAME = 'pfm';

/**
 * SQLCipher (AES-256) on Android through @capacitor-community/sqlite.
 *
 * The connection is always opened in the plugin's "secret" mode, which uses the passphrase the
 * plugin keeps in Keystore-backed EncryptedSharedPreferences (see SECURITY_ARCHITECTURE.md).
 * The plugin's "encryption" mode is never used: it first encrypts with a built-in default
 * passphrase. After opening, the driver checks the file really is encrypted and refuses to
 * continue otherwise, so ordinary SQLite can never be used silently (MASTER_REQUIREMENTS §3).
 */
export class NativeSqlCipherDriver implements SqlDriver {
  readonly encrypted = true;
  private readonly queue = new SerialQueue();

  private constructor(
    private readonly sqlite: SQLiteConnection,
    private readonly db: SQLiteDBConnection,
  ) {}

  static async open(sqlite: SQLiteConnection): Promise<NativeSqlCipherDriver> {
    const stored = await sqlite.isSecretStored();
    if (!stored.result) throw new DatabaseError('The database key is not available.');
    const consistent = await sqlite.checkConnectionsConsistency().catch(() => ({ result: false }));
    const existing = consistent.result ? await sqlite.isConnection(DATABASE_NAME, false) : { result: false };
    const db = existing.result
      ? await sqlite.retrieveConnection(DATABASE_NAME, false)
      : await sqlite.createConnection(DATABASE_NAME, true, 'secret', 1, false);
    await db.open();
    await NativeSqlCipherDriver.writeFirstPage(db);
    const check = await sqlite.isDatabaseEncrypted(DATABASE_NAME);
    if (!check.result) {
      await db.close().catch(() => undefined);
      throw new DatabaseError('The database is not encrypted. The app will not continue.');
    }
    await db.execute('PRAGMA foreign_keys = ON;', false);
    return new NativeSqlCipherDriver(sqlite, db);
  }

  /**
   * SQLite writes nothing to a new database file until its first change, so a just-created
   * database is a 0-byte file. The plugin's isDatabaseEncrypted() tests a file by opening it with
   * no password, which an empty file passes, so it would report a new database as unencrypted.
   * Writing the header page (keyed by SQLCipher, like every page) before the check makes the
   * check meaningful. user_version is set to the value it already has: the app does not use it,
   * and the plugin reads it only for upgrade steps, which this app never passes.
   */
  private static async writeFirstPage(db: SQLiteDBConnection): Promise<void> {
    const tables = await db.query('SELECT count(*) AS n FROM sqlite_master');
    const first: unknown = tables.values?.[0];
    const count = typeof first === 'object' && first !== null && 'n' in first ? Number(first.n) : 0;
    if (count > 0) return;
    const version = await db.query('PRAGMA user_version');
    const row: unknown = version.values?.[0];
    const current =
      typeof row === 'object' && row !== null && 'user_version' in row ? Number(row.user_version) : 0;
    await db.execute(`PRAGMA user_version = ${String(Number.isInteger(current) ? current : 0)};`, false);
  }

  private executor(inTransaction: boolean): SqlExecutor {
    return {
      run: async (sql, params = []) => {
        const res = await this.db.run(sql, [...params], !inTransaction);
        const lastId = res.changes?.lastId;
        return {
          changes: res.changes?.changes ?? 0,
          lastInsertId: typeof lastId === 'number' && lastId > 0 ? lastId : null,
        };
      },
      query: async (sql, params = []) => {
        const res = await this.db.query(sql, [...params]);
        const values: unknown[] = res.values ?? [];
        return values.filter((v): v is SqlRow => typeof v === 'object' && v !== null);
      },
    };
  }

  run(sql: string, params: readonly SqlValue[] = []): Promise<RunResult> {
    return this.queue.run(() => this.wrap(() => this.executor(false).run(sql, params)));
  }

  query(sql: string, params: readonly SqlValue[] = []): Promise<SqlRow[]> {
    return this.queue.run(() => this.wrap(() => this.executor(false).query(sql, params)));
  }

  exec(script: string): Promise<void> {
    return this.queue.run(() =>
      this.wrap(async () => {
        await this.db.execute(script, false);
      }),
    );
  }

  transaction<T>(work: (tx: SqlExecutor) => Promise<T>): Promise<T> {
    return this.queue.run(async () => {
      await this.db.beginTransaction();
      try {
        const result = await work(this.executor(true));
        await this.db.commitTransaction();
        return result;
      } catch (error) {
        await this.db.rollbackTransaction().catch(() => undefined);
        throw error instanceof DatabaseError
          ? error
          : new DatabaseError('A database transaction failed.', { cause: error });
      }
    });
  }

  close(): Promise<void> {
    return this.queue.run(async () => {
      await this.db.close().catch(() => undefined);
      await this.sqlite.closeConnection(DATABASE_NAME, false).catch(() => undefined);
    });
  }

  private async wrap<T>(task: () => Promise<T>): Promise<T> {
    try {
      return await task();
    } catch (error) {
      throw error instanceof DatabaseError
        ? error
        : new DatabaseError('A database operation failed.', { cause: error });
    }
  }
}
