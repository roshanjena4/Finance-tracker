import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronDown, Paperclip, Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { useBlocker, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { FormActionBar } from '@/components/layout/FormActionBar';
import { ErrorState } from '@/components/common/ErrorState';
import { IconButton } from '@/components/common/IconButton';
import { ConfirmDialog } from '@/components/common/Overlay';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { Switch } from '@/components/common/Switch';
import { CategoryGlyph } from '@/components/finance/CategoryGlyph';
import { CHARGE_LABEL } from '@/components/finance/labels';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { regroupRupees } from '@/components/forms/currency-input';
import { PickerField, type PickerOption } from '@/components/forms/PickerField';
import { TextAreaField } from '@/components/forms/TextAreaField';
import { TextField } from '@/components/forms/TextField';
import { formatINR, groupIndian, parseRupeesToPaise } from '@/domain/money/money';
import { accountKindsFor, methodFitsAccount, type TransactionInput } from '@/domain/transactions/types';
import type { TransactionRecord } from '@/services/transaction-service';
import {
  ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENT_BYTES,
  isAttachmentMimeType,
} from '@/services/attachment-service';
import type { TransactionDetail } from '@/services/transaction-service';
import { formatDate } from '@/utils/dates';
import { cn } from '@/utils/cn';
import { todayLocal } from '@/utils/dates';
import { transactionFormSchema, type FormType, type TransactionFormValues } from './transaction-form-schema';
import { PaymentMethodChips } from './PaymentMethodChips';
import { useReferenceData } from './use-reference-data';

const CHARGE_OPTIONS = (['annual_fee', 'interest', 'late_fee', 'gst', 'other'] as const).map((k) => ({
  value: k,
  label: CHARGE_LABEL[k],
}));

function paiseToText(paise: number): string {
  return `${groupIndian(String(Math.trunc(paise / 100)))}.${String(paise % 100).padStart(2, '0')}`;
}

function valuesFrom(detail: TransactionDetail): TransactionFormValues {
  const t = detail.transaction;
  // Investment events and settlements are edited from their own screens, never this form.
  const type: FormType =
    t.type === 'shared_expense' || t.type === 'investment' || t.type === 'settlement' || t.type === 'loan'
      ? 'expense'
      : t.type;
  return {
    type,
    amount: paiseToText(t.amount),
    date: t.date,
    accountId: t.accountId,
    toAccountId: t.toAccountId,
    categoryId: t.categoryId,
    paymentMethodId: t.paymentMethodId,
    description: t.description ?? '',
    merchant: t.merchant ?? '',
    notes: t.notes ?? '',
    chargeKind: t.chargeKind ?? 'other',
    shared: t.type === 'shared_expense',
    shares: detail.participants.map((p) => ({ personName: p.name, amount: paiseToText(p.amount) })),
  };
}

function blankValues(type: FormType): TransactionFormValues {
  return {
    type,
    amount: '',
    date: todayLocal(),
    accountId: null,
    toAccountId: null,
    categoryId: null,
    paymentMethodId: null,
    description: '',
    merchant: '',
    notes: '',
    chargeKind: 'other',
    shared: false,
    shares: [],
  };
}

function toInput(v: TransactionFormValues, refundOf: TransactionRecord | null): TransactionInput {
  const amount = parseRupeesToPaise(v.amount);
  if (!amount.ok || v.accountId === null || v.paymentMethodId === null)
    throw new Error('The form is not complete.');
  const base = {
    date: v.date,
    amount: amount.paise,
    accountId: v.accountId,
    paymentMethodId: v.paymentMethodId,
    description: v.description,
    merchant: v.merchant,
    notes: v.notes,
  };
  if (v.type === 'refund') {
    if (!refundOf) throw new Error('Missing the expense being refunded.');
    return { ...base, type: 'refund', refundOfId: refundOf.id };
  }
  if (v.type === 'transfer' || v.type === 'card_payment') {
    if (v.toAccountId === null) throw new Error('Missing destination.');
    return { ...base, type: v.type, toAccountId: v.toAccountId };
  }
  if (v.categoryId === null) throw new Error('Missing category.');
  if (v.type === 'card_charge')
    return { ...base, type: 'card_charge', categoryId: v.categoryId, chargeKind: v.chargeKind };
  if (v.type === 'expense' && v.shared) {
    return {
      ...base,
      type: 'shared_expense',
      categoryId: v.categoryId,
      shares: v.shares.map((s) => {
        const p = parseRupeesToPaise(s.amount);
        return { personName: s.personName.trim(), amount: p.ok ? p.paise : 0 };
      }),
    };
  }
  return { ...base, type: v.type, categoryId: v.categoryId };
}

/** Form values for a recurring entry under review: the rule's template on its due date. */
function valuesFromDraft(input: TransactionInput): TransactionFormValues {
  const blank = blankValues(isFormType(input.type) ? input.type : 'expense');
  return {
    ...blank,
    amount: paiseToText(input.amount),
    date: input.date,
    accountId: input.accountId,
    toAccountId: 'toAccountId' in input ? input.toAccountId : null,
    categoryId: 'categoryId' in input ? input.categoryId : null,
    paymentMethodId: input.paymentMethodId,
    description: input.description ?? '',
    merchant: input.merchant ?? '',
    notes: input.notes ?? '',
  };
}

function isFormType(value: string | null): value is FormType {
  return (
    value === 'expense' ||
    value === 'income' ||
    value === 'transfer' ||
    value === 'card_payment' ||
    value === 'card_charge' ||
    value === 'cashback'
  );
}

/** New, edit and refund (UI_DESIGN_GUIDELINES §20). */
export function TransactionFormScreen() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const editId = id ? Number(id) : null;
  const typeParam = params.get('type');
  const cardParam = params.get('card');
  const refundParam = params.get('refundOf');
  const pendingParam = params.get('pending');
  // ?duplicate=ID starts a new entry filled in from an existing one (Duplicate on its page).
  const duplicateParam = params.get('duplicate');
  const duplicateId = editId === null && duplicateParam ? Number(duplicateParam) : null;
  const pendingId = editId === null && pendingParam ? Number(pendingParam) : null;
  const reference = useReferenceData();
  const existing = useLoad(async (s) => (editId !== null ? s.transactions.get(editId) : null), [editId]);
  const duplicate = useLoad(
    async (s) => (duplicateId !== null ? s.transactions.get(duplicateId) : null),
    [duplicateId],
  );
  const pending = useLoad(
    async (s) => (pendingId !== null ? s.recurring.draft(pendingId).catch(() => null) : null),
    [pendingId],
  );

  if (
    reference.status === 'error' ||
    existing.status === 'error' ||
    pending.status === 'error' ||
    duplicate.status === 'error'
  ) {
    return (
      <ErrorState
        title="This form could not open"
        message="Your data is safe. Try again."
        onRetry={reference.retry}
      />
    );
  }
  if (
    reference.status === 'loading' ||
    existing.status === 'loading' ||
    pending.status === 'loading' ||
    duplicate.status === 'loading'
  ) {
    return <SkeletonRows count={4} label="Loading the form" />;
  }
  if (pendingId !== null && !pending.data) {
    return (
      <ErrorState
        title="This entry is no longer waiting"
        message="It may have been confirmed or skipped already."
      />
    );
  }
  if (editId !== null && !existing.data) {
    return <ErrorState title="This transaction no longer exists" message="It may have been deleted." />;
  }
  // A refund (new or being edited) also needs the expense it belongs to.
  const originalId = existing.data
    ? existing.data.transaction.refundOfId
    : refundParam
      ? Number(refundParam)
      : null;
  return (
    <WithOriginal originalId={originalId}>
      {(original) => (
        <TransactionForm
          reference={reference.data}
          existing={existing.data}
          refundOfDetail={original}
          duplicateOf={duplicate.data}
          initialType={isFormType(typeParam) ? typeParam : 'expense'}
          initialCardId={cardParam ? Number(cardParam) : null}
          pending={
            pending.data
              ? {
                  id: pending.data.pending.id,
                  name: pending.data.pending.rule.name,
                  input: pending.data.input,
                }
              : null
          }
        />
      )}
    </WithOriginal>
  );
}

function WithOriginal({
  originalId,
  children,
}: {
  originalId: number | null;
  children: (original: TransactionDetail | null) => ReactNode;
}) {
  const original = useLoad(
    async (s) => (originalId !== null ? s.transactions.get(originalId) : null),
    [originalId],
  );
  if (original.status === 'error')
    return (
      <ErrorState
        title="This form could not open"
        message="Your data is safe. Try again."
        onRetry={original.retry}
      />
    );
  if (original.status === 'loading') return <SkeletonRows count={4} label="Loading the form" />;
  if (originalId !== null && !original.data)
    return (
      <ErrorState title="The expense for this refund no longer exists" message="It may have been deleted." />
    );
  return <>{children(original.data)}</>;
}

type Reference = Extract<ReturnType<typeof useReferenceData>, { status: 'ready' }>['data'];

function TransactionForm({
  reference,
  existing,
  refundOfDetail,
  initialType,
  initialCardId,
  pending,
  duplicateOf,
}: {
  reference: Reference;
  existing: TransactionDetail | null;
  refundOfDetail: TransactionDetail | null;
  initialType: FormType;
  initialCardId: number | null;
  /** A recurring entry being edited before it is confirmed. */
  pending: { id: number; name: string; input: TransactionInput } | null;
  /** An entry to copy into a new one (dated today; saved as a new transaction). */
  duplicateOf: TransactionDetail | null;
}) {
  const refundOf: TransactionRecord | null = refundOfDetail?.transaction ?? null;
  const { services, changed } = useFinance();
  const navigate = useNavigate();
  const location = useLocation();
  const showSnackbar = useSnackbar();
  const [saveError, setSaveError] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(
    Boolean(existing?.transaction.notes ?? existing?.transaction.merchant),
  );
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const moreId = useId();
  // The action bar is drawn outside the form (in <body>), so the submit button names its form.
  const formId = useId();

  const editingRefund = existing?.transaction.type === 'refund';
  const refundMode = refundOf !== null;

  const defaults = useMemo<TransactionFormValues>(() => {
    if (existing) return valuesFrom(existing);
    if (pending) return valuesFromDraft(pending.input);
    if (duplicateOf) return { ...valuesFrom(duplicateOf), date: todayLocal() };
    if (refundOf) {
      return {
        ...blankValues('refund'),
        accountId: refundOf.accountId,
        paymentMethodId: refundOf.paymentMethodId,
        description:
          `Refund: ${refundOf.merchant ?? refundOf.description ?? refundOf.categoryName ?? ''}`.trim(),
      };
    }
    const blank = blankValues(initialType === 'refund' ? 'expense' : initialType);
    const card =
      initialCardId !== null
        ? reference.accounts.find((a) => a.id === initialCardId && a.kind === 'credit_card')
        : undefined;
    if (!card) return blank;
    // Opened from a card: pay it, or charge or credit it.
    if (initialType === 'card_payment') {
      return {
        ...blank,
        toAccountId: card.id,
        accountId: card.paymentSourceAccountId,
        ...(card.balance > 0 ? { amount: paiseToText(card.balance) } : {}),
      };
    }
    return { ...blank, accountId: card.id };
  }, [existing, pending, duplicateOf, refundOf, initialType, initialCardId, reference.accounts]);

  const form = useForm<TransactionFormValues>({
    resolver: zodResolver(transactionFormSchema),
    defaultValues: defaults,
    mode: 'onTouched',
  });
  const { control, handleSubmit, setValue, getValues, setFocus, formState } = form;
  const shares = useFieldArray({ control, name: 'shares' });
  const type = useWatch({ control, name: 'type' });
  const shared = useWatch({ control, name: 'shared' });
  const accountId = useWatch({ control, name: 'accountId' });
  const paymentMethodId = useWatch({ control, name: 'paymentMethodId' });

  const activeAccounts = reference.accounts.filter(
    (a) => a.isActive || a.id === accountId || a.id === existing?.transaction.toAccountId,
  );
  const accountById = new Map(reference.accounts.map((a) => [a.id, a]));
  const methodById = new Map(reference.methods.map((m) => [m.id, m]));
  const selectedAccount = accountId !== null ? accountById.get(accountId) : undefined;

  const describe = (a: (typeof activeAccounts)[number]) =>
    a.kind === 'credit_card'
      ? `Card, ${formatINR(a.balance)} owed`
      : a.kind === 'bank'
        ? `${a.bankName ?? ''}, balance ${formatINR(a.balance)}`
        : `Cash, balance ${formatINR(a.balance)}`;
  const optionsFor = (role: 'account' | 'to'): PickerOption<number>[] =>
    activeAccounts
      .filter((a) =>
        accountKindsFor(type === 'expense' && shared ? 'shared_expense' : type, role).includes(a.kind),
      )
      .map((a) => ({ value: a.id, label: a.name, detail: describe(a) }));
  const accountOptions = optionsFor('account');
  const toAccountOptions = optionsFor('to');
  const hasCards = reference.accounts.some((a) => a.kind === 'credit_card' && a.isActive);
  const methodOptions: PickerOption<number>[] = reference.methods
    .filter(
      (m) =>
        (m.isEnabled || m.id === existing?.transaction.paymentMethodId) &&
        (!selectedAccount || methodFitsAccount(m.kind, selectedAccount.kind)),
    )
    .map((m) => ({
      value: m.id,
      label: m.name,
      ...(m.defaultAccountId
        ? { detail: `Linked to ${accountById.get(m.defaultAccountId)?.name ?? 'an account'}` }
        : {}),
    }));
  const categoryKind = type === 'income' || type === 'cashback' ? 'income' : 'expense';
  const categoryOptions: PickerOption<number>[] = reference.categories
    .filter((c) => c.kind === categoryKind)
    .flatMap((c) => [c, ...c.children.map((child) => ({ ...child, indentParent: c.name }))])
    .filter((c) => c.isEnabled || c.id === existing?.transaction.categoryId)
    .map((c) => ({
      value: c.id,
      label: c.name,
      indent: c.parentId !== null,
      icon: <CategoryGlyph icon={c.icon} color={c.color} />,
    }));

  // A new entry starts on the account used last for this type, or the only account that fits.
  const isNewPlain = !existing && !pending && !refundOf;
  useEffect(() => {
    if (!isNewPlain || getValues('accountId') !== null) return;
    let live = true;
    const fits = accountOptions.map((o) => o.value);
    void services.transactions
      .list({ type }, 0)
      .catch(() => [])
      .then((rows) => {
        if (!live || getValues('accountId') !== null) return;
        const last = rows.find((r) => r.accountId !== null && fits.includes(r.accountId))?.accountId;
        const pick = last ?? (fits.length === 1 ? fits[0] : undefined);
        if (pick !== undefined) setValue('accountId', pick, { shouldValidate: false });
      });
    return () => {
      live = false;
    };
    // Re-run only when the type changes; accountOptions follows it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, isNewPlain]);

  // Keep the payment method valid for the chosen account.
  useEffect(() => {
    if (!selectedAccount) return;
    const method = paymentMethodId !== null ? methodById.get(paymentMethodId) : undefined;
    if (method && methodFitsAccount(method.kind, selectedAccount.kind)) return;
    const fallback = reference.methods.find(
      (m) => m.isEnabled && methodFitsAccount(m.kind, selectedAccount.kind),
    );
    if (fallback) setValue('paymentMethodId', fallback.id, { shouldDirty: false });
    // methodById is derived from reference.methods
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAccount, paymentMethodId, reference.methods, setValue]);

  const leave = () => {
    // 'default' means this screen was opened directly, with nothing in the app to go back to.
    if (location.key !== 'default') void navigate(-1);
    else void navigate('/transactions', { replace: true });
  };

  // A recurring entry under review is confirmed only after a second, explicit tap (owner's
  // decision, December 2026), including when the review was opened from a notification.
  const [confirming, setConfirming] = useState<TransactionFormValues | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Leaving with unsaved changes (the back arrow, Android back, any link) asks first. A save is
  // asynchronous, so by the time it navigates away it is "submitting" (or the confirm is busy),
  // which lets that navigation through.
  const blocker = useBlocker(formState.isDirty && !formState.isSubmitting && !confirmBusy);

  const save = async (values: TransactionFormValues) => {
    setSaveError(null);
    try {
      const input = toInput(values, refundOf);
      let savedId: number;
      if (existing) {
        await services.transactions.update(existing.transaction.id, input);
        savedId = existing.transaction.id;
      } else if (pending) {
        savedId = await services.recurring.confirm(pending.id, input);
      } else {
        savedId = await services.transactions.create(input);
      }
      let attachFailed = 0;
      for (const file of files) {
        try {
          await services.transactions.attach(savedId, new Uint8Array(await file.arrayBuffer()), file.type);
        } catch {
          attachFailed += 1;
        }
      }
      changed();
      showSnackbar({
        text:
          attachFailed > 0
            ? `Saved. ${String(attachFailed)} attachment could not be added.`
            : existing
              ? 'Transaction updated'
              : pending
                ? `${pending.name} confirmed`
                : 'Transaction saved',
        action: { label: 'View', onAction: () => void navigate(`/transactions/${String(savedId)}`) },
      });
      leave();
    } catch (error) {
      setSaveError(
        error instanceof Error && error.name.endsWith('Error') && error.message
          ? error.message
          : 'The transaction could not be saved. Try again.',
      );
    }
  };

  const onSubmit = handleSubmit(
    async (values) => {
      // Card bill payments move money between accounts: they are confirmed too.
      if (pending || (!existing && values.type === 'card_payment')) setConfirming(values);
      else await save(values);
    },
    (errors) => {
      const first = (
        ['amount', 'accountId', 'toAccountId', 'categoryId', 'paymentMethodId', 'date', 'shares'] as const
      ).find((k) => k in errors);
      if (first === 'amount' || first === 'date') setFocus(first);
    },
  );

  const onPickMethod = (id: number) => {
    setValue('paymentMethodId', id, { shouldDirty: true, shouldValidate: true });
    const method = methodById.get(id);
    if (method?.defaultAccountId && getValues('accountId') === null) {
      setValue('accountId', method.defaultAccountId, { shouldDirty: true, shouldValidate: true });
    }
  };

  const typeOptions: { value: FormType; label: string }[] = [
    { value: 'expense', label: 'Expense' },
    { value: 'income', label: 'Income' },
    { value: 'transfer', label: 'Transfer' },
    ...(hasCards || type === 'card_payment' ? [{ value: 'card_payment' as const, label: 'Card bill' }] : []),
  ];
  // Charges and cashback are opened from a card's page; they show a heading instead of tabs.
  const fixedHeading = type === 'card_charge' ? 'Card charge' : type === 'cashback' ? 'Cashback' : null;
  const refundable = refundOfDetail
    ? refundOfDetail.transaction.amount -
      refundOfDetail.participants.reduce((s, p) => s + p.amount, 0) -
      refundOfDetail.refunded +
      (existing?.transaction.type === 'refund' ? existing.transaction.amount : 0)
    : null;

  return (
    <form id={formId} noValidate onSubmit={(event) => void onSubmit(event)} className="grid gap-4">
      {pending ? (
        <Banner tone="warn">
          Reviewing {pending.name}. Change anything you need; saving records it and marks the entry confirmed.
        </Banner>
      ) : null}
      {refundMode ? (
        <Banner tone="info">
          Refund of{' '}
          {refundOfDetail
            ? (refundOfDetail.transaction.merchant ??
              refundOfDetail.transaction.description ??
              refundOfDetail.transaction.categoryName ??
              'an expense')
            : 'an expense'}
          {refundable !== null ? `. Up to ${formatINR(refundable)} can be refunded.` : '.'}
        </Banner>
      ) : fixedHeading ? (
        <h2 className="text-md">{fixedHeading}</h2>
      ) : (
        <Controller
          control={control}
          name="type"
          render={({ field }) => (
            <div
              role="tablist"
              aria-label="Transaction type"
              className="-mx-[var(--screen-pad)] flex gap-2 overflow-x-auto px-[var(--screen-pad)] [scrollbar-width:none]"
            >
              {(existing?.transaction.type === 'refund' ? [] : typeOptions).map((option) => {
                const selected = (field.value === 'refund' ? 'expense' : field.value) === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => {
                      if (selected) return;
                      field.onChange(option.value);
                      if (option.value !== 'expense') setValue('shared', false);
                      setValue('categoryId', null);
                      setValue('accountId', null);
                      setValue('toAccountId', null);
                    }}
                    className={cn(
                      'min-h-[var(--control-h-compact)] shrink-0 rounded-pill px-5 text-sm font-semibold transition-colors duration-[var(--dur-short)]',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                      !selected && 'bg-paper-3 text-ink-2 hover:bg-rule',
                      selected && option.value === 'expense' && 'bg-error-tint text-error',
                      selected &&
                        option.value === 'income' &&
                        'bg-[color-mix(in_oklab,var(--color-income)_16%,var(--color-paper-2))] text-income',
                      selected &&
                        option.value !== 'expense' &&
                        option.value !== 'income' &&
                        'bg-accent-tint text-accent-text',
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          )}
        />
      )}

      {saveError ? (
        <Banner tone="error" live>
          {saveError}
        </Banner>
      ) : null}

      <Controller
        control={control}
        name="amount"
        render={({ field, fieldState }) => (
          <div
            className={cn(
              'grid gap-1 border-b-2 pb-2 transition-colors duration-[var(--dur-short)]',
              type === 'expense' || type === 'card_charge'
                ? 'border-error'
                : type === 'income' || type === 'cashback' || type === 'refund'
                  ? 'border-income'
                  : 'border-accent',
            )}
          >
            <label htmlFor="amount" className="text-sm font-medium text-ink-2">
              {shared ? 'Total bill' : 'Amount'}{' '}
              <span className="text-error" aria-hidden="true">
                *
              </span>
            </label>
            <div className="flex items-baseline gap-1">
              <span className="font-display text-xl text-muted" aria-hidden="true">
                ₹
              </span>
              <input
                id="amount"
                ref={field.ref}
                name={field.name}
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                value={field.value}
                aria-invalid={fieldState.error ? true : undefined}
                aria-describedby="amount-message"
                onChange={(event) => {
                  field.onChange(event.target.value);
                }}
                onBlur={() => {
                  field.onChange(regroupRupees(field.value));
                  field.onBlur();
                }}
                className="num w-0 min-w-0 flex-1 bg-transparent font-display text-entry tracking-[var(--tracking-display)] outline-none placeholder:text-rule"
              />
            </div>
            <p
              id="amount-message"
              className={cn('min-h-[1lh] text-sm', fieldState.error ? 'text-error' : 'text-muted')}
            >
              {fieldState.error?.message}
            </p>
          </div>
        )}
      />

      {type === 'card_charge' ? (
        <Controller
          control={control}
          name="chargeKind"
          render={({ field }) => (
            <PickerField
              label="Kind of charge"
              required
              searchable={false}
              options={CHARGE_OPTIONS}
              value={field.value}
              onChange={(v) => {
                field.onChange(v);
              }}
            />
          )}
        />
      ) : null}

      {type !== 'transfer' && type !== 'refund' && type !== 'card_payment' ? (
        <Controller
          control={control}
          name="categoryId"
          render={({ field, fieldState }) => (
            <PickerField
              label="Category"
              required
              options={categoryOptions}
              value={field.value}
              onChange={(v) => {
                field.onChange(v);
              }}
              error={fieldState.error?.message}
            />
          )}
        />
      ) : null}

      <Controller
        control={control}
        name="accountId"
        render={({ field, fieldState }) => (
          <PickerField
            label={
              type === 'transfer'
                ? 'From account'
                : type === 'card_payment'
                  ? 'Pay from'
                  : type === 'card_charge' || type === 'cashback'
                    ? 'Card'
                    : type === 'income' || type === 'refund'
                      ? 'Into account'
                      : 'Paid from'
            }
            required
            options={accountOptions}
            value={field.value}
            onChange={(v) => {
              field.onChange(v);
            }}
            error={fieldState.error?.message}
          />
        )}
      />

      {type === 'transfer' || type === 'card_payment' ? (
        <Controller
          control={control}
          name="toAccountId"
          render={({ field, fieldState }) => (
            <PickerField
              label={type === 'card_payment' ? 'Card' : 'To account'}
              required
              options={toAccountOptions.filter((o) => o.value !== accountId)}
              value={field.value}
              onChange={(v) => {
                field.onChange(v);
              }}
              error={fieldState.error?.message}
            />
          )}
        />
      ) : null}

      <Controller
        control={control}
        name="paymentMethodId"
        render={({ fieldState }) => (
          <PaymentMethodChips
            methods={methodOptions.map((o) => ({
              id: o.value,
              name: o.label,
              kind: methodById.get(o.value)?.kind ?? 'other',
              detail: o.detail,
            }))}
            accountKind={selectedAccount?.kind ?? null}
            value={paymentMethodId}
            onChange={onPickMethod}
            error={fieldState.error?.message}
          />
        )}
      />

      <Controller
        control={control}
        name="date"
        render={({ field, fieldState }) => (
          <TextField
            label="Date"
            required
            type="date"
            max="9999-12-31"
            ref={field.ref}
            name={field.name}
            value={field.value}
            onChange={(event) => {
              field.onChange(event.target.value);
            }}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
          />
        )}
      />

      {type === 'expense' && !editingRefund ? (
        <div className="grid gap-3 rounded-inner bg-paper-3 p-4">
          <Controller
            control={control}
            name="shared"
            render={({ field }) => (
              <Switch
                label="Split with others"
                description="Track what others owe you. The full amount still leaves your account."
                checked={field.value}
                onChange={(on) => {
                  field.onChange(on);
                  if (on && getValues('shares').length === 0) shares.append({ personName: '', amount: '' });
                }}
              />
            )}
          />
          {shared ? (
            <div className="grid gap-2">
              {shares.fields.map((share, index) => (
                <div
                  key={share.id}
                  className="grid grid-cols-[minmax(0,1fr)_minmax(0,9rem)_auto] items-start gap-2"
                >
                  <Controller
                    control={control}
                    name={`shares.${index}.personName`}
                    render={({ field, fieldState }) => (
                      <TextField
                        label="Name"
                        required
                        autoComplete="off"
                        {...field}
                        error={fieldState.error?.message}
                      />
                    )}
                  />
                  <Controller
                    control={control}
                    name={`shares.${index}.amount`}
                    render={({ field, fieldState }) => (
                      <CurrencyField
                        label="Their share"
                        required
                        ref={field.ref}
                        name={field.name}
                        value={field.value}
                        onValueChange={(text) => {
                          field.onChange(text);
                        }}
                        onBlur={field.onBlur}
                        error={fieldState.error?.message}
                      />
                    )}
                  />
                  <IconButton
                    label={`Remove ${getValues(`shares.${index}.personName`) || 'this person'}`}
                    className="mt-6"
                    onClick={() => {
                      shares.remove(index);
                    }}
                  >
                    <Trash2 className="size-5" aria-hidden="true" />
                  </IconButton>
                </div>
              ))}
              {formState.errors.shares?.message ? (
                <p className="text-sm text-error">{formState.errors.shares.message}</p>
              ) : null}
              {formState.errors.shares?.root?.message ? (
                <p className="text-sm text-error">{formState.errors.shares.root.message}</p>
              ) : null}
              <Button
                variant="text"
                size="compact"
                className="justify-self-start"
                icon={<Plus className="size-4" aria-hidden="true" />}
                onClick={() => {
                  shares.append({ personName: '', amount: '' });
                }}
              >
                Add person
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      <button
        type="button"
        aria-expanded={moreOpen}
        aria-controls={moreId}
        onClick={() => {
          setMoreOpen((o) => !o);
        }}
        className="flex min-h-[var(--touch)] items-center justify-between rounded-inner text-left font-medium focus-visible:outline-2 focus-visible:outline-focus"
      >
        More details
        <ChevronDown
          className={cn(
            'size-5 text-muted transition-transform duration-[var(--dur-short)]',
            moreOpen && 'rotate-180',
          )}
          aria-hidden="true"
        />
      </button>
      <div id={moreId} hidden={!moreOpen} className="grid gap-2">
        <Controller
          control={control}
          name="description"
          render={({ field, fieldState }) => (
            <TextField label="Description" autoComplete="off" {...field} error={fieldState.error?.message} />
          )}
        />
        {type !== 'transfer' && type !== 'card_payment' ? (
          <Controller
            control={control}
            name="merchant"
            render={({ field, fieldState }) => (
              <TextField
                label="Merchant or payer"
                autoComplete="off"
                {...field}
                error={fieldState.error?.message}
              />
            )}
          />
        ) : null}
        <Controller
          control={control}
          name="notes"
          render={({ field, fieldState }) => (
            <TextAreaField label="Notes" {...field} error={fieldState.error?.message} />
          )}
        />
        {!existing ? (
          <div className="grid gap-2">
            <span className="text-sm font-medium text-ink-2">Receipts</span>
            <label className="inline-flex min-h-[var(--control-h-compact)] cursor-pointer items-center gap-2 justify-self-start rounded-pill bg-paper-3 px-4 text-sm font-semibold focus-within:outline-2 focus-within:outline-focus hover:bg-rule">
              <Paperclip className="size-4" aria-hidden="true" />
              Attach a photo or PDF
              <input
                type="file"
                accept={ATTACHMENT_MIME_TYPES.join(',')}
                multiple
                className="sr-only"
                onChange={(event) => {
                  const chosen = Array.from(event.target.files ?? []);
                  const rejected = chosen.filter(
                    (f) => !isAttachmentMimeType(f.type) || f.size > MAX_ATTACHMENT_BYTES,
                  );
                  setFileError(
                    rejected.length > 0
                      ? 'Only JPEG, PNG, WebP or PDF files up to 15 MB can be attached.'
                      : null,
                  );
                  setFiles((current) => [...current, ...chosen.filter((f) => !rejected.includes(f))]);
                  event.target.value = '';
                }}
              />
            </label>
            {fileError ? <p className="text-sm text-error">{fileError}</p> : null}
            {files.length > 0 ? (
              <ul className="grid gap-1 text-sm">
                {files.map((file, i) => (
                  <li key={`${file.name}-${String(i)}`} className="flex items-center justify-between gap-2">
                    <span className="truncate">{file.name}</span>
                    <IconButton
                      label={`Remove ${file.name}`}
                      onClick={() => {
                        setFiles((current) => current.filter((_, j) => j !== i));
                      }}
                    >
                      <Trash2 className="size-5" aria-hidden="true" />
                    </IconButton>
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="text-sm text-muted">Stored encrypted on this phone.</p>
          </div>
        ) : (
          <p className="text-sm text-muted">Add or remove receipts from the transaction’s page.</p>
        )}
      </div>

      <FormActionBar>
        <Button type="submit" form={formId} loading={formState.isSubmitting} loadingLabel="Saving">
          {existing
            ? 'Save changes'
            : pending
              ? 'Confirm'
              : type === 'expense'
                ? 'Save expense'
                : type === 'income'
                  ? 'Save income'
                  : type === 'transfer'
                    ? 'Save transfer'
                    : 'Save'}
        </Button>
      </FormActionBar>

      {pending || type === 'card_payment' ? (
        <ConfirmDialog
          open={confirming !== null}
          title={pending ? `Confirm ${pending.name}?` : 'Pay this card bill?'}
          confirmLabel={pending ? 'Confirm entry' : 'Pay bill'}
          busy={confirmBusy}
          onCancel={() => {
            setConfirming(null);
          }}
          onConfirm={() => {
            const values = confirming;
            if (!values || confirmBusy) return;
            setConfirmBusy(true);
            void save(values).finally(() => {
              setConfirmBusy(false);
              setConfirming(null);
            });
          }}
        >
          {(() => {
            const parsed = confirming ? parseRupeesToPaise(confirming.amount) : null;
            const amount = parsed?.ok ? formatINR(parsed.paise) : 'the amount entered';
            return `${amount} on ${confirming ? formatDate(confirming.date) : ''} will be recorded and counted in your balances.`;
          })()}
        </ConfirmDialog>
      ) : null}
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Discard changes?"
        confirmLabel="Discard"
        destructive
        onConfirm={() => {
          if (blocker.state === 'blocked') blocker.proceed();
        }}
        onCancel={() => {
          if (blocker.state === 'blocked') blocker.reset();
        }}
      >
        What you entered will not be saved.
      </ConfirmDialog>
    </form>
  );
}
