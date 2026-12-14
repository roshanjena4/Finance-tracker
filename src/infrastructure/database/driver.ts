/**
 * The only door to SQL. Repositories use it; nothing in components/ or features/ may
 * (enforced by ESLint). Every statement takes bound parameters; values are never spliced into SQL.
 */
export type SqlValue = string | number | null | Uint8Array;
export type SqlRow = Record<string, unknown>;

export interface RunResult {
  changes: number;
  lastInsertId: number | null;
}

export interface SqlExecutor {
  run(sql: string, params?: readonly SqlValue[]): Promise<RunResult>;
  query(sql: string, params?: readonly SqlValue[]): Promise<SqlRow[]>;
}

export interface SqlDriver extends SqlExecutor {
  /** Runs a multi-statement script without parameters (migrations only). */
  exec(script: string): Promise<void>;
  /** Runs `work` atomically: all of it is saved, or none of it is. */
  transaction<T>(work: (tx: SqlExecutor) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  /** True only when the file on disk is encrypted with SQLCipher. */
  readonly encrypted: boolean;
}

export class DatabaseError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'DatabaseError';
  }
}

/** Serialises work so a transaction never interleaves with other statements on one connection. */
export class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    const next = this.tail.then(task, task);
    this.tail = next.catch(() => undefined);
    return next;
  }
}
