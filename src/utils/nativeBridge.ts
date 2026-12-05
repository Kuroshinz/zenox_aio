import { Capacitor, registerPlugin } from '@capacitor/core';

export const ZenoxCalendarBridge = registerPlugin<{
  publish(data: { snapshot: string }): Promise<void>;
  consumeOpen(): Promise<{ open: boolean }>;
  consumeWorkoutOpen(): Promise<{ open: boolean }>;
  workout(data: { snapshot: string }): Promise<void>;
  timer(data: { channel: 'rest' | 'focus' | 'all'; endsAt?: number; title?: string }): Promise<void>;
}>('ZenoxCalendarWidget');

let latestWorkout = '';
let workoutPublish = Promise.resolve();
export function publishWorkoutActivity(snapshot: string) {
  if (Capacitor.getPlatform() !== 'ios') return;
  latestWorkout = snapshot;
  workoutPublish = workoutPublish.then(async () => {
    if (latestWorkout === snapshot) await ZenoxCalendarBridge.workout({ snapshot });
  }).catch(() => undefined);
}

/**
 * Safe bridge for Capacitor iOS native ergonomics (Haptics & Rest Timer Notifications).
 * Gracefully no-ops on Web browsers and SSR/Node test environments.
 */

function isNativePlatform(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

/**
 * True when running inside the iOS/Android Capacitor app (.ipa) or an installed standalone PWA.
 * Web browsers return false so desktop/web keeps its full Landing Page cleanly separate from App.
 */
export function isAppShellEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  if (isNativePlatform() || window.location.protocol === 'capacitor:') return true;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) {
    return true;
  }
  const params = new URLSearchParams(window.location.search);
  return params.get('mode') === 'app';
}

const REST_TIMER_NOTIF_ID = 9001;
const FOCUS_TIMER_NOTIF_ID = 9002;
export const WORKOUT_REST_NOTIFICATION = 'zenox-workout-rest';
type TimerChannel = 'rest' | 'focus';
const timerJobs: Partial<Record<TimerChannel, Promise<void>>> = {};
const timerRevisions = { rest: 0, focus: 0 };

function queueTimerUpdate(channel: TimerChannel, update: (current: () => boolean) => Promise<void>) {
  const revision = ++timerRevisions[channel];
  const current = () => revision === timerRevisions[channel];
  const job = (timerJobs[channel] ?? Promise.resolve()).then(async () => {
    if (current()) await update(current);
  }).catch(() => undefined);
  timerJobs[channel] = job;
  return job;
}

export function pulseWhileVisible(tick: () => void, milliseconds: number): () => void {
  let timer: number | undefined;
  const sync = () => {
    window.clearInterval(timer);
    if (document.hidden) return;
    tick();
    timer = window.setInterval(tick, milliseconds);
  };
  sync();
  document.addEventListener('visibilitychange', sync);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', sync);
  };
}

export async function triggerHaptic(kind: 'light' | 'medium' | 'success' | 'warning' = 'light'): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    const { Haptics, ImpactStyle, NotificationType } = await import('@capacitor/haptics');
    if (kind === 'success') {
      await Haptics.notification({ type: NotificationType.Success });
    } else if (kind === 'warning') {
      await Haptics.notification({ type: NotificationType.Warning });
    } else if (kind === 'medium') {
      await Haptics.impact({ style: ImpactStyle.Medium });
    } else {
      await Haptics.impact({ style: ImpactStyle.Light });
    }
  } catch {
    // Native plugin unavailable
  }
}

export async function scheduleRestTimerNotification(
  seconds: number,
  title: string = 'Hết giờ nghỉ giữa hiệp!',
  body: string = 'Sẵn sàng bước vào hiệp tiếp theo trên ZENOX.',
  channel: TimerChannel = 'rest',
): Promise<void> {
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  return scheduleTimerNotificationAt(Date.now() + Math.round(seconds) * 1000, title, body, channel);
}

export function scheduleWorkoutRestNotification(endsAt: number, title: string, body: string) {
  return scheduleTimerNotificationAt(endsAt, title, body, 'rest');
}

async function scheduleTimerNotificationAt(
  endsAt: number,
  title: string,
  body: string,
  channel: TimerChannel,
): Promise<void> {
  if (!isNativePlatform() || !Number.isFinite(endsAt) || endsAt <= Date.now()) return;
  const at = new Date(endsAt);
  const id = channel === 'focus' ? FOCUS_TIMER_NOTIF_ID : REST_TIMER_NOTIF_ID;
  return queueTimerUpdate(channel, async (current) => {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    if (!current() || +at <= Date.now()) return;
    void ZenoxCalendarBridge.timer({ channel, endsAt: +at, title: channel === 'focus' ? 'Pomodoro · Zenox' : 'Workout · Zenox' }).catch(() => undefined);
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') {
      if (!current()) return;
      const req = await LocalNotifications.requestPermissions();
      if (req.display !== 'granted') return;
    }
    if (!current() || +at <= Date.now()) return;
    await LocalNotifications.schedule({
      notifications: [
        {
          id,
          title,
          body,
          ...(channel === 'rest' ? { sound: 'default', extra: { source: WORKOUT_REST_NOTIFICATION } } : {}),
          schedule: { at, allowWhileIdle: true },
        },
      ],
    });
  });
}

export async function cancelRestTimerNotification(channel: TimerChannel = 'rest'): Promise<void> {
  if (!isNativePlatform()) return;
  return queueTimerUpdate(channel, async (current) => {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    if (!current()) return;
    void ZenoxCalendarBridge.timer({ channel }).catch(() => undefined);
    await LocalNotifications.cancel({
      notifications: [{ id: channel === 'focus' ? FOCUS_TIMER_NOTIF_ID : REST_TIMER_NOTIF_ID }],
    });
  });
}

/** Keep iOS native StatusBar text contrast & virtual keyboard theme synced with ZENOX Dark/Light mode. */
export async function syncNativeSystemTheme(isDark: boolean): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    const [{ StatusBar, Style }, { Keyboard, KeyboardStyle }] = await Promise.all([
      import('@capacitor/status-bar'),
      import('@capacitor/keyboard'),
    ]);
    await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light });
    await Keyboard.setStyle({ style: isDark ? KeyboardStyle.Dark : KeyboardStyle.Light });
  } catch {
    // Native plugin unavailable
  }
}
