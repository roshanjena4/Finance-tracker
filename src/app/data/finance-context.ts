import { createContext, useContext } from 'react';
import type { AccountBalanceService } from '@/services/account-balance-service';
import type { AccountService } from '@/services/account-service';
import type { CategoryService } from '@/services/category-service';
import type { CreditCardService } from '@/services/credit-card-service';
import type { InvestmentService } from '@/services/investment-service';
import type { IpoService } from '@/services/ipo-service';
import type { NetWorthService } from '@/services/net-worth-service';
import type { PeopleService } from '@/services/people-service';
import type { PaymentMethodService } from '@/services/payment-method-service';
import type { TransactionService } from '@/services/transaction-service';

export interface FinanceServices {
  accounts: AccountService;
  categories: CategoryService;
  methods: PaymentMethodService;
  transactions: TransactionService;
  balances: AccountBalanceService;
  cards: CreditCardService;
  investments: InvestmentService;
  ipos: IpoService;
  people: PeopleService;
  netWorth: NetWorthService;
}

export interface FinanceContextValue {
  services: FinanceServices;
  /** Increases after every change, so screens reload what they show. */
  version: number;
  /** Call after any successful change to financial data. */
  changed: () => void;
}

export const FinanceContext = createContext<FinanceContextValue | null>(null);

export function useFinance(): FinanceContextValue {
  const value = useContext(FinanceContext);
  if (!value) throw new Error('useFinance must be used inside FinanceProvider (only while unlocked).');
  return value;
}
