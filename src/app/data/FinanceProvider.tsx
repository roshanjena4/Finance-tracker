import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useSecurity } from '@/app/security/security-context';
import { AccountBalanceService } from '@/services/account-balance-service';
import { AccountService } from '@/services/account-service';
import { CategoryService } from '@/services/category-service';
import { CreditCardService } from '@/services/credit-card-service';
import { InvestmentService } from '@/services/investment-service';
import { IpoService } from '@/services/ipo-service';
import { NetWorthService } from '@/services/net-worth-service';
import { PeopleService } from '@/services/people-service';
import { PaymentMethodService } from '@/services/payment-method-service';
import { TransactionService } from '@/services/transaction-service';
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
    };
  }, [service]);
  const value = useMemo<FinanceContextValue>(
    () => ({ services, version, changed }),
    [services, version, changed],
  );
  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
}
