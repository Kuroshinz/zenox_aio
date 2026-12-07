import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DailyTargetSnapshot, MealLog, WorkoutSession } from '../types/productivity';
import { buildHealthProgress, buildHealthProgressCsv } from './healthProgress';

const base = { period: 7 as const, endDate: '2026-12-06', bodyPoints: [], healthLogs: [], meals: [], workouts: [], plans: [] };

test('sleep uses logged days only and includes available log source in CSV', () => {
  const report = buildHealthProgress({ ...base, completeDaysOnly: true, healthLogs: [
    { date: '2026-12-03', sleepHours: 7.5, source: 'apple-health' },
    { date: '2026-12-04', sleepHours: 0, source: 'manual' },
    { date: '2026-12-05', sleepHours: 25 },
    { date: '2026-12-06', steps: 8000 },
  ] });
  assert.deepEqual(report.sleep, [
    { date: '2026-12-03', hours: 7.5 },
    { date: '2026-12-04', hours: 0 },
  ]);
  assert.equal(report.averageSleep, 3.75);
  assert.match(buildHealthProgressCsv(report), /"7.5","apple-health"/);
  assert.equal(buildHealthProgress(base).averageSleep, undefined);
});

test('reports only measured days and compares intake against locked targets on matching dates', () => {
  const meal: MealLog = {
    id: 'meal', date: '2026-12-03', slot: 'lunch', description: 'Lunch', createdAt: 1,
    items: [{ name: 'Rice', unit: 'g', amount: 100, kcal: 600, protein: 15, carbs: 90, fat: 20 }],
  };
  const target: DailyTargetSnapshot = { date: '2026-12-03', kcal: 1000, protein: 40, carbs: 120, fat: 40, goal: 'maintain' };
  const report = buildHealthProgress({
    ...base,
    meals: [meal, { ...meal, date: '2026-11-29' }],
    healthLogs: [
      { date: '2026-12-02', weightKg: 80, caloriesIn: 600 },
      { date: '2026-12-03', caloriesIn: 900, protein: 0 },
      { date: '2026-12-05', caloriesIn: 0, weightKg: 79 },
    ],
    bodyPoints: [
      { id: 'first', date: '2026-12-02', weightKg: 78, bodyFatPct: 20, createdAt: 5 },
      { id: 'latest', date: '2026-12-02', weightKg: 81, bodyFatPct: 20, createdAt: 10 },
    ],
    targets: { [target.date]: target },
  });
  assert.equal(report.rows[0].date, '2026-11-30');
  assert.equal(report.loggedDays, 3);
  assert.deepEqual(report.macros[0], { macro: 'kcal', days: 3, average: 500, targetDays: 1, targetPct: 90 });
  assert.deepEqual(report.macros[1], { macro: 'protein', days: 1, average: 0, targetDays: 1, targetPct: 0 });
  assert.equal(report.weight.length, 2);
  assert.equal(report.weightChange, -2);
  const csv = buildHealthProgressCsv(report);
  assert.equal(csv.split('\r\n').length, 8);
  assert.match(csv, /"2026-12-03","","0","0","0","0","0","900","1000","0","40","90","120","20","40"/);
  assert.match(csv, /"2026-12-04","","0","0","0","0","0","","","","","","","",""/);
});

test('the complete-day filter shares one denominator with daily rows and CSV', () => {
  const report = buildHealthProgress({ ...base, completeDaysOnly: true, healthLogs: [
    { date: '2026-12-05', caloriesIn: 0, nutritionComplete: true },
    { date: '2026-12-04', caloriesIn: 900, nutritionComplete: false, weightKg: 70 },
  ] });
  assert.equal(report.loggedDays, 1);
  assert.equal(report.macros[0].average, 0);
  assert.equal(report.rows.find(({ date }) => date === '2026-12-04')?.actual.kcal, undefined);
  assert.equal(report.weight[0].kg, 70);
  assert.match(buildHealthProgressCsv(report), /"2026-12-05","","0","0","0","0","0","0","","","","","","","","1"/);
});

test('matches logged workouts to their planned dates and excludes warmups and attendance from volume', () => {
  const workout: WorkoutSession = {
    id: 'logged', date: '2026-12-04', title: 'Upper', sessionId: 'upper', startedAt: 1,
    sets: [
      { id: 'a', exerciseId: 'lat-row', setIndex: 0, reps: 8, weightKg: 30, setType: 'warmup' },
      { id: 'b', exerciseId: 'lat-row', setIndex: 1, reps: 8, weightKg: 50 },
    ],
  };
  const report = buildHealthProgress({
    ...base,
    workouts: [workout, { ...workout, id: 'attendance', date: '2026-12-01', sessionId: 'lower', sets: [] }],
    plans: [
      { id: 'upper', dayIndex: 0, title: 'Upper', weekIndex: 0, prescriptions: [], weekMoves: { '2026-11-30': '2026-12-04' } },
      { id: 'lower', dayIndex: 1, title: 'Lower', weekIndex: 0, prescriptions: [] },
      { id: 'another', dayIndex: 6, title: 'Upper', weekIndex: 0, prescriptions: [] },
    ],
  });
  assert.deepEqual(report.training, { planned: 3, completedPlans: 2, workouts: 2, workingSets: 1, volumeKg: 400 });
  assert.deepEqual(report.exercises, [{ id: 'lat-row', workingSets: 1, volumeKg: 400 }]);
  assert.equal(report.rows.find(({ date }) => date === '2026-11-30')?.planned, 0);
  assert.equal(report.loggedDays, 0);
  assert.equal(report.macros[0].average, undefined);
  assert.equal(report.weightChange, undefined);
});
