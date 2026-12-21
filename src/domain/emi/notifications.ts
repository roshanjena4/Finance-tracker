import dayjs from 'dayjs';
import type { LedgerDate } from '@/domain/accounting/types';
import type { PlannedNotification } from '@/domain/reminders/notifications';

/** A plan whose reminders are on and not paused, with its unpaid instalments. */
export interface EmiNotificationPlan {
  planId: number;
  name: string;
  sourceName: string;
  sourceKind: 'bank' | 'cash' | 'credit_card';
  /** Days before each due date (1, 2, 3, 5, 7, 10). */
  reminderDays: readonly number[];
  /** "HH:MM". */
  time: string;
  overdueDaily: boolean;
  /** The source's recorded balance (bank, cash) or available credit (card), in paise. */
  available: number;
  tenure: number;
  unpaid: readonly { id: number; number: number; dueDate: LedgerDate; amount: number; bounced: boolean }[];
}

/** Daily overdue reminders are scheduled this many days ahead; each sync extends them. */
const OVERDUE_DAYS_AHEAD = 14;

function inDays(n: number): string {
  return n === 1 ? 'tomorrow' : `in ${String(n)} days`;
}

/**
 * EMI notifications to schedule from today (owner's request, December 2026): reminders before each
 * due date at the plan's own time, one on the day, daily ones while overdue (unless turned off), and
 * a warning when the source's balance recorded in the app is below the next instalment. The warning
 * says plainly that it is the app's figure, not the bank's live balance.
 */
export function planEmiNotifications(input: {
  today: LedgerDate;
  horizonDays?: number;
  plans: readonly EmiNotificationPlan[];
  formatAmount: (paise: number) => string;
  formatDay: (date: LedgerDate) => string;
}): PlannedNotification[] {
  const { today, formatAmount: money, formatDay: day } = input;
  const until = dayjs(today)
    .add(input.horizonDays ?? 60, 'day')
    .format('YYYY-MM-DD');
  const out = new Map<string, PlannedNotification>();
  const add = (key: string, n: PlannedNotification) => {
    if (n.date < today || n.date > until) return;
    const k = `${key}|${n.date}`;
    if (!out.has(k)) out.set(k, n);
  };
  const shift = (date: LedgerDate, days: number) => dayjs(date).add(days, 'day').format('YYYY-MM-DD');

  for (const p of input.plans) {
    const to = `/emi/${String(p.planId)}`;
    const of = (n: number) => `instalment ${String(n)} of ${String(p.tenure)}`;
    for (const i of p.unpaid) {
      const key = `emi-${String(i.id)}`;
      if (i.dueDate >= today) {
        for (const d of p.reminderDays)
          add(`${key}-before`, {
            date: shift(i.dueDate, -d),
            time: p.time,
            title: `${p.name} EMI due ${inDays(d)}`,
            body: `${money(i.amount)}, ${of(i.number)}, due ${day(i.dueDate)} from ${p.sourceName}.`,
            to,
          });
        add(`${key}-due`, {
          date: i.dueDate,
          time: p.time,
          title: `${p.name} EMI due today`,
          body: `${money(i.amount)}, ${of(i.number)}, from ${p.sourceName}. Confirm it in the app once paid.`,
          to,
        });
      } else if (p.overdueDaily) {
        const title = i.bounced ? `${p.name} EMI bounced and still unpaid` : `${p.name} EMI is overdue`;
        for (let d = 0; d <= OVERDUE_DAYS_AHEAD; d += 1)
          add(`${key}-overdue`, {
            date: shift(today, d),
            time: p.time,
            title,
            body: `${money(i.amount)}, ${of(i.number)}, was due ${day(i.dueDate)}. Confirm it once paid.`,
            to,
          });
      }
    }

    // The next instalment still to come: warn if the recorded balance can't cover it.
    const next = [...p.unpaid]
      .filter((i) => i.dueDate >= today)
      .sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1))[0];
    if (next && p.available < next.amount) {
      const lead = Math.max(0, ...p.reminderDays);
      const warnOn = shift(next.dueDate, -lead) < today ? today : shift(next.dueDate, -lead);
      const short = next.amount - Math.max(0, p.available);
      add(`emi-${String(next.id)}-short`, {
        date: warnOn,
        time: p.time,
        title:
          p.sourceKind === 'credit_card'
            ? `Not enough credit on ${p.sourceName} for ${p.name} EMI`
            : `Not enough recorded in ${p.sourceName} for ${p.name} EMI`,
        body:
          p.sourceKind === 'credit_card'
            ? `Needs ${money(next.amount)} by ${day(next.dueDate)}; ${money(Math.max(0, p.available))} of the limit is left in this app, ${money(short)} short.`
            : `Needs ${money(next.amount)} by ${day(next.dueDate)}; ${p.sourceName} shows ${money(p.available)} in this app, ${money(short)} short. Your bank’s own balance may differ.`,
        to,
      });
    }
  }
  return [...out.values()].sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : a.title.localeCompare(b.title),
  );
}
