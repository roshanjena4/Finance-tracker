import { ChevronRight, FileText, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Badge } from '@/components/common/Badge';
import { Banner } from '@/components/common/Banner';
import { ErrorState } from '@/components/common/ErrorState';
import { IconButton } from '@/components/common/IconButton';
import { BottomSheet, ConfirmDialog } from '@/components/common/Overlay';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { Card, cardClass } from '@/components/common/Surface';
import { CategoryGlyph } from '@/components/finance/CategoryGlyph';
import { TransferIcon } from '@/components/finance/transfer-icon';
import {
  CHARGE_LABEL,
  TYPE_LABEL,
  amountKindOf,
  deleteEffect,
  transactionTitle,
} from '@/components/finance/labels';
import { useScreenHeader, type HeaderMenuItem } from '@/components/layout/screen-chrome';
import { formatINR } from '@/domain/money/money';
import {
  ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENT_BYTES,
  isAttachmentMimeType,
} from '@/services/attachment-service';
import type { AttachmentRecord } from '@/services/transaction-service';
import { cn } from '@/utils/cn';
import { formatDate } from '@/utils/dates';
import { SplitPaymentSheet, type SplitPayment } from './SplitPaymentSheet';

function sizeLabel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${String(Math.max(1, Math.round(bytes / 1024)))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const pill =
  'inline-flex min-h-[var(--control-h-compact)] items-center rounded-pill bg-accent-tint px-4 text-sm font-semibold text-accent-text hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

/**
 * One transaction (owner's brief, December 2026): a hero card with the amount and what it was, a
 * details card that does not repeat the hero, the split with a Record payment action per person,
 * and receipts. Edit is the pencil; Record a refund, Duplicate and Delete are in the ⋮ menu.
 */
export function TransactionDetailScreen() {
  const { id } = useParams();
  const transactionId = Number(id);
  const { services, changed } = useFinance();
  const navigate = useNavigate();
  const showSnackbar = useSnackbar();
  const detail = useLoad(
    async (s) => ({
      detail: await s.transactions.get(transactionId),
      owed: await s.people.owed(),
      emiPlanId: await s.emi.planOfTransaction(transactionId),
    }),
    [transactionId],
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<{ record: AttachmentRecord; url: string } | null>(null);
  const [removeTarget, setRemoveTarget] = useState<AttachmentRecord | null>(null);
  const [settling, setSettling] = useState<SplitPayment | null>(null);

  useEffect(() => {
    return () => {
      if (viewing) URL.revokeObjectURL(viewing.url);
    };
  }, [viewing]);

  const record = detail.status === 'ready' ? detail.data.detail : null;
  const t = record?.transaction;
  const personal = record
    ? record.transaction.amount - record.participants.reduce((s, p) => s + p.amount, 0)
    : 0;
  const deleted = t?.status === 'deleted';
  const managedElsewhere = t?.type === 'investment' || t?.type === 'loan';
  const canEdit = Boolean(t) && !deleted && !managedElsewhere && t?.type !== 'settlement';
  const canRefund =
    Boolean(t) &&
    !deleted &&
    (t?.type === 'expense' || t?.type === 'shared_expense') &&
    (record?.refunded ?? 0) < personal;
  const canDelete = Boolean(t) && !deleted && !managedElsewhere;

  const action = useMemo(
    () =>
      t && canEdit
        ? {
            label: 'Edit transaction',
            icon: <Pencil className="size-6" aria-hidden="true" />,
            onSelect: () => {
              void navigate(`/transactions/${String(t.id)}/edit`);
            },
          }
        : undefined,
    [t, canEdit, navigate],
  );
  const menu = useMemo(() => {
    if (!t) return undefined;
    const items: HeaderMenuItem[] = [];
    if (canRefund)
      items.push({
        label: 'Record a refund',
        onSelect: () => {
          void navigate(`/transactions/new?refundOf=${String(t.id)}`);
        },
      });
    // A copy dated today, saved as a new entry; not for refunds, which belong to one expense.
    if (canEdit && t.type !== 'refund')
      items.push({
        label: 'Duplicate',
        onSelect: () => {
          void navigate(`/transactions/new?duplicate=${String(t.id)}`);
        },
      });
    if (canDelete)
      items.push({
        label: 'Delete',
        destructive: true,
        onSelect: () => {
          setConfirmDelete(true);
        },
      });
    return items.length > 0 ? items : undefined;
  }, [t, canEdit, canRefund, canDelete, navigate]);
  useScreenHeader({ action, menu });

  if (detail.status === 'loading') return <SkeletonRows count={4} label="Loading the transaction" />;
  if (detail.status === 'error')
    return (
      <ErrorState
        title="This transaction could not load"
        message="Your data is safe. Try again."
        onRetry={detail.retry}
      />
    );
  if (!record || !t)
    return <ErrorState title="This transaction no longer exists" message="It may have been deleted." />;

  const { participants, attachments, refunded } = record;
  const owedBy = new Map(detail.data.owed.map((o) => [o.personId, o.shared]));
  const title = transactionTitle(t);
  const accountLabel =
    t.type === 'transfer' || t.type === 'card_payment'
      ? 'From'
      : t.type === 'income' || t.type === 'refund' || t.type === 'cashback'
        ? 'Into'
        : 'Paid from';

  // The hero shows the title, amount, date and account; the details card shows only the rest.
  const rows: [string, string][] = [];
  if (t.investmentName) rows.push(['Investment', t.investmentName]);
  if (t.personName && !title.includes(t.personName)) rows.push(['From', t.personName]);
  if (t.toAccountName && !title.includes(t.toAccountName))
    rows.push([t.type === 'card_payment' ? 'Card' : 'To', t.toAccountName]);
  if (t.chargeKind && title !== CHARGE_LABEL[t.chargeKind]) rows.push(['Charge', CHARGE_LABEL[t.chargeKind]]);
  if (t.categoryName && title !== t.categoryName)
    rows.push([
      'Category',
      t.categoryParentName ? `${t.categoryParentName} › ${t.categoryName}` : t.categoryName,
    ]);
  if (t.paymentMethodName) rows.push(['Payment method', t.paymentMethodName]);
  if (t.merchant && title !== t.merchant) rows.push(['Merchant or payer', t.merchant]);
  if (t.description && title !== t.description) rows.push(['Description', t.description]);
  if (refunded > 0) rows.push(['Refunded so far', formatINR(refunded)]);

  return (
    <div className="grid gap-4 pb-8">
      <section aria-label="Transaction" className={cn(cardClass, 'grid gap-3 p-4')}>
        <div className="flex items-center gap-4">
          {t.type === 'transfer' || t.type === 'card_payment' ? (
            <CategoryGlyph icon={null} color={null} size="lg" override={TransferIcon} />
          ) : (
            <CategoryGlyph icon={t.categoryIcon} color={t.categoryColor} size="lg" />
          )}
          <div className="min-w-0">
            <h2 className="text-md font-medium break-words">{title}</h2>
            <p className="text-sm text-muted">
              {formatDate(t.date)}, {accountLabel.toLowerCase()} {t.accountName ?? 'the investment'}
            </p>
          </div>
        </div>
        <AmountText value={t.amount} kind={amountKindOf(t)} size="hero" />
        <div className="flex flex-wrap gap-2">
          <Badge tone="neutral">{TYPE_LABEL[t.type]}</Badge>
          {deleted ? (
            <Badge tone="error" icon={<Trash2 className="size-3.5" aria-hidden="true" />}>
              Deleted
            </Badge>
          ) : null}
        </div>
      </section>

      {deleted ? (
        <Banner tone="info">
          This transaction was deleted. It no longer counts in balances or reports; it is kept for your
          history.
        </Banner>
      ) : null}
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}

      {rows.length > 0 ? (
        <Card title="Details">
          <dl className="divide-y divide-rule">
            {rows.map(([term, value]) => (
              <div key={term} className="flex min-h-[var(--row-1)] items-center justify-between gap-4 py-2">
                <dt className="text-ink-2">{term}</dt>
                <dd className="text-right break-words">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
      ) : null}

      {participants.length > 0 ? (
        <Card title="Split">
          <ul className="divide-y divide-rule">
            <li className="flex min-h-[var(--row-1)] items-center justify-between gap-3">
              <span>Your share</span>
              <AmountText value={personal} kind="expense" />
            </li>
            {participants.map((p) => {
              const outstanding = owedBy.get(p.personId) ?? 0;
              return (
                <li
                  key={p.personId}
                  className="grid min-h-[var(--row-2)] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2"
                >
                  <span className="min-w-0">
                    <span className="block break-words">{p.name} owes you</span>
                    <AmountText value={p.amount} kind="owed" />
                  </span>
                  {outstanding > 0 && !deleted ? (
                    <button
                      type="button"
                      className={pill}
                      onClick={() => {
                        setSettling({
                          personId: p.personId,
                          name: p.name,
                          suggested: Math.min(p.amount, outstanding),
                          outstanding,
                          transactionTitle: title,
                        });
                      }}
                    >
                      Record payment
                    </button>
                  ) : outstanding <= 0 ? (
                    <Badge tone="income">Settled</Badge>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-muted">
            A payment lowers the total the person owes you from shared expenses; it is not tied to one
            expense.
          </p>
        </Card>
      ) : null}

      {t.notes ? (
        <Card title="Notes">
          <p className="whitespace-pre-wrap text-ink-2">{t.notes}</p>
        </Card>
      ) : null}

      <Card title="Receipts">
        {attachments.length > 0 ? (
          <ul className="divide-y divide-rule">
            {attachments.map((a) => (
              <li key={a.id} className="flex min-h-[var(--row-1)] items-center gap-2">
                <button
                  type="button"
                  className="flex min-h-[var(--touch)] min-w-0 flex-1 items-center gap-2 rounded-inner text-left hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus"
                  onClick={() => {
                    services.transactions
                      .readAttachment(a.id)
                      .then(({ data, record: r }) => {
                        setViewing({
                          record: r,
                          url: URL.createObjectURL(new Blob([data], { type: r.mimeType })),
                        });
                      })
                      .catch(() => {
                        setError('This receipt could not be opened. It may be damaged.');
                      });
                  }}
                >
                  <FileText className="size-5 shrink-0 text-muted" aria-hidden="true" />
                  <span className="truncate">
                    {a.mimeType === 'application/pdf' ? 'PDF' : 'Photo'}, {sizeLabel(a.byteSize)}
                  </span>
                </button>
                {!deleted ? (
                  <IconButton
                    label="Remove receipt"
                    onClick={() => {
                      setRemoveTarget(a);
                    }}
                  >
                    <Trash2 className="size-5" aria-hidden="true" />
                  </IconButton>
                ) : null}
              </li>
            ))}
          </ul>
        ) : deleted ? (
          <p className="text-sm text-muted">No receipts attached.</p>
        ) : null}
        {!deleted ? (
          <label className="flex min-h-[var(--row-1)] cursor-pointer items-center justify-center gap-2 rounded-inner border-2 border-dashed border-field-edge px-4 text-sm font-semibold text-accent-text focus-within:outline-2 focus-within:outline-focus hover:bg-paper-3">
            <Plus className="size-4" aria-hidden="true" />
            Attach photo or PDF
            <input
              type="file"
              accept={ATTACHMENT_MIME_TYPES.join(',')}
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) return;
                if (!isAttachmentMimeType(file.type) || file.size > MAX_ATTACHMENT_BYTES) {
                  setError('Only JPEG, PNG, WebP or PDF files up to 15 MB can be attached.');
                  return;
                }
                void file.arrayBuffer().then(async (buffer) => {
                  try {
                    await services.transactions.attach(t.id, new Uint8Array(buffer), file.type);
                    changed();
                    showSnackbar({ text: 'Receipt attached' });
                  } catch {
                    setError('The receipt could not be attached. Try again.');
                  }
                });
              }}
            />
          </label>
        ) : null}
      </Card>

      {!deleted && detail.data.emiPlanId !== null ? (
        <Link
          to={`/emi/${String(detail.data.emiPlanId)}`}
          className={cn(
            cardClass,
            'flex min-h-[var(--row-1)] items-center justify-between gap-3 px-4 font-medium hover:bg-paper-3',
          )}
        >
          Recorded by an EMI plan: open it to change or undo this
          <ChevronRight className="size-5 text-muted" aria-hidden="true" />
        </Link>
      ) : null}
      {!deleted && t.type === 'investment' && t.investmentId !== null ? (
        <Link
          to={
            t.investmentType === 'loan_given'
              ? `/lent/${String(t.investmentId)}`
              : `/investments/${String(t.investmentId)}`
          }
          className={cn(
            cardClass,
            'flex min-h-[var(--row-1)] items-center justify-between gap-3 px-4 font-medium hover:bg-paper-3',
          )}
        >
          Open the investment to change or delete this
          <ChevronRight className="size-5 text-muted" aria-hidden="true" />
        </Link>
      ) : null}
      {!deleted && t.type === 'loan' && t.loanId !== null ? (
        <Link
          to={`/loans/${String(t.loanId)}`}
          className={cn(
            cardClass,
            'flex min-h-[var(--row-1)] items-center justify-between gap-3 px-4 font-medium hover:bg-paper-3',
          )}
        >
          Open the loan to change or delete this
          <ChevronRight className="size-5 text-muted" aria-hidden="true" />
        </Link>
      ) : null}

      <ConfirmDialog
        open={confirmDelete}
        title="Delete this transaction?"
        confirmLabel="Delete transaction"
        destructive
        busy={busy}
        onCancel={() => {
          setConfirmDelete(false);
        }}
        onConfirm={() => {
          setBusy(true);
          (t.type === 'settlement'
            ? services.people.deleteSettlement(t.id)
            : services.transactions.delete(t.id)
          )
            .then(() => {
              changed();
              showSnackbar({ text: 'Transaction deleted' });
              void navigate(-1);
            })
            .catch((e: unknown) => {
              setError(
                e instanceof Error &&
                  (e.name === 'TransactionError' || e.name === 'PeopleError' || e.name === 'BalanceError')
                  ? e.message
                  : 'The transaction could not be deleted.',
              );
            })
            .finally(() => {
              setBusy(false);
              setConfirmDelete(false);
            });
        }}
      >
        {deleteEffect(t, formatINR)} It is removed from {formatDate(t.date)} in your reports and kept in the
        history.
      </ConfirmDialog>

      <ConfirmDialog
        open={removeTarget !== null}
        title="Remove this receipt?"
        confirmLabel="Remove receipt"
        destructive
        onCancel={() => {
          setRemoveTarget(null);
        }}
        onConfirm={() => {
          if (!removeTarget) return;
          services.transactions
            .removeAttachment(t.id, removeTarget.id)
            .then(() => {
              changed();
              showSnackbar({ text: 'Receipt removed' });
            })
            .catch(() => {
              setError('The receipt could not be removed.');
            })
            .finally(() => {
              setRemoveTarget(null);
            });
        }}
      >
        The encrypted file is deleted from this phone. This cannot be undone.
      </ConfirmDialog>

      <BottomSheet
        open={viewing !== null}
        title="Receipt"
        onClose={() => {
          setViewing(null);
        }}
      >
        {viewing ? (
          viewing.record.mimeType === 'application/pdf' ? (
            <p className="py-4 text-muted">
              This PDF is stored securely. PDF preview inside the app is not available yet.
            </p>
          ) : (
            <img src={viewing.url} alt="Receipt" className="mx-auto max-h-[70dvh] w-auto rounded-inner" />
          )
        ) : null}
      </BottomSheet>

      {settling ? (
        <SplitPaymentSheet
          payment={settling}
          onClose={() => {
            setSettling(null);
          }}
          onSaved={() => {
            setSettling(null);
            changed();
            showSnackbar({ text: 'Payment recorded' });
          }}
        />
      ) : null}
    </div>
  );
}
