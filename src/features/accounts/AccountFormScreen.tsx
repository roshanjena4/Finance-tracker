import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { z } from 'zod';
import { pushBackHandler } from '@/app/back-stack';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { ErrorState } from '@/components/common/ErrorState';
import { ConfirmDialog } from '@/components/common/Overlay';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { Switch } from '@/components/common/Switch';
import { currencyErrorMessage, regroupRupees } from '@/components/forms/currency-input';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { PickerField } from '@/components/forms/PickerField';
import { TextAreaField } from '@/components/forms/TextAreaField';
import { TextField } from '@/components/forms/TextField';
import { groupIndian, parseRupeesToPaise } from '@/domain/money/money';
import type { AccountKind } from '@/domain/transactions/types';
import type { AccountWithBalance } from '@/services/account-service';
import { todayLocal } from '@/utils/dates';

const schema = z
  .object({
    kind: z.enum(['bank', 'cash', 'credit_card']),
    name: z.string().trim().min(1, 'Enter a name.').max(60, 'Keep it under 60 characters.'),
    bankName: z.string().max(60, 'Keep it under 60 characters.'),
    accountType: z.enum(['savings', 'current', 'salary', 'other', 'cash', 'credit_card']),
    identifier: z.string().max(40, 'Keep it under 40 characters.'),
    opening: z.string(),
    openingNegative: z.boolean(),
    openingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date.'),
    notes: z.string().max(500, 'Keep it under 500 characters.'),
    creditLimit: z.string(),
    statementDay: z.number().nullable(),
    dueDay: z.number().nullable(),
    paymentSourceAccountId: z.number().nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.kind !== 'cash' && !v.bankName.trim()) {
      ctx.addIssue({ code: 'custom', path: ['bankName'], message: 'Enter the bank name.' });
    }
    if (v.opening.trim() !== '') {
      const parsed = parseRupeesToPaise(v.opening);
      if (!parsed.ok)
        ctx.addIssue({ code: 'custom', path: ['opening'], message: currencyErrorMessage(parsed.error) });
    }
    if (v.kind === 'credit_card') {
      const limit = parseRupeesToPaise(v.creditLimit);
      if (!limit.ok || limit.paise === 0)
        ctx.addIssue({ code: 'custom', path: ['creditLimit'], message: 'Enter the credit limit.' });
      if (v.statementDay === null)
        ctx.addIssue({ code: 'custom', path: ['statementDay'], message: 'Choose the statement day.' });
      if (v.dueDay === null)
        ctx.addIssue({ code: 'custom', path: ['dueDay'], message: 'Choose the due day.' });
    }
  });
type Values = z.infer<typeof schema>;

const BANK_TYPES = [
  { value: 'savings' as const, label: 'Savings' },
  { value: 'current' as const, label: 'Current' },
  { value: 'salary' as const, label: 'Salary' },
  { value: 'other' as const, label: 'Other' },
];

const DAYS = Array.from({ length: 31 }, (_, i) => ({
  value: i + 1,
  label: `${String(i + 1)}${i + 1 >= 29 ? ' (or the month’s last day)' : ''}`,
}));

function toText(paise: number): string {
  const abs = Math.abs(paise);
  return abs === 0
    ? ''
    : `${groupIndian(String(Math.trunc(abs / 100)))}.${String(abs % 100).padStart(2, '0')}`;
}

function kindFrom(value: string | null): AccountKind {
  return value === 'cash' || value === 'credit_card' ? value : 'bank';
}

export function AccountFormScreen() {
  const { id } = useParams();
  const editId = id ? Number(id) : null;
  const data = useLoad(
    async (s) => ({
      existing: editId !== null ? await s.accounts.get(editId) : null,
      accounts: await s.accounts.list(),
    }),
    [editId],
  );
  if (data.status === 'loading') return <SkeletonRows count={4} label="Loading the account" />;
  if (data.status === 'error')
    return (
      <ErrorState
        title="This account could not load"
        message="Your data is safe. Try again."
        onRetry={data.retry}
      />
    );
  if (editId !== null && !data.data.existing)
    return <ErrorState title="This account no longer exists" message="" />;
  return <AccountForm existing={data.data.existing} accounts={data.data.accounts} />;
}

function AccountForm({
  existing,
  accounts,
}: {
  existing: AccountWithBalance | null;
  accounts: AccountWithBalance[];
}) {
  const { services, changed } = useFinance();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const showSnackbar = useSnackbar();
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const kind = existing?.kind ?? kindFrom(params.get('kind'));
  const card = kind === 'credit_card';

  const defaults: Values = existing
    ? {
        kind: existing.kind,
        name: existing.name,
        bankName: existing.bankName ?? '',
        accountType: existing.accountType,
        identifier: existing.identifier ?? '',
        opening: toText(existing.openingBalance),
        openingNegative: existing.openingBalance < 0,
        openingDate: existing.openingDate,
        notes: existing.notes ?? '',
        creditLimit: existing.creditLimit !== null ? toText(existing.creditLimit) : '',
        statementDay: existing.statementDay,
        dueDay: existing.dueDay,
        paymentSourceAccountId: existing.paymentSourceAccountId,
      }
    : {
        kind,
        name: kind === 'cash' ? 'Cash' : '',
        bankName: '',
        accountType: kind === 'cash' ? 'cash' : card ? 'credit_card' : 'savings',
        identifier: '',
        opening: '',
        openingNegative: false,
        openingDate: todayLocal(),
        notes: '',
        creditLimit: '',
        statementDay: null,
        dueDay: null,
        paymentSourceAccountId: null,
      };

  const { control, handleSubmit, formState, reset } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: defaults,
    mode: 'onTouched',
  });

  useEffect(() => {
    if (!formState.isDirty || formState.isSubmitting) return;
    return pushBackHandler(() => {
      setConfirmDiscard(true);
    });
  }, [formState.isDirty, formState.isSubmitting]);

  const leave = () => {
    if (location.key !== 'default') void navigate(-1);
    else void navigate(`/accounts?kind=${kind}`, { replace: true });
  };

  const sources = accounts.filter((a) => a.isActive && a.kind !== 'credit_card');

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    const parsed = v.opening.trim() === '' ? { ok: true as const, paise: 0 } : parseRupeesToPaise(v.opening);
    const limit = parseRupeesToPaise(v.creditLimit);
    if (!parsed.ok) return;
    const input = {
      name: v.name,
      bankName: v.bankName,
      accountType: v.accountType,
      identifier: v.identifier,
      openingBalance: v.openingNegative ? -parsed.paise : parsed.paise,
      openingDate: v.openingDate,
      notes: v.notes,
      ...(card
        ? {
            creditLimit: limit.ok ? limit.paise : 0,
            statementDay: v.statementDay ?? undefined,
            dueDay: v.dueDay ?? undefined,
            paymentSourceAccountId: v.paymentSourceAccountId,
          }
        : {}),
    };
    try {
      if (existing) await services.accounts.update(existing.id, input);
      else await services.accounts.create({ ...input, kind: v.kind });
      changed();
      showSnackbar({
        text: existing ? (card ? 'Card updated' : 'Account updated') : card ? 'Card added' : 'Account added',
      });
      leave();
    } catch (e) {
      setError(
        e instanceof Error && e.name === 'AccountError' ? e.message : 'It could not be saved. Try again.',
      );
    }
  });

  return (
    <form noValidate onSubmit={(e) => void onSubmit(e)} className="grid gap-1 pb-28 pt-2">
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      <p className="pb-2 text-sm text-muted">
        Fields marked <span className="text-error">*</span> are required.
      </p>
      <Controller
        control={control}
        name="name"
        render={({ field, fieldState }) => (
          <TextField
            label={card ? 'Card name' : 'Account name'}
            required
            autoComplete="off"
            {...field}
            error={fieldState.error?.message}
            help={card ? 'For example, HDFC Regalia' : 'For example, SBI Savings'}
          />
        )}
      />
      {kind !== 'cash' ? (
        <Controller
          control={control}
          name="bankName"
          render={({ field, fieldState }) => (
            <TextField
              label="Bank"
              required
              autoComplete="off"
              {...field}
              error={fieldState.error?.message}
            />
          )}
        />
      ) : null}
      {kind === 'bank' ? (
        <>
          <Controller
            control={control}
            name="accountType"
            render={({ field }) => (
              <PickerField
                label="Account type"
                required
                searchable={false}
                options={BANK_TYPES}
                value={field.value === 'cash' || field.value === 'credit_card' ? 'savings' : field.value}
                onChange={(v) => {
                  field.onChange(v);
                }}
              />
            )}
          />
          <Controller
            control={control}
            name="identifier"
            render={({ field, fieldState }) => (
              <TextField
                label="Account number or reference"
                autoComplete="off"
                {...field}
                error={fieldState.error?.message}
                help="Optional. Kept encrypted on this phone."
              />
            )}
          />
        </>
      ) : null}
      {card ? (
        <>
          <Controller
            control={control}
            name="creditLimit"
            render={({ field, fieldState }) => (
              <CurrencyField
                label="Credit limit"
                required
                ref={field.ref}
                name={field.name}
                value={field.value}
                onValueChange={(text) => {
                  field.onChange(text);
                }}
                onBlur={field.onBlur}
                error={fieldState.error?.message}
                help="Not money you have: it only sets your available credit."
              />
            )}
          />
          <div className="grid grid-cols-2 gap-2">
            <Controller
              control={control}
              name="statementDay"
              render={({ field, fieldState }) => (
                <PickerField
                  label="Statement day"
                  required
                  searchable={false}
                  options={DAYS}
                  value={field.value}
                  onChange={(v) => {
                    field.onChange(v);
                  }}
                  error={fieldState.error?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="dueDay"
              render={({ field, fieldState }) => (
                <PickerField
                  label="Payment due day"
                  required
                  searchable={false}
                  options={DAYS}
                  value={field.value}
                  onChange={(v) => {
                    field.onChange(v);
                  }}
                  error={fieldState.error?.message}
                />
              )}
            />
          </div>
          <Controller
            control={control}
            name="paymentSourceAccountId"
            render={({ field }) => (
              <PickerField
                label="Usually paid from"
                options={sources.map((a) => ({ value: a.id, label: a.name }))}
                value={field.value}
                onChange={(v) => {
                  field.onChange(v);
                }}
                help="Filled in when you pay this card's bill."
              />
            )}
          />
        </>
      ) : null}
      <Controller
        control={control}
        name="opening"
        render={({ field, fieldState }) => (
          <CurrencyField
            label={card ? 'Amount owed now' : existing ? 'Opening balance' : 'Current balance'}
            ref={field.ref}
            name={field.name}
            value={field.value}
            onValueChange={(text) => {
              field.onChange(text);
            }}
            onBlur={() => {
              field.onChange(regroupRupees(field.value));
              field.onBlur();
            }}
            error={fieldState.error?.message}
            help={card ? 'Everything you owe on the card today. Leave empty for ₹0.' : 'Leave empty for ₹0.'}
          />
        )}
      />
      {kind !== 'cash' ? (
        <Controller
          control={control}
          name="openingNegative"
          render={({ field }) => (
            <Switch
              label={card ? 'In credit' : 'Overdrawn'}
              description={card ? 'You paid more than you owed.' : 'The balance is below zero.'}
              checked={field.value}
              onChange={field.onChange}
            />
          )}
        />
      ) : null}
      <Controller
        control={control}
        name="openingDate"
        render={({ field, fieldState }) => (
          <TextField label="As of" type="date" required {...field} error={fieldState.error?.message} />
        )}
      />
      <Controller
        control={control}
        name="notes"
        render={({ field, fieldState }) => (
          <TextAreaField label="Notes" {...field} error={fieldState.error?.message} />
        )}
      />

      <div className="pb-safe fixed inset-x-0 bottom-0 z-[var(--z-sticky)] border-t border-rule bg-paper-2 wide:left-[var(--rail-w)]">
        <div className="mx-auto flex max-w-[var(--form-max)] gap-2 px-[var(--screen-pad)] py-3">
          <Button
            variant="secondary"
            className="flex-1"
            onClick={() => {
              if (formState.isDirty) setConfirmDiscard(true);
              else leave();
            }}
          >
            Cancel
          </Button>
          <Button type="submit" className="flex-1" loading={formState.isSubmitting} loadingLabel="Saving">
            {existing ? 'Save changes' : card ? 'Add card' : 'Add account'}
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={confirmDiscard}
        title="Discard changes?"
        confirmLabel="Discard"
        destructive
        onConfirm={() => {
          setConfirmDiscard(false);
          reset(defaults);
          leave();
        }}
        onCancel={() => {
          setConfirmDiscard(false);
        }}
      >
        What you entered will not be saved.
      </ConfirmDialog>
    </form>
  );
}
