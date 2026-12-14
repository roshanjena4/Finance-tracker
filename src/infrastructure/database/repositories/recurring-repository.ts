import type { Frequency } from '@/domain/recurring/schedule';
import type { SqlExecutor, SqlRow } from '../driver';
import { DatabaseError } from '../driver';
import { readInteger, readNullableInteger, readNullableString, readString } from '../rows';

export type RecurringType = 'income' | 'expense' | 'transfer' | 'card_payment';

export interface RecurringRuleRecord {
  id: number;
  name: string;
  type: RecurringType;
  amount: number;
  accountId: number;
  toAccountId: number | null;
  categoryId: number | null;
  paymentMethodId: number;
  description: string | null;
  merchant: string | null;
  notes: string | null;
  frequency: Frequency;
  every: number;
  startDate: string;
  endDate: string | null;
  nextIndex: number;
  isEnabled: boolean;
}

export interface RecurringRuleFields {
  name: string;
  type: RecurringType;
  amount: number;
  accountId: number;
  toAccountId: number | null;
  categoryId: number | null;
  paymentMethodId: number;
  description: string | null;
  merchant: string | null;
  notes: string | null;
  frequency: Frequency;
  every: number;
  startDate: string;
  endDate: string | null;
}

export type PendingStatus = 'pending' | 'confirmed' | 'skipped';

export interface PendingRecord {
  id: number;
  ruleId: number;
  dueDate: string;
  status: PendingStatus;
  transactionId: number | null;
}

const TYPES: readonly RecurringType[] = ['income', 'expense', 'transfer', 'card_payment'];
const FREQS: readonly Frequency[] = ['daily', 'weekly', 'monthly', 'yearly'];
const STATUSES: readonly PendingStatus[] = ['pending', 'confirmed', 'skipped'];

function pick<T extends string>(values: readonly T[], value: string, what: string): T {
  const found = values.find((v) => v === value);
  if (!found) throw new DatabaseError(`Unexpected ${what}.`);
  return found;
}

function toRule(row: SqlRow): RecurringRuleRecord {
  return {
    id: readInteger(row, 'id'),
    name: readString(row, 'name'),
    type: pick(TYPES, readString(row, 'type'), 'recurring type'),
    amount: readInteger(row, 'amount_paise'),
    accountId: readInteger(row, 'account_id'),
    toAccountId: readNullableInteger(row, 'to_account_id'),
    categoryId: readNullableInteger(row, 'category_id'),
    paymentMethodId: readInteger(row, 'payment_method_id'),
    description: readNullableString(row, 'description'),
    merchant: readNullableString(row, 'merchant'),
    notes: readNullableString(row, 'notes'),
    frequency: pick(FREQS, readString(row, 'frequency'), 'frequency'),
    every: readInteger(row, 'every'),
    startDate: readString(row, 'start_date'),
    endDate: readNullableString(row, 'end_date'),
    nextIndex: readInteger(row, 'next_index'),
    isEnabled: readInteger(row, 'is_enabled') === 1,
  };
}

function toPending(row: SqlRow): PendingRecord {
  return {
    id: readInteger(row, 'id'),
    ruleId: readInteger(row, 'rule_id'),
    dueDate: readString(row, 'due_date'),
    status: pick(STATUSES, readString(row, 'status'), 'pending status'),
    transactionId: readNullableInteger(row, 'transaction_id'),
  };
}

const RULE_COLUMNS = `id, name, type, amount_paise, account_id, to_account_id, category_id, payment_method_id,
  description, merchant, notes, frequency, every, start_date, end_date, next_index, is_enabled`;
const PENDING_COLUMNS = 'id, rule_id, due_date, status, transaction_id';

function fieldValues(f: RecurringRuleFields) {
  return [
    f.name,
    f.type,
    f.amount,
    f.accountId,
    f.toAccountId,
    f.categoryId,
    f.paymentMethodId,
    f.description,
    f.merchant,
    f.notes,
    f.frequency,
    f.every,
    f.startDate,
    f.endDate,
  ];
}

export class RecurringRepository {
  constructor(private readonly db: SqlExecutor) {}

  async rules(): Promise<RecurringRuleRecord[]> {
    return (
      await this.db.query(
        `SELECT ${RULE_COLUMNS} FROM recurring_rules ORDER BY is_enabled DESC, name COLLATE NOCASE, id`,
      )
    ).map(toRule);
  }

  async rule(id: number): Promise<RecurringRuleRecord | null> {
    const [row] = await this.db.query(`SELECT ${RULE_COLUMNS} FROM recurring_rules WHERE id = ?`, [id]);
    return row ? toRule(row) : null;
  }

  async insertRule(fields: RecurringRuleFields, now: string): Promise<number> {
    const result = await this.db.run(
      `INSERT INTO recurring_rules (name, type, amount_paise, account_id, to_account_id, category_id,
         payment_method_id, description, merchant, notes, frequency, every, start_date, end_date,
         next_index, is_enabled, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`,
      [...fieldValues(fields), now, now],
    );
    if (result.lastInsertId === null) throw new DatabaseError('The recurring rule was not saved.');
    return result.lastInsertId;
  }

  async updateRule(id: number, fields: RecurringRuleFields, nextIndex: number, now: string): Promise<void> {
    await this.db.run(
      `UPDATE recurring_rules SET name = ?, type = ?, amount_paise = ?, account_id = ?, to_account_id = ?,
         category_id = ?, payment_method_id = ?, description = ?, merchant = ?, notes = ?, frequency = ?,
         every = ?, start_date = ?, end_date = ?, next_index = ?, updated_at = ?
       WHERE id = ?`,
      [...fieldValues(fields), nextIndex, now, id],
    );
  }

  async setEnabled(id: number, enabled: boolean, now: string): Promise<void> {
    await this.db.run('UPDATE recurring_rules SET is_enabled = ?, updated_at = ? WHERE id = ?', [
      enabled ? 1 : 0,
      now,
      id,
    ]);
  }

  async setNextIndex(id: number, nextIndex: number): Promise<void> {
    await this.db.run('UPDATE recurring_rules SET next_index = ? WHERE id = ?', [nextIndex, id]);
  }

  async deleteRule(id: number): Promise<void> {
    await this.db.run('DELETE FROM recurring_rules WHERE id = ?', [id]);
  }

  /** Inserts an occurrence unless that rule already has one on that date. True if inserted. */
  async insertPending(ruleId: number, dueDate: string, now: string): Promise<boolean> {
    const result = await this.db.run(
      `INSERT INTO pending_recurring_transactions (rule_id, due_date, status, created_at)
       VALUES (?, ?, 'pending', ?) ON CONFLICT (rule_id, due_date) DO NOTHING`,
      [ruleId, dueDate, now],
    );
    return result.changes > 0;
  }

  async pending(id: number): Promise<PendingRecord | null> {
    const [row] = await this.db.query(
      `SELECT ${PENDING_COLUMNS} FROM pending_recurring_transactions WHERE id = ?`,
      [id],
    );
    return row ? toPending(row) : null;
  }

  async pendingList(): Promise<PendingRecord[]> {
    return (
      await this.db.query(
        `SELECT ${PENDING_COLUMNS} FROM pending_recurring_transactions WHERE status = 'pending'
         ORDER BY due_date, id`,
      )
    ).map(toPending);
  }

  async pendingCount(): Promise<number> {
    const [row] = await this.db.query(
      "SELECT COUNT(*) AS n FROM pending_recurring_transactions WHERE status = 'pending'",
    );
    return row ? readInteger(row, 'n') : 0;
  }

  async history(ruleId: number, limit = 24): Promise<PendingRecord[]> {
    return (
      await this.db.query(
        `SELECT ${PENDING_COLUMNS} FROM pending_recurring_transactions WHERE rule_id = ?
         ORDER BY due_date DESC, id DESC LIMIT ?`,
        [ruleId, limit],
      )
    ).map(toPending);
  }

  /** Marks one pending occurrence resolved; false if it was no longer pending. */
  async resolve(id: number, status: 'confirmed' | 'skipped', transactionId: number | null, now: string) {
    const result = await this.db.run(
      `UPDATE pending_recurring_transactions SET status = ?, transaction_id = ?, resolved_at = ?
       WHERE id = ? AND status = 'pending'`,
      [status, transactionId, now, id],
    );
    return result.changes > 0;
  }

  async skipPendingBefore(date: string, now: string): Promise<number> {
    return (
      await this.db.run(
        `UPDATE pending_recurring_transactions SET status = 'skipped', resolved_at = ?
         WHERE status = 'pending' AND due_date < ?`,
        [now, date],
      )
    ).changes;
  }

  async deletePendingForRule(ruleId: number): Promise<number> {
    return (
      await this.db.run(
        "DELETE FROM pending_recurring_transactions WHERE rule_id = ? AND status = 'pending'",
        [ruleId],
      )
    ).changes;
  }

  async countForCategory(categoryId: number): Promise<number> {
    const [row] = await this.db.query('SELECT COUNT(*) AS n FROM recurring_rules WHERE category_id = ?', [
      categoryId,
    ]);
    return row ? readInteger(row, 'n') : 0;
  }

  async reassignCategory(fromId: number, toId: number, now: string): Promise<void> {
    await this.db.run('UPDATE recurring_rules SET category_id = ?, updated_at = ? WHERE category_id = ?', [
      toId,
      now,
      fromId,
    ]);
  }
}
