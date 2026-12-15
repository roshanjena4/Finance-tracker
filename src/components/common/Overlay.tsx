import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { pushBackHandler } from '@/app/back-stack';
import { cn } from '@/utils/cn';
import { Button } from './Button';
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
      className="fixed inset-0 m-auto h-fit w-[min(calc(100%-2rem),360px)]"
    >
      <div className="grid gap-4 rounded-card bg-paper-2 p-6 shadow-raised">
        <h2 id={titleId} className="text-md">
          {title}
        </h2>
        <div id={bodyId} className="text-sm text-ink-2">
          {children}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" size="compact" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            variant={destructive ? 'danger-fill' : 'primary'}
            size="compact"
            onClick={onConfirm}
            loading={busy}
          >
            {confirmLabel}
          </Button>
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
      <div className="pb-safe grid max-h-[90dvh] grid-rows-[auto_auto_minmax(0,1fr)_auto] rounded-t-sheet bg-paper-2 shadow-sheet">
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
        {/* The number keypad opens here for amount fields inside this sheet (NumberKeypad.tsx). */}
        <div data-keypad-slot="" />
      </div>
    </ModalBase>
  );
}
