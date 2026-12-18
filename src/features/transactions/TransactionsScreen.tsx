import { Search, SlidersHorizontal, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '@/components/common/Button';
import { Chip } from '@/components/common/Chip';
import { BottomSheet } from '@/components/common/Overlay';
import { PickerField } from '@/components/forms/PickerField';
import { TextField } from '@/components/forms/TextField';
import { AddFab } from '@/components/layout/AddFab';
import { cn } from '@/utils/cn';
import { TYPE_LABEL } from '@/components/finance/labels';
import { formatDate } from '@/utils/dates';
import { FILTER_TYPES, KIND_LABEL, SORTS, filterFromParams } from './filters';
import { TransactionList } from './TransactionList';
import { useReferenceData } from './use-reference-data';
import { PendingStrip } from '@/features/recurring/PendingStrip';

/** The quick filters above the list (owner's brief, December 2026). */
const QUICK = [
  { value: 'all', label: 'All', params: {} },
  { value: 'expense', label: 'Expenses', params: { kind: 'expense' } },
  { value: 'income', label: 'Income', params: { kind: 'income' } },
  { value: 'loans', label: 'Loans', params: { type: 'loan' } },
  { value: 'shared', label: 'Shared', params: { type: 'shared_expense' } },
] as const;
type Quick = (typeof QUICK)[number]['value'];

function quickOf(params: URLSearchParams): Quick | null {
  const kind = params.get('kind');
  const type = params.get('type');
  if (kind && type) return null;
  if (kind === 'expense') return 'expense';
  if (kind === 'income') return 'income';
  if (type === 'loan') return 'loans';
  if (type === 'shared_expense') return 'shared';
  if (!kind && !type) return 'all';
  return null;
}

const TYPE_OPTIONS = FILTER_TYPES.map((t) => ({
  value: t,
  label: TYPE_LABEL[t],
}));

export function TransactionsScreen() {
  const [params, setParams] = useSearchParams();
  const filter = filterFromParams(params);
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [sheetOpen, setSheetOpen] = useState(false);
  const reference = useReferenceData();

  // Debounced search into the URL.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (query.trim()) next.set('q', query.trim());
          else next.delete('q');
          return next;
        },
        { replace: true },
      );
    }, 250);
    return () => {
      window.clearTimeout(timer);
    };
  }, [query, setParams]);

  const setParam = (key: string, value: string | null) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value === null) next.delete(key);
      else next.set(key, value);
      return next;
    });
  };

  const quick = quickOf(params);
  const chooseQuick = useCallback(
    (index: number) => {
      const option = QUICK[index];
      if (!option) return;
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          next.delete('kind');
          next.delete('type');
          for (const [k, v] of Object.entries(option.params)) next.set(k, v);
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const data = reference.status === 'ready' ? reference.data : null;
  const applied: { key: string; label: string }[] = [];
  if (filter.type && quick === null) applied.push({ key: 'type', label: TYPE_LABEL[filter.type] });
  if (filter.categoryKind && quick === null)
    applied.push({ key: 'kind', label: KIND_LABEL[filter.categoryKind] });
  if (filter.sort)
    applied.push({ key: 'sort', label: SORTS.find((s) => s.value === filter.sort)?.label ?? 'Sorted' });
  if (filter.accountId !== undefined)
    applied.push({
      key: 'account',
      label: data?.accounts.find((a) => a.id === filter.accountId)?.name ?? 'Account',
    });
  if (filter.categoryId !== undefined) {
    const all = data?.categories.flatMap((c) => [c, ...c.children]) ?? [];
    applied.push({ key: 'category', label: all.find((c) => c.id === filter.categoryId)?.name ?? 'Category' });
  }
  if (filter.paymentMethodId !== undefined)
    applied.push({
      key: 'method',
      label: data?.methods.find((m) => m.id === filter.paymentMethodId)?.name ?? 'Payment method',
    });
  if (filter.from) applied.push({ key: 'from', label: `From ${formatDate(filter.from)}` });
  if (filter.to) applied.push({ key: 'to', label: `Until ${formatDate(filter.to)}` });

  const filtered = applied.length > 0 || Boolean(filter.search) || quick !== 'all';

  return (
    <div className="grid gap-3 pb-20">
      <PendingStrip />
      {/* Search and filters stay under the header while the list scrolls beneath (sticky, solid
          background so rows never show through). */}
      <div className="sticky top-[calc(var(--topbar-h)+max(env(safe-area-inset-top,0px),var(--safe-area-inset-top,0px)))] z-[var(--z-raised)] -mx-[var(--screen-pad)] grid gap-3 bg-paper px-[var(--screen-pad)] pt-1 pb-3">
        <div className="flex min-h-[var(--control-h)] items-center gap-2 rounded-pill bg-paper-2 pr-1 pl-4 shadow-[inset_0_0_0_1px_var(--color-field-edge)] focus-within:shadow-[inset_0_0_0_2px_var(--color-focus)]">
          <Search className="size-5 shrink-0 text-muted" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search transactions"
            placeholder="Search description, merchant, notes"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
            className="w-0 min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear search"
              className="grid size-9 place-items-center rounded-pill text-muted hover:bg-paper-3"
              onClick={() => {
                setQuery('');
              }}
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            aria-label={applied.length > 0 ? `Filters, ${String(applied.length)} applied` : 'Filters'}
            className="relative grid size-10 place-items-center rounded-pill text-ink-2 hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus"
            onClick={() => {
              setSheetOpen(true);
            }}
          >
            <SlidersHorizontal className="size-5" aria-hidden="true" />
            {applied.length > 0 ? (
              <span
                aria-hidden="true"
                className="absolute top-1.5 right-1.5 size-2 rounded-pill bg-accent-text"
              />
            ) : null}
          </button>
        </div>
        <div
          role="group"
          aria-label="Show"
          className="-mx-[var(--screen-pad)] flex gap-2 overflow-x-auto px-[var(--screen-pad)] [scrollbar-width:none]"
        >
          {QUICK.map((q) => (
            <button
              key={q.value}
              type="button"
              aria-pressed={quick === q.value}
              onClick={() => {
                chooseQuick(QUICK.indexOf(q));
              }}
              className={cn(
                'min-h-[var(--control-h-compact)] shrink-0 rounded-pill px-4 text-sm font-medium transition-colors duration-[var(--dur-short)]',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                quick === q.value ? 'bg-accent-tint text-accent-text' : 'bg-paper-3 text-ink-2 hover:bg-rule',
              )}
            >
              {q.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 empty:hidden">
          {applied.map((a) => (
            <Chip
              key={a.key}
              onRemove={() => {
                setParam(a.key, null);
              }}
            >
              {a.label}
            </Chip>
          ))}
        </div>
      </div>

      <TransactionList
        filter={filter}
        monthTotals={!filtered}
        emptyTitle={filtered ? 'Nothing matches' : 'No transactions yet'}
        emptyText={
          filtered
            ? 'Try another search, or clear a filter.'
            : 'Use Add to record income, a spend or a transfer.'
        }
      />

      <BottomSheet
        open={sheetOpen}
        title="Filter transactions"
        onClose={() => {
          setSheetOpen(false);
        }}
      >
        {data ? (
          <div className="grid gap-1">
            <PickerField
              label="Sort by"
              options={SORTS}
              value={filter.sort ?? 'newest'}
              onChange={(v) => {
                setParam('sort', v === 'newest' ? null : v);
              }}
              searchable={false}
            />
            <PickerField
              label="Type"
              options={TYPE_OPTIONS}
              value={filter.type ?? null}
              onChange={(v) => {
                setParam('type', v);
              }}
              searchable={false}
            />
            <PickerField
              label="Account"
              options={data.accounts.map((a) => ({ value: a.id, label: a.name }))}
              value={filter.accountId ?? null}
              onChange={(v) => {
                setParam('account', String(v));
              }}
            />
            <PickerField
              label="Category"
              help="A main category includes its subcategories."
              options={data.categories.flatMap((c) => [
                { value: c.id, label: c.name },
                ...c.children.map((ch) => ({ value: ch.id, label: ch.name, indent: true })),
              ])}
              value={filter.categoryId ?? null}
              onChange={(v) => {
                setParam('category', String(v));
              }}
            />
            <PickerField
              label="Payment method"
              options={data.methods.map((m) => ({ value: m.id, label: m.name }))}
              value={filter.paymentMethodId ?? null}
              onChange={(v) => {
                setParam('method', String(v));
              }}
            />
            <div className="grid grid-cols-2 gap-2">
              <TextField
                label="From"
                type="date"
                value={filter.from ?? ''}
                onChange={(e) => {
                  setParam('from', e.target.value || null);
                }}
              />
              <TextField
                label="Until"
                type="date"
                value={filter.to ?? ''}
                onChange={(e) => {
                  setParam('to', e.target.value || null);
                }}
              />
            </div>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() => {
                  setParams(params.get('q') ? { q: params.get('q') ?? '' } : {});
                }}
              >
                Clear all
              </Button>
              <Button
                className="flex-1"
                onClick={() => {
                  setSheetOpen(false);
                }}
              >
                Show results
              </Button>
            </div>
          </div>
        ) : null}
      </BottomSheet>
      <AddFab label="Add a transaction" to="/transactions/new" />
    </div>
  );
}
