export interface Migration {
  /** Strictly increasing from 1. Never renumber or edit a released migration; add a new one. */
  version: number;
  name: string;
  /** One SQL statement per entry, applied in order inside one transaction. */
  statements: readonly string[];
  /**
   * For table rebuilds (SQLite cannot alter constraints in place). Foreign keys are switched off
   * around the migration's transaction, as SQLite's documented rebuild procedure requires, and
   * PRAGMA foreign_key_check must return nothing before the transaction commits.
   */
  rebuildsTables?: boolean;
}
