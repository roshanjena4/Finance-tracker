import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Tabs } from '@/components/common/Tabs';
import { AddFab, type AddFabProps } from '@/components/layout/AddFab';
import { SwipePager } from '@/components/layout/SwipePager';
import { WEALTH_TABS, isWealthTab, type WealthTab } from '@/constants/navigation';
import { AccountsPanel } from '@/features/accounts/AccountsPanel';
import { InvestmentAddSheet } from '@/features/investments/InvestmentAddSheet';
import { InvestmentsPanel } from '@/features/investments/InvestmentsPanel';
import { LoansList } from '@/features/loans/LoansList';
import { LentPanel } from '@/features/lending/LentPanel';
import { EmiPanel } from '@/features/emi/EmiPanel';

/**
 * The Wealth tab (owner's decision, December 2026): what you have and what you owe, in one
 * place. Inner tabs Bank · Cash · Cards · Loans · Investments · Lent, in the address
 * (?tab=), swipeable, with one Add button that adds what the open tab is about.
 */
export function WealthScreen() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  // "owed" was the tab's address before Lent replaced it (December 2026).
  const tab: WealthTab = raw === 'owed' ? 'lent' : isWealthTab(raw) ? raw : 'bank';
  const index = WEALTH_TABS.findIndex((t) => t.value === tab);
  const [addingInvestment, setAddingInvestment] = useState(false);

  const select = useCallback(
    (next: WealthTab) => {
      setParams(next === 'bank' ? {} : { tab: next }, { replace: true });
    },
    [setParams],
  );
  const go = useCallback(
    (i: number) => {
      const next = WEALTH_TABS[i];
      if (next) select(next.value);
    },
    [select],
  );

  const add: AddFabProps =
    tab === 'bank'
      ? { label: 'Add a bank account', to: '/accounts/new?kind=bank' }
      : tab === 'cash'
        ? { label: 'Add a cash account', to: '/accounts/new?kind=cash' }
        : tab === 'cards'
          ? { label: 'Add a credit card', to: '/accounts/new?kind=credit_card' }
          : tab === 'loans'
            ? { label: 'Add a loan', to: '/loans/new' }
            : tab === 'emi'
              ? { label: 'Add an EMI', to: '/emi/new' }
              : tab === 'investments'
                ? {
                    label: 'Add an investment or IPO',
                    onClick: () => {
                      setAddingInvestment(true);
                    },
                  }
                : { label: 'Lend money', to: '/lent/new' };

  return (
    <div className="grid gap-4 pb-20">
      <Tabs label="Wealth section" options={WEALTH_TABS} value={tab} onChange={select} />
      <SwipePager
        label="Wealth section"
        index={index}
        count={WEALTH_TABS.length}
        onIndexChange={go}
        render={(i) => {
          switch (WEALTH_TABS[i]?.value) {
            case 'bank':
              return <AccountsPanel kind="bank" />;
            case 'cash':
              return <AccountsPanel kind="cash" />;
            case 'cards':
              return <AccountsPanel kind="credit_card" />;
            case 'loans':
              return <LoansList />;
            case 'investments':
              return <InvestmentsPanel />;
            case 'lent':
              return <LentPanel />;
            case 'emi':
              return <EmiPanel />;
            default:
              return null;
          }
        }}
      />
      <AddFab {...add} />
      <InvestmentAddSheet
        open={addingInvestment}
        onClose={() => {
          setAddingInvestment(false);
        }}
      />
    </div>
  );
}
