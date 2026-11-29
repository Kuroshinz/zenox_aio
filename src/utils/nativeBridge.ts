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
  body: string = 'Sẵn sàng bước vào hiệp tiếp theo trên ZENOX.'
): Promise<void> {
  if (!isNativePlatform() || seconds <= 0) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') {
      const req = await LocalNotifications.requestPermissions();
      if (req.display !== 'granted') return;
    }
    await LocalNotifications.cancel({ notifications: [{ id: REST_TIMER_NOTIF_ID }] }).catch(() => undefined);
    await LocalNotifications.schedule({
      notifications: [
        {
          id: REST_TIMER_NOTIF_ID,
          title,
          body,
          schedule: { at: new Date(Date.now() + Math.round(seconds) * 1000), allowWhileIdle: true },
        },
      ],
    });
  } catch {
    // Ignore notification permission / scheduling errors
  }
}

export async function cancelRestTimerNotification(): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.cancel({ notifications: [{ id: REST_TIMER_NOTIF_ID }] });
  } catch {
    // Ignore cancel errors
  }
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
