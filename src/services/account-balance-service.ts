import {
  naturalBalance,
  type AccountType,
  type LedgerAccountId,
  type LedgerDate,
} from '@/domain/accounting/types';
import type { Paise } from '@/domain/money/money';
import type { SqlExecutor } from '@/infrastructure/database/driver';
import { LedgerRepository } from '@/infrastructure/database/repositories/ledger-repository';

export interface AccountBalance {
  accountId: LedgerAccountId;
  name: string;
  type: AccountType;
  /** As a person reads it: assets and owed amounts both positive. */
  balance: Paise;
}

function safeSum(values: readonly number[]): Paise {
  const total = values.reduce((sum, v) => sum + BigInt(v), 0n);
  if (total > BigInt(Number.MAX_SAFE_INTEGER) || total < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError('A total is outside the supported range.');
  }
  return Number(total);
}

/**
 * Balances calculated from the ledger, the single source of truth (MASTER_REQUIREMENTS §2, §21).
 * Only posted entries count; drafts never affect any figure.
 */
export class AccountBalanceService {
  constructor(private readonly db: SqlExecutor) {}

  async balance(accountId: LedgerAccountId, asOf?: LedgerDate): Promise<Paise> {
    const ledger = new LedgerRepository(this.db);
    const account = await ledger.getAccount(accountId);
    if (!account) throw new Error('Ledger account not found.');
    return naturalBalance(account.type, await ledger.rawBalance(accountId, asOf));
  }

  async balances(asOf?: LedgerDate): Promise<AccountBalance[]> {
    const ledger = new LedgerRepository(this.db);
    const raw = await ledger.rawBalances(asOf !== undefined ? { to: asOf } : {});
    return (await ledger.listAccounts()).map((account) => ({
      accountId: account.id,
      name: account.name,
      type: account.type,
      balance: naturalBalance(account.type, raw.get(account.id) ?? 0),
    }));
  }

  /** Income and expense totals for a period (inclusive), for monthly figures. */
  /**
   * Income and expense totals for a period (inclusive), for monthly figures. Realised investment
   * gains and losses are reported separately as `gains` and are not part of income.
   */
  async periodTotals(
    from: LedgerDate,
    to: LedgerDate,
  ): Promise<{ income: Paise; expenses: Paise; gains: Paise }> {
    const ledger = new LedgerRepository(this.db);
    const raw = await ledger.rawBalances({ from, to });
    const accounts = await ledger.listAccounts();
    const GAINS = 'income:investment-gains';
    const of = (type: AccountType, include: (code: string) => boolean) =>
      safeSum(
        accounts
          .filter((a) => a.type === type && include(a.code))
          .map((a) => naturalBalance(type, raw.get(a.id) ?? 0)),
      );
    return {
      income: of('income', (code) => code !== GAINS),
      expenses: of('expense', () => true),
      gains: of('income', (code) => code === GAINS),
    };
  }

  /**
   * Net worth = total assets − total liabilities (MASTER_REQUIREMENTS §16), from the ledger.
   * Credit limits, drafts and pending items are never part of it.
   */
  async netWorth(asOf?: LedgerDate): Promise<{ assets: Paise; liabilities: Paise; netWorth: Paise }> {
    const all = await this.balances(asOf);
    const assets = safeSum(all.filter((b) => b.type === 'asset').map((b) => b.balance));
    const liabilities = safeSum(all.filter((b) => b.type === 'liability').map((b) => b.balance));
    return { assets, liabilities, netWorth: assets - liabilities };
  }

  /** Sum of every posted line across the whole ledger. Always zero in a healthy book. */
  async trialBalanceDifference(): Promise<Paise> {
    const raw = await new LedgerRepository(this.db).rawBalances();
    return safeSum([...raw.values()]);
  }
}
