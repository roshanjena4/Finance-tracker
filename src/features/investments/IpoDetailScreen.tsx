import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Badge } from '@/components/common/Badge';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { ErrorState } from '@/components/common/ErrorState';
import { BottomSheet } from '@/components/common/Overlay';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { IPO_LABEL } from '@/components/finance/labels';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { TextField } from '@/components/forms/TextField';
import { formatINR, parseRupeesToPaise } from '@/domain/money/money';
import { NEXT_STATUSES, allottedCost, blockedAmount, type IpoStatus } from '@/services/ipo-service';
import { formatDate, todayLocal } from '@/utils/dates';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[var(--row-1)] items-center justify-between gap-4 py-2">
      <dt className="text-ink-2">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

const SIMPLE_NEXT: readonly IpoStatus[] = [
  'amount_blocked',
  'not_allotted',
  'refund_pending',
  'refund_received',
];

export function IpoDetailScreen() {
  const { id } = useParams();
  const ipoId = Number(id);
  const { services, changed } = useFinance();
  const showSnackbar = useSnackbar();
  const data = useLoad(async (s) => s.ipos.get(ipoId), [ipoId]);
  const [sheet, setSheet] = useState<'allot' | 'listed' | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (data.status === 'loading') return <SkeletonRows count={4} label="Loading the application" />;
  if (data.status === 'error')
    return (
      <ErrorState
        title="This application could not load"
        message="Your data is safe. Try again."
        onRetry={data.retry}
      />
    );
  const ipo = data.data;
  const blocked = blockedAmount(ipo);
  const next = NEXT_STATUSES[ipo.status];
  const canAllot = next.includes('allotted');

  const move = (status: IpoStatus) => {
    setError(null);
    services.ipos
      .setStatus(ipo.id, status)
      .then(() => {
        changed();
        showSnackbar({ text: IPO_LABEL[status] ?? 'Saved' });
      })
      .catch((e: unknown) => {
        setError(
          e instanceof Error && (e.name === 'IpoError' || e.name === 'BalanceError')
            ? e.message
            : 'It could not be saved.',
        );
      });
  };

  return (
    <div className="grid gap-6 pb-8">
      <header className="grid gap-1 pt-2">
        <p className="text-sm text-muted">IPO{ipo.ipoName ? `, ${ipo.ipoName}` : ''}</p>
        <h2 className="text-lg">{ipo.company}</h2>
        <AmountText value={ipo.appliedAmount} kind="investment" size="figure" />
        <div>
          <Badge tone={blocked > 0 ? 'owed' : 'neutral'}>{IPO_LABEL[ipo.status] ?? ipo.status}</Badge>
        </div>
      </header>
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      <dl className="divide-y divide-rule">
        <Row label="Applied on">{formatDate(ipo.applicationDate)}</Row>
        <Row label="Bank account">{ipo.accountName}</Row>
        {blocked > 0 ? (
          <Row label="Blocked, not spendable">
            <AmountText value={blocked} kind="owed" />
          </Row>
        ) : null}
        {ipo.mandateReference ? <Row label="UPI mandate">{ipo.mandateReference}</Row> : null}
        {ipo.allottedUnits !== null ? <Row label="Shares allotted">{String(ipo.allottedUnits)}</Row> : null}
        {ipo.allotmentPricePaise !== null ? (
          <Row label="Allotment price">{formatINR(ipo.allotmentPricePaise)}</Row>
        ) : null}
        {ipo.allottedUnits !== null ? (
          <Row label="Paid for shares">{formatINR(allottedCost(ipo))}</Row>
        ) : null}
        {ipo.allotmentDate ? <Row label="Allotted on">{formatDate(ipo.allotmentDate)}</Row> : null}
        {ipo.listingPricePaise !== null ? (
          <Row label="Listing price">{formatINR(ipo.listingPricePaise)}</Row>
        ) : null}
      </dl>
      <p className="text-sm text-muted">
        Blocked money stays in your bank balance and net worth. Only shares allotted move into investments.
      </p>
      {ipo.notes ? <p className="whitespace-pre-wrap text-ink-2">{ipo.notes}</p> : null}
      {ipo.investmentId !== null ? (
        <Link
          to={`/investments/${String(ipo.investmentId)}`}
          className="font-semibold text-accent-text underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-focus"
        >
          Open the shareholding
        </Link>
      ) : null}
      {next.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {canAllot ? (
            <Button
              size="compact"
              onClick={() => {
                setSheet('allot');
              }}
            >
              Record allotment
            </Button>
          ) : null}
          {next
            .filter((s) => SIMPLE_NEXT.includes(s))
            .map((s) => (
              <Button
                key={s}
                variant="secondary"
                size="compact"
                onClick={() => {
                  move(s);
                }}
              >
                Mark {(IPO_LABEL[s] ?? s).toLowerCase()}
              </Button>
            ))}
          {next.includes('listed_holding') ? (
            <Button
              variant="secondary"
              size="compact"
              onClick={() => {
                setSheet('listed');
              }}
            >
              Mark listed
            </Button>
          ) : null}
        </div>
      ) : null}
      {sheet === 'allot' ? (
        <AllotSheet
          ipoId={ipo.id}
          onClose={() => {
            setSheet(null);
          }}
          onDone={() => {
            setSheet(null);
            changed();
            showSnackbar({ text: 'Allotment recorded' });
          }}
        />
      ) : null}
      {sheet === 'listed' ? (
        <ListedSheet
          ipoId={ipo.id}
          onClose={() => {
            setSheet(null);
          }}
          onDone={() => {
            setSheet(null);
            changed();
            showSnackbar({ text: 'Marked listed' });
          }}
        />
      ) : null}
    </div>
  );
}

function AllotSheet({ ipoId, onClose, onDone }: { ipoId: number; onClose: () => void; onDone: () => void }) {
  const { services } = useFinance();
  const [units, setUnits] = useState('');
  const [price, setPrice] = useState('');
  const [date, setDate] = useState(todayLocal());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <BottomSheet open title="Record allotment" onClose={onClose}>
      <div className="grid gap-1">
        {error ? (
          <Banner tone="error" live>
            {error}
          </Banner>
        ) : null}
        <TextField
          label="Shares allotted"
          required
          inputMode="numeric"
          value={units}
          onChange={(e) => {
            setUnits(e.target.value);
          }}
        />
        <CurrencyField
          label="Price per share"
          required
          value={price}
          onValueChange={(t) => {
            setPrice(t);
          }}
        />
        <TextField
          label="Allotment date"
          type="date"
          required
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
          }}
        />
        <p className="pb-2 text-sm text-muted">
          The shares are paid for from the blocked bank account. Any rest stays blocked until the refund
          arrives.
        </p>
        <Button
          loading={busy}
          loadingLabel="Saving"
          onClick={() => {
            const n = Number(units);
            const p = parseRupeesToPaise(price);
            if (!/^\d+$/.test(units) || n <= 0) {
              setError('Enter the number of shares, a whole number.');
              return;
            }
            if (!p.ok || p.paise === 0) {
              setError('Enter the price per share.');
              return;
            }
            setBusy(true);
            services.ipos
              .allot(ipoId, { units: n, pricePaise: p.paise, date })
              .then(onDone)
              .catch((e: unknown) => {
                setError(
                  e instanceof Error &&
                    (e.name === 'IpoError' || e.name === 'InvestmentError' || e.name === 'BalanceError')
                    ? e.message
                    : 'It could not be saved.',
                );
                setBusy(false);
              });
          }}
        >
          Save allotment
        </Button>
      </div>
    </BottomSheet>
  );
}

function ListedSheet({ ipoId, onClose, onDone }: { ipoId: number; onClose: () => void; onDone: () => void }) {
  const { services } = useFinance();
  const [price, setPrice] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  return (
    <BottomSheet open title="Listed on the exchange" onClose={onClose}>
      <div className="grid gap-1">
        <CurrencyField
          label="Listing price"
          value={price}
          error={error}
          onValueChange={(t) => {
            setPrice(t);
          }}
          help="Optional. Update the holding’s price from its own page."
        />
        <Button
          loading={busy}
          loadingLabel="Saving"
          onClick={() => {
            const p = price ? parseRupeesToPaise(price) : null;
            if (p && (!p.ok || p.paise === 0)) {
              setError('Enter the listing price.');
              return;
            }
            setBusy(true);
            services.ipos
              .setStatus(ipoId, 'listed_holding', p?.ok ? { listingPricePaise: p.paise } : {})
              .then(onDone)
              .catch(() => {
                setError('It could not be saved.');
                setBusy(false);
              });
          }}
        >
          Save
        </Button>
      </div>
    </BottomSheet>
  );
}
