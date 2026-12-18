/**
 * Adapted from Skiper UI "Smooth caret input" (skiper106, free component),
 * https://skiper-ui.com/v1/skiper106. Attribution: Skiper UI (shown in Settings › About).
 *
 * Kept as published: the hidden native caret and the framer-motion spring caret that glides to the
 * cursor, measured on an off-screen span from the input's computed font, padding and letter
 * spacing; selection, scrolling and font-loading updates; the stiff spring under reduced motion.
 * Changed for this app:
 * - No dialkit: the live tuning panel is replaced by its defaults (spring 500 / 30 / 0.5; the
 *   field's own type and placeholder; the font size is inherited from the field).
 * - Accepts `ref` (merged with its own) so forms can focus the field.
 * - No demo wrapper box: TextField draws the field; the caret is the theme's accent colour.
 * Skiper notes the component is "not intended for production or accessibility-critical scenarios";
 * the native input stays underneath, so typing, selection and screen readers are unchanged.
 */
import { motion, useMotionValue, useReducedMotion, useSpring } from 'framer-motion';
import { type ComponentPropsWithoutRef, type Ref, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/utils/cn';

const inputClassName = 'w-full bg-transparent outline-none placeholder:text-muted';

type SmoothInputType = 'text' | 'password' | 'search' | 'email' | 'tel' | 'url';

type SmoothInputProps = Omit<ComponentPropsWithoutRef<'input'>, 'type'> & {
  type?: SmoothInputType;
  ref?: Ref<HTMLInputElement> | undefined;
};

const PASSWORD_CHAR = /firefox|fxios/i.test(navigator.userAgent) ? '\u25CF' : '\u2022';

export const SmoothInput = ({
  className,
  ref,
  value,
  defaultValue,
  onChange,
  onBlur,
  type = 'text',
  placeholder,
  style,
  ...props
}: SmoothInputProps) => {
  // Forms need the input element (focus on errors); merged with the component's own ref.
  const setInputRef = (el: HTMLInputElement | null) => {
    inputRef.current = el;
    if (typeof ref === 'function') ref(el);
    else if (ref) ref.current = el;
  };
  const [internalValue, setInternalValue] = useState(defaultValue ?? '');
  const caretX = useMotionValue(0);
  const caretOpacity = useMotionValue(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const prefersReducedMotion = useReducedMotion();

  const isControlled = value !== undefined;

  // The published component tunes these live with dialkit; here they are its defaults.
  const params = { spring: { type: 'spring' as const, stiffness: 500, damping: 30, mass: 0.5 } };

  const springCaretX = useSpring(
    caretX,
    prefersReducedMotion ? { stiffness: 10000, damping: 100, mass: 0.1 } : params.spring,
  );

  const inputValue = isControlled ? String(value) : internalValue;
  const activeType = type;
  const displayPlaceholder = placeholder;

  const syncMeasureSpan = () => {
    const input = inputRef.current;
    const measureSpan = measureRef.current;
    if (!input || !measureSpan) return;

    const styles = window.getComputedStyle(input);
    const isPassword = input.type === 'password';

    let fontSize = styles.fontSize;
    if (PASSWORD_CHAR === '\u2022' && isPassword && !/chrome|chromium|crios/i.exec(navigator.userAgent)) {
      fontSize = `${parseFloat(fontSize) + 6.25}px`;
    }

    measureSpan.style.font = `${styles.fontStyle} ${styles.fontWeight} ${fontSize} ${styles.fontFamily}`;
    measureSpan.style.letterSpacing = styles.letterSpacing;
    measureSpan.style.fontFeatureSettings = styles.fontFeatureSettings;
    measureSpan.style.fontVariationSettings = styles.fontVariationSettings;
  };

  const measurePrefixWidth = (text: string) => {
    const input = inputRef.current;
    const measureSpan = measureRef.current;
    if (!input || !measureSpan) return null;

    syncMeasureSpan();
    measureSpan.textContent = text;

    const paddingLeft = parseFloat(window.getComputedStyle(input).paddingLeft) || 0;

    return text.length > 0 ? measureSpan.offsetWidth + paddingLeft : paddingLeft - 1;
  };

  const scrollCaretIntoView = (target: HTMLInputElement, absoluteWidth: number) => {
    const styles = window.getComputedStyle(target);
    const paddingLeft = parseFloat(styles.paddingLeft) || 0;
    const paddingRight = parseFloat(styles.paddingRight) || 0;
    const maxScroll = Math.max(0, target.scrollWidth - target.clientWidth);
    const visibleRight = target.scrollLeft + target.clientWidth - paddingRight;
    const visibleLeft = target.scrollLeft + paddingLeft;

    if (absoluteWidth > visibleRight) {
      target.scrollLeft = Math.min(absoluteWidth - target.clientWidth + paddingRight, maxScroll);
      return;
    }

    if (absoluteWidth < visibleLeft) {
      target.scrollLeft = Math.max(0, absoluteWidth - paddingLeft);
    }
  };

  const getCaretIndex = (target: HTMLInputElement) => {
    const selectionStart = target.selectionStart ?? 0;
    const selectionEnd = target.selectionEnd ?? 0;

    if (selectionStart === selectionEnd) {
      return selectionStart;
    }

    return target.selectionDirection === 'backward' ? selectionStart : selectionEnd;
  };

  const updateCaretFromInput = (target: HTMLInputElement) => {
    const selectionStart = target.selectionStart ?? 0;
    const selectionEnd = target.selectionEnd ?? 0;
    const hasSelection = selectionStart !== selectionEnd;
    const caretIndex = getCaretIndex(target);
    const isPassword = target.type === 'password';
    const textBeforeCaret = isPassword ? PASSWORD_CHAR.repeat(caretIndex) : target.value.slice(0, caretIndex);

    const absoluteWidth = measurePrefixWidth(textBeforeCaret);
    if (absoluteWidth === null) return;

    scrollCaretIntoView(target, absoluteWidth);

    const styles = window.getComputedStyle(target);
    const paddingLeft = parseFloat(styles.paddingLeft) || 0;
    const paddingRight = parseFloat(styles.paddingRight) || 0;
    const caretPosition = absoluteWidth - target.scrollLeft;
    const minX = paddingLeft - 1;
    const maxX = target.clientWidth - paddingRight;
    const isCaretVisible = caretPosition >= minX && caretPosition <= maxX + 1;

    caretX.set(Math.min(caretPosition, maxX));

    if (!isCaretVisible || hasSelection) {
      caretOpacity.set(0);
      return;
    }

    caretOpacity.set(1);
  };

  const updateCaretRef = useRef(updateCaretFromInput);
  const caretOpacityRef = useRef(caretOpacity);
  // Keep the latest callbacks for the listeners (assigned after render, not during it).
  useLayoutEffect(() => {
    updateCaretRef.current = updateCaretFromInput;
    caretOpacityRef.current = caretOpacity;
  });

  useEffect(() => {
    const input = inputRef.current;
    if (input && document.activeElement === input) {
      updateCaretRef.current(input);
    }
  }, [inputValue]);

  useEffect(() => {
    const input = inputRef.current;
    if (input && document.activeElement === input) {
      updateCaretRef.current(input);
    }
  }, [activeType]);

  useEffect(() => {
    const input = inputRef.current;
    const container = containerRef.current;
    if (!input || !container) return;

    const updateCaretIfFocused = () => {
      if (document.activeElement === input) {
        updateCaretRef.current(input);
      }
    };

    const handleSelectionChange = () => {
      if (document.activeElement !== input) return;

      requestAnimationFrame(() => {
        if (document.activeElement === input) {
          updateCaretRef.current(input);
        }
      });
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    // The Font Loading API is missing on some older WebViews (and in tests): then skip it.
    const fonts = (document as Partial<Pick<Document, 'fonts'>>).fonts;
    fonts?.addEventListener('loadingdone', updateCaretIfFocused);
    void fonts?.ready.then(updateCaretIfFocused);
    input.addEventListener('scroll', updateCaretIfFocused);

    const resizeObserver =
      typeof ResizeObserver === 'function' ? new ResizeObserver(updateCaretIfFocused) : null;
    resizeObserver?.observe(container);

    updateCaretIfFocused();

    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
      fonts?.removeEventListener('loadingdone', updateCaretIfFocused);
      input.removeEventListener('scroll', updateCaretIfFocused);
      resizeObserver?.disconnect();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative grid min-w-0 flex-1 grid-cols-1 p-0"
      style={{ caretColor: 'transparent' }}
    >
      <input
        {...props}
        ref={setInputRef}
        type={activeType}
        placeholder={displayPlaceholder}
        className={cn(inputClassName, 'col-start-1 col-end-2 row-start-1 row-end-2 text-inherit', className)}
        style={style}
        value={inputValue}
        onChange={(e) => {
          if (!isControlled) setInternalValue(e.target.value);
          onChange?.(e);
          requestAnimationFrame(() => {
            updateCaretRef.current(e.target);
          });
        }}
        onBlur={(e) => {
          caretOpacityRef.current.set(0);
          onBlur?.(e);
        }}
      />
      <span
        ref={measureRef}
        aria-hidden
        className="pointer-events-none invisible absolute top-0 left-0 whitespace-pre"
      />
      <motion.div
        className="pointer-events-none col-start-1 col-end-2 row-start-1 row-end-2 h-[1.1em] w-0.5 self-center rounded-pill bg-accent-text"
        style={{ x: springCaretX, opacity: caretOpacity }}
      />
    </div>
  );
};
