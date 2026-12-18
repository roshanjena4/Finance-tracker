import { HandCoins, Phone, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Badge } from '@/components/common/Badge';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { ErrorState } from '@/components/common/ErrorState';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { Card, cardClass } from '@/components/common/Surface';
import { AddFab } from '@/components/layout/AddFab';
import { useScreenHeader, type HeaderMenuItem } from '@/components/layout/screen-chrome';
import { formatINRInline } from '@/domain/money/money';
import { formatDate } from '@/utils/dates';
import { LoanRow } from './LentPanel';
import { readChosenFile } from './lending-format';
import { AttachButton, DocumentList } from './parts';
import { SettleSheet } from './SettleSheet';
import { BorrowerSheet } from './sheets';

/** One person you lent to: their details and ID proofs, their loans, and shared expenses they owe. */
export function BorrowerScreen() {
  const { id } = useParams();
  const personId = Number(id);
  const { services, changed } = useFinance();
  const showSnackbar = useSnackbar();
  const data = useLoad((s) => s.lending.borrower(personId), [personId]);
  const [editing, setEditing] = useState(false);
  const [settling, setSettling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = data.status === 'ready' ? data.data : null;
  const menu = useMemo<HeaderMenuItem[] | undefined>(
    () =>
      ready
        ? [
            {
              label: 'Edit details',
              onSelect: () => {
                setEditing(true);
              },
            },
          ]
        : undefined,
    [ready],
  );
  useScreenHeader({ title: ready?.borrower.name, menu });

  if (data.status === 'loading') return <SkeletonRows count={4} label="Loading" />;
  if (data.status === 'error')
    return (
      <ErrorState
        title="This person could not load"
        message="Your data is safe. Try again."
        onRetry={data.retry}
      />
    );
  const { borrower: b, documents, summary: s } = data.data;
  const active = s.loans.filter((l) => l.investment.status === 'active');
  const repaid = s.loans.filter((l) => l.investment.status === 'closed');
  const details: [string, string | null][] = [
    ['Relationship', b.relationship],
    ['Address', b.address],
    ['Description', b.description],
  ];

  return (
    <div className="grid gap-4 pb-24 pt-2">
      <section aria-label="Still to come back" className={`${cardClass} grid gap-3 p-4`}>
        <div className="grid gap-1">
          <span className="flex flex-wrap items-center gap-2 text-sm text-muted">
            Still to come back
            {s.overdue ? <Badge tone="error">Overdue</Badge> : null}
          </span>
          <AmountText value={s.receivable + s.shared} kind="owed" size="hero" />
          <span className="text-sm text-ink-2">
            {[
              s.outstanding > 0 ? `${formatINRInline(s.outstanding)} principal` : null,
              s.interestDue > 0 ? `${formatINRInline(s.interestDue)} interest` : null,
              s.shared > 0 ? `${formatINRInline(s.shared)} shared expenses` : null,
            ]
              .filter(Boolean)
              .join(' + ') || 'Nothing owed right now'}
          </span>
        </div>
        <dl className="grid grid-cols-2 gap-3 border-t border-rule pt-3 text-sm">
          <div className="grid gap-0.5">
            <dt className="text-muted">Lent in total</dt>
            <dd>
              <AmountText value={s.lent} />
            </dd>
          </div>
          <div className="grid gap-0.5">
            <dt className="text-muted">Interest received</dt>
            <dd>
              <AmountText value={s.interestReceived} kind="income" />
            </dd>
          </div>
        </dl>
        {b.phone ? (
          <a
            href={`tel:${b.phone}`}
            className="inline-flex min-h-[var(--control-h-compact)] items-center justify-center gap-2 rounded-pill bg-paper-3 px-4 text-sm font-semibold hover:bg-rule focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <Phone className="size-4" aria-hidden="true" />
            Call {b.phone}
          </a>
        ) : null}
      </section>
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}

      <Card title="Loans">
        {s.loans.length === 0 ? <p className="text-sm text-muted">Nothing lent to {b.name} yet.</p> : null}
        {active.length > 0 ? (
          <ul className="grid gap-2">
            {active.map((l) => (
              <LoanRow key={l.investment.id} loan={l} />
            ))}
          </ul>
        ) : null}
        {repaid.length > 0 ? (
          <details>
            <summary className="flex min-h-[var(--touch)] cursor-pointer items-center text-sm font-medium text-muted">
              Repaid ({repaid.length})
            </summary>
            <ul className="grid gap-2">
              {repaid.map((l) => (
                <LoanRow key={l.investment.id} loan={l} />
              ))}
            </ul>
          </details>
        ) : null}
      </Card>

      {s.shared > 0 ? (
        <Card title="Shared expenses">
          <div className="flex items-center justify-between gap-3">
            <span className="grid gap-0.5">
              <span className="text-sm text-muted">Owed from expenses you split</span>
              <AmountText value={s.shared} kind="owed" />
            </span>
            <Button
              variant="secondary"
              size="compact"
              icon={<HandCoins className="size-4" aria-hidden="true" />}
              onClick={() => {
                setSettling(true);
              }}
            >
              Record payment
            </Button>
          </div>
        </Card>
      ) : null}

      <Card
        title="Details"
        action={
          <Button
            variant="text"
            size="compact"
            onClick={() => {
              setEditing(true);
            }}
          >
            Edit
          </Button>
        }
      >
        {details.some(([, v]) => v) || b.notes ? (
          <dl className="divide-y divide-rule">
            {details
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k} className="grid gap-0.5 py-2">
                  <dt className="text-sm text-muted">{k}</dt>
                  <dd className="whitespace-pre-wrap">{v}</dd>
                </div>
              ))}
            {b.notes ? (
              <div className="grid gap-0.5 py-2">
                <dt className="text-sm text-muted">Notes</dt>
                <dd className="whitespace-pre-wrap text-ink-2">{b.notes}</dd>
              </div>
            ) : null}
          </dl>
        ) : (
          <p className="text-sm text-muted">Add a phone number, address and how you know {b.name}.</p>
        )}
      </Card>

      <Card title="ID proofs">
        <DocumentList
          items={documents.map((d) => ({ attachment: d.attachment, title: 'ID proof', note: d.note }))}
          empty={<p className="text-sm text-muted">Photos of Aadhaar, PAN or other ID, stored encrypted.</p>}
          onRemove={async (attId) => {
            await services.lending.removeBorrowerDocument(b.id, attId);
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
                await services.lending.attachBorrowerDocument(b.id, read.data, read.type);
                changed();
                showSnackbar({ text: 'ID proof attached' });
              } catch {
                setError('It could not be attached. Try again.');
              }
            });
          }}
        />
      </Card>

      {s.loans.length > 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Users className="size-4" aria-hidden="true" />
          First lent on {formatDate(s.loans.map((l) => l.investment.openedOn).sort()[0] ?? '')}
        </p>
      ) : null}

      <AddFab label="Lend money" to={`/lent/new?person=${String(b.id)}`} />

      {editing ? (
        <BorrowerSheet
          open
          borrower={b}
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
      {settling ? (
        <SettleSheet
          person={{ personId: b.id, name: b.name, shared: s.shared }}
          onClose={() => {
            setSettling(false);
          }}
          onSaved={() => {
            setSettling(false);
            changed();
            showSnackbar({ text: 'Payment recorded' });
          }}
        />
      ) : null}
    </div>
  );
}
