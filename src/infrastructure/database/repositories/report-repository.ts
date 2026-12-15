import type { SqlExecutor } from '../driver';
import { readInteger } from '../rows';

/** Expense amounts as the person bears them (same rule as budgets, ACCOUNTING_CONVENTIONS §4d). */
const SPENT = `CASE
  WHEN t.type = 'refund' THEN -t.amount_paise
  WHEN t.type = 'shared_expense' THEN t.amount_paise - COALESCE(
    (SELECT SUM(p.share_paise) FROM transaction_participants p WHERE p.transaction_id = t.id), 0)
  ELSE t.amount_paise
END`;

export type SpendingGroup = 'account' | 'method';

const GROUP_COLUMN: Record<SpendingGroup, string> = {
  account: 't.account_id',
  method: 't.payment_method_id',
};

/** Read-only grouped figures for analytics and reports. Every figure is derived from transactions. */
export class ReportRepository {
  constructor(private readonly db: SqlExecutor) {}

  /** Income per income category (salary, interest, dividends, cashback…). Realised gains have no category. */
  async incomeByCategory(from: string, to: string): Promise<Map<number, number>> {
    const rows = await this.db.query(
      `SELECT t.category_id AS id, SUM(t.amount_paise) AS total
       FROM transactions t JOIN categories c ON c.id = t.category_id
       WHERE t.status = 'active' AND c.kind = 'income' AND t.transaction_date BETWEEN ? AND ?
       GROUP BY t.category_id`,
      [from, to],
    );
    return new Map(rows.map((r) => [readInteger(r, 'id'), readInteger(r, 'total')]));
  }

  /** Spending grouped by the account (or card) or the payment method used. */
  async spendingBy(group: SpendingGroup, from: string, to: string): Promise<Map<number, number>> {
    const column = GROUP_COLUMN[group];
    const rows = await this.db.query(
      `SELECT ${column} AS id, SUM(${SPENT}) AS total
       FROM transactions t JOIN categories c ON c.id = t.category_id
       WHERE t.status = 'active' AND c.kind = 'expense' AND ${column} IS NOT NULL
         AND t.transaction_date BETWEEN ? AND ?
       GROUP BY ${column}`,
      [from, to],
    );
    return new Map(rows.map((r) => [readInteger(r, 'id'), readInteger(r, 'total')]));
  }

  /** Card bill payments made in a period (refunds and cashback credited to the card are not included). */
  async cardCredits(cardId: number, from: string, to: string): Promise<{ payments: number; count: number }> {
    const [row] = await this.db.query(
      `SELECT COALESCE(SUM(amount_paise), 0) AS total, COUNT(*) AS n FROM transactions
       WHERE status = 'active' AND type = 'card_payment' AND to_account_id = ? AND transaction_date BETWEEN ? AND ?`,
      [cardId, from, to],
    );
    return { payments: row ? readInteger(row, 'total') : 0, count: row ? readInteger(row, 'n') : 0 };
  }

  /** Amounts of an investment's events in a period, by action. */
  async investmentActions(investmentId: number, from: string, to: string): Promise<Map<string, number>> {
    const rows = await this.db.query(
      `SELECT investment_action AS action, SUM(amount_paise) AS total FROM transactions
       WHERE status = 'active' AND investment_id = ? AND transaction_date BETWEEN ? AND ?
       GROUP BY investment_action`,
      [investmentId, from, to],
    );
    return new Map(rows.map((r) => [String(r.action), readInteger(r, 'total')]));
  }

  /** Realised gains or losses entered on sales in a period. */
  async realizedGains(from: string, to: string): Promise<number> {
    const [row] = await this.db.query(
      `SELECT COALESCE(SUM(realized_gain_paise), 0) AS total FROM transactions
       WHERE status = 'active' AND investment_action = 'sell' AND transaction_date BETWEEN ? AND ?`,
      [from, to],
    );
    return row ? readInteger(row, 'total') : 0;
  }
}
