import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PlannedSession } from '../types/productivity';
import { applyWorkoutImportChoice, parseWeeklyWorkout, plannedWorkoutsToWeeklyCsv, reviewWeeklyWorkout, weeklyWorkoutTemplate } from './workoutScheduleImport';

test('both formats produce the same four days and reuse one Upper with Lat Row', () => {
  const markdown = parseWeeklyWorkout(weeklyWorkoutTemplate('markdown'));
  const csv = parseWeeklyWorkout('\uFEFF' + weeklyWorkoutTemplate('csv'));
  assert.deepEqual(markdown, csv);
  assert.deepEqual(markdown.errors, []);
  assert.deepEqual(markdown.sessions.map((item) => [item.dayIndex, item.title]), [[0, 'Upper'], [1, 'Lower'], [3, 'Upper'], [4, 'Lower']]);
  assert.deepEqual(markdown.sessions[0].prescriptions, markdown.sessions[2].prescriptions);
  assert.ok(markdown.sessions[0].exerciseNames.includes('Lat Row'));
});

test('quoted CSV preserves a title with punctuation and respects zero RIR and zero rest', () => {
  const result = parseWeeklyWorkout('day;workout;exercise;sets;reps;rir;rest_seconds\nChủ Nhật;"Lưng, ""xô""";Lat Row;2;8–12;0;0');
  assert.deepEqual(result.errors, []);
  assert.equal(result.sessions[0].title, 'Lưng, "xô"');
  assert.deepEqual(result.sessions[0].prescriptions[0], { exerciseId: 'seated-cable-row', sets: 2, reps: '8-12', rpe: 10, restSeconds: 0 });
});

test('invalid legacy names or duplicate exercise IDs report errors on their original lines', () => {
  const result = parseWeeklyWorkout('day,workout,exercise,sets,reps,rir,rest_seconds\nMon,Upper,Lat Row,2,8,2,90\nMon,Upper,seated-cable-row,2,8,2,90\nMon,Upper,Lat Row XYZ,2,8,2,90\nFri,Lower,Leg Press,2,10-6,2,90');
  assert.deepEqual(result.errors.map((error) => error.line), [3, 4, 5]);
  assert.match(result.errors[0].message, /đã có/);
  assert.match(result.errors[1].message, /Chưa có bài/);
  assert.match(result.errors[2].message, /Reps/);
  assert.equal(parseWeeklyWorkout('day,workout,exercise,sets,reps,rir,rest_seconds\nMon,"Upper').errors[0].line, 2);
});

test('repeat imports skip equal sessions and explicit replacements preserve plan and schedule identity', () => {
  const { sessions } = parseWeeklyWorkout(weeklyWorkoutTemplate('csv'));
  const original: PlannedSession = { ...sessions[0], id: 'existing-upper', weekIndex: 4,
    weekMoves: { '2026-11-30': '2026-12-02' }, createdAt: 1 };
  const review = reviewWeeklyWorkout(sessions, [original]);
  assert.deepEqual(review.map(({ status }) => status), ['duplicate', 'new', 'new', 'new']);
  assert.equal(applyWorkoutImportChoice(review[0]), undefined);
  const adjusted = { ...sessions[0], prescriptions: [{ ...sessions[0].prescriptions[0], sets: 6 }, ...sessions[0].prescriptions.slice(1)] };
  const [conflict] = reviewWeeklyWorkout([adjusted], [original]);
  assert.equal(conflict.status, 'conflict');
  assert.equal(applyWorkoutImportChoice(conflict), undefined);
  assert.deepEqual(applyWorkoutImportChoice(conflict, original.id), {
    kind: 'update', plan: { ...original, prescriptions: adjusted.prescriptions },
  });
  const copied = parseWeeklyWorkout(plannedWorkoutsToWeeklyCsv([original]));
  assert.equal(reviewWeeklyWorkout(copied.sessions, [original])[0].status, 'duplicate');
});

test('motion between formats is determined by the header, not a pipe in a quoted CSV title', () => {
  const result = parseWeeklyWorkout('day,workout,exercise,sets,reps,rir,rest_seconds\nMon,"Upper\n| lưng",Lat Row,2,8,2,90');
  assert.deepEqual(result.errors, []);
  assert.equal(result.sessions[0].title, 'Upper\n| lưng');
});
