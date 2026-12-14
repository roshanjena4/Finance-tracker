# DATABASE SCHEMA

## 1. Purpose

This document defines the database architecture, schema, relationships, constraints and data integrity requirements for the Personal Finance Manager application.

The authoritative application requirements are maintained in:
`docs/MASTER_REQUIREMENTS.md`

Do not duplicate business requirements from the master document.

## 2. Database Principles

- Follow the database technology and architecture defined in MASTER_REQUIREMENTS.md.
- Maintain offline-first data storage.
- Enforce database encryption as specified in the master requirements.
- Use appropriate primary keys and foreign keys.
- Enforce data integrity through database constraints.
- Use appropriate indexes for frequently queried data.
- Avoid unnecessary duplication of data.
- Store monetary values using accurate numeric representations. Never use floating-point arithmetic for financial calculations.
- Store dates and timestamps consistently.
- Support reliable database transactions and rollback.
- Never store sensitive information in plaintext when encryption is required.

## 3. Schema Documentation

For every database table, document:

- Table name
- Purpose
- Column name
- Data type
- Primary key
- Foreign key
- Nullable / NOT NULL
- Default value
- Unique constraints
- Check constraints
- Indexes
- Relationships

## 4. Relationship Documentation

Document relationships between tables, including:

- One-to-one
- One-to-many
- Many-to-many

Clearly identify foreign keys and deletion/update behavior.

## 5. Database Migration Strategy

- Maintain version-controlled database migrations.
- Never modify an already released migration in a way that breaks existing user databases.
- Support sequential schema upgrades.
- Preserve existing user data during upgrades.
- Provide rollback or recovery strategies where feasible.
- Test migrations against existing database versions.

## 6. Data Integrity and Financial Accuracy

- Prevent invalid financial amounts.
- Prevent duplicate transaction records where business rules require uniqueness.
- Ensure related records remain consistent.
- Handle deleted, archived and modified records according to master requirements.
- Preserve historical financial records where required.

## 7. Implementation Status

Maintain a clear status for every table and relationship:

- Planned
- Designed
- Implemented
- Tested

Update this document whenever the database schema changes.

## 8. Source of Truth

If any conflict occurs:
1. MASTER_REQUIREMENTS.md defines the intended business requirements.
2. This document defines the approved database structure.
3. Actual implementation must satisfy both.

Never introduce an undocumented schema change without reviewing its impact.

---

# Approved schema

Engine: SQLite with SQLCipher 4 (AES-256) on Android, through `@capacitor-community/sqlite` 8.1.1. Opened only in the plugin's `secret` mode with the app-generated key (see [SECURITY_ARCHITECTURE.md](SECURITY_ARCHITECTURE.md)). `PRAGMA foreign_keys = ON` on every connection.

Conventions:
- **Timestamps:** ISO-8601 UTC text (`2026-12-14T06:30:00.000Z`), unless stated otherwise.
- **Lockout instants:** epoch milliseconds as INTEGER.
- **Money:** INTEGER paise. No table in this migration stores money.
- **Booleans:** INTEGER 0/1 with a CHECK.
- **Single-row tables:** enforced with `id INTEGER PRIMARY KEY CHECK (id = 1)`.

Source: `src/infrastructure/database/migrations/`. Runner: `src/infrastructure/database/migrator.ts`.

## Migration log

| Version | Name | Phase | Status |
| --- | --- | --- | --- |
| 1 | security-foundation | 2 | Implemented, tested (sql.js); on-device SQLCipher not yet verified |

Migration rules, as implemented:
- Every migration runs in a transaction together with its `schema_migrations` row, so a failed upgrade leaves the previous version intact (tested).
- A SHA-256 checksum of each applied migration is stored. If an applied migration has changed, the app refuses to open the data (tested).
- If the database holds a version newer than the app knows, the app refuses to open it rather than risk damage (tested).

## schema_migrations

Created by the runner before any migration. Status: **Implemented, tested.**

| Column | Type | PK | FK | Null | Default | Constraints |
| --- | --- | --- | --- | --- | --- | --- |
| version | INTEGER | yes | | NOT NULL | | CHECK ≥ 1 |
| name | TEXT | | | NOT NULL | | |
| checksum | TEXT | | | NOT NULL | | CHECK length = 64 (hex SHA-256) |
| applied_at | TEXT | | | NOT NULL | | |

## app_settings

Key-value settings stored inside the encrypted database. `WITHOUT ROWID`. Status: **Implemented, tested.**

| Column | Type | PK | Null | Constraints |
| --- | --- | --- | --- | --- |
| key | TEXT | yes | NOT NULL | length 1–100 |
| value | TEXT | | NOT NULL | length ≤ 10,000 |
| updated_at | TEXT | | NOT NULL | |

## security_settings

The single row holding the PIN verifier, lockout state and data keys. Status: **Implemented, tested.**

| Column | Type | Null | Default | Constraints / notes |
| --- | --- | --- | --- | --- |
| id | INTEGER PK | NOT NULL | | CHECK id = 1 |
| pin_hash | TEXT | NOT NULL | | base64 PBKDF2-SHA256 output (32 bytes); never the PIN |
| pin_salt | TEXT | NOT NULL | | base64, 16 random bytes |
| pin_kdf | TEXT | NOT NULL | | CHECK IN ('PBKDF2-SHA256') |
| pin_kdf_iterations | INTEGER | NOT NULL | | CHECK ≥ 1; 600,000 in production |
| failed_attempts | INTEGER | NOT NULL | 0 | CHECK ≥ 0 |
| locked_until | INTEGER | NULL | | epoch ms; CHECK ≥ 0 |
| last_failure_at | INTEGER | NULL | | epoch ms; CHECK ≥ 0 |
| attachment_key | TEXT | NOT NULL | | base64 AES-256 key for attachment files |
| database_key | TEXT | NOT NULL | | hex SQLCipher passphrase (64 chars); kept so a new recovery key can be issued |
| pin_changed_at | TEXT | NOT NULL | | |
| created_at | TEXT | NOT NULL | | |
| updated_at | TEXT | NOT NULL | | |

## recovery_configuration

The single row recording the recovery key's status. The key itself is never stored. Status: **Implemented, tested.**

| Column | Type | Null | Constraints / notes |
| --- | --- | --- | --- |
| id | INTEGER PK | NOT NULL | CHECK id = 1 |
| escrow_version | INTEGER | NOT NULL | CHECK ≥ 1; format of the key escrow file |
| created_at | TEXT | NOT NULL | |
| confirmed_at | TEXT | NULL | NULL until the person confirms they saved the key; setup is incomplete while NULL |

## attachments

Metadata for encrypted bill and receipt files. The bytes live in the app's private storage, as `secure/<random-uuid>.bin`. Status: **Implemented, tested.**

| Column | Type | Null | Constraints / notes |
| --- | --- | --- | --- |
| id | TEXT PK | NOT NULL | UUID, CHECK length = 36; also bound into the encryption (AAD) |
| storage_name | TEXT | NOT NULL | UNIQUE; random, unrelated to id |
| mime_type | TEXT | NOT NULL | length 1–100; the service accepts image/jpeg, image/png, image/webp, application/pdf |
| byte_size | INTEGER | NOT NULL | CHECK ≥ 0; the service caps it at 15 MB |
| sha256 | TEXT | NOT NULL | hex SHA-256 of the plaintext, checked on read; CHECK length = 64 |
| created_at | TEXT | NOT NULL | |

Relationships: none yet. Owners (`transaction_attachments` and asset or gold bill links) arrive with Phases 4 and 6. Each will be a link table with `ON DELETE` rules decided then; an attachment is deleted only through `AttachmentService`, which removes the file too.

## audit_logs

Append-only security and data events. Status: **Implemented, tested.**

| Column | Type | Null | Constraints / notes |
| --- | --- | --- | --- |
| id | INTEGER PK AUTOINCREMENT | NOT NULL | |
| occurred_at | TEXT | NOT NULL | |
| event_type | TEXT | NOT NULL | length 1–64, e.g. `security.pin_changed` |
| entity_type | TEXT | NULL | length 1–64 |
| entity_id | TEXT | NULL | length 1–64 |
| details | TEXT | NULL | CHECK json_valid; never PINs, keys or amounts |

Indexes: `idx_audit_logs_occurred_at (occurred_at)`, `idx_audit_logs_event_type (event_type, occurred_at)`.

Phase 3 will extend auditing to financial changes (create, edit, reverse) under the accounting design.

## Planned tables

The tables listed in MASTER_REQUIREMENTS §17 not shown above are **Planned**. They are designed and documented here in the phase that builds them, starting with the ledger in Phase 3.
