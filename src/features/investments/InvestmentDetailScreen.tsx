import { FileText, Paperclip, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { EditDetailsSheet } from './EditDetailsSheet';
import { Link, Navigate, useParams } from 'react-router';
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
import { INVESTMENT_TYPE_LABEL, actionLabel, actionVerb } from '@/components/finance/labels';
import { TextField } from '@/components/forms/TextField';
import {
  ACTIONS_BY_TYPE,
  PRICE_SCALE,
  formatUnits,
  isMarketValued,
  parsePrice,
} from '@/domain/investments/types';
import { formatINR } from '@/domain/money/money';
import {
  ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENT_BYTES,
  isAttachmentMimeType,
} from '@/services/attachment-service';
import type { TransactionRecord } from '@/services/transaction-service';
import { formatDate, todayLocal } from '@/utils/dates';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[var(--row-1)] items-center justify-between gap-4 py-2">
      <dt className="text-ink-2">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

const priceText = (e4: number) =>
  `₹${(e4 / PRICE_SCALE).toLocaleString('en-IN', { maximumFractionDigits: 4 })}`;

export function InvestmentDetailScreen() {
  const { id } = useParams();
  const investmentId = Number(id);
  const { services, changed } = useFinance();
  const showSnackbar = useSnackbar();
  const data = useLoad(
    async (s) => ({
      holding: await s.investments.holding(investmentId),
      events: await s.investments.events(investmentId),
      valuations: await s.investments.valuations(investmentId),
      attachments: await s.investments.attachments(investmentId),
    }),
    [investmentId],
  );
  const [pricing, setPricing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState<TransactionRecord | null>(null);
  const [removingFile, setRemovingFile] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (data.status === 'loading') return <SkeletonRows count={5} label="Loading the investment" />;
  if (data.status === 'error')
    return (
      <ErrorState
        title="This investment could not load"
        message="Your data is safe. Try again."
        onRetry={data.retry}
      />
    );
  const { holding: h, events, valuations, attachments } = data.data;
  const inv = h.investment;
  // Loans given have their own page under Wealth › Lent (December 2026).
  if (inv.type === 'loan_given') return <Navigate to={`/lent/${String(inv.id)}`} replace />;
  const market = isMarketValued(inv.type);
  const actions = inv.status === 'active' ? ACTIONS_BY_TYPE[inv.type] : [];

  return (
    <div className="grid gap-6 pb-8">
      <header className="grid gap-1 pt-2">
        <p className="text-sm text-muted">
          {INVESTMENT_TYPE_LABEL[inv.type]}
          {inv.institution ? `, ${inv.institution}` : ''}
          {inv.personName ? `, ${inv.personName}` : ''}
        </p>
        <h2 className="text-lg">{inv.name}</h2>
        <AmountText value={h.value} kind="investment" size="figure" />
        <div className="flex gap-2">
          {inv.status === 'closed' ? (
            <Badge tone="neutral">Closed {inv.closedOn ? formatDate(inv.closedOn) : ''}</Badge>
          ) : null}
        </div>
      </header>

      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}

      <dl className="divide-y divide-rule">
        <Row label="Cost of what you hold">
          <AmountText value={h.book} />
        </Row>
        {market ? (
          <>
            <Row label="Units">{formatUnits(h.unitsMilli)}</Row>
            <Row label="Latest price">
              {h.latestPrice
                ? `${priceText(h.latestPrice.priceE4)} on ${formatDate(h.latestPrice.date)}`
                : 'Not entered yet'}
            </Row>
            <Row label="Unrealised gain or loss">
              <AmountText value={h.unrealized} kind={h.unrealized >= 0 ? 'income' : 'expense'} />
            </Row>
          </>
        ) : null}
        {h.realized !== 0 ? (
          <Row label="Realised gain or loss">
            <AmountText value={h.realized} kind={h.realized >= 0 ? 'income' : 'expense'} />
          </Row>
        ) : null}
        {h.income > 0 ? (
          <Row label="Interest and dividends">
            <AmountText value={h.income} kind="income" />
          </Row>
        ) : null}
        {inv.type === 'physical_metal' ? (
          <>
            <Row label="Metal">{`${inv.metal === 'gold' ? 'Gold' : 'Silver'}, ${inv.purity ?? ''}`}</Row>
            <Row label="Weight">{`${String((inv.weightMg ?? 0) / 1000)} g`}</Row>
            {inv.ratePerGramPaise !== null ? (
              <Row label="Rate per gram">{formatINR(inv.ratePerGramPaise)}</Row>
            ) : null}
            {inv.makingChargesPaise !== null ? (
              <Row label="Making charges">{formatINR(inv.makingChargesPaise)}</Row>
            ) : null}
            {inv.gstPaise !== null ? <Row label="GST">{formatINR(inv.gstPaise)}</Row> : null}
          </>
        ) : null}
        {inv.interestRateBps !== null ? (
          <Row label="Interest a year">{`${String(inv.interestRateBps / 100)}%`}</Row>
        ) : null}
        {inv.installmentPaise !== null ? (
          <Row label="Monthly instalment">{formatINR(inv.installmentPaise)}</Row>
        ) : null}
        {inv.maturityDate ? <Row label="Matures">{formatDate(inv.maturityDate)}</Row> : null}
        {inv.maturityAmountPaise !== null ? (
          <Row label="Maturity amount">{formatINR(inv.maturityAmountPaise)}</Row>
        ) : null}
        {inv.expectedRepaymentDate ? (
          <Row label="Expected back by">{formatDate(inv.expectedRepaymentDate)}</Row>
        ) : null}
      </dl>
      {inv.type === 'physical_metal' || inv.type === 'other_asset' ? (
        <p className="text-sm text-muted">Counted at what you paid, not at today’s market price.</p>
      ) : null}
      {inv.notes ? <p className="whitespace-pre-wrap text-ink-2">{inv.notes}</p> : null}

      <div className="flex flex-wrap gap-2">
        {actions.map((a) => (
          <Link
            key={a}
            to={`/investments/${String(inv.id)}/event?action=${a}`}
            className="inline-flex min-h-[var(--control-h-compact)] items-center rounded-pill bg-paper-3 px-4 text-sm font-semibold hover:bg-rule focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {actionVerb(a, inv.type)}
          </Link>
        ))}
        {market && inv.status === 'active' ? (
          <Button
            variant="secondary"
            size="compact"
            onClick={() => {
              setPricing(true);
            }}
          >
            Update price
          </Button>
        ) : null}
        <Button
          variant="secondary"
          size="compact"
          onClick={() => {
            setEditing(true);
          }}
        >
          Edit details
        </Button>
      </div>

      <section aria-labelledby="events-heading" className="grid gap-1">
        <h2 id="events-heading" className="text-md">
          History
        </h2>
        <ul className="divide-y divide-rule">
          {events.map((e) => (
            <li key={e.id} className="flex min-h-[var(--row-2)] items-center gap-2 py-2">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">
                  {e.investmentAction ? actionLabel(e.investmentAction, inv.type) : 'Event'}
                </span>
                <span className="block truncate text-sm text-muted">
                  {formatDate(e.date)}
                  {e.accountName ? `, ${e.accountName}` : ''}
                  {e.unitsMilli !== null ? `, ${formatUnits(e.unitsMilli)} units` : ''}
                  {e.realizedGain !== null
                    ? `, ${e.realizedGain >= 0 ? 'profit' : 'loss'} ${formatINR(Math.abs(e.realizedGain))}`
                    : ''}
                </span>
              </span>
              <AmountText
                value={e.amount}
                kind={e.investmentAction === 'charge' ? 'expense' : 'investment'}
              />
              <IconButton
                label="Delete this event"
                onClick={() => {
                  setDeleting(e);
                }}
              >
                <Trash2 className="size-5" aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ul>
      </section>

      {market && valuations.length > 0 ? (
        <section aria-labelledby="prices-heading" className="grid gap-1">
          <h2 id="prices-heading" className="text-md">
            Prices you entered
          </h2>
          <ul className="divide-y divide-rule text-sm">
            {valuations.slice(0, 10).map((v) => (
              <li key={v.date} className="flex min-h-[var(--row-1)] items-center justify-between">
                <span>{formatDate(v.date)}</span>
                <span className="num">{priceText(v.priceE4)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="docs-heading" className="grid gap-2">
        <h2 id="docs-heading" className="text-md">
          {inv.type === 'physical_metal' ? 'Bills' : 'Documents'}
        </h2>
        {attachments.length === 0 ? <p className="text-sm text-muted">Nothing attached.</p> : null}
        <ul className="divide-y divide-rule text-sm">
          {attachments.map((a) => (
            <li key={a.id} className="flex min-h-[var(--row-1)] items-center gap-2">
              <FileText className="size-5 text-muted" aria-hidden="true" />
              <span className="flex-1">
                {a.mimeType === 'application/pdf' ? 'PDF' : 'Photo'}, {formatDate(a.createdAt.slice(0, 10))}
              </span>
              <IconButton
                label={`Remove the ${a.mimeType === 'application/pdf' ? 'PDF' : 'photo'} from ${formatDate(a.createdAt.slice(0, 10))}`}
                onClick={() => {
                  setRemovingFile(a.id);
                }}
              >
                <Trash2 className="size-5" aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ul>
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
                  await services.investments.attach(inv.id, new Uint8Array(buffer), file.type);
                  changed();
                  showSnackbar({ text: 'Attached' });
                } catch {
                  setError('It could not be attached. Try again.');
                }
              });
            }}
          />
        </label>
      </section>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete this event?"
        confirmLabel="Delete event"
        destructive
        busy={busy}
        onCancel={() => {
          setDeleting(null);
        }}
        onConfirm={() => {
          if (!deleting) return;
          setBusy(true);
          services.investments
            .deleteEvent(deleting.id)
            .then(() => {
              changed();
              showSnackbar({ text: 'Event deleted' });
            })
            .catch((e: unknown) => {
              setError(
                e instanceof Error && (e.name === 'InvestmentError' || e.name === 'BalanceError')
                  ? e.message
                  : 'It could not be deleted.',
              );
            })
            .finally(() => {
              setBusy(false);
              setDeleting(null);
            });
        }}
      >
        {deleting
          ? `${actionLabel(deleting.investmentAction ?? 'buy', inv.type)} of ${formatINR(deleting.amount)} on ${formatDate(deleting.date)} is reversed on that date, and kept in the history.`
          : ''}
      </ConfirmDialog>

      {editing ? (
        <EditDetailsSheet
          investment={inv}
          onClose={() => {
            setEditing(false);
          }}
          onSaved={() => {
            setEditing(false);
            changed();
            showSnackbar({ text: 'Details saved' });
          }}
        />
      ) : null}
      {pricing ? (
        <PriceSheet
          investmentId={inv.id}
          onClose={() => {
            setPricing(false);
          }}
          onSaved={() => {
            setPricing(false);
            changed();
            showSnackbar({ text: 'Price saved' });
          }}
        />
      ) : null}
      <ConfirmDialog
        open={removingFile !== null}
        title="Remove this attachment?"
        confirmLabel="Remove attachment"
        destructive
        onCancel={() => {
          setRemovingFile(null);
        }}
        onConfirm={() => {
          if (removingFile === null) return;
          services.investments
            .removeAttachment(inv.id, removingFile)
            .then(changed)
            .catch(() => {
              setError('The attachment could not be removed. Try again.');
            })
            .finally(() => {
              setRemovingFile(null);
            });
        }}
      >
        The file is deleted from this phone. This cannot be undone.
      </ConfirmDialog>
    </div>
  );
}

function PriceSheet({
  investmentId,
  onClose,
  onSaved,
}: {
  investmentId: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { services } = useFinance();
  const [price, setPrice] = useState('');
  const [date, setDate] = useState(todayLocal());
  const [error, setError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  return (
    <BottomSheet open title="Today’s price" onClose={onClose}>
      <div className="grid gap-1">
        <TextField
          label="Price per unit (₹)"
          required
          inputMode="decimal"
          value={price}
          error={error}
          onChange={(e) => {
            setPrice(e.target.value);
            setError(undefined);
          }}
          help="Up to four decimals, for example a fund’s NAV."
        />
        <TextField
          label="Date"
          type="date"
          required
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
          }}
        />
        <Button
          loading={busy}
          loadingLabel="Saving"
          onClick={() => {
            const e4 = parsePrice(price);
            if (e4 === null) {
              setError('Enter the price, for example 1250.50.');
              return;
            }
            setBusy(true);
            services.investments
              .updatePrice(investmentId, date, e4)
              .then(onSaved)
              .catch(() => {
                setError('The price could not be saved.');
                setBusy(false);
              });
          }}
        >
          Save price
        </Button>
      </div>
    </BottomSheet>
  );
}
