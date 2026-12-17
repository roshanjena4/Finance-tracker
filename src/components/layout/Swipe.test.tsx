import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import { makeStore } from '@/store/store';
import { createFinance } from '@/test-utils/finance';
import { UnlockedSecurity } from '@/test-utils/UnlockedSecurity';

async function renderAt(path: string) {
  const f = await createFinance();
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <Provider store={makeStore()}>
      <UnlockedSecurity service={f.security}>
        <RouterProvider router={router} />
      </UnlockedSecurity>
    </Provider>,
  );
  return router;
}

/** A finger moving from (x1, y1) to (x2, y2) on the main area, quickly. */
function swipe(x1: number, y1: number, x2: number, y2: number) {
  const main = document.getElementById('main');
  if (!main) throw new Error('no main');
  fireEvent.touchStart(main, { touches: [{ clientX: x1, clientY: y1 }] });
  fireEvent.touchEnd(main, { changedTouches: [{ clientX: x2, clientY: y2 }] });
}

describe('swipe navigation (WhatsApp style)', () => {
  it('right-to-left moves to the next bottom tab; left-to-right back', async () => {
    const router = await renderAt('/');
    await screen.findByRole('heading', { level: 1, name: 'Home' });
    swipe(300, 300, 100, 310);
    expect(router.state.location.pathname).toBe('/transactions');
    swipe(100, 300, 300, 300);
    expect(router.state.location.pathname).toBe('/');
  });

  it('a mostly vertical drag (scrolling) never switches tabs', async () => {
    const router = await renderAt('/');
    await screen.findByRole('heading', { level: 1, name: 'Home' });
    swipe(300, 500, 220, 200);
    expect(router.state.location.pathname).toBe('/');
  });

  it('on Wealth it moves through the inner tabs first, then on to Reports', async () => {
    const router = await renderAt('/wealth?tab=investments');
    await screen.findByRole('tab', { name: 'Investments', selected: true });
    swipe(300, 300, 100, 300);
    expect(router.state.location.search).toBe('?tab=owed');
    expect(await screen.findByRole('tab', { name: 'Owed to you', selected: true })).toBeInTheDocument();
    swipe(300, 300, 100, 300);
    expect(router.state.location.pathname).toBe('/reports');
  });
});
