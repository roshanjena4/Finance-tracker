import dayjs from 'dayjs';
import { MAX_ABS_PAISE } from '@/domain/money/money';
import {
  dueOccurrences,
  findScheduleProblem,
  firstIndexOnOrAfter,
  occurrenceDate,
  type Frequency,
  type Schedule,
} from '@/domain/recurring/schedule';
import {
  accountKindsFor,
  categoryKindFor,
  methodFitsAccount,
  type TransactionInput,
} from '@/domain/transactions/types';
import { cleanText } from '@/domain/transactions/validation';
import type { SqlDriver, SqlExecutor } from '@/infrastructure/database/driver';
import { AccountRepository } from '@/infrastructure/database/repositories/account-repository';
import { CategoryRepository } from '@/infrastructure/database/repositories/category-repository';
import { PaymentMethodRepository } from '@/infrastructure/database/repositories/payment-method-repository';
import {
  RecurringRepository,
  type PendingRecord,
  type RecurringRuleFields,
  type RecurringRuleRecord,
  type RecurringType,
} from '@/infrastructure/database/repositories/recurring-repository';
import type { FileStore } from '@/infrastructure/storage/file-store';
import { TransactionService } from './transaction-service';

export type {
  PendingRecord,
  RecurringRuleRecord,
  RecurringType,
} from '@/infrastructure/database/repositories/recurring-repository';

export class RecurringError extends Error {
  constructor(
    message: string,
    readonly reason: 'invalid' | 'not-found' | 'not-pending' | 'account' | 'category' | 'payment-method',
  ) {
    super(message);
    this.name = 'RecurringError';
  }
}

export interface RecurringRuleInput {
  name: string;
  type: RecurringType;
  amount: number;
  accountId: number;
  toAccountId: number | null;
  categoryId: number | null;
  paymentMethodId: number;
  description?: string | undefined;
  merchant?: string | undefined;
  notes?: string | undefined;
  frequency: Frequency;
  every: number;
  startDate: string;
  endDate: string | null;
}

export interface RecurringRuleView extends RecurringRuleRecord {
  accountName: string;
  toAccountName: string | null;
  categoryName: string | null;
  /** The next date an entry will be created for; null once the rule has ended. */
  nextDue: string | null;
}

export interface PendingView extends PendingRecord {
  rule: RecurringRuleView;
}

const SCHEDULE_TEXT = {
  every: 'Repeat every 1 to 99 days, weeks, months or years.',
  start: 'Choose a valid first date.',
  'end-before-start': 'The end date must be on or after the first date.',
} as const;

function scheduleOf(
  rule: Pick<RecurringRuleRecord, 'frequency' | 'every' | 'startDate' | 'endDate'>,
): Schedule {
  return { frequency: rule.frequency, every: rule.every, startDate: rule.startDate, endDate: rule.endDate };
}

function dayAfter(date: string): string {
  return dayjs(date).add(1, 'day').format('YYYY-MM-DD');
}

/**
 * Recurring transactions (MASTER_REQUIREMENTS §13). A rule is a template and a schedule. Due
 * occurrences become pending entries, which are not transactions: they have no journal entry and
 * cannot change balances, income, expenses or budgets until the person confirms them. Generation
 * is idempotent (a cursor plus a unique rule-and-date index), so closing or restarting the app at
 * any moment never creates duplicates.
 */
export class RecurringService {
  private readonly transactions: TransactionService;

  constructor(
    private readonly db: SqlDriver,
    files: FileStore,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.transactions = new TransactionService(db, files, now);
  }

  private iso(): string {
    return new Date(this.now()).toISOString();
  }

  private async validate(tx: SqlExecutor, input: RecurringRuleInput, editing?: RecurringRuleRecord) {
    const name = input.name.trim();
    if (name.length < 1 || name.length > 60)
      throw new RecurringError('Give the rule a name (up to 60 characters).', 'invalid');
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0 || input.amount > MAX_ABS_PAISE)
      throw new RecurringError('Enter an amount above zero.', 'invalid');
    const problem = findScheduleProblem(scheduleOf(input));
    if (problem) throw new RecurringError(SCHEDULE_TEXT[problem], 'invalid');

    const accounts = new AccountRepository(tx);
    const account = await accounts.get(input.accountId);
    if (!account?.isActive && editing?.accountId !== input.accountId)
      throw new RecurringError('Choose an active account.', 'account');
    if (!account || !accountKindsFor(input.type, 'account').includes(account.kind))
      throw new RecurringError('That account cannot be used for this kind of entry.', 'account');
    const needsTo = input.type === 'transfer' || input.type === 'card_payment';
    if (needsTo) {
      const to = input.toAccountId !== null ? await accounts.get(input.toAccountId) : null;
      if (!to || to.id === account.id || !accountKindsFor(input.type, 'to').includes(to.kind))
        throw new RecurringError(
          input.type === 'card_payment'
            ? 'Choose the card to pay.'
            : 'Choose a different account to move money to.',
          'account',
        );
    } else if (input.toAccountId !== null)
      throw new RecurringError('Only transfers have a destination.', 'invalid');

    const method = await new PaymentMethodRepository(tx).get(input.paymentMethodId);
    if (!method || (!method.isEnabled && editing?.paymentMethodId !== method.id))
      throw new RecurringError('Choose a payment method that is turned on.', 'payment-method');
    if (!methodFitsAccount(method.kind, account.kind))
      throw new RecurringError(`${method.name} cannot be used with ${account.name}.`, 'payment-method');

    const kind = categoryKindFor(input.type);
    if (kind === null) {
      if (input.categoryId !== null)
        throw new RecurringError('This kind of entry has no category.', 'invalid');
    } else {
      const category =
        input.categoryId !== null ? await new CategoryRepository(tx).get(input.categoryId) : null;
      if (category?.kind !== kind)
        throw new RecurringError('Choose a category of the right kind.', 'category');
      if (!category.isEnabled && editing?.categoryId !== category.id)
        throw new RecurringError(`${category.name} is turned off.`, 'category');
    }
  }

  private fields(input: RecurringRuleInput): RecurringRuleFields {
    return {
      name: input.name.trim(),
      type: input.type,
      amount: input.amount,
      accountId: input.accountId,
      toAccountId: input.toAccountId,
      categoryId: input.categoryId,
      paymentMethodId: input.paymentMethodId,
      description: cleanText(input.description) ?? null,
      merchant: cleanText(input.merchant) ?? null,
      notes: cleanText(input.notes) ?? null,
      frequency: input.frequency,
      every: input.every,
      startDate: input.startDate,
      endDate: input.endDate,
    };
  }

  async create(input: RecurringRuleInput): Promise<number> {
    return this.db.transaction(async (tx) => {
      await this.validate(tx, input);
      return new RecurringRepository(tx).insertRule(this.fields(input), this.iso());
    });
  }

  /**
   * Updates the template and schedule. Entries already created keep their dates. A changed
   * schedule continues after the last date already created, so no date is created twice.
   */
  async update(id: number, input: RecurringRuleInput): Promise<void> {
    await this.db.transaction(async (tx) => {
      const repo = new RecurringRepository(tx);
      const current = await repo.rule(id);
      if (!current) throw new RecurringError('This recurring rule no longer exists.', 'not-found');
      await this.validate(tx, input, current);
      const fields = this.fields(input);
      const scheduleChanged =
        fields.frequency !== current.frequency ||
        fields.every !== current.every ||
        fields.startDate !== current.startDate;
      let nextIndex = current.nextIndex;
      if (scheduleChanged) {
        const last = (await repo.history(id, 1))[0]?.dueDate;
        nextIndex = firstIndexOnOrAfter(scheduleOf(fields), last ? dayAfter(last) : fields.startDate);
      }
      await repo.updateRule(id, fields, nextIndex, this.iso());
    });
  }

  /**
   * Turning a rule off stops new entries. Turning it back on resumes from today: dates while it was
   * off are not created (entries already waiting stay).
   */
  async setEnabled(id: number, enabled: boolean, today: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const repo = new RecurringRepository(tx);
      const rule = await repo.rule(id);
      if (!rule) throw new RecurringError('This recurring rule no longer exists.', 'not-found');
      if (enabled && !rule.isEnabled) {
        await repo.setNextIndex(id, Math.max(rule.nextIndex, firstIndexOnOrAfter(scheduleOf(rule), today)));
      }
      await repo.setEnabled(id, enabled, this.iso());
    });
  }

  /** Deletes the rule and its waiting entries. Transactions already confirmed stay. */
  async delete(id: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      const repo = new RecurringRepository(tx);
      if (!(await repo.rule(id)))
        throw new RecurringError('This recurring rule no longer exists.', 'not-found');
      await repo.deleteRule(id);
    });
  }

  private async views(rules: RecurringRuleRecord[]): Promise<RecurringRuleView[]> {
    const accounts = new Map((await new AccountRepository(this.db).list()).map((a) => [a.id, a.name]));
    const categories = new Map((await new CategoryRepository(this.db).list()).map((c) => [c.id, c.name]));
    return rules.map((r) => {
      const date = occurrenceDate(scheduleOf(r), r.nextIndex);
      return {
        ...r,
        accountName: accounts.get(r.accountId) ?? 'Account',
        toAccountName: r.toAccountId !== null ? (accounts.get(r.toAccountId) ?? 'Account') : null,
        categoryName: r.categoryId !== null ? (categories.get(r.categoryId) ?? null) : null,
        nextDue: !r.isEnabled || (r.endDate !== null && date > r.endDate) ? null : date,
      };
    });
  }

  async list(): Promise<RecurringRuleView[]> {
    return this.views(await new RecurringRepository(this.db).rules());
  }

  async get(id: number): Promise<{ rule: RecurringRuleView; history: PendingRecord[] } | null> {
    const repo = new RecurringRepository(this.db);
    const rule = await repo.rule(id);
    if (!rule) return null;
    const [view] = await this.views([rule]);
    if (!view) return null;
    return { rule: view, history: await repo.history(id) };
  }

  /**
   * Creates a pending entry for every due date not yet created, up to today (missed dates
   * included). Safe to call at any time and any number of times. Returns how many were created.
   */
  async generate(today: string): Promise<number> {
    let created = 0;
    for (const rule of await new RecurringRepository(this.db).rules()) {
      if (!rule.isEnabled) continue;
      created += await this.db.transaction(async (tx) => {
        const repo = new RecurringRepository(tx);
        const fresh = await repo.rule(rule.id);
        if (!fresh?.isEnabled) return 0;
        const { dates, next } = dueOccurrences(scheduleOf(fresh), fresh.nextIndex, today);
        let n = 0;
        const now = this.iso();
        for (const date of dates) if (await repo.insertPending(fresh.id, date, now)) n += 1;
        if (next !== fresh.nextIndex) await repo.setNextIndex(fresh.id, next);
        return n;
      });
    }
    return created;
  }

  async pendingCount(): Promise<number> {
    return new RecurringRepository(this.db).pendingCount();
  }

  async pendingList(): Promise<PendingView[]> {
    const repo = new RecurringRepository(this.db);
    const pending = await repo.pendingList();
    const rules = new Map((await this.views(await repo.rules())).map((r) => [r.id, r]));
    return pending.flatMap((p) => {
      const rule = rules.get(p.ruleId);
      return rule ? [{ ...p, rule }] : [];
    });
  }

  /** The transaction a pending entry would record: the rule's template on the entry's date. */
  async draft(pendingId: number): Promise<{ pending: PendingView; input: TransactionInput }> {
    const all = await this.pendingList();
    const pending = all.find((p) => p.id === pendingId);
    if (!pending) throw new RecurringError('This entry is no longer waiting for review.', 'not-pending');
    const r = pending.rule;
    const base = {
      date: pending.dueDate,
      amount: r.amount,
      accountId: r.accountId,
      paymentMethodId: r.paymentMethodId,
      description: r.description ?? r.name,
      ...(r.merchant ? { merchant: r.merchant } : {}),
      ...(r.notes ? { notes: r.notes } : {}),
    };
    let input: TransactionInput;
    if (r.type === 'transfer' || r.type === 'card_payment') {
      if (r.toAccountId === null) throw new Error('A transfer rule without a destination.');
      input = { ...base, type: r.type, toAccountId: r.toAccountId };
    } else {
      if (r.categoryId === null) throw new Error('A rule without a category.');
      input = { ...base, type: r.type, categoryId: r.categoryId };
    }
    return { pending, input };
  }

  /**
   * Confirms a pending entry as a real transaction: the rule's template, or the person's edited
   * version. The transaction and the entry's new status are saved together, or not at all.
   */
  async confirm(pendingId: number, edited?: TransactionInput): Promise<number> {
    const input = edited ?? (await this.draft(pendingId)).input;
    return this.db.transaction(async (tx) => {
      const repo = new RecurringRepository(tx);
      const pending = await repo.pending(pendingId);
      if (pending?.status !== 'pending')
        throw new RecurringError('This entry is no longer waiting for review.', 'not-pending');
      const transactionId = await this.transactions.createIn(tx, input);
      if (!(await repo.resolve(pendingId, 'confirmed', transactionId, this.iso())))
        throw new RecurringError('This entry is no longer waiting for review.', 'not-pending');
      return transactionId;
    });
  }

  /**
   * Confirms a waiting entry with a different amount, when less or more came in or went out than
   * the rule says (owner's request, December 2026). The rule itself keeps its amount.
   */
  async confirmAmount(pendingId: number, amount: number): Promise<number> {
    if (!Number.isSafeInteger(amount) || amount <= 0)
      throw new RecurringError('Enter an amount more than zero.', 'invalid');
    const { input } = await this.draft(pendingId);
    return this.confirm(pendingId, { ...input, amount });
  }

  async skip(pendingId: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      if (!(await new RecurringRepository(tx).resolve(pendingId, 'skipped', null, this.iso())))
        throw new RecurringError('This entry is no longer waiting for review.', 'not-pending');
    });
  }

  /** Skips every waiting entry due before `date`. Returns how many were skipped. */
  async skipBefore(date: string): Promise<number> {
    return this.db.transaction((tx) => new RecurringRepository(tx).skipPendingBefore(date, this.iso()));
  }
}
