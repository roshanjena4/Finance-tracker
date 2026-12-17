import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import { makeStore } from '@/store/store';
import { createUnlockedSecurity } from '@/test-utils/security';
import { UnlockedSecurity } from '@/test-utils/UnlockedSecurity';
import type { SecurityService } from '@/services/security-service';

let service: SecurityService;
beforeEach(async () => {
  ({ service } = await createUnlockedSecurity());
});

function renderAt(path: string) {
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

describe('AppShell', () => {
  it('shows the five destinations and marks the current one; old Accounts links open Wealth', async () => {
    const router = renderAt('/accounts?kind=credit_card');
    const navs = screen.getAllByRole('navigation', { name: 'Main' });
    expect(navs).toHaveLength(2); // bottom bar and rail; CSS shows one per width
    const [bar] = navs;
    if (!bar) throw new Error('missing nav');
    const links = bar.querySelectorAll('a');
    expect([...links].map((a) => a.textContent)).toEqual([
      'Home',
      'Transactions',
      'Wealth',
      'Reports',
      'Settings',
    ]);
    expect(await screen.findByRole('heading', { level: 1, name: 'Wealth' })).toBeInTheDocument();
    expect(bar.querySelector('[aria-current="page"]')?.textContent).toBe('Wealth');
    expect(router.state.location.pathname + router.state.location.search).toBe('/wealth?tab=cards');
    expect(screen.getByRole('tab', { name: 'Cards' })).toHaveAttribute('aria-selected', 'true');
  });

  it('keeps only the notifications bell in the header; Settings is a tab', async () => {
    const router = renderAt('/');
    expect(screen.queryByRole('button', { name: 'Lock now' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Settings' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Notifications/ }));
    expect(router.state.location.pathname).toBe('/notifications');
    expect(await screen.findByRole('heading', { level: 1, name: 'Reminders' })).toBeInTheDocument();
    // A pushed screen (back arrow) has no bottom bar; only the rail for wide screens remains.
    expect(screen.getAllByRole('navigation', { name: 'Main' })).toHaveLength(1);

    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    const bar = screen.getAllByRole('navigation', { name: 'Main' })[0];
    if (!bar) throw new Error('missing nav');
    await userEvent.click([...bar.querySelectorAll('a')].find((a) => a.textContent === 'Settings') ?? bar);
    expect(router.state.location.pathname).toBe('/settings');
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
  });

  it('lists every report on the Reports tab', () => {
    renderAt('/reports');
    for (const name of [
      'Monthly report',
      'Analytics',
      'Compare months',
      'Net worth history',
      'Budgets',
      'Export',
    ])
      expect(screen.getByRole('link', { name: new RegExp(`^${name}`) })).toBeInTheDocument();
  });
});
