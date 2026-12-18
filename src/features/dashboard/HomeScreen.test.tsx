import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import { RecurringService } from '@/services/recurring-service';
import { makeStore } from '@/store/store';
import { createFinance } from '@/test-utils/finance';
import { UnlockedSecurity } from '@/test-utils/UnlockedSecurity';
import { todayLocal } from '@/utils/dates';

const today = todayLocal();

function renderHome(f: Awaited<ReturnType<typeof createFinance>>) {
  const router = createMemoryRouter(routes, { initialEntries: ['/'] });
  render(
    <Provider store={makeStore()}>
      <UnlockedSecurity service={f.security}>
        <RouterProvider router={router} />
      </UnlockedSecurity>
    </Provider>,
  );
  return router;
}

async function withActivity() {
  const f = await createFinance(); // ₹50,000 + ₹0 + ₹2,000 cash
  await f.transactions.create({
    type: 'income',
    date: today,
    amount: 4_000_000,
    accountId: f.ids.icici,
    categoryId: f.ids.income,
    paymentMethodId: f.ids.bankTransfer,
  });
  await f.transactions.create({
    type: 'expense',
    date: today,
    amount: 1_000_000,
    accountId: f.ids.sbi,
    categoryId: f.ids.food,
    paymentMethodId: f.ids.gpay,
  });
  return f;
}

beforeEach(() => {
  window.localStorage.clear();
});

describe('Home', () => {
  it('shows net worth with its make-up, and the eye hides and remembers it', async () => {
    const f = await withActivity();
    renderHome(f);
    const card = await screen.findByRole('region', { name: 'Net worth' });
    expect(card).toHaveTextContent('₹82,000');
    await userEvent.click(within(card).getByRole('button', { name: 'Hide amounts' }));
    expect(card).not.toHaveTextContent('₹82,000');
    expect(within(card).getAllByText('Hidden').length).toBeGreaterThan(0);
    expect(window.localStorage.getItem('pfm.hideNetWorth')).toBe('1');
    await userEvent.click(within(card).getByRole('button', { name: 'Show amounts' }));
    expect(card).toHaveTextContent('₹82,000');
  });

  it('shows this month, top spending in red with shares, recent transactions, and no "Your money"', async () => {
    const f = await withActivity();
    const router = renderHome(f);
    expect(await screen.findByRole('link', { name: /^Savings/ })).toHaveTextContent('75% of income');
    const top = screen.getByRole('region', { name: 'Top spending' });
    const food = within(top).getByRole('link', { name: /Food & Dining/ });
    expect(food).toHaveTextContent('100%');
    const recent = screen.getByRole('region', { name: 'Recent transactions' });
    expect(recent).toHaveTextContent('+₹40,000.00');
    expect(recent).toHaveTextContent('\u2212₹10,000.00');
    expect(screen.queryByRole('region', { name: 'Your money' })).not.toBeInTheDocument();

    await userEvent.click(food);
    const params = new URLSearchParams(router.state.location.search);
    expect(router.state.location.pathname).toBe('/transactions');
    expect(params.get('category')).toBe(String(f.ids.food));
  });

  it('Coming up offers Confirm, Edit and Skip for an entry; Confirm asks first and records it once', async () => {
    const f = await createFinance();
    const recurring = new RecurringService(f.db, f.platform.files);
    await recurring.create({
      name: 'Room rent',
      type: 'expense',
      amount: 1_200_000,
      accountId: f.ids.sbi,
      toAccountId: null,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
      frequency: 'monthly',
      every: 1,
      startDate: today,
      endDate: null,
    });
    await recurring.generate(today);
    const [first] = await recurring.pendingList();
    if (!first) throw new Error('no pending entry');
    renderHome(f);
    const upcoming = await screen.findByRole('region', { name: 'Coming up' });
    expect(within(upcoming).getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      `/transactions/new?pending=${String(first.id)}`,
    );
    expect(within(upcoming).getByRole('button', { name: 'Skip' })).toBeInTheDocument();

    await userEvent.click(within(upcoming).getByRole('button', { name: 'Confirm' }));
    let dialog = await screen.findByRole('alertdialog', { name: 'Confirm Room rent?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(await recurring.pendingCount()).toBe(1);

    await userEvent.click(within(upcoming).getByRole('button', { name: 'Confirm' }));
    dialog = await screen.findByRole('alertdialog', { name: 'Confirm Room rent?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm entry' }));
    await vi.waitFor(async () => {
      expect(await recurring.pendingCount()).toBe(0);
    });
    expect((await f.accounts.get(f.ids.sbi))?.balance).toBe(5_000_000 - 1_200_000);
  });
});
