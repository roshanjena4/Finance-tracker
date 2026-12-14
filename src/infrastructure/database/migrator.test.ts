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
