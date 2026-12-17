import {
  budgetStatus,
  isBudgetMonth,
  isWarningPercent,
  monthRange,
  type BudgetMonth,
  type BudgetStatus,
} from '@/domain/budgets/budget';
import { MAX_ABS_PAISE } from '@/domain/money/money';
import type { CategoryColor } from '@/domain/transactions/types';
import type { SqlDriver } from '@/infrastructure/database/driver';
import { BudgetRepository } from '@/infrastructure/database/repositories/budget-repository';
import {
  CategoryRepository,
  type CategoryRecord,
} from '@/infrastructure/database/repositories/category-repository';

export class BudgetError extends Error {
  constructor(
    message: string,
    readonly reason: 'invalid' | 'category' | 'duplicate',
  ) {
    super(message);
    this.name = 'BudgetError';
  }
}

export interface BudgetLine {
  budgetId: number;
  /** NULL for the overall budget. */
  categoryId: number | null;
  name: string;
  icon: string | null;
  color: CategoryColor | null;
  /** Set for a subcategory. */
  parentName: string | null;
  warningPercent: number;
  status: BudgetStatus;
}

export interface CategorySpending {
  categoryId: number;
  name: string;
  icon: string;
  color: CategoryColor;
  parentName: string | null;
  spent: number;
}

export interface BudgetOverview {
  month: BudgetMonth;
  overall: BudgetLine | null;
  categories: BudgetLine[];
  /** All spending in the month. */
  spent: number;
  /** Top-level categories with spending in the month and no budget of their own (for comparison). */
  unbudgeted: CategorySpending[];
  /**
   * Spending in the month that no category budget covers: everything except spending in a category
   * that has a budget, or whose parent category has one. The overall budget is a cap on the total,
   * not a category, so it does not make spending "budgeted" here.
   */
  unbudgetedSpent: number;
}

export interface BudgetPlanLine {
  categoryId: number;
  amount: number;
  warningPercent: number;
}

export interface BudgetPlan {
  overall: { amount: number; warningPercent: number } | null;
  categories: BudgetPlanLine[];
}

export interface BudgetCrossing {
  budgetId: number;
  level: 'warning' | 'exceeded';
}

/**
 * Monthly budgets (MASTER_REQUIREMENTS §9). Budgets exist only for months the person set up:
 * nothing is copied into a new month unless they ask, and then only into the form, to be saved by
 * them. Spending is always calculated from transactions; pending recurring entries are not
 * transactions, so they never count.
 */
export class BudgetService {
  constructor(
    private readonly db: SqlDriver,
    private readonly now: () => number = () => Date.now(),
  ) {}

  private iso(): string {
    return new Date(this.now()).toISOString();
  }

  /** Spending per category, with each top-level category including its subcategories. */
  private async spending(month: BudgetMonth, categories: CategoryRecord[]) {
    const { from, to } = monthRange(month);
    const direct = await new BudgetRepository(this.db).spendingByCategory(from, to);
    const rolled = new Map<number, number>();
    for (const c of categories) {
      const own = direct.get(c.id) ?? 0;
      rolled.set(c.id, (rolled.get(c.id) ?? 0) + own);
      if (c.parentId !== null) rolled.set(c.parentId, (rolled.get(c.parentId) ?? 0) + own);
    }
    let total = 0;
    for (const value of direct.values()) total += value;
    return { rolled, total, direct };
  }

  async overview(month: BudgetMonth): Promise<BudgetOverview> {
    if (!isBudgetMonth(month)) throw new BudgetError('Choose a valid month.', 'invalid');
    const categories = await new CategoryRepository(this.db).list();
    const byId = new Map(categories.map((c) => [c.id, c]));
    const { rolled, total, direct } = await this.spending(month, categories);
    const budgets = await new BudgetRepository(this.db).forMonth(month);

    let overall: BudgetLine | null = null;
    const lines: BudgetLine[] = [];
    for (const b of budgets) {
      if (b.categoryId === null) {
        overall = {
          budgetId: b.id,
          categoryId: null,
          name: 'All spending',
          icon: null,
          color: null,
          parentName: null,
          warningPercent: b.warningPercent,
          status: budgetStatus(b.amount, total, b.warningPercent),
        };
        continue;
      }
      const c = byId.get(b.categoryId);
      if (!c) continue;
      lines.push({
        budgetId: b.id,
        categoryId: c.id,
        name: c.name,
        icon: c.icon,
        color: c.color,
        parentName: c.parentId !== null ? (byId.get(c.parentId)?.name ?? null) : null,
        warningPercent: b.warningPercent,
        status: budgetStatus(b.amount, rolled.get(c.id) ?? 0, b.warningPercent),
      });
    }
    // Parents first, each followed by its subcategories, in category order.
    const order = new Map<number, number>();
    categories.filter((c) => c.kind === 'expense').forEach((c, i) => order.set(c.id, i));
    const sortKey = (l: BudgetLine) => {
      const c = l.categoryId !== null ? byId.get(l.categoryId) : undefined;
      const parent = c?.parentId ?? c?.id ?? 0;
      return [order.get(parent) ?? 0, c?.parentId === null ? -1 : (order.get(c?.id ?? 0) ?? 0)];
    };
    lines.sort((a, b) => {
      const [a1 = 0, a2 = 0] = sortKey(a);
      const [b1 = 0, b2 = 0] = sortKey(b);
      return a1 - b1 || a2 - b2;
    });

    const budgeted = new Set(lines.map((l) => l.categoryId));
    const unbudgeted = categories
      .filter((c) => c.kind === 'expense' && c.parentId === null && !budgeted.has(c.id))
      .map((c) => ({
        categoryId: c.id,
        name: c.name,
        icon: c.icon,
        color: c.color,
        parentName: null,
        spent: rolled.get(c.id) ?? 0,
      }))
      .filter((c) => c.spent !== 0)
      .sort((a, b) => b.spent - a.spent);

    let covered = 0;
    for (const [categoryId, amount] of direct) {
      const parent = byId.get(categoryId)?.parentId ?? null;
      if (budgeted.has(categoryId) || (parent !== null && budgeted.has(parent))) covered += amount;
    }

    return { month, overall, categories: lines, spent: total, unbudgeted, unbudgetedSpent: total - covered };
  }

  /** Months that have budgets, newest first (budget history). */
  async months(): Promise<BudgetMonth[]> {
    return new BudgetRepository(this.db).months();
  }

  /** The month's saved budgets as a plan, for the edit form. */
  async plan(month: BudgetMonth): Promise<BudgetPlan> {
    const budgets = await new BudgetRepository(this.db).forMonth(month);
    const overall = budgets.find((b) => b.categoryId === null);
    return {
      overall: overall ? { amount: overall.amount, warningPercent: overall.warningPercent } : null,
      categories: budgets.flatMap((b) =>
        b.categoryId === null
          ? []
          : [{ categoryId: b.categoryId, amount: b.amount, warningPercent: b.warningPercent }],
      ),
    };
  }

  /**
   * The latest earlier month that has budgets, offered as a starting point for an empty month. The
   * person decides whether to use it; nothing is saved by this call (§9).
   */
  async earlierPlan(month: BudgetMonth): Promise<{ month: BudgetMonth; plan: BudgetPlan } | null> {
    const earlier = (await this.months()).find((m) => m < month);
    if (!earlier) return null;
    const plan = await this.plan(earlier);
    // Leave out categories that have since been deleted or turned off.
    const categories = new Map((await new CategoryRepository(this.db).list()).map((c) => [c.id, c]));
    return {
      month: earlier,
      plan: { ...plan, categories: plan.categories.filter((l) => categories.get(l.categoryId)?.isEnabled) },
    };
  }

  /** Saves the whole month as given: lines not in the plan are removed. */
  async saveMonth(month: BudgetMonth, plan: BudgetPlan): Promise<void> {
    if (!isBudgetMonth(month)) throw new BudgetError('Choose a valid month.', 'invalid');
    const valid = (amount: number, warning: number) =>
      Number.isSafeInteger(amount) && amount > 0 && amount <= MAX_ABS_PAISE && isWarningPercent(warning);
    if (plan.overall && !valid(plan.overall.amount, plan.overall.warningPercent))
      throw new BudgetError('Enter an amount above zero and a warning level from 1 to 100%.', 'invalid');
    const seen = new Set<number>();
    for (const line of plan.categories) {
      if (!valid(line.amount, line.warningPercent))
        throw new BudgetError('Enter an amount above zero and a warning level from 1 to 100%.', 'invalid');
      if (seen.has(line.categoryId))
        throw new BudgetError('Each category can have one budget a month.', 'duplicate');
      seen.add(line.categoryId);
    }

    await this.db.transaction(async (tx) => {
      const repo = new BudgetRepository(tx);
      const categories = new CategoryRepository(tx);
      for (const line of plan.categories) {
        if ((await categories.get(line.categoryId))?.kind !== 'expense')
          throw new BudgetError('Budgets are for expense categories.', 'category');
      }
      const existing = await repo.forMonth(month);
      const now = this.iso();
      const wanted = new Map<number | null, { amount: number; warningPercent: number }>(
        plan.categories.map((l) => [l.categoryId, l]),
      );
      if (plan.overall) wanted.set(null, plan.overall);
      for (const b of existing) {
        const next = wanted.get(b.categoryId);
        if (!next) await repo.delete(b.id);
        else if (next.amount !== b.amount || next.warningPercent !== b.warningPercent)
          await repo.update(b.id, { ...next, now });
        wanted.delete(b.categoryId);
      }
      for (const [categoryId, line] of wanted) await repo.insert({ month, categoryId, ...line, now });
    });
  }

  /**
   * Budgets in the month that have newly reached their warning level or been exceeded. Each level
   * is reported once per budget (again only after its amount or warning level changes).
   */
  async takeCrossings(month: BudgetMonth): Promise<BudgetCrossing[]> {
    const overview = await this.overview(month);
    const records = new Map((await new BudgetRepository(this.db).forMonth(month)).map((b) => [b.id, b]));
    const crossings: BudgetCrossing[] = [];
    await this.db.transaction(async (tx) => {
      const repo = new BudgetRepository(tx);
      const now = this.iso();
      for (const line of [...(overview.overall ? [overview.overall] : []), ...overview.categories]) {
        const record = records.get(line.budgetId);
        if (!record) continue;
        if (line.status.level === 'exceeded' && record.exceededAt === null) {
          await repo.markNotified(record.id, 'exceeded', now);
          if (record.warnedAt === null) await repo.markNotified(record.id, 'warning', now);
          crossings.push({ budgetId: record.id, level: 'exceeded' });
        } else if (line.status.level !== 'ok' && record.warnedAt === null) {
          await repo.markNotified(record.id, 'warning', now);
          crossings.push({ budgetId: record.id, level: 'warning' });
        }
      }
    });
    return crossings;
  }
}
