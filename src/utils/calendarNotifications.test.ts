import assert from 'node:assert/strict';
import test from 'node:test';
import type { CalendarEvent } from '../types/calendar';
import { buildCalendarReminders, calendarItemsForDay, defaultCalendarNotices, findUpcomingCalendarChanges } from './calendarNotifications';

const day = '2026-12-04';
const event = (overrides: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: 'usr-class', title: 'English', startDate: day, endDate: day, startTime: '09:00', endTime: '10:00',
  allDay: false, type: 'event', calendarId: 'work', color: '', createdAt: 1, ...overrides,
});
const settings = { ...defaultCalendarNotices, enabled: true, digest: false };

test('keeps multiple reminder offsets and replaces an old time by stable ID after a move', () => {
  const now = new Date(2026, 11, 4, 6);
  const first = buildCalendarReminders([event({ reminders: [0, 30, 30, 60] })], settings, now, 'vi');
  assert.deepEqual(first.map(({ at }) => new Date(at).getHours() * 60 + new Date(at).getMinutes()), [480, 510, 540]);
  const moved = buildCalendarReminders([event({ startTime: '10:00', reminders: [0, 30, 60] })], settings, now, 'vi');
  assert.deepEqual(moved.map(({ id, at }, i) => [id, at - first[i].at]), first.map(({ id }) => [id, 3_600_000]));
  assert.equal(first[0].title, 'Nhắc lịch Zenox');
  assert.deepEqual(buildCalendarReminders([event({ reminders: [] })], settings, now, 'vi'), []);
});

test('a recurring event can remind on the preceding evening; only confirmed workouts enter the digest', () => {
  const now = new Date(2026, 11, 3, 21);
  const early = event({ startTime: '00:15', endTime: '00:45', reminders: [30], recurrence: 'weekly' });
  const upcoming = buildCalendarReminders([early], settings, now, 'en');
  assert.equal(upcoming[0].at, +new Date(2026, 11, 3, 23, 45));
  assert.equal(upcoming[0].date, day);
  const items = [event({ id: 'plan-ev-a' }), event({ id: 'plan-ev-b-confirmed' }), event({ id: 'task-1', isCompleted: true })];
  assert.deepEqual(calendarItemsForDay(items, day).map(({ id }) => id), ['plan-ev-b-confirmed']);
  const digest = buildCalendarReminders(items, { ...settings, digest: true }, now, 'vi').find((entry) => !entry.eventId);
  assert.equal(digest?.body, '1 mục trong lịch · Tiếp theo lúc 09:00');
});

test('a new overlap or a move asks for review; the same calendar and completed tasks do not', () => {
  const first = event();
  const second = event({ id: 'usr-meeting', startTime: '09:30', endTime: '10:30' });
  assert.equal(findUpcomingCalendarChanges([first], [first, second], day)[0].conflicts[0].id, first.id);
  const changed = event({ startTime: '11:00', endTime: '12:00' });
  assert.equal(findUpcomingCalendarChanges([first], [changed], day)[0].before?.startTime, '09:00');
  assert.deepEqual(findUpcomingCalendarChanges([changed], [changed], day), []);
  assert.deepEqual(findUpcomingCalendarChanges([first], [event({ isCompleted: true })], day), []);
});

test('checks upcoming recurring instances and the early hours of an overnight booking', () => {
  const night = event({ id: 'usr-night', startDate: '2026-12-06', endDate: '2026-12-07', startTime: '23:00', endTime: '02:00' });
  const weekly = event({ id: 'usr-weekly', startDate: '2026-11-30', endDate: '2026-11-30', recurrence: 'weekly', startTime: '01:00', endTime: '03:00' });
  const result = findUpcomingCalendarChanges([night], [night, weekly], day);
  assert.deepEqual(result.map(({ after, conflicts }) => [after?.id, conflicts.map(({ id }) => id)]), [[weekly.id, [night.id]]]);
});
