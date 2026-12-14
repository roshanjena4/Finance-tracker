import { Archive, ArchiveRestore, CreditCard, Gift, Pencil, Plus, Receipt, RotateCcw } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Badge } from '@/components/common/Badge';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { ErrorState } from '@/components/common/ErrorState';
import { BottomSheet, ConfirmDialog } from '@/components/common/Overlay';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { TextField } from '@/components/forms/TextField';
import { formatINR } from '@/domain/money/money';
import { TransactionList } from '@/features/transactions/TransactionList';
import { CreditCardService } from '@/services/credit-card-service';
import { formatDate, todayLocal } from '@/utils/dates';

const primaryAction =
  'inline-flex min-h-[var(--control-h-compact)] items-center gap-2 rounded-pill bg-accent px-4 text-sm font-semibold text-accent-ink hover:bg-accent-hi focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';
const action =
  'inline-flex min-h-[var(--control-h-compact)] items-center gap-2 rounded-pill bg-paper-3 px-4 text-sm font-semibold hover:bg-rule focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[var(--row-1)] items-center justify-between gap-4 py-2">
      <dt className="text-ink-2">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

/** A card's dashboard (MASTER_REQUIREMENTS §10). */
export function CardDetailScreen() {
  const { id } = useParams();
  const cardId = Number(id);
  const today = todayLocal();
  const { services, changed } = useFinance();
  const showSnackbar = useSnackbar();
  const data = useLoad(
    async (s) => ({
      summary: await s.cards.summary(cardId, today),
      statements: await s.cards.statements(cardId, today),
      plans: await s.cards.emiPlans(cardId, today),
      rewards: await s.cards.rewards(cardId),
    }),
    [cardId, today],
  );
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [rewardOpen, setRewardOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (data.status === 'loading') return <SkeletonRows count={5} label="Loading the card" />;
  if (data.status === 'error')
    return (
      <ErrorState
        title="This card could not load"
        message="Your data is safe. Try again."
        onRetry={data.retry}
      />
    );
  const { summary, statements, plans, rewards } = data.data;
  const { card, latest } = summary;
  const usedShare = Math.min(1, Math.max(0, summary.used / summary.creditLimit));
  // Only the latest statement asks for review; older ones are history.
  const toReview = statements[0]?.statement.reviewedAt === null ? statements[0] : undefined;

  let dueBadge = null;
  if (latest) {
    const days = CreditCardService.daysUntil(latest.statement.dueDate, today);
    if (latest.remaining === 0) dueBadge = <Badge tone="done">Paid</Badge>;
    else if (latest.overdue) dueBadge = <Badge tone="error">Overdue</Badge>;
    else
      dueBadge = (
        <Badge tone="owed">
          {days === 0 ? 'Due today' : `Due in ${String(days)} ${days === 1 ? 'day' : 'days'}`}
        </Badge>
      );
  }

  return (
    <div className="grid gap-6 pb-8">
      <header className="grid gap-3 pt-2">
        <p className="text-sm text-muted">
          {card.bankName}
          {!card.isActive ? ', archived' : ''}
        </p>
        <div>
          <p className="text-sm text-muted">Owed now</p>
          <AmountText value={summary.used} kind="owed" size="figure" />
        </div>
        <div className="grid gap-1">
          <div
            className="h-2 overflow-hidden rounded-pill bg-paper-3"
            role="progressbar"
            aria-label="Credit used"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(usedShare * 100)}
          >
            <span
              className="block h-full origin-left rounded-pill bg-owed"
              style={{ transform: `scaleX(${String(usedShare)})` }}
            />
          </div>
          <p className="flex justify-between text-sm text-muted">
            <span>{formatINR(summary.available)} available</span>
            <span>of {formatINR(summary.creditLimit)} limit</span>
          </p>
        </div>
      </header>

      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      {toReview ? (
        <Banner tone="warn">
          The statement of {formatDate(toReview.statement.periodEnd)} is ready.{' '}
          <Link
            className="font-semibold underline underline-offset-4"
            to={`/cards/${String(cardId)}/statements/${String(toReview.statement.id)}`}
          >
            Review it
          </Link>{' '}
          to add any bank charges and the minimum due.
        </Banner>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Link to={`/transactions/new?type=card_payment&card=${String(cardId)}`} className={primaryAction}>
          <CreditCard className="size-4" aria-hidden="true" />
          Pay bill
        </Link>
        <Link to={`/transactions/new?type=card_charge&card=${String(cardId)}`} className={action}>
          <Receipt className="size-4" aria-hidden="true" />
          Add charge
        </Link>
        <Link to={`/transactions/new?type=cashback&card=${String(cardId)}`} className={action}>
          <RotateCcw className="size-4" aria-hidden="true" />
          Add cashback
        </Link>
      </div>

      <section aria-labelledby="due-heading" className="grid gap-1">
        <h2 id="due-heading" className="text-md">
          {latest ? `Statement of ${formatDate(latest.statement.periodEnd)}` : 'No statement yet'}
        </h2>
        {latest ? (
          <dl className="divide-y divide-rule">
            <Row label="Total due">
              <AmountText value={latest.totalDue} kind="owed" />
            </Row>
            <Row label="Paid since">
              <AmountText value={latest.paid} kind="transfer" />
            </Row>
            <Row label={`Still due by ${formatDate(latest.statement.dueDate)}`}>
              <span className="inline-flex items-center gap-2">
                {dueBadge}
                <AmountText value={latest.remaining} kind="owed" />
              </span>
            </Row>
            <Row label="Minimum due">
              <span className="inline-flex items-center gap-2">
                {latest.minimumIsEstimate ? <Badge tone="neutral">Estimate</Badge> : null}
                <AmountText value={latest.minimumRemaining} kind="owed" />
              </span>
            </Row>
          </dl>
        ) : (
          <p className="text-sm text-muted">
            The first statement closes on the next statement day ({String(card.statementDay)}).
          </p>
        )}
        <dl className="divide-y divide-rule">
          <Row label="Unbilled (next statement)">
            <AmountText value={summary.unbilled} kind="owed" />
          </Row>
          {summary.emiUnbilled > 0 ? (
            <Row label="EMI still to be billed">
              <AmountText value={summary.emiUnbilled} kind="owed" />
            </Row>
          ) : null}
        </dl>
      </section>

      <section aria-labelledby="statements-heading" className="grid gap-1">
        <h2 id="statements-heading" className="text-md">
          Statements
        </h2>
        {statements.length === 0 ? <p className="text-sm text-muted">None yet.</p> : null}
        <ul className="divide-y divide-rule">
          {statements.map((s) => (
            <li key={s.statement.id}>
              <Link
                to={`/cards/${String(cardId)}/statements/${String(s.statement.id)}`}
                className="-mx-2 flex min-h-[var(--row-2)] items-center justify-between gap-3 rounded-inner px-2 hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
              >
                <span>
                  <span className="block font-medium">{formatDate(s.statement.periodEnd)}</span>
                  <span className="block text-sm text-muted">Due {formatDate(s.statement.dueDate)}</span>
                </span>
                <span className="grid justify-items-end gap-1">
                  <AmountText value={s.totalDue} kind="owed" />
                  {s.statement.reviewedAt === null && s.statement.id === statements[0]?.statement.id ? (
                    <Badge tone="owed">To review</Badge>
                  ) : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="emi-heading" className="grid gap-2">
        <div className="flex items-center justify-between gap-2">
          <h2 id="emi-heading" className="text-md">
            EMIs
          </h2>
          <Link to={`/cards/${String(cardId)}/emi/new`} className={action}>
            <Plus className="size-4" aria-hidden="true" />
            Convert to EMI
          </Link>
        </div>
        {plans.length === 0 ? <p className="text-sm text-muted">No EMI plans on this card.</p> : null}
        <ul className="divide-y divide-rule">
          {plans.map(({ plan, billedCount, principalRemaining }) => (
            <li key={plan.id} className="flex min-h-[var(--row-2)] items-center justify-between gap-3 py-2">
              <span>
                <span className="block font-medium">{plan.description}</span>
                <span className="block text-sm text-muted">
                  {String(billedCount)} of {String(plan.months)} instalments billed
                </span>
              </span>
              <span className="grid justify-items-end">
                <AmountText value={principalRemaining} kind="owed" />
                <span className="text-xs text-muted">left to bill</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="rewards-heading" className="grid gap-2">
        <div className="flex items-center justify-between gap-2">
          <h2 id="rewards-heading" className="text-md">
            Reward points
          </h2>
          <Button
            variant="secondary"
            size="compact"
            icon={<Gift className="size-4" aria-hidden="true" />}
            onClick={() => {
              setRewardOpen(true);
            }}
          >
            Add points
          </Button>
        </div>
        <p className="num font-display text-xl">{rewards.balance.toLocaleString('en-IN')} points</p>
        <ul className="divide-y divide-rule text-sm">
          {rewards.entries.slice(0, 5).map((e) => (
            <li key={e.id} className="flex min-h-[var(--row-1)] items-center justify-between gap-3">
              <span>
                {formatDate(e.date)}
                {e.note ? `, ${e.note}` : ''}
              </span>
              <span className="num">
                {e.points > 0
                  ? `+${e.points.toLocaleString('en-IN')}`
                  : `\u2212${Math.abs(e.points).toLocaleString('en-IN')}`}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="history-heading" className="grid gap-2">
        <h2 id="history-heading" className="text-md">
          History
        </h2>
        <TransactionList
          filter={{ accountId: cardId }}
          emptyTitle="No transactions yet"
          emptyText="Spends, payments and charges on this card appear here."
        />
      </section>

      <div className="flex flex-wrap gap-2">
        <Link to={`/accounts/${String(cardId)}/edit`} className={action}>
          <Pencil className="size-4" aria-hidden="true" />
          Edit card
        </Link>
        <Button
          variant="secondary"
          size="compact"
          icon={
            card.isActive ? (
              <Archive className="size-4" aria-hidden="true" />
            ) : (
              <ArchiveRestore className="size-4" aria-hidden="true" />
            )
          }
          onClick={() => {
            setConfirmArchive(true);
          }}
        >
          {card.isActive ? 'Archive' : 'Restore'}
        </Button>
      </div>

      <ConfirmDialog
        open={confirmArchive}
        title={card.isActive ? 'Archive this card?' : 'Restore this card?'}
        confirmLabel={card.isActive ? 'Archive card' : 'Restore card'}
        onCancel={() => {
          setConfirmArchive(false);
        }}
        onConfirm={() => {
          services.accounts
            .setActive(card.id, !card.isActive)
            .then(() => {
              changed();
              showSnackbar({ text: card.isActive ? 'Card archived' : 'Card restored' });
            })
            .catch(() => {
              setError('The card could not be changed. Try again.');
            })
            .finally(() => {
              setConfirmArchive(false);
            });
        }}
      >
        {card.isActive
          ? `What you owe (${formatINR(summary.used)}) and its history stay. It can't be used for new transactions until you restore it.`
          : 'It can be used for new transactions again.'}
      </ConfirmDialog>

      {rewardOpen ? (
        <RewardSheet
          cardId={cardId}
          onClose={() => {
            setRewardOpen(false);
          }}
          onSaved={() => {
            setRewardOpen(false);
            changed();
            showSnackbar({ text: 'Points recorded' });
          }}
        />
      ) : null}
    </div>
  );
}

function RewardSheet({
  cardId,
  onClose,
  onSaved,
}: {
  cardId: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { services } = useFinance();
  const [points, setPoints] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayLocal());
  const [redeemed, setRedeemed] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  return (
    <BottomSheet open title="Reward points" onClose={onClose}>
      <div className="grid gap-2">
        <div className="flex gap-2" role="radiogroup" aria-label="Earned or used">
          {[false, true].map((value) => (
            <button
              key={String(value)}
              type="button"
              role="radio"
              aria-checked={redeemed === value}
              onClick={() => {
                setRedeemed(value);
              }}
              className={`min-h-[var(--control-h-compact)] flex-1 rounded-pill text-sm font-medium ${redeemed === value ? 'bg-accent-tint text-ink' : 'bg-paper-3 text-ink-2'}`}
            >
              {value ? 'Used' : 'Earned'}
            </button>
          ))}
        </div>
        <TextField
          label="Points"
          required
          inputMode="numeric"
          value={points}
          error={error}
          onChange={(e) => {
            setPoints(e.target.value.replace(/[^\d]/g, ''));
            setError(undefined);
          }}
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
        <TextField
          label="Note"
          value={note}
          maxLength={200}
          onChange={(e) => {
            setNote(e.target.value);
          }}
        />
        <Button
          loading={busy}
          loadingLabel="Saving"
          onClick={() => {
            const n = Number(points);
            if (!Number.isSafeInteger(n) || n <= 0) {
              setError('Enter the number of points.');
              return;
            }
            setBusy(true);
            services.cards
              .addRewardPoints({ cardId, date, points: redeemed ? -n : n, note })
              .then(onSaved)
              .catch((e: unknown) => {
                setError(
                  e instanceof Error && e.name === 'CardError' ? e.message : 'The points could not be saved.',
                );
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
