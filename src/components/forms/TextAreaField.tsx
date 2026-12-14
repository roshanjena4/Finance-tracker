import { useId, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/utils/cn';

export function TextAreaField({
  label,
  help,
  error,
  className,
  ...props
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> & {
  label: string;
  help?: string;
  error?: string | undefined;
}) {
  const id = useId();
  return (
    <div className={cn('grid gap-1', className)}>
      <label htmlFor={id} className="text-sm font-medium text-ink-2">
        {label}
      </label>
      <textarea
        id={id}
        rows={3}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-message`}
        className={cn(
          'resize-y rounded-inner bg-paper-2 px-4 py-3 text-base outline-none placeholder:text-muted',
          'shadow-[inset_0_0_0_1px_var(--color-field-edge)] focus:shadow-[inset_0_0_0_2px_var(--color-focus)]',
          error && 'shadow-[inset_0_0_0_2px_var(--color-error)]',
        )}
        {...props}
      />
      <p id={`${id}-message`} className={cn('min-h-[1lh] text-sm', error ? 'text-error' : 'text-muted')}>
        {error ?? help}
      </p>
    </div>
  );
}
