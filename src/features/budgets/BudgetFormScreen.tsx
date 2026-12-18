import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { FormActionBar } from '@/components/layout/FormActionBar';
import { ErrorState } from '@/components/common/ErrorState';
import { IconButton } from '@/components/common/IconButton';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { Switch } from '@/components/common/Switch';
import { CategoryGlyph } from '@/components/finance/CategoryGlyph';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { PickerField, type PickerOption } from '@/components/forms/PickerField';
import { TextField } from '@/components/forms/TextField';
import {
  DEFAULT_WARNING_PERCENT,
  isBudgetMonth,
  isWarningPercent,
  monthName,
  monthOf,
  type BudgetMonth,
} from '@/domain/budgets/budget';
import { groupIndian, parseRupeesToPaise } from '@/domain/money/money';
import type { BudgetPlan } from '@/services/budget-service';
import type { CategoryNode } from '@/services/category-service';
import { todayLocal } from '@/utils/dates';

function paiseToText(paise: number): string {
  const rupees = groupIndian(String(Math.trunc(paise / 100)));
  return paise % 100 === 0 ? rupees : `${rupees}.${String(paise % 100).padStart(2, '0')}`;
}

interface LineState {
  categoryId: number;
  amount: string;
  warning: string;
}

/** Sets one month's budgets. Nothing from another month is used unless the person chose it. */
export function BudgetFormScreen() {
  const [params] = useSearchParams();
  const monthParam = params.get('month');
  const month = monthParam && isBudgetMonth(monthParam) ? monthParam : monthOf(todayLocal());
  const from = params.get('from');
  // "Set limit" on an unbudgeted category opens the form with that category's line added.
  const categoryParam = Number(params.get('category'));
  const addCategoryId = Number.isSafeInteger(categoryParam) && categoryParam > 0 ? categoryParam : null;
  const data = useLoad(
    async (s) => ({
      plan: await s.budgets.plan(month),
      earlier: from ? await s.budgets.earlierPlan(month) : null,
      categories: await s.categories.tree('expense'),
    }),
    [month, from],
  );
  if (data.status === 'loading') return <SkeletonRows count={4} label="Loading budgets" />;
  if (data.status === 'error')
    return (
      <ErrorState title="This could not open" message="Your data is safe. Try again." onRetry={data.retry} />
    );
  const { plan, earlier, categories } = data.data;
  const empty = plan.overall === null && plan.categories.length === 0;
  // Starting from an earlier month only ever fills the form; the person saves it.
  const start = empty && earlier?.month === from ? earlier.plan : plan;
  return (
    <BudgetForm
      month={month}
      start={start}
      copiedFrom={start === plan ? null : (earlier?.month ?? null)}
      categories={categories}
      addCategoryId={addCategoryId}
    />
  );
}

function BudgetForm({
  month,
  start,
  copiedFrom,
  categories,
  addCategoryId,
}: {
  month: BudgetMonth;
  start: BudgetPlan;
  copiedFrom: BudgetMonth | null;
  categories: CategoryNode[];
  /** A category to add a line for when the form opens (skipped if it already has one). */
  addCategoryId: number | null;
}) {
  const { services, changed } = useFinance();
  const navigate = useNavigate();
  const location = useLocation();
  const showSnackbar = useSnackbar();
  const [overallOn, setOverallOn] = useState(start.overall !== null);
  const [overall, setOverall] = useState(start.overall ? paiseToText(start.overall.amount) : '');
  const [overallWarning, setOverallWarning] = useState(
    String(start.overall?.warningPercent ?? DEFAULT_WARNING_PERCENT),
  );
  const [lines, setLines] = useState<LineState[]>(() => {
    const initial = start.categories.map((l) => ({
      categoryId: l.categoryId,
      amount: paiseToText(l.amount),
      warning: String(l.warningPercent),
    }));
    const known = categories.some(
      (c) => c.id === addCategoryId || c.children.some((child) => child.id === addCategoryId),
    );
    if (addCategoryId !== null && known && !initial.some((l) => l.categoryId === addCategoryId))
      initial.push({ categoryId: addCategoryId, amount: '', warning: String(DEFAULT_WARNING_PERCENT) });
    return initial;
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const flat = categories.flatMap((c) => [
    { ...c, parentName: null as string | null },
    ...c.children.map((child) => ({ ...child, parentName: c.name })),
  ]);
  const byId = new Map(flat.map((c) => [c.id, c]));
  const used = new Set(lines.map((l) => l.categoryId));
  const addOptions: PickerOption<number>[] = flat
    .filter((c) => c.isEnabled && !used.has(c.id))
    .map((c) => ({
      value: c.id,
      label: c.name,
      indent: c.parentId !== null,
      icon: <CategoryGlyph icon={c.icon} color={c.color} />,
    }));

  const update = (categoryId: number, patch: Partial<LineState>) => {
    setLines((all) => all.map((l) => (l.categoryId === categoryId ? { ...l, ...patch } : l)));
  };

  const leave = () => {
    if (location.key !== 'default') void navigate(-1);
    else void navigate(`/reports/budgets?month=${month}`, { replace: true });
  };

  const submit = async () => {
    setError(null);
    const parseLine = (amount: string, warning: string, name: string) => {
      const parsed = parseRupeesToPaise(amount);
      if (!parsed.ok || parsed.paise === 0) throw new Error(`Enter a budget above zero for ${name}.`);
      const percent = Number(warning);
      if (!isWarningPercent(percent)) throw new Error(`Set ${name}’s warning level between 1 and 100%.`);
      return { amount: parsed.paise, warningPercent: percent };
    };
    let next: BudgetPlan;
    try {
      next = {
        overall: overallOn ? parseLine(overall, overallWarning, 'all spending') : null,
        categories: lines.map((l) => ({
          categoryId: l.categoryId,
          ...parseLine(l.amount, l.warning, byId.get(l.categoryId)?.name ?? 'this category'),
        })),
      };
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Check the amounts.');
      return;
    }
    setBusy(true);
    try {
      await services.budgets.saveMonth(month, next);
      changed();
      showSnackbar({ text: `Budget for ${monthName(month)} saved` });
      leave();
    } catch (e) {
      setError(
        e instanceof Error && (e.name === 'BudgetError' || e.name === 'BalanceError')
          ? e.message
          : 'The budget could not be saved. Try again.',
      );
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 pb-8 pt-2">
      <h2 className="text-md">{monthName(month)}</h2>
      {copiedFrom ? (
        <Banner tone="info">
          Filled in from {monthName(copiedFrom)}. Check each amount; nothing is saved until you press Save.
        </Banner>
      ) : null}
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}

      <section aria-labelledby="overall-budget" className="grid gap-1">
        <h3 id="overall-budget" className="sr-only">
          Overall budget
        </h3>
        <Switch
          label="Budget for all spending"
          description="One limit for everything you spend this month"
          checked={overallOn}
          onChange={setOverallOn}
        />
        {overallOn ? (
          <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
            <CurrencyField
              label="Monthly budget"
              required
              value={overall}
              onValueChange={(t) => {
                setOverall(t);
              }}
            />
            <TextField
              label="Warn at"
              inputMode="numeric"
              suffix="%"
              value={overallWarning}
              maxLength={3}
              onChange={(e) => {
                setOverallWarning(e.target.value.replace(/\D/g, ''));
              }}
            />
          </div>
        ) : null}
      </section>

      <section aria-labelledby="category-budgets" className="grid gap-1">
        <h3 id="category-budgets" className="text-md">
          Category budgets
        </h3>
        {lines.length === 0 ? (
          <p className="text-sm text-muted">Add a category or subcategory to give it its own limit.</p>
        ) : (
          <ul className="divide-y divide-rule">
            {lines.map((line) => {
              const c = byId.get(line.categoryId);
              const name = c?.name ?? 'Category';
              return (
                <li key={line.categoryId} className="grid gap-1 py-3">
                  <div className="flex items-center gap-3">
                    <CategoryGlyph icon={c?.icon ?? null} color={c?.color ?? null} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{name}</span>
                      {c?.parentName ? (
                        <span className="block text-sm text-muted">In {c.parentName}</span>
                      ) : null}
                    </span>
                    <IconButton
                      label={`Remove ${name}’s budget`}
                      onClick={() => {
                        setLines((all) => all.filter((l) => l.categoryId !== line.categoryId));
                      }}
                    >
                      <Trash2 className="size-5" aria-hidden="true" />
                    </IconButton>
                  </div>
                  <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
                    <CurrencyField
                      label={`Budget for ${name}`}
                      required
                      value={line.amount}
                      onValueChange={(t) => {
                        update(line.categoryId, { amount: t });
                      }}
                    />
                    <TextField
                      label="Warn at"
                      inputMode="numeric"
                      suffix="%"
                      value={line.warning}
                      maxLength={3}
                      onChange={(e) => {
                        update(line.categoryId, { warning: e.target.value.replace(/\D/g, '') });
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {addOptions.length > 0 ? (
          <PickerField
            label="Add a category"
            options={addOptions}
            value={null}
            placeholder="Choose a category"
            searchable
            onChange={(id) => {
              setLines((all) => [
                ...all,
                { categoryId: id, amount: '', warning: String(DEFAULT_WARNING_PERCENT) },
              ]);
            }}
          />
        ) : null}
      </section>

      <p className="text-sm text-muted">
        You are warned when spending reaches the warning level, and again if it goes over. A category budget
        includes its subcategories.
      </p>
      <FormActionBar>
        <Button variant="secondary" onClick={leave} disabled={busy}>
          Cancel
        </Button>
        <Button loading={busy} loadingLabel="Saving" onClick={() => void submit()}>
          Save budget
        </Button>
      </FormActionBar>
    </div>
  );
}
