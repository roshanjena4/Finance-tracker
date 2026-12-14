import { sha256 } from '@/infrastructure/crypto/kdf';
import { toHex, utf8 } from '@/infrastructure/crypto/bytes';
import { DatabaseError, type SqlDriver } from './driver';
import { readInteger, readString } from './rows';
import type { Migration } from './migrations/types';

export class MigrationError extends DatabaseError {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'MigrationError';
  }
}

export async function migrationChecksum(migration: Migration): Promise<string> {
  return toHex(await sha256(utf8(migration.statements.join('\n;\n'))));
}

function assertOrdered(migrations: readonly Migration[]): void {
  migrations.forEach((m, i) => {
    if (m.version !== i + 1)
      throw new MigrationError(`Migration versions must run 1, 2, 3…; found ${String(m.version)}.`);
  });
}

/**
 * Brings the schema up to date. Each migration runs in its own transaction with its record in
 * schema_migrations, so a failure leaves the database exactly at the previous version.
 * Refuses to run when an applied migration has changed, or when the database is newer than the app.
 */
export async function migrate(driver: SqlDriver, migrations: readonly Migration[]): Promise<number> {
  assertOrdered(migrations);
  await driver.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY CHECK (version >= 1),
    name TEXT NOT NULL,
    checksum TEXT NOT NULL CHECK (length(checksum) = 64),
    applied_at TEXT NOT NULL
  );`);

  const applied = await driver.query('SELECT version, checksum FROM schema_migrations ORDER BY version');
  const latestKnown = migrations.length;
  for (const row of applied) {
    const version = readInteger(row, 'version');
    const migration = migrations[version - 1];
    if (!migration) {
      throw new MigrationError(
        'This data was saved by a newer version of the app. Update the app to open it.',
      );
    }
    if (readString(row, 'checksum') !== (await migrationChecksum(migration))) {
      throw new MigrationError(`Migration ${String(version)} has changed since it was applied.`);
    }
  }

  let current = applied.length;
  for (const migration of migrations.slice(current)) {
    const checksum = await migrationChecksum(migration);
    // PRAGMA foreign_keys has no effect inside a transaction, so it is switched outside it.
    if (migration.rebuildsTables) await driver.exec('PRAGMA foreign_keys = OFF;');
    try {
      await driver.transaction(async (tx) => {
        for (const statement of migration.statements) await tx.run(statement);
        if (migration.rebuildsTables) {
          const violations = await tx.query('PRAGMA foreign_key_check');
          if (violations.length > 0) {
            throw new MigrationError(
              `Migration ${String(migration.version)} would break ${String(violations.length)} references.`,
            );
          }
        }
        await tx.run(
          'INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)',
          [migration.version, migration.name, checksum, new Date().toISOString()],
        );
      });
    } finally {
      if (migration.rebuildsTables) await driver.exec('PRAGMA foreign_keys = ON;');
    }
    current = migration.version;
  }
  return Math.min(current, latestKnown);
}
