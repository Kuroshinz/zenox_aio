import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SetLog, WorkoutSession } from '../types/productivity';
import type { ActiveSessionState } from './workoutTracking';
import { previousRoutineWorkout, summarizeWorkout, workoutActivitySnapshot } from './mobileWorkout';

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
