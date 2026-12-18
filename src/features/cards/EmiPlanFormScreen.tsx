import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { PAGE_SIZE } from '@/services/transaction-service';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { FormActionBar } from '@/components/layout/FormActionBar';
import { ErrorState } from '@/components/common/ErrorState';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { PickerField } from '@/components/forms/PickerField';
import { TextField } from '@/components/forms/TextField';
import { firstStatementOnOrAfter, statementDateAfterMonths } from '@/domain/cards/cycles';
import { emiSchedule } from '@/domain/cards/emi';
import { formatINR, parseRupeesToPaise } from '@/domain/money/money';
import { formatDate, todayLocal } from '@/utils/dates';
import { percentToBps } from '@/utils/percent';

const MONTHS = [3, 6, 9, 12, 18, 24, 36].map((m) => ({ value: m, label: `${String(m)} months` }));

export function EmiPlanFormScreen() {
  const { id } = useParams();
  const cardId = Number(id);
  const today = todayLocal();
  const data = useLoad(
    async (s) => ({
      card: await s.accounts.get(cardId),
      // Every purchase on the card, not just the latest page (a plan can be made for an older one).
      purchases: await (async () => {
        const all = [];
        for (let page = 0; page < 40; page += 1) {
          const rows = await s.transactions.list({ accountId: cardId, type: 'expense' }, page);
          all.push(...rows);
          if (rows.length < PAGE_SIZE) break;
        }
        return all;
      })(),
    }),
    [cardId],
  );
  if (data.status === 'loading') return <SkeletonRows count={4} label="Loading" />;
  const statementDay = data.status === 'ready' ? (data.data.card?.statementDay ?? null) : null;
  if (data.status === 'error' || statementDay === null) {
    return <ErrorState title="This card could not load" message="Your data is safe. Try again." />;
  }
  return (
    <EmiForm cardId={cardId} statementDay={statementDay} purchases={data.data.purchases} today={today} />
  );
}

function EmiForm({
  cardId,
  statementDay,
  purchases,
  today,
}: {
  cardId: number;
  statementDay: number;
  purchases: {
    id: number;
    amount: number;
    merchant: string | null;
    description: string | null;
    categoryName: string | null;
    date: string;
  }[];
  today: string;
}) {
  const { services, changed } = useFinance();
  const navigate = useNavigate();
  const showSnackbar = useSnackbar();
  const next = firstStatementOnOrAfter(today, statementDay);
  const statementOptions = Array.from({ length: 4 }, (_, i) => {
    const date = statementDateAfterMonths(next, statementDay, i);
    return { value: date, label: formatDate(date) };
  });
  const [purchaseId, setPurchaseId] = useState<number | null>(null);
  const [description, setDescription] = useState('');
  const [principal, setPrincipal] = useState('');
  const [months, setMonths] = useState(6);
  const [rate, setRate] = useState('15');
  const [gst, setGst] = useState('18');
  const [first, setFirst] = useState(next);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const p = parseRupeesToPaise(principal);
  const rateBps = percentToBps(rate);
  const gstBps = percentToBps(gst);
  let schedule: ReturnType<typeof emiSchedule> | null = null;
  if (p.ok && p.paise > 0 && rateBps !== null && gstBps !== null && rateBps <= 10_000 && gstBps <= 5_000) {
    schedule = emiSchedule({ principal: p.paise, months, annualRateBps: rateBps, gstRateBps: gstBps });
  }

  return (
    <div className="grid gap-2 pb-8 pt-2">
      <p className="text-sm text-ink-2">
        The purchase stays one expense. The plan only changes how much of it each statement bills, and adds
        the bank’s interest and GST.
      </p>
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      <PickerField
        label="Purchase converted"
        options={purchases.map((t) => ({
          value: t.id,
          label: t.merchant ?? t.description ?? t.categoryName ?? 'Purchase',
          detail: `${formatINR(t.amount)} on ${formatDate(t.date)}`,
        }))}
        value={purchaseId}
        onChange={(v) => {
          setPurchaseId(v);
          const t = purchases.find((x) => x.id === v);
          if (t) {
            setDescription(t.merchant ?? t.description ?? t.categoryName ?? '');
            setPrincipal((t.amount / 100).toFixed(2));
          }
        }}
        help="Optional, but it links the plan to what you bought."
      />
      <TextField
        label="Description"
        required
        value={description}
        maxLength={100}
        onChange={(e) => {
          setDescription(e.target.value);
        }}
      />
      <CurrencyField
        label="Amount converted"
        required
        value={principal}
        onValueChange={(text) => {
          setPrincipal(text);
        }}
      />
      <PickerField
        label="Months"
        required
        searchable={false}
        options={MONTHS}
        value={months}
        onChange={setMonths}
      />
      <div className="grid grid-cols-2 gap-2">
        <TextField
          label="Interest a year (%)"
          required
          inputMode="decimal"
          value={rate}
          onChange={(e) => {
            setRate(e.target.value);
          }}
          help="0 for a no-cost EMI"
        />
        <TextField
          label="GST on interest (%)"
          required
          inputMode="decimal"
          value={gst}
          onChange={(e) => {
            setGst(e.target.value);
          }}
        />
      </div>
      <PickerField
        label="First instalment on the statement of"
        required
        searchable={false}
        options={statementOptions}
        value={first}
        onChange={setFirst}
      />

      {schedule ? (
        <section aria-labelledby="schedule-heading" className="grid gap-1">
          <h2 id="schedule-heading" className="text-md">
            Schedule
          </h2>
          <div className="overflow-x-auto">
            <table className="num w-full text-sm">
              <thead>
                <tr className="border-b border-rule text-left text-muted">
                  <th className="py-2 font-medium">#</th>
                  <th className="py-2 text-right font-medium">Principal</th>
                  <th className="py-2 text-right font-medium">Interest</th>
                  <th className="py-2 text-right font-medium">GST</th>
                </tr>
              </thead>
              <tbody>
                {schedule.map((row) => (
                  <tr key={row.number} className="border-b border-rule">
                    <td className="py-2">{row.number}</td>
                    <td className="py-2 text-right">{formatINR(row.principal)}</td>
                    <td className="py-2 text-right">{formatINR(row.interest)}</td>
                    <td className="py-2 text-right">{formatINR(row.gst)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-muted">Check these against your bank’s EMI schedule before saving.</p>
        </section>
      ) : null}

      <FormActionBar>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => {
            void navigate(-1);
          }}
        >
          Cancel
        </Button>
        <Button
          loading={busy}
          loadingLabel="Saving"
          onClick={() => {
            setError(null);
            if (!p.ok || p.paise === 0) {
              setError('Enter the amount converted.');
              return;
            }
            if (rateBps === null || gstBps === null) {
              setError('Enter the rates as numbers, for example 15 or 15.5.');
              return;
            }
            setBusy(true);
            services.cards
              .createEmiPlan({
                cardId,
                description,
                principal: p.paise,
                months,
                annualRateBps: rateBps,
                gstRateBps: gstBps,
                firstStatementDate: first,
                purchaseTransactionId: purchaseId,
              })
              .then(() => {
                changed();
                showSnackbar({ text: 'EMI plan saved' });
                void navigate(-1);
              })
              .catch((e: unknown) => {
                setError(
                  e instanceof Error && (e.name === 'CardError' || e.name === 'BalanceError')
                    ? e.message
                    : 'The plan could not be saved.',
                );
                setBusy(false);
              });
          }}
        >
          Save EMI plan
        </Button>
      </FormActionBar>
    </div>
  );
}
