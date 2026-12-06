import assert from 'node:assert/strict';
import { test } from 'node:test';
import { csvCell, parseWorkoutSchedule, scheduleCsv, scheduleMarkdown } from './workoutScheduleImport';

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
