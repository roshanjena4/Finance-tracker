import initSqlJs from 'sql.js';
import type { SqlDriver } from './driver';
import { MIGRATIONS } from './migrations';
import type { Migration } from './migrations/types';
import { MigrationError, migrate } from './migrator';
import { SqlJsDriver } from './sqljs-driver';

async function freshDriver(): Promise<SqlDriver> {
  return SqlJsDriver.create(await initSqlJs());
}

const tableNames = async (db: SqlDriver) =>
  (await db.query("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")).map((r) => r.name);

describe('migrate', () => {
  it('creates the schema and records each version', async () => {
    const db = await freshDriver();
    expect(await migrate(db, MIGRATIONS)).toBe(MIGRATIONS.length);
    expect(await tableNames(db)).toEqual(
      expect.arrayContaining([
        'app_settings',
        'attachments',
        'audit_logs',
        'recovery_configuration',
        'schema_migrations',
        'security_settings',
      ]),
    );
    const [row] = await db.query('SELECT version, name FROM schema_migrations');
    expect(row).toEqual({ version: 1, name: 'security-foundation' });
  });

  it('is safe to run again', async () => {
    const db = await freshDriver();
    await migrate(db, MIGRATIONS);
    await migrate(db, MIGRATIONS);
    expect(await db.query('SELECT version FROM schema_migrations')).toHaveLength(MIGRATIONS.length);
  });

  it('enforces foreign keys and check constraints', async () => {
    const db = await freshDriver();
    await migrate(db, MIGRATIONS);
    expect(await db.query('PRAGMA foreign_keys')).toEqual([{ foreign_keys: 1 }]);
    await expect(
      db.run(
        "INSERT INTO security_settings (id, pin_hash, pin_salt, pin_kdf, pin_kdf_iterations, attachment_key, database_key, pin_changed_at, created_at, updated_at) VALUES (2, 'h', 's', 'PBKDF2-SHA256', 1, 'k', 'x', 'n', 'n', 'n')",
      ),
    ).rejects.toThrow();
  });

  it('leaves the database at the previous version when a migration fails', async () => {
    const db = await freshDriver();
    const broken: Migration = {
      version: MIGRATIONS.length + 1,
      name: 'broken',
      statements: ['CREATE TABLE ok_table (id INTEGER)', 'NOT VALID SQL'],
    };
    await expect(migrate(db, [...MIGRATIONS, broken])).rejects.toThrow();
    expect(await db.query('SELECT version FROM schema_migrations')).toHaveLength(MIGRATIONS.length);
    expect(await tableNames(db)).not.toContain('ok_table');
  });

  it('refuses a migration that changed after it was applied', async () => {
    const db = await freshDriver();
    await migrate(db, MIGRATIONS);
    const [first] = MIGRATIONS;
    if (!first) throw new Error('no migrations');
    const edited: Migration = { ...first, statements: [...first.statements, 'SELECT 1'] };
    await expect(migrate(db, [edited])).rejects.toBeInstanceOf(MigrationError);
  });

  it('refuses data saved by a newer app version', async () => {
    const db = await freshDriver();
    const later: Migration = {
      version: MIGRATIONS.length + 1,
      name: 'later',
      statements: ['CREATE TABLE later (id INTEGER)'],
    };
    await migrate(db, [...MIGRATIONS, later]);
    await expect(migrate(db, MIGRATIONS)).rejects.toThrow('newer version of the app');
  });
});

describe('migration 4 (table rebuild)', () => {
  it('keeps every account, transaction and payment method, and every reference', async () => {
    // Build a version 3 database with data, then upgrade it.
    const db = await freshDriver();
    await migrate(db, MIGRATIONS.slice(0, 3));
    const now = '2026-12-01T00:00:00.000Z';
    await db.run(
      "INSERT INTO ledger_accounts (code, name, type, subtype, created_at, updated_at) VALUES ('asset:x', 'X', 'asset', 'bank', ?, ?)",
      [now, now],
    );
    await db.run(
      "INSERT INTO accounts (ledger_account_id, kind, name, bank_name, account_type, opening_balance_paise, opening_date, created_at, updated_at) VALUES (4, 'bank', 'Example SBI', 'SBI', 'savings', 0, '2026-12-01', ?, ?)",
      [now, now],
    );
    await db.run("UPDATE payment_methods SET default_account_id = 1 WHERE name = 'Google Pay'");
    await db.run(
      "INSERT INTO journal_entries (entry_date, kind, created_at) VALUES ('2026-12-02', 'expense', ?)",
      [now],
    );
    await db.run(
      'INSERT INTO journal_lines (entry_id, line_no, ledger_account_id, amount_paise) VALUES (1, 1, 3, 500), (1, 2, 4, -500)',
    );
    await db.run("UPDATE journal_entries SET status = 'posted', posted_at = ? WHERE id = 1", [now]);
    await db.run(
      "INSERT INTO transactions (type, journal_entry_id, transaction_date, amount_paise, account_id, category_id, payment_method_id, merchant, created_at, updated_at) VALUES ('expense', 1, '2026-12-02', 500, 1, 3, 2, 'Example Kitchen', ?, ?)",
      [now, now],
    );

    await migrate(db, MIGRATIONS);

    expect(await db.query('SELECT name, kind FROM accounts')).toEqual([
      { name: 'Example SBI', kind: 'bank' },
    ]);
    expect(
      await db.query("SELECT default_account_id FROM payment_methods WHERE name = 'Google Pay'"),
    ).toEqual([{ default_account_id: 1 }]);
    expect(await db.query('SELECT merchant, charge_kind FROM transactions')).toEqual([
      { merchant: 'Example Kitchen', charge_kind: null },
    ]);
    expect(await db.query('PRAGMA foreign_key_check')).toEqual([]);
    expect(await db.query('PRAGMA foreign_keys')).toEqual([{ foreign_keys: 1 }]);
    // The recreated category trigger still guards categories that transactions use.
    await expect(db.run("UPDATE categories SET kind = 'income' WHERE id = 3")).rejects.toThrow();
    // Card fields are enforced together.
    await expect(
      db.run(
        "INSERT INTO accounts (ledger_account_id, kind, name, account_type, opening_balance_paise, opening_date, created_at, updated_at) VALUES (1, 'credit_card', 'Card', 'credit_card', 0, '2026-12-01', 'n', 'n')",
      ),
    ).rejects.toThrow();
  });
});
