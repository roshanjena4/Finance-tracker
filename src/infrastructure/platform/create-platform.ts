import { Capacitor } from '@capacitor/core';
import { createAndroidPlatform } from './android-platform';
import type { Platform } from './platform';

export class UnsupportedPlatformError extends Error {
  constructor() {
    super('This app runs on Android. The browser build is for development only.');
    this.name = 'UnsupportedPlatformError';
  }
}

/**
 * Android always gets the encrypted platform. The unencrypted in-memory platform exists only in
 * development builds (the import is removed from production bundles), so a production build can
 * never fall back to ordinary SQLite.
 */
export async function createPlatform(): Promise<Platform> {
  if (Capacitor.getPlatform() === 'android') return createAndroidPlatform();
  if (import.meta.env.DEV) {
    const [{ default: initSqlJs }, { default: wasmUrl }, { createMemoryPlatform }] = await Promise.all([
      import('sql.js'),
      import('sql.js/dist/sql-wasm.wasm?url'),
      import('./memory-platform'),
    ]);
    const SQL = await initSqlJs({ locateFile: () => wasmUrl });
    return createMemoryPlatform(SQL);
  }
  throw new UnsupportedPlatformError();
}
