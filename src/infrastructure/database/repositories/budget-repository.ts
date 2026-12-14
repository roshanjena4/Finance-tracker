import type { SqlExecutor, SqlRow } from '../driver';
import { DatabaseError } from '../driver';
import { readInteger, readNullableInteger, readNullableString, readString } from '../rows';

export interface BudgetRecord {
  id: number;
  month: string;
  /** NULL for the overall monthly budget. */
  categoryId: number | null;
  amount: number;
  warningPercent: number;
  warnedAt: string | null;
  exceededAt: string | null;
}

function toRecord(row: SqlRow): BudgetRecord {
  return {
    id: readInteger(row, 'id'),
    month: readString(row, 'month'),
    categoryId: readNullableInteger(row, 'category_id'),
    amount: readInteger(row, 'amount_paise'),
    warningPercent: readInteger(row, 'warning_percent'),
    warnedAt: readNullableString(row, 'warned_at'),
    exceededAt: readNullableString(row, 'exceeded_at'),
  };
}

const COLUMNS = 'id, month, category_id, amount_paise, warning_percent, warned_at, exceeded_at';

export class BudgetRepository {
  constructor(private readonly db: SqlExecutor) {}

  async forMonth(month: string): Promise<BudgetRecord[]> {
    return (
      await this.db.query(
        `SELECT ${COLUMNS} FROM budgets WHERE month = ? ORDER BY category_id IS NOT NULL, id`,
        [month],
      )
    ).map(toRecord);
  }

  /** Months that have at least one budget, newest first. */
  async months(): Promise<string[]> {
    return (await this.db.query('SELECT DISTINCT month FROM budgets ORDER BY month DESC')).map((r) =>
      readString(r, 'month'),
    );
  }

  async insert(input: {
    month: string;
    categoryId: number | null;
    amount: number;
    warningPercent: number;
    now: string;
  }): Promise<number> {
    const result = await this.db.run(
      `INSERT INTO budgets (month, category_id, amount_paise, warning_percent, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [input.month, input.categoryId, input.amount, input.warningPercent, input.now, input.now],
    );
    if (result.lastInsertId === null) throw new DatabaseError('The budget was not saved.');
    return result.lastInsertId;
  }

  /** Changing the amount or warning level lets its notifications fire again. */
  async update(id: number, input: { amount: number; warningPercent: number; now: string }): Promise<void> {
    await this.db.run(
      `UPDATE budgets SET amount_paise = ?, warning_percent = ?, warned_at = NULL, exceeded_at = NULL,
       updated_at = ? WHERE id = ?`,
      [input.amount, input.warningPercent, input.now, id],
    );
  }

  async delete(id: number): Promise<void> {
    await this.db.run('DELETE FROM budgets WHERE id = ?', [id]);
  }

  async deleteForCategory(categoryId: number): Promise<number> {
    return (await this.db.run('DELETE FROM budgets WHERE category_id = ?', [categoryId])).changes;
  }

  async countForCategory(categoryId: number): Promise<number> {
    const [row] = await this.db.query('SELECT COUNT(*) AS n FROM budgets WHERE category_id = ?', [
      categoryId,
    ]);
    return row ? readInteger(row, 'n') : 0;
  }

  async markNotified(id: number, level: 'warning' | 'exceeded', now: string): Promise<void> {
    const column = level === 'warning' ? 'warned_at' : 'exceeded_at';
    await this.db.run(`UPDATE budgets SET ${column} = ? WHERE id = ?`, [now, id]);
  }

  /**
   * What was spent in each expense category between two dates (MASTER_REQUIREMENTS §9): expenses
   * paid from any account or card, card charges, the person's own share of a shared bill, and
   * investment charges filed under an expense category; refunds subtract in the month they arrive.
   * Deleted transactions do not count. Pending recurring entries are not transactions, so they
   * never count.
   */
  async spendingByCategory(from: string, to: string): Promise<Map<number, number>> {
    const rows = await this.db.query(
      `SELECT t.category_id AS category_id,
         SUM(CASE
           WHEN t.type = 'refund' THEN -t.amount_paise
           WHEN t.type = 'shared_expense' THEN t.amount_paise - COALESCE(
             (SELECT SUM(p.share_paise) FROM transaction_participants p WHERE p.transaction_id = t.id), 0)
           ELSE t.amount_paise
         END) AS spent
       FROM transactions t JOIN categories c ON c.id = t.category_id
       WHERE t.status = 'active' AND c.kind = 'expense' AND t.transaction_date BETWEEN ? AND ?
       GROUP BY t.category_id`,
      [from, to],
    );
    return new Map(rows.map((r) => [readInteger(r, 'category_id'), readInteger(r, 'spent')]));
  }
}
