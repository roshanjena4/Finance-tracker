import { isLedgerDate } from '@/domain/accounting/journal';
import { MAX_ABS_PAISE } from '@/domain/money/money';
import type { SqlDriver, SqlExecutor } from '@/infrastructure/database/driver';
import { AccountRepository } from '@/infrastructure/database/repositories/account-repository';
import {
  InvestmentRepository,
  type IpoRecord,
  type IpoStatus,
} from '@/infrastructure/database/repositories/investment-repository';
import { PaymentMethodRepository } from '@/infrastructure/database/repositories/payment-method-repository';
import type { FileStore } from '@/infrastructure/storage/file-store';
import { AccountingService } from './accounting-service';
import { InvestmentService } from './investment-service';

export type { IpoRecord, IpoStatus };

export class IpoError extends Error {
  constructor(
    message: string,
    readonly reason: 'not-found' | 'invalid' | 'status',
  ) {
    super(message);
    this.name = 'IpoError';
  }
}

/** Which status can follow which (MASTER_REQUIREMENTS §11, IPO statuses). */
export const NEXT_STATUSES: Readonly<Record<IpoStatus, readonly IpoStatus[]>> = {
  applied: ['amount_blocked', 'allotted', 'partially_allotted', 'not_allotted'],
  amount_blocked: ['allotted', 'partially_allotted', 'not_allotted'],
  allotted: ['listed_holding'],
  partially_allotted: ['refund_pending', 'refund_received', 'listed_holding'],
  not_allotted: ['refund_pending', 'refund_received'],
  refund_pending: ['refund_received'],
  refund_received: [],
  listed_holding: [],
};

/** Statuses during which part of the applied amount is still held back in the bank. */
// 'applied' is left out: the person said the bank has not blocked the amount yet.
const HOLDING_BACK: readonly IpoStatus[] = [
  'amount_blocked',
  'partially_allotted',
  'not_allotted',
  'refund_pending',
];

export function allottedCost(ipo: Pick<IpoRecord, 'allottedUnits' | 'allotmentPricePaise'>): number {
  return ipo.allottedUnits !== null && ipo.allotmentPricePaise !== null
    ? ipo.allottedUnits * ipo.allotmentPricePaise
    : 0;
}

/**
 * The amount still blocked in the bank for this application. Blocked money stays in the bank
 * balance (product decision, 14 December 2026): nothing is posted until allotment, so it can
 * never be counted twice. It is only shown as not available to spend.
 */
export function blockedAmount(ipo: IpoRecord): number {
  if (!HOLDING_BACK.includes(ipo.status)) return 0;
  return Math.max(0, ipo.appliedAmount - allottedCost(ipo));
}

/** IPO applications: blocked funds, allotment, refunds and listing. */
export class IpoService {
  private readonly investments: InvestmentService;

  constructor(
    private readonly db: SqlDriver,
    files: FileStore,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.investments = new InvestmentService(db, files, now);
  }

  private iso(): string {
    return new Date(this.now()).toISOString();
  }

  async apply(input: {
    company: string;
    ipoName?: string;
    applicationDate: string;
    accountId: number;
    appliedAmount: number;
    mandateReference?: string;
    blocked: boolean;
    notes?: string;
  }): Promise<number> {
    const company = input.company.trim();
    if (company.length < 1 || company.length > 100) throw new IpoError('Enter the company name.', 'invalid');
    if (!isLedgerDate(input.applicationDate)) throw new IpoError('Choose the application date.', 'invalid');
    if (
      !Number.isSafeInteger(input.appliedAmount) ||
      input.appliedAmount <= 0 ||
      input.appliedAmount > MAX_ABS_PAISE
    ) {
      throw new IpoError('Enter the amount applied for.', 'invalid');
    }
    return this.db.transaction(async (tx) => {
      const account = await new AccountRepository(tx).get(input.accountId);
      if (!account?.isActive || account.kind !== 'bank')
        throw new IpoError('Choose the bank account the amount is blocked in.', 'invalid');
      return new InvestmentRepository(tx).insertIpo({
        company,
        ipoName: input.ipoName?.trim() ? input.ipoName.trim() : null,
        applicationDate: input.applicationDate,
        accountId: account.id,
        appliedAmount: input.appliedAmount,
        mandateReference: input.mandateReference?.trim() ? input.mandateReference.trim() : null,
        status: input.blocked ? 'amount_blocked' : 'applied',
        notes: input.notes?.trim() ? input.notes.trim() : null,
        now: this.iso(),
      });
    });
  }

  async list(): Promise<IpoRecord[]> {
    return new InvestmentRepository(this.db).listIpos();
  }

  async get(id: number): Promise<IpoRecord> {
    const ipo = await new InvestmentRepository(this.db).getIpo(id);
    if (!ipo) throw new IpoError('This IPO application no longer exists.', 'not-found');
    return ipo;
  }

  /** Moves to a status that needs no money to move: blocked, not allotted, refund pending or received, listed. */
  async setStatus(id: number, status: IpoStatus, extra: { listingPricePaise?: number } = {}): Promise<void> {
    if (status === 'allotted' || status === 'partially_allotted')
      throw new IpoError('Record the allotment with its shares and price.', 'status');
    await this.db.transaction(async (tx) => {
      const repo = new InvestmentRepository(tx);
      const ipo = await repo.getIpo(id);
      if (!ipo) throw new IpoError('This IPO application no longer exists.', 'not-found');
      if (!NEXT_STATUSES[ipo.status].includes(status))
        throw new IpoError('That status cannot follow the current one.', 'status');
      const listing = extra.listingPricePaise;
      if (listing !== undefined && (!Number.isSafeInteger(listing) || listing <= 0))
        throw new IpoError('Enter the listing price.', 'invalid');
      await repo.updateIpo(id, {
        ...ipo,
        status,
        listingPricePaise: listing ?? ipo.listingPricePaise,
        now: this.iso(),
      });
    });
  }

  /**
   * Allotment: the shares become a stock holding, paid for from the bank account the amount was
   * blocked in, all in one transaction. The rest of the blocked amount stays blocked until the
   * refund is received.
   */
  async allot(id: number, input: { units: number; pricePaise: number; date: string }): Promise<number> {
    if (!Number.isSafeInteger(input.units) || input.units <= 0)
      throw new IpoError('Enter the number of shares allotted.', 'invalid');
    if (!Number.isSafeInteger(input.pricePaise) || input.pricePaise <= 0)
      throw new IpoError('Enter the allotment price.', 'invalid');
    if (!isLedgerDate(input.date)) throw new IpoError('Choose the allotment date.', 'invalid');
    return this.db.transaction(async (tx) => {
      const repo = new InvestmentRepository(tx);
      const ipo = await repo.getIpo(id);
      if (!ipo) throw new IpoError('This IPO application no longer exists.', 'not-found');
      if (ipo.status !== 'applied' && ipo.status !== 'amount_blocked')
        throw new IpoError('This application is already settled.', 'status');
      const cost = input.units * input.pricePaise;
      if (!Number.isSafeInteger(cost) || cost > ipo.appliedAmount)
        throw new IpoError('The allotment costs more than the amount applied for.', 'invalid');
      const enabled = (await new PaymentMethodRepository(tx).list()).filter((m) => m.isEnabled);
      // The allotment is a debit from the bank: prefer bank transfer, then any UPI method.
      const method = enabled.find((m) => m.kind === 'bank_transfer') ?? enabled.find((m) => m.kind === 'upi');
      if (!method) throw new IpoError('Turn on a UPI or bank transfer payment method first.', 'invalid');
      const investmentId = await this.createHolding(tx, ipo, input);
      await this.investments.recordInTransaction(tx, investmentId, {
        action: 'buy',
        date: input.date,
        amount: cost,
        accountId: ipo.accountId,
        paymentMethodId: method.id,
        unitsMilli: input.units * 1000,
        description: `IPO allotment: ${ipo.company}`,
      });
      await repo.updateIpo(id, {
        ...ipo,
        status: cost === ipo.appliedAmount ? 'allotted' : 'partially_allotted',
        allottedUnits: input.units,
        allotmentPricePaise: input.pricePaise,
        allotmentDate: input.date,
        investmentId,
        now: this.iso(),
      });
      return investmentId;
    });
  }

  private async createHolding(tx: SqlExecutor, ipo: IpoRecord, input: { date: string }): Promise<number> {
    const ledgerAccountId = await new AccountingService(this.db, this.now).createAccountIn(tx, {
      code: `asset:investment:${globalThis.crypto.randomUUID()}`,
      name: ipo.company,
      type: 'asset',
      subtype: 'investment',
    });
    return new InvestmentRepository(tx).insert({
      type: 'stock',
      name: ipo.company,
      institution: null,
      symbol: null,
      personId: null,
      openedOn: input.date,
      metal: null,
      purity: null,
      weightMg: null,
      ratePerGramPaise: null,
      makingChargesPaise: null,
      gstPaise: null,
      interestRateBps: null,
      maturityDate: null,
      maturityAmountPaise: null,
      installmentPaise: null,
      expectedRepaymentDate: null,
      notes: ipo.ipoName ? `From IPO: ${ipo.ipoName}` : 'From IPO',
      ledgerAccountId,
      now: this.iso(),
    });
  }

  /** Blocked amounts by bank account, for showing what is not available to spend. */
  async blockedByAccount(): Promise<Map<number, number>> {
    const out = new Map<number, number>();
    for (const ipo of await this.list()) {
      const amount = blockedAmount(ipo);
      if (amount > 0) out.set(ipo.accountId, (out.get(ipo.accountId) ?? 0) + amount);
    }
    return out;
  }
}
