import { Delete } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router';
import { pushBackHandler } from '@/app/back-stack';
import { cn } from '@/utils/cn';
import { applyKey, type KeypadMode } from './keypad-input';

/**
 * The app's own number keypad, used for every amount and number field instead of the system
 * keyboard (consistent layout, a real decimal key, and nothing covering the form's actions).
 *
 * A field opts in with `data-keypad="decimal" | "numeric"` and `inputMode="none"` (TextField and
 * CurrencyField do this for numeric input modes). The field stays a normal text input, so a
 * hardware keyboard, paste and screen readers still work; the keypad edits it at the caret and
 * fires the same input event typing would, so every form keeps its own parsing and validation.
 *
 * Where it appears:
 * - On a screen: docked to the bottom of the screen. Its height is published as --keypad-h, so the
 *   form's action bar sits on top of it and the page can scroll every field clear of it.
 * - In a bottom sheet (a modal <dialog>, which blocks taps outside it): inside the sheet, in the
 *   sheet's keypad slot.
 */
const KEYPAD_SELECTOR = 'input[data-keypad]';

function modeOf(input: HTMLInputElement): KeypadMode {
  return input.dataset.keypad === 'numeric' ? 'numeric' : 'decimal';
}

/** Sets an input's value the way typing does, so React's onChange runs. */
function setInputValue(input: HTMLInputElement, value: string): void {
  // The prototype's setter (not the instance's, which React tracks) so React sees a real change.
  Reflect.set(HTMLInputElement.prototype, 'value', value, input);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function selectionOf(input: HTMLInputElement): { start: number; end: number } {
  // A text input always reports its selection; fall back to the end for safety.
  const length = input.value.length;
  return { start: input.selectionStart ?? length, end: input.selectionEnd ?? length };
}

export function NumberKeypadHost({ children }: { children: ReactNode }) {
  const [opened, setOpened] = useState<{ input: HTMLInputElement; path: string } | null>(null);
  const { pathname } = useLocation();
  const pathRef = useRef(pathname);
  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);
  // A new screen never inherits an open keypad.
  const target = opened?.path === pathname ? opened.input : null;
  const setTarget = (input: HTMLInputElement | null) => {
    setOpened(input ? { input, path: pathRef.current } : null);
  };

  // Open for a keypad field when it gains focus; close when focus leaves to anything else.
  useEffect(() => {
    const onFocusIn = (event: FocusEvent) => {
      const el = event.target;
      if (el instanceof HTMLInputElement && el.matches(KEYPAD_SELECTOR) && !el.disabled && !el.readOnly) {
        setTarget(el);
      } else {
        setTarget(null);
      }
    };
    const onFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget;
      if (next instanceof HTMLInputElement && next.matches(KEYPAD_SELECTOR)) return;
      // Keys keep focus on the field (pointerdown is prevented), so leaving means closing.
      setOpened((current) => (current?.input === event.target ? null : current));
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  // Android back closes the keypad before anything else.
  useEffect(() => {
    if (!target) return;
    return pushBackHandler(() => {
      target.blur();
      setTarget(null);
    });
  }, [target]);

  // Keep the field in view above the keypad.
  useEffect(() => {
    if (!target) return;
    const frame = requestAnimationFrame(() => {
      if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'center' });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [target]);

  const slot = target?.closest('dialog')?.querySelector<HTMLElement>('[data-keypad-slot]') ?? null;

  return (
    <>
      {children}
      {target?.isConnected ? (
        slot ? (
          createPortal(<KeypadPanel input={target} placement="sheet" />, slot)
        ) : (
          <KeypadPanel input={target} placement="screen" />
        )
      ) : null}
    </>
  );
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'backspace'] as const;

function KeypadPanel({ input, placement }: { input: HTMLInputElement; placement: 'screen' | 'sheet' }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const mode = modeOf(input);
  const firstLabel: HTMLLabelElement | undefined = input.labels?.[0];
  const label = firstLabel?.textContent.replace(/\*$/, '').trim();

  // Publish the docked keypad's height so the action bar and page padding make room for it.
  useEffect(() => {
    if (placement !== 'screen') return;
    const panel = panelRef.current;
    const root = document.documentElement;
    if (!panel) return;
    const publish = () => {
      root.style.setProperty('--keypad-h', `${String(panel.offsetHeight)}px`);
    };
    publish();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(publish) : null;
    observer?.observe(panel);
    return () => {
      observer?.disconnect();
      root.style.removeProperty('--keypad-h');
    };
  }, [placement]);

  const press = (key: string) => {
    const result = applyKey(input.value, selectionOf(input), key, mode, input.maxLength);
    if (!result) return;
    setInputValue(input, result.value);
    // React may re-render the value (regrouping does this on blur only), so place the caret after.
    requestAnimationFrame(() => {
      if (document.activeElement === input) input.setSelectionRange(result.caret, result.caret);
    });
  };

  return (
    <div
      ref={panelRef}
      role="group"
      aria-label="Number keypad"
      // Pressing a key must not take focus from the field being edited.
      onPointerDown={(event) => {
        event.preventDefault();
      }}
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      className={cn(
        'grid gap-2 border-t border-rule bg-paper-2 px-[var(--screen-pad)] pt-2 pb-3',
        placement === 'screen' &&
          'pb-safe fixed inset-x-0 bottom-0 z-[var(--z-sheet)] shadow-sheet wide:left-[var(--rail-w)]',
      )}
    >
      <div className="mx-auto flex w-full max-w-[var(--form-max)] items-center justify-between gap-2">
        <span className="min-w-0 truncate text-sm text-muted">{label}</span>
        <button
          type="button"
          tabIndex={-1}
          onClick={() => {
            input.blur();
          }}
          className="min-h-[var(--control-h-compact)] rounded-pill px-4 text-sm font-semibold text-accent-text hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-focus"
        >
          Done
        </button>
      </div>
      <div className="mx-auto grid w-full max-w-[var(--form-max)] grid-cols-3 gap-2">
        {KEYS.map((key) => {
          if (key === '.' && mode === 'numeric') return <span key={key} aria-hidden="true" />;
          const isDelete = key === 'backspace';
          return (
            <button
              key={key}
              type="button"
              tabIndex={-1}
              aria-label={isDelete ? 'Delete' : key === '.' ? 'Decimal point' : key}
              onClick={() => {
                press(key);
              }}
              className={cn(
                'num grid h-12 place-items-center rounded-inner font-display text-lg transition-[background-color,transform] duration-[var(--dur-micro)] active:scale-[0.97]',
                'focus-visible:outline-2 focus-visible:outline-focus',
                isDelete ? 'bg-transparent text-ink-2 hover:bg-paper-3' : 'bg-paper-3 text-ink hover:bg-rule',
              )}
            >
              {isDelete ? <Delete className="size-6" aria-hidden="true" /> : key}
            </button>
          );
        })}
      </div>
    </div>
  );
}
