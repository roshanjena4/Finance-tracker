import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import type { SecurityService } from '@/services/security-service';
import { makeStore } from '@/store/store';
import { createFinance } from '@/test-utils/finance';
import { UnlockedSecurity } from '@/test-utils/UnlockedSecurity';
import { todayLocal } from '@/utils/dates';
import dayjs from 'dayjs';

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

async function choose(label: RegExp, option: RegExp) {
  await userEvent.click(screen.getByRole('button', { name: label }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(within(dialog).getByRole('button', { name: option }));
}

describe('credit card screens', () => {
  it('adds a card with its limit and billing days', async () => {
    const f = await createFinance();
    renderApp(f.security, '/accounts/new?kind=credit_card');
    await userEvent.type(await screen.findByLabelText(/^Card name/), 'Example Card');
    await userEvent.type(screen.getByLabelText(/^Bank/), 'Example Bank');
    await userEvent.type(screen.getByLabelText(/^Credit limit/), '100000');
    await choose(/^Statement day/, /^15$/);
    await choose(/^Payment due day/, /^5$/);
    await userEvent.type(screen.getByLabelText(/^Amount owed now/), '2500');
    await userEvent.click(screen.getByRole('button', { name: 'Add card' }));
    await waitFor(async () => {
      const card = (await f.accounts.list()).find((a) => a.kind === 'credit_card');
      expect(card).toMatchObject({ creditLimit: 10_000_000, statementDay: 15, dueDay: 5, balance: 250_000 });
    });
  });

  it('shows what is owed, available credit and the statement due', async () => {
    const f = await createFinance();
    const opened = dayjs(todayLocal()).subtract(2, 'month').format('YYYY-MM-DD');
    const card = await f.accounts.create({
      kind: 'credit_card',
      name: 'Example Card',
      bankName: 'Example Bank',
      accountType: 'credit_card',
      openingBalance: 300_000,
      openingDate: opened,
      creditLimit: 10_000_000,
      statementDay: 1,
      dueDay: 20,
      paymentSourceAccountId: f.ids.sbi,
    });
    renderApp(f.security, `/cards/${String(card)}`);
    expect(await screen.findByText('Owed now')).toBeInTheDocument();
    expect(screen.getByText('₹97,000.00 available')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^Statement of/ })).toBeInTheDocument();
    expect(screen.getByText(/is ready\./)).toBeInTheDocument();
  });

  it('pay bill opens a card payment from the usual account', async () => {
    const f = await createFinance();
    const card = await f.accounts.create({
      kind: 'credit_card',
      name: 'Example Card',
      bankName: 'Example Bank',
      accountType: 'credit_card',
      openingBalance: 300_000,
      openingDate: todayLocal(),
      creditLimit: 10_000_000,
      statementDay: 1,
      dueDay: 20,
      paymentSourceAccountId: f.ids.sbi,
    });
    const router = renderApp(f.security, `/transactions/new?type=card_payment&card=${String(card)}`);
    expect(await screen.findByRole('tab', { name: 'Card bill', selected: true })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Amount/)).toHaveValue('3,000.00');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });
    expect((await f.accounts.get(card))?.balance).toBe(0);
    expect((await f.accounts.get(f.ids.sbi))?.balance).toBe(5_000_000 - 300_000);
  });
});
