import { HandCoins, Pencil, Plus, Trash2, UserRound } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Badge } from '@/components/common/Badge';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { ErrorState } from '@/components/common/ErrorState';
import { IconButton } from '@/components/common/IconButton';
import { ConfirmDialog } from '@/components/common/Overlay';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { Accordion, Card, MeterBar, cardClass } from '@/components/common/Surface';
import { useScreenHeader, type HeaderMenuItem } from '@/components/layout/screen-chrome';
import { formatINRInline } from '@/domain/money/money';
import type { LoanDetail, WitnessRecord } from '@/services/lending-service';
import type { TransactionRecord } from '@/services/transaction-service';
import { formatDate } from '@/utils/dates';
import { DOCUMENT_LABEL_TEXT, readChosenFile, termsText } from './lending-format';
import { AttachButton, DocumentList, LoanDocumentSheet } from './parts';
import { LendMoreSheet, RepaySheet, TermsSheet, WitnessSheet } from './sheets';

const EVENT_LABEL: Record<string, string> = {
  buy: 'Lent',
  opening: 'Lent (before using the app)',
  withdraw: 'Principal repaid',
  interest_paid: 'Interest received',
};

type Sheet = 'repay' | 'more' | 'terms' | 'document' | 'witness' | null;

/** One loan you gave: what is still to come back, repayments, terms, witnesses and documents. */
export function LentLoanScreen() {
  const { id } = useParams();
  const loanId = Number(id);
  const { services, changed } = useFinance();
  const showSnackbar = useSnackbar();
  const data = useLoad((s) => s.lending.loan(loanId), [loanId]);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [witness, setWitness] = useState<WitnessRecord | null>(null);
  const [removingWitness, setRemovingWitness] = useState<WitnessRecord | null>(null);
  const [deleting, setDeleting] = useState<TransactionRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loan = data.status === 'ready' ? data.data : null;
  const menu = useMemo<HeaderMenuItem[] | undefined>(
    () =>
      loan
        ? [
            {
              label: 'Edit loan',
              onSelect: () => {
                setSheet('terms');
              },
            },
          ]
        : undefined,
    [loan],
  );
  useScreenHeader({ title: loan ? loan.borrower.name : undefined, menu });

  if (data.status === 'loading') return <SkeletonRows count={4} label="Loading the loan" />;
  if (data.status === 'error')
    return (
      <ErrorState
        title="This loan could not load"
        message="Your data is safe. Try again."
        onRetry={data.retry}
      />
    );
  const l: LoanDetail = data.data;
  const inv = l.investment;
  const p = l.position;
  const closed = inv.status === 'closed';
  const expected = p.lent + p.interestEarned;
  const back = p.principalRepaid + p.interestReceived;
  const backPercent = expected > 0 ? Math.min(100, Math.round((back * 100) / expected)) : 0;
  const estimate = l.terms.method === 'simple' || l.terms.method === 'compound';

  const done = (text: string) => {
    setSheet(null);
    setWitness(null);
    changed();
    showSnackbar({ text });
  };

  const figures: [string, ReactNode][] = [
    ['Lent', <AmountText key="l" value={p.lent} />],
    ['Principal repaid', <AmountText key="p" value={p.principalRepaid} />],
    ['Interest received', <AmountText key="i" value={p.interestReceived} kind="income" />],
    [
      estimate ? 'Interest earned so far (estimate)' : 'Interest agreed',
      <AmountText key="e" value={p.interestEarned} />,
    ],
    ['Interest', termsText(l.terms)],
    ['Lent on', formatDate(inv.openedOn)],
    ['Due', inv.expectedRepaymentDate ? formatDate(inv.expectedRepaymentDate) : 'No due date'],
  ];

  return (
    <div className="grid gap-4 pb-8 pt-2">
      <section aria-label="Still to come back" className={`${cardClass} grid gap-3 p-4`}>
        <div className="grid gap-1">
          <span className="flex flex-wrap items-center gap-2 text-sm text-muted">
            {closed ? 'Fully repaid' : 'Still to come back'}
            {closed ? <Badge tone="done">Repaid</Badge> : null}
            {l.overdue ? <Badge tone="error">Overdue</Badge> : null}
          </span>
          <AmountText value={p.receivable} kind="owed" size="hero" />
          <span className="text-sm text-ink-2">
            {formatINRInline(p.outstanding)} principal
            {p.interestDue > 0
              ? ` + ${formatINRInline(p.interestDue)} interest${estimate ? ' (estimate)' : ''}`
              : ''}
          </span>
        </div>
        <div className="grid gap-1.5">
          <span className="flex items-center justify-between gap-2 text-sm">
            <span className="text-ink-2">
              {formatINRInline(back)} back of {formatINRInline(expected)}
            </span>
            <Badge tone="income">{backPercent}% back</Badge>
          </span>
          <MeterBar percent={backPercent} tone="income" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          {!closed ? (
            <Button
              icon={<HandCoins className="size-4" aria-hidden="true" />}
              onClick={() => {
                setSheet('repay');
              }}
            >
              Record repayment
            </Button>
          ) : null}
          <Button
            variant="secondary"
            className={closed ? 'col-span-2' : undefined}
            icon={<Plus className="size-4" aria-hidden="true" />}
            onClick={() => {
              setSheet('more');
            }}
          >
            Lend more
          </Button>
        </div>
      </section>
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}

      <Link
        to={`/lent/people/${String(l.borrower.id)}`}
        className={`${cardClass} grid min-h-[var(--row-2)] grid-cols-[auto_minmax(0,1fr)] items-center gap-3 px-4 py-3 hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus`}
      >
        <UserRound className="size-5 text-muted" aria-hidden="true" />
        <span className="min-w-0">
          <span className="block truncate font-medium">{l.borrower.name}</span>
          <span className="block truncate text-sm text-muted">
            {[l.borrower.relationship, l.borrower.phone].filter(Boolean).join(', ') ||
              'Details and ID proofs'}
          </span>
        </span>
      </Link>

      <Accordion
        title="Loan details"
        summary={`${termsText(l.terms)}${inv.expectedRepaymentDate ? `, due ${formatDate(inv.expectedRepaymentDate)}` : ''}`}
      >
        <dl className="divide-y divide-rule">
          {figures.map(([k, v]) => (
            <div key={k} className="flex min-h-[var(--row-1)] items-center justify-between gap-4 py-2">
              <dt className="text-sm text-muted">{k}</dt>
              <dd className="text-right">{v}</dd>
            </div>
          ))}
        </dl>
        {estimate ? (
          <p className="pt-2 text-sm text-muted">
            Interest is worked out to today from the terms. It counts as income only when you record it as
            received.
          </p>
        ) : null}
        {inv.notes ? <p className="whitespace-pre-wrap pt-2 text-sm text-ink-2">{inv.notes}</p> : null}
      </Accordion>

      <Card
        title="Witnesses"
        action={
          <Button
            variant="text"
            size="compact"
            icon={<Plus className="size-4" aria-hidden="true" />}
            onClick={() => {
              setWitness(null);
              setSheet('witness');
            }}
          >
            Add
          </Button>
        }
      >
        {l.witnesses.length === 0 ? <p className="text-sm text-muted">No witnesses added.</p> : null}
        {l.witnesses.map((w) => (
          <div key={w.id} className="grid gap-2 border-t border-rule pt-3 first:border-t-0 first:pt-0">
            <div className="flex items-start gap-2">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{w.name}</span>
                {w.phone ? (
                  <a
                    href={`tel:${w.phone}`}
                    className="block text-sm text-accent-text underline-offset-2 hover:underline"
                  >
                    {w.phone}
                  </a>
                ) : null}
                {w.address ? (
                  <span className="block whitespace-pre-wrap text-sm text-muted">{w.address}</span>
                ) : null}
              </span>
              <IconButton
                label={`Edit ${w.name}`}
                onClick={() => {
                  setWitness(w);
                  setSheet('witness');
                }}
              >
                <Pencil className="size-5" aria-hidden="true" />
              </IconButton>
              <IconButton
                label={`Remove ${w.name}`}
                onClick={() => {
                  setRemovingWitness(w);
                }}
              >
                <Trash2 className="size-5" aria-hidden="true" />
              </IconButton>
            </div>
            <DocumentList
              items={w.documents.map((a) => ({ attachment: a, title: 'ID proof' }))}
              onRemove={async (attId) => {
                await services.lending.removeWitnessDocument(w.id, attId);
                changed();
              }}
            />
            <AttachButton
              label="Add ID proof"
              onFile={(file) => {
                setError(null);
                void readChosenFile(file).then(async (read) => {
                  if (!read) return;
                  if ('error' in read) {
                    setError(read.error);
                    return;
                  }
                  try {
                    await services.lending.attachWitnessDocument(w.id, read.data, read.type);
                    done('ID proof attached');
                  } catch {
                    setError('It could not be attached. Try again.');
                  }
                });
              }}
            />
          </div>
        ))}
      </Card>

      <Card title="Documents">
        <DocumentList
          items={l.documents.map((d) => ({
            attachment: d.attachment,
            title: DOCUMENT_LABEL_TEXT[d.label],
            note: d.note,
          }))}
          empty={
            <p className="text-sm text-muted">Collateral, security deposit, agreement or other papers.</p>
          }
          onRemove={async (attId) => {
            await services.lending.removeLoanDocument(inv.id, attId);
            changed();
          }}
        />
        <Button
          variant="secondary"
          icon={<Plus className="size-4" aria-hidden="true" />}
          onClick={() => {
            setSheet('document');
          }}
        >
          Add a document
        </Button>
      </Card>

      <Card title="History">
        <ul className="divide-y divide-rule">
          {l.events.map((e) => (
            <li key={e.id} className="flex min-h-[var(--row-1)] items-center gap-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block">{EVENT_LABEL[e.investmentAction ?? ''] ?? 'Entry'}</span>
                <span className="block truncate text-sm text-muted">
                  {formatDate(e.date)}
                  {e.accountName ? `, ${e.accountName}` : ''}
                </span>
              </span>
              <AmountText
                value={e.amount}
                kind={e.investmentAction === 'interest_paid' ? 'income' : 'transfer'}
              />
              <IconButton
                label={`Delete ${(EVENT_LABEL[e.investmentAction ?? ''] ?? 'entry').toLowerCase()} on ${formatDate(e.date)}`}
                onClick={() => {
                  setDeleting(e);
                }}
              >
                <Trash2 className="size-5" aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ul>
      </Card>

      {sheet === 'repay' ? (
        <RepaySheet
          open
          loan={l}
          onClose={() => {
            setSheet(null);
          }}
          onSaved={() => {
            done('Repayment recorded');
          }}
        />
      ) : null}
      {sheet === 'more' ? (
        <LendMoreSheet
          open
          loan={l}
          onClose={() => {
            setSheet(null);
          }}
          onSaved={() => {
            done('Lending recorded');
          }}
        />
      ) : null}
      {sheet === 'terms' ? (
        <TermsSheet
          open
          loan={l}
          onClose={() => {
            setSheet(null);
          }}
          onSaved={() => {
            done('Loan saved');
          }}
        />
      ) : null}
      {sheet === 'witness' ? (
        <WitnessSheet
          open
          loanId={inv.id}
          witness={witness}
          onClose={() => {
            setSheet(null);
            setWitness(null);
          }}
          onSaved={() => {
            done('Witness saved');
          }}
        />
      ) : null}
      <LoanDocumentSheet
        open={sheet === 'document'}
        loanId={inv.id}
        onClose={() => {
          setSheet(null);
        }}
        onSaved={() => {
          done('Document attached');
        }}
      />

      <ConfirmDialog
        open={removingWitness !== null}
        title="Remove this witness?"
        confirmLabel="Remove witness"
        destructive
        onCancel={() => {
          setRemovingWitness(null);
        }}
        onConfirm={() => {
          if (!removingWitness) return;
          services.lending
            .removeWitness(removingWitness.id)
            .then(() => {
              changed();
              showSnackbar({ text: 'Witness removed' });
            })
            .catch(() => {
              setError('The witness could not be removed. Try again.');
            })
            .finally(() => {
              setRemovingWitness(null);
            });
        }}
      >
        {removingWitness ? `${removingWitness.name} and their ID proofs are deleted from this phone.` : ''}
      </ConfirmDialog>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete this entry?"
        confirmLabel="Delete entry"
        destructive
        onCancel={() => {
          setDeleting(null);
        }}
        onConfirm={() => {
          if (!deleting) return;
          services.lending
            .deleteEvent(deleting.id)
            .then(() => {
              changed();
              showSnackbar({ text: 'Entry deleted' });
            })
            .catch((e: unknown) => {
              setError(
                e instanceof Error && (e.name === 'LendingError' || e.name === 'BalanceError')
                  ? e.message
                  : 'It could not be deleted. Try again.',
              );
            })
            .finally(() => {
              setDeleting(null);
            });
        }}
      >
        {deleting
          ? `${EVENT_LABEL[deleting.investmentAction ?? ''] ?? 'Entry'} ${formatINRInline(deleting.amount)} on ${formatDate(deleting.date)} is reversed on that date and kept in the history.`
          : ''}
      </ConfirmDialog>
    </div>
  );
}
