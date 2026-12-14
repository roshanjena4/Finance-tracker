import type { BackupTable, SqlCell } from '@/infrastructure/backup/backup-file';
import { fromBase64, toBase64 } from '@/infrastructure/crypto/bytes';
import { DatabaseError, type SqlExecutor, type SqlValue } from '../driver';
import { readInteger, readNullableInteger, readNullableString, readString } from '../rows';

/**
 * Tables that belong to this phone, never to the data: the schema record, the PIN verifier and
 * keys, the recovery key record, the security audit log and the backup history. They are left out
 * of every backup and never touched by a restore, so a restore keeps this phone's PIN and recovery
 * key.
 */
export const DEVICE_TABLES: readonly string[] = [
  'schema_migrations',
  'security_settings',
  'recovery_configuration',
  'audit_logs',
  'backup_history',
];

/** Ledger accounts every database must have (seeded by migrations). */
const REQUIRED_LEDGER_CODES = [
  'equity:opening-balances',
  'income:general',
  'expense:general',
  'income:investment',
  'income:investment-gains',
];

export type BackupKind = 'backup' | 'restore' | 'safety_copy' | 'undo_restore';

export interface BackupHistoryRecord {
  id: number;
  kind: BackupKind;
  status: 'completed' | 'failed';
  fileName: string | null;
  backupCreatedAt: string | null;
  schemaVersion: number | null;
  sizeBytes: number | null;
  transactionCount: number | null;
  attachmentCount: number | null;
  detail: string | null;
  createdAt: string;
}

const quote = (name: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new DatabaseError('Unexpected table or column name.');
  return `"${name}"`;
};

function toCell(value: unknown): SqlCell {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number') return value;
  if (value instanceof Uint8Array) return { b64: toBase64(value) };
  throw new DatabaseError('Unexpected value type.');
}

function fromCell(cell: SqlCell): SqlValue {
  if (cell === null || typeof cell === 'string' || typeof cell === 'number') return cell;
  if (typeof cell === 'object' && typeof cell.b64 === 'string') return fromBase64(cell.b64);
  throw new DatabaseError('The backup holds a value of an unknown type.');
}

/** Reads every data table out, and replaces them all in one verified step. */
export class BackupRepository {
  constructor(private readonly db: SqlExecutor) {}

  /** The data tables, in name order. */
  async dataTables(): Promise<string[]> {
    const rows = await this.db.query(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    );
    return rows.map((r) => readString(r, 'name')).filter((n) => !DEVICE_TABLES.includes(n));
  }

  async columns(table: string): Promise<string[]> {
    return (await this.db.query(`PRAGMA table_info(${quote(table)})`)).map((r) => readString(r, 'name'));
  }

  async dump(): Promise<Record<string, BackupTable>> {
    const out: Record<string, BackupTable> = {};
    for (const table of await this.dataTables()) {
      const columns = await this.columns(table);
      const rows = await this.db.query(
        `SELECT ${columns.map(quote).join(', ')} FROM ${quote(table)} ORDER BY 1`,
      );
      out[table] = { columns, rows: rows.map((r) => columns.map((c) => toCell(r[c]))) };
    }
    return out;
  }

  /**
   * Replaces every data table with the backup's rows. Must run inside the caller's transaction:
   * if any step or check fails, the transaction rolls back and nothing on this phone changes,
   * the triggers included (SQLite schema changes are transactional).
   *
   * The ledger's protective triggers forbid deleting or inserting posted entries, which a restore
   * must do; they are dropped for the duration and recreated from their stored SQL. Foreign keys
   * are checked at commit. Before commit, the ledger is checked the way the triggers would: every
   * posted entry has two or more lines and balances, and the whole book sums to zero.
   */
  async replaceAll(tables: Record<string, BackupTable>): Promise<void> {
    await this.db.run('PRAGMA defer_foreign_keys = ON');
    const triggers = await this.db.query(
      "SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND sql IS NOT NULL ORDER BY name",
    );
    for (const t of triggers) await this.db.run(`DROP TRIGGER ${quote(readString(t, 'name'))}`);

    const current = await this.dataTables();
    await this.deleteAll(current);
    for (const table of current) {
      const backup = tables[table];
      if (!backup) continue;
      const have = new Set(await this.columns(table));
      const keep = backup.columns.map((c, i) => [c, i] as const).filter(([c]) => have.has(c));
      if (keep.length === 0) continue;
      const sql = `INSERT INTO ${quote(table)} (${keep.map(([c]) => quote(c)).join(', ')}) VALUES (${keep.map(() => '?').join(', ')})`;
      for (const row of backup.rows) {
        if (!Array.isArray(row) || row.length !== backup.columns.length)
          throw new DatabaseError('The backup holds a damaged row.');
        await this.db.run(
          sql,
          keep.map(([, i]) => fromCell(row[i] ?? null)),
        );
      }
    }

    for (const t of triggers) await this.db.run(readString(t, 'sql'));
    await this.verify();
  }

  /**
   * Empties the tables. ON DELETE RESTRICT is checked at once even with foreign keys deferred, so
   * tables are emptied children first, and a table that refers to itself (a refund to its expense,
   * a reversal to its entry, a subcategory to its category) from its leaves up.
   */
  private async deleteAll(tables: string[]): Promise<void> {
    const parents = new Map<string, { parent: string; from: string; to: string }[]>();
    for (const table of tables) {
      parents.set(
        table,
        (await this.db.query(`PRAGMA foreign_key_list(${quote(table)})`)).map((r) => ({
          parent: readString(r, 'table'),
          from: readString(r, 'from'),
          to: readNullableString(r, 'to') ?? 'id',
        })),
      );
    }
    const remaining = new Set(tables);
    while (remaining.size > 0) {
      // A table can be emptied once no other remaining table refers to it.
      const ready = [...remaining].filter(
        (t) =>
          ![...remaining].some(
            (other) => other !== t && (parents.get(other) ?? []).some((f) => f.parent === t),
          ),
      );
      if (ready.length === 0) throw new DatabaseError('The tables refer to each other in a loop.');
      for (const table of ready) {
        const self = (parents.get(table) ?? []).filter((f) => f.parent === table);
        for (let guard = 0; guard < 100; guard += 1) {
          const [left] = await this.db.query(`SELECT COUNT(*) AS n FROM ${quote(table)}`);
          if (!left || readInteger(left, 'n') === 0) break;
          if (self.length === 0) {
            await this.db.run(`DELETE FROM ${quote(table)}`);
            continue;
          }
          // Rows nothing else in the table points to.
          const notReferenced = self
            .map(
              (f) =>
                `${quote(f.to)} NOT IN (SELECT ${quote(f.from)} FROM ${quote(table)} WHERE ${quote(f.from)} IS NOT NULL)`,
            )
            .join(' AND ');
          await this.db.run(`DELETE FROM ${quote(table)} WHERE ${notReferenced}`);
        }
        remaining.delete(table);
      }
    }
  }

  /** Throws if the restored data breaks a rule the database normally enforces. */
  async verify(): Promise<void> {
    const unbalanced = await this.db.query(
      `SELECT e.id FROM journal_entries e LEFT JOIN journal_lines l ON l.entry_id = e.id
       WHERE e.status = 'posted' GROUP BY e.id HAVING COUNT(l.id) < 2 OR COALESCE(SUM(l.amount_paise), 0) <> 0 LIMIT 1`,
    );
    if (unbalanced.length > 0) throw new DatabaseError('The backup holds an unbalanced ledger entry.');
    const [trial] = await this.db.query(
      `SELECT COALESCE(SUM(l.amount_paise), 0) AS total FROM journal_lines l
       JOIN journal_entries e ON e.id = l.entry_id WHERE e.status = 'posted'`,
    );
    if (trial && readInteger(trial, 'total') !== 0)
      throw new DatabaseError('The backup’s ledger does not balance.');
    const codes = new Set(
      (await this.db.query('SELECT code FROM ledger_accounts')).map((r) => readString(r, 'code')),
    );
    if (REQUIRED_LEDGER_CODES.some((c) => !codes.has(c)))
      throw new DatabaseError('The backup is missing required ledger accounts.');
    if ((await this.db.query('PRAGMA foreign_key_check')).length > 0)
      throw new DatabaseError('The backup holds records that point to missing records.');
    const [check] = await this.db.query('PRAGMA quick_check');
    if (check && Object.values(check)[0] !== 'ok')
      throw new DatabaseError('The database check failed after restoring.');
  }

  async counts(): Promise<{ transactions: number; accounts: number; attachments: number }> {
    const count = async (sql: string) => {
      const [r] = await this.db.query(sql);
      return r ? readInteger(r, 'n') : 0;
    };
    return {
      transactions: await count("SELECT COUNT(*) AS n FROM transactions WHERE status = 'active'"),
      accounts: await count('SELECT COUNT(*) AS n FROM accounts'),
      attachments: await count('SELECT COUNT(*) AS n FROM attachments'),
    };
  }

  // History

  async addHistory(entry: Omit<BackupHistoryRecord, 'id'>): Promise<number> {
    const result = await this.db.run(
      `INSERT INTO backup_history (kind, status, file_name, backup_created_at, schema_version, size_bytes,
         transaction_count, attachment_count, detail, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.kind,
        entry.status,
        entry.fileName,
        entry.backupCreatedAt,
        entry.schemaVersion,
        entry.sizeBytes,
        entry.transactionCount,
        entry.attachmentCount,
        entry.detail,
        entry.createdAt,
      ],
    );
    if (result.lastInsertId === null) throw new DatabaseError('The history entry was not saved.');
    return result.lastInsertId;
  }

  async history(limit = 50): Promise<BackupHistoryRecord[]> {
    const rows = await this.db.query(
      `SELECT id, kind, status, file_name, backup_created_at, schema_version, size_bytes, transaction_count,
         attachment_count, detail, created_at FROM backup_history ORDER BY created_at DESC, id DESC LIMIT ?`,
      [limit],
    );
    const kinds: readonly BackupKind[] = ['backup', 'restore', 'safety_copy', 'undo_restore'];
    return rows.map((r) => {
      const kind = kinds.find((k) => k === readString(r, 'kind'));
      const status = readString(r, 'status');
      if (!kind || (status !== 'completed' && status !== 'failed'))
        throw new DatabaseError('Unexpected history row.');
      return {
        id: readInteger(r, 'id'),
        kind,
        status,
        fileName: readNullableString(r, 'file_name'),
        backupCreatedAt: readNullableString(r, 'backup_created_at'),
        schemaVersion: readNullableInteger(r, 'schema_version'),
        sizeBytes: readNullableInteger(r, 'size_bytes'),
        transactionCount: readNullableInteger(r, 'transaction_count'),
        attachmentCount: readNullableInteger(r, 'attachment_count'),
        detail: readNullableString(r, 'detail'),
        createdAt: readString(r, 'created_at'),
      };
    });
  }
}
