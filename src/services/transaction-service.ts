import {
  cardPaymentEntry,
  cardPurchaseEntry,
  expenseEntry,
  incomeEntry,
  refundEntry,
  sharedExpenseEntry,
  transferEntry,
} from '@/domain/accounting/posting-rules';
import type { JournalDraft } from '@/domain/accounting/types';
import {
  accountKindsFor,
  categoryKindFor,
  methodFitsAccount,
  type TransactionInput,
  type TransactionType,
} from '@/domain/transactions/types';
import {
  cleanText,
  findTransactionProblem,
  TRANSACTION_PROBLEM_TEXT,
} from '@/domain/transactions/validation';
import type { Bytes } from '@/infrastructure/crypto/bytes';
import type { SqlDriver, SqlExecutor } from '@/infrastructure/database/driver';
import {
  AccountRepository,
  type AccountRecord,
} from '@/infrastructure/database/repositories/account-repository';
import {
  AttachmentRepository,
  type AttachmentRecord,
} from '@/infrastructure/database/repositories/attachment-repository';
import { EmiRepository } from '@/infrastructure/database/repositories/emi-repository';
import { CategoryRepository } from '@/infrastructure/database/repositories/category-repository';
import { LedgerRepository } from '@/infrastructure/database/repositories/ledger-repository';
import { PaymentMethodRepository } from '@/infrastructure/database/repositories/payment-method-repository';
import { PeopleRepository } from '@/infrastructure/database/repositories/people-repository';
import {
  TransactionRepository,
  type TransactionFilter,
  type TransactionRecord,
} from '@/infrastructure/database/repositories/transaction-repository';
import type { FileStore } from '@/infrastructure/storage/file-store';
import { AccountingService, SYSTEM_ACCOUNTS } from './accounting-service';
import { AttachmentService } from './attachment-service';

export type {
  TransactionFilter,
  TransactionRecord,
} from '@/infrastructure/database/repositories/transaction-repository';
export type { AttachmentRecord } from '@/infrastructure/database/repositories/attachment-repository';

export type TransactionErrorReason =
  | 'invalid'
  | 'not-found'
  | 'deleted'
  | 'inactive-account'
  | 'account-kind'
  | 'category'
  | 'payment-method'
  | 'refund-too-large'
  | 'refund-target'
  | 'has-refunds'
  | 'type-change'
  | 'has-emi'
  | 'emi-plan';

export class TransactionError extends Error {
  constructor(
    message: string,
    readonly reason: TransactionErrorReason,
  ) {
    super(message);
    this.name = 'TransactionError';
  }
}

export interface TransactionDetail {
  transaction: TransactionRecord;
  participants: { personId: number; name: string; amount: number }[];
  attachments: AttachmentRecord[];
  /** For expenses: how much has been refunded so far. */
  refunded: number;
}

export const PAGE_SIZE = 50;

const ACCOUNT_KIND_TEXT: Record<TransactionType, string> = {
  income: 'Income goes into a bank or cash account. For cashback on a card, record cashback.',
  expense: 'Choose the account or card you paid with.',
  transfer: 'Transfers move money between bank and cash accounts.',
  refund: 'Choose where the refund was received.',
  shared_expense: 'Choose the account or card you paid with.',
  card_payment: 'A card bill is paid from a bank or cash account.',
  card_charge: 'Charges are billed to a credit card.',
  cashback: 'Cashback is credited to a credit card.',
  investment: 'Investments are paid from and into bank or cash accounts.',
  settlement: 'Money received goes into a bank or cash account.',
  loan: 'Loans are borrowed into and repaid from bank or cash accounts.',
};

/**
 * Records income, expenses, transfers, refunds and shared expenses (MASTER_REQUIREMENTS §7).
 * Each transaction owns one journal entry; the record and the entry are saved in one database
 * transaction. Edits replace the entry; deletes reverse it on its original date.
 */
export class TransactionService {
  private readonly accounting: AccountingService;

  constructor(
    private readonly db: SqlDriver,
    private readonly files: FileStore,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.accounting = new AccountingService(db, now);
  }

  private iso(): string {
    return new Date(this.now()).toISOString();
  }

  private async account(tx: SqlExecutor, id: number): Promise<AccountRecord> {
    const account = await new AccountRepository(tx).get(id);
    if (!account) throw new TransactionError('That account no longer exists.', 'not-found');
    if (!account.isActive)
      throw new TransactionError(`${account.name} is archived. Restore it to use it.`, 'inactive-account');
    return account;
  }

  private async systemLedger(tx: SqlExecutor, code: string): Promise<number> {
    const account = await new LedgerRepository(tx).getAccountByCode(code);
    if (!account) throw new Error(`Ledger account ${code} is missing.`);
    return account.id;
  }

  /** Finds or creates the person, and their receivable ledger account. */
  private async person(tx: SqlExecutor, name: string): Promise<{ id: number; receivable: number }> {
    const people = new PeopleRepository(tx);
    const existing = await people.findByName(name);
    if (existing) return { id: existing.id, receivable: existing.receivableLedgerAccountId };
    const receivable = await this.accounting.createAccountIn(tx, {
      code: `asset:receivable:person:${globalThis.crypto.randomUUID()}`,
      name: `Owed by ${name.trim()}`,
      type: 'asset',
      subtype: 'receivable',
    });
    return { id: await people.insert(name.trim(), receivable, this.iso()), receivable };
  }

  /** Checks references and builds the journal entry for a transaction. */
  private async prepare(
    tx: SqlExecutor,
    input: TransactionInput,
    editing?: TransactionRecord,
  ): Promise<{ draft: JournalDraft; shares: { personId: number; amount: number }[] }> {
    const problem = findTransactionProblem(input);
    if (problem) throw new TransactionError(TRANSACTION_PROBLEM_TEXT[problem], 'invalid');

    const account = await this.account(tx, input.accountId);
    if (!accountKindsFor(input.type, 'account').includes(account.kind)) {
      throw new TransactionError(ACCOUNT_KIND_TEXT[input.type], 'account-kind');
    }
    const method = await new PaymentMethodRepository(tx).get(input.paymentMethodId);
    if (!method) throw new TransactionError('That payment method no longer exists.', 'payment-method');
    const methodUnchanged = editing?.paymentMethodId === method.id;
    if (!method.isEnabled && !methodUnchanged)
      throw new TransactionError(`${method.name} is turned off.`, 'payment-method');
    if (!methodFitsAccount(method.kind, account.kind)) {
      throw new TransactionError(`${method.name} cannot be used with ${account.name}.`, 'account-kind');
    }

    const categoryKind = categoryKindFor(input.type);
    if (
      categoryKind !== null &&
      (input.type === 'income' ||
        input.type === 'expense' ||
        input.type === 'shared_expense' ||
        input.type === 'card_charge' ||
        input.type === 'cashback')
    ) {
      const category = await new CategoryRepository(tx).get(input.categoryId);
      if (category?.kind !== categoryKind)
        throw new TransactionError('Choose a category of the right kind.', 'category');
      if (!category.isEnabled && editing?.categoryId !== category.id) {
        throw new TransactionError(`${category.name} is turned off.`, 'category');
      }
    }

    const description = cleanText(input.description);
    const details: { date: string; description?: string } = description
      ? { date: input.date, description }
      : { date: input.date };
    switch (input.type) {
      case 'income':
        return {
          draft: incomeEntry({
            ...details,
            amount: input.amount,
            into: account.ledgerAccountId,
            income: await this.systemLedger(tx, SYSTEM_ACCOUNTS.income),
          }),
          shares: [],
        };
      case 'expense': {
        const expense = await this.systemLedger(tx, SYSTEM_ACCOUNTS.expenses);
        // On a card, the expense is recorded once and the card's liability grows (§7).
        const draft =
          account.kind === 'credit_card'
            ? cardPurchaseEntry({ ...details, amount: input.amount, card: account.ledgerAccountId, expense })
            : expenseEntry({ ...details, amount: input.amount, from: account.ledgerAccountId, expense });
        return { draft, shares: [] };
      }
      case 'card_charge':
        return {
          draft: cardPurchaseEntry({
            ...details,
            amount: input.amount,
            card: account.ledgerAccountId,
            expense: await this.systemLedger(tx, SYSTEM_ACCOUNTS.expenses),
          }),
          shares: [],
        };
      case 'cashback':
        return {
          draft: incomeEntry({
            ...details,
            amount: input.amount,
            into: account.ledgerAccountId,
            income: await this.systemLedger(tx, SYSTEM_ACCOUNTS.income),
          }),
          shares: [],
        };
      case 'card_payment': {
        const card = await this.account(tx, input.toAccountId);
        if (card.kind !== 'credit_card')
          throw new TransactionError('Choose the card you are paying.', 'account-kind');
        return {
          draft: cardPaymentEntry({
            ...details,
            amount: input.amount,
            card: card.ledgerAccountId,
            from: account.ledgerAccountId,
          }),
          shares: [],
        };
      }
      case 'transfer': {
        const to = await this.account(tx, input.toAccountId);
        if (to.kind === 'credit_card')
          throw new TransactionError('To pay a card, record a card payment.', 'account-kind');
        return {
          draft: transferEntry({
            ...details,
            amount: input.amount,
            from: account.ledgerAccountId,
            to: to.ledgerAccountId,
          }),
          shares: [],
        };
      }
      case 'shared_expense': {
        const people: { personId: number; receivable: number; amount: number }[] = [];
        for (const share of input.shares) {
          const p = await this.person(tx, share.personName);
          people.push({ personId: p.id, receivable: p.receivable, amount: share.amount });
        }
        return {
          draft: sharedExpenseEntry({
            ...details,
            paidFrom: account.ledgerAccountId,
            expense: await this.systemLedger(tx, SYSTEM_ACCOUNTS.expenses),
            total: input.amount,
            shares: people.map((p) => ({ receivable: p.receivable, amount: p.amount })),
          }),
          shares: people.map((p) => ({ personId: p.personId, amount: p.amount })),
        };
      }
      case 'refund': {
        const transactions = new TransactionRepository(tx);
        const original = await transactions.get(input.refundOfId);
        if (
          original?.status !== 'active' ||
          (original.type !== 'expense' && original.type !== 'shared_expense')
        ) {
          throw new TransactionError('A refund must belong to an existing expense.', 'refund-target');
        }
        const already = await transactions.refundedTotal(original.id, editing?.id);
        const personalShare =
          original.amount - (await transactions.participants(original.id)).reduce((s, p) => s + p.amount, 0);
        if (input.amount > personalShare - already) {
          throw new TransactionError(
            'The refund is more than what is left to refund on this expense.',
            'refund-too-large',
          );
        }
        return {
          draft: refundEntry({
            ...details,
            amount: input.amount,
            into: account.ledgerAccountId,
            expense: await this.systemLedger(tx, SYSTEM_ACCOUNTS.expenses),
            originalEntryId: original.journalEntryId,
          }),
          shares: [],
        };
      }
    }
  }

  private write(input: TransactionInput, journalEntryId: number) {
    return {
      type: input.type,
      journalEntryId,
      date: input.date,
      amount: input.amount,
      accountId: input.accountId,
      toAccountId: input.type === 'transfer' || input.type === 'card_payment' ? input.toAccountId : null,
      categoryId:
        input.type === 'transfer' || input.type === 'card_payment' || input.type === 'refund'
          ? null
          : input.categoryId,
      paymentMethodId: input.paymentMethodId,
      refundOfId: input.type === 'refund' ? input.refundOfId : null,
      chargeKind: input.type === 'card_charge' ? input.chargeKind : null,
      description: cleanText(input.description) ?? null,
      merchant: cleanText(input.merchant) ?? null,
      notes: cleanText(input.notes) ?? null,
    };
  }

  /** A refund takes its category from the expense it refunds. */
  private async withRefundCategory(
    tx: SqlExecutor,
    input: TransactionInput,
    write: ReturnType<TransactionService['write']>,
  ) {
    if (input.type !== 'refund') return write;
    const original = await new TransactionRepository(tx).get(input.refundOfId);
    return { ...write, categoryId: original?.categoryId ?? null };
  }

  async create(input: TransactionInput): Promise<number> {
    return this.db.transaction((tx) => this.createIn(tx, input));
  }

  /** Creates inside a transaction the caller already holds (statement review posts charges this way). */
  async createIn(tx: SqlExecutor, input: TransactionInput): Promise<number> {
    const { draft, shares } = await this.prepare(tx, input);
    const entryId = await this.accounting.postIn(tx, draft);
    const repo = new TransactionRepository(tx);
    const id = await repo.insert({
      ...(await this.withRefundCategory(tx, input, this.write(input, entryId))),
      now: this.iso(),
    });
    if (shares.length > 0) await repo.replaceParticipants(id, shares);
    return id;
  }

  async update(id: number, input: TransactionInput): Promise<void> {
    await this.db.transaction(async (tx) => {
      const repo = new TransactionRepository(tx);
      const current = await repo.get(id);
      if (!current) throw new TransactionError('This transaction no longer exists.', 'not-found');
      if (current.status === 'deleted')
        throw new TransactionError('A deleted transaction cannot be edited.', 'deleted');
      if (current.type === 'investment' || current.type === 'settlement' || current.type === 'loan') {
        throw new TransactionError('Change this from its investment, loan or person page.', 'type-change');
      }
      if ((current.type === 'refund') !== (input.type === 'refund')) {
        throw new TransactionError(
          'A refund stays a refund, and other transactions cannot become one.',
          'type-change',
        );
      }
      if (await repo.activeRefundCount(id)) {
        const refunded = await repo.refundedTotal(id);
        if (input.type !== 'expense' && input.type !== 'shared_expense') {
          throw new TransactionError('This expense has refunds, so it must stay an expense.', 'has-refunds');
        }
        const shares = input.type === 'shared_expense' ? input.shares.reduce((s, x) => s + x.amount, 0) : 0;
        if (input.amount - shares < refunded) {
          throw new TransactionError(
            'The amount cannot be less than what has already been refunded.',
            'has-refunds',
          );
        }
      }
      if ((await new EmiRepository(tx).planOfTransaction(id)) !== null) {
        // Recorded by an EMI plan: its amount, date and account are part of the plan's history.
        const moved =
          input.type !== current.type ||
          input.amount !== current.amount ||
          input.date !== current.date ||
          input.accountId !== current.accountId;
        if (moved)
          throw new TransactionError(
            'This was recorded by an EMI plan. Change its amount, date or account from the plan.',
            'emi-plan',
          );
      }
      if (await repo.hasEmiPlan(id)) {
        // The EMI schedule is built on this purchase's amount, date and card.
        const changed =
          input.type !== current.type ||
          input.amount !== current.amount ||
          input.date !== current.date ||
          input.accountId !== current.accountId;
        if (changed)
          throw new TransactionError(
            'This purchase is on an EMI plan. Delete the plan on the card’s page before changing its amount, date or card.',
            'has-emi',
          );
      }
      const { draft, shares } = await this.prepare(tx, input, current);
      const entryId = await this.accounting.replaceIn(tx, current.journalEntryId, draft);
      const write = await this.withRefundCategory(tx, input, this.write(input, entryId));
      await repo.update(id, { ...write, now: this.iso() });
      await repo.replaceParticipants(id, shares);
      if (input.type !== 'refund') await repo.syncRefundCategories(id, write.categoryId, this.iso());
    });
  }

  /** Reverses the transaction on its original date and marks it deleted. History is kept. */
  async delete(id: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      const repo = new TransactionRepository(tx);
      const current = await repo.get(id);
      if (!current) throw new TransactionError('This transaction no longer exists.', 'not-found');
      if (current.status === 'deleted') return;
      if (current.type === 'investment' || current.type === 'settlement' || current.type === 'loan') {
        throw new TransactionError('Delete this from its investment, loan or person page.', 'type-change');
      }
      if (await repo.activeRefundCount(id)) {
        throw new TransactionError('Delete the refunds on this expense first.', 'has-refunds');
      }
      if (await repo.hasEmiPlan(id)) {
        throw new TransactionError(
          'This purchase is on an EMI plan. Delete the plan on the card’s page first.',
          'has-emi',
        );
      }
      if ((await new EmiRepository(tx).planOfTransaction(id)) !== null) {
        throw new TransactionError(
          'This was recorded by an EMI plan. Undo it from the plan instead.',
          'emi-plan',
        );
      }
      await this.accounting.reverseIn(tx, current.journalEntryId, 'Transaction deleted');
      await repo.markDeleted(id, this.iso());
    });
  }

  /**
   * Deletes a transaction an EMI plan recorded, inside the plan's own database transaction (undoing
   * a payment, or removing a plan with nothing paid). Reversed on its date; history is kept.
   */
  async deleteForEmiIn(tx: SqlExecutor, id: number): Promise<void> {
    const repo = new TransactionRepository(tx);
    const current = await repo.get(id);
    if (!current || current.status === 'deleted') return;
    await this.accounting.reverseIn(tx, current.journalEntryId, 'EMI payment undone');
    await repo.markDeleted(id, this.iso());
  }

  async list(filter: TransactionFilter = {}, page = 0): Promise<TransactionRecord[]> {
    return new TransactionRepository(this.db).list(filter, { limit: PAGE_SIZE, offset: page * PAGE_SIZE });
  }

  async get(id: number): Promise<TransactionDetail | null> {
    const repo = new TransactionRepository(this.db);
    const transaction = await repo.get(id);
    if (!transaction) return null;
    const attachments: AttachmentRecord[] = [];
    const attachmentRepo = new AttachmentRepository(this.db);
    for (const attachmentId of await repo.attachmentIds(id)) {
      const record = await attachmentRepo.get(attachmentId);
      if (record) attachments.push(record);
    }
    return {
      transaction,
      participants: await repo.participants(id),
      attachments,
      refunded: await repo.refundedTotal(id),
    };
  }

  /** Encrypts and stores a receipt, then links it to the transaction. */
  async attach(transactionId: number, data: Bytes, mimeType: string): Promise<AttachmentRecord> {
    const transaction = await new TransactionRepository(this.db).get(transactionId);
    if (transaction?.status !== 'active')
      throw new TransactionError('This transaction cannot take attachments.', 'not-found');
    const attachments = new AttachmentService(this.db, this.files, this.now);
    const record = await attachments.store(data, mimeType);
    try {
      await this.db.transaction((tx) =>
        new TransactionRepository(tx).linkAttachment(transactionId, record.id, this.iso()),
      );
    } catch (error) {
      await attachments.delete(record.id);
      throw error;
    }
    return record;
  }

  async removeAttachment(transactionId: number, attachmentId: string): Promise<void> {
    await this.db.transaction((tx) =>
      new TransactionRepository(tx).unlinkAttachment(transactionId, attachmentId),
    );
    await new AttachmentService(this.db, this.files, this.now).delete(attachmentId);
  }

  async readAttachment(attachmentId: string): Promise<{ record: AttachmentRecord; data: Bytes }> {
    return new AttachmentService(this.db, this.files, this.now).read(attachmentId);
  }
}
