import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { pushBackHandler } from '@/app/back-stack';
import { cn } from '@/utils/cn';
import { Spinner } from './Spinner';
import { IconButton } from './IconButton';

interface ModalBaseProps {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  describedBy?: string;
  className: string;
  role?: 'dialog' | 'alertdialog';
  children: ReactNode;
}

/**
 * Native <dialog> shown modally: focus is trapped and restored by the browser, Escape and the
 * Android back button close it, and a tap on the scrim closes it.
 */
function ModalBase({
  open,
  onClose,
  labelledBy,
  describedBy,
  className,
  role = 'dialog',
  children,
}: ModalBaseProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    if (!open && dialog.open) dialog.close();
    if (!open) return;
    return pushBackHandler(() => {
      onCloseRef.current();
    });
  }, [open]);

  return (
    <dialog
      ref={ref}
      role={role}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={cn('m-0 max-h-none max-w-none bg-transparent p-0 text-ink backdrop:bg-scrim', className)}
    >
      {children}
    </dialog>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  /** States the consequence: "Delete this transaction?" */
  title: string;
  /** States the effect, in figures where money moves. */
  children: ReactNode;
  /** The verb: "Delete transaction". Never "OK" or "Yes". */
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const bodyId = useId();
  return (
    <ModalBase
      open={open}
      onClose={busy ? () => undefined : onCancel}
      labelledBy={titleId}
      describedBy={bodyId}
      role="alertdialog"
      className="fixed inset-0 m-auto h-fit w-[min(calc(100%-2rem),380px)]"
    >
      <div className="grid gap-5 rounded-sheet bg-paper-2 p-6 shadow-raised motion-safe:animate-[rise-in_var(--dur-short)_var(--ease-out)_backwards]">
        <div className="grid gap-2">
          <h2 id={titleId} className="text-md font-semibold">
            {title}
          </h2>
          <div id={bodyId} className="text-sm text-ink-2">
            {children}
          </div>
        </div>
        {/* Stacked, full width: the action first, then Cancel (reference: docs/Images/confirm-model.png). */}
        <div className="grid gap-3">
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            aria-busy={busy || undefined}
            className={cn(
              'inline-flex min-h-[var(--control-h)] items-center justify-center gap-2 rounded-pill px-6 font-semibold',
              'transition-[background-color,transform] duration-[var(--dur-micro)] active:scale-[0.98]',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-wait disabled:opacity-70',
              destructive
                ? 'bg-paper-3 text-error hover:bg-error-tint'
                : 'bg-accent text-accent-ink hover:bg-accent-hi',
            )}
          >
            {busy ? <Spinner /> : null}
            {confirmLabel}
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="min-h-[var(--control-h)] rounded-pill bg-paper-3 px-6 font-medium text-ink transition-[background-color,transform] duration-[var(--dur-micro)] hover:bg-rule active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-55"
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </ModalBase>
  );
}

export interface BottomSheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/** For choosing, filtering and quick actions. At most 90% of the screen; scrolls inside. */
export function BottomSheet({ open, title, onClose, children }: BottomSheetProps) {
  const titleId = useId();
  return (
    <ModalBase
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      className="fixed inset-x-0 bottom-0 mx-auto mt-auto w-full max-w-[var(--list-max)]"
    >
      <div className="pb-safe grid max-h-[90dvh] grid-rows-[auto_auto_minmax(0,1fr)] rounded-t-sheet bg-paper-2 shadow-sheet">
        <span aria-hidden="true" className="mx-auto mt-2 h-1 w-8 rounded-pill bg-field-edge" />
        <div className="flex items-center justify-between gap-2 py-1 pl-4 pr-1">
          <h2 id={titleId} className="text-md">
            {title}
          </h2>
          <IconButton label="Close" onClick={onClose}>
            <X className="size-6" aria-hidden="true" />
          </IconButton>
        </div>
        <div className="overflow-y-auto px-4 pb-6">{children}</div>
      </div>
    </ModalBase>
  );
}
