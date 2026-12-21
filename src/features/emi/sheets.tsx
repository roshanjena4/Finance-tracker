import { useState } from 'react';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { BottomSheet, ConfirmDialog } from '@/components/common/Overlay';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { Switch } from '@/components/common/Switch';
import { CategoryGlyph } from '@/components/finance/CategoryGlyph';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { PickerField } from '@/components/forms/PickerField';
import { TextAreaField } from '@/components/forms/TextAreaField';
import { TextField } from '@/components/forms/TextField';
import { parseReminderDays } from '@/domain/emi/schedule';
import { formatINRInline, parseRupeesToPaise } from '@/domain/money/money';
import {
  CHARGE_LABEL,
  type ChargeInput,
  type ChargeKind,
  type EmiDetail,
  type InstalmentView,
} from '@/services/emi-service';
import { formatDate, todayLocal } from '@/utils/dates';
import { parsePercentBps, rupeesText } from './emi-format';
import { ReminderFields, type ReminderDraft } from './parts';

const SHOWN = new Set(['EmiError', 'BalanceError', 'TransactionError']);
const errorText = (e: unknown, fallback: string) =>
  e instanceof Error && SHOWN.has(e.name) ? e.message : fallback;

function useCategories() {
  return useLoad(async (s) => s.categories.tree('expense'), []);
}

/** Charges kept apart from the EMI, each an expense in the chosen category. */
function ChargeFields({
  kinds,
  values,
  onChange,
  categoryId,
  onCategory,
}: {
  kinds: readonly ChargeKind[];
  values: Partial<Record<ChargeKind, string>>;
  onChange: (kind: ChargeKind, text: string) => void;
  categoryId: number | null;
  onCategory: (id: number) => void;
}) {
  const tree = useCategories();
  const categories =
    tree.status === 'ready' ? tree.data.flatMap((c) => [c, ...c.children]).filter((c) => c.isEnabled) : [];
  return (
    <>
      {kinds.map((k) => (
        <CurrencyField
          key={k}
          label={CHARGE_LABEL[k]}
          value={values[k] ?? ''}
          onValueChange={(t) => {
            onChange(k, t);
          }}
        />
      ))}
      <PickerField
        label="Category for charges"
        options={categories.map((c) => ({
          value: c.id,
          label: c.name,
          indent: c.parentId !== null,
          icon: <CategoryGlyph icon={c.icon} color={c.color} />,
        }))}
        value={categoryId ?? categories.find((c) => /financ|fee|charge|bank/i.test(c.name))?.id ?? null}
        onChange={onCategory}
      />
    </>
  );
}

/** Reads charge texts; null when one is not a valid amount. */
function readCharges(values: Partial<Record<ChargeKind, string>>): ChargeInput[] | null {
  const out: ChargeInput[] = [];
  for (const [kind, text] of Object.entries(values) as [ChargeKind, string][]) {
    if (!text.trim()) continue;
    const r = parseRupeesToPaise(text);
    if (!r.ok) return null;
    if (r.paise > 0) out.push({ kind, amount: r.paise });
  }
  return out;
}

function useChargeCategory(): [number | null, (id: number) => void, () => Promise<number | null>] {
  const [chosen, setChosen] = useState<number | null>(null);
  const { services } = useFinance();
  const resolve = async () => {
    if (chosen !== null) return chosen;
    const all = (await services.categories.tree('expense')).flatMap((c) => [c, ...c.children]);
    return all.find((c) => c.isEnabled && /financ|fee|charge|bank/i.test(c.name))?.id ?? null;
  };
  return [chosen, setChosen, resolve];
}

/**
 * Confirms that an instalment was paid, in full, from the plan's own source (fixed). Asks once
 * more before recording; repeated taps record it once.
 */
export function PaySheet({
  detail,
  instalment,
  onClose,
  onSaved,
}: {
  detail: EmiDetail;
  instalment: InstalmentView;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { services } = useFinance();
  const [date, setDate] = useState(todayLocal());
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const p = detail.plan;
  return (
    <>
      <BottomSheet open title="Confirm EMI payment" onClose={onClose}>
        <div className="grid gap-1">
          {error ? (
            <Banner tone="error" live>
              {error}
            </Banner>
          ) : null}
          <dl className="grid gap-1 pb-2 text-sm">
            {(
              [
                ['Plan', p.name],
                ['Instalment', `${String(instalment.number)} of ${String(p.tenure)}`],
                ['Amount', formatINRInline(instalment.amount)],
                ['Due', formatDate(instalment.dueDate)],
                ['Paid from', `${detail.sourceName} (fixed for this plan)`],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <dt className="text-muted">{k}</dt>
                <dd className="text-right">{v}</dd>
              </div>
            ))}
          </dl>
          <TextField
            label="Payment date"
            type="date"
            required
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
            }}
          />
          <TextField
            label="Payment reference"
            value={reference}
            maxLength={60}
            onChange={(e) => {
              setReference(e.target.value);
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
          <p className="py-1 text-sm text-muted">
            Instalments are paid in full. For an extra payment, use Pay extra.
          </p>
          <Button
            onClick={() => {
              setError(null);
              setConfirming(true);
            }}
          >
            Confirm payment
          </Button>
        </div>
      </BottomSheet>
      <ConfirmDialog
        open={confirming}
        title="Record this EMI payment?"
        confirmLabel="Record payment"
        busy={busy}
        onCancel={() => {
          setConfirming(false);
        }}
        onConfirm={() => {
          if (busy) return;
          setBusy(true);
          services.emi
            .pay(p.id, instalment.id, { date, reference, note })
            .then(onSaved)
            .catch((e: unknown) => {
              setConfirming(false);
              setError(errorText(e, 'It could not be recorded. Nothing was saved; try again.'));
            })
            .finally(() => {
              setBusy(false);
            });
        }}
      >
        {`${formatINRInline(instalment.amount)} from ${detail.sourceName} on ${formatDate(date)}, as EMI ${String(instalment.number)} of ${String(p.tenure)}. It counts as spending.`}
      </ConfirmDialog>
    </>
  );
}

type FailKind = 'bounced' | 'failed';
const FAIL_OPTIONS: readonly { value: FailKind; label: string }[] = [
  { value: 'bounced', label: 'Bounced' },
  { value: 'failed', label: 'Payment failed' },
];

/** Records a bounced or failed instalment and the bank's charges. The instalment stays unpaid. */
export function BounceSheet({
  detail,
  instalment,
  onClose,
  onSaved,
}: {
  detail: EmiDetail;
  instalment: InstalmentView;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { services } = useFinance();
  const [kind, setKind] = useState<FailKind>('bounced');
  const [date, setDate] = useState(todayLocal());
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [charges, setCharges] = useState<Partial<Record<ChargeKind, string>>>({});
  const [category, setCategory, resolveCategory] = useChargeCategory();
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<ChargeInput[] | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <BottomSheet open title={`EMI ${String(instalment.number)} did not go through`} onClose={onClose}>
        <div className="grid gap-1">
          {error ? (
            <Banner tone="error" live>
              {error}
            </Banner>
          ) : null}
          <SegmentedControl label="What happened" options={FAIL_OPTIONS} value={kind} onChange={setKind} />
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
            label="Reason, if known"
            value={reason}
            maxLength={120}
            onChange={(e) => {
              setReason(e.target.value);
            }}
          />
          <ChargeFields
            kinds={['bounce', 'late_fee', 'other']}
            values={charges}
            onChange={(k, t) => {
              setCharges((c) => ({ ...c, [k]: t }));
            }}
            categoryId={category}
            onCategory={setCategory}
          />
          <TextAreaField
            label="Notes"
            value={notes}
            maxLength={300}
            rows={2}
            onChange={(e) => {
              setNotes(e.target.value);
            }}
          />
          <Button
            onClick={() => {
              setError(null);
              const list = readCharges(charges);
              if (!list) {
                setError('Check the charges.');
                return;
              }
              setConfirming(list);
            }}
          >
            Save
          </Button>
        </div>
      </BottomSheet>
      <ConfirmDialog
        open={confirming !== null}
        title={kind === 'bounced' ? 'Record this bounce?' : 'Record this failed payment?'}
        confirmLabel="Record it"
        busy={busy}
        onCancel={() => {
          setConfirming(null);
        }}
        onConfirm={() => {
          if (!confirming || busy) return;
          setBusy(true);
          void (async () => {
            try {
              await services.emi.bounce(detail.plan.id, instalment.id, {
                date,
                kind,
                reason,
                notes,
                charges: confirming,
                chargeCategoryId: confirming.length > 0 ? await resolveCategory() : null,
              });
              void services.notifications.emiBounced(detail.plan.id, instalment.id).catch(() => undefined);
              onSaved();
            } catch (e) {
              setConfirming(null);
              setError(errorText(e, 'It could not be saved. Try again.'));
            } finally {
              setBusy(false);
            }
          })();
        }}
      >
        {confirming
          ? `EMI ${String(instalment.number)} stays unpaid on ${formatDate(instalment.dueDate)}; pay it again and confirm it when it goes through.${
              confirming.length > 0
                ? ` ${formatINRInline(confirming.reduce((s, c) => s + c.amount, 0))} of charges is recorded as spending from ${detail.sourceName}.`
                : ''
            }`
          : ''}
      </ConfirmDialog>
    </>
  );
}

/** Moves one unpaid instalment to a new date. Its original date stays in the history. */
export function RescheduleSheet({
  detail,
  instalment,
  onClose,
  onSaved,
}: {
  detail: EmiDetail;
  instalment: InstalmentView;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { services } = useFinance();
  const [date, setDate] = useState(instalment.dueDate);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <BottomSheet open title={`Reschedule EMI ${String(instalment.number)}`} onClose={onClose}>
      <form
        className="grid gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          services.emi
            .reschedule(detail.plan.id, instalment.id, date, reason)
            .then(onSaved)
            .catch((err: unknown) => {
              setError(errorText(err, 'It could not be saved. Try again.'));
            })
            .finally(() => {
              setBusy(false);
            });
        }}
      >
        {error ? (
          <Banner tone="error" live>
            {error}
          </Banner>
        ) : null}
        <p className="pb-1 text-sm text-ink-2">
          Originally due {formatDate(instalment.originalDueDate)}. Only this instalment moves.
        </p>
        <TextField
          label="New date"
          type="date"
          required
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
          }}
        />
        <TextField
          label="Reason"
          value={reason}
          maxLength={120}
          onChange={(e) => {
            setReason(e.target.value);
          }}
        />
        <Button type="submit" loading={busy} loadingLabel="Saving">
          Save date
        </Button>
      </form>
    </BottomSheet>
  );
}

type ReviseMode = 'tenure' | 'emi';
const REVISE_OPTIONS: readonly { value: ReviseMode; label: string }[] = [
  { value: 'tenure', label: 'Fewer months' },
  { value: 'emi', label: 'Lower EMI' },
];

/** An extra payment towards the principal, and the lender's revised schedule as they gave it. */
export function PrepaySheet({
  detail,
  onClose,
  onSaved,
}: {
  detail: EmiDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { services } = useFinance();
  const p = detail.plan;
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayLocal());
  const [mode, setMode] = useState<ReviseMode>('tenure');
  const [remaining, setRemaining] = useState('');
  const [emi, setEmi] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{ amount: number; remaining: number; emi: number } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const future = detail.schedule.filter((i) => i.status === 'pending' && i.dueDate > date);

  return (
    <>
      <BottomSheet open title="Pay extra towards the principal" onClose={onClose}>
        <div className="grid gap-1">
          {error ? (
            <Banner tone="error" live>
              {error}
            </Banner>
          ) : null}
          <p className="pb-1 text-sm text-ink-2">
            Separate from the monthly EMI; no instalment is marked paid. Paid from {detail.sourceName}. Enter
            the revised terms your {p.emiType === 'bank_loan' ? 'bank' : 'lender'} gives you.
          </p>
          <CurrencyField label="Extra payment" required value={amount} onValueChange={setAmount} />
          <TextField
            label="Payment date"
            type="date"
            required
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
            }}
          />
          <SegmentedControl
            label="Revised schedule"
            options={REVISE_OPTIONS}
            value={mode}
            onChange={setMode}
          />
          {mode === 'tenure' ? (
            <TextField
              label="Instalments left after this"
              required
              inputMode="numeric"
              value={remaining}
              help={`Now ${String(future.length)} of ${formatINRInline(p.emi)}; the EMI stays the same.`}
              onChange={(e) => {
                setRemaining(e.target.value.replace(/\D/g, '').slice(0, 3));
              }}
            />
          ) : (
            <CurrencyField
              label="Revised EMI"
              required
              value={emi}
              help={`For the same ${String(future.length)} instalments, now ${formatINRInline(p.emi)} each.`}
              onValueChange={setEmi}
            />
          )}
          <TextField
            label="Payment reference"
            value={reference}
            maxLength={60}
            onChange={(e) => {
              setReference(e.target.value);
            }}
          />
          <TextAreaField
            label="Notes"
            value={notes}
            maxLength={300}
            rows={2}
            onChange={(e) => {
              setNotes(e.target.value);
            }}
          />
          <Button
            onClick={() => {
              setError(null);
              const a = parseRupeesToPaise(amount);
              if (!a.ok || a.paise === 0) {
                setError('Enter the extra payment.');
                return;
              }
              if (mode === 'tenure') {
                const n = Number(remaining);
                if (!Number.isInteger(n) || n < 1 || n > future.length) {
                  setError(`Enter the instalments left, from 1 to ${String(future.length)}.`);
                  return;
                }
                setConfirming({ amount: a.paise, remaining: n, emi: p.emi });
              } else {
                const e = parseRupeesToPaise(emi);
                if (!e.ok || e.paise === 0) {
                  setError('Enter the revised EMI.');
                  return;
                }
                setConfirming({ amount: a.paise, remaining: future.length, emi: e.paise });
              }
            }}
          >
            Review
          </Button>
        </div>
      </BottomSheet>
      <ConfirmDialog
        open={confirming !== null}
        title="Record the extra payment?"
        confirmLabel="Record payment"
        busy={busy}
        onCancel={() => {
          setConfirming(null);
        }}
        onConfirm={() => {
          if (!confirming || busy) return;
          setBusy(true);
          services.emi
            .prepay(p.id, {
              date,
              amount: confirming.amount,
              reference,
              notes,
              revise:
                mode === 'tenure'
                  ? { mode: 'tenure', remaining: confirming.remaining }
                  : { mode: 'emi', emi: confirming.emi },
            })
            .then(onSaved)
            .catch((e: unknown) => {
              setConfirming(null);
              setError(errorText(e, 'It could not be saved. Try again.'));
            })
            .finally(() => {
              setBusy(false);
            });
        }}
      >
        {confirming
          ? `${formatINRInline(confirming.amount)} from ${detail.sourceName} on ${formatDate(date)}, counted as spending. Then ${String(confirming.remaining)} instalments of ${formatINRInline(confirming.emi)} (${formatINRInline(confirming.remaining * confirming.emi)} in all) replace the ${String(future.length)} still to come; the old schedule is kept in the history.`
          : ''}
      </ConfirmDialog>
    </>
  );
}

/** Closes the plan with the lender's settlement figure, and any foreclosure charges. */
export function CloseEarlySheet({
  detail,
  onClose,
  onSaved,
}: {
  detail: EmiDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { services } = useFinance();
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayLocal());
  const [charges, setCharges] = useState<Partial<Record<ChargeKind, string>>>({});
  const [category, setCategory, resolveCategory] = useChargeCategory();
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{ settlement: number; charges: ChargeInput[] } | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <BottomSheet open title="Close early" onClose={onClose}>
        <div className="grid gap-1">
          {error ? (
            <Banner tone="error" live>
              {error}
            </Banner>
          ) : null}
          <p className="pb-1 text-sm text-ink-2">
            {formatINRInline(detail.outstanding)} is left in {detail.remainingCount} instalments. Enter the
            settlement your lender asked for; the app does not work it out.
          </p>
          <CurrencyField label="Settlement amount" required value={amount} onValueChange={setAmount} />
          <TextField
            label="Closure date"
            type="date"
            required
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
            }}
          />
          <ChargeFields
            kinds={['foreclosure', 'other']}
            values={charges}
            onChange={(k, t) => {
              setCharges((c) => ({ ...c, [k]: t }));
            }}
            categoryId={category}
            onCategory={setCategory}
          />
          <TextField
            label="Payment reference"
            value={reference}
            maxLength={60}
            onChange={(e) => {
              setReference(e.target.value);
            }}
          />
          <TextAreaField
            label="Notes"
            value={notes}
            maxLength={300}
            rows={2}
            onChange={(e) => {
              setNotes(e.target.value);
            }}
          />
          <Button
            onClick={() => {
              setError(null);
              const s = parseRupeesToPaise(amount);
              const list = readCharges(charges);
              if (!s.ok || s.paise === 0) {
                setError('Enter the settlement amount.');
                return;
              }
              if (!list) {
                setError('Check the charges.');
                return;
              }
              setConfirming({ settlement: s.paise, charges: list });
            }}
          >
            Review
          </Button>
        </div>
      </BottomSheet>
      <ConfirmDialog
        open={confirming !== null}
        title="Close this plan early?"
        confirmLabel="Close plan"
        destructive
        busy={busy}
        onCancel={() => {
          setConfirming(null);
        }}
        onConfirm={() => {
          if (!confirming || busy) return;
          setBusy(true);
          void (async () => {
            try {
              await services.emi.closeEarly(detail.plan.id, {
                date,
                settlement: confirming.settlement,
                charges: confirming.charges,
                chargeCategoryId: confirming.charges.length > 0 ? await resolveCategory() : null,
                reference,
                notes,
              });
              onSaved();
            } catch (e) {
              setConfirming(null);
              setError(errorText(e, 'It could not be saved. Try again.'));
            } finally {
              setBusy(false);
            }
          })();
        }}
      >
        {confirming
          ? `${formatINRInline(confirming.settlement)}${
              confirming.charges.length > 0
                ? ` and ${formatINRInline(confirming.charges.reduce((s, c) => s + c.amount, 0))} of charges`
                : ''
            } from ${detail.sourceName} on ${formatDate(date)}, counted as spending. The ${String(detail.remainingCount)} unpaid instalments are closed and reminders stop. Its history is kept. This can’t be undone.`
          : ''}
      </ConfirmDialog>
    </>
  );
}

/** Plan details that may change: name, lender, category, EMI and day (unpaid only), interest, notes. */
export function EditPlanSheet({
  detail,
  onClose,
  onSaved,
}: {
  detail: EmiDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { services } = useFinance();
  const tree = useCategories();
  const p = detail.plan;
  const [name, setName] = useState(p.name);
  const [lender, setLender] = useState(p.lender ?? '');
  const [categoryId, setCategoryId] = useState(p.categoryId);
  const [emi, setEmi] = useState(rupeesText(p.emi));
  const [payDay, setPayDay] = useState(p.payDay);
  const [rate, setRate] = useState(p.annualRateBps !== null ? String(p.annualRateBps / 100) : '');
  const [interest, setInterest] = useState(rupeesText(p.totalInterest));
  const [fee, setFee] = useState(rupeesText(p.processingFee));
  const [other, setOther] = useState(rupeesText(p.otherCharges));
  const [notes, setNotes] = useState(p.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const categories =
    tree.status === 'ready' ? tree.data.flatMap((c) => [c, ...c.children]).filter((c) => c.isEnabled) : [];
  const money = (t: string): number | null | 'invalid' => {
    if (!t.trim()) return null;
    const r = parseRupeesToPaise(t);
    return r.ok ? r.paise : 'invalid';
  };
  return (
    <BottomSheet open title="Edit plan" onClose={onClose}>
      <form
        className="grid gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          const em = money(emi);
          const bps = parsePercentBps(rate);
          const ti = money(interest);
          const pf = money(fee);
          const oc = money(other);
          if (em === null || em === 'invalid' || em === 0) {
            setError('Enter the EMI amount.');
            return;
          }
          if (bps === 'invalid' || ti === 'invalid' || pf === 'invalid' || oc === 'invalid') {
            setError('Check the amounts and the rate.');
            return;
          }
          setBusy(true);
          services.emi
            .update(p.id, {
              name,
              lender,
              categoryId,
              emi: em,
              payDay,
              annualRateBps: bps,
              totalInterest: ti,
              processingFee: pf,
              otherCharges: oc,
              notes,
            })
            .then(onSaved)
            .catch((err: unknown) => {
              setError(errorText(err, 'It could not be saved. Try again.'));
            })
            .finally(() => {
              setBusy(false);
            });
        }}
      >
        {error ? (
          <Banner tone="error" live>
            {error}
          </Banner>
        ) : null}
        <TextField
          label="Product or purchase"
          required
          value={name}
          maxLength={80}
          onChange={(e) => {
            setName(e.target.value);
          }}
        />
        <TextField
          label="Lender"
          value={lender}
          maxLength={60}
          onChange={(e) => {
            setLender(e.target.value);
          }}
        />
        <PickerField
          label="Category"
          required
          options={categories.map((c) => ({
            value: c.id,
            label: c.name,
            indent: c.parentId !== null,
            icon: <CategoryGlyph icon={c.icon} color={c.color} />,
          }))}
          value={categoryId}
          onChange={setCategoryId}
        />
        <CurrencyField
          label="EMI amount"
          required
          value={emi}
          help="Applies to unpaid instalments only."
          onValueChange={setEmi}
        />
        <PickerField
          label="Monthly payment day"
          required
          options={Array.from({ length: 31 }, (_, i) => ({ value: i + 1, label: String(i + 1) }))}
          value={payDay}
          onChange={setPayDay}
        />
        <TextField
          label="Interest rate a year"
          inputMode="decimal"
          suffix="%"
          value={rate}
          onChange={(e) => {
            setRate(e.target.value);
          }}
        />
        <CurrencyField label="Total interest" value={interest} onValueChange={setInterest} />
        <CurrencyField label="Processing fee" value={fee} onValueChange={setFee} />
        <CurrencyField label="Other charges" value={other} onValueChange={setOther} />
        <TextAreaField
          label="Notes"
          value={notes}
          maxLength={2000}
          onChange={(e) => {
            setNotes(e.target.value);
          }}
        />
        <p className="py-1 text-sm text-muted">
          Paid instalments never change. The payment source is fixed for the plan.
        </p>
        <Button type="submit" loading={busy} loadingLabel="Saving">
          Save changes
        </Button>
      </form>
    </BottomSheet>
  );
}

/** The plan's reminders: on or off, paused, which days before, the time, daily while overdue. */
export function RemindersSheet({
  detail,
  onClose,
  onSaved,
}: {
  detail: EmiDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { services } = useFinance();
  const r = detail.plan.reminders;
  const [on, setOn] = useState(r.on);
  const [paused, setPaused] = useState(r.paused);
  const [draft, setDraft] = useState<ReminderDraft>({
    days: parseReminderDays(r.days),
    time: r.time,
    overdueDaily: r.overdueDaily,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <BottomSheet open title="Reminders" onClose={onClose}>
      <div className="grid gap-2">
        {error ? (
          <Banner tone="error" live>
            {error}
          </Banner>
        ) : null}
        <Switch label="Reminders for this plan" checked={on} onChange={setOn} />
        {on ? (
          <>
            <Switch
              label="Pause for now"
              description="Keeps your settings; nothing is sent until you resume."
              checked={paused}
              onChange={setPaused}
            />
            <ReminderFields value={draft} onChange={setDraft} />
          </>
        ) : null}
        <Button
          loading={busy}
          loadingLabel="Saving"
          onClick={() => {
            setBusy(true);
            setError(null);
            services.emi
              .setReminders(detail.plan.id, {
                on,
                paused,
                days: draft.days.join(','),
                time: draft.time,
                overdueDaily: draft.overdueDaily,
              })
              .then(onSaved)
              .catch((e: unknown) => {
                setError(errorText(e, 'It could not be saved. Try again.'));
              })
              .finally(() => {
                setBusy(false);
              });
          }}
        >
          Save reminders
        </Button>
      </div>
    </BottomSheet>
  );
}
