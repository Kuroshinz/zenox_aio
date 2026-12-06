import type { CalendarEvent } from '../types/calendar';
import { doesEventOccurOnDate, formatDateString, isDemoEventId, parseDateString } from './calendarUtils';

export interface CalendarNoticeSettings {
  enabled: boolean;
  digest: boolean;
  digestTime: string;
  leadMinutes: number;
  changes: boolean;
  privatePreview: boolean;
}

export const defaultCalendarNotices: CalendarNoticeSettings = {
  enabled: false, digest: true, digestTime: '07:00', leadMinutes: 30, changes: true, privatePreview: true,
};

export interface CalendarReminder {
  id: number;
  date: string;
  eventId?: string;
  at: number;
  title: string;
  body: string;
}

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const scheduledEvent = (event: CalendarEvent) =>
  !event.isCompleted && !isDemoEventId(event.id) &&
  (!event.id.startsWith('plan-ev-') || event.id.endsWith('-confirmed'));

const hasTimeOn = (event: CalendarEvent, date: string) =>
  !event.allDay && timePattern.test(event.startTime) &&
  ((event.recurrence && event.recurrence !== 'none') ? doesEventOccurOnDate(event, date) : event.startDate === date);

function atTime(date: string, time: string): number {
  const d = parseDateString(date);
  const [hours, minutes] = time.split(':').map(Number);
  d.setHours(hours, minutes, 0, 0);
  return d.getTime();
}

export function calendarItemsForDay(events: CalendarEvent[], date: string): CalendarEvent[] {
  return events.filter((event) => scheduledEvent(event) && doesEventOccurOnDate(event, date))
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.startTime.localeCompare(b.startTime));
}

export function nextCalendarItem(events: CalendarEvent[], date: string, now: Date) {
  return calendarItemsForDay(events, date).find((event) =>
    hasTimeOn(event, date) && atTime(date, event.startTime) >= now.getTime());
}

function noticeId(key: string): number {
  let hash = 2166136261;
  for (const char of key) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return 100_000 + (hash >>> 0) % 1_900_000_000;
}

export function buildCalendarReminders(
  events: CalendarEvent[], settings: CalendarNoticeSettings, now: Date, lang: 'vi' | 'en',
): CalendarReminder[] {
  if (!settings.enabled) return [];
  const reminders: (Omit<CalendarReminder, 'id'> & { key: string })[] = [];
  const vi = lang === 'vi';
  for (let offset = 0; offset < 7; offset++) {
    const day = new Date(now);
    day.setDate(day.getDate() + offset);
    const date = formatDateString(day);
    const items = calendarItemsForDay(events, date);
    if (settings.digest && timePattern.test(settings.digestTime)) {
      const at = atTime(date, settings.digestTime);
      const next = items.find((event) => hasTimeOn(event, date) && atTime(date, event.startTime) >= at);
      if (at > +now) reminders.push({
        key: `digest/${date}`, date, at, title: vi ? 'Lịch hôm nay' : 'Today’s schedule',
        body: vi
          ? `${items.length} mục trong lịch${next ? ` · Tiếp theo lúc ${next.startTime}` : ''}`
          : `${items.length} calendar items${next ? ` · Next at ${next.startTime}` : ''}`,
      });
    }
    for (const event of items) {
      if (!hasTimeOn(event, date)) continue;
      const minutes = new Set(event.reminders ?? [settings.leadMinutes]);
      for (const lead of minutes) {
        if (!Number.isInteger(lead) || lead < 0) continue;
        const at = atTime(date, event.startTime) - lead * 60_000;
        if (at <= +now) continue;
        reminders.push({
          key: `${event.id}/${date}/${lead}`, date, eventId: event.id, at,
          title: settings.privatePreview ? (vi ? 'Nhắc lịch Zenox' : 'Zenox reminder') : event.title,
          body: vi ? `Bắt đầu lúc ${event.startTime}` : `Starts at ${event.startTime}`,
        });
      }
    }
  }
  // Leave capacity for timers and other notifications managed by iOS.
  const ids = new Set<number>();
  return reminders.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key)).slice(0, 48).map(({ key, ...reminder }) => {
    let id = noticeId(key);
    while (ids.has(id)) id++;
    ids.add(id);
    return { ...reminder, id };
  });
}

export interface CalendarChange {
  before?: CalendarEvent;
  after?: CalendarEvent;
  conflicts: CalendarEvent[];
}

function occupiedTime(event: CalendarEvent, date: string) {
  if (event.allDay || !timePattern.test(event.startTime) ||
      (event.endTime !== '24:00' && !timePattern.test(event.endTime))) return undefined;
  if (event.recurrence && event.recurrence !== 'none') {
    if (doesEventOccurOnDate(event, date)) {
      return [event.startTime, event.endTime < event.startTime ? '24:00' : event.endTime];
    }
    const previous = parseDateString(date);
    previous.setDate(previous.getDate() - 1);
    if (event.endTime < event.startTime && doesEventOccurOnDate(event, formatDateString(previous))) return ['00:00', event.endTime];
    return undefined;
  }
  if (!doesEventOccurOnDate(event, date)) return undefined;
  return [date === event.startDate ? event.startTime : '00:00', date === event.endDate ? event.endTime : '24:00'];
}

function upcomingConflicts(event: CalendarEvent, events: CalendarEvent[], today: string) {
  const first = parseDateString(event.startDate > today ? event.startDate : today);
  const conflicts = new Map<string, CalendarEvent>();
  for (let i = 0; i < 7; i++) {
    const date = formatDateString(first);
    const occupied = occupiedTime(event, date);
    if (occupied && occupied[0] < occupied[1]) {
      for (const other of events) {
        if (other.id === event.id || conflicts.has(other.id)) continue;
        const range = occupiedTime(other, date);
        if (range && range[0] < range[1] && occupied[0] < range[1] && range[0] < occupied[1]) conflicts.set(other.id, other);
      }
    }
    first.setDate(first.getDate() + 1);
  }
  return [...conflicts.values()];
}

export function findUpcomingCalendarChanges(before: CalendarEvent[], after: CalendarEvent[], today: string): CalendarChange[] {
  const old = new Map(before.filter(scheduledEvent).map((event) => [event.id, event]));
  const next = new Map(after.filter(scheduledEvent).map((event) => [event.id, event]));
  const changes: CalendarChange[] = [];
  for (const id of new Set([...old.keys(), ...next.keys()])) {
    const a = old.get(id);
    const b = next.get(id);
    // Completing a task or workout is expected and shouldn't resemble cancellation.
    if (!b && after.some((event) => event.id === id && event.isCompleted)) continue;
    if (a && b && a.startDate === b.startDate && a.startTime === b.startTime &&
      a.endDate === b.endDate && a.endTime === b.endTime && a.allDay === b.allDay && a.recurrence === b.recurrence) continue;
    if (!b && a && a.endDate < today && (!a.recurrence || a.recurrence === 'none')) continue;
    if (b && b.endDate < today && (!b.recurrence || b.recurrence === 'none')) continue;
    const conflicts = b ? upcomingConflicts(b, [...next.values()], today) : [];
    if (a || conflicts.length) changes.push({ before: a, after: b, conflicts });
  }
  return changes;
}
