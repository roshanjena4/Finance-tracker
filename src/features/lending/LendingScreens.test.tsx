import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import { LendingService } from '@/services/lending-service';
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

async function lendTo(f: Awaited<ReturnType<typeof createFinance>>, name: string, amount: number) {
  const lending = new LendingService(f.db, f.platform.files);
  const personId = await lending.createBorrower(name, { phone: '90000 00000' });
  const id = await lending.lend({
    personId,
    date: todayLocal(),
    amount,
    funding: { funding: 'account', accountId: f.ids.sbi, paymentMethodId: f.ids.bankTransfer },
    terms: { method: 'none' },
  });
  return { lending, personId, id };
}

describe('lending screens', () => {
  it('lends money to a new person with simple interest and a witness', async () => {
    const f = await createFinance(); // SBI ₹50,000
    renderApp(f.security, '/lent/new');
    await userEvent.click(await screen.findByRole('button', { name: 'Add a person' }));
    const sheet = await screen.findByRole('dialog', { name: 'Add a person' });
    await userEvent.type(within(sheet).getByLabelText(/^Name/), 'Example Friend');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Add person' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Lent to/ })).toHaveTextContent('Example Friend');
    });

    await userEvent.type(screen.getByLabelText(/^Amount lent/), '10000');
    await choose(/^Paid from/, /Example SBI/);
    await userEvent.click(screen.getByRole('radio', { name: 'Simple' }));
    await userEvent.type(screen.getByLabelText(/^Interest rate/), '2');
    expect(screen.getByRole('region', { name: 'Estimate' })).toHaveTextContent('to come back');
    await userEvent.click(screen.getByRole('button', { name: 'Add a witness' }));
    const witnessName = screen.getAllByLabelText(/^Name/).at(-1);
    if (!witnessName) throw new Error('No witness name field');
    await userEvent.type(witnessName, 'Example Witness');
    await userEvent.click(screen.getByRole('button', { name: 'Save loan' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Example Friend' })).toBeInTheDocument();
    expect(await balanceOf(f, f.ids.sbi)).toBe(4_000_000);
    expect(screen.getByText('Example Witness')).toBeInTheDocument();
    expect(screen.getByText('Still to come back')).toBeInTheDocument();
  });

  it('asks before recording a full repayment, then shows the loan as repaid', async () => {
    const f = await createFinance();
    const { id, lending } = await lendTo(f, 'Example Cousin', 500_000);
    renderApp(f.security, `/lent/${String(id)}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Record repayment' }));
    const sheet = await screen.findByRole('dialog', { name: 'Record a repayment' });
    expect(within(sheet).getByLabelText(/^Principal received/)).toHaveValue('5000');
    await choose(/^Received into/, /Example SBI/);
    await userEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Record this repayment?' });
    expect(confirm).toHaveTextContent('₹5,000 from Example Cousin into Example SBI');
    expect(confirm).toHaveTextContent('fully repaid');
    await userEvent.click(within(confirm).getByRole('button', { name: 'Confirm' }));
    await waitFor(async () => {
      expect((await lending.loan(id)).investment.status).toBe('closed');
    });
    expect(await balanceOf(f, f.ids.sbi)).toBe(5_000_000);
  });

  it('lists people on the Lent tab, and old addresses lead there', async () => {
    const f = await createFinance();
    const { personId } = await lendTo(f, 'Example Neighbour', 250_000);
    renderApp(f.security, '/wealth?tab=owed');
    expect(await screen.findByRole('link', { name: /Example Neighbour/ })).toHaveTextContent('₹2,500');
    expect(screen.getByText('Total to come back')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: /Example Neighbour/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Example Neighbour' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Call 90000 00000/ })).toHaveAttribute('href', 'tel:90000 00000');
    expect(personId).toBeGreaterThan(0);
  });

  it('sends an old investment link for a loan given to its loan page', async () => {
    const f = await createFinance();
    const { id } = await lendTo(f, 'Example Colleague', 100_000);
    const router = renderApp(f.security, `/investments/${String(id)}`);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/lent/${String(id)}`);
    });
  });
});
