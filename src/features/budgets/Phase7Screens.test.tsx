import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import { addMonths, monthName, monthOf } from '@/domain/budgets/budget';
import { BudgetService } from '@/services/budget-service';
import { RecurringService } from '@/services/recurring-service';
import type { SecurityService } from '@/services/security-service';
import { makeStore } from '@/store/store';
import { balanceOf, createFinance } from '@/test-utils/finance';
import { UnlockedSecurity } from '@/test-utils/UnlockedSecurity';
import { todayLocal } from '@/utils/dates';

function renderApp(service: SecurityService, path: string) {
  const router = createMemoryRouter(routes, { initialEntries: ['/', path], initialIndex: 1 });
  render(
    <Provider store={makeStore()}>
      <UnlockedSecurity service={service}>
        <RouterProvider router={router} />
      </UnlockedSecurity>
    </Provider>,
  );
  return router;
}

const month = monthOf(todayLocal());
const lastMonth = addMonths(month, -1);

describe('budget screens', () => {
  it('a new month starts empty and copies last month only when asked, saved by the person', async () => {
    const f = await createFinance();
    const budgets = new BudgetService(f.db);
    await budgets.saveMonth(lastMonth, {
      overall: null,
      categories: [{ categoryId: f.ids.food, amount: 500_000, warningPercent: 80 }],
    });
    renderApp(f.security, '/reports/budgets');
    expect(await screen.findByText(`No budget for ${monthName(month)}`)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Copy last month' }));
    expect(await screen.findByText(/Filled in from/)).toBeInTheDocument();
    // Nothing is saved yet.
    expect((await budgets.plan(month)).categories).toEqual([]);
    const amount = screen.getByLabelText(/^Budget for Food & Dining/);
    expect(amount).toHaveValue('5,000');
    await userEvent.clear(amount);
    await userEvent.type(amount, '6000');
    await userEvent.click(screen.getByRole('button', { name: 'Save budget' }));
    await waitFor(async () => {
      expect((await budgets.plan(month)).categories).toEqual([
        { categoryId: f.ids.food, amount: 600_000, warningPercent: 80 },
      ]);
    });
  });

  it('shows unbudgeted spend and lets an unbudgeted category get a limit in one tap', async () => {
    const f = await createFinance();
    await new BudgetService(f.db).saveMonth(month, {
      overall: null,
      categories: [{ categoryId: f.ids.transport, amount: 100_000, warningPercent: 80 }],
    });
    for (const [categoryId, amount] of [
      [f.ids.food, 9_900],
      [f.ids.transport, 5_000],
    ] as const)
      await f.transactions.create({
        type: 'expense',
        date: todayLocal(),
        amount,
        accountId: f.ids.sbi,
        categoryId,
        paymentMethodId: f.ids.gpay,
      });
    renderApp(f.security, '/reports/budgets');
    expect(await screen.findByText('Unbudgeted spend')).toBeInTheDocument();
    // Only the food spending has no category budget.
    expect(screen.getByText('Unbudgeted spend').parentElement).toHaveTextContent('₹99.00');
    const unbudgeted = screen.getByRole('region', { name: 'Unbudgeted categories' });
    expect(unbudgeted).toHaveTextContent('Food & Dining');
    await userEvent.click(within(unbudgeted).getByRole('link', { name: 'Set a limit for Food & Dining' }));
    expect(await screen.findByLabelText(/^Budget for Food & Dining/)).toHaveValue('');
    expect(screen.getByLabelText(/^Budget for Transportation/)).toHaveValue('1,000');
  });

  it('shows spending against the budget with words, not colour alone', async () => {
    const f = await createFinance();
    await new BudgetService(f.db).saveMonth(month, {
      overall: null,
      categories: [{ categoryId: f.ids.food, amount: 100_000, warningPercent: 80 }],
    });
    await f.transactions.create({
      type: 'expense',
      date: todayLocal(),
      amount: 125_000,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
    });
    renderApp(f.security, '/reports/budgets');
    expect(await screen.findByText('Over by ₹250')).toBeInTheDocument();
    expect(screen.getByText('Food & Dining is over budget.')).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Food & Dining' })).toHaveAttribute('aria-valuenow', '100');
  });
});

describe('recurring screens', () => {
  it('a pending entry is confirmed from the review list and only then changes the balance', async () => {
    const f = await createFinance();
    const recurring = new RecurringService(f.db, f.platform.files);
    await recurring.create({
      name: 'Room rent',
      type: 'expense',
      amount: 1_500_000,
      accountId: f.ids.sbi,
      toAccountId: null,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.bankTransfer,
      frequency: 'monthly',
      every: 1,
      startDate: todayLocal(),
      endDate: null,
    });
    renderApp(f.security, '/transactions');
    // Generated on unlock, shown at the top of Transactions.
    await userEvent.click(await screen.findByRole('link', { name: /1 recurring entry to review/ }));
    expect(await balanceOf(f, f.ids.sbi)).toBe(5_000_000);
    await userEvent.click(await screen.findByRole('button', { name: /^Confirm Room rent/ }));
    // A modal asks first; Cancel leaves everything as it was.
    let dialog = await screen.findByRole('alertdialog', { name: 'Confirm Room rent?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(await balanceOf(f, f.ids.sbi)).toBe(5_000_000);
    expect(await recurring.pendingCount()).toBe(1);

    await userEvent.click(await screen.findByRole('button', { name: /^Confirm Room rent/ }));
    dialog = await screen.findByRole('alertdialog', { name: 'Confirm Room rent?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm entry' }));
    await waitFor(async () => {
      expect(await balanceOf(f, f.ids.sbi)).toBe(3_500_000);
    });
    expect(await screen.findByText('Nothing to review')).toBeInTheDocument();
  });

  it('edits an entry before confirming it', async () => {
    const f = await createFinance();
    const recurring = new RecurringService(f.db, f.platform.files);
    await recurring.create({
      name: 'Electricity',
      type: 'expense',
      amount: 200_000,
      accountId: f.ids.sbi,
      toAccountId: null,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.bankTransfer,
      frequency: 'monthly',
      every: 1,
      startDate: todayLocal(),
      endDate: null,
    });
    await recurring.generate(todayLocal());
    const [pending] = await recurring.pendingList();
    renderApp(f.security, `/transactions/new?pending=${String(pending?.id)}`);
    expect(await screen.findByText(/Reviewing Electricity/)).toBeInTheDocument();
    const amount = screen.getByLabelText(/^Amount/);
    await userEvent.clear(amount);
    await userEvent.type(amount, '2345');
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Confirm Electricity?' });
    expect(await balanceOf(f, f.ids.sbi)).toBe(5_000_000);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm entry' }));
    await waitFor(async () => {
      expect(await balanceOf(f, f.ids.sbi)).toBe(5_000_000 - 234_500);
    });
    expect(await recurring.pendingCount()).toBe(0);
  });

  it('creates a rule from Settings', async () => {
    const f = await createFinance();
    renderApp(f.security, '/settings/recurring/new');
    await userEvent.type(await screen.findByLabelText(/^Name/), 'Mobile recharge');
    await userEvent.type(screen.getByLabelText(/^Amount/), '299');
    await userEvent.click(screen.getByRole('button', { name: /^Paid from/ }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: /Example SBI/ }),
    );
    await userEvent.click(screen.getByRole('button', { name: /^Category/ }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: /^Transportation/ }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save rule' }));
    await waitFor(async () => {
      expect(await new RecurringService(f.db, f.platform.files).list()).toMatchObject([
        { name: 'Mobile recharge', amount: 29_900, frequency: 'monthly', every: 1 },
      ]);
    });
  });
});
