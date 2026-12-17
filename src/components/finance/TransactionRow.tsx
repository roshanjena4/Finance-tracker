import { Paperclip } from 'lucide-react';
import { Link } from 'react-router';
import { AmountText } from '@/components/common/AmountText';
import type { TransactionRecord } from '@/services/transaction-service';
import { cn } from '@/utils/cn';
import { formatDate } from '@/utils/dates';
import { CategoryGlyph } from './CategoryGlyph';
import { TYPE_LABEL, amountKindOf, transactionTitle } from './labels';
import { TransferIcon } from './transfer-icon';

/** One transaction in a list: what it was, where it came from, and the signed amount. */
export function TransactionRow({
  transaction: t,
  showDate = false,
}: {
  transaction: TransactionRecord;
  /** For lists not grouped by day. */
  showDate?: boolean;
}) {
  const title = transactionTitle(t);
  const category = t.categoryName
    ? `${t.categoryParentName ? `${t.categoryParentName} › ` : ''}${t.categoryName}`
    : TYPE_LABEL[t.type];
  // When the title is already the category, the second line names where the money moved instead.
  const meta =
    t.type === 'transfer'
      ? `From ${t.accountName}, ${t.paymentMethodName}`
      : t.type === 'card_payment'
        ? `From ${t.accountName}, ${t.paymentMethodName}`
        : title === t.categoryName
          ? `${t.accountName}, ${t.paymentMethodName}`
          : `${category}, ${t.accountName}`;

  return (
    <Link
      to={`/transactions/${String(t.id)}`}
      className={cn(
        '-mx-2 grid min-h-[var(--row-2)] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-inner px-2 py-2',
        'transition-colors duration-[var(--dur-short)] hover:bg-paper-3',
        'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus',
      )}
    >
      {t.type === 'transfer' || t.type === 'card_payment' ? (
        <CategoryGlyph icon={null} color={null} override={TransferIcon} />
      ) : (
        <CategoryGlyph icon={t.categoryIcon} color={t.categoryColor} />
      )}
      {/* Two lines each at most, wrapping instead of cutting off on narrow phones. */}
      <span className="min-w-0">
        <span className="line-clamp-2 font-medium break-words">{title}</span>
        <span className="flex items-start gap-1 text-sm text-muted">
          <span className="line-clamp-2 break-words">{meta}</span>
          {t.attachmentCount > 0 ? (
            <Paperclip className="mt-0.5 size-3.5 shrink-0" aria-label="Has attachments" />
          ) : null}
        </span>
      </span>
      <span className="grid justify-items-end gap-0.5 text-right">
        <AmountText value={t.amount} kind={amountKindOf(t)} />
        {showDate || t.type === 'shared_expense' || t.type === 'refund' ? (
          <span className="text-xs text-muted">
            {[
              showDate ? formatDate(t.date) : null,
              t.type === 'shared_expense' || t.type === 'refund' ? TYPE_LABEL[t.type] : null,
            ]
              .filter(Boolean)
              .join(', ')}
          </span>
        ) : null}
      </span>
    </Link>
  );
}
