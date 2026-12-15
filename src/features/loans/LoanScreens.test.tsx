import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import { LoanService } from '@/services/loan-service';
import type { SecurityService } from '@/services/security-service';
import { makeStore } from '@/store/store';
import { balanceOf, createFinance } from '@/test-utils/finance';
import { UnlockedSecurity } from '@/test-utils/UnlockedSecurity';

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

async function choose(label: RegExp, option: RegExp) {
  await userEvent.click(screen.getByRole('button', { name: label }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(within(dialog).getByRole('button', { name: option }));
}

describe('loan screens', () => {
  it('records money borrowed from the Loans tab', async () => {
    const f = await createFinance(); // SBI ₹50,000
    renderApp(f.security, '/loans/new');
    await userEvent.type(await screen.findByLabelText(/^Lent by/), 'Example Relative');
    await userEvent.type(screen.getByLabelText(/^Amount borrowed/), '25000');
    await choose(/^Received into/, /Example SBI/);
    await userEvent.click(screen.getByRole('button', { name: 'Save loan' }));
    await waitFor(async () => {
      expect(await balanceOf(f, f.ids.sbi)).toBe(7_500_000);
    });
    expect(await screen.findByRole('heading', { name: 'Example Relative' })).toBeInTheDocument();
    expect(screen.getByText('still owed')).toBeInTheDocument();
  });

  it('lists loans with what is still owed', async () => {
    const f = await createFinance();
    await new LoanService(f.db).create({
      lender: 'Example Bank',
      borrowedOn: '2026-12-01',
      amount: 1_000_000,
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.bankTransfer,
    });
    renderApp(f.security, '/accounts?kind=loan');
    expect(await screen.findByRole('link', { name: /Example Bank/ })).toHaveTextContent('₹10,000');
    expect(screen.getByText('Total you owe')).toBeInTheDocument();
  });
});

describe('transaction sorting', () => {
  it('sorts by amount when asked, showing each date', async () => {
    const f = await createFinance();
    const add = (date: string, amount: number) =>
      f.transactions.create({
        type: 'expense',
        date,
        amount,
        accountId: f.ids.sbi,
        categoryId: f.ids.food,
        paymentMethodId: f.ids.gpay,
      });
    await add('2026-12-01', 10_000);
    await add('2026-12-02', 90_000);
    await add('2026-12-03', 50_000);
    renderApp(f.security, '/transactions?sort=largest');
    const list = await screen.findByRole('list', { name: 'Transactions by amount' });
    const amounts = within(list)
      .getAllByRole('link')
      .map((a) => /₹([\d,]+)/.exec(a.textContent)?.[1]);
    expect(amounts).toEqual(['900', '500', '100']);
    expect(screen.getAllByText('Largest amount').length).toBeGreaterThan(0); // the applied-filter chip
  });
});
