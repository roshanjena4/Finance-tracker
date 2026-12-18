import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useDockedActionBar } from './screen-chrome';

/**
 * The Save/Cancel bar of a form screen, docked to the bottom of the screen.
 *
 * - The bottom navigation is hidden while it is shown, so nothing covers the actions.
 * - It sits above the Android gesture/navigation area (safe-area inset). When the keyboard opens,
 *   Capacitor shrinks the web view, so the bar rides above the keyboard.
 * - A spacer of the same height ends the form, so the last field can scroll clear of the bar.
 *
 * Put the actions in the order they should read: Cancel first, the primary action last.
 * The bar renders in <body> (outside the form), so a submit button must name its form:
 * <form id={formId}> … <Button type="submit" form={formId}>.
 */
export function FormActionBar({ children }: { children: ReactNode }) {
  useDockedActionBar();
  return (
    <>
      <div aria-hidden="true" className="h-[calc(var(--action-bar-h)+env(safe-area-inset-bottom,0px))]" />
      {/* In <body>, so no transformed or filtered ancestor can move it off the screen edge. */}
      {createPortal(
        <div
          data-action-bar=""
          className="pb-safe fixed inset-x-0 bottom-0 z-[var(--z-nav)] border-t border-rule bg-paper-2 wide:left-[var(--rail-w)]"
        >
          <div className="mx-auto flex max-w-[var(--form-max)] gap-2 px-[var(--screen-pad)] py-3 [&>*]:min-w-0 [&>*]:flex-1">
            {children}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
