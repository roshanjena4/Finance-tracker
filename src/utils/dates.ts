import dayjs from 'dayjs';

/** Today's calendar date on this phone, YYYY-MM-DD (never UTC). */
export function todayLocal(): string {
  return dayjs().format('YYYY-MM-DD');
}

/** "14 Dec 2026" */
export function formatDate(date: string): string {
  return dayjs(date).format('D MMM YYYY');
}

/** List group headings: "Today", "Yesterday", "Monday, 14 December" or with the year if not this year. */
export function dayHeading(date: string, today = todayLocal()): string {
  const d = dayjs(date);
  const t = dayjs(today);
  if (d.isSame(t, 'day')) return 'Today';
  if (d.isSame(t.subtract(1, 'day'), 'day')) return 'Yesterday';
  return d.year() === t.year() ? d.format('dddd, D MMMM') : d.format('D MMMM YYYY');
}
