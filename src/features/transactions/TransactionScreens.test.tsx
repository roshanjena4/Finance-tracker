import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import type { SecurityService } from '@/services/security-service';
import { makeStore } from '@/store/store';
import { createFinance } from '@/test-utils/finance';
import { UnlockedSecurity } from '@/test-utils/UnlockedSecurity';

type Finance = Awaited<ReturnType<typeof createFinance>>;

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

async function choose(label: RegExp, option: string) {
  await userEvent.click(screen.getByRole('button', { name: label }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(within(dialog).getByRole('button', { name: new RegExp(`^${option}`) }));
}

async function setup(): Promise<{ f: Finance; service: SecurityService }> {
  const f = await createFinance();
  return { f, service: f.security };
}

describe('transaction screens', () => {
  it('records an expense paid by UPI and returns to the list', async () => {
    const { f, service } = await setup();
    const router = renderApp(service, '/transactions/new');

    const amount = await screen.findByLabelText(/^Amount/);
    await userEvent.type(amount, '500');
    await choose(/^Category/, 'Food & Dining');
    await choose(/^Paid from/, 'Example SBI');
    await choose(/^Payment method/, 'Google Pay');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });
    const [saved] = await f.transactions.list();
    expect(saved).toMatchObject({
      type: 'expense',
      amount: 50_000,
      accountName: 'Example SBI',
      paymentMethodName: 'Google Pay',
    });
  });

  it('shows what is missing instead of saving', async () => {
    const { f, service } = await setup();
    renderApp(service, '/transactions/new');
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Enter an amount.')).toBeInTheDocument();
    expect(screen.getByText('Choose a category.')).toBeInTheDocument();
    expect(await f.transactions.list()).toHaveLength(0);
  });

  it('refuses shares that reach the total', async () => {
    const { service } = await setup();
    renderApp(service, '/transactions/new');
    await userEvent.type(await screen.findByLabelText(/^Amount/), '300');
    await userEvent.click(screen.getByRole('switch', { name: 'Split with others' }));
    await userEvent.type(screen.getByLabelText(/^Name/), 'Example Friend');
    await userEvent.type(screen.getByLabelText(/^Their share/), '300');
    await choose(/^Category/, 'Food & Dining');
    await choose(/^Paid from/, 'Example SBI');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Shares must add up to less than the total.')).toBeInTheDocument();
  });

  it('lists transactions and deletes one after confirming', async () => {
    const { f, service } = await setup();
    const id = await f.transactions.create({
      type: 'expense',
      date: '2026-12-05',
      amount: 50_000,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
      merchant: 'Example Kitchen',
    });
    const router = renderApp(service, '/transactions');
    await userEvent.click(await screen.findByRole('link', { name: /Example Kitchen/ }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/transactions/${String(id)}`);
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete this transaction?' });
    expect(dialog).toHaveTextContent('Example SBI goes back up by ₹500.00');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete transaction' }));
    await waitFor(async () => {
      expect((await f.transactions.get(id))?.transaction.status).toBe('deleted');
    });
  });
});

describe('account screens', () => {
  it('adds a bank account with its balance', async () => {
    const { f, service } = await setup();
    renderApp(service, '/accounts/new?kind=bank');
    await userEvent.type(await screen.findByLabelText(/^Account name/), 'Example HDFC');
    await userEvent.type(screen.getByLabelText(/^Bank/), 'HDFC');
    await userEvent.type(screen.getByLabelText(/^Current balance/), '12500.5');
    await userEvent.click(screen.getByRole('button', { name: 'Add account' }));
    await waitFor(async () => {
      const created = (await f.accounts.list()).find((a) => a.name === 'Example HDFC');
      expect(created?.balance).toBe(1_250_050);
    });
  });

  it('shows accounts with balances on the Accounts tab', async () => {
    const { service } = await setup();
    renderApp(service, '/accounts');
    expect(await screen.findByRole('link', { name: /Example SBI/ })).toHaveTextContent('₹50,000.00');
    await userEvent.click(screen.getByRole('tab', { name: 'Cash' }));
    expect(await screen.findByRole('link', { name: /Cash/ })).toHaveTextContent('₹2,000.00');
  });
});
