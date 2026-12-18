import { CalendarClock, CreditCard, Gift, Plus, Receipt, RotateCcw } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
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
import { MeterBar, cardClass } from '@/components/common/Surface';
import { Tabs } from '@/components/common/Tabs';
import { TextField } from '@/components/forms/TextField';
import { SwipePager } from '@/components/layout/SwipePager';
import { useScreenHeader, type HeaderMenuItem } from '@/components/layout/screen-chrome';
import { formatINR } from '@/domain/money/money';
import { TransactionList } from '@/features/transactions/TransactionList';
import { CreditCardService } from '@/services/credit-card-service';
import { cn } from '@/utils/cn';
import { formatDate, todayLocal } from '@/utils/dates';
import { PayBillSheet } from './PayBillSheet';

/** Icon above its label in three equal columns, so all three fit on the narrowest phone. */
const quickAction =
  'grid min-h-[var(--row-1)] min-w-0 content-center justify-items-center gap-1 rounded-card px-2 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';
const secondaryAction =
  'inline-flex min-h-[var(--control-h-compact)] items-center gap-2 rounded-pill bg-paper-3 px-4 text-sm font-semibold hover:bg-rule focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

const SECTIONS = [
  { value: 'transactions', label: 'Transactions' },
  { value: 'statements', label: 'Statements' },
  { value: 'emis', label: 'EMIs' },
  { value: 'rewards', label: 'Rewards' },
] as const;
type Section = (typeof SECTIONS)[number]['value'];

function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${String(n)}th`;
  return `${String(n)}${n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[var(--row-1)] items-center justify-between gap-4 py-2">
      <dt className="text-ink-2">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

/** A card's page (MASTER_REQUIREMENTS §10): what is owed, quick actions, then one section at a time. */
export function CardDetailScreen() {
  const { id } = useParams();
  const cardId = Number(id);
  const today = todayLocal();
  const navigate = useNavigate();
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
  const [archiving, setArchiving] = useState(false);
  const [rewardOpen, setRewardOpen] = useState(false);
  // ?pay=1 (Home's Coming up "Pay") opens Pay bill straight away.
  const [searchParams] = useSearchParams();
  const [paying, setPaying] = useState(() => searchParams.get('pay') === '1');
  const [section, setSection] = useState<Section>('transactions');
  const [error, setError] = useState<string | null>(null);

  // The header names the card; Edit card and Archive live under its ⋮ menu.
  const card0 = data.status === 'ready' ? data.data.summary.card : null;
  const menu = useMemo<HeaderMenuItem[] | undefined>(
    () =>
      card0
        ? [
            {
              label: 'Edit card',
              onSelect: () => {
                void navigate(`/accounts/${String(card0.id)}/edit`);
              },
            },
            {
              label: card0.isActive ? 'Archive' : 'Restore',
              onSelect: () => {
                setConfirmArchive(true);
              },
            },
          ]
        : undefined,
    [card0, navigate],
  );
  useScreenHeader({ title: card0?.name, menu });
  const sectionIndex = SECTIONS.findIndex((t) => t.value === section);
  const goSection = useCallback((i: number) => {
    const next = SECTIONS[i];
    if (next) setSection(next.value);
  }, []);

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
  const usedPercent =
    summary.creditLimit > 0
      ? Math.round(Math.min(1, Math.max(0, summary.used / summary.creditLimit)) * 100)
      : 0;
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
    <div className="grid gap-4 pb-8 pt-2">
      <section aria-label="What you owe on this card" className={cn(cardClass, 'grid gap-3 p-4')}>
        <p className="text-sm text-muted">
          {card.bankName ? `${card.bankName} · ` : ''}Owed now{!card.isActive ? ' · Archived' : ''}
        </p>
        <AmountText value={summary.used} kind="owed" size="hero" />
        <div className="grid gap-1.5" role="group" aria-label={`${String(usedPercent)}% of the limit used`}>
          <MeterBar percent={usedPercent} tone={usedPercent >= 80 ? 'expense' : 'owed'} />
          <p className="text-sm text-ink-2">
            {usedPercent}% used · {formatINR(summary.available)} available of {formatINR(summary.creditLimit)}
          </p>
        </div>
        <span className="inline-flex items-center gap-2 justify-self-start rounded-pill bg-paper-3 px-3 py-1 text-sm text-ink-2">
          <CalendarClock className="size-4" aria-hidden="true" />
          Statement closes on {ordinal(card.statementDay ?? 1)}
        </span>
      </section>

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

      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          disabled={!card.isActive}
          onClick={() => {
            setPaying(true);
          }}
          className={cn(quickAction, 'bg-accent text-accent-ink hover:bg-accent-hi disabled:opacity-55')}
        >
          <CreditCard className="size-5 shrink-0" aria-hidden="true" />
          <span className="max-w-full truncate">Pay bill</span>
        </button>
        <Link
          to={`/transactions/new?type=card_charge&card=${String(cardId)}`}
          className={cn(quickAction, 'bg-paper-3 hover:bg-rule')}
        >
          <Receipt className="size-5 shrink-0" aria-hidden="true" />
          <span className="max-w-full truncate">Add charge</span>
        </Link>
        <Link
          to={`/transactions/new?type=cashback&card=${String(cardId)}`}
          className={cn(quickAction, 'bg-paper-3 hover:bg-rule')}
        >
          <RotateCcw className="size-5 shrink-0" aria-hidden="true" />
          <span className="max-w-full truncate">Cashback</span>
        </Link>
      </div>

      <section className={cn(cardClass, 'grid gap-3 px-4 pb-4')}>
        <Tabs label="Card sections" options={SECTIONS} value={section} onChange={setSection} />

        {/* The four sections follow the finger when swiped (SwipePager). */}
        <SwipePager
          label="Card section"
          index={sectionIndex}
          count={SECTIONS.length}
          onIndexChange={goSection}
          render={(i) => {
            const s = SECTIONS[i]?.value;
            return (
              <>
                {s === 'transactions' ? (
                  <div className="grid gap-3">
                    <dl className="divide-y divide-rule">
                      {latest ? (
                        <>
                          <Row label={`Statement of ${formatDate(latest.statement.periodEnd)}`}>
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
                        </>
                      ) : null}
                      <Row label="Unbilled (next statement)">
                        <AmountText value={summary.unbilled} kind="owed" />
                      </Row>
                      {summary.emiUnbilled > 0 ? (
                        <Row label="EMI still to be billed">
                          <AmountText value={summary.emiUnbilled} kind="owed" />
                        </Row>
                      ) : null}
                    </dl>
                    <TransactionList
                      embedded
                      filter={{ accountId: cardId }}
                      emptyTitle="No transactions yet"
                      emptyText="Spends, payments and charges on this card appear here."
                    />
                  </div>
                ) : null}

                {s === 'statements' ? (
                  <div className="grid gap-1">
                    {statements.length === 0 ? (
                      <p className="py-2 text-sm text-muted">
                        No statement yet. The first one closes on the {ordinal(card.statementDay ?? 1)}.
                      </p>
                    ) : null}
                    <ul className="divide-y divide-rule">
                      {statements.map((s) => (
                        <li key={s.statement.id}>
                          <Link
                            to={`/cards/${String(cardId)}/statements/${String(s.statement.id)}`}
                            className="-mx-2 flex min-h-[var(--row-2)] items-center justify-between gap-3 rounded-inner px-2 hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
                          >
                            <span>
                              <span className="block font-medium">{formatDate(s.statement.periodEnd)}</span>
                              <span className="block text-sm text-muted">
                                Due {formatDate(s.statement.dueDate)}
                              </span>
                            </span>
                            <span className="grid justify-items-end gap-1">
                              <AmountText value={s.totalDue} kind="owed" />
                              {s.statement.reviewedAt === null &&
                              s.statement.id === statements[0]?.statement.id ? (
                                <Badge tone="owed">To review</Badge>
                              ) : null}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {s === 'emis' ? (
                  <div className="grid gap-2">
                    <Link
                      to={`/cards/${String(cardId)}/emi/new`}
                      className={cn(secondaryAction, 'justify-self-start')}
                    >
                      <Plus className="size-4" aria-hidden="true" />
                      Convert to EMI
                    </Link>
                    {plans.length === 0 ? (
                      <p className="text-sm text-muted">No EMI plans on this card.</p>
                    ) : null}
                    <ul className="divide-y divide-rule">
                      {plans.map(({ plan, billedCount, principalRemaining }) => (
                        <li
                          key={plan.id}
                          className="flex min-h-[var(--row-2)] items-center justify-between gap-3 py-2"
                        >
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{plan.description}</span>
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
                  </div>
                ) : null}

                {s === 'rewards' ? (
                  <div className="grid gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="num font-display text-xl">
                        {rewards.balance.toLocaleString('en-IN')} points
                      </p>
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
                    {rewards.entries.length === 0 ? (
                      <p className="text-sm text-muted">No points recorded yet.</p>
                    ) : null}
                    <ul className="divide-y divide-rule text-sm">
                      {rewards.entries.slice(0, 20).map((e) => (
                        <li
                          key={e.id}
                          className="flex min-h-[var(--row-1)] items-center justify-between gap-3"
                        >
                          <span>
                            {formatDate(e.date)}
                            {e.note ? `, ${e.note}` : ''}
                          </span>
                          <span className={cn('num', e.points > 0 ? 'text-income' : 'text-error')}>
                            {e.points > 0
                              ? `+${e.points.toLocaleString('en-IN')}`
                              : `\u2212${Math.abs(e.points).toLocaleString('en-IN')}`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            );
          }}
        />
      </section>

      <ConfirmDialog
        open={confirmArchive}
        title={card.isActive ? `Archive ${card.name}?` : `Restore ${card.name}?`}
        confirmLabel={card.isActive ? 'Archive card' : 'Restore card'}
        busy={archiving}
        onCancel={() => {
          setConfirmArchive(false);
        }}
        onConfirm={() => {
          setArchiving(true);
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
              setArchiving(false);
              setConfirmArchive(false);
            });
        }}
      >
        {card.isActive
          ? `What you owe (${formatINR(summary.used)}) and its history stay. It can't be used for new transactions until you restore it.`
          : 'It can be used for new transactions again.'}
      </ConfirmDialog>

      {paying ? (
        <PayBillSheet
          card={card}
          due={latest && latest.remaining > 0 ? latest.remaining : summary.used}
          onClose={() => {
            setPaying(false);
          }}
          onPaid={() => {
            setPaying(false);
            changed();
            showSnackbar({ text: 'Bill payment recorded' });
          }}
        />
      ) : null}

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
                  e instanceof Error && (e.name === 'CardError' || e.name === 'BalanceError')
                    ? e.message
                    : 'The points could not be saved.',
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
