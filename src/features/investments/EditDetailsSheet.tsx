import { useState } from 'react';
import { useFinance } from '@/app/data/finance-context';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { BottomSheet } from '@/components/common/Overlay';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { TextField } from '@/components/forms/TextField';
import { groupIndian, parseRupeesToPaise } from '@/domain/money/money';
import type { InvestmentRecord } from '@/services/investment-service';

function paiseToText(paise: number | null): string {
  if (paise === null) return '';
  const rupees = groupIndian(String(Math.trunc(paise / 100)));
  return paise % 100 === 0 ? rupees : `${rupees}.${String(paise % 100).padStart(2, '0')}`;
}

/**
 * Corrects a holding's descriptive details (name, institution, rate, maturity, notes). Amounts
 * already recorded are not touched: those change only through their events.
 */
export function EditDetailsSheet({
  investment: inv,
  onClose,
  onSaved,
}: {
  investment: InvestmentRecord;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { services } = useFinance();
  const [name, setName] = useState(inv.name);
  const [institution, setInstitution] = useState(inv.institution ?? '');
  const [symbol, setSymbol] = useState(inv.symbol ?? '');
  const [rate, setRate] = useState(inv.interestRateBps === null ? '' : String(inv.interestRateBps / 100));
  const [maturityDate, setMaturityDate] = useState(inv.maturityDate ?? '');
  const [maturityAmount, setMaturityAmount] = useState(paiseToText(inv.maturityAmountPaise));
  const [installment, setInstallment] = useState(paiseToText(inv.installmentPaise));
  const [repaymentDate, setRepaymentDate] = useState(inv.expectedRepaymentDate ?? '');
  const [notes, setNotes] = useState(inv.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const t = inv.type;
  const market = t === 'stock' || t === 'mutual_fund';
  const deposit = t === 'fixed_deposit' || t === 'recurring_deposit';
  const hasRate = deposit || t === 'ppf' || t === 'epf' || t === 'loan_given';

  const money = (text: string): number | null | 'bad' => {
    if (text.trim() === '') return null;
    const p = parseRupeesToPaise(text);
    return p.ok ? p.paise : 'bad';
  };

  const save = async () => {
    setError(null);
    const ratePercent = rate.trim() === '' ? null : Number(rate);
    if (ratePercent !== null && (!Number.isFinite(ratePercent) || ratePercent < 0 || ratePercent > 100)) {
      setError('Enter an interest rate from 0 to 100%, or leave it empty.');
      return;
    }
    const maturity = money(maturityAmount);
    const inst = money(installment);
    if (maturity === 'bad' || inst === 'bad') {
      setError('Check the amounts.');
      return;
    }
    setBusy(true);
    try {
      await services.investments.updateDetails(inv.id, {
        name,
        institution,
        symbol,
        notes,
        // An empty field clears the value (the service stores undefined as no value).
        interestRateBps: ratePercent === null ? undefined : Math.round(ratePercent * 100),
        maturityDate: maturityDate || undefined,
        maturityAmountPaise: maturity ?? undefined,
        installmentPaise: inst ?? undefined,
        expectedRepaymentDate: repaymentDate || undefined,
      });
      onSaved();
    } catch (e) {
      setError(
        e instanceof Error && (e.name === 'InvestmentError' || e.name === 'BalanceError')
          ? e.message
          : 'The details could not be saved.',
      );
      setBusy(false);
    }
  };

  return (
    <BottomSheet open title="Edit details" onClose={onClose}>
      <div className="grid gap-1">
        {error ? (
          <Banner tone="error" live>
            {error}
          </Banner>
        ) : null}
        <TextField
          label="Name"
          required
          value={name}
          maxLength={100}
          onChange={(e) => {
            setName(e.target.value);
          }}
        />
        <TextField
          label={t === 'loan_given' ? 'Description' : 'Institution'}
          value={institution}
          maxLength={100}
          onChange={(e) => {
            setInstitution(e.target.value);
          }}
        />
        {market ? (
          <TextField
            label="Symbol or scheme code"
            value={symbol}
            maxLength={40}
            onChange={(e) => {
              setSymbol(e.target.value);
            }}
          />
        ) : null}
        {hasRate ? (
          <TextField
            label="Interest rate"
            inputMode="decimal"
            suffix="% a year"
            value={rate}
            maxLength={6}
            onChange={(e) => {
              setRate(e.target.value.replace(/[^\d.]/g, ''));
            }}
          />
        ) : null}
        {deposit ? (
          <>
            <TextField
              label="Maturity date"
              type="date"
              value={maturityDate}
              onChange={(e) => {
                setMaturityDate(e.target.value);
              }}
            />
            <CurrencyField
              label="Maturity amount"
              value={maturityAmount}
              onValueChange={(v) => {
                setMaturityAmount(v);
              }}
            />
          </>
        ) : null}
        {t === 'recurring_deposit' ? (
          <CurrencyField
            label="Monthly instalment"
            value={installment}
            onValueChange={(v) => {
              setInstallment(v);
            }}
          />
        ) : null}
        {t === 'loan_given' ? (
          <TextField
            label="Expected repayment date"
            type="date"
            value={repaymentDate}
            onChange={(e) => {
              setRepaymentDate(e.target.value);
            }}
          />
        ) : null}
        <TextField
          label="Notes"
          value={notes}
          maxLength={1000}
          onChange={(e) => {
            setNotes(e.target.value);
          }}
        />
        <p className="py-2 text-sm text-muted">
          Amounts already recorded do not change here; change them through their entries in History.
        </p>
        <Button loading={busy} loadingLabel="Saving" onClick={() => void save()}>
          Save details
        </Button>
      </div>
    </BottomSheet>
  );
}
