import { openingBalanceEntry } from '@/domain/accounting/posting-rules';
import type { LedgerAccountId } from '@/domain/accounting/types';
import { AccountBalanceService } from '@/services/account-balance-service';
import { AccountingService, SYSTEM_ACCOUNTS } from '@/services/accounting-service';
import { createUnlockedSecurity } from '@/test-utils/security';

/**
 * A fresh, migrated, unlocked database with a small chart of accounts. `sbiOpening` (paise) gives
 * the SBI account an opening balance on 1 Jan 2026, for tests that spend from it.
 */
export async function createLedger(options: { sbiOpening?: number } = {}) {
  const { service } = await createUnlockedSecurity();
  const db = service.database;
  const accounting = new AccountingService(db);
  const balances = new AccountBalanceService(db);
  const a = async (
    code: string,
    name: string,
    type: Parameters<AccountingService['createAccount']>[0]['type'],
    subtype: Parameters<AccountingService['createAccount']>[0]['subtype'],
  ) => accounting.createAccount({ code, name, type, subtype });

  const accounts = {
    sbi: await a('asset:sbi', 'Example SBI', 'asset', 'bank'),
    icici: await a('asset:icici', 'Example ICICI', 'asset', 'bank'),
    cash: await a('asset:cash', 'Cash', 'asset', 'cash'),
    card: await a('liability:card', 'Example Card', 'liability', 'credit_card'),
    friend: await a('asset:receivable:friend', 'Owed by Example Friend', 'asset', 'receivable'),
    loanTaken: await a('liability:payable:loan', 'Loan from Example Lender', 'liability', 'payable'),
    interestIncome: await a('income:interest', 'Interest income', 'income', 'income'),
    interestExpense: await a('expense:interest', 'Interest paid', 'expense', 'expense'),
    income: (await accounting.accountByCode(SYSTEM_ACCOUNTS.income)).id,
    expense: (await accounting.accountByCode(SYSTEM_ACCOUNTS.expenses)).id,
    opening: (await accounting.accountByCode(SYSTEM_ACCOUNTS.openingBalances)).id,
  } satisfies Record<string, LedgerAccountId>;

  if (options.sbiOpening !== undefined) {
    await accounting.post(
      openingBalanceEntry({
        date: '2026-01-01',
        account: accounts.sbi,
        openingEquity: accounts.opening,
        amount: options.sbiOpening,
      }),
    );
  }

  return { db, accounting, balances, accounts };
}

export const rupees = (r: number): number => Math.round(r * 100);
