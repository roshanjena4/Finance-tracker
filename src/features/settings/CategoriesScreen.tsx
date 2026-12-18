import { ArrowDown, ArrowUp, EyeOff, Eye, MoreVertical, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Badge } from '@/components/common/Badge';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { ErrorState } from '@/components/common/ErrorState';
import { IconButton } from '@/components/common/IconButton';
import { BottomSheet, ConfirmDialog } from '@/components/common/Overlay';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { cardClass } from '@/components/common/Surface';
import { Tabs } from '@/components/common/Tabs';
import { AddFab } from '@/components/layout/AddFab';
import { CATEGORY_ICON_COMPONENTS } from '@/components/finance/category-icon';
import { CategoryGlyph } from '@/components/finance/CategoryGlyph';
import { PickerField } from '@/components/forms/PickerField';
import { TextField } from '@/components/forms/TextField';
import { CATEGORY_ICONS } from '@/domain/transactions/category-icons';
import { CATEGORY_COLORS, type CategoryColor, type CategoryKind } from '@/domain/transactions/types';
import type { CategoryRecord } from '@/services/category-service';
import type { CategoryNode } from '@/services/category-service';
import { cn } from '@/utils/cn';

type Editing =
  { mode: 'new'; kind: CategoryKind; parentId: number | null } | { mode: 'edit'; category: CategoryRecord };

const KIND_TABS = [
  { value: 'expense' as const, label: 'Expenses' },
  { value: 'income' as const, label: 'Income' },
];

export function CategoriesScreen() {
  const { services, changed } = useFinance();
  const showSnackbar = useSnackbar();
  const [kind, setKind] = useState<CategoryKind>('expense');
  const tree = useLoad((s) => s.categories.tree(), []);
  const [actionsFor, setActionsFor] = useState<CategoryRecord | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<{
    category: CategoryRecord;
    transactions: number;
    budgets: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = (work: () => Promise<void>, done: string) => {
    setError(null);
    work()
      .then(() => {
        changed();
        showSnackbar({ text: done });
      })
      .catch((e: unknown) => {
        setError(
          e instanceof Error && (e.name === 'CategoryError' || e.name === 'BalanceError')
            ? e.message
            : 'That change could not be saved.',
        );
      });
  };

  if (tree.status === 'loading') return <SkeletonRows count={6} label="Loading categories" />;
  if (tree.status === 'error')
    return (
      <ErrorState
        title="Categories could not load"
        message="Your data is safe. Try again."
        onRetry={tree.retry}
      />
    );
  const nodes = tree.data.filter((c) => c.kind === kind);

  const row = (c: CategoryRecord, child = false) => (
    <div
      className={cn(
        'flex min-h-[var(--row-1)] items-center gap-3',
        child && 'pl-8',
        !c.isEnabled && 'opacity-60',
      )}
    >
      <CategoryGlyph icon={c.icon} color={c.color} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{c.name}</span>
        {!c.isEnabled ? <Badge tone="neutral">Off</Badge> : null}
      </span>
      <IconButton
        label={`Options for ${c.name}`}
        onClick={() => {
          setActionsFor(c);
        }}
      >
        <MoreVertical className="size-5" aria-hidden="true" />
      </IconButton>
    </div>
  );

  return (
    <div className="grid gap-4 pb-24">
      <Tabs label="Category kind" options={KIND_TABS} value={kind} onChange={setKind} />
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      <ul
        className={cn(cardClass, 'divide-y divide-rule px-4 py-1')}
        aria-label={`${kind === 'expense' ? 'Expense' : 'Income'} categories`}
      >
        {nodes.map((node: CategoryNode) => (
          <li key={node.id}>
            {row(node)}
            {node.children.map((child) => (
              <div key={child.id}>{row(child, true)}</div>
            ))}
          </li>
        ))}
      </ul>
      <AddFab
        label="Add a category"
        onClick={() => {
          setEditing({ mode: 'new', kind, parentId: null });
        }}
      />

      <BottomSheet
        open={actionsFor !== null}
        title={actionsFor?.name ?? ''}
        onClose={() => {
          setActionsFor(null);
        }}
      >
        {actionsFor ? (
          <ul className="grid">
            {[
              {
                label: 'Edit',
                icon: Pencil,
                act: () => {
                  setEditing({ mode: 'edit', category: actionsFor });
                },
              },
              ...(actionsFor.parentId === null
                ? [
                    {
                      label: 'Add subcategory',
                      icon: Plus,
                      act: () => {
                        setEditing({ mode: 'new', kind: actionsFor.kind, parentId: actionsFor.id });
                      },
                    },
                  ]
                : []),
              {
                label: 'Move up',
                icon: ArrowUp,
                act: () => {
                  run(() => services.categories.move(actionsFor.id, 'up'), 'Moved');
                },
              },
              {
                label: 'Move down',
                icon: ArrowDown,
                act: () => {
                  run(() => services.categories.move(actionsFor.id, 'down'), 'Moved');
                },
              },
              actionsFor.isEnabled
                ? {
                    label: 'Turn off',
                    icon: EyeOff,
                    act: () => {
                      run(() => services.categories.setEnabled(actionsFor.id, false), 'Category turned off');
                    },
                  }
                : {
                    label: 'Turn on',
                    icon: Eye,
                    act: () => {
                      run(() => services.categories.setEnabled(actionsFor.id, true), 'Category turned on');
                    },
                  },
              {
                label: 'Delete',
                icon: Trash2,
                act: () => {
                  void services.categories.usage(actionsFor.id).then((usage) => {
                    if (usage.children > 0) setError('Delete or move its subcategories first.');
                    // Recurring rules move with the transactions.
                    else
                      setDeleting({
                        category: actionsFor,
                        transactions: usage.transactions + usage.rules,
                        budgets: usage.budgets,
                      });
                  });
                },
              },
            ].map((item) => (
              <li key={item.label}>
                <button
                  type="button"
                  className="flex min-h-[var(--row-1)] w-full items-center gap-3 rounded-inner px-2 text-left hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus"
                  onClick={() => {
                    setActionsFor(null);
                    item.act();
                  }}
                >
                  <item.icon className="size-5 text-muted" aria-hidden="true" />
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </BottomSheet>

      {editing ? (
        <CategoryEditor
          editing={editing}
          onClose={() => {
            setEditing(null);
          }}
          onSaved={(text) => {
            setEditing(null);
            changed();
            showSnackbar({ text });
          }}
        />
      ) : null}

      {deleting ? (
        <DeleteCategory
          category={deleting.category}
          transactions={deleting.transactions}
          budgets={deleting.budgets}
          targets={tree.data
            .flatMap((c) => [c, ...c.children])
            .filter((c) => c.kind === deleting.category.kind && c.id !== deleting.category.id)}
          onClose={() => {
            setDeleting(null);
          }}
          onDone={() => {
            setDeleting(null);
            changed();
            showSnackbar({ text: 'Category deleted' });
          }}
        />
      ) : null}
    </div>
  );
}

function CategoryEditor({
  editing,
  onClose,
  onSaved,
}: {
  editing: Editing;
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  const { services } = useFinance();
  const current = editing.mode === 'edit' ? editing.category : null;
  const [name, setName] = useState(current?.name ?? '');
  const [icon, setIcon] = useState<string>(current?.icon ?? 'circle-dot');
  const [color, setColor] = useState<CategoryColor>(current?.color ?? 'cat-7');
  const [error, setError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const save = () => {
    if (!name.trim()) {
      setError('Enter a name.');
      return;
    }
    setBusy(true);
    const work =
      editing.mode === 'edit'
        ? services.categories.update(editing.category.id, { name, icon, color })
        : services.categories
            .create({ kind: editing.kind, parentId: editing.parentId, name, icon, color })
            .then(() => undefined);
    work
      .then(() => {
        onSaved(editing.mode === 'edit' ? 'Category updated' : 'Category added');
      })
      .catch((e: unknown) => {
        setError(
          e instanceof Error && (e.name === 'CategoryError' || e.name === 'BalanceError')
            ? e.message
            : 'The category could not be saved.',
        );
        setBusy(false);
      });
  };

  return (
    <BottomSheet
      open
      title={
        editing.mode === 'edit'
          ? 'Edit category'
          : editing.parentId !== null
            ? 'New subcategory'
            : 'New category'
      }
      onClose={onClose}
    >
      <div className="grid gap-3">
        <TextField
          label="Name"
          required
          value={name}
          maxLength={40}
          autoComplete="off"
          error={error}
          onChange={(e) => {
            setName(e.target.value);
            setError(undefined);
          }}
        />
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium text-ink-2">Icon</legend>
          <div className="grid grid-cols-6 gap-1" role="radiogroup" aria-label="Icon">
            {CATEGORY_ICONS.map((name) => {
              const Icon = CATEGORY_ICON_COMPONENTS[name];
              const selected = icon === name;
              return (
                <button
                  key={name}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={name.replace(/-/g, ' ')}
                  onClick={() => {
                    setIcon(name);
                  }}
                  className={cn(
                    'grid size-12 place-items-center rounded-inner focus-visible:outline-2 focus-visible:outline-focus',
                    selected ? 'bg-accent-tint text-accent-text' : 'text-ink-2 hover:bg-paper-3',
                  )}
                >
                  <Icon className="size-5" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </fieldset>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium text-ink-2">Colour</legend>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Colour">
            {CATEGORY_COLORS.map((c, i) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={`Colour ${String(i + 1)}`}
                onClick={() => {
                  setColor(c);
                }}
                className={cn(
                  'size-10 rounded-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                  color === c && 'outline-2 outline-offset-2 outline-ink',
                )}
                style={{ background: `var(--${c})` }}
              />
            ))}
          </div>
        </fieldset>
        <div className="flex items-center gap-3 rounded-inner bg-paper-3 p-3">
          <CategoryGlyph icon={icon} color={color} />
          <span className="font-medium">{name || 'Preview'}</span>
        </div>
        <Button loading={busy} loadingLabel="Saving" onClick={save}>
          Save
        </Button>
      </div>
    </BottomSheet>
  );
}

function DeleteCategory({
  category,
  transactions,
  budgets,
  targets,
  onClose,
  onDone,
}: {
  category: CategoryRecord;
  transactions: number;
  budgets: number;
  targets: CategoryRecord[];
  onClose: () => void;
  onDone: () => void;
}) {
  const { services } = useFinance();
  const [target, setTarget] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(transactions === 0);

  const remove = () => {
    setBusy(true);
    services.categories
      .delete(category.id, transactions > 0 && target !== null ? target : undefined)
      .then(onDone)
      .catch((e: unknown) => {
        setError(
          e instanceof Error && (e.name === 'CategoryError' || e.name === 'BalanceError')
            ? e.message
            : 'The category could not be deleted.',
        );
        setBusy(false);
        setConfirming(false);
      });
  };

  if (confirming) {
    const targetName = targets.find((t) => t.id === target)?.name;
    return (
      <ConfirmDialog
        open
        title={`Delete ${category.name}?`}
        confirmLabel="Delete category"
        destructive
        busy={busy}
        onCancel={onClose}
        onConfirm={remove}
      >
        {transactions > 0 && targetName
          ? `${String(transactions)} transactions and recurring rules move to ${targetName}. Amounts and balances do not change.`
          : 'It is not used by any transaction. This cannot be undone.'}
        {budgets > 0
          ? ` Its ${String(budgets)} budget ${budgets === 1 ? 'entry is' : 'entries are'} removed.`
          : ''}
      </ConfirmDialog>
    );
  }
  return (
    <BottomSheet open title={`Move ${category.name}’s transactions`} onClose={onClose}>
      <div className="grid gap-3">
        <p className="text-sm text-ink-2">
          {String(transactions)} transactions and recurring rules use {category.name}. Choose where they
          should move before it is deleted. Or turn the category off instead to keep it on old transactions.
        </p>
        {error ? (
          <Banner tone="error" live>
            {error}
          </Banner>
        ) : null}
        <PickerField
          label="Move them to"
          required
          options={targets.map((t) => ({ value: t.id, label: t.name, indent: t.parentId !== null }))}
          value={target}
          onChange={setTarget}
        />
        <Button
          variant="danger"
          disabled={target === null}
          onClick={() => {
            setConfirming(true);
          }}
        >
          Continue
        </Button>
      </div>
    </BottomSheet>
  );
}
