import type { JournalDraft, LedgerAccountId, LedgerDate } from '@/domain/accounting/types';
import type { Paise } from '@/domain/money/money';
import type { InvestmentAction } from './types';

export class InvestmentRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvestmentRuleError';
  }
}

export interface InvestmentLedgers {
  /** The investment's own asset account (its book value). */
  holding: LedgerAccountId;
  /** The bank or cash account, for actions that move one. */
  account?: LedgerAccountId;
  openingEquity: LedgerAccountId;
  salaryIncome: LedgerAccountId;
  investmentIncome: LedgerAccountId;
  gains: LedgerAccountId;
  expense: LedgerAccountId;
}

/**
 * How each investment event is written to the ledger (docs/ACCOUNTING_CONVENTIONS.md §4c).
 * `amount` is always positive. For a sale, `gain` is the realised profit (negative for a loss),
 * and the cost taken off the holding is amount − gain.
 */
export function investmentEntry(input: {
  action: InvestmentAction;
  date: LedgerDate;
  amount: Paise;
  gain?: Paise;
  ledgers: InvestmentLedgers;
  description?: string;
}): JournalDraft {
  const { action, amount, ledgers: l } = input;
  if (!Number.isSafeInteger(amount) || amount <= 0)
    throw new InvestmentRuleError('The amount must be more than zero.');
  const base = {
    kind: 'adjustment' as const,
    date: input.date,
    ...(input.description ? { description: input.description } : {}),
  };
  const account = (): LedgerAccountId => {
    if (l.account === undefined) throw new InvestmentRuleError('Choose the account the money moves through.');
    return l.account;
  };
  switch (action) {
    case 'buy':
      return {
        ...base,
        lines: [
          { accountId: l.holding, amount },
          { accountId: account(), amount: -amount },
        ],
      };
    case 'opening':
      return {
        ...base,
        kind: 'opening_balance',
        lines: [
          { accountId: l.holding, amount },
          { accountId: l.openingEquity, amount: -amount },
        ],
      };
    case 'salary_contribution':
      return {
        ...base,
        lines: [
          { accountId: l.holding, amount },
          { accountId: l.salaryIncome, amount: -amount },
        ],
      };
    case 'withdraw':
      return {
        ...base,
        lines: [
          { accountId: account(), amount },
          { accountId: l.holding, amount: -amount },
        ],
      };
    case 'interest_paid':
    case 'dividend':
      return {
        ...base,
        kind: 'income',
        lines: [
          { accountId: account(), amount },
          { accountId: l.investmentIncome, amount: -amount },
        ],
      };
    case 'interest_credited':
      return {
        ...base,
        kind: 'income',
        lines: [
          { accountId: l.holding, amount },
          { accountId: l.investmentIncome, amount: -amount },
        ],
      };
    case 'charge':
      return {
        ...base,
        kind: 'expense',
        lines: [
          { accountId: l.expense, amount },
          { accountId: account(), amount: -amount },
        ],
      };
    case 'sell': {
      const gain = input.gain ?? 0;
      if (!Number.isSafeInteger(gain)) throw new InvestmentRuleError('Enter the profit or loss in rupees.');
      const cost = amount - gain;
      if (cost < 0) throw new InvestmentRuleError('The profit cannot be more than the sale amount.');
      const lines: JournalDraft['lines'] = [{ accountId: account(), amount }];
      if (cost > 0) lines.push({ accountId: l.holding, amount: -cost });
      if (gain !== 0) lines.push({ accountId: l.gains, amount: -gain });
      return { ...base, lines };
    }
  }
}
