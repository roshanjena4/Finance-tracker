import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import dayjs from 'dayjs';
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

describe('reports', () => {
  it('the monthly report shows income, expenses and savings', async () => {
    const f = await withActivity();
    renderApp(f.security, '/reports/month');
    const summary = await screen.findByRole('group', { name: 'Summary' });
    expect(summary).toHaveTextContent('Savings');
    expect(summary).toHaveTextContent('75%');
    const spending = screen.getByRole('list', { name: 'Spending by category' });
    expect(spending).toHaveTextContent('Food & Dining');
    expect(spending).toHaveTextContent('100%');
    expect(screen.getByRole('list', { name: 'Income by category' })).toHaveTextContent('₹40,000');
    // Collapsed details show a total and open on tap.
    const sheet = screen.getByRole('button', { name: /Assets and liabilities/ });
    expect(sheet).toHaveTextContent('Net worth: ₹82,000.00');
    expect(sheet).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(sheet);
    expect(screen.getByText('Total liabilities')).toBeInTheDocument();
  });

  it('exports the month as CSV from the report, after the warning', async () => {
    const f = await withActivity();
    renderApp(f.security, '/reports/month');
    await userEvent.click(await screen.findByRole('button', { name: 'CSV' }));
    const dialog = await screen.findByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Export' }));
    await waitFor(() => {
      expect(f.platform.exports.shared).toHaveLength(1);
    });
    expect(f.platform.exports.shared[0]?.name).toBe(`transactions-${monthOf(today)}.csv`);
  });

  it('analytics totals follow the chosen period, with the spending breakdown by tabs', async () => {
    const f = await withActivity();
    renderApp(f.security, '/reports/analytics?range=1');
    // The Analytics screen and its chart library load on first visit: allow for a busy test run.
    const totals = await screen.findByRole('group', { name: 'Totals for the period' }, { timeout: 5000 });
    expect(totals).toHaveTextContent('₹40,000.00');
    expect(totals).toHaveTextContent('75% of income');
    expect(screen.getByRole('radio', { name: '1M' })).toBeChecked();
    expect(screen.getByRole('list', { name: 'Spending by category' })).toHaveTextContent('Food & Dining');
    await userEvent.click(screen.getByRole('radio', { name: 'Account' }));
    expect(screen.getByRole('list', { name: 'Spending by account' })).toHaveTextContent('100%');
  });

  it('compares this month with the last one, row by row', async () => {
    const f = await withActivity();
    renderApp(f.security, '/reports/compare');
    const cards = await screen.findByRole('group', { name: /compared with/ });
    // More spending than last month is not good news: the expenses change is red, income green.
    expect(cards).toHaveTextContent('vs ₹0 in ' + dayjs(`${addMonths(monthOf(today), -1)}-01`).format('MMM'));
    expect(within(cards).getByText('Expenses').parentElement?.querySelector('.text-error')).not.toBeNull();
    expect(within(cards).getByText('Income').parentElement?.querySelector('.text-income')).not.toBeNull();
    expect(screen.getByRole('list', { name: 'Spending by category' })).toHaveTextContent('Food & Dining');
    expect(screen.getByRole('list', { name: 'Legend' })).toHaveTextContent(
      monthName(monthOf(today)).replace(/^(\w{3})\w*/, '$1'),
    );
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
