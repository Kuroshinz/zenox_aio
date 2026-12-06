import assert from 'node:assert/strict';
import test from 'node:test';
import { parseTaskDate, parseTaskSchedule } from './taskScheduleInput';
import { taskToCalendarEvent } from './productivityUtils';

test('Vietnamese dates and compact 24-hour times are stored in calendar format', () => {
  const result = parseTaskSchedule('5/12/2026', '0930', '10:45');
  assert.deepEqual(result, { schedule: { dueDate: '2026-12-05', startTime: '09:30', endTime: '10:45' } });
  const event = taskToCalendarEvent({
    ...result.schedule, id: 'practice', title: 'Speaking', categoryId: 'study',
    status: 'todo', priority: 'medium', subtasks: [], createdAt: 1,
  }, '#123456');
  assert.equal(event?.startDate, '2026-12-05');
  assert.equal(event?.endTime, '10:45');
  assert.equal(parseTaskDate('29/2/2028'), '2028-02-29');
  assert.equal(parseTaskDate('29/2/2026'), undefined);
  assert.equal(parseTaskDate('31/04/2026'), undefined);
});

test('invalid schedules are rejected and all scheduling fields can be cleared', () => {
  assert.equal(parseTaskSchedule('2026-12-05', '10:00', '09:00').error, 'order');
  assert.equal(parseTaskSchedule('', '10:00', '').error, 'missingDate');
  assert.equal(parseTaskSchedule('2026-12-05', '', '09:00').error, 'missingStart');
  assert.equal(parseTaskSchedule('2026-12-05', '23:59', '').error, 'start');
  assert.equal(parseTaskSchedule('2026-12-05', '23:00', '24:00').error, 'end');
  assert.deepEqual(parseTaskSchedule('', '', ''), {
    schedule: { dueDate: undefined, startTime: undefined, endTime: undefined },
  });
});
