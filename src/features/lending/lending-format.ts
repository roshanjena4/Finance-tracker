import type { InterestMethod, LoanTerms, RatePeriod } from '@/domain/lending/interest';
import { formatINRInline, parseRupeesToPaise } from '@/domain/money/money';
import { MAX_ATTACHMENT_BYTES, isAttachmentMimeType } from '@/services/attachment-service';
import type { DocumentLabel } from '@/services/lending-service';

export const DOCUMENT_LABEL_TEXT: Record<DocumentLabel, string> = {
  collateral: 'Collateral',
  security_deposit: 'Security deposit',
  agreement: 'Agreement',
  id_proof: 'ID proof',
  other: 'Other',
};

const percent = (bps: number) => `${(bps / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}%`;

/** "2% a month, simple", "12% a year, compounded monthly", "₹55,000 back in total". */
export function termsText(terms: LoanTerms): string {
  switch (terms.method) {
    case 'none':
      return 'No interest';
    case 'fixed':
      return terms.agreedAmount !== null
        ? `${formatINRInline(terms.agreedAmount)} back in total`
        : 'Fixed amount';
    case 'simple':
      return `${percent(terms.rateBps)} a ${terms.period}, simple`;
    case 'compound':
      return `${percent(terms.rateBps)} a ${terms.period}, compounded monthly`;
  }
}

/** Reads the file the person chose and checks it is a photo or PDF that fits. */
export async function readChosenFile(
  file: File | undefined,
): Promise<{ data: Uint8Array<ArrayBuffer>; type: string } | { error: string } | null> {
  if (!file) return null;
  if (!isAttachmentMimeType(file.type) || file.size > MAX_ATTACHMENT_BYTES)
    return { error: 'Only JPEG, PNG, WebP or PDF files up to 15 MB can be attached.' };
  return { data: new Uint8Array(await file.arrayBuffer()), type: file.type };
}

export const METHOD_OPTIONS: readonly { value: InterestMethod; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'fixed', label: 'Fixed' },
  { value: 'simple', label: 'Simple' },
  { value: 'compound', label: 'Compound' },
];

export const PERIOD_OPTIONS: readonly { value: RatePeriod; label: string }[] = [
  { value: 'month', label: 'A month' },
  { value: 'year', label: 'A year' },
];

export interface TermsState {
  method: InterestMethod;
  rate: string;
  period: RatePeriod;
  agreed: string;
}

/** Checks the interest fields; returns the service's terms or an error to show. */
export function parseTerms(t: TermsState):
  | {
      ok: true;
      terms: {
        method: InterestMethod;
        rateBps: number | null;
        period: RatePeriod;
        agreedAmount: number | null;
      };
    }
  | { ok: false; error: string } {
  if (t.method === 'simple' || t.method === 'compound') {
    const r = Number(t.rate);
    if (t.rate.trim() === '' || !Number.isFinite(r) || r <= 0 || r > 100)
      return { ok: false, error: 'Enter an interest rate between 0.01% and 100%.' };
    return {
      ok: true,
      terms: { method: t.method, rateBps: Math.round(r * 100), period: t.period, agreedAmount: null },
    };
  }
  if (t.method === 'fixed') {
    const a = parseRupeesToPaise(t.agreed);
    if (!a.ok || a.paise === 0) return { ok: false, error: 'Enter the total amount to be paid back.' };
    return { ok: true, terms: { method: 'fixed', rateBps: null, period: t.period, agreedAmount: a.paise } };
  }
  return { ok: true, terms: { method: 'none', rateBps: null, period: t.period, agreedAmount: null } };
}
