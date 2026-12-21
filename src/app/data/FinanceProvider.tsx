import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useSecurity } from '@/app/security/security-context';
import { AccountBalanceService } from '@/services/account-balance-service';
import { AccountService } from '@/services/account-service';
import { BackupService } from '@/services/backup-service';
import { BudgetService } from '@/services/budget-service';
import { CategoryService } from '@/services/category-service';
import { CreditCardService } from '@/services/credit-card-service';
import { ExportService } from '@/services/export-service';
import { InvestmentService } from '@/services/investment-service';
import { LendingService } from '@/services/lending-service';
import { EmiService } from '@/services/emi-service';
import { IpoService } from '@/services/ipo-service';
import { LoanService } from '@/services/loan-service';
import { NetWorthService } from '@/services/net-worth-service';
import { NotificationService } from '@/services/notification-service';
import { PeopleService } from '@/services/people-service';
import { PaymentMethodService } from '@/services/payment-method-service';
import { RecurringService } from '@/services/recurring-service';
import { ReportService } from '@/services/report-service';
import { ReminderService } from '@/services/reminder-service';
import { TransactionService } from '@/services/transaction-service';
import { BackgroundWork } from './BackgroundWork';
import { FinanceContext, type FinanceContextValue } from './finance-context';

/** Creates the services over the open database. Rendered only while the app is unlocked. */
export function FinanceProvider({ children }: { children: ReactNode }) {
  const { service } = useSecurity();
  const [version, setVersion] = useState(0);
  const changed = useCallback(() => {
    setVersion((v) => v + 1);
  }, []);
  // Created once per unlock. The database is read here only, never on later renders, so a
  // render that happens while the app is locking cannot touch a closed database.
  const services = useMemo(() => {
    const db = service.database;
    const files = service.files;
    return {
      accounts: new AccountService(db),
      categories: new CategoryService(db),
      methods: new PaymentMethodService(db),
      transactions: new TransactionService(db, files),
      balances: new AccountBalanceService(db),
      cards: new CreditCardService(db, files),
      investments: new InvestmentService(db, files),
      ipos: new IpoService(db, files),
      people: new PeopleService(db),
      netWorth: new NetWorthService(db, files),
      budgets: new BudgetService(db),
      recurring: new RecurringService(db, files),
      reminders: new ReminderService(db),
      notifications: new NotificationService(db, files, service.notifications),
      reports: new ReportService(db, files),
      exports: new ExportService(service.exports),
      backups: new BackupService(db, files),
      loans: new LoanService(db),
      lending: new LendingService(db, files),
      emi: new EmiService(db, files),
    };
  }, [service]);
  const value = useMemo<FinanceContextValue>(
    () => ({ services, version, changed }),
    [services, version, changed],
  );
  return (
    <FinanceContext.Provider value={value}>
      <BackgroundWork />
      {children}
    </FinanceContext.Provider>
  );
}
