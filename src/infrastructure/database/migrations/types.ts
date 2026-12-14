export interface Migration {
  /** Strictly increasing from 1. Never renumber or edit a released migration; add a new one. */
  version: number;
  name: string;
  /** One SQL statement per entry, applied in order inside one transaction. */
  statements: readonly string[];
}
