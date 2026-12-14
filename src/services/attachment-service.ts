import { importAesKey, open, seal } from '@/infrastructure/crypto/aead';
import { fromBase64, toHex, utf8, wipe, type Bytes } from '@/infrastructure/crypto/bytes';
import { sha256 } from '@/infrastructure/crypto/kdf';
import type { SqlDriver } from '@/infrastructure/database/driver';
import {
  AttachmentRepository,
  type AttachmentRecord,
} from '@/infrastructure/database/repositories/attachment-repository';
import { AuditLogRepository } from '@/infrastructure/database/repositories/audit-log-repository';
import { SecurityRepository } from '@/infrastructure/database/repositories/security-repository';
import type { FileStore } from '@/infrastructure/storage/file-store';

/** Bills and receipts: photos and PDFs. */
export const ATTACHMENT_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
export type AttachmentMimeType = (typeof ATTACHMENT_MIME_TYPES)[number];
/** 15 MB: a phone photo or a multi-page PDF fits; anything larger is almost certainly a mistake. */
export const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;

export class AttachmentError extends Error {
  constructor(
    message: string,
    readonly reason: 'too-large' | 'type' | 'missing' | 'corrupt',
  ) {
    super(message);
    this.name = 'AttachmentError';
  }
}

export function isAttachmentMimeType(value: string): value is AttachmentMimeType {
  return (ATTACHMENT_MIME_TYPES as readonly string[]).includes(value);
}

/**
 * Stores bill and receipt files encrypted (MASTER_REQUIREMENTS §18). Each file is sealed with
 * AES-256-GCM under the attachment key (kept inside the encrypted database), bound to its own id
 * so files cannot be swapped, and written to the app's private storage under a random name.
 */
export class AttachmentService {
  constructor(
    private readonly db: SqlDriver,
    private readonly files: FileStore,
    private readonly now: () => number = () => Date.now(),
  ) {}

  private aad(id: string): Bytes {
    return utf8(`pfm-attachment/v1/${id}`);
  }

  private async key(): Promise<CryptoKey> {
    const raw = fromBase64(await new SecurityRepository(this.db).getAttachmentKey());
    try {
      return await importAesKey(raw);
    } finally {
      wipe(raw);
    }
  }

  async store(data: Bytes, mimeType: string): Promise<AttachmentRecord> {
    if (!isAttachmentMimeType(mimeType))
      throw new AttachmentError('Attach a photo (JPEG, PNG, WebP) or a PDF.', 'type');
    if (data.length > MAX_ATTACHMENT_BYTES)
      throw new AttachmentError('This file is larger than 15 MB.', 'too-large');

    const id = globalThis.crypto.randomUUID();
    const record: AttachmentRecord = {
      id,
      storageName: `${globalThis.crypto.randomUUID()}.bin`,
      mimeType,
      byteSize: data.length,
      sha256: toHex(await sha256(data)),
      createdAt: new Date(this.now()).toISOString(),
    };
    await this.files.write(record.storageName, await seal(await this.key(), data, this.aad(id)));
    try {
      await this.db.transaction(async (tx) => {
        await new AttachmentRepository(tx).insert(record);
        await new AuditLogRepository(tx).append('attachment.stored', record.createdAt, {
          type: 'attachment',
          id,
        });
      });
    } catch (error) {
      // The record was not saved, so the file must not linger.
      await this.files.delete(record.storageName);
      throw error;
    }
    return record;
  }

  async read(id: string): Promise<{ record: AttachmentRecord; data: Bytes }> {
    const record = await new AttachmentRepository(this.db).get(id);
    if (!record) throw new AttachmentError('This attachment no longer exists.', 'missing');
    const sealed = await this.files.read(record.storageName);
    if (!sealed) throw new AttachmentError('The attachment file is missing.', 'missing');
    let data: Bytes;
    try {
      data = await open(await this.key(), sealed, this.aad(id));
    } catch {
      throw new AttachmentError('The attachment could not be opened. It may be damaged.', 'corrupt');
    }
    if (toHex(await sha256(data)) !== record.sha256) {
      throw new AttachmentError('The attachment could not be opened. It may be damaged.', 'corrupt');
    }
    return { record, data };
  }

  /**
   * Seals restored attachment contents under this phone's attachment key and writes them under a
   * new random name, returned for the restored record. The caller deletes the file if the restore
   * does not commit.
   */
  async writeRestored(id: string, data: Bytes): Promise<string> {
    const storageName = `${globalThis.crypto.randomUUID()}.bin`;
    await this.files.write(storageName, await seal(await this.key(), data, this.aad(id)));
    return storageName;
  }

  async deleteFile(storageName: string): Promise<void> {
    await this.files.delete(storageName);
  }

  async delete(id: string): Promise<void> {
    const record = await new AttachmentRepository(this.db).get(id);
    if (!record) return;
    const now = new Date(this.now()).toISOString();
    await this.db.transaction(async (tx) => {
      await new AttachmentRepository(tx).delete(id);
      await new AuditLogRepository(tx).append('attachment.deleted', now, { type: 'attachment', id });
    });
    await this.files.delete(record.storageName);
  }
}
