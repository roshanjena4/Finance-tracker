import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite';
import { DATABASE_NAME, NativeSqlCipherDriver } from '@/infrastructure/database/native-driver';
import { CapacitorFileStore } from '@/infrastructure/storage/capacitor-file-store';
import { PluginDatabaseKeyStore } from './database-key-store';
import { CapacitorFileExport } from './file-export';
import { CapacitorNotifications } from './notifications';
import type { Platform } from './platform';

export function createAndroidPlatform(): Platform {
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  return {
    kind: 'android',
    keyStore: new PluginDatabaseKeyStore(sqlite),
    files: new CapacitorFileStore(),
    notifications: new CapacitorNotifications(),
    exports: new CapacitorFileExport(),
    databaseExists: async () => (await sqlite.isDatabase(DATABASE_NAME)).result === true,
    openDatabase: () => NativeSqlCipherDriver.open(sqlite),
    discardIncompleteSetup: async () => {
      if ((await sqlite.isDatabase(DATABASE_NAME)).result) {
        const consistent = await sqlite.checkConnectionsConsistency().catch(() => ({ result: false }));
        const open = consistent.result && (await sqlite.isConnection(DATABASE_NAME, false)).result;
        const db = open
          ? await sqlite.retrieveConnection(DATABASE_NAME, false)
          : await sqlite.createConnection(DATABASE_NAME, true, 'secret', 1, false);
        await db.delete();
        await sqlite.closeConnection(DATABASE_NAME, false).catch(() => undefined);
      }
      if ((await sqlite.isSecretStored()).result) await sqlite.clearEncryptionSecret();
    },
  };
}
