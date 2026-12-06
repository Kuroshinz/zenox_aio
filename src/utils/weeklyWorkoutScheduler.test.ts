import assert from 'node:assert/strict';
import test from 'node:test';
import type { CalendarEvent } from '../types/calendar';
import type { PlannedSession } from '../types/productivity';
import { getWorkoutSlotAlternatives, suggestWorkoutWeek, validateWorkoutWeek, workoutCalendarPlacement, type WorkoutSchedulingInput } from './weeklyWorkoutScheduler';
import { applyWorkoutWeekPlacements } from './workoutTracking';
import { buildWorkoutEvents } from './fitnessMetrics';

const week = '2026-11-30';
const monday = week;
const tuesday = '2026-12-01';
const wednesday = '2026-12-02';
const plan = (id: string, dayIndex: number): PlannedSession => ({ id, dayIndex, weekIndex: 0, title: id, prescriptions: [] });
const slot = (date: string, startTime = '17:30', durationMinutes = 75) => ({ date, startTime, durationMinutes });
const event = (startDate: string, startTime: string, endTime: string, overrides: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: 'busy', title: 'Class', startDate, endDate: startDate, startTime, endTime, allDay: false,
  calendarId: 'work', type: 'event', color: '', createdAt: 1, ...overrides,
});
const input = (plans: PlannedSession[], overrides: Partial<WorkoutSchedulingInput> = {}): WorkoutSchedulingInput => ({
  weekStart: week, now: new Date(2026, 10, 30, 8), plans, workouts: [], busyEvents: [],
  allowedDates: [monday, tuesday, wednesday], startTime: '17:30', endTime: '18:45',
  selections: plans.map(({ id }) => ({ planId: id, keepDate: false, durationMinutes: 75 })),
  ...overrides,
});

test('schedules the maximum number in routine order', () => {
  const plans = [plan('a', 0), plan('b', 1), plan('c', 2)];
  const request = input(plans, { busyEvents: [event(tuesday, '17:30', '18:45')] });
  const proposed = suggestWorkoutWeek(request);
  assert.equal(proposed.filter((row) => row.slot).length, 2);
  assert.equal(proposed.filter((row) => row.reason === 'no-time').length, 1);
  assert.deepEqual(proposed.flatMap((row) => row.slot ? [row.slot.date] : []), [monday, wednesday]);
  assert.deepEqual(suggestWorkoutWeek(request), proposed);
});

test('leaves enough time for a later session and refuses to reverse routine order', () => {
  const plans = [plan('a', 0), plan('b', 1)];
  const early = input(plans, { allowedDates: [monday], startTime: '17:00', endTime: '19:30' });
  assert.deepEqual(suggestWorkoutWeek(early).map((r) => r.slot?.startTime), ['17:00', '18:15']);
  const movedFirst = { ...plans[0], weekMoves: { [week]: wednesday } };
  const locked = early.selections.map((s) => ({ ...s, keepDate: true }));
  const ordered = suggestWorkoutWeek(input([movedFirst, plans[1]], { selections: locked }));
  assert.equal(ordered.filter((r) => r.slot).length, 1);
});

test('handles midnight occupancy, all-day entries, and exact boundaries', () => {
  const request = input([plan('a', 1)], {
    allowedDates: [tuesday], startTime: '00:00', endTime: '02:15',
    busyEvents: [
      event(monday, '23:00', '01:00', { endDate: tuesday }),
      event(tuesday, '00:00', '23:59', { id: 'all-day', allDay: true }),
    ],
  });
  assert.deepEqual(suggestWorkoutWeek(request)[0].slot, slot(tuesday, '01:00'));
  assert.equal(suggestWorkoutWeek({ ...request, endTime: '02:14' })[0].reason, 'no-time');
});

test('a confirmed workout calendar drag persists one slot ending at midnight on the original day', () => {
  const planId = 'plan-with-dashes';
  const original = { ...plan(planId, 0), weekSlots: { [week]: slot(monday, '21:00', 60) } };
  const moved = workoutCalendarPlacement(event(monday, '23:00', '24:00', { id: `plan-ev-${planId}-${week}-confirmed` }));
  assert.ok(moved);
  assert.deepEqual(moved, { weekStart: week, placement: { planId, slot: slot(monday, '23:00', 60) } });
  const request = input([original], { allowedDates: [monday], startTime: '00:00', endTime: '24:00',
    selections: [{ planId, durationMinutes: 60, keepDate: false }] });
  assert.deepEqual(validateWorkoutWeek(request, request, [moved.placement]), { ok: true });
  const rescheduled = applyWorkoutWeekPlacements([original], week, [moved.placement], 2);
  assert.equal(rescheduled[0].weekSlots?.[week].durationMinutes, 60);
  const [scheduled] = buildWorkoutEvents([], rescheduled, week);
  assert.equal(scheduled.startDate, monday);
  assert.equal(scheduled.endDate, monday);
  assert.equal(scheduled.startTime, '23:00');
  assert.equal(scheduled.endTime, '24:00');
  assert.equal(validateWorkoutWeek({ ...request, busyEvents: [event(monday, '23:30', '24:00')] }, request, [moved.placement]).ok, false);
});

test('keeps past, completed and active sessions out of the proposal; respects fixed dates and away days', () => {
  const plans = [plan('completed', 0), plan('active', 1), plan('fixed', 2), plan('missed', 3)];
  const request = input(plans, {
    now: new Date(2026, 11, 1, 19),
    allowedDates: [monday, tuesday, wednesday, '2026-12-03', '2026-12-04'],
    workouts: [{ sessionId: 'completed', id: 'done', title: 'completed', date: monday, startedAt: 0, sets: [] }],
    activeWorkout: { planId: 'active', date: tuesday },
    awayMode: { enabled: true, startDate: wednesday, endDate: '2026-12-03', preserveStreaks: false },
    selections: plans.map(({ id }) => ({ planId: id, keepDate: id === 'fixed', durationMinutes: 75 })),
  });
  const proposed = suggestWorkoutWeek(request);
  assert.deepEqual(proposed.map((r) => r.reason), ['unavailable', 'unavailable', 'fixed-date-full', 'shifted']);
  assert.equal(proposed[3].slot?.date, '2026-12-04');
});

test('releases a confirmed time only if its replacement is part of the same save', () => {
  const plans = [
    { ...plan('a', 0), weekSlots: { [week]: slot(tuesday) } },
    { ...plan('b', 1), weekSlots: { [week]: slot(monday) } },
  ];
  const request = input(plans, { allowedDates: [monday, tuesday] });
  const swap = [{ planId: 'a', slot: slot(monday) }, { planId: 'b', slot: slot(tuesday) }];
  assert.deepEqual(validateWorkoutWeek(request, request, swap), { ok: true });
  assert.deepEqual(suggestWorkoutWeek(request).map((r) => r.slot?.date), [monday, tuesday]);
  assert.deepEqual(validateWorkoutWeek(request, request, [swap[0]]), { ok: false, affectedPlanIds: ['a'] });
  // A one-sided change would leave the two confirmed sessions in reverse order.
  assert.equal(suggestWorkoutWeek({ ...request, allowedDates: [monday] }).filter((r) => r.slot).length, 0);
  assert.ok(!getWorkoutSlotAlternatives({ ...request, selections: [request.selections[0]] }, [], 'a').some((s) => s.date === monday));
});

test('flags stale data before applying the reviewed placements', () => {
  const request = input([plan('a', 0), plan('b', 1)]);
  const placements = [{ planId: 'a', slot: slot(monday) }, { planId: 'b', slot: slot(tuesday) }];
  const nowBusy = { ...request, busyEvents: [event(monday, '17:45', '18:00')] };
  assert.deepEqual(validateWorkoutWeek(nowBusy, request, placements), { ok: false, affectedPlanIds: ['a'] });
  const completed = { ...request, workouts: [{ sessionId: 'b', id: 'done', title: 'b', date: tuesday, startedAt: 0, sets: [] }] };
  assert.deepEqual(validateWorkoutWeek(completed, request, placements), { ok: false, affectedPlanIds: ['b'] });
});

test('a confirmed session that stays in place also anchors the routine order', () => {
  const plans = [{ ...plan('a', 0), weekSlots: { [week]: slot(wednesday) } }, plan('b', 1)];
  const request = input(plans, { allowedDates: [tuesday] });
  const onlyB = { ...request, selections: [request.selections[1]] };
  assert.equal(suggestWorkoutWeek(onlyB)[0].slot, undefined);
  assert.deepEqual(validateWorkoutWeek(onlyB, onlyB, [{ planId: 'b', slot: slot(tuesday) }]),
    { ok: false, affectedPlanIds: ['b'] });
  const aFixed = { ...request, selections: [{ ...request.selections[0], keepDate: true }, request.selections[1]] };
  assert.deepEqual(suggestWorkoutWeek(aFixed).map((row) => row.slot), [undefined, undefined]);
});

test('handles a fully open seven-day week without exploring combinations of start times', () => {
  const plans = Array.from({ length: 7 }, (_, index) => plan(String(index), index));
  const request = input(plans, {
    allowedDates: [monday, tuesday, wednesday, '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'],
    startTime: '06:00', endTime: '23:00',
  });
  assert.deepEqual(suggestWorkoutWeek(request).map(({ slot: placed }) => placed?.startTime), Array(7).fill('17:30'));
});
