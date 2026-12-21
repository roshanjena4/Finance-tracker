import type { BadgeTone } from '@/components/common/Badge';
import type { EmiType, InstalmentState } from '@/domain/emi/schedule';
import { formatINRInline } from '@/domain/money/money';
import {
  CHARGE_LABEL,
  type ChargeKind,
  type EmiDocumentLabel,
  type EmiEventRecord,
} from '@/services/emi-service';
import { formatDate } from '@/utils/dates';

export const EMI_TYPE_LABEL: Record<EmiType | 'credit_card', string> = {
  bank_loan: 'Bank loan EMI',
  merchant: 'Merchant or no-cost EMI',
  credit_card: 'Credit card EMI',
};

export const EMI_DOCUMENT_LABEL_TEXT: Record<EmiDocumentLabel, string> = {
  invoice: 'Purchase invoice',
  agreement: 'Loan agreement',
  bank_document: 'Bank document',
  receipt: 'Payment receipt',
  other: 'Other',
};

export const STATE_TONE: Record<InstalmentState, BadgeTone> = {
  upcoming: 'neutral',
  due_today: 'owed',
  overdue: 'error',
  paid: 'done',
  bounced: 'error',
  replaced: 'neutral',
  cancelled: 'neutral',
};

/** Rupees text for a field from paise: "5000", "5000.5". */
export const rupeesText = (paise: number | null | undefined): string =>
  paise == null || paise === 0 ? '' : String(paise / 100);

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** One line of the activity timeline. */
export function eventText(e: EmiEventRecord, instalmentNumber: (id: number | null) => number | null): string {
  const n = instalmentNumber(e.instalmentId);
  const which = n !== null ? `EMI ${String(n)}` : 'EMI';
  const amount = e.amount !== null ? formatINRInline(e.amount) : '';
  switch (e.kind) {
    case 'created':
      return `Plan created for ${amount}`;
    case 'down_payment':
      return `Down payment of ${amount}`;
    case 'paid':
      return `${which} paid, ${amount}`;
    case 'payment_undone':
      return `${which} payment undone`;
    case 'bounced': {
      const reason = str(e.details.reason);
      return `${which} ${e.details.kind === 'failed' ? 'payment failed' : 'bounced'}${reason ? `: ${reason}` : ''}`;
    }
    case 'charge': {
      const kind = str(e.details.charge) as ChargeKind | null;
      return `${kind ? CHARGE_LABEL[kind] : 'Charge'} of ${amount}`;
    }
    case 'rescheduled': {
      const from = str(e.details.from);
      const to = str(e.details.to);
      return `${which} moved${from ? ` from ${formatDate(from)}` : ''}${to ? ` to ${formatDate(to)}` : ''}`;
    }
    case 'prepayment':
      return `Extra payment of ${amount} towards the principal`;
    case 'revised': {
      const to = e.details.to as { count?: number; emi?: number } | undefined;
      return to?.count !== undefined && to.emi !== undefined
        ? `Schedule revised: ${String(to.count)} instalments of ${formatINRInline(to.emi)}`
        : 'Schedule revised';
    }
    case 'edited':
      return 'Plan details changed';
    case 'closed_early':
      return `Closed early with a settlement of ${amount}`;
  }
}

/**
 * "10.5" → 1050 basis points, without floating point. Empty is null; anything else that is not a
 * percentage from 0 to 100 with up to two decimals is 'invalid'.
 */
export function parsePercentBps(text: string): number | null | 'invalid' {
  const t = text.trim();
  if (t === '') return null;
  const m = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(t);
  if (!m) return 'invalid';
  const bps = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return bps <= 10_000 ? bps : 'invalid';
}
