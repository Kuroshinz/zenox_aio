import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import type { CalendarEvent } from '../types/calendar';
import { usePersistentState } from './usePersistentState';
import { formatDateString, parseDateString } from '../utils/calendarUtils';
import { ZenoxCalendarBridge } from '../utils/nativeBridge';
import {
  buildCalendarReminders, calendarItemsForDay, defaultCalendarNotices, findUpcomingCalendarChanges, nextCalendarItem,
  type CalendarChange,
} from '../utils/calendarNotifications';

const source = 'zenox-calendar';
const changeSource = 'zenox-calendar-change';
const changeNoticeId = 9003;
let deviceQueue = Promise.resolve();
let revision = 0;
const eventTiming = (event?: CalendarEvent) => event ? JSON.stringify([
  event.startDate, event.endDate, event.startTime, event.endTime, event.allDay, event.recurrence ?? 'none',
]) : 'deleted';

export function useCalendarNotices(
  events: CalendarEvent[], account: string | undefined, lang: 'vi' | 'en',
  onOpen: (date: string, eventId?: string) => void,
) {
  const [settings, setSettings] = usePersistentState('gcal_notice_settings', defaultCalendarNotices);
  const [deviceStatus, setDeviceStatus] = useState<'idle' | 'ready' | 'denied' | 'error'>('idle');
  const [now, setNow] = useState(() => new Date());
  const [resumed, setResumed] = useState(0);
  const [changes, setChanges] = useState<CalendarChange[]>([]);
  const previous = useRef<{ account?: string; events: CalendarEvent[] } | null>(null);
  const previousWidgetAccount = useRef(account);
  const intentionalEdits = useRef(new Map<string, { value: string; expires: number }>());
  const latestOpen = useRef(onOpen);
  const currentAccount = useRef(account);
  currentAccount.current = account;
  latestOpen.current = onOpen;
  const date = formatDateString(now);
  const native = Capacitor.isNativePlatform();
  const activeSettings = settings ?? defaultCalendarNotices;
  const noteUserEdit = useCallback((id: string, event?: CalendarEvent) => {
    intentionalEdits.current.set(id, { value: eventTiming(event), expires: Date.now() + 5000 });
  }, []);

  useEffect(() => {
    const pulse = () => { if (!document.hidden) setNow(new Date()); };
    const onResume = () => {
      if (document.hidden) return;
      pulse();
      setResumed((value) => value + 1);
    };
    const id = window.setInterval(pulse, 60_000);
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', onResume);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
    };
  }, []);

  useEffect(() => {
    const old = previous.current;
    previous.current = { account, events };
    if (!account || old?.account !== account || !activeSettings.changes) {
      setChanges([]);
      intentionalEdits.current.clear();
      return;
    }
    if (old.events === events) return;
    const edits = intentionalEdits.current;
    const changed = findUpcomingCalendarChanges(old.events, events, date).filter((item) => {
      const id = (item.after ?? item.before)?.id;
      if (!id) return true;
      const edit = edits.get(id);
      if (!edit || edit.expires < Date.now() || edit.value !== eventTiming(item.after)) return true;
      edits.delete(id);
      return item.conflicts.length > 0;
    });
    for (const [id, edit] of edits) if (edit.expires < Date.now()) edits.delete(id);
    if (changed.length) {
      setChanges((list) => {
        const merged = new Map(list.map((item) => [item.after?.id ?? item.before?.id, item]));
        for (const item of changed) merged.set(item.after?.id ?? item.before?.id, item);
        return [...merged.values()];
      });
      if (native && activeSettings.enabled) {
        const affectedDate = changed[0].after?.startDate ?? changed[0].before?.startDate ?? date;
        deviceQueue = deviceQueue.catch(() => undefined).then(async () => {
          const { LocalNotifications } = await import('@capacitor/local-notifications');
          if ((await LocalNotifications.checkPermissions()).display !== 'granted' || currentAccount.current !== account) return;
          await LocalNotifications.schedule({ notifications: [{
            id: changeNoticeId,
            title: lang === 'vi' ? 'Lịch Zenox đã thay đổi' : 'Your Zenox schedule changed',
            body: lang === 'vi' ? 'Chạm để xem và chọn có sửa lịch không.' : 'Tap to review and choose whether to adjust it.',
            extra: { source: changeSource, date: affectedDate, account },
          }] });
        }).catch(() => undefined);
      }
    }
  }, [account, activeSettings.changes, activeSettings.enabled, date, events, lang, native]);

  useEffect(() => {
    if (!native) return;
    const generation = ++revision;
    deviceQueue = deviceQueue.catch(() => undefined).then(async () => {
      if (generation !== revision) return;
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const permission = await LocalNotifications.checkPermissions();
      if (generation !== revision) return;
      const allowed = permission.display === 'granted';
      setDeviceStatus(activeSettings.enabled ? (allowed ? 'ready' : 'denied') : 'idle');
      const pending = (await LocalNotifications.getPending()).notifications.filter((item) =>
        item.extra?.source === source || (item.extra?.source === changeSource && (!allowed || !activeSettings.enabled || item.extra.account !== account)));
      const desired = account && allowed ? buildCalendarReminders(events, activeSettings, new Date(), lang) : [];
      const byId = new Map(desired.map((item) => [item.id, item]));
      const unchanged = new Set<number>();
      const cancel = pending.filter((item) => {
        const target = byId.get(item.id);
        const same = target && item.extra?.account === account && Number(item.extra?.at) === target.at &&
          item.title === target.title && item.body === target.body;
        if (same) unchanged.add(item.id);
        return !same;
      }).map(({ id }) => ({ id }));
      if (generation !== revision) return;
      if (cancel.length) await LocalNotifications.cancel({ notifications: cancel });
      if (generation !== revision) return;
      const notifications = desired.filter((item) => !unchanged.has(item.id) && item.at > Date.now()).map(
        ({ id, title, body, at, date: target, eventId }) => ({
          id, title, body, schedule: { at: new Date(at) },
          extra: { source, account, at, date: target, eventId: eventId ?? '' },
        }),
      );
      if (notifications.length) await LocalNotifications.schedule({ notifications });
    }).catch(() => { if (generation === revision) setDeviceStatus('error'); });
  }, [account, activeSettings, date, events, lang, native, resumed]);

  useEffect(() => {
    if (!native || Capacitor.getPlatform() !== 'ios') return;
    if (previousWidgetAccount.current !== account) {
      previousWidgetAccount.current = account;
      void ZenoxCalendarBridge.timer({ channel: 'all' }).catch(() => undefined);
    }
    const tomorrow = parseDateString(date);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const days = Object.fromEntries([date, formatDateString(tomorrow)].map((day) => [day,
      calendarItemsForDay(events, day).slice(0, 32).map(({ title, startTime, allDay, startDate, recurrence }) => ({
        title, time: allDay || (startDate !== day && (!recurrence || recurrence === 'none')) ? '' : startTime,
      })),
    ]));
    const snapshot = account ? JSON.stringify({
      lang, privatePreview: activeSettings.privatePreview, days,
    }) : '';
    void ZenoxCalendarBridge.publish({ snapshot }).catch(() => undefined);
  }, [account, activeSettings.privatePreview, date, events, lang, native]);

  useEffect(() => {
    if (!native) return;
    void import('@capacitor/local-notifications').then(async ({ LocalNotifications }) => {
      const delivered = (await LocalNotifications.getDeliveredNotifications()).notifications.filter((notice) => {
        const extra = notice.extra;
        return (extra?.source === source || extra?.source === changeSource) && (!activeSettings.enabled || extra.account !== account);
      });
      if (delivered.length && currentAccount.current === account) {
        await LocalNotifications.removeDeliveredNotifications({ notifications: delivered });
      }
    }).catch(() => undefined);
  }, [account, activeSettings.enabled, native]);

  useEffect(() => {
    if (!native || !account || Capacitor.getPlatform() !== 'ios') return;
    let disposed = false;
    const openWidget = () => {
      void ZenoxCalendarBridge.consumeOpen().then(({ open }) => {
        if (open && !disposed) latestOpen.current(formatDateString(new Date()));
      }).catch(() => undefined);
    };
    window.addEventListener('zenox-open-calendar', openWidget);
    openWidget();
    return () => { disposed = true; window.removeEventListener('zenox-open-calendar', openWidget); };
  }, [account, native]);

  useEffect(() => {
    if (!native || !account) return;
    let disposed = false;
    const listener = import('@capacitor/local-notifications').then(({ LocalNotifications }) =>
      LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
        const extra = notification.extra;
        if (!disposed && (extra?.source === source || extra?.source === changeSource) &&
          extra.account === account && /^\d{4}-\d\d-\d\d$/.test(extra.date)) {
          latestOpen.current(extra.date, extra.eventId || undefined);
        }
      }),
    );
    void listener.catch(() => undefined);
    return () => { disposed = true; void listener.then((handle) => handle.remove()).catch(() => undefined); };
  }, [account, native]);

  async function setEnabled(enabled: boolean) {
    if (enabled && native) {
      try {
        const { LocalNotifications } = await import('@capacitor/local-notifications');
        if ((await LocalNotifications.requestPermissions()).display !== 'granted') {
          setDeviceStatus('denied');
          return;
        }
      } catch {
        setDeviceStatus('error');
        return;
      }
    }
    if (currentAccount.current === account) setSettings((current) => ({ ...current, enabled }));
  }

  return {
    settings: activeSettings, setSettings, setEnabled, native, deviceStatus, changes, setChanges, noteUserEdit, date,
    items: calendarItemsForDay(events, date),
    next: nextCalendarItem(events, date, now),
  };
}
