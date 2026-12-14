import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { toBase64, type Bytes } from '@/infrastructure/crypto/bytes';

export interface ExportFile {
  /** A plain file name such as "transactions-2026-12.csv". */
  name: string;
  mimeType: string;
  data: Bytes;
}

/**
 * Hands an unencrypted export to the person. Only ever called after they asked for the export
 * and accepted the warning (MASTER_REQUIREMENTS §15: sensitive exports need explicit action).
 */
export interface FileExportPort {
  /** Returns false when the person closed the share sheet without choosing anything. */
  share(file: ExportFile): Promise<boolean>;
  /** Removes any export left in the app's temporary folder. */
  clearTemporary(): Promise<void>;
}

const FOLDER = 'exports';

function assertPlainName(name: string): void {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(name)) throw new Error('Unsafe export file name.');
}

/**
 * Android: the file is written to the app's cache folder and offered through the system share
 * sheet, where the person chooses its destination. The temporary copy is removed when the next
 * export starts and on every unlock; it is never kept with the app's data.
 */
export class CapacitorFileExport implements FileExportPort {
  async clearTemporary(): Promise<void> {
    await Filesystem.rmdir({ path: FOLDER, directory: Directory.Cache, recursive: true }).catch(
      () => undefined,
    );
  }

  async share(file: ExportFile): Promise<boolean> {
    assertPlainName(file.name);
    await this.clearTemporary();
    const written = await Filesystem.writeFile({
      path: `${FOLDER}/${file.name}`,
      directory: Directory.Cache,
      data: toBase64(file.data),
      recursive: true,
    });
    try {
      await Share.share({ title: file.name, files: [written.uri] });
      return true;
    } catch (error) {
      // The plugin rejects when the sheet is dismissed; that is not a failure.
      if (error instanceof Error && /cancel/i.test(error.message)) return false;
      throw error;
    }
  }
}

/** Browser development build: a normal download. */
export class BrowserFileExport implements FileExportPort {
  shared: ExportFile[] = [];

  clearTemporary(): Promise<void> {
    return Promise.resolve();
  }

  share(file: ExportFile): Promise<boolean> {
    assertPlainName(file.name);
    this.shared.push(file);
    if (typeof document !== 'undefined' && typeof URL.createObjectURL === 'function') {
      // A download is a development convenience only; if the environment can't do it, the
      // export itself still counts as handed over.
      try {
        const url = URL.createObjectURL(new Blob([file.data], { type: file.mimeType }));
        const link = document.createElement('a');
        link.href = url;
        link.download = file.name;
        link.click();
        setTimeout(() => {
          URL.revokeObjectURL(url);
        }, 1000);
      } catch (error) {
        console.warn('Download not available here', error instanceof Error ? error.name : 'unknown');
      }
    }
    return Promise.resolve(true);
  }
}
