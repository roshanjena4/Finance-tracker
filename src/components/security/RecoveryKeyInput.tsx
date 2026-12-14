import { useId } from 'react';
import { cn } from '@/utils/cn';

/** A field for typing the 32-character recovery key. Spaces and dashes are allowed. */
export function RecoveryKeyInput({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-sm font-medium text-ink-2">
        Recovery key
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        rows={2}
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-message`}
        placeholder="XXXX XXXX XXXX XXXX XXXX XXXX XXXX XXXX"
        className={cn(
          'resize-none rounded-inner bg-paper-2 px-4 py-3 font-key text-base uppercase outline-none placeholder:text-muted',
          'shadow-[inset_0_0_0_1px_var(--color-field-edge)] focus:shadow-[inset_0_0_0_2px_var(--color-focus)]',
          error &&
            'shadow-[inset_0_0_0_2px_var(--color-error)] focus:shadow-[inset_0_0_0_2px_var(--color-error)]',
        )}
      />
      <p id={`${id}-message`} className={cn('min-h-[1lh] text-sm', error ? 'text-error' : 'text-muted')}>
        {error ?? 'The 32 characters you wrote down at setup.'}
      </p>
    </div>
  );
}
