import assert from 'node:assert/strict';
import test from 'node:test';
import type { PlannedSession, SetLog, WorkoutSession } from '../types/productivity';
import { addDays, buildWorkoutEvents, personalRecords } from './fitnessMetrics';
import {
  applyWorkoutWeekPlacements, getWorkoutWeekOccurrence, moveWorkoutWeekDate,
  collectCompletedWorkoutSets, createWorkoutDraftSets, copyPreviousSetLoad, workoutSetRir, isPlannedWorkoutCompleted, plannedWorkoutDates, previousWorkoutSets,
} from './workoutTracking';

const exerciseId = 'incline-dumbbell-press';
const plan: PlannedSession = {
  id: 'upper', title: 'Upper body', dayIndex: 0, weekIndex: 0,
  prescriptions: [{ exerciseId, sets: 3, reps: '8–10', rpe: 8, restSeconds: 90 }],
};
const loggedSet = (index: number, weightKg: number, reps = 8): SetLog => ({
  id: `set-${index}`, exerciseId, setIndex: index, weightKg, reps, rir: 0,
});
const workout = (overrides: Partial<WorkoutSession> = {}): WorkoutSession => ({
  id: 'w1', date: '2026-11-30', sessionId: plan.id, title: plan.title,
  startedAt: new Date(2026, 10, 30, 8).getTime(),
  sets: [loggedSet(0, 20), loggedSet(1, 25)], ...overrides,
});

test('weekly placement replaces a slot and manual moves clear its confirmed time', () => {
  const week = '2026-11-30';
  const legacy = { ...plan, weekMoves: { [week]: '2026-12-02', '2026-12-07': '2026-12-08' } };
  const other = { ...plan, id: 'lower' };
  assert.deepEqual(getWorkoutWeekOccurrence(legacy, week, addDays), { date: '2026-12-02' });
  const first = { date: '2026-12-02', startTime: '18:15', durationMinutes: 75 };
  const saved = applyWorkoutWeekPlacements([legacy, other], week, [{ planId: plan.id, slot: first }], 10);
  assert.deepEqual(getWorkoutWeekOccurrence(saved[0], week, addDays), { date: first.date, slot: first });
  const next = { ...first, date: '2026-12-03' };
  const updated = applyWorkoutWeekPlacements(saved, week, [{ planId: plan.id, slot: next }], 11);
  assert.equal(updated[1], other);
  assert.equal(updated[0].updatedAt, 11);
  assert.deepEqual(getWorkoutWeekOccurrence(updated[0], week, addDays), { date: next.date, slot: next });
  assert.deepEqual(getWorkoutWeekOccurrence(updated[0], '2026-12-07', addDays), { date: '2026-12-08' });
  assert.deepEqual(getWorkoutWeekOccurrence(moveWorkoutWeekDate(updated[0], week, '2026-12-04', addDays), week, addDays), { date: '2026-12-04' });
  assert.deepEqual(getWorkoutWeekOccurrence(moveWorkoutWeekDate(updated[0], week, null, addDays), week, addDays), { date: week });
});

test('confirmed calendar entries follow a future slot and keep their identity when moved', () => {
  const week = '2026-12-07';
  const base = { date: '2026-12-08', startTime: '18:45', durationMinutes: 80 };
  const first = applyWorkoutWeekPlacements([plan], week, [{ planId: plan.id, slot: base }], 1);
  const events = buildWorkoutEvents([], first, week);
  assert.equal(events.length, 1);
  assert.deepEqual([events[0].startDate, events[0].startTime, events[0].endTime], ['2026-12-08', '18:45', '20:05']);
  assert.equal(buildWorkoutEvents([], first, '2026-11-30').length, 2);
  const moved = applyWorkoutWeekPlacements(first, week, [{ planId: plan.id, slot: { ...base, date: '2026-12-09' } }], 2);
  assert.equal(buildWorkoutEvents([], moved, week)[0].id, events[0].id);
  const logged = workout({ date: '2026-12-09' });
  assert.ok(!buildWorkoutEvents([logged], moved, '2026-11-30').some((event) => event.id === events[0].id));
});

test('finishing a workout preserves hyphenated exercise IDs, the set index and a zero-weight working set', () => {
  const sets = collectCompletedWorkoutSets({
    planned: plan, startedAt: 100, prescriptions: plan.prescriptions,
    sets: {
      [`${exerciseId}-0`]: { weightKg: 0, reps: 8, completed: true, rir: 0 },
      [`${exerciseId}-1`]: { weightKg: 20, reps: 8, completed: false },
      [`${exerciseId}-2`]: { weightKg: 20, reps: 0, completed: true },
    },
  });
  assert.equal(sets.length, 1);
  assert.equal(sets[0].exerciseId, exerciseId);
  assert.equal(sets[0].setIndex, 0);
  assert.equal(sets[0].weightKg, 0);
  assert.equal(sets[0].rir, 0);
});

test('previous sets respect training day, scope and set index without pulling synthetic quick logs', () => {
  const newestOtherRoutine = workout({
    id: 'other', date: '2026-12-01', sessionId: 'another',
    startedAt: new Date(2026, 11, 1, 9).getTime(), sets: [loggedSet(0, 30)],
  });
  const quickLog = workout({ id: 'fake', date: '2026-12-02', note: 'Hoàn thành theo giáo án thể hình cá nhân.', sets: [loggedSet(0, 50)] });
  const sessions = [newestOtherRoutine, quickLog, workout()];
  const match = { exerciseIds: [exerciseId], before: new Date(2026, 11, 3).getTime() };
  assert.equal(previousWorkoutSets(sessions, match).get(exerciseId)?.sets.get(0)?.weightKg, 30);
  assert.equal(previousWorkoutSets(sessions, match).get(exerciseId)?.sets.has(1), false);
  assert.equal(previousWorkoutSets(sessions, { ...match, plannedSessionId: plan.id }).get(exerciseId)?.sets.get(1)?.weightKg, 25);
  assert.equal(previousWorkoutSets(sessions, { ...match, date: '2026-11-30' }).get(exerciseId)?.sets.get(0)?.weightKg, 20);
  assert.equal(personalRecords(sessions)[exerciseId].weightKg, 30);
});

test('weekly moves change one occurrence and schedule completion belongs to the correct plan', () => {
  const moved = { ...plan, weekMoves: { '2026-11-30': '2026-12-02' } };
  const other = { ...plan, id: 'upper2', dayIndex: 2 };
  assert.deepEqual(plannedWorkoutDates([moved], '2026-11-30', addDays).map((item) => item.date), ['2026-12-02']);
  assert.deepEqual(plannedWorkoutDates([moved], '2026-12-07', addDays).map((item) => item.date), ['2026-12-07']);
  const checkoff = workout({ date: '2026-12-02', startedAt: 1000, finishedAt: 1000, sets: [] });
  assert.equal(isPlannedWorkoutCompleted(moved, checkoff.date, [checkoff], [moved, other]), true);
  assert.equal(isPlannedWorkoutCompleted(other, checkoff.date, [checkoff], [moved, other]), false);
  const events = buildWorkoutEvents([checkoff], [moved, other], '2026-11-30');
  assert.equal(events.find((event) => event.id.startsWith('wo-ev-'))?.allDay, true);
  assert.deepEqual(events.filter((event) => event.id.startsWith('plan-ev-')).map((event) => event.id),
    ['plan-ev-upper2-2026-12-02']);
  assert.equal(buildWorkoutEvents([workout()], [], '2026-11-30')[0].startTime, '08:00');
});

test('a completed workout keeps midnight and same-minute boundaries in the calendar', () => {
  const lateWorkout = workout({
    date: '2026-11-30',
    startedAt: new Date(2026, 10, 30, 23, 45).getTime(),
    finishedAt: new Date(2026, 11, 1, 0, 20).getTime(),
  });
  const shortWorkout = workout({
    date: '2026-11-30',
    startedAt: new Date(2026, 10, 30, 8, 0, 10).getTime(),
    finishedAt: new Date(2026, 10, 30, 8, 0, 40).getTime(),
  });
  const [late, short] = buildWorkoutEvents([lateWorkout, shortWorkout], [], '2026-11-30');
  assert.equal(late.endDate, '2026-12-01');
  assert.equal(late.endTime, '00:20');
  assert.equal(short.startTime, '08:00');
  assert.equal(short.endTime, '08:01');
});


test('new workout effort is unknown even if the prescription has a target, and a blank RIR remains absent on save', () => {
  const sets = createWorkoutDraftSets(plan.prescriptions);
  const key = `${exerciseId}-0`;
  assert.equal(sets[key].reps, 8);
  assert.equal(workoutSetRir(sets[key]), undefined);
  assert.equal(sets[key].rpe, undefined);
  sets[key] = { ...sets[key], weightKg: 20, completed: true };
  const recorded = collectCompletedWorkoutSets({ planned: plan, prescriptions: plan.prescriptions, startedAt: 100, sets });
  assert.equal(recorded.length, 1);
  assert.equal(recorded[0].rir, undefined);
  assert.equal(recorded[0].rpe, undefined);
});

test('using a previous set copies weight and reps, not historical effort or completed status', () => {
  const draft = createWorkoutDraftSets(plan.prescriptions)[`${exerciseId}-0`];
  const last = { ...loggedSet(0, 22.5), rpe: 10, rir: 0 };
  const filled = copyPreviousSetLoad(draft, last);
  assert.deepEqual(filled, { ...draft, weightKg: 22.5, reps: 8 });
  assert.equal(workoutSetRir(filled), undefined);
  const chosen = { ...draft, rir: 0, rpe: 10 };
  assert.equal(workoutSetRir(copyPreviousSetLoad(chosen, { ...last, rir: 3, rpe: 7 })), 0);
  const completed = { ...draft, completed: true };
  assert.equal(copyPreviousSetLoad(completed, last), completed);
  assert.equal(copyPreviousSetLoad(draft, { ...last, reps: 0 }), draft);
});
