import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SetLog, WorkoutSession } from '../types/productivity';
import { workoutSetRir, type ActiveSessionState } from './workoutTracking';
import { firstEditableWorkoutSet, previousLoggedSet, completedSetComparison, adjustMobileLoad, adjustWorkoutRestDeadline, canFillMobileSet, mobileLoadIncrement, reconcileMobileNumericDraft, mobileWorkoutFocusIndex, nextSetProgression, previousMatchingMobileSet, previousRoutineWorkout, recentExerciseWorkouts, summarizeWorkout, workoutActivitySnapshot, workoutRestStatus } from './mobileWorkout';

const planned = { id: 'upper', title: 'Upper', weekIndex: 0, dayIndex: 0, prescriptions: [
  { exerciseId: 'bench-press', sets: 2, reps: '8–12', rpe: 8, restSeconds: 90 },
] };
const session: ActiveSessionState = {
  planned, date: '2026-12-05', startedAt: 300, prescriptions: planned.prescriptions,
  sets: {
    'bench-press-0': { completed: true, weightKg: 25, reps: 8, setType: 'warmup' },
    'bench-press-1': { completed: false, weightKg: 0, reps: 10, rir: 0 },
  },
};

test('rest countdown distinguishes dismissal from reaching the deadline while away', () => {
  assert.deepEqual(workoutRestStatus(undefined, 3000), { secondsLeft: null, ready: false });
  assert.deepEqual(workoutRestStatus(3001, 3000), { secondsLeft: 1, ready: false });
  assert.deepEqual(workoutRestStatus(3000, 3000), { secondsLeft: null, ready: true });
  assert.deepEqual(workoutRestStatus(3000, 9000), { secondsLeft: null, ready: true });
  assert.deepEqual(workoutRestStatus(10500, 9000), { secondsLeft: 2, ready: false });
});

test('rest adjustments preserve the exact deadline and end short rests without restarting them', () => {
  const now = 1250;
  assert.equal(adjustWorkoutRestDeadline(31400, now, 15), 46400);
  assert.equal(adjustWorkoutRestDeadline(31400, now, -15), 16400);
  assert.equal(adjustWorkoutRestDeadline(16000, now, -15), now);
  assert.deepEqual(workoutRestStatus(adjustWorkoutRestDeadline(16000, now, -15), now), { secondsLeft: null, ready: true });
  assert.equal(adjustWorkoutRestDeadline(1000, now, 15), undefined);
  assert.equal(adjustWorkoutRestDeadline(undefined, now, 15), undefined);
});

test('Live Activity uses the actual next set and includes bodyweight prescriptions', () => {
  const data = workoutActivitySnapshot(session, () => undefined, 500, 'vi');
  assert.equal(data.completed, 1);
  assert.equal(data.total, 2);
  assert.deepEqual(data.next, { exercise: 'bench-press', position: 'Bài 1 · Hiệp 2', target: '0 kg × 10' });
  assert.equal(data.restEnd, 500);
});

test('mobile recap compares to the previous completed instance of the same routine', () => {
  const base: SetLog = { id: 'a', exerciseId: 'bench-press', setIndex: 0, weightKg: 25, reps: 8 };
  const sets = [base, { ...base, id: 'warmup', setType: 'warmup' as const }, { ...base, id: 'bodyweight', weightKg: 0 }];
  assert.deepEqual(summarizeWorkout(sets), { exercises: 1, sets: 2, reps: 16, volume: 200 });
  const older: WorkoutSession = { id: 'older', date: '2026-12-04', sessionId: 'upper', title: 'Upper', startedAt: 100, finishedAt: 200, sets };
  const another = { ...older, id: 'other', sessionId: 'lower', finishedAt: 250 };
  assert.equal(previousRoutineWorkout(session, [another, older])?.id, 'older');
});

test('progression uses the rep ceiling, target RIR, and chosen load increment', () => {
  const target = { reps: '8 – 12', rpe: 8 };
  const previous: SetLog = { id: 'last', exerciseId: 'bench-press', setIndex: 0, weightKg: 25, reps: 11, rir: 2 };
  assert.deepEqual(nextSetProgression(target, previous, 1), { weightKg: 25, reps: 12 });
  assert.deepEqual(nextSetProgression(target, { ...previous, reps: 12 }, 1), { weightKg: 26, reps: 8 });
  assert.equal(nextSetProgression(target, { ...previous, rir: 1 }, 1), undefined);
  assert.equal(nextSetProgression(target, { ...previous, rir: undefined }, 1), undefined);
  assert.equal(nextSetProgression(target, { ...previous, reps: 12, weightKg: 0 }, 1), undefined);
  assert.equal(nextSetProgression(target, { ...previous, setType: 'warmup' }, 1), undefined);
  assert.equal(nextSetProgression({ ...target, reps: 'AMRAP' }, previous, 1), undefined);
});

test('mobile set history scopes by routine and keeps valid historical sets in workout order', () => {
  const set: SetLog = { id: 'log', exerciseId: 'bench-press', setIndex: 0, weightKg: 0, reps: 8, rir: 0 };
  const older: WorkoutSession = { id: 'older', date: '2026-12-04', sessionId: planned.id, title: 'Upper', startedAt: 100, sets: [set] };
  const latest = { ...older, id: 'latest', sessionId: 'other', date: '2026-12-05', startedAt: 200 };
  const history: WorkoutSession[] = [older, latest,
    { ...latest, id: 'attendance', logMode: 'attendance', startedAt: 275 },
    { ...latest, id: 'future', date: '2026-12-06', startedAt: 700 },
    { ...latest, id: 'invalid', startedAt: 250, sets: [{ ...set, reps: 0 }] },
  ];
  const match = { exerciseId: set.exerciseId, date: session.date, before: session.startedAt };
  assert.deepEqual(recentExerciseWorkouts(history, match).map(({ id }) => id), ['latest', 'older']);
  const archive = Array.from({ length: 12 }, (_, i) => ({ ...older, startedAt: i, id: String(i) }));
  assert.equal(recentExerciseWorkouts(archive, match).length, 5);
  const expanded = recentExerciseWorkouts([...history, ...archive], { ...match, routineId: planned.id }, 11);
  assert.equal(expanded.length, 11);
  assert.deepEqual(expanded.slice(5).map(row => row.id), ['7', '6', '5', '4', '3', '2']);
  assert.equal(expanded[10].sets.get(0)?.rir, 0);
  const same = recentExerciseWorkouts(history, { ...match, routineId: planned.id });
  assert.deepEqual(same.map(({ id }) => id), ['older']);
  assert.deepEqual(same[0].sets.get(0), set);
});

test('historical values can only fill an unfinished mobile set of the same type', () => {
  const current = session.sets['bench-press-1'];
  const previous: SetLog = { id: 'old', exerciseId: 'bench-press', setIndex: 1, weightKg: 0, reps: 8 };
  assert.equal(canFillMobileSet(current, previous), true);
  assert.equal(canFillMobileSet({ ...current, setType: 'normal' }, previous), true);
  assert.equal(canFillMobileSet({ ...current, completed: true }, previous), false);
  assert.equal(canFillMobileSet(current, { ...previous, setType: 'warmup' }), false);
  assert.equal(canFillMobileSet(current, { ...previous, reps: 0 }), false);
  assert.equal(canFillMobileSet(undefined, previous), false);
});

test('quick reuse finds the newest compatible set at the same index in the selected history', () => {
  const normal: SetLog = { id: 'normal', exerciseId: 'bench-press', setIndex: 1, weightKg: 45, reps: 8, rir: 0 };
  const older: WorkoutSession = { id: 'older', date: '2026-12-04', sessionId: planned.id, title: 'Upper', startedAt: 100, sets: [normal] };
  const newer: WorkoutSession = { ...older, id: 'newer', date: '2026-12-05', sessionId: 'other', startedAt: 200,
    sets: [{ ...normal, setIndex: 0 }, { ...normal, setType: 'warmup' }] };
  const all = recentExerciseWorkouts([older, newer], { exerciseId: normal.exerciseId, before: 300 });
  const current = session.sets['bench-press-1'];
  assert.equal(previousMatchingMobileSet(all, 1, current)?.set, normal);
  assert.equal(previousMatchingMobileSet(all, 1, { ...current, setType: 'warmup' })?.workout.id, 'newer');
  assert.equal(previousMatchingMobileSet(all, 2, current), undefined);
  assert.equal(previousMatchingMobileSet(all, 1, { ...current, completed: true }), undefined);
  const other = recentExerciseWorkouts([older, newer], { exerciseId: normal.exerciseId, before: 300, routineId: 'other' });
  assert.equal(previousMatchingMobileSet(other, 1, current), undefined);
});

test('RIR preserves zero, accepts older RPE-only values, and stays blank without valid effort', () => {
  assert.equal(workoutSetRir({ rir: 0, rpe: 8 }), 0);
  assert.equal(workoutSetRir({ rpe: 7.5 }), 2.5);
  assert.equal(workoutSetRir({}), undefined);
  assert.equal(workoutSetRir({ rpe: 11 }), undefined);
});


const secondExercise = { exerciseId: 'lat-pulldown', sets: 2, reps: '8', rpe: 8, restSeconds: 60 };
const twoExerciseDraft: ActiveSessionState = {
  ...session, prescriptions: [...session.prescriptions, secondExercise],
  sets: { ...session.sets, 'lat-pulldown-0': { completed: false, weightKg: 35, reps: 8 }, 'lat-pulldown-1': { completed: false, weightKg: 35, reps: 8 } },
};
test('mobile cursor resolves a saved exercise, unfinished legacy draft and removed exercise safely', () => {
  assert.equal(mobileWorkoutFocusIndex(twoExerciseDraft), 0);
  assert.equal(mobileWorkoutFocusIndex({ ...twoExerciseDraft, focusedExerciseId: 'lat-pulldown' }), 1);
  const firstDone = { ...twoExerciseDraft, sets: { ...twoExerciseDraft.sets, 'bench-press-1': { ...twoExerciseDraft.sets['bench-press-1'], completed: true } } };
  assert.equal(mobileWorkoutFocusIndex(firstDone), 1);
  assert.equal(mobileWorkoutFocusIndex({ ...firstDone, focusedExerciseId: 'removed-exercise' }), 1);
  assert.equal(mobileWorkoutFocusIndex({ ...firstDone, focusedExerciseId: 'bench-press' }), 0); // keep explicitly viewed completed exercise
  const allDone = { ...firstDone, sets: Object.fromEntries(Object.entries(firstDone.sets).map(([key,value])=>[key,{...value,completed:true}])) };
  assert.equal(mobileWorkoutFocusIndex(allDone), 1);
  assert.equal(mobileWorkoutFocusIndex({ ...allDone, prescriptions: [] }), 0);
});

test('next set and rest context prefer the viewed exercise and wrap to remaining sets', () => {
  const focused = { ...twoExerciseDraft, focusedExerciseId: 'lat-pulldown' };
  const snapshot = workoutActivitySnapshot(focused, () => undefined, 5000, 'vi');
  assert.equal(snapshot.total,4); assert.equal(snapshot.completed,1);
  assert.deepEqual(snapshot.next, { exercise:'lat-pulldown', position:'Bài 2 · Hiệp 1', target:'35 kg × 8' });
  const oneDone: ActiveSessionState = { ...focused, sets:{...focused.sets,'lat-pulldown-0':{...focused.sets['lat-pulldown-0'],completed:true}} };
  assert.equal(workoutActivitySnapshot(oneDone,()=>undefined,5000,'vi').next?.position,'Bài 2 · Hiệp 2');
  const bothDone = { ...oneDone, sets:{...oneDone.sets,'lat-pulldown-1':{...oneDone.sets['lat-pulldown-1'],completed:true}} };
  assert.equal(workoutActivitySnapshot(bothDone,()=>undefined,5000,'en').next?.position,'Exercise 1 · Set 2');
  assert.deepEqual(firstEditableWorkoutSet(focused, 1), { exerciseId: 'lat-pulldown', index: 0 });
  assert.deepEqual(firstEditableWorkoutSet(oneDone, 1), { exerciseId: 'lat-pulldown', index: 1 });
  assert.deepEqual(firstEditableWorkoutSet(bothDone, 1), { exerciseId: 'bench-press', index: 1 });
  assert.equal(workoutActivitySnapshot(bothDone,()=>undefined,5000,'en').restEnd,5000);
});


test('mobile load steps preserve microplate precision and never reduce below zero', () => {
  assert.equal(adjustMobileLoad(20,1.25),21.25);
  assert.equal(adjustMobileLoad(21.25,-1.25),20);
  assert.equal(adjustMobileLoad(20,0.125),20.125);
  assert.equal(adjustMobileLoad(0.125,-1.25),0);
  assert.equal(adjustMobileLoad(10.2,0.125),10.325);
  assert.equal(mobileLoadIncrement(1.25),1.25);
  assert.equal(mobileLoadIncrement(null),2.5);
  assert.equal(mobileLoadIncrement(-1),2.5);
  assert.equal(mobileLoadIncrement('1.25'),2.5);
});

test('numeric draft preserves comma and trailing separators, but external steppers invalidate stale text', () => {
  assert.equal(reconcileMobileNumericDraft('42,5',42.5),'42,5');
  assert.equal(reconcileMobileNumericDraft('42.',42),'42.');
  assert.equal(reconcileMobileNumericDraft('42,5',43.75),null);
  assert.equal(reconcileMobileNumericDraft('',12),null);
  assert.equal(reconcileMobileNumericDraft('.',0),null);
});

test('completed sets compare only matching rows and preserve unknown effort', () => {
  const old = { id: 's', exerciseId: 'bench-press', setIndex: 0, weightKg: 40.1, reps: 9, rpe: 8 };
  const history = [{ id: 'a', date: '2026-01-01', title: 'Upper', sets: new Map([[0, old]]) }];
  const row = { completed: true, weightKg: 40.225, reps: 8 };
  assert.equal(completedSetComparison(history, 0, row)?.delta, '+0.125 kg · -1 rep');
  assert.equal(completedSetComparison(history, 0, { ...row, rir: 0 })?.delta, '+0.125 kg · -1 rep · RIR -2');
  assert.equal(completedSetComparison(history, 0, { ...row, completed: false }), undefined);
  assert.equal(completedSetComparison(history, 0, { ...row, setType: 'warmup' }), undefined);
  assert.equal(completedSetComparison(history, 1, row), undefined);
  const older = { ...history[0], date: "2025-12-25", sets: new Map([[0, { ...old, weightKg: 41, reps: 6, rir: 0 }]]) };
  assert.deepEqual(completedSetComparison([older], 0, { ...row, rir: 1.5 }), {
    date: older.date, delta: "-0.775 kg · +2 reps · RIR +1.5",
  });
});

test('copy only load and reps from the latest valid logged set of the same type', () => {
  const logged = { completed: true, weightKg: 42.625, reps: 8, rir: 0 };
  const target = { completed: false, weightKg: 30, reps: 10, rir: 1.5, setType: 'normal' as const };
  assert.deepEqual(previousLoggedSet([logged, { ...logged, setType: 'warmup' }, undefined,
    { ...logged, reps: 0 }, target, target], 5), { number: 1, weightKg: 42.625, reps: 8 });
  assert.equal(previousLoggedSet([logged, { ...target, completed: true }, target], 2), undefined);
  assert.equal(previousLoggedSet([logged, { ...target, completed: true }], 1), undefined);
  assert.equal(previousLoggedSet([target, { ...target, reps: 9 }], 1), undefined);
});

test('finish review returns to the first editable set in plan order', () => {
  const other = { ...planned.prescriptions[0], exerciseId: 'row' };
  const draft = { ...session, prescriptions: [...session.prescriptions, other],
    sets: { ...session.sets, 'row-1': session.sets['bench-press-1'] } };
  assert.deepEqual(firstEditableWorkoutSet(draft), { exerciseId: 'bench-press', index: 1 });
  assert.deepEqual(firstEditableWorkoutSet({ ...draft, prescriptions: [other] }), { exerciseId: 'row', index: 1 });
  assert.equal(firstEditableWorkoutSet({ ...session, sets: { 'bench-press-0': session.sets['bench-press-0'] } }), undefined);
});
