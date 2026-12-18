import { useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { FormActionBar } from '@/components/layout/FormActionBar';
import { ErrorState } from '@/components/common/ErrorState';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { INVESTMENT_TYPE_LABEL } from '@/components/finance/labels';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { PickerField } from '@/components/forms/PickerField';
import { TextAreaField } from '@/components/forms/TextAreaField';
import { TextField } from '@/components/forms/TextField';
import {
  INVESTMENT_TYPES,
  PURITIES,
  parseUnits,
  type InvestmentType,
  type Metal,
} from '@/domain/investments/types';
import { formatINR, parseRupeesToPaise } from '@/domain/money/money';
import { methodFitsAccount } from '@/domain/transactions/types';
import type { AccountWithBalance } from '@/services/account-service';
import type { CategoryNode } from '@/services/category-service';
import {
  InvestmentService,
  type CreateInvestmentInput,
  type InitialFunding,
} from '@/services/investment-service';
import type { PaymentMethodRecord } from '@/services/payment-method-service';
import { todayLocal } from '@/utils/dates';
import { percentToBps } from '@/utils/percent';

type Funding = 'account' | 'existing' | 'salary';

const INSTITUTION_LABEL: Partial<Record<InvestmentType, string>> = {
  stock: 'Broker',
  mutual_fund: 'Fund house or platform',
  physical_metal: 'Jeweller',
  fixed_deposit: 'Bank',
  recurring_deposit: 'Bank',
  ppf: 'Bank or post office',
  epf: 'Employer',
};

const OPTIONAL_INITIAL: readonly InvestmentType[] = ['recurring_deposit', 'ppf', 'epf'];

function amountLabel(type: InvestmentType, funding: Funding): string {
  if (type === 'loan_given') return 'Amount lent';
  if (type === 'fixed_deposit') return 'Principal';
  if (funding === 'existing')
    return type === 'ppf' || type === 'epf' || type === 'recurring_deposit'
      ? 'Balance today'
      : 'What you paid for it';
  if (type === 'physical_metal') return 'Total paid';
  if (type === 'recurring_deposit') return 'First instalment';
  if (type === 'ppf' || type === 'epf') return 'First contribution';
  return 'Amount paid';
}

function grams(text: string): number | null {
  const m = /^(\d{1,6})(?:\.(\d{1,3}))?$/.exec(text.trim());
  if (!m) return null;
  const mg = Number(m[1]) * 1000 + Number((m[2] ?? '').padEnd(3, '0'));
  return mg > 0 ? mg : null;
}

const paise = (text: string): number | null => {
  if (!text.trim()) return null;
  const p = parseRupeesToPaise(text);
  return p.ok ? p.paise : null;
};

export function InvestmentFormScreen() {
  const [params] = useSearchParams();
  const t = params.get('type');
  const type = INVESTMENT_TYPES.find((x) => x === t);
  const ref = useLoad(
    async (s) => ({
      accounts: await s.accounts.list(),
      methods: await s.methods.list(),
      categories: await s.categories.tree('income'),
    }),
    [],
  );
  // Loans given have their own form under Wealth › Lent (December 2026).
  if (type === 'loan_given') return <Navigate to="/lent/new" replace />;
  if (!type)
    return <ErrorState title="Choose what to add" message="Go back and pick a kind of investment." />;
  if (ref.status === 'loading') return <SkeletonRows count={5} label="Loading the form" />;
  if (ref.status === 'error')
    return (
      <ErrorState
        title="The form could not open"
        message="Your data is safe. Try again."
        onRetry={ref.retry}
      />
    );
  return <InvestmentForm type={type} reference={ref.data} />;
}

function InvestmentForm({
  type,
  reference,
}: {
  type: InvestmentType;
  reference: { accounts: AccountWithBalance[]; methods: PaymentMethodRecord[]; categories: CategoryNode[] };
}) {
  const { services, changed } = useFinance();
  const navigate = useNavigate();
  const location = useLocation();
  const showSnackbar = useSnackbar();
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [symbol, setSymbol] = useState('');
  const [person, setPerson] = useState('');
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState(todayLocal());
  const [funding, setFunding] = useState<Funding>('account');
  const [amount, setAmount] = useState('');
  const [units, setUnits] = useState('');
  const [accountId, setAccountId] = useState<number | null>(null);
  const [methodId, setMethodId] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(reference.categories[0]?.id ?? null);
  const [metal, setMetal] = useState<Metal>('gold');
  const [purity, setPurity] = useState('22K');
  const [weight, setWeight] = useState('');
  const [rate, setRate] = useState('');
  const [making, setMaking] = useState('');
  const [gst, setGst] = useState('');
  const [interest, setInterest] = useState('');
  const [maturityDate, setMaturityDate] = useState('');
  const [maturityAmount, setMaturityAmount] = useState('');
  const [installment, setInstallment] = useState('');
  const [repayBy, setRepayBy] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const accounts = reference.accounts.filter((a) => a.isActive && a.kind !== 'credit_card');
  const account = accounts.find((a) => a.id === accountId);
  const methods = reference.methods.filter(
    (m) => m.isEnabled && (!account || methodFitsAccount(m.kind, account.kind)),
  );
  const fundingOptions = [
    { value: 'account' as const, label: type === 'loan_given' ? 'Paid from an account' : 'Paid now' },
    { value: 'existing' as const, label: 'Already have it' },
    ...(type === 'epf' ? [{ value: 'salary' as const, label: 'From salary' }] : []),
  ];
  const mg = grams(weight);
  const metalSuggested =
    type === 'physical_metal' && mg !== null && paise(rate) !== null
      ? InvestmentService.metalTotal({
          weightMg: mg,
          ratePerGramPaise: paise(rate) ?? 0,
          makingPaise: paise(making) ?? 0,
          gstPaise: paise(gst) ?? 0,
        })
      : null;
  const market = type === 'stock' || type === 'mutual_fund';

  const leave = () => {
    if (location.key !== 'default') void navigate(-1);
    else void navigate('/investments', { replace: true });
  };

  const submit = async () => {
    setError(null);
    const value = paise(amount) ?? (type === 'physical_metal' ? metalSuggested : null);
    const unitsMilli = market ? parseUnits(units) : null;
    if (!name.trim() && type !== 'loan_given') {
      setError('Enter a name.');
      return;
    }
    if (type === 'loan_given' && !person.trim()) {
      setError('Enter who you lent to.');
      return;
    }
    if (type === 'physical_metal' && mg === null) {
      setError('Enter the weight in grams, for example 10.5.');
      return;
    }
    if (market && unitsMilli === null) {
      setError('Enter the number of units, up to three decimals.');
      return;
    }
    const needsInitial = !OPTIONAL_INITIAL.includes(type);
    if (needsInitial && (value === null || value === 0)) {
      setError(`Enter the ${amountLabel(type, funding).toLowerCase()}.`);
      return;
    }
    if (value !== null && value > 0 && funding === 'account' && (accountId === null || methodId === null)) {
      setError('Choose the account it was paid from and how.');
      return;
    }
    if (value !== null && value > 0 && funding === 'salary' && categoryId === null) {
      setError('Choose an income category.');
      return;
    }
    const interestBps = interest.trim() ? percentToBps(interest) : null;
    if (interest.trim() && interestBps === null) {
      setError('Enter the interest rate as a number, for example 7.25.');
      return;
    }

    let initial: InitialFunding | null = null;
    if (value !== null && value > 0) {
      if (funding === 'account' && accountId !== null && methodId !== null)
        initial = { funding, date, amount: value, accountId, paymentMethodId: methodId, unitsMilli };
      else if (funding === 'salary' && categoryId !== null)
        initial = { funding, date, amount: value, categoryId };
      else initial = { funding: 'existing', date, amount: value, unitsMilli };
    }
    const input: CreateInvestmentInput = {
      type,
      name: type === 'loan_given' && !name.trim() ? `Loan to ${person.trim()}` : name,
      institution,
      symbol,
      notes,
      openedOn: date,
      personName: person,
      ...(type === 'physical_metal'
        ? {
            metal,
            purity,
            ...(mg !== null ? { weightMg: mg } : {}),
            ...(paise(rate) !== null ? { ratePerGramPaise: paise(rate) ?? 0 } : {}),
            ...(paise(making) !== null ? { makingChargesPaise: paise(making) ?? 0 } : {}),
            ...(paise(gst) !== null ? { gstPaise: paise(gst) ?? 0 } : {}),
          }
        : {}),
      ...(interestBps !== null ? { interestRateBps: interestBps } : {}),
      ...(maturityDate ? { maturityDate } : {}),
      ...(paise(maturityAmount) !== null ? { maturityAmountPaise: paise(maturityAmount) ?? 0 } : {}),
      ...(paise(installment) !== null ? { installmentPaise: paise(installment) ?? 0 } : {}),
      ...(repayBy ? { expectedRepaymentDate: repayBy } : {}),
      initial,
    };
    setBusy(true);
    try {
      const id = await services.investments.create(input);
      changed();
      showSnackbar({
        text: 'Saved',
        action: { label: 'View', onAction: () => void navigate(`/investments/${String(id)}`) },
      });
      leave();
    } catch (e) {
      setError(
        e instanceof Error && (e.name === 'InvestmentError' || e.name === 'BalanceError')
          ? e.message
          : 'It could not be saved. Try again.',
      );
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-1 pt-2">
      <h2 className="pb-2 text-md">{INVESTMENT_TYPE_LABEL[type]}</h2>
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      {type === 'loan_given' ? (
        <TextField
          label="Lent to"
          required
          value={person}
          maxLength={60}
          autoComplete="off"
          onChange={(e) => {
            setPerson(e.target.value);
          }}
        />
      ) : null}
      <TextField
        label={type === 'physical_metal' ? 'What it is' : type === 'loan_given' ? 'Name (optional)' : 'Name'}
        required={type !== 'loan_given'}
        value={name}
        maxLength={100}
        autoComplete="off"
        onChange={(e) => {
          setName(e.target.value);
        }}
        help={
          type === 'physical_metal'
            ? 'For example, Gold chain or Silver coins'
            : type === 'mutual_fund'
              ? 'Gold and silver funds belong here too'
              : type === 'stock'
                ? 'Gold and silver ETFs belong here too'
                : undefined
        }
      />
      {INSTITUTION_LABEL[type] ? (
        <TextField
          label={INSTITUTION_LABEL[type] ?? ''}
          value={institution}
          maxLength={100}
          onChange={(e) => {
            setInstitution(e.target.value);
          }}
        />
      ) : null}
      {type === 'stock' ? (
        <TextField
          label="Symbol"
          value={symbol}
          maxLength={40}
          onChange={(e) => {
            setSymbol(e.target.value.toUpperCase());
          }}
        />
      ) : null}

      {type === 'physical_metal' ? (
        <>
          <PickerField
            label="Metal"
            required
            searchable={false}
            options={[
              { value: 'gold' as const, label: 'Gold' },
              { value: 'silver' as const, label: 'Silver' },
            ]}
            value={metal}
            onChange={(m) => {
              setMetal(m);
              setPurity(PURITIES[m][0] ?? '');
            }}
          />
          <TextField
            label="Purity"
            required
            value={purity}
            maxLength={20}
            onChange={(e) => {
              setPurity(e.target.value);
            }}
            help={`Common: ${PURITIES[metal].join(', ')}`}
          />
          <TextField
            label="Weight (grams)"
            required
            inputMode="decimal"
            value={weight}
            onChange={(e) => {
              setWeight(e.target.value);
            }}
          />
          <CurrencyField
            label="Rate per gram"
            value={rate}
            onValueChange={(t) => {
              setRate(t);
            }}
          />
          <div className="grid grid-cols-2 gap-2">
            <CurrencyField
              label="Making charges"
              value={making}
              onValueChange={(t) => {
                setMaking(t);
              }}
            />
            <CurrencyField
              label="GST"
              value={gst}
              onValueChange={(t) => {
                setGst(t);
              }}
            />
          </div>
        </>
      ) : null}

      {type === 'fixed_deposit' ||
      type === 'recurring_deposit' ||
      type === 'loan_given' ||
      type === 'ppf' ||
      type === 'epf' ? (
        <TextField
          label="Interest a year (%)"
          inputMode="decimal"
          value={interest}
          onChange={(e) => {
            setInterest(e.target.value);
          }}
          help={type === 'loan_given' ? 'Leave empty for an interest-free loan.' : undefined}
        />
      ) : null}
      {type === 'recurring_deposit' ? (
        <CurrencyField
          label="Monthly instalment"
          value={installment}
          onValueChange={(t) => {
            setInstallment(t);
          }}
        />
      ) : null}
      {type === 'fixed_deposit' || type === 'recurring_deposit' ? (
        <div className="grid grid-cols-2 gap-2">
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
            onValueChange={(t) => {
              setMaturityAmount(t);
            }}
          />
        </div>
      ) : null}
      {type === 'loan_given' ? (
        <TextField
          label="Expected repayment by"
          type="date"
          value={repayBy}
          onChange={(e) => {
            setRepayBy(e.target.value);
          }}
        />
      ) : null}

      <div className="grid gap-2 pt-3">
        <SegmentedControl
          label="How you got it"
          options={fundingOptions}
          value={funding}
          onChange={(v) => {
            setFunding(v);
          }}
        />
        {market ? (
          <TextField
            label="Units"
            required
            inputMode="decimal"
            value={units}
            onChange={(e) => {
              setUnits(e.target.value);
            }}
            help="Shares or fund units, up to three decimals."
          />
        ) : null}
        <CurrencyField
          label={amountLabel(type, funding)}
          required={!OPTIONAL_INITIAL.includes(type)}
          value={amount}
          onValueChange={(t) => {
            setAmount(t);
          }}
          help={
            type === 'physical_metal' && metalSuggested !== null
              ? `Weight × rate + charges + GST = ${formatINR(metalSuggested)}. Leave empty to use it.`
              : type === 'physical_metal'
                ? 'Everything you paid, including making charges and GST.'
                : market
                  ? 'Including brokerage and charges.'
                  : OPTIONAL_INITIAL.includes(type)
                    ? 'Optional.'
                    : undefined
          }
        />
        {funding === 'account' && accounts.length === 0 ? (
          <Banner tone="info">Add a bank or cash account first, from the Accounts tab.</Banner>
        ) : null}
        {funding === 'account' && accounts.length > 0 ? (
          <>
            <PickerField
              label="Paid from"
              required
              options={accounts.map((a) => ({ value: a.id, label: a.name }))}
              value={accountId}
              onChange={setAccountId}
            />
            <PickerField
              label="Payment method"
              required
              options={methods.map((m) => ({ value: m.id, label: m.name }))}
              value={methodId}
              onChange={setMethodId}
            />
          </>
        ) : null}
        {funding === 'salary' ? (
          <PickerField
            label="Income category"
            required
            options={reference.categories
              .filter((c) => c.isEnabled)
              .map((c) => ({ value: c.id, label: c.name }))}
            value={categoryId}
            onChange={setCategoryId}
          />
        ) : null}
        <TextField
          label={funding === 'existing' ? 'As of' : 'Date'}
          type="date"
          required
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
          }}
        />
        <TextAreaField
          label="Notes"
          value={notes}
          maxLength={1000}
          onChange={(e) => {
            setNotes(e.target.value);
          }}
        />
      </div>

      <FormActionBar>
        <Button variant="secondary" onClick={leave}>
          Cancel
        </Button>
        <Button loading={busy} loadingLabel="Saving" onClick={() => void submit()}>
          Save
        </Button>
      </FormActionBar>
    </div>
  );
}
