import { FileText, Paperclip, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Badge } from '@/components/common/Badge';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { ErrorState } from '@/components/common/ErrorState';
import { IconButton } from '@/components/common/IconButton';
import { BottomSheet, ConfirmDialog } from '@/components/common/Overlay';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { CategoryGlyph } from '@/components/finance/CategoryGlyph';
import { TransferIcon } from '@/components/finance/transfer-icon';
import {
  CHARGE_LABEL,
  TYPE_LABEL,
  amountKindOf,
  deleteEffect,
  transactionTitle,
} from '@/components/finance/labels';
import { formatINR } from '@/domain/money/money';
import type { AttachmentRecord } from '@/services/transaction-service';
import {
  ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENT_BYTES,
  isAttachmentMimeType,
} from '@/services/attachment-service';
import { formatDate } from '@/utils/dates';

function sizeLabel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${String(Math.max(1, Math.round(bytes / 1024)))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function TransactionDetailScreen() {
  const { id } = useParams();
  const transactionId = Number(id);
  const { services, changed } = useFinance();
  const navigate = useNavigate();
  const showSnackbar = useSnackbar();
  const detail = useLoad((s) => s.transactions.get(transactionId), [transactionId]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<{ record: AttachmentRecord; url: string } | null>(null);
  const [removeTarget, setRemoveTarget] = useState<AttachmentRecord | null>(null);

  useEffect(() => {
    return () => {
      if (viewing) URL.revokeObjectURL(viewing.url);
    };
  }, [viewing]);

  if (detail.status === 'loading') return <SkeletonRows count={4} label="Loading the transaction" />;
  if (detail.status === 'error')
    return (
      <ErrorState
        title="This transaction could not load"
        message="Your data is safe. Try again."
        onRetry={detail.retry}
      />
    );
  if (!detail.data)
    return <ErrorState title="This transaction no longer exists" message="It may have been deleted." />;

  const { transaction: t, participants, attachments, refunded } = detail.data;
  const deleted = t.status === 'deleted';
  const isExpense = t.type === 'expense' || t.type === 'shared_expense';
  const personal = t.amount - participants.reduce((s, p) => s + p.amount, 0);

  const rows: [string, string][] = [
    ['Date', formatDate(t.date)],
    [
      t.type === 'transfer' || t.type === 'card_payment'
        ? 'From'
        : t.type === 'income' || t.type === 'refund' || t.type === 'cashback'
          ? 'Into'
          : 'Paid from',
      t.accountName ?? 'No account (inside the investment)',
    ],
  ];
  if (t.investmentName) rows.push(['Investment', t.investmentName]);
  if (t.personName) rows.push(['From', t.personName]);
  if (t.toAccountName) rows.push([t.type === 'card_payment' ? 'Card' : 'To', t.toAccountName]);
  if (t.chargeKind) rows.push(['Charge', CHARGE_LABEL[t.chargeKind]]);
  if (t.categoryName)
    rows.push([
      'Category',
      t.categoryParentName ? `${t.categoryParentName} › ${t.categoryName}` : t.categoryName,
    ]);
  if (t.paymentMethodName) rows.push(['Payment method', t.paymentMethodName]);
  if (t.merchant) rows.push(['Merchant or payer', t.merchant]);
  if (t.description) rows.push(['Description', t.description]);
  if (refunded > 0) rows.push(['Refunded so far', formatINR(refunded)]);

  return (
    <div className="grid gap-6 pb-8">
      <header className="flex items-center gap-4 pt-2">
        {t.type === 'transfer' || t.type === 'card_payment' ? (
          <CategoryGlyph icon={null} color={null} size="lg" override={TransferIcon} />
        ) : (
          <CategoryGlyph icon={t.categoryIcon} color={t.categoryColor} size="lg" />
        )}
        <div className="min-w-0">
          <p className="truncate text-sm text-muted">{transactionTitle(t)}</p>
          <AmountText value={t.amount} kind={amountKindOf(t)} size="figure" />
          <div className="mt-2 flex flex-wrap gap-2">
            <Badge tone="neutral">{TYPE_LABEL[t.type]}</Badge>
            {deleted ? (
              <Badge tone="error" icon={<Trash2 className="size-3.5" aria-hidden="true" />}>
                Deleted
              </Badge>
            ) : null}
          </div>
        </div>
      </header>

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

      <dl className="divide-y divide-rule">
        {rows.map(([term, value]) => (
          <div key={term} className="flex min-h-[var(--row-1)] items-center justify-between gap-4 py-2">
            <dt className="text-ink-2">{term}</dt>
            <dd className="text-right">{value}</dd>
          </div>
        ))}
      </dl>

      {participants.length > 0 ? (
        <section aria-labelledby="split-heading" className="grid gap-2">
          <h2 id="split-heading" className="text-md">
            Split
          </h2>
          <ul className="divide-y divide-rule">
            <li className="flex min-h-[var(--row-1)] items-center justify-between">
              <span>Your share</span>
              <AmountText value={personal} kind="expense" />
            </li>
            {participants.map((p) => (
              <li key={p.personId} className="flex min-h-[var(--row-1)] items-center justify-between">
                <span>{p.name} owes you</span>
                <AmountText value={p.amount} kind="owed" />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {t.notes ? (
        <section aria-labelledby="notes-heading" className="grid gap-1">
          <h2 id="notes-heading" className="text-md">
            Notes
          </h2>
          <p className="whitespace-pre-wrap text-ink-2">{t.notes}</p>
        </section>
      ) : null}

      <section aria-labelledby="receipts-heading" className="grid gap-2">
        <h2 id="receipts-heading" className="text-md">
          Receipts
        </h2>
        {attachments.length === 0 ? <p className="text-sm text-muted">No receipts attached.</p> : null}
        <ul className="divide-y divide-rule">
          {attachments.map((a) => (
            <li key={a.id} className="flex min-h-[var(--row-1)] items-center gap-2">
              <button
                type="button"
                className="flex min-h-[var(--touch)] min-w-0 flex-1 items-center gap-2 rounded-inner text-left hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus"
                onClick={() => {
                  services.transactions
                    .readAttachment(a.id)
                    .then(({ data, record }) => {
                      setViewing({
                        record,
                        url: URL.createObjectURL(new Blob([data], { type: record.mimeType })),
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
        {!deleted ? (
          <label className="inline-flex min-h-[var(--control-h-compact)] cursor-pointer items-center gap-2 justify-self-start rounded-pill bg-paper-3 px-4 text-sm font-semibold focus-within:outline-2 focus-within:outline-focus hover:bg-rule">
            <Paperclip className="size-4" aria-hidden="true" />
            Attach a photo or PDF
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
      </section>

      {!deleted && t.type === 'investment' && t.investmentId !== null ? (
        <Link
          to={`/investments/${String(t.investmentId)}`}
          className="inline-flex min-h-[var(--control-h)] items-center justify-center gap-2 rounded-pill bg-paper-3 px-6 font-semibold hover:bg-rule focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Open the investment to change or delete this
        </Link>
      ) : null}
      {!deleted && t.type === 'loan' && t.loanId !== null ? (
        <Link
          to={`/loans/${String(t.loanId)}`}
          className="inline-flex min-h-[var(--control-h)] items-center justify-center gap-2 rounded-pill bg-paper-3 px-6 font-semibold hover:bg-rule focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Open the loan to change or delete this
        </Link>
      ) : null}
      {!deleted && t.type !== 'investment' && t.type !== 'loan' ? (
        <div className="grid gap-2">
          {t.type !== 'settlement' ? (
            <Link
              to={`/transactions/${String(t.id)}/edit`}
              className="inline-flex min-h-[var(--control-h)] items-center justify-center gap-2 rounded-pill bg-paper-3 px-6 font-semibold hover:bg-rule focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <Pencil className="size-4" aria-hidden="true" />
              Edit
            </Link>
          ) : null}
          {isExpense && refunded < personal ? (
            <Link
              to={`/transactions/new?refundOf=${String(t.id)}`}
              className="inline-flex min-h-[var(--control-h)] items-center justify-center gap-2 rounded-pill bg-paper-3 px-6 font-semibold hover:bg-rule focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              Record a refund
            </Link>
          ) : null}
          <Button
            variant="danger"
            icon={<Trash2 className="size-4" aria-hidden="true" />}
            onClick={() => {
              setConfirmDelete(true);
            }}
          >
            Delete
          </Button>
        </div>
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
                e instanceof Error && (e.name === 'TransactionError' || e.name === 'PeopleError')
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
    </div>
  );
}
