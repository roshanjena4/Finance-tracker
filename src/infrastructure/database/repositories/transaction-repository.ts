import {
  INVESTMENT_ACTIONS,
  INVESTMENT_TYPES,
  type InvestmentAction,
  type InvestmentType,
} from '@/domain/investments/types';
import { CHARGE_KINDS, type ChargeKind, type TransactionType } from '@/domain/transactions/types';
import { DatabaseError, type SqlExecutor, type SqlRow, type SqlValue } from '../driver';
import { readInteger, readNullableInteger, readNullableString, readString } from '../rows';

export interface TransactionRecord {
  id: number;
  type: TransactionType;
  status: 'active' | 'deleted';
  journalEntryId: number;
  date: string;
  amount: number;
  /** Null only for investment events that move no account (opening, from salary, interest credited). */
  accountId: number | null;
  accountName: string | null;
  toAccountId: number | null;
  toAccountName: string | null;
  categoryId: number | null;
  categoryName: string | null;
  categoryParentName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  paymentMethodId: number | null;
  paymentMethodName: string | null;
  refundOfId: number | null;
  chargeKind: ChargeKind | null;
  /** The kind of the main account (a card for purchases on a card); null when there is none. */
  accountKind: 'bank' | 'cash' | 'credit_card' | null;
  investmentId: number | null;
  investmentName: string | null;
  investmentType: InvestmentType | null;
  investmentAction: InvestmentAction | null;
  unitsMilli: number | null;
  realizedGain: number | null;
  personId: number | null;
  personName: string | null;
  /** For loan events: the loan, what happened, and who lent the money. */
  loanId: number | null;
  loanAction: LoanAction | null;
  loanLender: string | null;
  description: string | null;
  merchant: string | null;
  notes: string | null;
  attachmentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionWrite {
  type: TransactionType;
  journalEntryId: number;
  date: string;
  amount: number;
  accountId: number;
  toAccountId: number | null;
  categoryId: number | null;
  paymentMethodId: number;
  refundOfId: number | null;
  chargeKind: ChargeKind | null;
  description: string | null;
  merchant: string | null;
  notes: string | null;
}

export interface TransactionFilter {
  from?: string;
  to?: string;
  /** Matches the category and its subcategories. */
  categoryId?: number;
  /** Matches either side of a transfer. */
  accountId?: number;
  paymentMethodId?: number;
  /** One loan's events. */
  loanId?: number;
  /** Only transactions under an income or an expense category: what the month's totals count. */
  categoryKind?: 'income' | 'expense';
  sort?: TransactionSort;
  type?: TransactionType;
  /** Searches description, merchant, notes, category and account names. */
  search?: string;
}

export type LoanAction = 'borrow' | 'repay' | 'interest';
export type TransactionSort = 'newest' | 'oldest' | 'largest' | 'smallest';

const ORDER: Record<TransactionSort, string> = {
  newest: 't.transaction_date DESC, t.id DESC',
  oldest: 't.transaction_date ASC, t.id ASC',
  largest: 't.amount_paise DESC, t.transaction_date DESC, t.id DESC',
  smallest: 't.amount_paise ASC, t.transaction_date DESC, t.id DESC',
};
const LOAN_ACTIONS: readonly LoanAction[] = ['borrow', 'repay', 'interest'];

const TYPES: readonly TransactionType[] = [
  'income',
  'expense',
  'transfer',
  'refund',
  'shared_expense',
  'card_payment',
  'card_charge',
  'cashback',
  'investment',
  'settlement',
  'loan',
];

const SELECT = `
  SELECT t.id, t.type, t.status, t.journal_entry_id, t.transaction_date, t.amount_paise, t.account_id, a.name AS account_name,
         a.kind AS account_kind, t.charge_kind,
         t.to_account_id, ta.name AS to_account_name, t.category_id, c.name AS category_name, pc.name AS category_parent_name,
         c.icon AS category_icon, c.color AS category_color, t.payment_method_id, pm.name AS payment_method_name,
         t.refund_of_transaction_id, t.description, t.merchant, t.notes, t.created_at, t.updated_at,
         t.investment_id, i.name AS investment_name, i.type AS investment_type, t.investment_action, t.units_milli,
         t.realized_gain_paise, t.person_id, pe.name AS person_name, t.loan_id, t.loan_action, lo.lender AS loan_lender,
         (SELECT COUNT(*) FROM transaction_attachments x WHERE x.transaction_id = t.id) AS attachment_count
  FROM transactions t
  LEFT JOIN accounts a ON a.id = t.account_id
  LEFT JOIN investments i ON i.id = t.investment_id
  LEFT JOIN people pe ON pe.id = t.person_id
  LEFT JOIN loans lo ON lo.id = t.loan_id
  LEFT JOIN accounts ta ON ta.id = t.to_account_id
  LEFT JOIN categories c ON c.id = t.category_id
  LEFT JOIN categories pc ON pc.id = c.parent_id
  LEFT JOIN payment_methods pm ON pm.id = t.payment_method_id`;

function toRecord(row: SqlRow): TransactionRecord {
  const type = TYPES.find((t) => t === readString(row, 'type'));
  const status = readString(row, 'status');
  if (!type || (status !== 'active' && status !== 'deleted'))
    throw new DatabaseError('Unexpected transaction values.');
  return {
    id: readInteger(row, 'id'),
    type,
    status,
    journalEntryId: readInteger(row, 'journal_entry_id'),
    date: readString(row, 'transaction_date'),
    amount: readInteger(row, 'amount_paise'),
    accountId: readNullableInteger(row, 'account_id'),
    accountName: readNullableString(row, 'account_name'),
    toAccountId: readNullableInteger(row, 'to_account_id'),
    toAccountName: readNullableString(row, 'to_account_name'),
    categoryId: readNullableInteger(row, 'category_id'),
    categoryName: readNullableString(row, 'category_name'),
    categoryParentName: readNullableString(row, 'category_parent_name'),
    categoryIcon: readNullableString(row, 'category_icon'),
    categoryColor: readNullableString(row, 'category_color'),
    paymentMethodId: readNullableInteger(row, 'payment_method_id'),
    paymentMethodName: readNullableString(row, 'payment_method_name'),
    refundOfId: readNullableInteger(row, 'refund_of_transaction_id'),
    chargeKind: CHARGE_KINDS.find((k) => k === readNullableString(row, 'charge_kind')) ?? null,
    accountKind:
      (['bank', 'cash', 'credit_card'] as const).find((k) => k === readNullableString(row, 'account_kind')) ??
      null,
    investmentId: readNullableInteger(row, 'investment_id'),
    investmentName: readNullableString(row, 'investment_name'),
    investmentType: INVESTMENT_TYPES.find((k) => k === readNullableString(row, 'investment_type')) ?? null,
    investmentAction:
      INVESTMENT_ACTIONS.find((k) => k === readNullableString(row, 'investment_action')) ?? null,
    unitsMilli: readNullableInteger(row, 'units_milli'),
    realizedGain: readNullableInteger(row, 'realized_gain_paise'),
    personId: readNullableInteger(row, 'person_id'),
    personName: readNullableString(row, 'person_name'),
    loanId: readNullableInteger(row, 'loan_id'),
    loanAction: LOAN_ACTIONS.find((k) => k === readNullableString(row, 'loan_action')) ?? null,
    loanLender: readNullableString(row, 'loan_lender'),
    description: readNullableString(row, 'description'),
    merchant: readNullableString(row, 'merchant'),
    notes: readNullableString(row, 'notes'),
    attachmentCount: readInteger(row, 'attachment_count'),
    createdAt: readString(row, 'created_at'),
    updatedAt: readString(row, 'updated_at'),
  };
}

/** Escapes LIKE wildcards so a search for "50%" finds that text, not everything. */
function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}

export class TransactionRepository {
  constructor(private readonly db: SqlExecutor) {}

  async insert(input: TransactionWrite & { now: string }): Promise<number> {
    const result = await this.db.run(
      `INSERT INTO transactions (type, status, journal_entry_id, transaction_date, amount_paise, account_id, to_account_id,
         category_id, payment_method_id, refund_of_transaction_id, charge_kind, description, merchant, notes, created_at, updated_at)
       VALUES (?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.type,
        input.journalEntryId,
        input.date,
        input.amount,
        input.accountId,
        input.toAccountId,
        input.categoryId,
        input.paymentMethodId,
        input.refundOfId,
        input.chargeKind,
        input.description,
        input.merchant,
        input.notes,
        input.now,
        input.now,
      ],
    );
    if (result.lastInsertId === null) throw new DatabaseError('The transaction was not saved.');
    return result.lastInsertId;
  }

  /** An investment event, a settlement or a loan event: the fields ordinary transactions do not use. */
  async insertSpecial(input: {
    type: 'investment' | 'settlement' | 'loan';
    journalEntryId: number;
    date: string;
    amount: number;
    accountId: number | null;
    paymentMethodId: number | null;
    categoryId: number | null;
    investmentId: number | null;
    investmentAction: InvestmentAction | null;
    unitsMilli: number | null;
    realizedGain: number | null;
    personId: number | null;
    loanId?: number | null;
    loanAction?: LoanAction | null;
    description: string | null;
    notes: string | null;
    now: string;
  }): Promise<number> {
    const result = await this.db.run(
      `INSERT INTO transactions (type, status, journal_entry_id, transaction_date, amount_paise, account_id, category_id,
         payment_method_id, investment_id, investment_action, units_milli, realized_gain_paise, person_id, loan_id, loan_action,
         description, notes, created_at, updated_at)
       VALUES (?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.type,
        input.journalEntryId,
        input.date,
        input.amount,
        input.accountId,
        input.categoryId,
        input.paymentMethodId,
        input.investmentId,
        input.investmentAction,
        input.unitsMilli,
        input.realizedGain,
        input.personId,
        input.loanId ?? null,
        input.loanAction ?? null,
        input.description,
        input.notes,
        input.now,
        input.now,
      ],
    );
    if (result.lastInsertId === null) throw new DatabaseError('The transaction was not saved.');
    return result.lastInsertId;
  }

  async update(id: number, input: TransactionWrite & { now: string }): Promise<void> {
    await this.db.run(
      `UPDATE transactions SET type = ?, journal_entry_id = ?, transaction_date = ?, amount_paise = ?, account_id = ?,
         to_account_id = ?, category_id = ?, payment_method_id = ?, refund_of_transaction_id = ?, charge_kind = ?, description = ?,
         merchant = ?, notes = ?, updated_at = ?
       WHERE id = ? AND status = 'active'`,
      [
        input.type,
        input.journalEntryId,
        input.date,
        input.amount,
        input.accountId,
        input.toAccountId,
        input.categoryId,
        input.paymentMethodId,
        input.refundOfId,
        input.chargeKind,
        input.description,
        input.merchant,
        input.notes,
        input.now,
        id,
      ],
    );
  }

  async markDeleted(id: number, now: string): Promise<void> {
    await this.db.run("UPDATE transactions SET status = 'deleted', updated_at = ? WHERE id = ?", [now, id]);
  }

  async get(id: number): Promise<TransactionRecord | null> {
    const [row] = await this.db.query(`${SELECT} WHERE t.id = ?`, [id]);
    return row ? toRecord(row) : null;
  }

  /** Active transactions, newest first, filtered, a page at a time. */
  /** True when the transaction is a card purchase converted to an EMI plan. */
  async hasEmiPlan(id: number): Promise<boolean> {
    const [row] = await this.db.query(
      'SELECT COUNT(*) AS n FROM emi_plans WHERE purchase_transaction_id = ?',
      [id],
    );
    return row ? readInteger(row, 'n') > 0 : false;
  }

  /** Refunds take their expense's category (ACCOUNTING_CONVENTIONS §4d), also after it changes. */
  async syncRefundCategories(expenseId: number, categoryId: number | null, now: string): Promise<void> {
    await this.db.run(
      'UPDATE transactions SET category_id = ?, updated_at = ? WHERE refund_of_transaction_id = ? AND category_id IS NOT ?',
      [categoryId, now, expenseId, categoryId],
    );
  }

  async list(
    filter: TransactionFilter,
    page: { limit: number; offset: number },
  ): Promise<TransactionRecord[]> {
    const where: string[] = ["t.status = 'active'"];
    const params: SqlValue[] = [];
    if (filter.from) {
      where.push('t.transaction_date >= ?');
      params.push(filter.from);
    }
    if (filter.to) {
      where.push('t.transaction_date <= ?');
      params.push(filter.to);
    }
    if (filter.categoryId !== undefined) {
      where.push('(t.category_id = ? OR c.parent_id = ?)');
      params.push(filter.categoryId, filter.categoryId);
    }
    if (filter.accountId !== undefined) {
      where.push('(t.account_id = ? OR t.to_account_id = ?)');
      params.push(filter.accountId, filter.accountId);
    }
    if (filter.paymentMethodId !== undefined) {
      where.push('t.payment_method_id = ?');
      params.push(filter.paymentMethodId);
    }
    if (filter.loanId !== undefined) {
      where.push('t.loan_id = ?');
      params.push(filter.loanId);
    }
    if (filter.categoryKind !== undefined) {
      where.push('c.kind = ?');
      params.push(filter.categoryKind);
    }
    if (filter.type) {
      where.push('t.type = ?');
      params.push(filter.type);
    }
    const search = filter.search?.trim();
    if (search) {
      const pattern = likePattern(search);
      where.push(
        `(t.description LIKE ? ESCAPE '\\' OR t.merchant LIKE ? ESCAPE '\\' OR t.notes LIKE ? ESCAPE '\\'
          OR c.name LIKE ? ESCAPE '\\' OR pc.name LIKE ? ESCAPE '\\' OR a.name LIKE ? ESCAPE '\\'
          OR i.name LIKE ? ESCAPE '\\' OR pe.name LIKE ? ESCAPE '\\' OR lo.lender LIKE ? ESCAPE '\\')`,
      );
      params.push(pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern);
    }
    params.push(page.limit, page.offset);
    const rows = await this.db.query(
      `${SELECT} WHERE ${where.join(' AND ')} ORDER BY ${ORDER[filter.sort ?? 'newest']} LIMIT ? OFFSET ?`,
      params,
    );
    return rows.map(toRecord);
  }

  /** How much of an expense has already been refunded (active refunds only). */
  async refundedTotal(originalId: number, exceptRefundId?: number): Promise<number> {
    const [row] = await this.db.query(
      "SELECT COALESCE(SUM(amount_paise), 0) AS total FROM transactions WHERE refund_of_transaction_id = ? AND status = 'active' AND id IS NOT ?",
      [originalId, exceptRefundId ?? null],
    );
    return row ? readInteger(row, 'total') : 0;
  }

  async activeRefundCount(originalId: number): Promise<number> {
    const [row] = await this.db.query(
      "SELECT COUNT(*) AS n FROM transactions WHERE refund_of_transaction_id = ? AND status = 'active'",
      [originalId],
    );
    return row ? readInteger(row, 'n') : 0;
  }

  async replaceParticipants(
    transactionId: number,
    shares: readonly { personId: number; amount: number }[],
  ): Promise<void> {
    await this.db.run('DELETE FROM transaction_participants WHERE transaction_id = ?', [transactionId]);
    for (const share of shares) {
      await this.db.run(
        'INSERT INTO transaction_participants (transaction_id, person_id, share_paise) VALUES (?, ?, ?)',
        [transactionId, share.personId, share.amount],
      );
    }
  }

  async participants(transactionId: number): Promise<{ personId: number; name: string; amount: number }[]> {
    const rows = await this.db.query(
      `SELECT p.id, p.name, tp.share_paise FROM transaction_participants tp JOIN people p ON p.id = tp.person_id
       WHERE tp.transaction_id = ? ORDER BY tp.id`,
      [transactionId],
    );
    return rows.map((row) => ({
      personId: readInteger(row, 'id'),
      name: readString(row, 'name'),
      amount: readInteger(row, 'share_paise'),
    }));
  }

  async linkAttachment(transactionId: number, attachmentId: string, now: string): Promise<void> {
    await this.db.run(
      'INSERT INTO transaction_attachments (transaction_id, attachment_id, created_at) VALUES (?, ?, ?)',
      [transactionId, attachmentId, now],
    );
  }

  async unlinkAttachment(transactionId: number, attachmentId: string): Promise<void> {
    await this.db.run('DELETE FROM transaction_attachments WHERE transaction_id = ? AND attachment_id = ?', [
      transactionId,
      attachmentId,
    ]);
  }

  async attachmentIds(transactionId: number): Promise<string[]> {
    const rows = await this.db.query(
      'SELECT attachment_id FROM transaction_attachments WHERE transaction_id = ? ORDER BY created_at',
      [transactionId],
    );
    return rows.map((row) => readString(row, 'attachment_id'));
  }
}
