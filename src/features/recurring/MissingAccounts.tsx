import { Plus } from 'lucide-react';
import { useId } from 'react';
import { Button } from '@/components/common/Button';
import type { AccountKind } from '@/domain/transactions/types';

const KIND_TEXT: Record<AccountKind, string> = {
  bank: 'a bank account',
  cash: 'cash',
  credit_card: 'a credit card',
};

function listKinds(kinds: readonly AccountKind[]): string {
  const words = kinds.map((k) => KIND_TEXT[k]);
  if (words.length <= 1) return words[0] ?? 'an account';
  return `${words.slice(0, -1).join(', ')} or ${words.at(-1) ?? ''}`;
}

/**
 * Stands in for a required account picker when no account can be used yet: the field keeps its
 * label, says which kinds of account fit, and offers to add one. Saving still reports
 * "Choose the account." until one exists, so the rule is never saved without it.
 */
export function MissingAccounts({
  label,
  kinds,
  onAdd,
}: {
  label: string;
  kinds: readonly AccountKind[];
  onAdd: () => void;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="grid gap-2 pb-[1lh]">
      <span id={id} className="text-sm font-medium text-ink-2">
        {label}
        <span className="ml-0.5 text-error" aria-hidden="true">
          *
        </span>
      </span>
      <div className="grid gap-3 rounded-inner bg-paper-3 p-4">
        <p className="text-sm text-ink-2">
          No account can be used yet. Add {listKinds(kinds)}, then come back to set up this rule.
        </p>
        <Button
          variant="secondary"
          size="compact"
          className="justify-self-start"
          icon={<Plus className="size-4" aria-hidden="true" />}
          onClick={onAdd}
        >
          Add an account
        </Button>
      </div>
    </div>
  );
}
