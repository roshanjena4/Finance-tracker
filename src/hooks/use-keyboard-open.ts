import { useEffect, useState } from 'react';

/** Heights at least this much smaller than the window's full height mean a keyboard is showing. */
const KEYBOARD_MIN_PX = 150;

function editableFocused(): boolean {
  const el = document.activeElement;
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  if (el instanceof HTMLInputElement)
    return !['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'file', 'color'].includes(el.type);
  return false;
}

/**
 * True while the on-screen keyboard is open. On Android, Capacitor shrinks the web view to the space
 * above the keyboard, so the window gets markedly shorter while a text field has focus; both are
 * required, so a rotation or a split-screen resize is not mistaken for the keyboard.
 */
export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let fullHeight = window.innerHeight;
    let width = window.innerWidth;
    const check = () => {
      if (window.innerWidth !== width) {
        // Rotated: start measuring again.
        width = window.innerWidth;
        fullHeight = window.innerHeight;
      }
      if (!editableFocused()) fullHeight = Math.max(fullHeight, window.innerHeight);
      setOpen(editableFocused() && fullHeight - window.innerHeight >= KEYBOARD_MIN_PX);
    };
    window.addEventListener('resize', check);
    window.visualViewport?.addEventListener('resize', check);
    document.addEventListener('focusin', check);
    document.addEventListener('focusout', check);
    return () => {
      window.removeEventListener('resize', check);
      window.visualViewport?.removeEventListener('resize', check);
      document.removeEventListener('focusin', check);
      document.removeEventListener('focusout', check);
    };
  }, []);
  return open;
}
