import { CalendarClock, CheckCircle2, Plus } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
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
import { Accordion, Card, MeterBar, cardClass } from '@/components/common/Surface';
import { useScreenHeader, type HeaderMenuItem } from '@/components/layout/screen-chrome';
import { INSTALMENT_STATE_LABEL, parseReminderDays } from '@/domain/emi/schedule';
import { formatINRInline } from '@/domain/money/money';
import { DocumentList } from '@/features/lending/parts';
import { CHARGE_LABEL, type ChargeKind, type EmiDetail, type InstalmentView } from '@/services/emi-service';
import { formatDate } from '@/utils/dates';
import { EMI_DOCUMENT_LABEL_TEXT, EMI_TYPE_LABEL, STATE_TONE, eventText } from './emi-format';
import { EmiDocumentSheet } from './parts';
import {
  BounceSheet,
  CloseEarlySheet,
  EditPlanSheet,
  PaySheet,
  PrepaySheet,
  RemindersSheet,
  RescheduleSheet,
} from './sheets';

type Sheet =
  | { kind: 'pay' | 'bounce' | 'reschedule' | 'actions'; instalment: InstalmentView }
  | { kind: 'prepay' | 'close' | 'edit' | 'reminders' | 'document' }
  | null;

/** One EMI plan: what is left, the schedule with its actions, charges, documents and activity. */
export function EmiDetailScreen() {
  const { id } = useParams();
  const planId = Number(id);
  const navigate = useNavigate();
  const { services, changed } = useFinance();
  const showSnackbar = useSnackbar();
  const data = useLoad((s) => s.emi.plan(planId), [planId]);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [undoing, setUndoing] = useState<InstalmentView | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const plan = data.status === 'ready' ? data.data : null;
  const active = plan?.plan.status === 'active';
  const menu = useMemo<HeaderMenuItem[] | undefined>(() => {
    if (!plan) return undefined;
    const open = (kind: 'prepay' | 'close' | 'edit' | 'reminders') => () => {
      setSheet({ kind });
    };
    const items: HeaderMenuItem[] = [];
    if (plan.plan.status !== 'closed_early') items.push({ label: 'Edit plan', onSelect: open('edit') });
    items.push({ label: 'Reminders', onSelect: open('reminders') });
    if (active) {
      items.push({ label: 'Pay extra towards the principal', onSelect: open('prepay') });
      items.push({ label: 'Close early', onSelect: open('close'), destructive: true });
    }
    items.push({
      label: 'Delete plan',
      destructive: true,
      onSelect: () => {
        setDeleting(true);
      },
    });
    return items;
  }, [plan, active]);
  useScreenHeader({ title: plan?.plan.name, menu });

  if (data.status === 'loading') return <SkeletonRows count={4} label="Loading the plan" />;
  if (data.status === 'error')
    return (
      <ErrorState
        title="This plan could not load"
        message="Your data is safe. Try again."
        onRetry={data.retry}
      />
    );
  const d: EmiDetail = data.data;
  const p = d.plan;
  const total = d.paidCount + d.remainingCount;
  const percent = total > 0 ? Math.round((d.paidCount * 100) / total) : 100;
  const numberOf = (instalmentId: number | null) =>
    instalmentId === null ? null : (d.instalments.find((i) => i.id === instalmentId)?.number ?? null);
  const next = d.next;
  const short =
    active && next && d.sourceAvailable < next.amount ? next.amount - Math.max(0, d.sourceAvailable) : 0;
  const reminderText = !p.reminders.on
    ? 'Off'
    : p.reminders.paused
      ? 'Paused'
      : `${
          parseReminderDays(p.reminders.days)
            .map((x) => String(x))
            .join(', ') || 'No'
        } days before, at ${p.reminders.time}${p.reminders.overdueDaily ? ', daily while overdue' : ''}`;

  const done = (text: string) => {
    setSheet(null);
    changed();
    showSnackbar({ text });
  };

  const figures: [string, ReactNode][] = [
    ['Kind', EMI_TYPE_LABEL[p.emiType]],
    ...(p.lender ? ([['Lender', p.lender]] as [string, ReactNode][]) : []),
    ['Purchase price', <AmountText key="pr" value={p.price} />],
    ['Down payment', <AmountText key="dp" value={p.downPayment} />],
    ['Financed', <AmountText key="f" value={p.price - p.downPayment} />],
    ['EMI', `${formatINRInline(p.emi)} × ${String(p.tenure)}`],
    ['Total EMI payable', <AmountText key="t" value={d.schedule.reduce((s, i) => s + i.amount, 0)} />],
    ['Interest rate', p.annualRateBps !== null ? `${String(p.annualRateBps / 100)}% a year` : 'Not given'],
    ...(p.totalInterest !== null
      ? ([['Total interest', <AmountText key="ti" value={p.totalInterest} />]] as [string, ReactNode][])
      : []),
    ['Paid from', d.sourceName],
    ['Category', d.categoryName],
    ['Purchased', formatDate(p.purchaseDate)],
    ['Monthly on', `Day ${String(p.payDay)}`],
    ['Reminders', reminderText],
  ];

  const charges: [string, number][] = [
    ...(p.processingFee ? ([['Processing fee (as entered)', p.processingFee]] as [string, number][]) : []),
    ...(p.otherCharges ? ([['Other charges (as entered)', p.otherCharges]] as [string, number][]) : []),
    ...d.events
      .filter((e) => e.kind === 'charge')
      .map((e): [string, number] => [
        `${CHARGE_LABEL[(e.details.charge as ChargeKind | undefined) ?? 'other']}, ${formatDate(e.date)}`,
        e.amount ?? 0,
      ]),
  ];
  const history = d.instalments.filter((i) => i.status === 'replaced' || i.status === 'cancelled');

  return (
    <div className="grid gap-4 pb-8 pt-2">
      <section aria-label="Still to pay" className={`${cardClass} grid gap-3 p-4`}>
        <div className="grid gap-1">
          <span className="flex flex-wrap items-center gap-2 text-sm text-muted">
            {p.status === 'active'
              ? 'Still to pay'
              : p.status === 'completed'
                ? 'Fully paid'
                : 'Closed early'}
            {p.status === 'completed' ? <Badge tone="done">Completed</Badge> : null}
            {p.status === 'closed_early' && p.closedOn ? (
              <Badge tone="neutral">Closed {formatDate(p.closedOn)}</Badge>
            ) : null}
            {d.overdue.length > 0 ? <Badge tone="error">{d.overdue.length} overdue</Badge> : null}
          </span>
          <AmountText value={d.outstanding} kind="owed" size="hero" />
          <span className="text-sm text-ink-2">
            {d.remainingCount} of {total} instalments left, {formatINRInline(d.totalPaid)} paid
            {d.prepaid > 0 ? `, ${formatINRInline(d.prepaid)} extra` : ''}
          </span>
        </div>
        <div className="grid gap-1.5">
          <span className="flex items-center justify-between gap-2 text-sm">
            <span className="text-ink-2">
              {d.paidCount} of {total} paid
            </span>
            <Badge tone="income">{percent}%</Badge>
          </span>
          <MeterBar percent={percent} tone="income" />
        </div>
        {active && next ? (
          <div className="grid gap-2 border-t border-rule pt-3">
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm">
                EMI {next.number}: {formatINRInline(next.amount)}, due {formatDate(next.dueDate)}
              </span>
              <Badge tone={STATE_TONE[next.state]}>{INSTALMENT_STATE_LABEL[next.state]}</Badge>
            </span>
            <Button
              icon={<CheckCircle2 className="size-4" aria-hidden="true" />}
              onClick={() => {
                setSheet({ kind: 'pay', instalment: next });
              }}
            >
              Confirm payment
            </Button>
          </div>
        ) : null}
      </section>
      {short > 0 && next ? (
        <Banner tone="warn">
          {d.sourceKind === 'credit_card'
            ? `${d.sourceName} has ${formatINRInline(Math.max(0, d.sourceAvailable))} of its limit left in this app, ${formatINRInline(short)} short of the next EMI.`
            : `${d.sourceName} shows ${formatINRInline(d.sourceAvailable)} in this app, ${formatINRInline(short)} short of the next EMI. Your bank’s own balance may differ.`}
        </Banner>
      ) : null}
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}

      <Accordion title="Plan details" summary={`${formatINRInline(p.emi)} a month from ${d.sourceName}`}>
        <dl className="divide-y divide-rule">
          {figures.map(([k, v]) => (
            <div key={k} className="flex min-h-[var(--row-1)] items-center justify-between gap-4 py-2">
              <dt className="text-sm text-muted">{k}</dt>
              <dd className="text-right">{v}</dd>
            </div>
          ))}
        </dl>
        {p.notes ? <p className="whitespace-pre-wrap pt-2 text-sm text-ink-2">{p.notes}</p> : null}
      </Accordion>

      <Card title="Instalments">
        <ul className="divide-y divide-rule">
          {d.schedule.map((i) => (
            <li key={i.id}>
              <button
                type="button"
                disabled={p.status === 'closed_early'}
                className="grid min-h-[var(--row-2)] w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-inner py-2 text-left hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-default disabled:hover:bg-transparent"
                onClick={() => {
                  setSheet({ kind: 'actions', instalment: i });
                }}
              >
                <span className="min-w-0">
                  <span className="block font-medium">EMI {i.number}</span>
                  <span className="block truncate text-sm text-muted">
                    {i.status === 'paid' && i.paidOn
                      ? `Paid ${formatDate(i.paidOn)}${i.reference ? `, ref ${i.reference}` : ''}`
                      : `Due ${formatDate(i.dueDate)}${i.dueDate !== i.originalDueDate ? `, was ${formatDate(i.originalDueDate)}` : ''}`}
                  </span>
                </span>
                <span className="grid justify-items-end gap-0.5">
                  <AmountText value={i.amount} kind={i.status === 'paid' ? 'expense' : 'owed'} />
                  <Badge tone={STATE_TONE[i.state]}>{INSTALMENT_STATE_LABEL[i.state]}</Badge>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {history.length > 0 ? (
          <details>
            <summary className="flex min-h-[var(--touch)] cursor-pointer items-center text-sm font-medium text-muted">
              Earlier schedule ({history.length})
            </summary>
            <ul className="divide-y divide-rule">
              {history.map((i) => (
                <li
                  key={i.id}
                  className="flex min-h-[var(--row-1)] items-center justify-between gap-3 py-2 text-sm"
                >
                  <span className="text-muted">
                    EMI {i.number}, {formatDate(i.originalDueDate)}
                  </span>
                  <span className="flex items-center gap-2">
                    {formatINRInline(i.amount)}
                    <Badge tone="neutral">{INSTALMENT_STATE_LABEL[i.state]}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </Card>

      {charges.length > 0 ? (
        <Card title="Charges">
          <dl className="divide-y divide-rule">
            {charges.map(([k, v], idx) => (
              <div
                key={`${k}-${String(idx)}`}
                className="flex min-h-[var(--row-1)] items-center justify-between gap-4 py-2"
              >
                <dt className="text-sm text-muted">{k}</dt>
                <dd>
                  <AmountText value={v} />
                </dd>
              </div>
            ))}
          </dl>
        </Card>
      ) : null}

      <Card title="Documents">
        <DocumentList
          items={d.attachments.map((a) => ({
            attachment: a,
            title: EMI_DOCUMENT_LABEL_TEXT[a.label],
            note: a.note,
          }))}
          empty={<p className="text-sm text-muted">Invoice, loan agreement, bank papers or receipts.</p>}
          onRemove={async (attId) => {
            await services.emi.removeDocument(p.id, attId);
            changed();
          }}
        />
        <Button
          variant="secondary"
          icon={<Plus className="size-4" aria-hidden="true" />}
          onClick={() => {
            setSheet({ kind: 'document' });
          }}
        >
          Add a document
        </Button>
      </Card>

      <Card title="Activity">
        <ul className="divide-y divide-rule">
          {[...d.events].reverse().map((e) => (
            <li key={e.id} className="flex min-h-[var(--row-1)] items-center gap-3 py-2">
              <CalendarClock className="size-4 shrink-0 text-muted" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block">{eventText(e, numberOf)}</span>
                <span className="block text-sm text-muted">{formatDate(e.date)}</span>
              </span>
            </li>
          ))}
        </ul>
      </Card>

      {sheet?.kind === 'actions' ? (
        <BottomSheet
          open
          title={`EMI ${String(sheet.instalment.number)}, ${formatINRInline(sheet.instalment.amount)}`}
          onClose={() => {
            setSheet(null);
          }}
        >
          <div className="grid gap-2">
            <p className="text-sm text-ink-2">
              {sheet.instalment.status === 'paid' && sheet.instalment.paidOn
                ? `Paid ${formatDate(sheet.instalment.paidOn)} from ${d.sourceName}.`
                : `Due ${formatDate(sheet.instalment.dueDate)}, from ${d.sourceName}.`}
            </p>
            {sheet.instalment.status === 'paid' ? (
              <>
                {sheet.instalment.transactionId !== null ? (
                  <Link
                    to={`/transactions/${String(sheet.instalment.transactionId)}`}
                    className="inline-flex min-h-[var(--control-h)] items-center justify-center rounded-pill bg-paper-3 px-6 font-semibold hover:bg-rule focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    Open the transaction
                  </Link>
                ) : null}
                {active ? (
                  <Button
                    variant="danger"
                    onClick={() => {
                      setUndoing(sheet.instalment);
                      setSheet(null);
                    }}
                  >
                    Undo this payment
                  </Button>
                ) : null}
              </>
            ) : active ? (
              <>
                <Button
                  onClick={() => {
                    setSheet({ kind: 'pay', instalment: sheet.instalment });
                  }}
                >
                  Confirm payment
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSheet({ kind: 'bounce', instalment: sheet.instalment });
                  }}
                >
                  Mark bounced or failed
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSheet({ kind: 'reschedule', instalment: sheet.instalment });
                  }}
                >
                  Reschedule
                </Button>
              </>
            ) : null}
          </div>
        </BottomSheet>
      ) : null}
      {sheet?.kind === 'pay' ? (
        <PaySheet
          detail={d}
          instalment={sheet.instalment}
          onClose={() => {
            setSheet(null);
          }}
          onSaved={() => {
            done(`EMI ${String(sheet.instalment.number)} recorded`);
          }}
        />
      ) : null}
      {sheet?.kind === 'bounce' ? (
        <BounceSheet
          detail={d}
          instalment={sheet.instalment}
          onClose={() => {
            setSheet(null);
          }}
          onSaved={() => {
            done('Recorded. The instalment stays unpaid.');
          }}
        />
      ) : null}
      {sheet?.kind === 'reschedule' ? (
        <RescheduleSheet
          detail={d}
          instalment={sheet.instalment}
          onClose={() => {
            setSheet(null);
          }}
          onSaved={() => {
            done('Date changed');
          }}
        />
      ) : null}
      {sheet?.kind === 'prepay' ? (
        <PrepaySheet
          detail={d}
          onClose={() => {
            setSheet(null);
          }}
          onSaved={() => {
            done('Extra payment recorded; schedule revised');
          }}
        />
      ) : null}
      {sheet?.kind === 'close' ? (
        <CloseEarlySheet
          detail={d}
          onClose={() => {
            setSheet(null);
          }}
          onSaved={() => {
            done('Plan closed early');
          }}
        />
      ) : null}
      {sheet?.kind === 'edit' ? (
        <EditPlanSheet
          detail={d}
          onClose={() => {
            setSheet(null);
          }}
          onSaved={() => {
            done('Plan saved');
          }}
        />
      ) : null}
      {sheet?.kind === 'reminders' ? (
        <RemindersSheet
          detail={d}
          onClose={() => {
            setSheet(null);
          }}
          onSaved={() => {
            done('Reminders saved');
          }}
        />
      ) : null}
      <EmiDocumentSheet
        open={sheet?.kind === 'document'}
        planId={p.id}
        onClose={() => {
          setSheet(null);
        }}
        onSaved={() => {
          done('Document attached');
        }}
      />

      <ConfirmDialog
        open={undoing !== null}
        title="Undo this payment?"
        confirmLabel="Undo payment"
        destructive
        onCancel={() => {
          setUndoing(null);
        }}
        onConfirm={() => {
          if (!undoing) return;
          services.emi
            .undoPayment(p.id, undoing.id)
            .then(() => {
              changed();
              showSnackbar({ text: 'Payment undone' });
            })
            .catch((e: unknown) => {
              setError(
                e instanceof Error && (e.name === 'EmiError' || e.name === 'BalanceError')
                  ? e.message
                  : 'It could not be undone. Try again.',
              );
            })
            .finally(() => {
              setUndoing(null);
            });
        }}
      >
        {undoing
          ? `The ${formatINRInline(undoing.amount)} expense is reversed on its date and EMI ${String(undoing.number)} is unpaid again. The activity keeps a record.`
          : ''}
      </ConfirmDialog>

      <ConfirmDialog
        open={deleting}
        title="Delete this plan?"
        confirmLabel="Delete plan"
        destructive
        onCancel={() => {
          setDeleting(false);
        }}
        onConfirm={() => {
          services.emi
            .delete(p.id)
            .then(() => {
              changed();
              showSnackbar({ text: 'Plan deleted' });
              void navigate('/wealth?tab=emi', { replace: true });
            })
            .catch((e: unknown) => {
              setError(
                e instanceof Error && e.name === 'EmiError'
                  ? e.message
                  : 'It could not be deleted. Try again.',
              );
            })
            .finally(() => {
              setDeleting(false);
            });
        }}
      >
        {d.outstanding > 0
          ? `${formatINRInline(d.outstanding)} is still to pay in ${String(d.remainingCount)} instalments. Only a plan with nothing paid yet can be deleted, with its down payment; otherwise close it early so its history is kept.`
          : 'Only a plan with nothing paid yet can be deleted.'}
      </ConfirmDialog>
    </div>
  );
}
