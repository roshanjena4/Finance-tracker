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
