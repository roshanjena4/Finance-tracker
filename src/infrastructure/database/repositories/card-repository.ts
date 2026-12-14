import { DatabaseError, type SqlExecutor, type SqlRow } from '../driver';
import { readInteger, readNullableInteger, readNullableString, readString } from '../rows';

export interface StatementRecord {
  id: number;
  cardAccountId: number;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  minimumDue: number | null;
  reviewedAt: string | null;
}

export interface EmiPlanRecord {
  id: number;
  cardAccountId: number;
  description: string;
  principal: number;
  months: number;
  annualRateBps: number;
  gstRateBps: number;
  firstStatementDate: string;
  purchaseTransactionId: number | null;
}

export interface EmiInstallmentRecord {
  id: number;
  planId: number;
  number: number;
  statementDate: string;
  principal: number;
  interest: number;
  gst: number;
  chargeTransactionId: number | null;
}

export interface RewardEntryRecord {
  id: number;
  date: string;
  points: number;
  note: string | null;
}

function toStatement(row: SqlRow): StatementRecord {
  return {
    id: readInteger(row, 'id'),
    cardAccountId: readInteger(row, 'card_account_id'),
    periodStart: readString(row, 'period_start'),
    periodEnd: readString(row, 'period_end'),
    dueDate: readString(row, 'due_date'),
    minimumDue: readNullableInteger(row, 'minimum_due_paise'),
    reviewedAt: readNullableString(row, 'reviewed_at'),
  };
}

function toPlan(row: SqlRow): EmiPlanRecord {
  return {
    id: readInteger(row, 'id'),
    cardAccountId: readInteger(row, 'card_account_id'),
    description: readString(row, 'description'),
    principal: readInteger(row, 'principal_paise'),
    months: readInteger(row, 'months'),
    annualRateBps: readInteger(row, 'annual_rate_bps'),
    gstRateBps: readInteger(row, 'gst_rate_bps'),
    firstStatementDate: readString(row, 'first_statement_date'),
    purchaseTransactionId: readNullableInteger(row, 'purchase_transaction_id'),
  };
}

function toInstallment(row: SqlRow): EmiInstallmentRecord {
  return {
    id: readInteger(row, 'id'),
    planId: readInteger(row, 'plan_id'),
    number: readInteger(row, 'number'),
    statementDate: readString(row, 'statement_date'),
    principal: readInteger(row, 'principal_paise'),
    interest: readInteger(row, 'interest_paise'),
    gst: readInteger(row, 'gst_paise'),
    chargeTransactionId: readNullableInteger(row, 'charge_transaction_id'),
  };
}

const STATEMENT_COLUMNS =
  'id, card_account_id, period_start, period_end, due_date, minimum_due_paise, reviewed_at';
const PLAN_COLUMNS =
  'id, card_account_id, description, principal_paise, months, annual_rate_bps, gst_rate_bps, first_statement_date, purchase_transaction_id';
const INSTALLMENT_COLUMNS =
  'i.id, i.plan_id, i.number, i.statement_date, i.principal_paise, i.interest_paise, i.gst_paise, i.charge_transaction_id';

/** Card statements, EMI plans and reward points. Money totals are never stored here. */
export class CardRepository {
  constructor(private readonly db: SqlExecutor) {}

  // Statements

  async statements(cardId: number): Promise<StatementRecord[]> {
    return (
      await this.db.query(
        `SELECT ${STATEMENT_COLUMNS} FROM card_statements WHERE card_account_id = ? ORDER BY period_end DESC`,
        [cardId],
      )
    ).map(toStatement);
  }

  async statement(id: number): Promise<StatementRecord | null> {
    const [row] = await this.db.query(`SELECT ${STATEMENT_COLUMNS} FROM card_statements WHERE id = ?`, [id]);
    return row ? toStatement(row) : null;
  }

  async latestStatement(cardId: number): Promise<StatementRecord | null> {
    const [row] = await this.db.query(
      `SELECT ${STATEMENT_COLUMNS} FROM card_statements WHERE card_account_id = ? ORDER BY period_end DESC LIMIT 1`,
      [cardId],
    );
    return row ? toStatement(row) : null;
  }

  async nextStatement(cardId: number, afterEnd: string): Promise<StatementRecord | null> {
    const [row] = await this.db.query(
      `SELECT ${STATEMENT_COLUMNS} FROM card_statements WHERE card_account_id = ? AND period_end > ? ORDER BY period_end LIMIT 1`,
      [cardId, afterEnd],
    );
    return row ? toStatement(row) : null;
  }

  async insertStatement(input: {
    cardId: number;
    start: string;
    end: string;
    due: string;
    now: string;
  }): Promise<number> {
    const result = await this.db.run(
      'INSERT INTO card_statements (card_account_id, period_start, period_end, due_date, created_at) VALUES (?, ?, ?, ?, ?)',
      [input.cardId, input.start, input.end, input.due, input.now],
    );
    if (result.lastInsertId === null) throw new DatabaseError('The statement was not saved.');
    return result.lastInsertId;
  }

  async markReviewed(id: number, minimumDue: number, now: string): Promise<void> {
    await this.db.run('UPDATE card_statements SET minimum_due_paise = ?, reviewed_at = ? WHERE id = ?', [
      minimumDue,
      now,
      id,
    ]);
  }

  async unreviewedCount(cardId: number): Promise<number> {
    const [row] = await this.db.query(
      'SELECT COUNT(*) AS n FROM card_statements WHERE card_account_id = ? AND reviewed_at IS NULL',
      [cardId],
    );
    return row ? readInteger(row, 'n') : 0;
  }

  /**
   * Money that reduced what the card owes, dated after `after` and up to `upTo` (inclusive):
   * payments to it, refunds and cashback into it. Active transactions only.
   */
  async creditsBetween(cardId: number, after: string, upTo: string): Promise<number> {
    const [row] = await this.db.query(
      `SELECT COALESCE(SUM(amount_paise), 0) AS total FROM transactions
       WHERE status = 'active' AND transaction_date > ? AND transaction_date <= ?
         AND ((type = 'card_payment' AND to_account_id = ?) OR (type IN ('refund', 'cashback') AND account_id = ?))`,
      [after, upTo, cardId, cardId],
    );
    return row ? readInteger(row, 'total') : 0;
  }

  // EMI

  async insertPlan(input: Omit<EmiPlanRecord, 'id'> & { now: string }): Promise<number> {
    const result = await this.db.run(
      `INSERT INTO emi_plans (card_account_id, description, principal_paise, months, annual_rate_bps, gst_rate_bps,
         first_statement_date, purchase_transaction_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.cardAccountId,
        input.description,
        input.principal,
        input.months,
        input.annualRateBps,
        input.gstRateBps,
        input.firstStatementDate,
        input.purchaseTransactionId,
        input.now,
        input.now,
      ],
    );
    if (result.lastInsertId === null) throw new DatabaseError('The EMI plan was not saved.');
    return result.lastInsertId;
  }

  async insertInstallment(input: Omit<EmiInstallmentRecord, 'id' | 'chargeTransactionId'>): Promise<void> {
    await this.db.run(
      `INSERT INTO emi_installments (plan_id, number, statement_date, principal_paise, interest_paise, gst_paise)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [input.planId, input.number, input.statementDate, input.principal, input.interest, input.gst],
    );
  }

  async plans(cardId: number): Promise<EmiPlanRecord[]> {
    return (
      await this.db.query(
        `SELECT ${PLAN_COLUMNS} FROM emi_plans WHERE card_account_id = ? ORDER BY id DESC`,
        [cardId],
      )
    ).map(toPlan);
  }

  async plan(id: number): Promise<EmiPlanRecord | null> {
    const [row] = await this.db.query(`SELECT ${PLAN_COLUMNS} FROM emi_plans WHERE id = ?`, [id]);
    return row ? toPlan(row) : null;
  }

  async installments(planId: number): Promise<EmiInstallmentRecord[]> {
    return (
      await this.db.query(
        `SELECT ${INSTALLMENT_COLUMNS} FROM emi_installments i WHERE i.plan_id = ? ORDER BY i.number`,
        [planId],
      )
    ).map(toInstallment);
  }

  async installmentsOnStatement(
    cardId: number,
    statementDate: string,
  ): Promise<(EmiInstallmentRecord & { planDescription: string })[]> {
    const rows = await this.db.query(
      `SELECT ${INSTALLMENT_COLUMNS}, p.description FROM emi_installments i JOIN emi_plans p ON p.id = i.plan_id
       WHERE p.card_account_id = ? AND i.statement_date = ? ORDER BY p.id, i.number`,
      [cardId, statementDate],
    );
    return rows.map((row) => ({ ...toInstallment(row), planDescription: readString(row, 'description') }));
  }

  /** EMI principal not yet billed as of a date: instalments whose statement is after it. */
  async unbilledEmiPrincipal(cardId: number, asOf: string): Promise<number> {
    const [row] = await this.db.query(
      `SELECT COALESCE(SUM(i.principal_paise), 0) AS total FROM emi_installments i JOIN emi_plans p ON p.id = i.plan_id
       WHERE p.card_account_id = ? AND i.statement_date > ?`,
      [cardId, asOf],
    );
    return row ? readInteger(row, 'total') : 0;
  }

  async setInstallmentCharge(installmentId: number, transactionId: number): Promise<void> {
    await this.db.run('UPDATE emi_installments SET charge_transaction_id = ? WHERE id = ?', [
      transactionId,
      installmentId,
    ]);
  }

  async deletePlan(id: number): Promise<void> {
    await this.db.run('DELETE FROM emi_plans WHERE id = ?', [id]);
  }

  // Rewards

  async insertReward(input: {
    cardId: number;
    date: string;
    points: number;
    note: string | null;
    now: string;
  }): Promise<void> {
    await this.db.run(
      'INSERT INTO card_reward_entries (card_account_id, entry_date, points, note, created_at) VALUES (?, ?, ?, ?, ?)',
      [input.cardId, input.date, input.points, input.note, input.now],
    );
  }

  async rewards(cardId: number): Promise<RewardEntryRecord[]> {
    const rows = await this.db.query(
      'SELECT id, entry_date, points, note FROM card_reward_entries WHERE card_account_id = ? ORDER BY entry_date DESC, id DESC',
      [cardId],
    );
    return rows.map((row) => ({
      id: readInteger(row, 'id'),
      date: readString(row, 'entry_date'),
      points: readInteger(row, 'points'),
      note: readNullableString(row, 'note'),
    }));
  }

  async rewardBalance(cardId: number): Promise<number> {
    const [row] = await this.db.query(
      'SELECT COALESCE(SUM(points), 0) AS total FROM card_reward_entries WHERE card_account_id = ?',
      [cardId],
    );
    return row ? readInteger(row, 'total') : 0;
  }
}
