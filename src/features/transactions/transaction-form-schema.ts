import { z } from 'zod';
import { parseRupeesToPaise } from '@/domain/money/money';
import { currencyErrorMessage } from '@/components/forms/currency-input';

export type FormType =
  'expense' | 'income' | 'transfer' | 'refund' | 'card_payment' | 'card_charge' | 'cashback';

const amountText = z.string().superRefine((text, ctx) => {
  const parsed = parseRupeesToPaise(text);
  if (!parsed.ok) ctx.addIssue({ code: 'custom', message: currencyErrorMessage(parsed.error) });
  else if (parsed.paise === 0) ctx.addIssue({ code: 'custom', message: 'Enter an amount more than ₹0.' });
});

/** The form keeps amounts as typed text; they become whole paise only when saved. */
export const transactionFormSchema = z
  .object({
    type: z.enum(['expense', 'income', 'transfer', 'refund', 'card_payment', 'card_charge', 'cashback']),
    chargeKind: z.enum(['annual_fee', 'interest', 'late_fee', 'gst', 'emi_interest', 'other']),
    amount: amountText,
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date.'),
    accountId: z.number({ error: 'Choose an account.' }).nullable(),
    toAccountId: z.number().nullable(),
    categoryId: z.number().nullable(),
    paymentMethodId: z.number({ error: 'Choose how you paid.' }).nullable(),
    description: z.string().max(200, 'Keep it under 200 characters.'),
    merchant: z.string().max(100, 'Keep it under 100 characters.'),
    notes: z.string().max(1000, 'Keep it under 1,000 characters.'),
    shared: z.boolean(),
    shares: z.array(
      z.object({ personName: z.string().max(60, 'Keep names under 60 characters.'), amount: z.string() }),
    ),
  })
  .superRefine((v, ctx) => {
    if (v.accountId === null)
      ctx.addIssue({ code: 'custom', path: ['accountId'], message: 'Choose an account.' });
    if (v.paymentMethodId === null)
      ctx.addIssue({ code: 'custom', path: ['paymentMethodId'], message: 'Choose how you paid.' });
    if (v.type === 'transfer' || v.type === 'card_payment') {
      if (v.toAccountId === null)
        ctx.addIssue({
          code: 'custom',
          path: ['toAccountId'],
          message: v.type === 'card_payment' ? 'Choose the card.' : 'Choose where the money goes.',
        });
      else if (v.toAccountId === v.accountId)
        ctx.addIssue({ code: 'custom', path: ['toAccountId'], message: 'Choose a different account.' });
    } else if (v.type !== 'refund' && v.categoryId === null) {
      ctx.addIssue({ code: 'custom', path: ['categoryId'], message: 'Choose a category.' });
    }
    if (v.type === 'expense' && v.shared) {
      if (v.shares.length === 0)
        ctx.addIssue({ code: 'custom', path: ['shares'], message: 'Add who shared it.' });
      let others = 0;
      v.shares.forEach((share, i) => {
        if (!share.personName.trim())
          ctx.addIssue({ code: 'custom', path: ['shares', i, 'personName'], message: 'Enter a name.' });
        const parsed = parseRupeesToPaise(share.amount);
        if (!parsed.ok || parsed.paise === 0) {
          ctx.addIssue({ code: 'custom', path: ['shares', i, 'amount'], message: 'Enter their share.' });
        } else others += parsed.paise;
      });
      const total = parseRupeesToPaise(v.amount);
      if (total.ok && others >= total.paise && v.shares.length > 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['shares'],
          message: 'Shares must add up to less than the total.',
        });
      }
    }
  });

export type TransactionFormValues = z.infer<typeof transactionFormSchema>;
