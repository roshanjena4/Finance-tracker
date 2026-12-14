import dayjs from 'dayjs';
import {
  BACKUP_EXTENSION,
  BackupFormatError,
  openBackup,
  readBackupHeader,
  writeBackup,
  type BackupHeader,
  type BackupPayload,
} from '@/infrastructure/backup/backup-file';
import { DecryptionError } from '@/infrastructure/crypto/aead';
import { fromBase64, fromHex, toBase64, wipe, type Bytes } from '@/infrastructure/crypto/bytes';
import { isKeyEscrow, openKeyEscrow, type KeyEscrow } from '@/infrastructure/crypto/key-escrow';
import { parseRecoveryKey } from '@/infrastructure/crypto/recovery-key';
import type { SqlDriver, SqlExecutor } from '@/infrastructure/database/driver';
import { MIGRATIONS } from '@/infrastructure/database/migrations';
import { AttachmentRepository } from '@/infrastructure/database/repositories/attachment-repository';
import { AuditLogRepository } from '@/infrastructure/database/repositories/audit-log-repository';
import {
  BackupRepository,
  type BackupHistoryRecord,
  type BackupKind,
} from '@/infrastructure/database/repositories/backup-repository';
import { SecurityRepository } from '@/infrastructure/database/repositories/security-repository';
import type { FileStore } from '@/infrastructure/storage/file-store';
import { AttachmentService } from './attachment-service';
import { ESCROW_FILE } from './security-service';

export type { BackupHistoryRecord } from '@/infrastructure/database/repositories/backup-repository';

/** The safety copy made before every restore, kept in the app's private, encrypted storage. */
export const SAFETY_COPY_FILE = 'safety-copy.pfmbackup';

export class BackupError extends Error {
  constructor(
    message: string,
    readonly reason:
      | 'not-a-backup'
      | 'unsupported-format'
      | 'newer-version'
      | 'corrupt'
      | 'needs-recovery-key'
      | 'wrong-recovery-key'
      | 'other-phone'
      | 'restore-failed'
      | 'no-safety-copy',
  ) {
    super(message);
    this.name = 'BackupError';
  }
}

export interface BackupSummary {
  createdAt: string;
  schemaVersion: number;
  transactions: number;
  accounts: number;
  attachments: number;
}

export interface MadeBackup {
  name: string;
  data: Bytes;
  summary: BackupSummary;
}

const CURRENT_SCHEMA = MIGRATIONS.length;

/**
 * Manual encrypted backups and restore (MASTER_REQUIREMENTS §19; product decisions of
 * 14 December 2026: the recovery key unlocks backups on another phone; a restore replaces all
 * data in one step, after an automatic safety copy; files leave through the share sheet).
 *
 * A backup holds every data table and every attachment's contents. It never holds this phone's
 * PIN verifier, keys, recovery record, audit log or backup history, so a restore keeps the PIN and
 * recovery key in use on this phone.
 */
export class BackupService {
  private readonly attachments: AttachmentService;

  constructor(
    private readonly db: SqlDriver,
    private readonly files: FileStore,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.attachments = new AttachmentService(db, files, now);
  }

  private iso(): string {
    return new Date(this.now()).toISOString();
  }

  private async databaseKey(): Promise<Bytes> {
    return fromHex(await new SecurityRepository(this.db).getDatabaseKey());
  }

  private async escrow(): Promise<KeyEscrow | null> {
    const bytes = await this.files.read(ESCROW_FILE);
    if (!bytes) return null;
    try {
      const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
      return isKeyEscrow(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  private async build(): Promise<{ data: Bytes; summary: BackupSummary }> {
    const repo = new BackupRepository(this.db);
    const tables = await repo.dump();
    const filesOut: Record<string, string> = {};
    for (const { id } of await new AttachmentRepository(this.db).storageNames()) {
      filesOut[id] = toBase64((await this.attachments.read(id)).data);
    }
    const counts = await repo.counts();
    const createdAt = this.iso();
    const payload: BackupPayload = { tables, files: filesOut, summary: counts };
    const key = await this.databaseKey();
    try {
      const data = await writeBackup({
        databaseKey: key,
        escrow: await this.escrow(),
        createdAt,
        schemaVersion: CURRENT_SCHEMA,
        payload,
      });
      return { data, summary: { createdAt, schemaVersion: CURRENT_SCHEMA, ...counts } };
    } finally {
      wipe(key);
    }
  }

  /** Makes an encrypted backup of everything. Nothing is written until the person shares it. */
  async create(): Promise<MadeBackup> {
    const { data, summary } = await this.build();
    const name = `finance-backup-${dayjs(summary.createdAt).format('YYYY-MM-DD-HHmm')}.${BACKUP_EXTENSION}`;
    return { name, data, summary };
  }

  /** Records a backup in the history once it has been handed over. */
  async recordBackup(made: MadeBackup): Promise<void> {
    const now = this.iso();
    await this.db.transaction(async (tx) => {
      await this.history(tx, 'backup', 'completed', made, null);
      await new AuditLogRepository(tx).append('backup.created', now, undefined, {
        transactions: made.summary.transactions,
        attachments: made.summary.attachments,
      });
    });
  }

  private async history(
    tx: SqlExecutor,
    kind: BackupKind,
    status: 'completed' | 'failed',
    made: { name?: string; data?: Bytes; summary?: BackupSummary } | null,
    detail: string | null,
  ): Promise<void> {
    await new BackupRepository(tx).addHistory({
      kind,
      status,
      fileName: made?.name ?? null,
      backupCreatedAt: made?.summary?.createdAt ?? null,
      schemaVersion: made?.summary?.schemaVersion ?? null,
      sizeBytes: made?.data?.length ?? null,
      transactionCount: made?.summary?.transactions ?? null,
      attachmentCount: made?.summary?.attachments ?? null,
      detail,
      createdAt: this.iso(),
    });
  }

  /**
   * Opens a backup file: with this phone's key first, then (for a backup from another phone or an
   * earlier install) with the recovery key through the backup's key escrow.
   */
  private async open(
    input: Uint8Array,
    recoveryKey?: string,
  ): Promise<{ header: BackupHeader; payload: BackupPayload }> {
    // A copy backed by a plain ArrayBuffer, whatever the caller passed.
    const file: Bytes = Uint8Array.from(input);
    let header: BackupHeader;
    try {
      header = readBackupHeader(file).header;
    } catch (error) {
      if (error instanceof BackupFormatError) throw new BackupError(error.message, error.reason);
      throw error;
    }
    if (header.schemaVersion > CURRENT_SCHEMA)
      throw new BackupError(
        'This backup was made by a newer version of the app. Update the app first.',
        'newer-version',
      );

    const attempt = async (key: Bytes) => {
      try {
        return await openBackup(file, key);
      } finally {
        wipe(key);
      }
    };
    try {
      return await attempt(await this.databaseKey());
    } catch (error) {
      if (error instanceof BackupFormatError) throw new BackupError(error.message, error.reason);
      if (!(error instanceof DecryptionError)) throw error;
    }
    if (!header.escrow)
      throw new BackupError(
        'This backup was made on another phone and cannot be opened here.',
        'other-phone',
      );
    if (recoveryKey === undefined)
      throw new BackupError(
        'This backup was made on another phone or an earlier install. Enter its recovery key.',
        'needs-recovery-key',
      );
    const parsed = parseRecoveryKey(recoveryKey);
    if (!parsed)
      throw new BackupError(
        'That recovery key is not complete. It has 32 letters and digits.',
        'wrong-recovery-key',
      );
    let backupKey: Bytes;
    try {
      backupKey = await openKeyEscrow(header.escrow, parsed);
    } catch {
      throw new BackupError(
        'That recovery key does not open this backup. It needs the key in use when the backup was made.',
        'wrong-recovery-key',
      );
    } finally {
      wipe(parsed);
    }
    try {
      return await attempt(backupKey);
    } catch (error) {
      if (error instanceof BackupFormatError || error instanceof DecryptionError)
        throw new BackupError('The backup file is damaged.', 'corrupt');
      throw error;
    }
  }

  /** Validates a backup and says what it holds, without changing anything (§19: validate before restoring). */
  async inspect(file: Uint8Array, recoveryKey?: string): Promise<BackupSummary> {
    const { header, payload } = await this.open(file, recoveryKey);
    return { createdAt: header.createdAt, schemaVersion: header.schemaVersion, ...payload.summary };
  }

  /**
   * Replaces all data on this phone with the backup's contents, in one transaction. A safety copy
   * of the current data is made first. If anything fails, nothing changes and the newly written
   * attachment files are removed.
   */
  async restore(
    file: Uint8Array,
    recoveryKey?: string,
    options: { safetyCopy?: boolean; kind?: 'restore' | 'undo_restore' } = {},
  ): Promise<BackupSummary> {
    const kind = options.kind ?? 'restore';
    const { header, payload } = await this.open(file, recoveryKey);
    const summary: BackupSummary = {
      createdAt: header.createdAt,
      schemaVersion: header.schemaVersion,
      ...payload.summary,
    };

    if (options.safetyCopy !== false) {
      const safety = await this.build();
      await this.files.write(SAFETY_COPY_FILE, safety.data);
      await this.db.transaction((tx) =>
        this.history(tx, 'safety_copy', 'completed', { name: SAFETY_COPY_FILE, ...safety }, null),
      );
    }

    const oldFiles = await new AttachmentRepository(this.db).storageNames();
    const written: string[] = [];
    try {
      // Seal each restored attachment under this phone's key, under a new name.
      const tables = { ...payload.tables };
      const att = tables.attachments;
      if (att) {
        const idCol = att.columns.indexOf('id');
        const nameCol = att.columns.indexOf('storage_name');
        if (idCol < 0 || nameCol < 0) throw new BackupError('The backup file is damaged.', 'corrupt');
        const rows = [];
        for (const row of att.rows) {
          const id = row[idCol];
          const content = typeof id === 'string' ? payload.files[id] : undefined;
          if (typeof id !== 'string' || content === undefined)
            throw new BackupError('The backup is missing an attachment.', 'corrupt');
          const storageName = await this.attachments.writeRestored(id, fromBase64(content));
          written.push(storageName);
          const copy = [...row];
          copy[nameCol] = storageName;
          rows.push(copy);
        }
        tables.attachments = { columns: att.columns, rows };
      }
      await this.db.transaction(async (tx) => {
        await new BackupRepository(tx).replaceAll(tables);
        await this.history(tx, kind, 'completed', { summary }, null);
        await new AuditLogRepository(tx).append('backup.restored', this.iso(), undefined, {
          transactions: summary.transactions,
          attachments: summary.attachments,
        });
      });
    } catch (error) {
      for (const name of written) await this.attachments.deleteFile(name).catch(() => undefined);
      const reason = error instanceof Error && error.message ? error.message.slice(0, 200) : 'Unknown error';
      await this.db
        .transaction(async (tx) => {
          await this.history(tx, kind, 'failed', { summary }, reason);
          await new AuditLogRepository(tx).append('backup.restore_failed', this.iso());
        })
        .catch(() => undefined);
      if (error instanceof BackupError) throw error;
      throw new BackupError(
        `Nothing was changed: the backup could not be restored. ${reason}`,
        'restore-failed',
      );
    }
    // The old data is gone; its attachment files can go too.
    for (const { storageName } of oldFiles)
      await this.attachments.deleteFile(storageName).catch(() => undefined);
    return summary;
  }

  async hasSafetyCopy(): Promise<boolean> {
    return this.files.exists(SAFETY_COPY_FILE);
  }

  /** Puts back the data as it was just before the last restore. */
  async undoLastRestore(): Promise<BackupSummary> {
    const file = await this.files.read(SAFETY_COPY_FILE);
    if (!file) throw new BackupError('There is no safety copy to go back to.', 'no-safety-copy');
    const summary = await this.restore(file, undefined, { safetyCopy: false, kind: 'undo_restore' });
    await this.files.delete(SAFETY_COPY_FILE);
    return summary;
  }

  async historyList(): Promise<BackupHistoryRecord[]> {
    return new BackupRepository(this.db).history();
  }
}
