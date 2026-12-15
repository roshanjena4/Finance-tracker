import type { TransactionType } from '@/domain/transactions/types';
import type { TransactionFilter } from '@/services/transaction-service';

export const FILTER_TYPES: readonly TransactionType[] = [
  'expense',
  'income',
  'transfer',
  'refund',
  'shared_expense',
  'card_payment',
  'card_charge',
  'cashback',
  'investment',
  'settlement',
  'loan',
];

export const SORTS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'largest', label: 'Largest amount' },
  { value: 'smallest', label: 'Smallest amount' },
] as const;

export const KIND_LABEL = { expense: 'Spending', income: 'Income' } as const;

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
  const type = FILTER_TYPES.find((t) => t === params.get('type'));
  const sort = SORTS.find((s) => s.value === params.get('sort'))?.value;
  const kindParam = params.get('kind');
  const kind = kindParam === 'expense' || kindParam === 'income' ? kindParam : undefined;
  const search = params.get('q')?.trim();
  if (account !== undefined) filter.accountId = account;
  if (category !== undefined) filter.categoryId = category;
  if (method !== undefined) filter.paymentMethodId = method;
  if (from) filter.from = from;
  if (to) filter.to = to;
  if (type) filter.type = type;
  if (sort && sort !== 'newest') filter.sort = sort;
  if (kind) filter.categoryKind = kind;
  if (search) filter.search = search;
  return filter;
}
