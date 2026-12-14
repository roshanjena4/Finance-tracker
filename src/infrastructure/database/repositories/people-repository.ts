import { DatabaseError, type SqlExecutor } from '../driver';
import { readInteger, readString } from '../rows';

export interface PersonRecord {
  id: number;
  name: string;
  receivableLedgerAccountId: number;
}

export class PeopleRepository {
  constructor(private readonly db: SqlExecutor) {}

  async findByName(name: string): Promise<PersonRecord | null> {
    const [row] = await this.db.query(
      'SELECT id, name, receivable_ledger_account_id FROM people WHERE lower(trim(name)) = lower(trim(?))',
      [name],
    );
    return row
      ? {
          id: readInteger(row, 'id'),
          name: readString(row, 'name'),
          receivableLedgerAccountId: readInteger(row, 'receivable_ledger_account_id'),
        }
      : null;
  }

  async insert(name: string, receivableLedgerAccountId: number, now: string): Promise<number> {
    const result = await this.db.run(
      'INSERT INTO people (name, receivable_ledger_account_id, created_at, updated_at) VALUES (?, ?, ?, ?)',
      [name, receivableLedgerAccountId, now, now],
    );
    if (result.lastInsertId === null) throw new DatabaseError('The person was not saved.');
    return result.lastInsertId;
  }

  async list(): Promise<PersonRecord[]> {
    return (
      await this.db.query('SELECT id, name, receivable_ledger_account_id FROM people ORDER BY lower(name)')
    ).map((row) => ({
      id: readInteger(row, 'id'),
      name: readString(row, 'name'),
      receivableLedgerAccountId: readInteger(row, 'receivable_ledger_account_id'),
    }));
  }
}
