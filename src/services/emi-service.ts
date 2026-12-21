import dayjs from 'dayjs';
import { isLedgerDate } from '@/domain/accounting/journal';
import type { LedgerDate } from '@/domain/accounting/types';
import {
  buildSchedule,
  dueDateAfter,
  EMI_TYPES,
  instalmentState,
  isReminderTime,
  parseReminderDays,
  type EmiType,
  type InstalmentState,
} from '@/domain/emi/schedule';
import { MAX_ABS_PAISE } from '@/domain/money/money';
import { methodFitsAccount } from '@/domain/transactions/types';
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
import { CategoryRepository } from '@/infrastructure/database/repositories/category-repository';
import {
  EMI_DOCUMENT_LABELS,
  EmiRepository,
  type EmiDocumentLabel,
  type EmiEventRecord,
  type EmiInstalmentRecord,
  type EmiPlanRecord,
  type EmiReminderSettings,
} from '@/infrastructure/database/repositories/emi-repository';
import { PaymentMethodRepository } from '@/infrastructure/database/repositories/payment-method-repository';
import type { FileStore } from '@/infrastructure/storage/file-store';
import { todayLocal } from '@/utils/dates';
import { AccountBalanceService } from './account-balance-service';
import { AttachmentService } from './attachment-service';
import { CreditCardService } from './credit-card-service';
import { TransactionService } from './transaction-service';

export type {
  EmiDocumentLabel,
  EmiEventRecord,
  EmiInstalmentRecord,
  EmiPlanRecord,
  EmiReminderSettings,
} from '@/infrastructure/database/repositories/emi-repository';
export type { AttachmentRecord } from '@/infrastructure/database/repositories/attachment-repository';
export { EMI_DOCUMENT_LABELS } from '@/infrastructure/database/repositories/emi-repository';

export class EmiError extends Error {
  constructor(
    message: string,
    readonly reason: 'not-found' | 'invalid' | 'not-unpaid' | 'closed' | 'has-history',
  ) {
    super(message);
    this.name = 'EmiError';
  }
}

export interface EmiPlanInput {
  name: string;
  emiType: EmiType;
  lender?: string | null | undefined;
  purchaseDate: LedgerDate;
  price: number;
  downPayment: number;
  /** Where the down payment came from; required when there is one. */
  downPaymentAccountId?: number | null | undefined;
  downPaymentMethodId?: number | null | undefined;
  categoryId: number;
  sourceAccountId: number;
  paymentMethodId: number;
  emi: number;
  tenure: number;
  firstDueDate: LedgerDate;
  payDay: number;
  annualRateBps?: number | null | undefined;
  totalInterest?: number | null | undefined;
  processingFee?: number | null | undefined;
  otherCharges?: number | null | undefined;
  notes?: string | null | undefined;
  reminders?: Partial<EmiReminderSettings> | undefined;
}

export type EmiPlanEdit = Pick<
  EmiPlanInput,
  | 'name'
  | 'lender'
  | 'categoryId'
  | 'emi'
  | 'payDay'
  | 'annualRateBps'
  | 'totalInterest'
  | 'processingFee'
  | 'otherCharges'
  | 'notes'
>;

export type ChargeKind = 'bounce' | 'late_fee' | 'foreclosure' | 'other';
export const CHARGE_KINDS: readonly ChargeKind[] = ['bounce', 'late_fee', 'foreclosure', 'other'];
export const CHARGE_LABEL: Record<ChargeKind, string> = {
  bounce: 'Bounce charges',
  late_fee: 'Late payment fee',
  foreclosure: 'Foreclosure charges',
  other: 'Other charges',
};

export interface ChargeInput {
  kind: ChargeKind;
  amount: number;
}

export interface InstalmentView extends EmiInstalmentRecord {
  state: InstalmentState;
}

export interface EmiPlanView {
  plan: EmiPlanRecord;
  sourceName: string;
  sourceKind: AccountRecord['kind'];
  categoryName: string;
  /** Every instalment, including those replaced by a revised schedule or closed early. */
  instalments: InstalmentView[];
  /** The live schedule: pending, paid and bounced. */
  schedule: InstalmentView[];
  paidCount: number;
  remainingCount: number;
  /** Instalments paid, in paise. */
  totalPaid: number;
  /** Extra payments towards the principal. */
  prepaid: number;
  /** Charges paid (bounce, late, foreclosure and others). */
  chargesPaid: number;
  /** What is still to pay: the unpaid instalments. */
  outstanding: number;
  next: InstalmentView | null;
  overdue: InstalmentView[];
}

export interface EmiDetail extends EmiPlanView {
  events: EmiEventRecord[];
  attachments: (AttachmentRecord & { label: EmiDocumentLabel; note: string | null })[];
  /** The source account's recorded balance (bank, cash) or available credit (card), for warnings. */
  sourceAvailable: number;
}

export interface CardEmiSummary {
  planId: number;
  cardId: number;
  cardName: string;
  description: string;
  months: number;
  billedCount: number;
  principalRemaining: number;
  /** The next statement's instalment: principal, interest and GST. */
  nextAmount: number | null;
  nextStatementDate: LedgerDate | null;
}

export interface EmiOverview {
  /** Still to pay across active plans. */
  outstanding: number;
  /** All instalments due this month (paid or not). */
  thisMonth: number;
  /** Unpaid instalments due in the next 30 days. */
  upcoming: { plan: EmiPlanRecord; instalment: InstalmentView }[];
  /** Overdue and bounced instalments. */
  overdue: { plan: EmiPlanRecord; instalment: InstalmentView }[];
  active: EmiPlanView[];
  completed: EmiPlanView[];
  closedEarly: EmiPlanView[];
  cardPlans: CardEmiSummary[];
}

const DEFAULT_REMINDERS: EmiReminderSettings = {
  on: true,
  paused: false,
  days: '1,3',
  time: '09:00',
  overdueDaily: true,
};

function money(value: number | null | undefined, what: string, allowZero = false): number {
  if (
    value == null ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > MAX_ABS_PAISE ||
    (!allowZero && value === 0)
  )
    throw new EmiError(`Enter ${what}.`, 'invalid');
  return value;
}

function optionalMoney(value: number | null | undefined, what: string): number | null {
  if (value == null) return null;
  return money(value, what, true);
}

function text(value: string | null | undefined, max: number, what: string): string | null {
  const t = value?.trim() ?? '';
  if (t === '') return null;
  if (t.length > max) throw new EmiError(`Shorten ${what} to ${String(max)} characters.`, 'invalid');
  return t;
}

function date(value: string, what: string): LedgerDate {
  if (!isLedgerDate(value)) throw new EmiError(`Choose ${what}.`, 'invalid');
  return value;
}

/**
 * EMI plans for purchases financed by a bank loan or a merchant (owner's request, December 2026;
 * docs/ACCOUNTING_CONVENTIONS.md §4i). Spending is recorded as it is paid: the down payment, each
 * confirmed instalment, extra payments, charges and an early settlement are expense transactions,
 * paid from the plan's own source. What is still to pay is tracked by the plan, outside the
 * ledger, and counted as a liability in net worth. Nothing is ever recorded because a date passed:
 * a payment is recorded only when the person confirms it.
 */
export class EmiService {
  private readonly transactions: TransactionService;
  private readonly cards: CreditCardService;

  constructor(
    private readonly db: SqlDriver,
    private readonly files: FileStore,
    private readonly now: () => number = () => Date.now(),
    private readonly today: () => LedgerDate = todayLocal,
  ) {
    this.transactions = new TransactionService(db, files, now);
    this.cards = new CreditCardService(db, files, now);
  }

  private iso(): string {
    return new Date(this.now()).toISOString();
  }

  private attachmentsService(): AttachmentService {
    return new AttachmentService(this.db, this.files, this.now);
  }

  // Validation

  private async checkSource(tx: SqlExecutor, accountId: number, methodId: number): Promise<AccountRecord> {
    const account = await new AccountRepository(tx).get(accountId);
    if (!account?.isActive) throw new EmiError('Choose an active account or card to pay from.', 'invalid');
    const method = await new PaymentMethodRepository(tx).get(methodId);
    if (!method?.isEnabled || !methodFitsAccount(method.kind, account.kind))
      throw new EmiError(`Choose a payment method that works with ${account.name}.`, 'invalid');
    return account;
  }

  private async checkCategory(tx: SqlExecutor, categoryId: number): Promise<string> {
    const category = await new CategoryRepository(tx).get(categoryId);
    if (category?.kind !== 'expense' || !category.isEnabled)
      throw new EmiError('Choose a spending category.', 'invalid');
    return category.name;
  }

  private cleanReminders(
    r: Partial<EmiReminderSettings> | undefined,
    base = DEFAULT_REMINDERS,
  ): EmiReminderSettings {
    const merged = { ...base, ...r };
    if (!isReminderTime(merged.time)) throw new EmiError('Choose a reminder time.', 'invalid');
    return { ...merged, days: parseReminderDays(merged.days).join(',') };
  }

  private async planRecord(db: SqlExecutor, id: number): Promise<EmiPlanRecord> {
    const plan = await new EmiRepository(db).plan(id);
    if (!plan) throw new EmiError('This EMI plan no longer exists.', 'not-found');
    return plan;
  }

  private async activePlan(db: SqlExecutor, id: number): Promise<EmiPlanRecord> {
    const plan = await this.planRecord(db, id);
    if (plan.status === 'closed_early')
      throw new EmiError('This plan was closed early, so it can no longer change.', 'closed');
    return plan;
  }

  private async unpaidInstalment(db: SqlExecutor, planId: number, id: number): Promise<EmiInstalmentRecord> {
    const i = await new EmiRepository(db).instalment(id);
    if (i?.planId !== planId) throw new EmiError('This instalment no longer exists.', 'not-found');
    if (i.status !== 'pending' && i.status !== 'bounced')
      throw new EmiError(
        i.status === 'paid' ? 'This instalment is already paid.' : 'This instalment is no longer due.',
        'not-unpaid',
      );
    return i;
  }

  /** An expense from the plan's source, in the given category, inside the caller's transaction. */
  private async expense(
    tx: SqlExecutor,
    plan: EmiPlanRecord,
    input: {
      date: LedgerDate;
      amount: number;
      categoryId?: number;
      description: string;
      notes?: string | null;
    },
  ): Promise<number> {
    return this.transactions.createIn(tx, {
      type: 'expense',
      date: input.date,
      amount: input.amount,
      accountId: plan.sourceAccountId,
      categoryId: input.categoryId ?? plan.categoryId,
      paymentMethodId: plan.paymentMethodId,
      description: input.description,
      ...(input.notes ? { notes: input.notes } : {}),
    });
  }

  private async recordCharges(
    tx: SqlExecutor,
    plan: EmiPlanRecord,
    charges: readonly ChargeInput[],
    input: {
      date: LedgerDate;
      categoryId: number | null | undefined;
      instalmentId?: number | null;
      context: string;
    },
  ): Promise<void> {
    const real = charges.filter((c) => c.amount > 0);
    if (real.length === 0) return;
    if (input.categoryId == null) throw new EmiError('Choose a category for the charges.', 'invalid');
    await this.checkCategory(tx, input.categoryId);
    const repo = new EmiRepository(tx);
    for (const c of real) {
      if (!CHARGE_KINDS.includes(c.kind)) throw new EmiError('Choose what the charge is for.', 'invalid');
      money(c.amount, 'the charge');
      const transactionId = await this.expense(tx, plan, {
        date: input.date,
        amount: c.amount,
        categoryId: input.categoryId,
        description: `${plan.name}: ${CHARGE_LABEL[c.kind].toLowerCase()}${input.context}`,
      });
      await repo.addEvent({
        planId: plan.id,
        instalmentId: input.instalmentId ?? null,
        kind: 'charge',
        date: input.date,
        amount: c.amount,
        transactionId,
        details: { charge: c.kind },
        now: this.iso(),
      });
    }
  }

  /** Marks the plan completed when nothing is left unpaid, or active again when something is. */
  private async settleStatus(tx: SqlExecutor, plan: EmiPlanRecord): Promise<void> {
    if (plan.status === 'closed_early') return;
    const unpaid = (await new EmiRepository(tx).instalments(plan.id)).some(
      (i) => i.status === 'pending' || i.status === 'bounced',
    );
    const status = unpaid ? 'active' : 'completed';
    if (status !== plan.status) await new EmiRepository(tx).setStatus(plan.id, status, null, this.iso());
  }

  // Reading

  private async view(db: SqlExecutor, plan: EmiPlanRecord, today: LedgerDate): Promise<EmiPlanView> {
    const repo = new EmiRepository(db);
    const account = await new AccountRepository(db).get(plan.sourceAccountId);
    const category = await new CategoryRepository(db).get(plan.categoryId);
    const instalments = (await repo.instalments(plan.id)).map((i) => ({
      ...i,
      state: instalmentState(i, today),
    }));
    const schedule = instalments.filter(
      (i) => i.status === 'pending' || i.status === 'paid' || i.status === 'bounced',
    );
    const unpaid = schedule
      .filter((i) => i.status !== 'paid')
      .sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : a.number - b.number));
    const events = await repo.events(plan.id);
    const sum = (list: { amount: number | null }[]) => list.reduce((s, e) => s + (e.amount ?? 0), 0);
    return {
      plan,
      sourceName: account?.name ?? 'Unknown account',
      sourceKind: account?.kind ?? 'bank',
      categoryName: category?.name ?? 'Unknown category',
      instalments,
      schedule,
      paidCount: schedule.filter((i) => i.status === 'paid').length,
      remainingCount: unpaid.length,
      totalPaid: schedule.filter((i) => i.status === 'paid').reduce((s, i) => s + i.amount, 0),
      prepaid: sum(events.filter((e) => e.kind === 'prepayment')),
      chargesPaid: sum(events.filter((e) => e.kind === 'charge')),
      outstanding: unpaid.reduce((s, i) => s + i.amount, 0),
      next: unpaid[0] ?? null,
      overdue: unpaid.filter((i) => i.state === 'overdue' || i.state === 'bounced'),
    };
  }

  async plans(today = this.today()): Promise<EmiPlanView[]> {
    const out: EmiPlanView[] = [];
    for (const plan of await new EmiRepository(this.db).plans())
      out.push(await this.view(this.db, plan, today));
    return out;
  }

  async plan(id: number, today = this.today()): Promise<EmiDetail> {
    const plan = await this.planRecord(this.db, id);
    const view = await this.view(this.db, plan, today);
    const repo = new EmiRepository(this.db);
    const attachmentRepo = new AttachmentRepository(this.db);
    const attachments: EmiDetail['attachments'] = [];
    for (const link of await repo.attachments(id)) {
      const record = await attachmentRepo.get(link.attachmentId);
      if (record) attachments.push({ ...record, label: link.label, note: link.note });
    }
    return {
      ...view,
      events: await repo.events(id),
      attachments,
      sourceAvailable: await this.available(this.db, plan.sourceAccountId, today),
    };
  }

  /** The recorded balance of a bank or cash account, or a card's available credit. */
  private async available(db: SqlExecutor, accountId: number, today: LedgerDate): Promise<number> {
    const account = await new AccountRepository(db).get(accountId);
    if (!account) return 0;
    if (account.kind === 'credit_card') return (await this.cards.summary(account.id, today)).available;
    return new AccountBalanceService(db).balance(account.ledgerAccountId);
  }

  async availableFor(accountId: number, today = this.today()): Promise<number> {
    return this.available(this.db, accountId, today);
  }

  async overview(today = this.today()): Promise<EmiOverview> {
    const views = await this.plans(today);
    const active = views.filter((v) => v.plan.status === 'active');
    const month = today.slice(0, 7);
    const soon = dayjs(today).add(30, 'day').format('YYYY-MM-DD');
    const upcoming: EmiOverview['upcoming'] = [];
    const overdue: EmiOverview['overdue'] = [];
    for (const v of active)
      for (const i of v.schedule) {
        if (i.status === 'paid') continue;
        if (i.state === 'overdue' || i.state === 'bounced') overdue.push({ plan: v.plan, instalment: i });
        else if (i.dueDate <= soon) upcoming.push({ plan: v.plan, instalment: i });
      }
    const byDate = (a: { instalment: InstalmentView }, b: { instalment: InstalmentView }) =>
      a.instalment.dueDate < b.instalment.dueDate ? -1 : a.instalment.dueDate > b.instalment.dueDate ? 1 : 0;
    return {
      outstanding: active.reduce((s, v) => s + v.outstanding, 0),
      thisMonth: active.reduce(
        (s, v) => s + v.schedule.filter((i) => i.dueDate.startsWith(month)).reduce((t, i) => t + i.amount, 0),
        0,
      ),
      upcoming: upcoming.sort(byDate),
      overdue: overdue.sort(byDate),
      active,
      completed: views.filter((v) => v.plan.status === 'completed'),
      closedEarly: views.filter((v) => v.plan.status === 'closed_early'),
      cardPlans: await this.cardPlans(today),
    };
  }

  /** Card EMI plans, which stay with their card and are billed on its statements. */
  private async cardPlans(today: LedgerDate): Promise<CardEmiSummary[]> {
    const out: CardEmiSummary[] = [];
    const cards = (await new AccountRepository(this.db).list()).filter((a) => a.kind === 'credit_card');
    for (const card of cards) {
      for (const p of await this.cards.emiPlans(card.id, today)) {
        if (p.principalRemaining <= 0) continue;
        const next = p.installments.find((i) => i.statementDate >= today) ?? null;
        out.push({
          planId: p.plan.id,
          cardId: card.id,
          cardName: card.name,
          description: p.plan.description,
          months: p.plan.months,
          billedCount: p.billedCount,
          principalRemaining: p.principalRemaining,
          nextAmount: next ? next.principal + next.interest + next.gst : null,
          nextStatementDate: next?.statementDate ?? null,
        });
      }
    }
    return out;
  }

  /** What is still to pay on every plan at the end of a date, for the balance sheet. */
  async outstandingAsOf(asOf?: LedgerDate): Promise<number> {
    return new EmiRepository(this.db).outstandingAsOf(asOf);
  }

  async planOfTransaction(transactionId: number): Promise<number | null> {
    return new EmiRepository(this.db).planOfTransaction(transactionId);
  }

  // Creating and editing

  async create(input: EmiPlanInput): Promise<number> {
    const name = text(input.name, 80, 'the name');
    if (!name) throw new EmiError('Name the purchase.', 'invalid');
    if (!EMI_TYPES.includes(input.emiType)) throw new EmiError('Choose the kind of EMI.', 'invalid');
    const purchaseDate = date(input.purchaseDate, 'the purchase date');
    const price = money(input.price, 'the product price');
    const downPayment = money(input.downPayment, 'the down payment, or 0', true);
    if (downPayment >= price)
      throw new EmiError(
        'The down payment must be less than the price; otherwise there is nothing to finance.',
        'invalid',
      );
    const emi = money(input.emi, 'the EMI amount');
    if (!Number.isInteger(input.tenure) || input.tenure < 1 || input.tenure > 600)
      throw new EmiError('Enter the number of instalments, from 1 to 600.', 'invalid');
    const firstDueDate = date(input.firstDueDate, 'the first EMI date');
    if (firstDueDate < purchaseDate)
      throw new EmiError('The first EMI can’t be before the purchase.', 'invalid');
    if (!Number.isInteger(input.payDay) || input.payDay < 1 || input.payDay > 31)
      throw new EmiError('Choose the monthly payment day, from 1 to 31.', 'invalid');
    const rate = input.annualRateBps ?? null;
    if (rate !== null && (!Number.isInteger(rate) || rate < 0 || rate > 10_000))
      throw new EmiError('Enter an interest rate from 0% to 100% a year.', 'invalid');
    const totalInterest = optionalMoney(input.totalInterest, 'the total interest');
    const processingFee = optionalMoney(input.processingFee, 'the processing fee');
    const otherCharges = optionalMoney(input.otherCharges, 'the other charges');
    const lender = text(input.lender, 60, 'the lender');
    const notes = text(input.notes, 2000, 'the notes');
    const reminders = this.cleanReminders(input.reminders);

    return this.db.transaction(async (tx) => {
      await this.checkCategory(tx, input.categoryId);
      await this.checkSource(tx, input.sourceAccountId, input.paymentMethodId);
      const repo = new EmiRepository(tx);
      const now = this.iso();
      const id = await repo.insertPlan({
        name,
        emiType: input.emiType,
        lender,
        purchaseDate,
        price,
        downPayment,
        categoryId: input.categoryId,
        sourceAccountId: input.sourceAccountId,
        paymentMethodId: input.paymentMethodId,
        emi,
        tenure: input.tenure,
        firstDueDate,
        payDay: input.payDay,
        annualRateBps: rate,
        totalInterest,
        processingFee,
        otherCharges,
        notes,
        reminders,
        now,
      });
      const schedule = buildSchedule({
        firstDue: firstDueDate,
        payDay: input.payDay,
        count: input.tenure,
        amount: emi,
      });
      for (const s of schedule)
        await repo.insertInstalment({
          planId: id,
          number: s.number,
          dueDate: s.dueDate,
          amount: s.amount,
          now,
        });
      await repo.addEvent({
        planId: id,
        kind: 'created',
        date: purchaseDate,
        amount: price,
        outstandingDelta: emi * input.tenure,
        details: { financed: price - downPayment, tenure: input.tenure, emi },
        now,
      });
      if (downPayment > 0) {
        const accountId = input.downPaymentAccountId ?? null;
        const methodId = input.downPaymentMethodId ?? null;
        if (accountId === null || methodId === null)
          throw new EmiError('Choose where the down payment was paid from.', 'invalid');
        await this.checkSource(tx, accountId, methodId);
        const transactionId = await this.transactions.createIn(tx, {
          type: 'expense',
          date: purchaseDate,
          amount: downPayment,
          accountId,
          categoryId: input.categoryId,
          paymentMethodId: methodId,
          description: `${name}: down payment`,
        });
        await repo.setDownPaymentTransaction(id, transactionId, now);
        await repo.addEvent({
          planId: id,
          kind: 'down_payment',
          date: purchaseDate,
          amount: downPayment,
          transactionId: null,
          details: { transactionId },
          now,
        });
      }
      return id;
    });
  }

  /**
   * Edits a plan. A new EMI amount or payment day applies to unpaid instalments only; paid ones
   * never change. The change is recorded in the activity.
   */
  async update(id: number, input: EmiPlanEdit): Promise<void> {
    const name = text(input.name, 80, 'the name');
    if (!name) throw new EmiError('Name the purchase.', 'invalid');
    const emi = money(input.emi, 'the EMI amount');
    if (!Number.isInteger(input.payDay) || input.payDay < 1 || input.payDay > 31)
      throw new EmiError('Choose the monthly payment day, from 1 to 31.', 'invalid');
    const rate = input.annualRateBps ?? null;
    if (rate !== null && (!Number.isInteger(rate) || rate < 0 || rate > 10_000))
      throw new EmiError('Enter an interest rate from 0% to 100% a year.', 'invalid');
    await this.db.transaction(async (tx) => {
      const plan = await this.activePlan(tx, id);
      await this.checkCategory(tx, input.categoryId);
      const repo = new EmiRepository(tx);
      const now = this.iso();
      const changes: Record<string, unknown> = {};
      let delta = 0;
      const unpaid = (await repo.instalments(id)).filter(
        (i) => i.status === 'pending' || i.status === 'bounced',
      );
      if (emi !== plan.emi) {
        changes.emi = { from: plan.emi, to: emi };
        for (const i of unpaid) {
          if (i.amount !== plan.emi) continue; // already changed on its own (a revised schedule)
          delta += emi - i.amount;
          await repo.setAmount(i.id, emi, now);
        }
      }
      if (input.payDay !== plan.payDay) {
        changes.payDay = { from: plan.payDay, to: input.payDay };
        for (const i of unpaid) {
          // Only instalments still on their scheduled date move; rescheduled ones stay put.
          if (i.status !== 'pending' || i.dueDate !== i.originalDueDate || i.dueDate < this.today()) continue;
          const moved = dueDateAfter(i.dueDate, input.payDay, 0);
          if (moved !== i.dueDate) await repo.setDueDate(i.id, moved, now);
        }
      }
      for (const key of [
        'name',
        'lender',
        'categoryId',
        'annualRateBps',
        'totalInterest',
        'processingFee',
        'otherCharges',
        'notes',
      ] as const) {
        const before = plan[key];
        const after =
          key === 'name'
            ? name
            : key === 'lender'
              ? text(input.lender, 60, 'the lender')
              : key === 'notes'
                ? text(input.notes, 2000, 'the notes')
                : key === 'categoryId'
                  ? input.categoryId
                  : key === 'annualRateBps'
                    ? rate
                    : optionalMoney(input[key], 'the amount');
        if (before !== after) changes[key] = { from: before, to: after };
      }
      await repo.updatePlan(
        id,
        {
          name,
          lender: text(input.lender, 60, 'the lender'),
          categoryId: input.categoryId,
          emi,
          payDay: input.payDay,
          annualRateBps: rate,
          totalInterest: optionalMoney(input.totalInterest, 'the total interest'),
          processingFee: optionalMoney(input.processingFee, 'the processing fee'),
          otherCharges: optionalMoney(input.otherCharges, 'the other charges'),
          notes: text(input.notes, 2000, 'the notes'),
        },
        now,
      );
      if (Object.keys(changes).length > 0)
        await repo.addEvent({
          planId: id,
          kind: 'edited',
          date: this.today(),
          outstandingDelta: delta,
          details: { changes: Object.keys(changes) },
          now,
        });
    });
  }

  async setReminders(id: number, reminders: Partial<EmiReminderSettings>): Promise<void> {
    await this.db.transaction(async (tx) => {
      const plan = await this.planRecord(tx, id);
      await new EmiRepository(tx).setReminders(
        id,
        this.cleanReminders(reminders, plan.reminders),
        this.iso(),
      );
    });
  }

  /**
   * Removes a plan that has nothing paid on it yet (no instalment, extra payment, charge or
   * closure), with its down payment. Anything with history must be closed early instead, so no
   * recorded payment ever disappears.
   */
  async delete(id: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      const plan = await this.planRecord(tx, id);
      const repo = new EmiRepository(tx);
      const history = (await repo.events(id)).some((e) =>
        ['paid', 'charge', 'prepayment', 'closed_early', 'bounced'].includes(e.kind),
      );
      if (history)
        throw new EmiError(
          'This plan has payments or charges recorded. Close it early instead; its history is kept.',
          'has-history',
        );
      if ((await repo.attachments(id)).length > 0)
        throw new EmiError('Remove the plan’s documents first.', 'has-history');
      if (plan.downPaymentTransactionId !== null) {
        const t = plan.downPaymentTransactionId;
        await repo.setDownPaymentTransaction(id, null, this.iso());
        await this.transactions.deleteForEmiIn(tx, t);
      }
      await repo.deletePlan(id);
    });
  }

  // Paying

  /**
   * Records a confirmed instalment payment: exactly one expense from the plan's own source, linked
   * to the instalment, in one database transaction. A second confirmation of the same instalment is
   * refused, and if anything fails nothing is marked paid. Instalments are paid in full only.
   */
  async pay(
    planId: number,
    instalmentId: number,
    input: { date: LedgerDate; reference?: string | null; note?: string | null },
  ): Promise<number> {
    const paidOn = date(input.date, 'the payment date');
    const reference = text(input.reference, 60, 'the reference');
    const note = text(input.note, 200, 'the note');
    return this.db.transaction(async (tx) => {
      const plan = await this.activePlan(tx, planId);
      const i = await this.unpaidInstalment(tx, planId, instalmentId);
      const total = plan.tenure;
      const notes = [reference ? `Ref ${reference}` : null, note].filter(Boolean).join('. ');
      const transactionId = await this.expense(tx, plan, {
        date: paidOn,
        amount: i.amount,
        description: `${plan.name}: EMI ${String(i.number)} of ${String(total)}`,
        notes: notes || null,
      });
      const repo = new EmiRepository(tx);
      const now = this.iso();
      if (!(await repo.markPaid(i.id, { paidOn, transactionId, reference, note, now })))
        throw new EmiError('This instalment is already paid.', 'not-unpaid');
      await repo.addEvent({
        planId,
        instalmentId: i.id,
        kind: 'paid',
        date: paidOn,
        amount: i.amount,
        transactionId,
        outstandingDelta: -i.amount,
        details: reference ? { reference } : null,
        now,
      });
      await this.settleStatus(tx, plan);
      return transactionId;
    });
  }

  /** Undoes a payment recorded by mistake: its expense is reversed and the instalment is unpaid again. */
  async undoPayment(planId: number, instalmentId: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      const plan = await this.activePlan(tx, planId);
      const repo = new EmiRepository(tx);
      const i = await repo.instalment(instalmentId);
      if (i?.planId !== planId || i.status !== 'paid' || i.transactionId === null)
        throw new EmiError('This instalment is not paid.', 'not-unpaid');
      const transactionId = i.transactionId;
      const now = this.iso();
      if (!(await repo.markUnpaid(i.id, now)))
        throw new EmiError('This instalment is not paid.', 'not-unpaid');
      await repo.clearEventTransaction(transactionId);
      await this.transactions.deleteForEmiIn(tx, transactionId);
      await repo.addEvent({
        planId,
        instalmentId: i.id,
        kind: 'payment_undone',
        date: i.paidOn ?? this.today(),
        amount: i.amount,
        outstandingDelta: i.amount,
        now,
      });
      await this.settleStatus(tx, plan);
    });
  }

  /**
   * Records a bounced or failed payment. The instalment stays unpaid (bounced), on its own date;
   * nothing moves to next month. Bank charges are separate expenses.
   */
  async bounce(
    planId: number,
    instalmentId: number,
    input: {
      date: LedgerDate;
      kind: 'bounced' | 'failed';
      reason?: string | null;
      notes?: string | null;
      charges?: readonly ChargeInput[];
      chargeCategoryId?: number | null;
    },
  ): Promise<void> {
    const failedOn = date(input.date, 'the date it failed');
    const reason = text(input.reason, 120, 'the reason');
    const notes = text(input.notes, 300, 'the notes');
    await this.db.transaction(async (tx) => {
      const plan = await this.activePlan(tx, planId);
      const i = await this.unpaidInstalment(tx, planId, instalmentId);
      const repo = new EmiRepository(tx);
      const now = this.iso();
      await repo.markBounced(i.id, now);
      await repo.addEvent({
        planId,
        instalmentId: i.id,
        kind: 'bounced',
        date: failedOn,
        amount: i.amount,
        details: { kind: input.kind, ...(reason ? { reason } : {}), ...(notes ? { notes } : {}) },
        now,
      });
      await this.recordCharges(tx, plan, input.charges ?? [], {
        date: failedOn,
        categoryId: input.chargeCategoryId,
        instalmentId: i.id,
        context: ` (EMI ${String(i.number)})`,
      });
    });
  }

  /** Moves an unpaid instalment to a new date. Its original date is kept; nothing else moves. */
  async reschedule(
    planId: number,
    instalmentId: number,
    newDate: LedgerDate,
    reason?: string | null,
  ): Promise<void> {
    const to = date(newDate, 'the new date');
    const why = text(reason, 120, 'the reason');
    await this.db.transaction(async (tx) => {
      await this.activePlan(tx, planId);
      const i = await this.unpaidInstalment(tx, planId, instalmentId);
      if (to === i.dueDate) throw new EmiError('Choose a different date.', 'invalid');
      const repo = new EmiRepository(tx);
      const now = this.iso();
      await repo.setDueDate(i.id, to, now);
      await repo.addEvent({
        planId,
        instalmentId: i.id,
        kind: 'rescheduled',
        date: this.today(),
        details: { from: i.dueDate, to, original: i.originalDueDate, ...(why ? { reason: why } : {}) },
        now,
      });
    });
  }

  /**
   * An extra payment towards the principal, then the lender's revised schedule as the person
   * enters it: the same EMI for fewer months ('tenure'), or a lower EMI for the same months ('emi').
   * The app never works out the lender's new terms itself. Unpaid instalments due after the payment
   * are replaced (kept as history); overdue and bounced ones stay as they are.
   */
  async prepay(
    planId: number,
    input: {
      date: LedgerDate;
      amount: number;
      reference?: string | null;
      notes?: string | null;
      revise: { mode: 'tenure'; remaining: number } | { mode: 'emi'; emi: number };
    },
  ): Promise<void> {
    const paidOn = date(input.date, 'the payment date');
    const amount = money(input.amount, 'the extra payment');
    const reference = text(input.reference, 60, 'the reference');
    const notes = text(input.notes, 300, 'the notes');
    await this.db.transaction(async (tx) => {
      const plan = await this.activePlan(tx, planId);
      const repo = new EmiRepository(tx);
      const now = this.iso();
      const all = await repo.instalments(planId);
      const future = all
        .filter((i) => i.status === 'pending' && i.dueDate > paidOn)
        .sort((a, b) => a.number - b.number);
      const first = future[0];
      if (!first) throw new EmiError('There are no future instalments left to revise.', 'invalid');
      const oldTotal = future.reduce((s, i) => s + i.amount, 0);
      if (amount > oldTotal)
        throw new EmiError(
          'The extra payment is more than is left to pay. Close the plan early instead.',
          'invalid',
        );
      let count: number;
      let emi: number;
      if (input.revise.mode === 'tenure') {
        count = input.revise.remaining;
        emi = plan.emi;
        if (!Number.isInteger(count) || count < 1 || count > future.length)
          throw new EmiError(`Enter the instalments left, from 1 to ${String(future.length)}.`, 'invalid');
      } else {
        count = future.length;
        emi = money(input.revise.emi, 'the revised EMI');
      }
      const notesText = [reference ? `Ref ${reference}` : null, notes].filter(Boolean).join('. ');
      const transactionId = await this.expense(tx, plan, {
        date: paidOn,
        amount,
        description: `${plan.name}: extra payment towards the principal`,
        notes: notesText || null,
      });
      await repo.addEvent({
        planId,
        kind: 'prepayment',
        date: paidOn,
        amount,
        transactionId,
        details: reference ? { reference } : null,
        now,
      });
      await repo.retire(
        future.map((i) => i.id),
        'replaced',
        now,
      );
      const fresh = buildSchedule({
        firstDue: first.dueDate,
        payDay: plan.payDay,
        count,
        amount: emi,
        firstNumber: first.number,
      });
      for (const s of fresh)
        await repo.insertInstalment({ planId, number: s.number, dueDate: s.dueDate, amount: s.amount, now });
      const paidOrOther = all.filter(
        (i) =>
          !future.includes(i) && (i.status === 'paid' || i.status === 'pending' || i.status === 'bounced'),
      ).length;
      await repo.setTenure(planId, paidOrOther + count, emi, now);
      await repo.addEvent({
        planId,
        kind: 'revised',
        date: paidOn,
        outstandingDelta: count * emi - oldTotal,
        details: {
          mode: input.revise.mode,
          from: { count: future.length, emi: plan.emi },
          to: { count, emi },
          effective: first.dueDate,
        },
        now,
      });
    });
  }

  /**
   * Closes a plan early with the settlement the lender asked for. Charges are separate expenses.
   * Unpaid instalments stay as history, marked closed early; reminders stop.
   */
  async closeEarly(
    planId: number,
    input: {
      date: LedgerDate;
      settlement: number;
      charges?: readonly ChargeInput[];
      chargeCategoryId?: number | null;
      reference?: string | null;
      notes?: string | null;
    },
  ): Promise<void> {
    const closedOn = date(input.date, 'the closure date');
    const settlement = money(input.settlement, 'the settlement amount');
    const reference = text(input.reference, 60, 'the reference');
    const notes = text(input.notes, 300, 'the notes');
    await this.db.transaction(async (tx) => {
      const plan = await this.activePlan(tx, planId);
      if (plan.status !== 'active') throw new EmiError('Only an active plan can be closed early.', 'closed');
      const repo = new EmiRepository(tx);
      const now = this.iso();
      const unpaid = (await repo.instalments(planId)).filter(
        (i) => i.status === 'pending' || i.status === 'bounced',
      );
      const remaining = unpaid.reduce((s, i) => s + i.amount, 0);
      const notesText = [reference ? `Ref ${reference}` : null, notes].filter(Boolean).join('. ');
      const transactionId = await this.expense(tx, plan, {
        date: closedOn,
        amount: settlement,
        description: `${plan.name}: early closure settlement`,
        notes: notesText || null,
      });
      await this.recordCharges(tx, plan, input.charges ?? [], {
        date: closedOn,
        categoryId: input.chargeCategoryId,
        context: ' (early closure)',
      });
      await repo.retire(
        unpaid.map((i) => i.id),
        'cancelled',
        now,
      );
      await repo.addEvent({
        planId,
        kind: 'closed_early',
        date: closedOn,
        amount: settlement,
        transactionId,
        outstandingDelta: -remaining,
        details: { remaining, ...(reference ? { reference } : {}), ...(notes ? { notes } : {}) },
        now,
      });
      await repo.setStatus(planId, 'closed_early', closedOn, now);
    });
  }

  // Documents

  async attachDocument(
    planId: number,
    data: Bytes,
    mimeType: string,
    label: EmiDocumentLabel,
    note?: string | null,
  ): Promise<AttachmentRecord> {
    if (!EMI_DOCUMENT_LABELS.includes(label)) throw new EmiError('Choose what this document is.', 'invalid');
    const n = text(note, 200, 'the note');
    await this.planRecord(this.db, planId);
    const service = this.attachmentsService();
    const record = await service.store(data, mimeType);
    try {
      await this.db.transaction((tx) =>
        new EmiRepository(tx).linkAttachment(planId, record.id, label, n, this.iso()),
      );
    } catch (error) {
      await service.delete(record.id);
      throw error;
    }
    return record;
  }

  async removeDocument(planId: number, attachmentId: string): Promise<void> {
    const removed = await this.db.transaction((tx) =>
      new EmiRepository(tx).unlinkAttachment(planId, attachmentId),
    );
    if (removed) await this.attachmentsService().delete(attachmentId);
  }

  async readDocument(attachmentId: string): Promise<{ record: AttachmentRecord; data: Bytes }> {
    return this.attachmentsService().read(attachmentId);
  }
}
