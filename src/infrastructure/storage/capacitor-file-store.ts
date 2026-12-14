import { Directory, Filesystem } from '@capacitor/filesystem';
import { fromBase64, toBase64, type Bytes } from '@/infrastructure/crypto/bytes';
import { assertSafeFileName, type FileStore } from './file-store';

/** Files under the app's private data directory (Directory.Data), in a `secure/` folder. */
export class CapacitorFileStore implements FileStore {
  constructor(private readonly folder = 'secure') {}

  private path(name: string): string {
    assertSafeFileName(name);
    return `${this.folder}/${name}`;
  }

  async write(name: string, data: Bytes): Promise<void> {
    // Without an encoding, Filesystem treats data as base64 and writes the raw bytes.
    await Filesystem.writeFile({
      path: this.path(name),
      data: toBase64(data),
      directory: Directory.Data,
      recursive: true,
    });
  }

  async read(name: string): Promise<Bytes | null> {
    if (!(await this.exists(name))) return null;
    const result = await Filesystem.readFile({ path: this.path(name), directory: Directory.Data });
    if (typeof result.data !== 'string') throw new Error('Unexpected file data.');
    return fromBase64(result.data);
  }

  async delete(name: string): Promise<void> {
    if (await this.exists(name))
      await Filesystem.deleteFile({ path: this.path(name), directory: Directory.Data });
  }

  async exists(name: string): Promise<boolean> {
    try {
      await Filesystem.stat({ path: this.path(name), directory: Directory.Data });
      return true;
    } catch {
      return false;
    }
  }
}
