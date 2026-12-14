import { createFinance } from '@/test-utils/finance';

describe('PaymentMethodService', () => {
  it('seeds cash, UPI apps, card, bank transfer and other', async () => {
    const f = await createFinance();
    expect((await f.methods.list()).map((m) => m.name)).toEqual([
      'Cash',
      'Google Pay',
      'PhonePe',
      'Paytm',
      'BHIM',
      'Other UPI',
      'Debit card',
      'Bank transfer',
      'Other',
      'Credit card',
    ]);
  });

  it('links a UPI app to a bank account, never to cash', async () => {
    const f = await createFinance();
    await f.methods.update(f.ids.gpay, { name: 'Google Pay', defaultAccountId: f.ids.sbi });
    expect((await f.methods.list()).find((m) => m.id === f.ids.gpay)?.defaultAccountId).toBe(f.ids.sbi);
    await expect(
      f.methods.update(f.ids.gpay, { name: 'Google Pay', defaultAccountId: f.ids.cash }),
    ).rejects.toMatchObject({ reason: 'invalid' });
  });

  it('adds new methods with unique names', async () => {
    const f = await createFinance();
    await f.methods.create({ name: 'Amazon Pay UPI', kind: 'upi' });
    await expect(f.methods.create({ name: 'amazon pay upi', kind: 'upi' })).rejects.toMatchObject({
      reason: 'name-taken',
    });
  });
});
