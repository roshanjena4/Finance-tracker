import { isLedgerDate } from '@/domain/accounting/journal';
import { naturalBalance } from '@/domain/accounting/types';
import { borrowingEntry, expenseEntry, loanRepaymentMadeEntry } from '@/domain/accounting/posting-rules';
import { MAX_ABS_PAISE } from '@/domain/money/money';
import { methodFitsAccount } from '@/domain/transactions/types';
import type { SqlDriver, SqlExecutor } from '@/infrastructure/database/driver';
import { AccountRepository } from '@/infrastructure/database/repositories/account-repository';
import { CategoryRepository } from '@/infrastructure/database/repositories/category-repository';
import { LedgerRepository } from '@/infrastructure/database/repositories/ledger-repository';
import {
  LoanRepository,
  type LoanDetails,
  type LoanRecord,
} from '@/infrastructure/database/repositories/loan-repository';
import { PaymentMethodRepository } from '@/infrastructure/database/repositories/payment-method-repository';
import {
  TransactionRepository,
  type LoanAction,
  type TransactionRecord,
} from '@/infrastructure/database/repositories/transaction-repository';
import { AccountingService, SYSTEM_ACCOUNTS } from './accounting-service';

export type { LoanRecord } from '@/infrastructure/database/repositories/loan-repository';
export type { LoanAction } from '@/infrastructure/database/repositories/transaction-repository';

export class LoanError extends Error {
  constructor(
    message: string,
    readonly reason: 'invalid' | 'not-found' | 'closed' | 'account' | 'category' | 'too-much' | 'order',
  ) {
    super(message);
    this.name = 'LoanError';
  }
}

export interface LoanEventInput {
  action: LoanAction;
  date: string;
  amount: number;
  accountId: number;
  paymentMethodId: number;
  /** An expense category, for interest only. */
  categoryId?: number | null;
  description?: string | undefined;
}

export interface LoanView extends LoanRecord {
  /** What is still owed (the payable's balance). */
  outstanding: number;
  borrowed: number;
  repaid: number;
  interest: number;
}

const clean = (v: string | null | undefined): string | null => {
  const t = v?.trim();
  return t === undefined || t === '' ? null : t;
};

/**
 * Money borrowed (MASTER_REQUIREMENTS §7 "Borrowing", §16 "Loans payable", §21 LoanService).
 * Borrowing raises the account and a payable; it is not income. Repaying principal lowers both;
 * it is not an expense. Interest paid is an expense in the category the person chooses. Loans
 * given to others are investments (InvestmentService, type loan_given).
 */
export class LoanService {
  private readonly accounting: AccountingService;

  constructor(
    private readonly db: SqlDriver,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.accounting = new AccountingService(db, now);
  }

  private iso(): string {
    return new Date(this.now()).toISOString();
  }

  private details(input: Partial<LoanDetails> & { lender: string }): LoanDetails {
    const lender = input.lender.trim();
    if (lender.length < 1 || lender.length > 100) throw new LoanError('Enter who lent the money.', 'invalid');
    const rate = input.interestRateBps ?? null;
    if (rate !== null && (!Number.isInteger(rate) || rate < 0 || rate > 10_000))
      throw new LoanError('Enter an interest rate from 0 to 100%.', 'invalid');
    if (input.dueDate != null && !isLedgerDate(input.dueDate))
      throw new LoanError('Choose a valid due date.', 'invalid');
    const description = clean(input.description);
    const notes = clean(input.notes);
    if (description !== null && description.length > 200)
      throw new LoanError('Keep the description under 200 characters.', 'invalid');
    if (notes !== null && notes.length > 1000)
      throw new LoanError('Keep the notes under 1,000 characters.', 'invalid');
    return { lender, description, interestRateBps: rate, dueDate: input.dueDate ?? null, notes };
  }

  private async loan(tx: SqlExecutor, id: number): Promise<LoanRecord> {
    const loan = await new LoanRepository(tx).get(id);
    if (!loan) throw new LoanError('This loan no longer exists.', 'not-found');
    return loan;
  }

  private async outstanding(tx: SqlExecutor, loan: LoanRecord): Promise<number> {
    return naturalBalance('liability', await new LedgerRepository(tx).rawBalance(loan.ledgerAccountId));
  }

  private async ledgerId(tx: SqlExecutor, code: string): Promise<number> {
    const account = await new LedgerRepository(tx).getAccountByCode(code);
    if (!account) throw new Error(`Ledger account ${code} is missing.`);
    return account.id;
  }

  /** Records a new loan and the money borrowed, in one step. */
  async create(
    input: Partial<LoanDetails> & {
      lender: string;
      borrowedOn: string;
      amount: number;
      accountId: number;
      paymentMethodId: number;
    },
  ): Promise<number> {
    const details = this.details(input);
    if (!isLedgerDate(input.borrowedOn)) throw new LoanError('Choose the date you borrowed it.', 'invalid');
    return this.db.transaction(async (tx) => {
      const ledgerAccountId = await this.accounting.createAccountIn(tx, {
        code: `liability:loan:${globalThis.crypto.randomUUID()}`,
        name: `Owed to ${details.lender}`,
        type: 'liability',
        subtype: 'payable',
      });
      const now = this.iso();
      const id = await new LoanRepository(tx).insert({
        ...details,
        ledgerAccountId,
        borrowedOn: input.borrowedOn,
        now,
      });
      await this.recordIn(tx, id, {
        action: 'borrow',
        date: input.borrowedOn,
        amount: input.amount,
        accountId: input.accountId,
        paymentMethodId: input.paymentMethodId,
      });
      return id;
    });
  }

  async updateDetails(id: number, input: Partial<LoanDetails> & { lender: string }): Promise<void> {
    const details = this.details(input);
    await this.db.transaction(async (tx) => {
      await this.loan(tx, id);
      await new LoanRepository(tx).updateDetails(id, details, this.iso());
    });
  }

  async record(loanId: number, input: LoanEventInput): Promise<number> {
    return this.db.transaction((tx) => this.recordIn(tx, loanId, input));
  }

  /** A repayment of principal and interest together, saved as two linked-in-time events. */
  async repay(
    loanId: number,
    input: Omit<LoanEventInput, 'action' | 'amount'> & { principal: number; interest: number },
  ): Promise<void> {
    if (input.principal <= 0 && input.interest <= 0)
      throw new LoanError('Enter the amount repaid or the interest.', 'invalid');
    await this.db.transaction(async (tx) => {
      if (input.principal > 0)
        await this.recordIn(tx, loanId, { ...input, action: 'repay', amount: input.principal });
      if (input.interest > 0)
        await this.recordIn(tx, loanId, { ...input, action: 'interest', amount: input.interest });
    });
  }

  private async recordIn(tx: SqlExecutor, loanId: number, input: LoanEventInput): Promise<number> {
    const loan = await this.loan(tx, loanId);
    if (loan.status === 'closed' && input.action !== 'borrow')
      throw new LoanError('This loan is fully repaid.', 'closed');
    if (!isLedgerDate(input.date)) throw new LoanError('Choose a valid date.', 'invalid');
    if (input.date < loan.borrowedOn)
      throw new LoanError(`Choose a date on or after ${loan.borrowedOn}, when the loan began.`, 'invalid');
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0 || input.amount > MAX_ABS_PAISE)
      throw new LoanError('Enter an amount more than ₹0.', 'invalid');

    const account = await new AccountRepository(tx).get(input.accountId);
    if (!account?.isActive || account.kind === 'credit_card')
      throw new LoanError('Choose an active bank or cash account.', 'account');
    const method = await new PaymentMethodRepository(tx).get(input.paymentMethodId);
    if (!method?.isEnabled || !methodFitsAccount(method.kind, account.kind))
      throw new LoanError('That payment method cannot be used with this account.', 'account');

    let categoryId: number | null = null;
    if (input.action === 'interest') {
      const category =
        input.categoryId != null ? await new CategoryRepository(tx).get(input.categoryId) : null;
      if (category?.kind !== 'expense' || !category.isEnabled)
        throw new LoanError('Choose an expense category for the interest.', 'category');
      categoryId = category.id;
    }

    const outstanding = await this.outstanding(tx, loan);
    if (input.action === 'repay') {
      const last = await new LoanRepository(tx).lastEventDate(loan.id);
      if (last !== null && input.date < last)
        throw new LoanError(
          `Date a repayment on or after ${last}, the last thing recorded on this loan.`,
          'order',
        );
      if (input.amount > outstanding)
        throw new LoanError('That is more than you still owe. Record the extra as interest.', 'too-much');
    }

    const description = clean(input.description) ?? undefined;
    const common = { date: input.date, ...(description ? { description } : {}) };
    const draft =
      input.action === 'borrow'
        ? borrowingEntry({
            ...common,
            amount: input.amount,
            into: account.ledgerAccountId,
            payable: loan.ledgerAccountId,
          })
        : input.action === 'repay'
          ? loanRepaymentMadeEntry({
              ...common,
              from: account.ledgerAccountId,
              payable: loan.ledgerAccountId,
              principal: input.amount,
            })
          : expenseEntry({
              ...common,
              amount: input.amount,
              from: account.ledgerAccountId,
              expense: await this.ledgerId(tx, SYSTEM_ACCOUNTS.expenses),
            });
    const entryId = await this.accounting.postIn(tx, draft);
    const now = this.iso();
    const id = await new TransactionRepository(tx).insertSpecial({
      type: 'loan',
      journalEntryId: entryId,
      date: input.date,
      amount: input.amount,
      accountId: account.id,
      paymentMethodId: method.id,
      categoryId,
      investmentId: null,
      investmentAction: null,
      unitsMilli: null,
      realizedGain: null,
      personId: null,
      loanId: loan.id,
      loanAction: input.action,
      description: description ?? null,
      notes: null,
      now,
    });
    const repo = new LoanRepository(tx);
    if (input.action === 'repay' && input.amount === outstanding)
      await repo.setStatus(loan.id, 'closed', input.date, now);
    if (input.action === 'borrow' && loan.status === 'closed')
      await repo.setStatus(loan.id, 'active', null, now);
    return id;
  }

  /** Reverses a loan event on its own date. Borrowed money cannot be removed under a later repayment. */
  async deleteEvent(transactionId: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      const transactions = new TransactionRepository(tx);
      const event = await transactions.get(transactionId);
      if (event?.type !== 'loan' || event.loanId === null)
        throw new LoanError('This event no longer exists.', 'not-found');
      if (event.status === 'deleted') return;
      const loan = await this.loan(tx, event.loanId);
      const repo = new LoanRepository(tx);
      if (event.loanAction === 'borrow') {
        const outstanding = await this.outstanding(tx, loan);
        if (event.amount > outstanding || (await repo.hasRepaymentOnOrAfter(loan.id, event.date, event.id)))
          throw new LoanError('Delete the later repayments first.', 'order');
      }
      await this.accounting.reverseIn(tx, event.journalEntryId, 'Loan event deleted');
      const now = this.iso();
      await transactions.markDeleted(transactionId, now);
      const after = await this.outstanding(tx, loan);
      if (loan.status === 'closed' && after > 0) await repo.setStatus(loan.id, 'active', null, now);
    });
  }

  private async view(tx: SqlExecutor, loan: LoanRecord): Promise<LoanView> {
    return {
      ...loan,
      outstanding: await this.outstanding(tx, loan),
      ...(await new LoanRepository(tx).totals(loan.id)),
    };
  }

  async list(): Promise<LoanView[]> {
    const out: LoanView[] = [];
    for (const loan of await new LoanRepository(this.db).list()) out.push(await this.view(this.db, loan));
    return out;
  }

  async get(id: number): Promise<{ loan: LoanView; events: TransactionRecord[] } | null> {
    const loan = await new LoanRepository(this.db).get(id);
    if (!loan) return null;
    const events: TransactionRecord[] = [];
    const repo = new TransactionRepository(this.db);
    for (let offset = 0; ; offset += 500) {
      const page = await repo.list({ loanId: id }, { limit: 500, offset });
      events.push(...page);
      if (page.length < 500) break;
    }
    return { loan: await this.view(this.db, loan), events };
  }
}
