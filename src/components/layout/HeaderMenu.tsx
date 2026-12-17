import { EllipsisVertical } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { pushBackHandler } from '@/app/back-stack';
import { IconButton } from '@/components/common/IconButton';
import { cn } from '@/utils/cn';
import type { HeaderMenuItem } from './screen-chrome';

/** The ⋮ overflow menu in the header: Edit, Archive and similar actions for the screen's item. */
export function HeaderMenu({ items }: { items: readonly HeaderMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const removeBack = pushBackHandler(() => {
      setOpen(false);
    });
    return () => {
      window.removeEventListener('keydown', onKey);
      removeBack();
    };
  }, [open]);

  return (
    <div className="relative">
      <IconButton
        label="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          setOpen((v) => !v);
        }}
      >
        <EllipsisVertical className="size-6" aria-hidden="true" />
      </IconButton>
      {open ? (
        <>
          {/* A tap anywhere else closes the menu. */}
          <div
            aria-hidden="true"
            className="fixed inset-0 z-[var(--z-sheet)]"
            onClick={() => {
              setOpen(false);
            }}
          />
          <div
            ref={listRef}
            id={menuId}
            role="menu"
            className="absolute top-full right-1 z-[var(--z-sheet)] grid min-w-44 overflow-hidden rounded-inner bg-paper-2 py-1 shadow-[var(--shadow-fab)] ring-1 ring-rule motion-safe:animate-[rise-in_var(--dur-short)_var(--ease-out)_backwards]"
          >
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
                className={cn(
                  'min-h-[var(--touch)] px-4 text-left text-base hover:bg-paper-3 focus-visible:bg-paper-3 focus-visible:outline-none',
                  item.destructive ? 'text-error' : 'text-ink',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
