import { LocalNotifications } from '@capacitor/local-notifications';

export type NotificationPermission = 'granted' | 'denied' | 'prompt';

export interface ScheduledNotification {
  /** YYYY-MM-DD; shown at 9:00 local time on that day. */
  date: string;
  title: string;
  body: string;
}

/**
 * Local notifications on the device. Text passed here must already be generic: no amounts, names
 * or accounts (MASTER_REQUIREMENTS §18).
 */
export interface NotificationPort {
  permission(): Promise<NotificationPermission>;
  /** Asks Android for permission (Android 13+ shows the system prompt). */
  requestPermission(): Promise<NotificationPermission>;
  /** Replaces every scheduled notification with these. Dates already past 9:00 today are skipped. */
  replaceScheduled(list: readonly ScheduledNotification[]): Promise<void>;
  /** Shows a notification now. */
  showNow(n: { title: string; body: string }): Promise<void>;
}

const HOUR = 9;
/** Scheduled notifications use ids 1…999; immediate ones count up from 1000. */
const SCHEDULED_MAX_ID = 999;

export function notificationTime(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, HOUR, 0, 0, 0);
}

/** For the browser build and tests: records what would be shown. */
export class MemoryNotifications implements NotificationPort {
  state: NotificationPermission = 'prompt';
  scheduled: ScheduledNotification[] = [];
  shown: { title: string; body: string }[] = [];

  permission(): Promise<NotificationPermission> {
    return Promise.resolve(this.state);
  }
  requestPermission(): Promise<NotificationPermission> {
    this.state = 'granted';
    return Promise.resolve(this.state);
  }
  replaceScheduled(list: readonly ScheduledNotification[]): Promise<void> {
    this.scheduled = [...list];
    return Promise.resolve();
  }
  showNow(n: { title: string; body: string }): Promise<void> {
    this.shown.push(n);
    return Promise.resolve();
  }
}

export class CapacitorNotifications implements NotificationPort {
  private nextImmediateId = SCHEDULED_MAX_ID + 1;

  async permission(): Promise<NotificationPermission> {
    const { display } = await LocalNotifications.checkPermissions();
    return display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'prompt';
  }

  async requestPermission(): Promise<NotificationPermission> {
    const { display } = await LocalNotifications.requestPermissions();
    return display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'prompt';
  }

  async replaceScheduled(list: readonly ScheduledNotification[]): Promise<void> {
    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications.filter((n) => n.id <= SCHEDULED_MAX_ID);
    if (ours.length > 0) await LocalNotifications.cancel({ notifications: ours.map((n) => ({ id: n.id })) });
    if ((await this.permission()) !== 'granted') return;
    const now = Date.now();
    const upcoming = list
      .map((n) => ({ ...n, at: notificationTime(n.date) }))
      .filter((n) => n.at.getTime() > now)
      .slice(0, SCHEDULED_MAX_ID);
    if (upcoming.length === 0) return;
    await LocalNotifications.schedule({
      notifications: upcoming.map((n, i) => ({
        id: i + 1,
        title: n.title,
        body: n.body,
        // Inexact: never sends the person to the "Alarms & reminders" settings screen.
        schedule: { at: n.at, allowWhileIdle: true },
        isExactNotification: false,
      })),
    });
  }

  async showNow(n: { title: string; body: string }): Promise<void> {
    if ((await this.permission()) !== 'granted') return;
    const id = this.nextImmediateId;
    this.nextImmediateId = id >= 1_000_000 ? SCHEDULED_MAX_ID + 1 : id + 1;
    await LocalNotifications.schedule({
      notifications: [{ id, title: n.title, body: n.body, isExactNotification: false }],
    });
  }
}
