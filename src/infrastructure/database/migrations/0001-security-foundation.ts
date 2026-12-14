import type { Migration } from './types';

/**
 * Phase 2: settings, security (PIN verifier and lockout), recovery configuration, encrypted
 * attachment metadata and the audit log. Documented in docs/DATABASE_SCHEMA.md.
 * Timestamps are ISO-8601 UTC text; lockout instants are epoch milliseconds.
 */
export const migration0001: Migration = {
  version: 1,
  name: 'security-foundation',
  statements: [
    `CREATE TABLE app_settings (
      key TEXT PRIMARY KEY NOT NULL CHECK (length(key) BETWEEN 1 AND 100),
      value TEXT NOT NULL CHECK (length(value) <= 10000),
      updated_at TEXT NOT NULL
    ) WITHOUT ROWID`,
    `CREATE TABLE security_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      pin_hash TEXT NOT NULL CHECK (length(pin_hash) > 0),
      pin_salt TEXT NOT NULL CHECK (length(pin_salt) > 0),
      pin_kdf TEXT NOT NULL CHECK (pin_kdf IN ('PBKDF2-SHA256')),
      pin_kdf_iterations INTEGER NOT NULL CHECK (pin_kdf_iterations >= 1),
      failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
      locked_until INTEGER NULL CHECK (locked_until IS NULL OR locked_until >= 0),
      last_failure_at INTEGER NULL CHECK (last_failure_at IS NULL OR last_failure_at >= 0),
      attachment_key TEXT NOT NULL CHECK (length(attachment_key) > 0),
      database_key TEXT NOT NULL CHECK (length(database_key) = 64),
      pin_changed_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE recovery_configuration (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      escrow_version INTEGER NOT NULL CHECK (escrow_version >= 1),
      created_at TEXT NOT NULL,
      confirmed_at TEXT NULL
    )`,
    `CREATE TABLE attachments (
      id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
      storage_name TEXT NOT NULL UNIQUE CHECK (length(storage_name) BETWEEN 1 AND 100),
      mime_type TEXT NOT NULL CHECK (length(mime_type) BETWEEN 1 AND 100),
      byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
      sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      occurred_at TEXT NOT NULL,
      event_type TEXT NOT NULL CHECK (length(event_type) BETWEEN 1 AND 64),
      entity_type TEXT NULL CHECK (entity_type IS NULL OR length(entity_type) BETWEEN 1 AND 64),
      entity_id TEXT NULL CHECK (entity_id IS NULL OR length(entity_id) BETWEEN 1 AND 64),
      details TEXT NULL CHECK (details IS NULL OR json_valid(details))
    )`,
    `CREATE INDEX idx_audit_logs_occurred_at ON audit_logs (occurred_at)`,
    `CREATE INDEX idx_audit_logs_event_type ON audit_logs (event_type, occurred_at)`,
  ],
};
