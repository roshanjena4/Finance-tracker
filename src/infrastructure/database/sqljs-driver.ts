import type { BindParams, Database, SqlJsStatic } from 'sql.js';
import {
  DatabaseError,
  SerialQueue,
  type RunResult,
  type SqlDriver,
  type SqlExecutor,
  type SqlRow,
  type SqlValue,
} from './driver';

/**
 * In-memory SQLite (sql.js, WebAssembly) for tests and the browser development build.
 * It is NOT encrypted and keeps nothing after reload: `encrypted` is false, and the app shows a
 * development banner whenever it is in use. It is never used on Android.
 */
export class SqlJsDriver implements SqlDriver {
  readonly encrypted = false;
  private readonly queue = new SerialQueue();
  private inTransaction = false;

  private constructor(private readonly db: Database) {}

  static async create(SQL: SqlJsStatic): Promise<SqlJsDriver> {
    const db = new SQL.Database();
    db.run('PRAGMA foreign_keys = ON;');
    return Promise.resolve(new SqlJsDriver(db));
  }

  private bind(params: readonly SqlValue[]): BindParams {
    return params.map((p) => p);
  }

  private runNow(sql: string, params: readonly SqlValue[]): RunResult {
    try {
      this.db.run(sql, this.bind(params));
      const changes = this.db.getRowsModified();
      const idRow = this.db.exec('SELECT last_insert_rowid() AS id')[0]?.values[0]?.[0];
      return { changes, lastInsertId: typeof idRow === 'number' && idRow > 0 ? idRow : null };
    } catch (error) {
      throw new DatabaseError('A database statement failed.', { cause: error });
    }
  }

  private queryNow(sql: string, params: readonly SqlValue[]): SqlRow[] {
    try {
      const stmt = this.db.prepare(sql);
      try {
        stmt.bind(this.bind(params));
        const rows: SqlRow[] = [];
        while (stmt.step()) rows.push(stmt.getAsObject());
        return rows;
      } finally {
        stmt.free();
      }
    } catch (error) {
      throw new DatabaseError('A database query failed.', { cause: error });
    }
  }

  private executor(): SqlExecutor {
    return {
      run: (sql, params = []) => Promise.resolve(this.runNow(sql, params)),
      query: (sql, params = []) => Promise.resolve(this.queryNow(sql, params)),
    };
  }

  run(sql: string, params: readonly SqlValue[] = []): Promise<RunResult> {
    return this.queue.run(() => Promise.resolve(this.runNow(sql, params)));
  }

  query(sql: string, params: readonly SqlValue[] = []): Promise<SqlRow[]> {
    return this.queue.run(() => Promise.resolve(this.queryNow(sql, params)));
  }

  exec(script: string): Promise<void> {
    return this.queue.run(() => {
      try {
        this.db.exec(script);
      } catch (error) {
        throw new DatabaseError('A database script failed.', { cause: error });
      }
      return Promise.resolve();
    });
  }

  transaction<T>(work: (tx: SqlExecutor) => Promise<T>): Promise<T> {
    return this.queue.run(async () => {
      if (this.inTransaction) throw new DatabaseError('Nested transactions are not supported.');
      this.inTransaction = true;
      this.db.run('BEGIN IMMEDIATE;');
      try {
        const result = await work(this.executor());
        this.db.run('COMMIT;');
        return result;
      } catch (error) {
        this.db.run('ROLLBACK;');
        throw error;
      } finally {
        this.inTransaction = false;
      }
    });
  }

  close(): Promise<void> {
    return this.queue.run(() => {
      this.db.close();
      return Promise.resolve();
    });
  }
}
