import { LocalNotifications } from '@capacitor/local-notifications';

export type NotificationPermission = 'granted' | 'denied' | 'prompt';

export interface ScheduledNotification {
  /** YYYY-MM-DD; shown at `time` (9:00 when not given) local time on that day. */
  date: string;
  /** "HH:MM" local time. */
  time?: string;
  title: string;
  body: string;
  /** The app screen a tap opens. */
  to: string;
}

/** A notification shown at once. */
export interface ImmediateNotification {
  title: string;
  body: string;
  to: string;
}

/** Local notifications on the device. A tap opens the screen in `to` (see onTap). */
export interface NotificationPort {
  permission(): Promise<NotificationPermission>;
  /** Asks Android for permission (Android 13+ shows the system prompt). */
  requestPermission(): Promise<NotificationPermission>;
  /** Replaces every scheduled notification with these. Dates already past 9:00 today are skipped. */
  replaceScheduled(list: readonly ScheduledNotification[]): Promise<void>;
  /** Shows a notification now. */
  showNow(n: ImmediateNotification): Promise<void>;
  /** Calls `open` with the screen of each notification the person taps. Returns an unsubscribe. */
  onTap(open: (to: string) => void): () => void;
}

const HOUR = 9;
/** Scheduled notifications use ids 1…999; immediate ones count up from 1000. */
const SCHEDULED_MAX_ID = 999;

export function notificationTime(date: string, time?: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const match = time ? /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time) : null;
  const hour = match ? Number(match[1]) : HOUR;
  const minute = match ? Number(match[2]) : 0;
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, hour, minute, 0, 0);
}

/** For the browser build and tests: records what would be shown. */
export class MemoryNotifications implements NotificationPort {
  state: NotificationPermission = 'prompt';
  scheduled: ScheduledNotification[] = [];
  shown: ImmediateNotification[] = [];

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
  showNow(n: ImmediateNotification): Promise<void> {
    this.shown.push(n);
    return Promise.resolve();
  }
  /** Tests call this to act as if a notification was tapped. */
  tap(to: string): void {
    for (const open of this.tapListeners) open(to);
  }
  private tapListeners = new Set<(to: string) => void>();
  onTap(open: (to: string) => void): () => void {
    this.tapListeners.add(open);
    return () => {
      this.tapListeners.delete(open);
    };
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
      .map((n) => ({ ...n, at: notificationTime(n.date, n.time) }))
      .filter((n) => n.at.getTime() > now)
      .slice(0, SCHEDULED_MAX_ID);
    if (upcoming.length === 0) return;
    await LocalNotifications.schedule({
      notifications: upcoming.map((n, i) => ({
        id: i + 1,
        title: n.title,
        body: n.body,
        extra: { to: n.to },
        // Inexact: never sends the person to the "Alarms & reminders" settings screen.
        schedule: { at: n.at, allowWhileIdle: true },
        isExactNotification: false,
      })),
    });
  }

  async showNow(n: ImmediateNotification): Promise<void> {
    if ((await this.permission()) !== 'granted') return;
    const id = this.nextImmediateId;
    this.nextImmediateId = id >= 1_000_000 ? SCHEDULED_MAX_ID + 1 : id + 1;
    await LocalNotifications.schedule({
      notifications: [{ id, title: n.title, body: n.body, extra: { to: n.to }, isExactNotification: false }],
    });
  }

  onTap(open: (to: string) => void): () => void {
    const handle = LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
      const extra: unknown = event.notification.extra;
      const to = typeof extra === 'object' && extra !== null && 'to' in extra ? extra.to : null;
      // Only the app's own screens: a path, never a full address.
      if (typeof to === 'string' && to.startsWith('/') && !to.startsWith('//')) open(to);
    });
    return () => {
      void handle.then((h) => h.remove());
    };
  }
}
