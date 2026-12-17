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
  // The picker opens on top of any sheet already open: use the newest dialog.
  const dialogs = await screen.findAllByRole('dialog');
  const dialog = dialogs.at(-1);
  if (!dialog) throw new Error('No picker opened');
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
    // The loan's page is named after the lender, in the header.
    expect(await screen.findByRole('heading', { level: 1, name: 'Example Relative' })).toBeInTheDocument();
    expect(screen.getByText('Still owed')).toBeInTheDocument();
  });

  it('asks before recording a repayment; Cancel saves nothing, Confirm saves once', async () => {
    const f = await createFinance(); // SBI ₹50,000
    const loanId = await new LoanService(f.db).create({
      lender: 'Example Bank',
      borrowedOn: '2026-12-01',
      amount: 1_000_000,
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.bankTransfer,
    });
    renderApp(f.security, `/loans/${String(loanId)}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Record repayment' }));
    const sheet = await screen.findByRole('dialog', { name: 'Record a repayment' });
    await userEvent.type(within(sheet).getByLabelText(/^Principal repaid/), '4000');
    await choose(/^Paid from/, /Example SBI/);
    await userEvent.click(within(sheet).getByRole('button', { name: 'Save' }));

    let confirm = await screen.findByRole('alertdialog', { name: 'Record this repayment?' });
    expect(confirm).toHaveTextContent('Pay ₹4,000 to Example Bank from Example SBI');
    await userEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(await balanceOf(f, f.ids.sbi)).toBe(6_000_000); // ₹50,000 + ₹10,000 borrowed, nothing repaid

    await userEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    confirm = await screen.findByRole('alertdialog', { name: 'Record this repayment?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Confirm' }));
    await waitFor(async () => {
      expect(await balanceOf(f, f.ids.sbi)).toBe(5_600_000);
    });
    expect((await new LoanService(f.db).get(loanId))?.loan.outstanding).toBe(600_000);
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
    renderApp(f.security, '/wealth?tab=loans');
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
