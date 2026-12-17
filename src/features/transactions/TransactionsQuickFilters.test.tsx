import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import { makeStore } from '@/store/store';
import { createFinance } from '@/test-utils/finance';
import { UnlockedSecurity } from '@/test-utils/UnlockedSecurity';
import { monthName } from '@/domain/budgets/budget';
import { todayLocal } from '@/utils/dates';

const today = todayLocal();

async function setup() {
  const f = await createFinance();
  await f.transactions.create({
    type: 'income',
    date: today,
    amount: 1_200_000,
    accountId: f.ids.sbi,
    categoryId: f.ids.income,
    paymentMethodId: f.ids.bankTransfer,
    description: 'Salary',
  });
  await f.transactions.create({
    type: 'expense',
    date: today,
    amount: 19_400,
    accountId: f.ids.sbi,
    categoryId: f.ids.food,
    paymentMethodId: f.ids.gpay,
    merchant: 'Swiggy',
  });
  const router = createMemoryRouter(routes, { initialEntries: ['/transactions'] });
  render(
    <Provider store={makeStore()}>
      <UnlockedSecurity service={f.security}>
        <RouterProvider router={router} />
      </UnlockedSecurity>
    </Provider>,
  );
  return router;
}

describe('Transactions: quick filters and day cards', () => {
  it('starts on All with the month’s In and Out, and signs on every amount', async () => {
    await setup();
    expect(await screen.findByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    const month = await screen.findByRole('heading', { name: monthName(today.slice(0, 7)) });
    const card = month.parentElement;
    if (!card) throw new Error('no month card');
    expect(card).toHaveTextContent('+₹12,000.00');
    expect(card).toHaveTextContent('\u2212₹194.00');
    expect(screen.getByRole('link', { name: /Swiggy/ })).toHaveTextContent('\u2212₹194.00');
  });

  it('Expenses and Income narrow the list and put the filter in the address', async () => {
    const router = await setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Expenses' }));
    expect(router.state.location.search).toContain('kind=expense');
    expect(await screen.findByRole('link', { name: /Swiggy/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Salary/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Income' }));
    expect(await screen.findByRole('link', { name: /Salary/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Swiggy/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(router.state.location.search).not.toContain('kind=');
  });

  it('opens the filter sheet from the icon inside the search bar', async () => {
    await setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Filters' }));
    const sheet = await screen.findByRole('dialog', { name: 'Filter transactions' });
    expect(within(sheet).getAllByText('Sort by').length).toBeGreaterThan(0);
  });
});
