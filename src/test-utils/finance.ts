import { AccountBalanceService } from '@/services/account-balance-service';
import { AccountService } from '@/services/account-service';
import { CategoryService } from '@/services/category-service';
import { PaymentMethodService } from '@/services/payment-method-service';
import { TransactionService } from '@/services/transaction-service';
import { createUnlockedSecurity } from './security';

/**
 * Unlocked app with two bank accounts, cash, and the default categories and payment methods. The
 * accounts open on 1 Dec 2026 unless another date is given.
 */
export async function createFinance(openingDate = '2026-12-01') {
  const { service, platform, recoveryKey } = await createUnlockedSecurity();
  const db = service.database;
  const accounts = new AccountService(db);
  const categories = new CategoryService(db);
  const methods = new PaymentMethodService(db);
  const transactions = new TransactionService(db, platform.files);
  const balances = new AccountBalanceService(db);

  const sbi = await accounts.create({
    kind: 'bank',
    name: 'Example SBI',
    bankName: 'SBI',
    accountType: 'savings',
    openingBalance: 5_000_000,
    openingDate,
  });
  const icici = await accounts.create({
    kind: 'bank',
    name: 'Example ICICI',
    bankName: 'ICICI',
    accountType: 'salary',
    openingBalance: 0,
    openingDate,
  });
  const cash = await accounts.create({
    kind: 'cash',
    name: 'Cash',
    accountType: 'cash',
    openingBalance: 200_000,
    openingDate,
  });

  const tree = await categories.tree();
  const id = (name: string) => {
    const found = tree.find((c) => c.name === name);
    if (!found) throw new Error(`No category ${name}`);
    return found.id;
  };
  const allMethods = await methods.list();
  const method = (name: string) => {
    const found = allMethods.find((m) => m.name === name);
    if (!found) throw new Error(`No payment method ${name}`);
    return found.id;
  };

  return {
    security: service,
    recoveryKey,
    db,
    platform,
    accounts,
    categories,
    methods,
    transactions,
    balances,
    ids: {
      sbi,
      icici,
      cash,
      income: id('Income'),
      food: id('Food & Dining'),
      transport: id('Transportation'),
      cashMethod: method('Cash'),
      gpay: method('Google Pay'),
      bankTransfer: method('Bank transfer'),
      other: method('Other'),
    },
  };
}

export async function balanceOf(
  f: Awaited<ReturnType<typeof createFinance>>,
  accountId: number,
): Promise<number> {
  const account = await f.accounts.get(accountId);
  if (!account) throw new Error('missing account');
  return account.balance;
}

/**
 * Puts money into an account as income on an early date, so tests can spend it: an account can't
 * spend more than it holds.
 */
export async function fund(
  f: Awaited<ReturnType<typeof createFinance>>,
  accountId: number,
  amount: number,
  date = '2025-01-01',
): Promise<void> {
  await f.transactions.create({
    type: 'income',
    date,
    amount,
    accountId,
    categoryId: f.ids.income,
    paymentMethodId: accountId === f.ids.cash ? f.ids.cashMethod : f.ids.bankTransfer,
    description: 'Test funds',
  });
}
