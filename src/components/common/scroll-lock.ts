/**
 * Freezes the page behind an open sheet or dialog: the page keeps its scroll position and cannot
 * scroll, and only the overlay's own content scrolls. Counted, so a dialog opened over a sheet
 * keeps the lock until both are closed; the page returns to exactly where it was.
 */
let locks = 0;
let savedY = 0;

export function lockPageScroll(): () => void {
  locks += 1;
  if (locks === 1) {
    savedY = window.scrollY;
    const body = document.body.style;
    body.position = 'fixed';
    body.top = `-${String(savedY)}px`;
    body.left = '0';
    body.right = '0';
    body.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    locks -= 1;
    if (locks === 0) {
      const body = document.body.style;
      body.position = '';
      body.top = '';
      body.left = '';
      body.right = '';
      body.overflow = '';
      document.documentElement.style.overscrollBehavior = '';
      window.scrollTo(0, savedY);
    }
  };
}
