import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import { EmiService } from '@/services/emi-service';
import type { SecurityService } from '@/services/security-service';
import { makeStore } from '@/store/store';
import { balanceOf, createFinance } from '@/test-utils/finance';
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

async function choose(label: RegExp, option: RegExp) {
  await userEvent.click(screen.getByRole('button', { name: label }));
  const dialogs = await screen.findAllByRole('dialog');
  const dialog = dialogs.at(-1);
  if (!dialog) throw new Error('No picker opened');
  await userEvent.click(within(dialog).getByRole('button', { name: option }));
}

async function plan(f: Awaited<ReturnType<typeof createFinance>>) {
  const emi = new EmiService(f.db, f.platform.files);
  const tree = await f.categories.tree('expense');
  const id = await emi.create({
    name: 'Example phone',
    emiType: 'bank_loan',
    purchaseDate: todayLocal(),
    price: 3_000_000,
    downPayment: 0,
    categoryId: tree[0]?.id ?? 0,
    sourceAccountId: f.ids.sbi,
    paymentMethodId: f.ids.bankTransfer,
    emi: 500_000,
    tenure: 6,
    firstDueDate: todayLocal(),
    payDay: Number(todayLocal().slice(8, 10)),
  });
  return { emi, id };
}

describe('EMI screens', () => {
  it('adds a plan with a down payment, showing what it adds up to', async () => {
    const f = await createFinance(); // SBI ₹50,000
    renderApp(f.security, '/emi/new');
    await userEvent.type(await screen.findByLabelText(/^Product or purchase/), 'Example TV');
    await choose(/^Category/, /Shopping/);
    await userEvent.type(screen.getByLabelText(/^Total price/), '60000');
    await userEvent.type(screen.getByLabelText(/^Down payment$/), '10000');
    await choose(/^Down payment paid from/, /Example SBI/);
    await userEvent.type(screen.getByLabelText(/^EMI amount/), '5000');
    await userEvent.type(screen.getByLabelText(/^Number of instalments/), '10');
    const sums = screen.getByRole('region', { name: 'What the plan adds up to' });
    expect(sums).toHaveTextContent('Financed₹50,000');
    expect(sums).toHaveTextContent('Total cost₹60,000');
    const paidFrom = screen.getAllByRole('button', { name: /^Paid from/ }).at(-1);
    if (!paidFrom) throw new Error('No source picker');
    await userEvent.click(paidFrom);
    const dialog = (await screen.findAllByRole('dialog')).at(-1);
    if (!dialog) throw new Error('No picker opened');
    await userEvent.click(within(dialog).getByRole('button', { name: /Example SBI/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save plan' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Example TV' })).toBeInTheDocument();
    expect(await balanceOf(f, f.ids.sbi)).toBe(4_000_000);
    expect(screen.getByText('10 of 10 instalments left, ₹0 paid')).toBeInTheDocument();
  }, 20_000); // many fields to fill: slow when the whole suite runs at once

  it('confirms a payment only after asking, from the plan’s fixed account', async () => {
    const f = await createFinance();
    const { id } = await plan(f);
    renderApp(f.security, `/emi/${String(id)}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm payment' }));
    const sheet = await screen.findByRole('dialog', { name: 'Confirm EMI payment' });
    expect(sheet).toHaveTextContent('Example SBI (fixed for this plan)');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Confirm payment' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Record this EMI payment?' });
    expect(await balanceOf(f, f.ids.sbi)).toBe(5_000_000);
    await userEvent.click(within(ask).getByRole('button', { name: 'Record payment' }));
    await waitFor(async () => {
      expect(await balanceOf(f, f.ids.sbi)).toBe(4_500_000);
    });
    expect(await screen.findByText('5 of 6 instalments left, ₹5,000 paid')).toBeInTheDocument();
  });

  it('shows plans and what is due on the Wealth EMI tab', async () => {
    const f = await createFinance();
    await plan(f);
    renderApp(f.security, '/wealth?tab=emi');
    const summary = await screen.findByRole('region', { name: 'EMI summary' });
    expect(summary).toHaveTextContent('₹30,000');
    expect(screen.getByRole('region', { name: 'Active plans' })).toHaveTextContent('Example phone');
  });
});
