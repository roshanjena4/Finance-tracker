import type { SqlJsStatic } from 'sql.js';
import type { SqlDriver, SqlExecutor } from '@/infrastructure/database/driver';
import { SqlJsDriver } from '@/infrastructure/database/sqljs-driver';
import { MemoryFileStore } from '@/infrastructure/storage/file-store';
import { MemoryDatabaseKeyStore } from './database-key-store';
import { BrowserFileExport } from './file-export';
import { MemoryNotifications } from './notifications';
import type { Platform } from './platform';

/** Keeps the in-memory database alive across lock and unlock, as the file is on Android. */
class ReopenableDriver implements SqlDriver {
  readonly encrypted = false;
  constructor(private readonly inner: SqlJsDriver) {}
  run: SqlExecutor['run'] = (sql, params) => this.inner.run(sql, params);
  query: SqlExecutor['query'] = (sql, params) => this.inner.query(sql, params);
  exec(script: string): Promise<void> {
    return this.inner.exec(script);
  }
  transaction<T>(work: (tx: SqlExecutor) => Promise<T>): Promise<T> {
    return this.inner.transaction(work);
  }
  close(): Promise<void> {
    return Promise.resolve();
  }
}

/**
 * In-memory platform for tests and the browser development build. Not encrypted, not persisted.
 */
export function createMemoryPlatform(SQL: SqlJsStatic): Platform & {
  keyStore: MemoryDatabaseKeyStore;
  notifications: MemoryNotifications;
  exports: BrowserFileExport;
} {
  const keyStore = new MemoryDatabaseKeyStore();
  let inner: SqlJsDriver | null = null;
  return {
    kind: 'development',
    keyStore,
    files: new MemoryFileStore(),
    notifications: new MemoryNotifications(),
    exports: new BrowserFileExport(),
    databaseExists: () => Promise.resolve(inner !== null),
    openDatabase: async () => {
      if (!(await keyStore.hasKey())) throw new Error('The database key is not available.');
      inner ??= await SqlJsDriver.create(SQL);
      return new ReopenableDriver(inner);
    },
    discardIncompleteSetup: async () => {
      if (inner) await inner.close();
      inner = null;
      await keyStore.clear();
    },
  };
}
