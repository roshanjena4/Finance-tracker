import { isCategoryIcon } from '@/domain/transactions/category-icons';
import { CATEGORY_COLORS, type CategoryColor, type CategoryKind } from '@/domain/transactions/types';
import type { SqlDriver } from '@/infrastructure/database/driver';
import { BudgetRepository } from '@/infrastructure/database/repositories/budget-repository';
import { RecurringRepository } from '@/infrastructure/database/repositories/recurring-repository';
import {
  CategoryRepository,
  type CategoryRecord,
} from '@/infrastructure/database/repositories/category-repository';

export type { CategoryRecord } from '@/infrastructure/database/repositories/category-repository';

export class CategoryError extends Error {
  constructor(
    message: string,
    readonly reason: 'not-found' | 'name-taken' | 'invalid' | 'in-use' | 'has-subcategories',
  ) {
    super(message);
    this.name = 'CategoryError';
  }
}

export interface CategoryNode extends CategoryRecord {
  children: CategoryRecord[];
}

export interface CategoryInput {
  name: string;
  icon: string;
  color: CategoryColor;
}

/**
 * User-managed categories and one level of subcategories (MASTER_REQUIREMENTS §8). A category
 * used by transactions cannot simply be deleted: it is disabled, or its transactions are moved to
 * another category first.
 */
export class CategoryService {
  constructor(
    private readonly db: SqlDriver,
    private readonly now: () => number = () => Date.now(),
  ) {}

  private iso(): string {
    return new Date(this.now()).toISOString();
  }

  private validate(input: CategoryInput): string {
    const name = input.name.trim();
    if (name.length < 1 || name.length > 40)
      throw new CategoryError('Enter a name up to 40 characters.', 'invalid');
    if (!isCategoryIcon(input.icon)) throw new CategoryError('Choose an icon from the list.', 'invalid');
    if (!(CATEGORY_COLORS as readonly string[]).includes(input.color))
      throw new CategoryError('Choose a colour from the list.', 'invalid');
    return name;
  }

  async tree(kind?: CategoryKind): Promise<CategoryNode[]> {
    const all = await new CategoryRepository(this.db).list();
    const tops = all.filter((c) => c.parentId === null && (kind === undefined || c.kind === kind));
    return tops.map((top) => ({ ...top, children: all.filter((c) => c.parentId === top.id) }));
  }

  async get(id: number): Promise<CategoryRecord | null> {
    return new CategoryRepository(this.db).get(id);
  }

  async create(input: CategoryInput & { kind: CategoryKind; parentId?: number | null }): Promise<number> {
    const name = this.validate(input);
    return this.db.transaction(async (tx) => {
      const repo = new CategoryRepository(tx);
      const parentId = input.parentId ?? null;
      if (parentId !== null) {
        const parent = await repo.get(parentId);
        if (parent?.parentId !== null || parent.kind !== input.kind) {
          throw new CategoryError('Choose a main category of the same kind.', 'invalid');
        }
      }
      if (await repo.nameTaken(parentId, input.kind, name))
        throw new CategoryError('That name is already used here.', 'name-taken');
      return repo.insert({
        parentId,
        kind: input.kind,
        name,
        icon: input.icon,
        color: input.color,
        now: this.iso(),
      });
    });
  }

  async update(id: number, input: CategoryInput): Promise<void> {
    const name = this.validate(input);
    await this.db.transaction(async (tx) => {
      const repo = new CategoryRepository(tx);
      const current = await repo.get(id);
      if (!current) throw new CategoryError('This category no longer exists.', 'not-found');
      if (await repo.nameTaken(current.parentId, current.kind, name, id))
        throw new CategoryError('That name is already used here.', 'name-taken');
      await repo.update(id, { name, icon: input.icon, color: input.color, now: this.iso() });
    });
  }

  /** Disabling hides it from new transactions; history keeps it. Applies to its subcategories too. */
  async setEnabled(id: number, enabled: boolean): Promise<void> {
    await new CategoryRepository(this.db).setEnabled(id, enabled, this.iso());
  }

  /** Moves a category one place up or down among its siblings. */
  async move(id: number, direction: 'up' | 'down'): Promise<void> {
    await this.db.transaction(async (tx) => {
      const repo = new CategoryRepository(tx);
      const current = await repo.get(id);
      if (!current) throw new CategoryError('This category no longer exists.', 'not-found');
      const siblings = (await repo.list()).filter(
        (c) => c.parentId === current.parentId && c.kind === current.kind,
      );
      const index = siblings.findIndex((c) => c.id === id);
      const other = siblings[direction === 'up' ? index - 1 : index + 1];
      if (!other) return;
      const now = this.iso();
      // Renumber the whole group so orders stay distinct, then swap the two.
      for (const [i, sibling] of siblings.entries()) await repo.setSortOrder(sibling.id, i + 1, now);
      await repo.setSortOrder(id, direction === 'up' ? index : index + 2, now);
      await repo.setSortOrder(other.id, index + 1, now);
    });
  }

  /** What uses a category: transactions and recurring rules (which move together), subcategories, budgets. */
  async usage(
    id: number,
  ): Promise<{ transactions: number; children: number; rules: number; budgets: number }> {
    return {
      ...(await new CategoryRepository(this.db).usage(id)),
      rules: await new RecurringRepository(this.db).countForCategory(id),
      budgets: await new BudgetRepository(this.db).countForCategory(id),
    };
  }

  /**
   * Deletes a category. If transactions use it, `reassignTo` must name another category of the
   * same kind; those transactions, and recurring rules using it, move there first. Ledger amounts
   * are never touched. Budgets set for the category are removed with it.
   */
  async delete(id: number, reassignTo?: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      const repo = new CategoryRepository(tx);
      const current = await repo.get(id);
      if (!current) throw new CategoryError('This category no longer exists.', 'not-found');
      const usage = await repo.usage(id);
      if (usage.children > 0)
        throw new CategoryError('Delete or move its subcategories first.', 'has-subcategories');
      const rules = new RecurringRepository(tx);
      const ruleCount = await rules.countForCategory(id);
      if (usage.transactions > 0 || ruleCount > 0) {
        if (reassignTo === undefined)
          throw new CategoryError('Transactions use this category. Choose where they should move.', 'in-use');
        const target = await repo.get(reassignTo);
        if (!target || target.id === id || target.kind !== current.kind) {
          throw new CategoryError('Choose another category of the same kind.', 'invalid');
        }
        await repo.reassignTransactions(id, reassignTo, this.iso());
        await rules.reassignCategory(id, reassignTo, this.iso());
      }
      await new BudgetRepository(tx).deleteForCategory(id);
      await repo.delete(id);
    });
  }
}
