import type { Paise } from '@/domain/money/money';
import type { JournalDraft, LedgerAccountId, LedgerDate } from './types';

/**
 * How each kind of transaction is written to the ledger (MASTER_REQUIREMENTS §7, the mandatory
 * accounting rules). Every builder takes positive amounts and returns a balanced draft; the
 * category of an income or expense is a reporting label added by the transaction layer
 * (Phase 4), never a substitute for these entries.
 */

export class PostingRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PostingRuleError';
  }
}

function positive(amount: Paise, what = 'Amount'): Paise {
  if (!Number.isSafeInteger(amount) || amount <= 0)
    throw new PostingRuleError(`${what} must be more than zero.`);
  return amount;
}

function distinct(a: LedgerAccountId, b: LedgerAccountId): void {
  if (a === b) throw new PostingRuleError('The two accounts must be different.');
}

interface Common {
  date: LedgerDate;
  amount: Paise;
  description?: string;
}

function base(
  kind: JournalDraft['kind'],
  c: Pick<Common, 'date' | 'description'>,
): Omit<JournalDraft, 'lines'> {
  return { kind, date: c.date, ...(c.description !== undefined ? { description: c.description } : {}) };
}

/** Salary into SBI: the account increases (Dr), income increases (Cr). */
export function incomeEntry(c: Common & { into: LedgerAccountId; income: LedgerAccountId }): JournalDraft {
  const amount = positive(c.amount);
  return {
    ...base('income', c),
    lines: [
      { accountId: c.into, amount },
      { accountId: c.income, amount: -amount },
    ],
  };
}

/** Food paid from a bank or cash account: expense increases (Dr), the account decreases (Cr). */
export function expenseEntry(c: Common & { from: LedgerAccountId; expense: LedgerAccountId }): JournalDraft {
  const amount = positive(c.amount);
  return {
    ...base('expense', c),
    lines: [
      { accountId: c.expense, amount },
      { accountId: c.from, amount: -amount },
    ],
  };
}

/** SBI to ICICI: the destination increases, the source decreases; no income or expense. */
export function transferEntry(c: Common & { from: LedgerAccountId; to: LedgerAccountId }): JournalDraft {
  distinct(c.from, c.to);
  const amount = positive(c.amount);
  return {
    ...base('transfer', c),
    lines: [
      { accountId: c.to, amount },
      { accountId: c.from, amount: -amount },
    ],
  };
}

/** Spend on a credit card: expense recorded once (Dr), the card liability increases (Cr). No bank change. */
export function cardPurchaseEntry(
  c: Common & { card: LedgerAccountId; expense: LedgerAccountId },
): JournalDraft {
  const amount = positive(c.amount);
  return {
    ...base('card_purchase', c),
    lines: [
      { accountId: c.expense, amount },
      { accountId: c.card, amount: -amount },
    ],
  };
}

/** Paying the card bill from SBI: the liability decreases (Dr), SBI decreases (Cr). No new expense. */
export function cardPaymentEntry(c: Common & { card: LedgerAccountId; from: LedgerAccountId }): JournalDraft {
  distinct(c.card, c.from);
  const amount = positive(c.amount);
  return {
    ...base('card_payment', c),
    lines: [
      { accountId: c.card, amount },
      { accountId: c.from, amount: -amount },
    ],
  };
}

/**
 * A refund of an earlier expense: money comes back into the account (or reduces the card owed)
 * and the expense is reduced, linked to the original entry where it is known.
 */
export function refundEntry(
  c: Common & { into: LedgerAccountId; expense: LedgerAccountId; originalEntryId?: number },
): JournalDraft {
  const amount = positive(c.amount);
  return {
    ...base('refund', c),
    ...(c.originalEntryId !== undefined ? { relatedEntryId: c.originalEntryId } : {}),
    lines: [
      { accountId: c.into, amount },
      { accountId: c.expense, amount: -amount },
    ],
  };
}

/** Lending ₹10,000 to a friend: a receivable is created (Dr), the account decreases (Cr). Not an expense. */
export function lendingEntry(
  c: Common & { from: LedgerAccountId; receivable: LedgerAccountId },
): JournalDraft {
  distinct(c.from, c.receivable);
  const amount = positive(c.amount);
  return {
    ...base('lending', c),
    lines: [
      { accountId: c.receivable, amount },
      { accountId: c.from, amount: -amount },
    ],
  };
}

/**
 * A friend repays: principal reduces the receivable (not income); any interest is separate income.
 */
export function loanRepaymentReceivedEntry(
  c: Omit<Common, 'amount'> & {
    into: LedgerAccountId;
    receivable: LedgerAccountId;
    principal: Paise;
    interest?: Paise;
    interestIncome?: LedgerAccountId;
  },
): JournalDraft {
  const principal = positive(c.principal, 'Principal');
  const interest = c.interest ?? 0;
  if (!Number.isSafeInteger(interest) || interest < 0)
    throw new PostingRuleError('Interest cannot be negative.');
  if (interest > 0 && c.interestIncome === undefined)
    throw new PostingRuleError('Choose where interest income goes.');
  const lines: JournalDraft['lines'] = [
    { accountId: c.into, amount: principal + interest },
    { accountId: c.receivable, amount: -principal },
  ];
  if (interest > 0 && c.interestIncome !== undefined)
    lines.push({ accountId: c.interestIncome, amount: -interest });
  return { ...base('loan_repayment_received', c), lines };
}

/** Borrowing: the account increases (Dr), a payable is created (Cr). Not income. */
export function borrowingEntry(
  c: Common & { into: LedgerAccountId; payable: LedgerAccountId },
): JournalDraft {
  distinct(c.into, c.payable);
  const amount = positive(c.amount);
  return {
    ...base('borrowing', c),
    lines: [
      { accountId: c.into, amount },
      { accountId: c.payable, amount: -amount },
    ],
  };
}

/** Repaying a loan taken: principal reduces the payable (not an expense); interest paid is an expense. */
export function loanRepaymentMadeEntry(
  c: Omit<Common, 'amount'> & {
    from: LedgerAccountId;
    payable: LedgerAccountId;
    principal: Paise;
    interest?: Paise;
    interestExpense?: LedgerAccountId;
  },
): JournalDraft {
  const principal = positive(c.principal, 'Principal');
  const interest = c.interest ?? 0;
  if (!Number.isSafeInteger(interest) || interest < 0)
    throw new PostingRuleError('Interest cannot be negative.');
  if (interest > 0 && c.interestExpense === undefined)
    throw new PostingRuleError('Choose where interest expense goes.');
  const lines: JournalDraft['lines'] = [
    { accountId: c.payable, amount: principal },
    { accountId: c.from, amount: -(principal + interest) },
  ];
  if (interest > 0 && c.interestExpense !== undefined)
    lines.splice(1, 0, { accountId: c.interestExpense, amount: interest });
  return { ...base('loan_repayment_made', c), lines };
}

/**
 * A shared bill paid in full (₹3,000, friend owes ₹1,000): the full outflow leaves the paying
 * account or goes on the card, the personal share is expense, the friend's share a receivable.
 */
export function sharedExpenseEntry(
  c: Omit<Common, 'amount'> & {
    paidFrom: LedgerAccountId;
    expense: LedgerAccountId;
    total: Paise;
    shares: readonly { receivable: LedgerAccountId; amount: Paise }[];
  },
): JournalDraft {
  const total = positive(c.total, 'Total');
  if (c.shares.length === 0)
    throw new PostingRuleError('Add at least one share, or record a normal expense.');
  let others = 0;
  for (const share of c.shares) others += positive(share.amount, 'Each share');
  if (others >= total) throw new PostingRuleError('Other people’s shares must be less than the total.');
  return {
    ...base('shared_expense', c),
    lines: [
      { accountId: c.expense, amount: total - others },
      ...c.shares.map((share) => ({ accountId: share.receivable, amount: share.amount })),
      { accountId: c.paidFrom, amount: -total },
    ],
  };
}

/** An account's opening balance, against Opening balances equity. Negative for an overdrawn or owed start. */
export function openingBalanceEntry(
  c: Omit<Common, 'amount'> & { account: LedgerAccountId; openingEquity: LedgerAccountId; amount: Paise },
): JournalDraft {
  if (!Number.isSafeInteger(c.amount) || c.amount === 0)
    throw new PostingRuleError('An opening balance cannot be zero.');
  return {
    ...base('opening_balance', c),
    lines: [
      { accountId: c.account, amount: c.amount },
      { accountId: c.openingEquity, amount: -c.amount },
    ],
  };
}
