import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Exercise, PlannedSession } from '../types/productivity';
import { csvCell, matchImportedWorkout, parseWorkoutSchedule, scheduleCsv, scheduleMarkdown } from './workoutScheduleImport';

test('Markdown and Excel CSV import the same recurring Upper/Lower schedule', () => {
  const schedule = parseWorkoutSchedule(scheduleMarkdown);
  assert.deepEqual(parseWorkoutSchedule('\uFEFF' + scheduleCsv), schedule);
  assert.deepEqual(schedule.map(({ title, dayIndex }) => [title, dayIndex]), [['Upper', 0], ['Lower', 1], ['Upper', 3]]);
  assert.equal(schedule[0].exercises[1].name, 'Lat Row');
  assert.equal(schedule[0].exercises[1].rir, 2);
});

test('quoted Vietnamese names, decimal RIR and semicolon CSV are preserved', () => {
  const header = scheduleCsv.split('\r\n')[0].replaceAll(',', ';');
  const [plan] = parseWorkoutSchedule(header + '\nChủ Nhật;"Vai; ngực";"Máy ""A""";2;8–12;0.5;0;chest');
  assert.equal(plan.dayIndex, 6);
  assert.equal(plan.title, 'Vai; ngực');
  assert.deepEqual(plan.exercises[0], { name: 'Máy "A"', sets: 2, reps: '8-12', rir: 0.5, restSeconds: 0, muscle: 'chest' });
  assert.equal(csvCell('=1+1'), '"\'=1+1"');
});

test('invalid rows and a repeated exercise are rejected before saving', () => {
  assert.throws(() => parseWorkoutSchedule(scheduleCsv.replace('6-10', '10-6')), /Dòng 2.*reps/);
  assert.throws(() => parseWorkoutSchedule(scheduleCsv + '\nMon,Upper,bench press,3,6-10,2,150,chest'), /bị lặp/);
});

test('import detects identical and conflicting prescriptions without conflating weekdays', () => {
  const [workout] = parseWorkoutSchedule(scheduleCsv);
  const catalog: Exercise[] = workout.exercises.map(({ name, muscle }, index) => ({
    id: `exercise-${index}`, name, muscle, equipment: '', cue: '',
  }));
  const plan: PlannedSession = {
    id: 'plan-1', weekIndex: 1, dayIndex: workout.dayIndex, title: ' UPPER ',
    prescriptions: workout.exercises.map(({ sets, reps, rir, restSeconds }, index) => ({
      exerciseId: catalog[index].id, sets, reps, rpe: 10 - rir, restSeconds,
    })),
    weekSlots: { '2026-12-07': { date: '2026-12-07', startTime: '20:00', durationMinutes: 60 } },
  };
  const alternative = { ...plan, id: 'plan-2', prescriptions: plan.prescriptions.slice().reverse() };
  assert.deepEqual(matchImportedWorkout(workout, [{ ...plan, dayIndex: 3 }], catalog), { kind: 'new' });
  assert.deepEqual(matchImportedWorkout(workout, [alternative, plan], catalog), { kind: 'duplicate' });
  assert.deepEqual(matchImportedWorkout(workout, [alternative], catalog), { kind: 'conflict', plan: alternative });
  assert.deepEqual(matchImportedWorkout(workout, [alternative, { ...alternative, id: 'plan-3' }], catalog), { kind: 'ambiguous' });
});
