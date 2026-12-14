import type { TransactionType } from '@/domain/transactions/types';
import type { TransactionFilter } from '@/services/transaction-service';

const TYPES: readonly TransactionType[] = ['income', 'expense', 'transfer', 'refund', 'shared_expense'];

/** Filters live in the URL (UI_DESIGN_GUIDELINES §19), so back restores them. */
export function filterFromParams(params: URLSearchParams): TransactionFilter {
  const filter: TransactionFilter = {};
  const num = (key: string) => {
    const value = params.get(key);
    const n = value === null ? NaN : Number(value);
    return Number.isSafeInteger(n) && n > 0 ? n : undefined;
  };
  const date = (key: string) => {
    const value = params.get(key);
    return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
  };
  const account = num('account');
  const category = num('category');
  const method = num('method');
  const from = date('from');
  const to = date('to');
  const type = TYPES.find((t) => t === params.get('type'));
  const search = params.get('q')?.trim();
  if (account !== undefined) filter.accountId = account;
  if (category !== undefined) filter.categoryId = category;
  if (method !== undefined) filter.paymentMethodId = method;
  if (from) filter.from = from;
  if (to) filter.to = to;
  if (type) filter.type = type;
  if (search) filter.search = search;
  return filter;
}
