import type { SqlExecutor } from '../driver';
import { readInteger, readString } from '../rows';

export interface AttachmentRecord {
  id: string;
  storageName: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
  createdAt: string;
}

export class AttachmentRepository {
  constructor(private readonly db: SqlExecutor) {}

  async insert(record: AttachmentRecord): Promise<void> {
    await this.db.run(
      'INSERT INTO attachments (id, storage_name, mime_type, byte_size, sha256, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [record.id, record.storageName, record.mimeType, record.byteSize, record.sha256, record.createdAt],
    );
  }

  /** Every attachment's file name (for backups and clean-up after a restore). */
  async storageNames(): Promise<{ id: string; storageName: string }[]> {
    return (await this.db.query('SELECT id, storage_name FROM attachments ORDER BY id')).map((r) => ({
      id: readString(r, 'id'),
      storageName: readString(r, 'storage_name'),
    }));
  }

  async get(id: string): Promise<AttachmentRecord | null> {
    const [row] = await this.db.query(
      'SELECT id, storage_name, mime_type, byte_size, sha256, created_at FROM attachments WHERE id = ?',
      [id],
    );
    if (!row) return null;
    return {
      id: readString(row, 'id'),
      storageName: readString(row, 'storage_name'),
      mimeType: readString(row, 'mime_type'),
      byteSize: readInteger(row, 'byte_size'),
      sha256: readString(row, 'sha256'),
      createdAt: readString(row, 'created_at'),
    };
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.db.run('DELETE FROM attachments WHERE id = ?', [id]);
    return result.changes === 1;
  }
}
