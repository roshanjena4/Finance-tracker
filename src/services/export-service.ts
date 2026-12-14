import type { FileExportPort } from '@/infrastructure/platform/file-export';

export type { ExportFile } from '@/infrastructure/platform/file-export';

/**
 * Hands finished exports to the person (MASTER_REQUIREMENTS §15). Files are built on the phone;
 * nothing is uploaded. The screens ask for explicit confirmation before calling `share`.
 */
export class ExportService {
  constructor(private readonly port: FileExportPort) {}

  share(name: string, mimeType: string, data: Uint8Array): Promise<boolean> {
    // A fresh copy is always backed by a plain ArrayBuffer.
    return this.port.share({ name, mimeType, data: new Uint8Array(data) });
  }

  clearTemporary(): Promise<void> {
    return this.port.clearTemporary();
  }
}
