import type { Migration } from './types';

/**
 * Phase 9: backup and restore history (MASTER_REQUIREMENTS §19). One row per backup made, restore
 * attempted and safety copy kept on this phone. This table belongs to the phone: it is never put
 * into a backup and never replaced by a restore. `detail` holds only non-sensitive text such as a
 * failure reason; never amounts or names.
 */
export const migration0007: Migration = {
  version: 7,
  name: 'backup-history',
  statements: [
    `CREATE TABLE backup_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL CHECK (kind IN ('backup', 'restore', 'safety_copy', 'undo_restore')),
      status TEXT NOT NULL CHECK (status IN ('completed', 'failed')),
      file_name TEXT NULL CHECK (file_name IS NULL OR length(file_name) <= 120),
      backup_created_at TEXT NULL,
      schema_version INTEGER NULL,
      size_bytes INTEGER NULL CHECK (size_bytes IS NULL OR size_bytes >= 0),
      transaction_count INTEGER NULL CHECK (transaction_count IS NULL OR transaction_count >= 0),
      attachment_count INTEGER NULL CHECK (attachment_count IS NULL OR attachment_count >= 0),
      detail TEXT NULL CHECK (detail IS NULL OR length(detail) <= 200),
      created_at TEXT NOT NULL
    )`,
    'CREATE INDEX ix_backup_history_created ON backup_history (created_at DESC, id DESC)',
  ],
};
