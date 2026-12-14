import dayjs from 'dayjs';

/** "14 Dec 2026, 10:30" in the phone's time. */
export function dayjsFormat(iso: string): string {
  return dayjs(iso).format('D MMM YYYY, HH:mm');
}
