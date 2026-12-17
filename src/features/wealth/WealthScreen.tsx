import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Tabs } from '@/components/common/Tabs';
import { AddFab, type AddFabProps } from '@/components/layout/AddFab';
import { useSwipeTabs } from '@/components/layout/screen-chrome';
import { WEALTH_TABS, isWealthTab, type WealthTab } from '@/constants/navigation';
import { AccountsPanel } from '@/features/accounts/AccountsPanel';
import { InvestmentAddSheet } from '@/features/investments/InvestmentAddSheet';
import { InvestmentsPanel } from '@/features/investments/InvestmentsPanel';
import { LoansList } from '@/features/loans/LoansList';
import { cn } from '@/utils/cn';
import { OwedPanel } from './OwedPanel';

/**
 * The Wealth tab (owner's decision, December 2026): what you have and what you owe, in one
 * place. Inner tabs Bank · Cash · Cards · Loans · Investments · Owed to you, in the address
 * (?tab=), swipeable, with one Add button that adds what the open tab is about.
 */
export function WealthScreen() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab: WealthTab = isWealthTab(raw) ? raw : 'bank';
  const index = WEALTH_TABS.findIndex((t) => t.value === tab);
  const [addingInvestment, setAddingInvestment] = useState(false);

  // The panel slides in from the side of the tab you moved to.
  const [lastIndex, setLastIndex] = useState(index);
  const [direction, setDirection] = useState<'right' | 'left'>('right');
  if (index !== lastIndex) {
    setDirection(index > lastIndex ? 'right' : 'left');
    setLastIndex(index);
  }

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
  useSwipeTabs(index, WEALTH_TABS.length, go);

  const add: AddFabProps | null =
    tab === 'bank'
      ? { label: 'Add a bank account', to: '/accounts/new?kind=bank' }
      : tab === 'cash'
        ? { label: 'Add a cash account', to: '/accounts/new?kind=cash' }
        : tab === 'cards'
          ? { label: 'Add a credit card', to: '/accounts/new?kind=credit_card' }
          : tab === 'loans'
            ? { label: 'Add a loan', to: '/loans/new' }
            : tab === 'investments'
              ? {
                  label: 'Add an investment or IPO',
                  onClick: () => {
                    setAddingInvestment(true);
                  },
                }
              : null; // Owed to you comes from shared expenses; nothing to add here directly.

  return (
    <div className="grid gap-4 pb-20">
      <Tabs label="Wealth section" options={WEALTH_TABS} value={tab} onChange={select} />
      <div
        key={tab}
        className={cn(
          direction === 'right'
            ? 'motion-safe:animate-[enter-from-right_var(--dur-short)_var(--ease-out)_backwards]'
            : 'motion-safe:animate-[enter-from-left_var(--dur-short)_var(--ease-out)_backwards]',
        )}
      >
        {tab === 'bank' ? <AccountsPanel kind="bank" /> : null}
        {tab === 'cash' ? <AccountsPanel kind="cash" /> : null}
        {tab === 'cards' ? <AccountsPanel kind="credit_card" /> : null}
        {tab === 'loans' ? <LoansList /> : null}
        {tab === 'investments' ? <InvestmentsPanel /> : null}
        {tab === 'owed' ? <OwedPanel /> : null}
      </div>
      {add ? <AddFab {...add} /> : null}
      <InvestmentAddSheet
        open={addingInvestment}
        onClose={() => {
          setAddingInvestment(false);
        }}
      />
    </div>
  );
}
