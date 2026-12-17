import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import { makeStore } from '@/store/store';
import { createFinance } from '@/test-utils/finance';
import { UnlockedSecurity } from '@/test-utils/UnlockedSecurity';
import type { SecurityService } from '@/services/security-service';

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

describe('account page', () => {
  it('is named after the account, shows the opening balance and keeps Edit and Archive in the ⋮ menu', async () => {
    const f = await createFinance(); // cash ₹2,000
    const router = renderApp(f.security, `/accounts/${String(f.ids.cash)}`);
    const balance = await screen.findByRole('region', { name: 'Balance' });
    expect(within(balance).getByText('Current balance')).toBeInTheDocument();
    expect(within(balance).getByText(/^Opening balance/)).toBeInTheDocument();
    expect(within(balance).getByText(/₹2,000\.00 · /)).toBeInTheDocument();
    const account = await f.accounts.get(f.ids.cash);
    if (!account) throw new Error('missing account');
    expect(await screen.findByRole('heading', { level: 1, name: account.name })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'History' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Archive' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Archive this account?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect((await f.accounts.get(f.ids.cash))?.isActive).toBe(true);

    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Archive' }));
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Archive account' }),
    );
    await waitFor(async () => {
      expect((await f.accounts.get(f.ids.cash))?.isActive).toBe(false);
    });

    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
    expect(router.state.location.pathname).toBe(`/accounts/${String(f.ids.cash)}/edit`);
  });
});
