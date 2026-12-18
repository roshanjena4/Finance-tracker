import { isLedgerDate } from '@/domain/accounting/journal';
import { naturalBalance, type AccountSubtype } from '@/domain/accounting/types';
import { investmentEntry, InvestmentRuleError } from '@/domain/investments/posting';
import {
  ACTIONS_BY_TYPE,
  hasUnits,
  isMarketValued,
  marketValue,
  metalPrice,
  movesAccount,
  needsCategory,
  PURITIES,
  type InvestmentAction,
  type InvestmentType,
  type Metal,
} from '@/domain/investments/types';
import { MAX_ABS_PAISE } from '@/domain/money/money';
import { methodFitsAccount } from '@/domain/transactions/types';
import type { Bytes } from '@/infrastructure/crypto/bytes';
import type { SqlDriver, SqlExecutor } from '@/infrastructure/database/driver';
import { AccountRepository } from '@/infrastructure/database/repositories/account-repository';
import type { AttachmentRecord } from '@/infrastructure/database/repositories/attachment-repository';
import { AttachmentRepository } from '@/infrastructure/database/repositories/attachment-repository';
import { CategoryRepository } from '@/infrastructure/database/repositories/category-repository';
import {
  InvestmentRepository,
  type InvestmentRecord,
} from '@/infrastructure/database/repositories/investment-repository';
import { LedgerRepository } from '@/infrastructure/database/repositories/ledger-repository';
import { PaymentMethodRepository } from '@/infrastructure/database/repositories/payment-method-repository';
import { PeopleRepository } from '@/infrastructure/database/repositories/people-repository';
import {
  TransactionRepository,
  type TransactionRecord,
} from '@/infrastructure/database/repositories/transaction-repository';
import type { FileStore } from '@/infrastructure/storage/file-store';
import { AccountingService, SYSTEM_ACCOUNTS } from './accounting-service';
import { AttachmentService } from './attachment-service';

export type { InvestmentRecord };

export const INVESTMENT_LEDGERS = {
  income: 'income:investment',
  gains: 'income:investment-gains',
} as const;

export class InvestmentError extends Error {
  constructor(
    message: string,
    readonly reason:
      'not-found' | 'invalid' | 'closed' | 'not-allowed' | 'too-much' | 'account' | 'category' | 'order',
  ) {
    super(message);
    this.name = 'InvestmentError';
  }
}

export interface EventInput {
  action: InvestmentAction;
  date: string;
  /** Positive paise: money paid, received, credited or charged. */
  amount: number;
  accountId?: number | null;
  paymentMethodId?: number | null;
  categoryId?: number | null;
  /** Stocks and mutual funds: units bought or sold, in thousandths. */
  unitsMilli?: number | null;
  /** Sales of stocks and funds: the profit (negative for a loss), entered by the person. */
  gain?: number | null;
  description?: string;
  notes?: string;
}

export type InitialFunding =
  | {
      funding: 'account';
      date: string;
      amount: number;
      accountId: number;
      paymentMethodId: number;
      unitsMilli?: number | null;
    }
  | { funding: 'existing'; date: string; amount: number; unitsMilli?: number | null }
  | { funding: 'salary'; date: string; amount: number; categoryId: number };

export interface CreateInvestmentInput {
  type: InvestmentType;
  name: string;
  institution?: string | undefined;
  symbol?: string | undefined;
  notes?: string | undefined;
  openedOn: string;
  metal?: Metal | undefined;
  purity?: string | undefined;
  weightMg?: number | undefined;
  ratePerGramPaise?: number | undefined;
  makingChargesPaise?: number | undefined;
  gstPaise?: number | undefined;
  interestRateBps?: number | undefined;
  maturityDate?: string | undefined;
  maturityAmountPaise?: number | undefined;
  installmentPaise?: number | undefined;
  personName?: string | undefined;
  expectedRepaymentDate?: string | undefined;
  initial: InitialFunding | null;
}

export interface Holding {
  investment: InvestmentRecord;
  /** What it cost, as the ledger holds it: paid in, plus credited interest, less what came back. */
  book: number;
  unitsMilli: number;
  latestPrice: { date: string; priceE4: number } | null;
  /** Current price × units for stocks and funds with a price; otherwise the book value. */
  value: number;
  /** Value − book for priced stocks and funds; never income until sold. */
  unrealized: number;
  realized: number;
  income: number;
  invested: number;
}

export interface Portfolio {
  holdings: Holding[];
  value: number;
  book: number;
  unrealized: number;
  realized: number;
  income: number;
}

const clean = (v: string | undefined): string | null => {
  const t = v?.trim();
  if (!t) return null;
  return t;
};

function subtypeFor(type: InvestmentType): AccountSubtype {
  if (type === 'loan_given') return 'receivable';
  if (type === 'physical_metal' || type === 'other_asset') return 'other_asset';
  return 'investment';
}

/** Types that require money to come in when they are created. */
const INITIAL_REQUIRED: readonly InvestmentType[] = [
  'stock',
  'mutual_fund',
  'physical_metal',
  'fixed_deposit',
  'loan_given',
  'other_asset',
];

/**
 * Investments, loans given and other assets (MASTER_REQUIREMENTS §11, §12). Each is one record with
 * its own ledger account (its book value); every event is a transaction with its own journal
 * entry, saved together in one database transaction. See docs/ACCOUNTING_CONVENTIONS.md §4c.
 */
export class InvestmentService {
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

  private async ledgerId(tx: SqlExecutor, code: string): Promise<number> {
    const account = await new LedgerRepository(tx).getAccountByCode(code);
    if (!account) throw new Error(`Ledger account ${code} is missing.`);
    return account.id;
  }

  private async investment(tx: SqlExecutor, id: number): Promise<InvestmentRecord> {
    const record = await new InvestmentRepository(tx).get(id);
    if (!record) throw new InvestmentError('This investment no longer exists.', 'not-found');
    return record;
  }

  private async book(tx: SqlExecutor, inv: InvestmentRecord): Promise<number> {
    return naturalBalance('asset', await new LedgerRepository(tx).rawBalance(inv.ledgerAccountId));
  }

  private validateDetails(input: CreateInvestmentInput): void {
    const name = input.name.trim();
    if (name.length < 1 || name.length > 100)
      throw new InvestmentError('Enter a name up to 100 characters.', 'invalid');
    if (!isLedgerDate(input.openedOn)) throw new InvestmentError('Choose a valid date.', 'invalid');
    if (input.type === 'physical_metal') {
      if (input.metal !== 'gold' && input.metal !== 'silver')
        throw new InvestmentError('Choose gold or silver.', 'invalid');
      const purity = input.purity?.trim() ?? '';
      if (!purity || purity.length > 20) throw new InvestmentError('Choose or enter the purity.', 'invalid');
      if (!Number.isSafeInteger(input.weightMg) || (input.weightMg ?? 0) <= 0)
        throw new InvestmentError('Enter the weight in grams.', 'invalid');
    }
    if (input.type === 'loan_given' && !clean(input.personName))
      throw new InvestmentError('Enter who you lent to.', 'invalid');
    if (input.maturityDate !== undefined && !isLedgerDate(input.maturityDate))
      throw new InvestmentError('Choose a valid maturity date.', 'invalid');
    if (input.expectedRepaymentDate !== undefined && !isLedgerDate(input.expectedRepaymentDate)) {
      throw new InvestmentError('Choose a valid repayment date.', 'invalid');
    }
    if (INITIAL_REQUIRED.includes(input.type) && input.initial === null) {
      throw new InvestmentError('Enter the amount paid or already held.', 'invalid');
    }
    if (input.initial?.funding === 'salary' && input.type !== 'epf') {
      throw new InvestmentError('Only EPF is funded from salary.', 'invalid');
    }
  }

  /** The suggested price of a physical metal piece, for the form. */
  static metalTotal(input: {
    weightMg: number;
    ratePerGramPaise: number;
    makingPaise: number;
    gstPaise: number;
  }): number {
    return metalPrice(input);
  }

  static purities(metal: Metal): readonly string[] {
    return PURITIES[metal];
  }

  async create(input: CreateInvestmentInput): Promise<number> {
    return this.db.transaction((tx) => this.createIn(tx, input));
  }

  /** For services that save more alongside (loans given: terms and witnesses). */
  async createIn(tx: SqlExecutor, input: CreateInvestmentInput): Promise<number> {
    this.validateDetails(input);
    let personId: number | null = null;
    if (input.type === 'loan_given') personId = await this.personIdFor(tx, input.personName ?? '');
    const ledgerAccountId = await this.accounting.createAccountIn(tx, {
      code: `asset:investment:${globalThis.crypto.randomUUID()}`,
      name: input.name.trim(),
      type: 'asset',
      subtype: subtypeFor(input.type),
    });
    const id = await new InvestmentRepository(tx).insert({
      type: input.type,
      name: input.name.trim(),
      institution: clean(input.institution),
      symbol: clean(input.symbol),
      personId,
      openedOn: input.openedOn,
      metal: input.type === 'physical_metal' ? (input.metal ?? null) : null,
      purity: input.type === 'physical_metal' ? (clean(input.purity) ?? null) : null,
      weightMg: input.type === 'physical_metal' ? (input.weightMg ?? null) : null,
      ratePerGramPaise: input.type === 'physical_metal' ? (input.ratePerGramPaise ?? null) : null,
      makingChargesPaise: input.type === 'physical_metal' ? (input.makingChargesPaise ?? null) : null,
      gstPaise: input.type === 'physical_metal' ? (input.gstPaise ?? null) : null,
      interestRateBps: input.interestRateBps ?? null,
      maturityDate: input.maturityDate ?? null,
      maturityAmountPaise: input.maturityAmountPaise ?? null,
      installmentPaise: input.installmentPaise ?? null,
      expectedRepaymentDate: input.expectedRepaymentDate ?? null,
      notes: clean(input.notes),
      ledgerAccountId,
      now: this.iso(),
    });
    if (input.initial) {
      const i = input.initial;
      const action: InvestmentAction =
        i.funding === 'account' ? 'buy' : i.funding === 'existing' ? 'opening' : 'salary_contribution';
      await this.recordIn(
        tx,
        id,
        {
          action,
          date: i.date,
          amount: i.amount,
          ...(i.funding === 'account' ? { accountId: i.accountId, paymentMethodId: i.paymentMethodId } : {}),
          ...(i.funding === 'salary' ? { categoryId: i.categoryId } : {}),
          ...(i.funding !== 'salary' ? { unitsMilli: i.unitsMilli ?? null } : {}),
        },
        { initial: true },
      );
    }
    return id;
  }

  private async personIdFor(tx: SqlExecutor, name: string): Promise<number> {
    const people = new PeopleRepository(tx);
    const existing = await people.findByName(name);
    if (existing) return existing.id;
    const receivable = await this.accounting.createAccountIn(tx, {
      code: `asset:receivable:person:${globalThis.crypto.randomUUID()}`,
      name: `Owed by ${name.trim()}`,
      type: 'asset',
      subtype: 'receivable',
    });
    return people.insert(name.trim(), receivable, this.iso());
  }

  async updateDetails(
    id: number,
    input: Pick<
      CreateInvestmentInput,
      | 'name'
      | 'institution'
      | 'symbol'
      | 'notes'
      | 'interestRateBps'
      | 'maturityDate'
      | 'maturityAmountPaise'
      | 'installmentPaise'
      | 'expectedRepaymentDate'
    >,
  ): Promise<void> {
    const name = input.name.trim();
    if (name.length < 1 || name.length > 100)
      throw new InvestmentError('Enter a name up to 100 characters.', 'invalid');
    await this.db.transaction(async (tx) => {
      const inv = await this.investment(tx, id);
      const now = this.iso();
      await new InvestmentRepository(tx).updateDetails(id, {
        name,
        institution: clean(input.institution),
        symbol: clean(input.symbol),
        notes: clean(input.notes),
        interestRateBps: input.interestRateBps ?? null,
        maturityDate: input.maturityDate ?? null,
        maturityAmountPaise: input.maturityAmountPaise ?? null,
        installmentPaise: input.installmentPaise ?? null,
        expectedRepaymentDate: input.expectedRepaymentDate ?? null,
        now,
      });
      await new LedgerRepository(tx).rename(inv.ledgerAccountId, name, now);
    });
  }

  /** Records an event (buy more, sell, interest, dividend, withdrawal, repayment, charge). */
  async record(investmentId: number, input: EventInput): Promise<number> {
    return this.db.transaction((tx) => this.recordIn(tx, investmentId, input, { initial: false }));
  }

  /** An ordinary event inside the caller's transaction (a loan repayment of interest and principal). */
  async recordWithin(tx: SqlExecutor, investmentId: number, input: EventInput): Promise<number> {
    return this.recordIn(tx, investmentId, input, { initial: false });
  }

  /** For services that save more alongside (IPO allotment). */
  async recordInTransaction(tx: SqlExecutor, investmentId: number, input: EventInput): Promise<number> {
    return this.recordIn(tx, investmentId, input, { initial: true });
  }

  private async recordIn(
    tx: SqlExecutor,
    investmentId: number,
    input: EventInput,
    opts: { initial: boolean },
  ): Promise<number> {
    const inv = await this.investment(tx, investmentId);
    if (inv.status === 'closed') throw new InvestmentError('This investment is closed.', 'closed');
    const { action } = input;
    const allowed = opts.initial ? ['buy', 'opening', 'salary_contribution'] : ACTIONS_BY_TYPE[inv.type];
    if (!allowed.includes(action))
      throw new InvestmentError('That action does not apply to this investment.', 'not-allowed');
    if (!isLedgerDate(input.date)) throw new InvestmentError('Choose a valid date.', 'invalid');
    // Nothing can happen to a holding before it existed; it would vanish from past balance sheets.
    if (input.date < inv.openedOn)
      throw new InvestmentError(
        `Choose a date on or after ${inv.openedOn}, when this was opened.`,
        'invalid',
      );
    if (action === 'sell' || action === 'withdraw') {
      // Units and value are checked against the holding as it stands now, which is only right if
      // nothing is recorded after this date.
      const last = await new InvestmentRepository(tx).lastEventDate(inv.id);
      if (last !== null && input.date < last)
        throw new InvestmentError(
          `Date a sale or withdrawal on or after ${last}, the last thing recorded here.`,
          'order',
        );
    }
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0 || input.amount > MAX_ABS_PAISE) {
      throw new InvestmentError('Enter an amount more than ₹0.', 'invalid');
    }

    // The account the money moves through.
    let accountLedger: number | undefined;
    let accountId: number | null = null;
    let paymentMethodId: number | null = null;
    if (movesAccount(action)) {
      if (input.accountId == null || input.paymentMethodId == null)
        throw new InvestmentError('Choose the account and how the money moved.', 'account');
      const account = await new AccountRepository(tx).get(input.accountId);
      if (!account?.isActive || account.kind === 'credit_card') {
        throw new InvestmentError('Choose an active bank or cash account.', 'account');
      }
      const method = await new PaymentMethodRepository(tx).get(input.paymentMethodId);
      if (!method?.isEnabled || !methodFitsAccount(method.kind, account.kind)) {
        throw new InvestmentError('That payment method cannot be used with this account.', 'account');
      }
      accountLedger = account.ledgerAccountId;
      accountId = account.id;
      paymentMethodId = method.id;
    }

    // Income and charges carry a category.
    const categoryKind = needsCategory(action);
    let categoryId: number | null = null;
    if (categoryKind) {
      const category =
        input.categoryId != null ? await new CategoryRepository(tx).get(input.categoryId) : null;
      if (category?.kind !== categoryKind || !category.isEnabled)
        throw new InvestmentError('Choose a category.', 'category');
      categoryId = category.id;
    }

    // Units.
    const totals = await new InvestmentRepository(tx).eventTotals(inv.id);
    let unitsMilli: number | null = null;
    if (hasUnits(inv.type) && (action === 'buy' || action === 'opening' || action === 'sell')) {
      if (input.unitsMilli == null || !Number.isSafeInteger(input.unitsMilli) || input.unitsMilli <= 0) {
        throw new InvestmentError('Enter the number of units.', 'invalid');
      }
      if (action === 'sell' && input.unitsMilli > totals.unitsMilli)
        throw new InvestmentError('That is more units than you hold.', 'too-much');
      unitsMilli = input.unitsMilli;
    }

    // Book value checks, and the profit on a sale.
    const book = await this.book(tx, inv);
    let gain: number | null = null;
    let closes = false;
    if (action === 'sell') {
      const sellsEverything = hasUnits(inv.type) ? unitsMilli === totals.unitsMilli : true;
      if (sellsEverything) {
        // Everything is sold: the whole cost leaves, so the profit is what is left over.
        gain = input.amount - book;
        closes = true;
      } else {
        gain = input.gain ?? null;
        if (gain === null || !Number.isSafeInteger(gain))
          throw new InvestmentError('Enter the profit or loss on this sale.', 'invalid');
        const cost = input.amount - gain;
        if (cost <= 0 || cost >= book) {
          throw new InvestmentError(
            'The profit does not fit: the cost of the units sold must be more than ₹0 and less than what the holding cost.',
            'invalid',
          );
        }
      }
    }
    if (action === 'withdraw') {
      if (input.amount > book) throw new InvestmentError('That is more than this holds.', 'too-much');
      closes = input.amount === book;
    }

    const now = this.iso();
    let entryId: number;
    try {
      entryId = await this.accounting.postIn(
        tx,
        investmentEntry({
          action,
          date: input.date,
          amount: input.amount,
          ...(gain !== null ? { gain } : {}),
          ...(input.description?.trim() ? { description: input.description.trim() } : {}),
          ledgers: {
            holding: inv.ledgerAccountId,
            ...(accountLedger !== undefined ? { account: accountLedger } : {}),
            openingEquity: await this.ledgerId(tx, SYSTEM_ACCOUNTS.openingBalances),
            salaryIncome: await this.ledgerId(tx, SYSTEM_ACCOUNTS.income),
            investmentIncome: await this.ledgerId(tx, INVESTMENT_LEDGERS.income),
            gains: await this.ledgerId(tx, INVESTMENT_LEDGERS.gains),
            expense: await this.ledgerId(tx, SYSTEM_ACCOUNTS.expenses),
          },
        }),
      );
    } catch (error) {
      if (error instanceof InvestmentRuleError) throw new InvestmentError(error.message, 'invalid');
      throw error;
    }
    const id = await new TransactionRepository(tx).insertSpecial({
      type: 'investment',
      journalEntryId: entryId,
      date: input.date,
      amount: input.amount,
      accountId,
      paymentMethodId,
      categoryId,
      investmentId: inv.id,
      investmentAction: action,
      unitsMilli,
      realizedGain: gain,
      personId: null,
      description: clean(input.description),
      notes: clean(input.notes),
      now,
    });
    if (closes) await new InvestmentRepository(tx).setStatus(inv.id, 'closed', input.date, now);
    return id;
  }

  /**
   * Removes an event by reversing it on its original date. Refused when it would leave negative
   * units or a negative value (delete the later sale or withdrawal first).
   */
  async deleteEvent(transactionId: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      const transactions = new TransactionRepository(tx);
      const event = await transactions.get(transactionId);
      if (event?.type !== 'investment' || event.investmentId === null)
        throw new InvestmentError('This event no longer exists.', 'not-found');
      if (event.status === 'deleted') return;
      const inv = await this.investment(tx, event.investmentId);
      const entry = await new LedgerRepository(tx).getEntry(event.journalEntryId);
      const holdingEffect = (entry?.lines ?? [])
        .filter((l) => l.accountId === inv.ledgerAccountId)
        .reduce((s, l) => s + l.amount, 0);
      const bookAfter = (await this.book(tx, inv)) - holdingEffect;
      const totals = await new InvestmentRepository(tx).eventTotals(inv.id);
      const unitDelta = event.unitsMilli ?? 0;
      const unitsAfter =
        event.investmentAction === 'sell'
          ? totals.unitsMilli + unitDelta
          : event.investmentAction === 'buy' || event.investmentAction === 'opening'
            ? totals.unitsMilli - unitDelta
            : totals.unitsMilli;
      // Money paid in cannot be removed while a later sale or withdrawal relies on it.
      const isInflow = ['buy', 'opening', 'salary_contribution', 'interest_credited'].includes(
        event.investmentAction ?? '',
      );
      const laterOutflow =
        isInflow && (await new InvestmentRepository(tx).hasOutflowOnOrAfter(inv.id, event.date, event.id));
      if (bookAfter < 0 || unitsAfter < 0 || laterOutflow)
        throw new InvestmentError('Delete the later sale or withdrawal first.', 'order');
      await this.accounting.reverseIn(tx, event.journalEntryId, 'Investment event deleted');
      const now = this.iso();
      await transactions.markDeleted(transactionId, now);
      if (inv.status === 'closed' && (bookAfter > 0 || unitsAfter > 0))
        await new InvestmentRepository(tx).setStatus(inv.id, 'active', null, now);
    });
  }

  /** Records today's price per unit for a stock or mutual fund (no ledger entry; never income). */
  async updatePrice(investmentId: number, date: string, priceE4: number): Promise<void> {
    if (!isLedgerDate(date)) throw new InvestmentError('Choose a valid date.', 'invalid');
    if (!Number.isSafeInteger(priceE4) || priceE4 < 0)
      throw new InvestmentError('Enter the price.', 'invalid');
    await this.db.transaction(async (tx) => {
      const inv = await this.investment(tx, investmentId);
      if (!isMarketValued(inv.type))
        throw new InvestmentError('Only stocks and mutual funds use a market price.', 'not-allowed');
      await new InvestmentRepository(tx).upsertValuation(investmentId, date, priceE4, this.iso());
    });
  }

  private async holdingFor(tx: SqlExecutor, inv: InvestmentRecord): Promise<Holding> {
    const repo = new InvestmentRepository(tx);
    const book = await this.book(tx, inv);
    const totals = await repo.eventTotals(inv.id);
    const latestPrice = isMarketValued(inv.type) ? await repo.latestValuation(inv.id) : null;
    const value =
      latestPrice && inv.status === 'active' ? marketValue(totals.unitsMilli, latestPrice.priceE4) : book;
    return {
      investment: inv,
      book,
      unitsMilli: totals.unitsMilli,
      latestPrice,
      value,
      unrealized: latestPrice && inv.status === 'active' ? value - book : 0,
      realized: totals.realized,
      income: totals.income,
      invested: totals.invested,
    };
  }

  /**
   * Every holding as it stood at the end of `asOf`: its book value from the ledger, units from its
   * events, and, for stocks and funds, the latest price entered on or before that date (product
   * decision, 14 December 2026). Holdings with nothing left on that date are left out.
   */
  async holdingsAsOf(
    asOf: string,
  ): Promise<{ investment: InvestmentRecord; book: number; value: number; unrealized: number }[]> {
    const repo = new InvestmentRepository(this.db);
    const ledger = new LedgerRepository(this.db);
    const out: { investment: InvestmentRecord; book: number; value: number; unrealized: number }[] = [];
    for (const inv of await repo.list()) {
      if (inv.openedOn > asOf) continue;
      const book = naturalBalance('asset', await ledger.rawBalance(inv.ledgerAccountId, asOf));
      const totals = await repo.eventTotals(inv.id, asOf);
      if (book === 0 && totals.unitsMilli === 0) continue;
      const price = isMarketValued(inv.type) ? await repo.latestValuation(inv.id, asOf) : null;
      const value = price && totals.unitsMilli > 0 ? marketValue(totals.unitsMilli, price.priceE4) : book;
      out.push({ investment: inv, book, value, unrealized: value - book });
    }
    return out;
  }

  async holding(id: number): Promise<Holding> {
    return this.holdingFor(this.db, await this.investment(this.db, id));
  }

  async portfolio(): Promise<Portfolio> {
    const holdings: Holding[] = [];
    for (const inv of await new InvestmentRepository(this.db).list())
      holdings.push(await this.holdingFor(this.db, inv));
    const active = holdings.filter((h) => h.investment.status === 'active');
    const sum = (list: Holding[], f: (h: Holding) => number) => list.reduce((s, h) => s + f(h), 0);
    return {
      holdings,
      value: sum(active, (h) => h.value),
      book: sum(active, (h) => h.book),
      unrealized: sum(active, (h) => h.unrealized),
      realized: sum(holdings, (h) => h.realized),
      income: sum(holdings, (h) => h.income),
    };
  }

  async events(investmentId: number): Promise<TransactionRecord[]> {
    const rows = await this.db.query(
      "SELECT id FROM transactions WHERE investment_id = ? AND status = 'active' ORDER BY transaction_date DESC, id DESC",
      [investmentId],
    );
    const repo = new TransactionRepository(this.db);
    const out: TransactionRecord[] = [];
    for (const row of rows) {
      const record = typeof row.id === 'number' ? await repo.get(row.id) : null;
      if (record) out.push(record);
    }
    return out;
  }

  async valuations(investmentId: number) {
    return new InvestmentRepository(this.db).valuations(investmentId);
  }

  // Bills and documents (gold bills, asset receipts)

  async attach(investmentId: number, data: Bytes, mimeType: string): Promise<AttachmentRecord> {
    await this.investment(this.db, investmentId);
    const attachments = new AttachmentService(this.db, this.files, this.now);
    const record = await attachments.store(data, mimeType);
    try {
      await this.db.transaction((tx) =>
        new InvestmentRepository(tx).linkAttachment(investmentId, record.id, this.iso()),
      );
    } catch (error) {
      await attachments.delete(record.id);
      throw error;
    }
    return record;
  }

  async attachments(investmentId: number): Promise<AttachmentRecord[]> {
    const repo = new AttachmentRepository(this.db);
    const out: AttachmentRecord[] = [];
    for (const id of await new InvestmentRepository(this.db).attachmentIds(investmentId)) {
      const record = await repo.get(id);
      if (record) out.push(record);
    }
    return out;
  }

  async removeAttachment(investmentId: number, attachmentId: string): Promise<void> {
    await this.db.transaction((tx) =>
      new InvestmentRepository(tx).unlinkAttachment(investmentId, attachmentId),
    );
    await new AttachmentService(this.db, this.files, this.now).delete(attachmentId);
  }
}
