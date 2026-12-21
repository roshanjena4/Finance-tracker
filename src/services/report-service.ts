import dayjs from 'dayjs';
import { naturalBalance } from '@/domain/accounting/types';
import { addMonths, monthRange, type BudgetMonth } from '@/domain/budgets/budget';
import type { InvestmentType } from '@/domain/investments/types';
import { occurrencesUntil } from '@/domain/recurring/schedule';
import {
  compareFigures,
  monthsEnding,
  savingsOf,
  savingsPercent,
  type CompareRow,
  type Labelled,
} from '@/domain/reporting/figures';
import type { CategoryColor } from '@/domain/transactions/types';
import type { SqlDriver } from '@/infrastructure/database/driver';
import {
  AccountRepository,
  type AccountRecord,
} from '@/infrastructure/database/repositories/account-repository';
import { BudgetRepository } from '@/infrastructure/database/repositories/budget-repository';
import {
  CategoryRepository,
  type CategoryRecord,
} from '@/infrastructure/database/repositories/category-repository';
import { EmiRepository } from '@/infrastructure/database/repositories/emi-repository';
import { LedgerRepository } from '@/infrastructure/database/repositories/ledger-repository';
import { PaymentMethodRepository } from '@/infrastructure/database/repositories/payment-method-repository';
import { RecurringRepository } from '@/infrastructure/database/repositories/recurring-repository';
import { ReportRepository } from '@/infrastructure/database/repositories/report-repository';
import {
  TransactionRepository,
  type TransactionRecord,
} from '@/infrastructure/database/repositories/transaction-repository';
import type { FileStore } from '@/infrastructure/storage/file-store';
import { AccountBalanceService } from './account-balance-service';
import { BudgetService, type BudgetOverview } from './budget-service';
import { CreditCardService, type StatementFigures } from './credit-card-service';
import { InvestmentService } from './investment-service';

export type { CompareRow } from '@/domain/reporting/figures';

export interface BalanceSheet {
  asOf: string;
  bank: number;
  cash: number;
  /** Counted value per investment type (stocks and funds at price, the rest at cost). */
  investments: { type: InvestmentType; value: number }[];
  investmentsTotal: number;
  /** Owed to you from shared expenses (loans given are an investment type). */
  receivables: number;
  otherAssets: number;
  assets: number;
  cardsOwed: number;
  /** Money borrowed and not yet repaid (MASTER_REQUIREMENTS §16 loans payable). */
  loansOwed: number;
  /**
   * Still to pay on bank-loan and merchant EMI plans. Their spending is recorded as it is paid, so
   * this is tracked by the plans rather than the ledger (§4i). Card EMI is in the card's balance.
   */
  emiOwed: number;
  otherLiabilities: number;
  liabilities: number;
  netWorth: number;
}

export interface CategoryLine {
  categoryId: number;
  name: string;
  icon: string;
  color: CategoryColor;
  /** Includes its subcategories. */
  amount: number;
  /** Whole percent of the list's total (see withShares). */
  share: number;
  children: { categoryId: number; name: string; amount: number }[];
}

export interface NamedAmount {
  id: number;
  name: string;
  amount: number;
  /** Whole percent of the list's total (see withShares). */
  share: number;
}

/**
 * Adds each row's share of the list total, as a whole percent (rounded). The total counts positive
 * amounts only, so a net refund in one row never pushes another row past 100%.
 */
export function withShares<T extends { amount: number }>(rows: T[]): (T & { share: number })[] {
  const total = rows.reduce((sum, r) => sum + Math.max(0, r.amount), 0);
  return rows.map((r) => ({
    ...r,
    share: total > 0 ? Math.round((Math.max(0, r.amount) * 100) / total) : 0,
  }));
}

/** The Analytics periods: this month, or the last 3, 6 or 12 months including this one. */
export type AnalyticsRange = 1 | 3 | 6 | 12;

export interface AnalyticsReport {
  range: AnalyticsRange;
  from: string;
  to: string;
  summary: PeriodSummary;
  /** Expenses divided by the number of months in the range (this month counts as one). */
  averageMonthlySpend: number;
  /** At least six months, so the trend chart always has a shape. */
  trend: ({ month: BudgetMonth } & PeriodSummary)[];
  breakdown: Breakdown;
  /** This month's budgets, for the budget card. */
  budgets: BudgetOverview;
}

/** A headline comparison figure and whether its change is good news. */
export interface HeadlineChange {
  key: 'income' | 'expenses' | 'savings' | 'net-worth';
  label: string;
  a: number;
  b: number;
  change: number;
  /**
   * True when the change is favourable: more income, savings or net worth, or less spending.
   * Null when nothing changed.
   */
  favourable: boolean | null;
}

/** Debt ratio bands (liabilities ÷ assets): below 30% low, 30% to 60% moderate, above 60% high. */
export type DebtLevel = 'low' | 'moderate' | 'high';
const DEBT_LOW_BELOW_BPS = 3000;
const DEBT_HIGH_ABOVE_BPS = 6000;

export interface NetWorthOverview {
  sheet: BalanceSheet;
  /** Liabilities ÷ assets in basis points (6020 = 60.2%); null when there are no assets. */
  debtRatioBps: number | null;
  debtLevel: DebtLevel | null;
}

export function debtLevelOf(bps: number): DebtLevel {
  if (bps < DEBT_LOW_BELOW_BPS) return 'low';
  if (bps <= DEBT_HIGH_ABOVE_BPS) return 'moderate';
  return 'high';
}

export interface PeriodSummary {
  income: number;
  expenses: number;
  savings: number;
  savingsPercent: number | null;
  /** Realised gains and losses on sales, kept out of income and savings. */
  gains: number;
}

export interface Breakdown {
  expenseCategories: CategoryLine[];
  incomeCategories: CategoryLine[];
  byAccount: NamedAmount[];
  byMethod: NamedAmount[];
}

export interface UpcomingBill {
  cardId: number;
  name: string;
  dueDate: string;
  remaining: number;
  minimumDue: number;
  minimumIsEstimate: boolean;
  overdue: boolean;
}

export interface UpcomingRecurring {
  ruleId: number;
  name: string;
  type: 'income' | 'expense' | 'transfer' | 'card_payment';
  date: string;
  amount: number;
}

/** A top-level expense category's spending this month, with its share of all category spending. */
export interface TopSpending {
  categoryId: number;
  name: string;
  icon: string;
  color: CategoryColor;
  /** Includes its subcategories; your share, less refunds (as budgets count it). */
  amount: number;
  /** Whole percent of the month's spending across all categories. */
  percent: number;
}

/** Percent change from last month, or null when last month had nothing to compare with. */
export interface MonthChange {
  income: number | null;
  expenses: number | null;
}

export interface Dashboard {
  today: string;
  sheet: BalanceSheet;
  availableCredit: number;
  /** True when there is at least one active credit card. */
  hasCards: boolean;
  month: PeriodSummary;
  /** The previous calendar month, for "vs last month". */
  previousMonth: PeriodSummary;
  change: MonthChange;
  /** The highest-spending categories this month, largest first (at most 5). */
  topSpending: TopSpending[];
  /** The latest transactions, newest first (at most 5). */
  recent: TransactionRecord[];
  bills: UpcomingBill[];
  recurring: UpcomingRecurring[];
  pendingCount: number;
}

const TOP_SPENDING_COUNT = 5;
const RECENT_COUNT = 5;

/** Whole-percent change from `before` to `now`; null when `before` is zero. */
export function percentChange(before: number, now: number): number | null {
  if (before === 0) return null;
  return Math.round(((now - before) * 100) / Math.abs(before));
}

export interface MonthReport extends Breakdown {
  month: BudgetMonth;
  asOf: string;
  summary: PeriodSummary;
  sheet: BalanceSheet;
  accounts: { id: number; name: string; kind: AccountRecord['kind']; balance: number }[];
  cards: { cardId: number; name: string; statements: StatementFigures[]; payments: number; owed: number }[];
  investments: {
    holdings: {
      id: number;
      name: string;
      type: InvestmentType;
      book: number;
      value: number;
      unrealized: number;
    }[];
    realized: number;
    income: number;
    unrealized: number;
  };
  loans: {
    id: number;
    name: string;
    person: string | null;
    outstanding: number;
    lent: number;
    repaid: number;
    interest: number;
  }[];
  budgets: BudgetOverview;
}

export interface MonthComparison {
  a: BudgetMonth;
  b: BudgetMonth;
  summary: CompareRow[];
  categories: CompareRow[];
  subcategories: CompareRow[];
  accounts: CompareRow[];
  methods: CompareRow[];
  budgets: {
    key: string;
    label: string;
    aBudget: number | null;
    aSpent: number;
    bBudget: number | null;
    bSpent: number;
  }[];
  investments: CompareRow[];
  assets: CompareRow[];
  liabilities: CompareRow[];
  /** Income, expenses, savings and net worth, with whether each change is good news. */
  headline: HeadlineChange[];
}

const UPCOMING_DAYS = 30;

/**
 * Dashboard, analytics, monthly reports, month comparison and net worth history (MASTER_REQUIREMENTS
 * §14–16). Every figure comes from the ledger, transactions or other services; components only
 * display what this returns.
 */
export class ReportService {
  private readonly investments: InvestmentService;
  private readonly cards: CreditCardService;
  private readonly budgets: BudgetService;
  private readonly balances: AccountBalanceService;

  constructor(
    private readonly db: SqlDriver,
    files: FileStore,
    now: () => number = () => Date.now(),
  ) {
    this.investments = new InvestmentService(db, files, now);
    this.cards = new CreditCardService(db, files, now);
    this.budgets = new BudgetService(db, now);
    this.balances = new AccountBalanceService(db);
  }

  /** Assets, liabilities and net worth at the end of a date (§16). */
  async balanceSheet(asOf: string): Promise<BalanceSheet> {
    const ledger = new LedgerRepository(this.db);
    const raw = await ledger.rawBalances({ to: asOf });
    const holdings = await this.investments.holdingsAsOf(asOf);
    const investmentLedger = new Set(
      (await this.investments.portfolio()).holdings.map((h) => h.investment.ledgerAccountId),
    );
    let bank = 0;
    let cash = 0;
    let receivables = 0;
    let otherAssets = 0;
    let cardsOwed = 0;
    let loansOwed = 0;
    let otherLiabilities = 0;
    for (const account of await ledger.listAccounts()) {
      const balance = naturalBalance(account.type, raw.get(account.id) ?? 0);
      if (balance === 0) continue;
      if (account.type === 'asset') {
        if (investmentLedger.has(account.id)) continue; // counted from holdings below
        if (account.subtype === 'bank') bank += balance;
        else if (account.subtype === 'cash') cash += balance;
        else if (account.subtype === 'receivable') receivables += balance;
        else otherAssets += balance;
      } else if (account.type === 'liability') {
        if (account.subtype === 'credit_card') cardsOwed += balance;
        else if (account.subtype === 'payable') loansOwed += balance;
        else otherLiabilities += balance;
      }
    }
    const byType = new Map<InvestmentType, number>();
    for (const h of holdings) byType.set(h.investment.type, (byType.get(h.investment.type) ?? 0) + h.value);
    const investmentsTotal = holdings.reduce((sum, h) => sum + h.value, 0);
    const assets = bank + cash + investmentsTotal + receivables + otherAssets;
    const emiOwed = await new EmiRepository(this.db).outstandingAsOf(asOf);
    const liabilities = cardsOwed + loansOwed + emiOwed + otherLiabilities;
    return {
      asOf,
      bank,
      cash,
      investments: [...byType].map(([type, value]) => ({ type, value })).sort((x, y) => y.value - x.value),
      investmentsTotal,
      receivables,
      otherAssets,
      assets,
      cardsOwed,
      loansOwed,
      emiOwed,
      otherLiabilities,
      liabilities,
      netWorth: assets - liabilities,
    };
  }

  async summary(from: string, to: string): Promise<PeriodSummary> {
    const t = await this.balances.periodTotals(from, to);
    const savings = savingsOf(t.income, t.expenses);
    return {
      income: t.income,
      expenses: t.expenses,
      savings,
      savingsPercent: savingsPercent(t.income, savings),
      gains: t.gains,
    };
  }

  private categoryLines(
    categories: CategoryRecord[],
    amounts: Map<number, number>,
    kind: 'income' | 'expense',
  ): CategoryLine[] {
    const parents = categories.filter((c) => c.kind === kind && c.parentId === null);
    return parents
      .map((p) => {
        const children = categories
          .filter((c) => c.parentId === p.id)
          .map((c) => ({ categoryId: c.id, name: c.name, amount: amounts.get(c.id) ?? 0 }))
          .filter((c) => c.amount !== 0)
          .sort((x, y) => y.amount - x.amount);
        const own = amounts.get(p.id) ?? 0;
        return {
          categoryId: p.id,
          name: p.name,
          icon: p.icon,
          color: p.color,
          amount: own + children.reduce((s, c) => s + c.amount, 0),
          children,
        };
      })
      .filter((l) => l.amount !== 0)
      .sort((x, y) => y.amount - x.amount)
      .map((l) => ({ ...l, share: 0 }));
  }

  /** Category, account and payment-method breakdowns for a period (§15). */
  async breakdown(from: string, to: string): Promise<Breakdown> {
    const categories = await new CategoryRepository(this.db).list();
    const reports = new ReportRepository(this.db);
    const spending = await new BudgetRepository(this.db).spendingByCategory(from, to);
    const income = await reports.incomeByCategory(from, to);
    const accounts = new Map((await new AccountRepository(this.db).list()).map((a) => [a.id, a.name]));
    const methods = new Map((await new PaymentMethodRepository(this.db).list()).map((m) => [m.id, m.name]));
    const named = (map: Map<number, number>, names: Map<number, string>) =>
      [...map]
        .filter(([, amount]) => amount !== 0)
        .map(([id, amount]) => ({ id, name: names.get(id) ?? 'Unknown', amount, share: 0 }))
        .sort((x, y) => y.amount - x.amount);
    return {
      expenseCategories: withShares(this.categoryLines(categories, spending, 'expense')),
      incomeCategories: withShares(this.categoryLines(categories, income, 'income')),
      byAccount: withShares(named(await reports.spendingBy('account', from, to), accounts)),
      byMethod: withShares(named(await reports.spendingBy('method', from, to), methods)),
    };
  }

  /** Analytics for a period ending today (§15): totals, average spend, trend and breakdowns. */
  async analytics(range: AnalyticsRange, today: string): Promise<AnalyticsReport> {
    const month = today.slice(0, 7);
    const from = monthRange(addMonths(month, -(range - 1))).from;
    const summary = await this.summary(from, today);
    return {
      range,
      from,
      to: today,
      summary,
      averageMonthlySpend: Math.round(summary.expenses / range),
      trend: await this.trend(month, Math.max(range, 6)),
      breakdown: await this.breakdown(from, today),
      budgets: await this.budgets.overview(month),
    };
  }

  /** Today's balance sheet with the debt ratio (§16). */
  async netWorthOverview(today: string): Promise<NetWorthOverview> {
    const sheet = await this.balanceSheet(today);
    const debtRatioBps = sheet.assets > 0 ? Math.round((sheet.liabilities * 10000) / sheet.assets) : null;
    return { sheet, debtRatioBps, debtLevel: debtRatioBps === null ? null : debtLevelOf(debtRatioBps) };
  }

  /** Income, expenses and savings for each of the `count` months ending with `last`. */
  async trend(last: BudgetMonth, count: number): Promise<({ month: BudgetMonth } & PeriodSummary)[]> {
    const out: ({ month: BudgetMonth } & PeriodSummary)[] = [];
    for (const month of monthsEnding(last, count)) {
      const { from, to } = monthRange(month);
      out.push({ month, ...(await this.summary(from, to)) });
    }
    return out;
  }

  /** Month-end net worth for the `count` months ending with `last`; the current month uses today. */
  async netWorthHistory(
    last: BudgetMonth,
    count: number,
    today: string,
  ): Promise<{ month: BudgetMonth; asOf: string; assets: number; liabilities: number; netWorth: number }[]> {
    const out: { month: BudgetMonth; asOf: string; assets: number; liabilities: number; netWorth: number }[] =
      [];
    for (const month of monthsEnding(last, count)) {
      const { from, to } = monthRange(month);
      if (from > today) continue;
      const asOf = to < today ? to : today;
      const s = await this.balanceSheet(asOf);
      out.push({ month, asOf, assets: s.assets, liabilities: s.liabilities, netWorth: s.netWorth });
    }
    return out;
  }

  private async availableCredit(asOf: string): Promise<number> {
    const ledger = new LedgerRepository(this.db);
    let total = 0;
    for (const card of await new AccountRepository(this.db).list()) {
      if (card.kind !== 'credit_card' || !card.isActive || card.creditLimit === null) continue;
      const owed = naturalBalance('liability', await ledger.rawBalance(card.ledgerAccountId, asOf));
      total += card.creditLimit - owed;
    }
    return total;
  }

  /** Card bills still owed, soonest first. */
  async upcomingBills(today: string): Promise<UpcomingBill[]> {
    const bills: UpcomingBill[] = [];
    for (const card of await new AccountRepository(this.db).list()) {
      if (card.kind !== 'credit_card' || !card.isActive) continue;
      const latest = (await this.cards.summary(card.id, today)).latest;
      if (!latest || latest.remaining <= 0) continue;
      bills.push({
        cardId: card.id,
        name: card.name,
        dueDate: latest.statement.dueDate,
        remaining: latest.remaining,
        minimumDue: latest.minimumRemaining,
        minimumIsEstimate: latest.minimumIsEstimate,
        overdue: latest.overdue,
      });
    }
    return bills.sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
  }

  /** Recurring entries due in the next 30 days (they are created for review on their dates). */
  async upcomingRecurring(today: string): Promise<UpcomingRecurring[]> {
    const until = dayjs(today).add(UPCOMING_DAYS, 'day').format('YYYY-MM-DD');
    const out: UpcomingRecurring[] = [];
    for (const rule of await new RecurringRepository(this.db).rules()) {
      if (!rule.isEnabled) continue;
      const schedule = {
        frequency: rule.frequency,
        every: rule.every,
        startDate: rule.startDate,
        endDate: rule.endDate,
      };
      for (const date of occurrencesUntil(schedule, rule.nextIndex, until, 31)) {
        if (date >= today)
          out.push({ ruleId: rule.id, name: rule.name, type: rule.type, date, amount: rule.amount });
      }
    }
    return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.name.localeCompare(b.name)));
  }

  /** The dashboard (§14). */
  async dashboard(today: string): Promise<Dashboard> {
    const month = today.slice(0, 7);
    const { from, to } = monthRange(month);
    const previous = monthRange(addMonths(month, -1));
    const thisMonth = await this.summary(from, to);
    const previousMonth = await this.summary(previous.from, previous.to);
    return {
      today,
      sheet: await this.balanceSheet(today),
      availableCredit: await this.availableCredit(today),
      hasCards: (await new AccountRepository(this.db).list()).some(
        (a) => a.kind === 'credit_card' && a.isActive,
      ),
      month: thisMonth,
      previousMonth,
      change: {
        income: percentChange(previousMonth.income, thisMonth.income),
        expenses: percentChange(previousMonth.expenses, thisMonth.expenses),
      },
      topSpending: await this.topSpending(from, to),
      recent: await new TransactionRepository(this.db).list({}, { limit: RECENT_COUNT, offset: 0 }),
      bills: await this.upcomingBills(today),
      recurring: await this.upcomingRecurring(today),
      pendingCount: await new RecurringRepository(this.db).pendingCount(),
    };
  }

  /** Top-level expense categories by spending in a period, with each one's share of the total. */
  async topSpending(from: string, to: string): Promise<TopSpending[]> {
    const categories = await new CategoryRepository(this.db).list();
    const spending = await new BudgetRepository(this.db).spendingByCategory(from, to);
    const lines = this.categoryLines(categories, spending, 'expense').filter((l) => l.amount > 0);
    const total = lines.reduce((sum, l) => sum + l.amount, 0);
    return lines.slice(0, TOP_SPENDING_COUNT).map((l) => ({
      categoryId: l.categoryId,
      name: l.name,
      icon: l.icon,
      color: l.color,
      amount: l.amount,
      percent: total > 0 ? Math.round((l.amount * 100) / total) : 0,
    }));
  }

  /** The monthly report (§15). A month still in progress is reported up to today. */
  async monthReport(month: BudgetMonth, today: string): Promise<MonthReport> {
    const { from, to } = monthRange(month);
    const asOf = to < today ? to : today;
    const reports = new ReportRepository(this.db);
    const ledger = new LedgerRepository(this.db);
    const accounts = await new AccountRepository(this.db).list();

    const accountBalances: MonthReport['accounts'] = [];
    const cards: MonthReport['cards'] = [];
    for (const a of accounts) {
      if (a.openingDate > asOf) continue;
      const kind = a.kind === 'credit_card' ? 'liability' : 'asset';
      const balance = naturalBalance(kind, await ledger.rawBalance(a.ledgerAccountId, asOf));
      if (!a.isActive && balance === 0) continue;
      accountBalances.push({ id: a.id, name: a.name, kind: a.kind, balance });
      if (a.kind === 'credit_card') {
        const statements = (await this.cards.statements(a.id, today)).filter(
          (s) => s.statement.periodEnd >= from && s.statement.periodEnd <= to,
        );
        cards.push({
          cardId: a.id,
          name: a.name,
          statements,
          payments: (await reports.cardCredits(a.id, from, to)).payments,
          owed: balance,
        });
      }
    }

    const holdings = await this.investments.holdingsAsOf(asOf);
    let investmentIncome = 0;
    const loans: MonthReport['loans'] = [];
    for (const inv of (await this.investments.portfolio()).holdings.map((h) => h.investment)) {
      const actions = await reports.investmentActions(inv.id, from, to);
      const income =
        (actions.get('dividend') ?? 0) +
        (actions.get('interest_paid') ?? 0) +
        (actions.get('interest_credited') ?? 0);
      investmentIncome += income;
      if (inv.type === 'loan_given') {
        const held = holdings.find((h) => h.investment.id === inv.id);
        const lent = actions.get('buy') ?? 0;
        const repaid = actions.get('withdraw') ?? 0;
        if (!held && lent === 0 && repaid === 0 && income === 0) continue;
        loans.push({
          id: inv.id,
          name: inv.name,
          person: inv.personName,
          outstanding: held?.book ?? 0,
          lent,
          repaid,
          interest: income,
        });
      }
    }

    return {
      month,
      asOf,
      summary: await this.summary(from, to),
      ...(await this.breakdown(from, to)),
      sheet: await this.balanceSheet(asOf),
      accounts: accountBalances,
      cards,
      investments: {
        holdings: holdings
          .map((h) => ({
            id: h.investment.id,
            name: h.investment.name,
            type: h.investment.type,
            book: h.book,
            value: h.value,
            unrealized: h.unrealized,
          }))
          .sort((x, y) => y.value - x.value),
        realized: await reports.realizedGains(from, to),
        income: investmentIncome,
        unrealized: holdings.reduce((s, h) => s + h.unrealized, 0),
      },
      loans,
      budgets: await this.budgets.overview(month),
    };
  }

  /** Two months side by side, in detail (§15: not only totals). */
  async compare(a: BudgetMonth, b: BudgetMonth, today: string): Promise<MonthComparison> {
    const ra = await this.monthReport(a, today);
    const rb = await this.monthReport(b, today);
    const map = (entries: [string, Labelled][]) => new Map(entries);
    const summaryOf = (r: MonthReport) =>
      map([
        ['income', { label: 'Income', amount: r.summary.income }],
        ['expenses', { label: 'Expenses', amount: r.summary.expenses }],
        ['savings', { label: 'Savings', amount: r.summary.savings }],
        ['gains', { label: 'Realised gains', amount: r.summary.gains }],
        ['net-worth', { label: 'Net worth', amount: r.sheet.netWorth }],
      ]);
    const categoriesOf = (r: MonthReport) =>
      map(r.expenseCategories.map((c) => [String(c.categoryId), { label: c.name, amount: c.amount }]));
    const subcategoriesOf = (r: MonthReport) =>
      map(
        r.expenseCategories.flatMap((c) =>
          c.children.map((s): [string, Labelled] => [
            String(s.categoryId),
            { label: s.name, group: c.name, amount: s.amount },
          ]),
        ),
      );
    const namedOf = (list: NamedAmount[]) =>
      map(list.map((n) => [String(n.id), { label: n.name, amount: n.amount }]));
    const investmentsOf = (r: MonthReport) =>
      map(r.sheet.investments.map((i) => [i.type, { label: i.type, amount: i.value }]));
    const assetsOf = (r: MonthReport) =>
      map([
        ['bank', { label: 'Bank accounts', amount: r.sheet.bank }],
        ['cash', { label: 'Cash', amount: r.sheet.cash }],
        ['investments', { label: 'Investments and assets', amount: r.sheet.investmentsTotal }],
        ['receivables', { label: 'Owed to you', amount: r.sheet.receivables }],
        ['other', { label: 'Other assets', amount: r.sheet.otherAssets }],
        ['total', { label: 'Total assets', amount: r.sheet.assets }],
      ]);
    const liabilitiesOf = (r: MonthReport) =>
      map([
        ['cards', { label: 'Credit cards', amount: r.sheet.cardsOwed }],
        ['loans', { label: 'Loans you owe', amount: r.sheet.loansOwed }],
        ['emi', { label: 'EMI still to pay', amount: r.sheet.emiOwed }],
        ['other', { label: 'Other liabilities', amount: r.sheet.otherLiabilities }],
        ['total', { label: 'Total liabilities', amount: r.sheet.liabilities }],
      ]);
    // Summary, assets and liabilities keep their fixed order.
    const ordered = (rows: CompareRow[], order: string[]) =>
      order.flatMap((k) => rows.filter((r) => r.key === k));

    const budgetRows = new Map<string, MonthComparison['budgets'][number]>();
    const addBudgets = (o: BudgetOverview, side: 'a' | 'b') => {
      for (const l of [...(o.overall ? [o.overall] : []), ...o.categories]) {
        const key = l.categoryId === null ? 'overall' : String(l.categoryId);
        const row = budgetRows.get(key) ?? {
          key,
          label: l.name,
          aBudget: null,
          aSpent: 0,
          bBudget: null,
          bSpent: 0,
        };
        if (side === 'a') {
          row.aBudget = l.status.budget;
          row.aSpent = l.status.spent;
        } else {
          row.bBudget = l.status.budget;
          row.bSpent = l.status.spent;
        }
        budgetRows.set(key, row);
      }
    };
    addBudgets(ra.budgets, 'a');
    addBudgets(rb.budgets, 'b');

    const headlineOf = (
      key: HeadlineChange['key'],
      label: string,
      av: number,
      bv: number,
    ): HeadlineChange => {
      const change = bv - av;
      const better = key === 'expenses' ? change < 0 : change > 0;
      return { key, label, a: av, b: bv, change, favourable: change === 0 ? null : better };
    };
    const headline = [
      headlineOf('income', 'Income', ra.summary.income, rb.summary.income),
      headlineOf('expenses', 'Expenses', ra.summary.expenses, rb.summary.expenses),
      headlineOf('savings', 'Savings', ra.summary.savings, rb.summary.savings),
      headlineOf('net-worth', 'Net worth', ra.sheet.netWorth, rb.sheet.netWorth),
    ];

    return {
      a,
      b,
      headline,
      summary: ordered(compareFigures(summaryOf(ra), summaryOf(rb), { keepZero: true }), [
        'income',
        'expenses',
        'savings',
        'gains',
        'net-worth',
      ]),
      categories: compareFigures(categoriesOf(ra), categoriesOf(rb)),
      subcategories: compareFigures(subcategoriesOf(ra), subcategoriesOf(rb)),
      accounts: compareFigures(namedOf(ra.byAccount), namedOf(rb.byAccount)),
      methods: compareFigures(namedOf(ra.byMethod), namedOf(rb.byMethod)),
      budgets: [...budgetRows.values()],
      investments: compareFigures(investmentsOf(ra), investmentsOf(rb)),
      assets: ordered(compareFigures(assetsOf(ra), assetsOf(rb)), [
        'bank',
        'cash',
        'investments',
        'receivables',
        'other',
        'total',
      ]),
      liabilities: ordered(compareFigures(liabilitiesOf(ra), liabilitiesOf(rb)), [
        'cards',
        'loans',
        'emi',
        'other',
        'total',
      ]),
    };
  }

  /** Every active transaction in a period, oldest first, for CSV and Excel export. */
  async transactionsFor(from: string, to: string): Promise<TransactionRecord[]> {
    const repo = new TransactionRepository(this.db);
    const out: TransactionRecord[] = [];
    for (let offset = 0; ; offset += 500) {
      const page = await repo.list({ from, to }, { limit: 500, offset });
      out.push(...page);
      if (page.length < 500) break;
    }
    return out.reverse();
  }
}
