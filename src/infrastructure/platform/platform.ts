import type { SqlDriver } from '@/infrastructure/database/driver';
import type { FileStore } from '@/infrastructure/storage/file-store';
import type { DatabaseKeyStore } from './database-key-store';
import type { FileExportPort } from './file-export';
import type { NotificationPort } from './notifications';

/**
 * Everything the security and data services need from the device. On Android every part is
 * real and encrypted; in the browser development build every part is in memory and unencrypted,
 * and `kind` is 'development' so the app can say so on screen.
 */
export interface Platform {
  kind: 'android' | 'development';
  keyStore: DatabaseKeyStore;
  files: FileStore;
  notifications: NotificationPort;
  exports: FileExportPort;
  /** True when a database file already exists on this device. */
  databaseExists(): Promise<boolean>;
  /** Opens the database with the stored key. */
  openDatabase(): Promise<SqlDriver>;
  /**
   * Deletes a database that setup created but never finished (it holds no user data) and the
   * stored key, so setup can start again cleanly.
   */
  discardIncompleteSetup(): Promise<void>;
}
