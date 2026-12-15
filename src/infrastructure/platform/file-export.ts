import { registerPlugin } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { toBase64, type Bytes } from '@/infrastructure/crypto/bytes';

export interface ExportFile {
  /** A plain file name such as "transactions-2026-12.csv". */
  name: string;
  mimeType: string;
  data: Bytes;
}

/** Where a file chosen with Android's "Save as" screen ended up. */
export type SaveResult = { saved: false } | { saved: true; name: string; location: string };

/**
 * Hands an unencrypted export to the person. Only ever called after they asked for the export
 * and accepted the warning (MASTER_REQUIREMENTS §15: sensitive exports need explicit action).
 */
export interface FileExportPort {
  /** Returns false when the person closed the share sheet without choosing anything. */
  share(file: ExportFile): Promise<boolean>;
  /**
   * Opens the system "Save as" screen so the person picks the folder and name (backups). Resolves
   * with saved: false when they back out; nothing is written then.
   */
  saveAs(file: ExportFile): Promise<SaveResult>;
  /** Removes any export left in the app's temporary folder. */
  clearTemporary(): Promise<void>;
}

const FOLDER = 'exports';

/** The app's own Android plugin (android/.../DocumentSavePlugin.java). */
interface DocumentSavePlugin {
  saveAs(options: { source: string; fileName: string; mimeType: string }): Promise<{
    saved: boolean;
    name?: string;
    authority?: string;
    documentId?: string;
  }>;
}
const DocumentSave = registerPlugin<DocumentSavePlugin>('DocumentSave');

/**
 * Names the place a document was saved, from its provider and document id, in words a person
 * recognises: "Downloads", "Google Drive", "Internal storage › Documents/Backups".
 */
export function describeSaveLocation(authority: string | undefined, documentId: string | undefined): string {
  switch (authority) {
    case 'com.android.providers.downloads.documents':
      return 'Downloads';
    case 'com.google.android.apps.docs.storage':
      return 'Google Drive';
    case 'com.android.externalstorage.documents': {
      // "primary:Documents/Backups/file.pfmbackup" or "1A2B-3C4D:Backups/file.pfmbackup"
      const [volume = '', path = ''] = (documentId ?? '').split(':', 2);
      const folder = path.split('/').slice(0, -1).join('/');
      const device = volume === 'primary' ? 'Internal storage' : 'SD card or USB drive';
      return folder ? `${device} › ${folder}` : device;
    }
    default:
      return 'the place you chose';
  }
}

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

  private async writeTemporary(file: ExportFile): Promise<string> {
    assertPlainName(file.name);
    await this.clearTemporary();
    const written = await Filesystem.writeFile({
      path: `${FOLDER}/${file.name}`,
      directory: Directory.Cache,
      data: toBase64(file.data),
      recursive: true,
    });
    return written.uri;
  }

  async saveAs(file: ExportFile): Promise<SaveResult> {
    const source = await this.writeTemporary(file);
    try {
      const result = await DocumentSave.saveAs({ source, fileName: file.name, mimeType: file.mimeType });
      if (!result.saved) return { saved: false };
      return {
        saved: true,
        name: result.name ?? file.name,
        location: describeSaveLocation(result.authority, result.documentId),
      };
    } finally {
      // The temporary copy is only needed for the copy into the chosen place.
      await this.clearTemporary();
    }
  }

  async share(file: ExportFile): Promise<boolean> {
    const uri = await this.writeTemporary(file);
    try {
      await Share.share({ title: file.name, files: [uri] });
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
  saved: ExportFile[] = [];
  /** Tests set this to act as if the person backed out of the Save screen. */
  cancelSave = false;

  saveAs(file: ExportFile): Promise<SaveResult> {
    assertPlainName(file.name);
    if (this.cancelSave) return Promise.resolve({ saved: false });
    this.saved.push(file);
    this.download(file);
    return Promise.resolve({ saved: true, name: file.name, location: 'Downloads' });
  }

  clearTemporary(): Promise<void> {
    return Promise.resolve();
  }

  share(file: ExportFile): Promise<boolean> {
    assertPlainName(file.name);
    this.shared.push(file);
    this.download(file);
    return Promise.resolve(true);
  }

  private download(file: ExportFile): void {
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
  }
}
