import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import { addMonths, monthName, monthOf } from '@/domain/budgets/budget';
import type { SecurityService } from '@/services/security-service';
import { makeStore } from '@/store/store';
import { createFinance } from '@/test-utils/finance';
import { UnlockedSecurity } from '@/test-utils/UnlockedSecurity';
import { todayLocal } from '@/utils/dates';

function renderApp(service: SecurityService, path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <Provider store={makeStore()}>
      <UnlockedSecurity service={service}>
        <RouterProvider router={router} />
      </UnlockedSecurity>
    </Provider>,
  );
  return router;
}

const today = todayLocal();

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

describe('dashboard', () => {
  it('shows net worth as a tally, this month and where the money is, each opening its records', async () => {
    const f = await withActivity();
    const router = renderApp(f.security, '/');
    const tally = await screen.findByRole('region', { name: 'Net worth' });
    expect(within(tally).getByRole('link', { name: /^Net worth/ })).toHaveTextContent('₹82,000');
    expect(screen.getByRole('link', { name: /^Savings/ })).toHaveTextContent('75% of income');
    const bank = screen.getByRole('link', { name: /^Bank accounts/ });
    expect(bank).toHaveTextContent('₹80,000');
    await userEvent.click(bank);
    expect(router.state.location.pathname + router.state.location.search).toBe('/accounts?kind=bank');
  });

  it('ranks top spending with shares and lists recent transactions, each opening its records', async () => {
    const f = await withActivity();
    const router = renderApp(f.security, '/');
    const top = await screen.findByRole('region', { name: 'Top spending' });
    const food = within(top).getByRole('link', { name: /Food & Dining/ });
    expect(food).toHaveTextContent('₹10,000');
    expect(food).toHaveTextContent('100%');

    const recent = screen.getByRole('region', { name: 'Recent transactions' });
    expect(within(recent).getAllByRole('link')).toHaveLength(3); // two transactions and View all
    expect(within(recent).getByRole('link', { name: 'View all' })).toHaveAttribute('href', '/transactions');

    await userEvent.click(food);
    const params = new URLSearchParams(router.state.location.search);
    expect(router.state.location.pathname).toBe('/transactions');
    expect(params.get('category')).toBe(String(f.ids.food));
    expect(params.get('kind')).toBe('expense');
  });
});

describe('reports', () => {
  it('the monthly report shows income, expenses and savings', async () => {
    const f = await withActivity();
    renderApp(f.security, '/reports/month');
    expect(await screen.findByText('Savings')).toBeInTheDocument();
    expect(screen.getByText('75% of income')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Spending by category' })).toHaveTextContent('Food & Dining');
  });

  it('compares this month with the last one, row by row', async () => {
    const f = await withActivity();
    renderApp(f.security, '/reports/compare');
    const table = await screen.findByRole('table', { name: 'Categories' });
    expect(
      within(table).getByRole('columnheader', { name: monthName(addMonths(monthOf(today), -1)) }),
    ).toBeInTheDocument();
    expect(within(table).getByRole('rowheader', { name: 'Food & Dining' })).toBeInTheDocument();
  });

  it('a CSV export asks first, then hands the file over', async () => {
    const f = await withActivity();
    renderApp(f.security, '/reports/export');
    await userEvent.click(await screen.findByRole('button', { name: 'Export CSV' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('not encrypted');
    expect(f.platform.exports.shared).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Export' }));
    await waitFor(() => {
      expect(f.platform.exports.shared).toHaveLength(1);
    });
    const file = f.platform.exports.shared[0];
    expect(file?.name).toMatch(/^transactions-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(new TextDecoder().decode(file?.data)).toContain('40000.00');
  });
});
