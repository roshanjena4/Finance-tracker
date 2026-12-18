import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import { makeStore } from '@/store/store';
import { PeopleService } from '@/services/people-service';
import { createFinance } from '@/test-utils/finance';
import { UnlockedSecurity } from '@/test-utils/UnlockedSecurity';

function renderAt(f: Awaited<ReturnType<typeof createFinance>>, path: string) {
  const router = createMemoryRouter(routes, { initialEntries: ['/transactions', path], initialIndex: 1 });
  render(
    <Provider store={makeStore()}>
      <UnlockedSecurity service={f.security}>
        <RouterProvider router={router} />
      </UnlockedSecurity>
    </Provider>,
  );
  return router;
}

async function choose(label: string, option: string) {
  await userEvent.click(screen.getByRole('button', { name: new RegExp(`^${label}`) }));
  const sheets = await screen.findAllByRole('dialog');
  const sheet = sheets.at(-1);
  if (!sheet) throw new Error('no picker');
  await userEvent.click(within(sheet).getByRole('button', { name: new RegExp(`^${option}`) }));
}

describe('transaction detail', () => {
  it('shows a hero, details without repeats, and puts Edit, Refund and Delete in the header', async () => {
    const f = await createFinance();
    const id = await f.transactions.create({
      type: 'expense',
      date: '2026-12-05',
      amount: 19_400,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
      merchant: 'Swiggy',
      description: 'Dinner',
    });
    const router = renderAt(f, `/transactions/${String(id)}`);
    const hero = await screen.findByRole('region', { name: 'Transaction' });
    expect(within(hero).getByRole('heading', { name: 'Swiggy' })).toBeInTheDocument();
    expect(hero).toHaveTextContent('−₹194.00');
    // The merchant is the title, so the details card does not repeat it; the description is new.
    const details = screen.getByRole('region', { name: 'Details' });
    expect(details).not.toHaveTextContent('Swiggy');
    expect(details).toHaveTextContent('Dinner');
    // No stacked action bars: Edit is the pencil, the rest is in the ⋮ menu.
    expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'More actions' }));
    const menu = screen.getByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Record a refund' })).toBeInTheDocument();
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Delete' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete this transaction?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect((await f.transactions.get(id))?.transaction.status).not.toBe('deleted');

    await userEvent.click(screen.getByRole('button', { name: 'Edit transaction' }));
    expect(router.state.location.pathname).toBe(`/transactions/${String(id)}/edit`);
  });

  it('records a split person’s payment from the Split card, after confirming', async () => {
    const f = await createFinance(); // SBI ₹50,000
    const id = await f.transactions.create({
      type: 'shared_expense',
      date: '2026-12-05',
      amount: 30_000,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
      merchant: 'Swiggy',
      shares: [{ personName: 'Himanshu', amount: 9_500 }],
    });
    renderAt(f, `/transactions/${String(id)}`);
    const split = await screen.findByRole('region', { name: 'Split' });
    expect(split).toHaveTextContent('Himanshu owes you');
    await userEvent.click(within(split).getByRole('button', { name: 'Record payment' }));
    const sheet = await screen.findByRole('dialog', { name: 'Himanshu paid you back' });
    expect(within(sheet).getByLabelText(/^Amount received/)).toHaveValue('95');
    await choose('Into account', 'Example SBI');
    await choose('How they paid', 'Google Pay');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Record payment' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Record ₹95.00 from Himanshu?' });
    // Nothing is recorded until confirmed.
    expect((await new PeopleService(f.db).owed()).find((p) => p.name === 'Himanshu')?.shared).toBe(9_500);
    await userEvent.click(within(confirm).getByRole('button', { name: 'Record payment' }));
    await waitFor(async () => {
      expect((await new PeopleService(f.db).owed()).find((p) => p.name === 'Himanshu')?.shared).toBe(0);
    });
    expect(
      await within(screen.getByRole('region', { name: 'Split' })).findByText('Settled'),
    ).toBeInTheDocument();
  });

  it('offers a dashed attach control in the Receipts card', async () => {
    const f = await createFinance();
    const id = await f.transactions.create({
      type: 'expense',
      date: '2026-12-05',
      amount: 19_400,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
    });
    renderAt(f, `/transactions/${String(id)}`);
    const receipts = await screen.findByRole('region', { name: 'Receipts' });
    expect(within(receipts).getByText('Attach photo or PDF')).toBeInTheDocument();
  });
});

describe('Duplicate', () => {
  it('opens a new entry filled in from this one, dated today, and saves a second transaction', async () => {
    const { createFinance } = await import('@/test-utils/finance');
    const { todayLocal } = await import('@/utils/dates');
    const { render, screen, within } = await import('@testing-library/react');
    const userEvent = (await import('@testing-library/user-event')).default;
    const { Provider } = await import('react-redux');
    const { createMemoryRouter, RouterProvider } = await import('react-router');
    const { routes } = await import('@/app/router');
    const { makeStore } = await import('@/store/store');
    const { UnlockedSecurity } = await import('@/test-utils/UnlockedSecurity');
    const f = await createFinance();
    const id = await f.transactions.create({
      type: 'expense',
      date: '2026-12-01',
      amount: 19_400,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
      merchant: 'Swiggy',
    });
    const router = createMemoryRouter(routes, { initialEntries: [`/transactions/${String(id)}`] });
    render(
      <Provider store={makeStore()}>
        <UnlockedSecurity service={f.security}>
          <RouterProvider router={router} />
        </UnlockedSecurity>
      </Provider>,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'More actions' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
    expect(router.state.location.search).toBe(`?duplicate=${String(id)}`);
    expect(await screen.findByLabelText(/^Amount/)).toHaveValue('194.00');
    expect(screen.getByLabelText(/^Date/)).toHaveValue(todayLocal());
    const form = document.querySelector('form');
    if (!form) throw new Error('no form');
    await userEvent.click(within(document.body).getByRole('button', { name: 'Save expense' }));
    await vi.waitFor(async () => {
      expect((await f.transactions.list({})).length).toBe(2);
    });
  });
});
