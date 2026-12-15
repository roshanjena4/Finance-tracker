import type { SQLiteConnection, SQLiteDBConnection } from '@capacitor-community/sqlite';
import { NativeSqlCipherDriver } from './native-driver';

/** A stand-in for the plugin that records calls and, like SQLite, writes the file lazily. */
function fakePlugin(options: { tables: number; encryptedOnDisk: boolean }) {
  const calls: string[] = [];
  let fileBytes = options.tables > 0 ? 4096 : 0;
  const db = {
    open: () => {
      calls.push('open');
      return Promise.resolve();
    },
    query: (sql: string) => {
      calls.push(sql);
      if (sql.includes('sqlite_master')) return Promise.resolve({ values: [{ n: options.tables }] });
      return Promise.resolve({ values: [{ user_version: 0 }] });
    },
    execute: (sql: string) => {
      calls.push(sql);
      if (sql.startsWith('PRAGMA user_version')) fileBytes = 4096;
      return Promise.resolve({ changes: { changes: 0 } });
    },
    close: () => Promise.resolve(),
  };
  const sqlite = {
    isSecretStored: () => Promise.resolve({ result: true }),
    checkConnectionsConsistency: () => Promise.resolve({ result: false }),
    createConnection: () => Promise.resolve(db),
    // The plugin opens the file with no password: an empty file "passes" as unencrypted.
    isDatabaseEncrypted: () => {
      calls.push('isDatabaseEncrypted');
      return Promise.resolve({ result: fileBytes > 0 && options.encryptedOnDisk });
    },
    closeConnection: () => Promise.resolve(),
  };
  return {
    calls,
    sqlite: sqlite as unknown as SQLiteConnection,
    db: db as unknown as SQLiteDBConnection,
  };
}

describe('NativeSqlCipherDriver.open', () => {
  it('writes the first page of a new database before checking it is encrypted', async () => {
    const plugin = fakePlugin({ tables: 0, encryptedOnDisk: true });
    await expect(NativeSqlCipherDriver.open(plugin.sqlite)).resolves.toBeInstanceOf(NativeSqlCipherDriver);
    const write = plugin.calls.indexOf('PRAGMA user_version = 0;');
    expect(write).toBeGreaterThan(plugin.calls.indexOf('open'));
    expect(write).toBeLessThan(plugin.calls.indexOf('isDatabaseEncrypted'));
  });

  it('leaves an existing database untouched before the check', async () => {
    const plugin = fakePlugin({ tables: 12, encryptedOnDisk: true });
    await NativeSqlCipherDriver.open(plugin.sqlite);
    expect(plugin.calls.some((c) => c.startsWith('PRAGMA user_version'))).toBe(false);
  });

  it('still refuses a database that is not encrypted on disk', async () => {
    const plugin = fakePlugin({ tables: 0, encryptedOnDisk: false });
    await expect(NativeSqlCipherDriver.open(plugin.sqlite)).rejects.toThrow('not encrypted');
  });
});
