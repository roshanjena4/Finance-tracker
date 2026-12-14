import type { Paise } from '@/domain/money/money';

export interface EmiInstallment {
  number: number;
  principal: Paise;
  interest: Paise;
  gst: Paise;
}

/** Rounds num/den to the nearest integer, halves away from zero (both positive here). */
function roundDiv(num: bigint, den: bigint): bigint {
  return (2n * num + den) / (2n * den);
}

/**
 * A reducing-balance EMI schedule, the method Indian card issuers use. Calculated with exact
 * fractions (BigInt): the monthly rate is annualRateBps / 120000, and
 * EMI = P × r × (1 + r)^n / ((1 + r)^n − 1). Each month's interest is on the remaining principal;
 * the last instalment takes any rounding so the principal adds up exactly. GST is charged on the
 * interest. A 0% plan ("no-cost EMI") splits the principal evenly.
 */
export function emiSchedule(input: {
  principal: Paise;
  months: number;
  annualRateBps: number;
  gstRateBps: number;
}): EmiInstallment[] {
  const { principal, months, annualRateBps, gstRateBps } = input;
  if (!Number.isSafeInteger(principal) || principal <= 0)
    throw new RangeError('Principal must be more than zero.');
  if (!Number.isSafeInteger(months) || months < 1 || months > 120)
    throw new RangeError('Months must be 1 to 120.');
  if (!Number.isSafeInteger(annualRateBps) || annualRateBps < 0 || annualRateBps > 10_000)
    throw new RangeError('Invalid rate.');
  if (!Number.isSafeInteger(gstRateBps) || gstRateBps < 0 || gstRateBps > 5_000)
    throw new RangeError('Invalid GST rate.');

  const P = BigInt(principal);
  const n = BigInt(months);
  const out: EmiInstallment[] = [];
  let remaining = P;

  if (annualRateBps === 0) {
    const each = P / n;
    for (let k = 1; k <= months; k += 1) {
      const part = k === months ? remaining : each;
      remaining -= part;
      out.push({ number: k, principal: Number(part), interest: 0, gst: 0 });
    }
    return out;
  }

  const bps = BigInt(annualRateBps);
  const base = 120_000n;
  const a = (base + bps) ** n;
  const b = base ** n;
  const emi = roundDiv(P * bps * a, base * (a - b));
  for (let k = 1; k <= months; k += 1) {
    const interest = roundDiv(remaining * bps, base);
    let part = emi - interest;
    if (k === months || part > remaining) part = remaining;
    remaining -= part;
    const gst = roundDiv(interest * BigInt(gstRateBps), 10_000n);
    out.push({ number: k, principal: Number(part), interest: Number(interest), gst: Number(gst) });
  }
  return out;
}

/**
 * An estimate of the minimum due, labelled as such in the UI (product decision: the person enters
 * the bank's figure): 5% of the total, at least ₹200 (never more than the total), plus EMI
 * instalments due on this statement.
 */
export function estimateMinimumDue(totalDue: Paise, emiDue: Paise): Paise {
  if (totalDue <= 0) return 0;
  const nonEmi = Math.max(0, totalDue - emiDue);
  const fivePercent = Math.ceil((nonEmi * 5) / 100);
  return Math.min(totalDue, Math.max(Math.min(nonEmi, 20_000), fivePercent) + emiDue);
}
