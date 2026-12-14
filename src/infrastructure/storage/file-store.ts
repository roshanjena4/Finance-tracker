import type { Bytes } from '@/infrastructure/crypto/bytes';

/**
 * Private app storage for binary files (encrypted attachments, the key escrow).
 * Files live in the app's own data directory, never in shared or public storage.
 */
export interface FileStore {
  write(name: string, data: Bytes): Promise<void>;
  /** Null when the file does not exist. */
  read(name: string): Promise<Bytes | null>;
  delete(name: string): Promise<void>;
  exists(name: string): Promise<boolean>;
}

const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

/** Rejects path separators and other characters, so a name can never escape the store's folder. */
export function assertSafeFileName(name: string): void {
  if (!SAFE_NAME.test(name) || name.includes('..')) throw new Error('Invalid file name.');
}

export class MemoryFileStore implements FileStore {
  private readonly files = new Map<string, Bytes>();

  write(name: string, data: Bytes): Promise<void> {
    assertSafeFileName(name);
    this.files.set(name, data.slice());
    return Promise.resolve();
  }

  read(name: string): Promise<Bytes | null> {
    assertSafeFileName(name);
    return Promise.resolve(this.files.get(name)?.slice() ?? null);
  }

  delete(name: string): Promise<void> {
    assertSafeFileName(name);
    this.files.delete(name);
    return Promise.resolve();
  }

  exists(name: string): Promise<boolean> {
    assertSafeFileName(name);
    return Promise.resolve(this.files.has(name));
  }
}
