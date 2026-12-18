import { naturalBalance, type LedgerAccountId, type LedgerDate } from '@/domain/accounting/types';
import { formatINRInline } from '@/domain/money/money';
import type { SqlExecutor } from '@/infrastructure/database/driver';
import { AccountRepository } from '@/infrastructure/database/repositories/account-repository';
import {
  LedgerRepository,
  type LedgerAccount,
} from '@/infrastructure/database/repositories/ledger-repository';
import { formatDate } from '@/utils/dates';

/** Refused because an account would not have the money (or the credit) for the change. */
export class BalanceError extends Error {
  constructor(
    message: string,
    readonly accountName: string,
    /** How much more the change needs than is there, in paise. */
    readonly shortBy: number,
  ) {
    super(message);
    this.name = 'BalanceError';
  }
}

/** What the change does, for wording the refusal. */
export type GuardedChange = 'post' | 'delete';

interface Guarded {
  account: LedgerAccount;
  /** Credit cards only: the limit, in paise. */
  limit: number | null;
}

/** Money that is spent from: bank, cash, money lent, investments and other assets. */
const SPENDABLE = new Set(['bank', 'cash', 'receivable', 'investment', 'other_asset']);

/** The lowest headroom on or after a date, and the day it happens. */
interface Lowest {
  amount: number;
  date: LedgerDate;
}

/**
 * Keeps every account within what it holds (owner's decision, December 2026): bank, cash,
 * investments and other assets never go below zero, and a credit card never owes more than its
 * limit, on the day of a change or on any later day. Opening balances are facts and are never
 * refused. Accounts that are already short (from data saved before this rule) only refuse changes
 * that make the shortfall worse.
 */
export class BalanceGuard {
  private readonly guarded = new Map<LedgerAccountId, Guarded>();
  private readonly before = new Map<LedgerAccountId, Lowest>();

  private constructor(
    private readonly tx: SqlExecutor,
    private readonly from: LedgerDate,
    private readonly change: GuardedChange,
  ) {}

  /** Records the accounts' headroom before the change. */
  static async start(
    tx: SqlExecutor,
    accountIds: Iterable<LedgerAccountId>,
    from: LedgerDate,
    change: GuardedChange,
  ): Promise<BalanceGuard> {
    const guard = new BalanceGuard(tx, from, change);
    const ledger = new LedgerRepository(tx);
    const ids = new Set(accountIds);
    let cards: Map<number, number> | null = null;
    for (const id of ids) {
      const account = await ledger.getAccount(id);
      if (!account) continue;
      let limit: number | null = null;
      if (account.subtype === 'credit_card') {
        cards ??= new Map(
          (await new AccountRepository(tx).list())
            .filter((a) => a.creditLimit !== null)
            .map((a) => [a.ledgerAccountId, a.creditLimit ?? 0]),
        );
        limit = cards.get(id) ?? null;
        if (limit === null) continue;
      } else if (!SPENDABLE.has(account.subtype)) {
        continue;
      }
      const entry = { account, limit };
      guard.guarded.set(id, entry);
      guard.before.set(id, await guard.lowest(entry));
    }
    return guard;
  }

  private async lowest(g: Guarded): Promise<Lowest> {
    const days = await new LedgerRepository(this.tx).dailyTotals(g.account.id);
    const headroom = (raw: number) => {
      const natural = naturalBalance(g.account.type, raw);
      return g.limit === null ? natural : g.limit - natural;
    };
    let raw = 0;
    let i = 0;
    while (i < days.length && (days[i]?.date ?? '') < this.from) {
      raw += days[i]?.total ?? 0;
      i += 1;
    }
    // The balance just before the day counts too, so a day with no entries is still checked.
    let low: Lowest = { amount: headroom(raw), date: this.from };
    for (; i < days.length; i += 1) {
      const day = days[i];
      if (!day) break;
      raw += day.total;
      const amount = headroom(raw);
      if (amount < low.amount) low = { amount, date: day.date };
    }
    return low;
  }

  /** Throws a BalanceError if the change left an account short and made it worse. */
  async finish(): Promise<void> {
    for (const [id, g] of this.guarded) {
      const after = await this.lowest(g);
      const before = this.before.get(id);
      if (after.amount >= 0 || !before || after.amount >= before.amount) continue;
      throw this.refusal(g, before, after);
    }
  }

  private refusal(g: Guarded, before: Lowest, after: Lowest): BalanceError {
    const name = g.account.name;
    const card = g.limit !== null;
    const short = before.amount < 0 ? before.amount - after.amount : 0 - after.amount;
    const shortText = formatINRInline(short);
    if (this.change === 'delete') {
      return new BalanceError(
        card
          ? `This can't be deleted: ${name} would go ${shortText} over its credit limit. Delete or change the later spending first.`
          : `This can't be deleted: ${name} would be ${shortText} short. Delete or change the later spending first.`,
        name,
        short,
      );
    }
    if (after.date > this.from) {
      return new BalanceError(
        card
          ? `Not enough credit on ${name}: with later spending it would go ${shortText} over its limit on ${formatDate(after.date)}.`
          : `Not enough money in ${name}: with later spending it would be ${shortText} short on ${formatDate(after.date)}.`,
        name,
        short,
      );
    }
    const available = formatINRInline(Math.max(0, before.amount));
    return new BalanceError(
      card
        ? `Not enough credit on ${name}. Only ${available} of the limit is available; this is ${shortText} more.`
        : `Not enough money in ${name}. Only ${available} is available; this is ${shortText} more.`,
      name,
      short,
    );
  }
}
