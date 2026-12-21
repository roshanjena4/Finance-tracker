import { createContext, useContext } from 'react';
import type { AccountBalanceService } from '@/services/account-balance-service';
import type { AccountService } from '@/services/account-service';
import type { BackupService } from '@/services/backup-service';
import type { BudgetService } from '@/services/budget-service';
import type { CategoryService } from '@/services/category-service';
import type { CreditCardService } from '@/services/credit-card-service';
import type { ExportService } from '@/services/export-service';
import type { InvestmentService } from '@/services/investment-service';
import type { LendingService } from '@/services/lending-service';
import type { EmiService } from '@/services/emi-service';
import type { IpoService } from '@/services/ipo-service';
import type { LoanService } from '@/services/loan-service';
import type { NetWorthService } from '@/services/net-worth-service';
import type { NotificationService } from '@/services/notification-service';
import type { PeopleService } from '@/services/people-service';
import type { PaymentMethodService } from '@/services/payment-method-service';
import type { RecurringService } from '@/services/recurring-service';
import type { ReportService } from '@/services/report-service';
import type { ReminderService } from '@/services/reminder-service';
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
  budgets: BudgetService;
  recurring: RecurringService;
  reminders: ReminderService;
  notifications: NotificationService;
  reports: ReportService;
  exports: ExportService;
  backups: BackupService;
  loans: LoanService;
  lending: LendingService;
  emi: EmiService;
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
