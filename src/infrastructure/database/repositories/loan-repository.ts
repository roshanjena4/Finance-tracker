import type { SqlExecutor, SqlRow } from '../driver';
import { DatabaseError } from '../driver';
import { readInteger, readNullableInteger, readNullableString, readString } from '../rows';

export interface LoanRecord {
  id: number;
  lender: string;
  description: string | null;
  ledgerAccountId: number;
  borrowedOn: string;
  interestRateBps: number | null;
  dueDate: string | null;
  notes: string | null;
  status: 'active' | 'closed';
  closedOn: string | null;
}

export interface LoanDetails {
  lender: string;
  description: string | null;
  interestRateBps: number | null;
  dueDate: string | null;
  notes: string | null;
}

function toRecord(row: SqlRow): LoanRecord {
  const status = readString(row, 'status');
  if (status !== 'active' && status !== 'closed') throw new DatabaseError('Unexpected loan status.');
  return {
    id: readInteger(row, 'id'),
    lender: readString(row, 'lender'),
    description: readNullableString(row, 'description'),
    ledgerAccountId: readInteger(row, 'ledger_account_id'),
    borrowedOn: readString(row, 'borrowed_on'),
    interestRateBps: readNullableInteger(row, 'interest_rate_bps'),
    dueDate: readNullableString(row, 'due_date'),
    notes: readNullableString(row, 'notes'),
    status,
    closedOn: readNullableString(row, 'closed_on'),
  };
}

const COLUMNS =
  'id, lender, description, ledger_account_id, borrowed_on, interest_rate_bps, due_date, notes, status, closed_on';

export class LoanRepository {
  constructor(private readonly db: SqlExecutor) {}

  async list(): Promise<LoanRecord[]> {
    return (
      await this.db.query(`SELECT ${COLUMNS} FROM loans ORDER BY status, borrowed_on DESC, id DESC`)
    ).map(toRecord);
  }

  async get(id: number): Promise<LoanRecord | null> {
    const [row] = await this.db.query(`SELECT ${COLUMNS} FROM loans WHERE id = ?`, [id]);
    return row ? toRecord(row) : null;
  }

  async insert(
    input: LoanDetails & { ledgerAccountId: number; borrowedOn: string; now: string },
  ): Promise<number> {
    const result = await this.db.run(
      `INSERT INTO loans (lender, description, ledger_account_id, borrowed_on, interest_rate_bps, due_date, notes,
         status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
      [
        input.lender,
        input.description,
        input.ledgerAccountId,
        input.borrowedOn,
        input.interestRateBps,
        input.dueDate,
        input.notes,
        input.now,
        input.now,
      ],
    );
    if (result.lastInsertId === null) throw new DatabaseError('The loan was not saved.');
    return result.lastInsertId;
  }

  async updateDetails(id: number, d: LoanDetails, now: string): Promise<void> {
    await this.db.run(
      `UPDATE loans SET lender = ?, description = ?, interest_rate_bps = ?, due_date = ?, notes = ?, updated_at = ?
       WHERE id = ?`,
      [d.lender, d.description, d.interestRateBps, d.dueDate, d.notes, now, id],
    );
  }

  async setStatus(
    id: number,
    status: 'active' | 'closed',
    closedOn: string | null,
    now: string,
  ): Promise<void> {
    await this.db.run('UPDATE loans SET status = ?, closed_on = ?, updated_at = ? WHERE id = ?', [
      status,
      closedOn,
      now,
      id,
    ]);
  }

  /** Borrowed, repaid and interest paid so far (active events only). */
  async totals(id: number): Promise<{ borrowed: number; repaid: number; interest: number }> {
    const [row] = await this.db.query(
      `SELECT
         COALESCE(SUM(CASE WHEN loan_action = 'borrow' THEN amount_paise ELSE 0 END), 0) AS borrowed,
         COALESCE(SUM(CASE WHEN loan_action = 'repay' THEN amount_paise ELSE 0 END), 0) AS repaid,
         COALESCE(SUM(CASE WHEN loan_action = 'interest' THEN amount_paise ELSE 0 END), 0) AS interest
       FROM transactions WHERE loan_id = ? AND status = 'active'`,
      [id],
    );
    return {
      borrowed: row ? readInteger(row, 'borrowed') : 0,
      repaid: row ? readInteger(row, 'repaid') : 0,
      interest: row ? readInteger(row, 'interest') : 0,
    };
  }

  async lastEventDate(id: number): Promise<string | null> {
    const [row] = await this.db.query(
      "SELECT MAX(transaction_date) AS d FROM transactions WHERE loan_id = ? AND status = 'active'",
      [id],
    );
    return row ? readNullableString(row, 'd') : null;
  }

  async hasRepaymentOnOrAfter(id: number, date: string, exceptId: number): Promise<boolean> {
    const [row] = await this.db.query(
      `SELECT COUNT(*) AS n FROM transactions WHERE loan_id = ? AND status = 'active' AND id <> ?
       AND loan_action = 'repay' AND transaction_date >= ?`,
      [id, exceptId, date],
    );
    return row ? readInteger(row, 'n') > 0 : false;
  }
}
