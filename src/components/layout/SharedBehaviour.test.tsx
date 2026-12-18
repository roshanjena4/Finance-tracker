import { act, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { Provider } from 'react-redux';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import { BottomSheet } from '@/components/common/Overlay';
import { makeStore } from '@/store/store';
import { createFinance } from '@/test-utils/finance';
import { UnlockedSecurity } from '@/test-utils/UnlockedSecurity';
import { AddFab } from './AddFab';
import { SwipePager } from './SwipePager';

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

/** A touch event at a given time (ms), so swipe speeds are realistic (a slow drag is not a flick). */
let clock = 0;
function touch(el: Element, kind: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) {
  clock += kind === 'touchStart' ? 1000 : 400;
  const point = [{ clientX: x, clientY: y }];
  const event = createEvent[kind](el, kind === 'touchEnd' ? { changedTouches: point } : { touches: point });
  Object.defineProperty(event, 'timeStamp', { value: clock });
  fireEvent(el, event);
}

describe('the Add button', () => {
  it('renders straight into <body>, outside any transformed page wrapper', () => {
    render(
      <MemoryRouter>
        <div data-testid="page" style={{ transform: 'translateX(10px)' }}>
          <AddFab label="Add a thing" to="/x" />
        </div>
      </MemoryRouter>,
    );
    const fab = screen.getByRole('link', { name: 'Add a thing' });
    expect(fab.parentElement).toBe(document.body);
    expect(screen.getByTestId('page')).not.toContainElement(fab);
  });
});

function Sheet() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
        }}
      >
        Open
      </button>
      <BottomSheet
        open={open}
        title="Filters"
        onClose={() => {
          setOpen(false);
        }}
      >
        <p>Sheet content</p>
      </BottomSheet>
    </>
  );
}

describe('bottom sheets', () => {
  it('freeze the page behind them and give back its scroll position when closed', () => {
    window.scrollY = 0;
    Object.defineProperty(window, 'scrollY', { value: 320, configurable: true });
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    render(<Sheet />);
    expect(document.body.style.position).toBe('fixed');
    expect(document.body.style.top).toBe('-320px');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(document.body.style.position).toBe('');
    expect(scrollTo).toHaveBeenCalledWith(0, 320);
    scrollTo.mockRestore();
  });

  it('close on a long swipe down, and spring back from a short one', () => {
    vi.useFakeTimers();
    try {
      render(<Sheet />);
      const panel = screen.getByRole('heading', { name: 'Filters' }).closest('.grid');
      if (!panel) throw new Error('no panel');
      Object.defineProperty(panel, 'offsetHeight', { value: 400, configurable: true });
      // Short pull: back in place, still open.
      touch(panel, 'touchStart', 100, 100);
      touch(panel, 'touchMove', 100, 140);
      touch(panel, 'touchEnd', 100, 140);
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(screen.getByRole('heading', { name: 'Filters' })).toBeVisible();
      // Long swipe: closes.
      touch(panel, 'touchStart', 100, 100);
      touch(panel, 'touchMove', 100, 300);
      touch(panel, 'touchEnd', 100, 300);
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

function Pager() {
  const [index, setIndex] = useState(0);
  return (
    <>
      <output data-testid="index">{index}</output>
      <SwipePager
        label="Sections"
        index={index}
        count={3}
        onIndexChange={setIndex}
        render={(i) => <p>Panel {i}</p>}
      />
    </>
  );
}

describe('inner-tab swipes (SwipePager)', () => {
  it('a long sideways swipe moves to the next panel; a short one springs back; vertical drags are left alone', () => {
    render(<Pager />);
    const region = screen.getByRole('region', { name: 'Sections' });
    Object.defineProperty(region, 'clientWidth', { value: 360, configurable: true });
    // The next panel is already rendered beside the current one, so it slides in under the finger.
    expect(screen.getByText('Panel 1')).toBeInTheDocument();

    touch(region, 'touchStart', 300, 200);
    touch(region, 'touchMove', 260, 202);
    touch(region, 'touchEnd', 260, 202);
    expect(screen.getByTestId('index')).toHaveTextContent('0');

    touch(region, 'touchStart', 100, 100);
    touch(region, 'touchMove', 110, 300);
    touch(region, 'touchEnd', 110, 300);
    expect(screen.getByTestId('index')).toHaveTextContent('0');

    touch(region, 'touchStart', 300, 200);
    touch(region, 'touchMove', 150, 205);
    touch(region, 'touchEnd', 150, 205);
    expect(screen.getByTestId('index')).toHaveTextContent('1');
  });
});

describe('app shell', () => {
  it('shows the bell on tab screens only', async () => {
    await renderAt('/settings');
    expect(await screen.findByRole('button', { name: /^Notifications/ })).toBeInTheDocument();
  });

  it('hides the bell on pushed screens and forms', async () => {
    await renderAt('/reports/export');
    await screen.findByRole('heading', { level: 1, name: 'Export' });
    expect(screen.queryByRole('button', { name: /^Notifications/ })).not.toBeInTheDocument();
  });

  it('steps the bottom bar aside while the keyboard is open', async () => {
    await renderAt('/transactions');
    const search = await screen.findByRole('searchbox', { name: 'Search transactions' });
    expect(screen.getAllByRole('navigation', { name: 'Main' })).toHaveLength(2);
    const full = window.innerHeight;
    act(() => {
      search.focus();
      Object.defineProperty(window, 'innerHeight', { value: full - 300, configurable: true });
      window.dispatchEvent(new Event('resize'));
    });
    expect(screen.getAllByRole('navigation', { name: 'Main' })).toHaveLength(1);
    act(() => {
      search.blur();
      Object.defineProperty(window, 'innerHeight', { value: full, configurable: true });
      window.dispatchEvent(new Event('resize'));
    });
    expect(screen.getAllByRole('navigation', { name: 'Main' })).toHaveLength(2);
  });
});
