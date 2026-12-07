import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_BUDGET, DEFAULT_HEALTH_PROFILE } from '../types/productivity';
import { buildFitnessCsv } from './fitnessDataCsv';
import type { ProductivitySnapshotData } from './productivityBackup';

const day = '2026-12-05';
const range = { startDate: day, endDate: day };
const data: ProductivitySnapshotData = {
  tasks: [], goals: [], sessions: [], transactions: [], budget: DEFAULT_BUDGET, healthProfile: DEFAULT_HEALTH_PROFILE,
  workouts: [{ id: 'manual', date: day, name: 'Walk', type: 'sport', durationMin: 30, createdAt: 1 }],
  wellness: [],
  healthLogs: [
    { date: day, source: 'apple-health', steps: 0, weightKg: 70 },
    { date: '2026-12-06', steps: 100 },
  ],
  bodyPoints: [{ id: 'body', date: day, weightKg: 71, bodyFatPct: 20, createdAt: 1 }],
  workoutSessions: [
    { id: 'log', date: day, title: 'Upper', startedAt: 0, finishedAt: 60_000, sets: [
      { id: 'set', exerciseId: 'row', setIndex: 0, reps: 10, weightKg: 0, rir: 0 },
    ] },
    { id: 'attendance', date: day, title: 'Rest', startedAt: 0, sets: [] },
  ],
  meals: [
    { id: 'meal', date: day, slot: 'lunch', description: 'Cơm "gà", thêm rau', notes: '=1+1', createdAt: 1,
      items: [{ name: 'Rau', kcal: 0, protein: 0, carbs: 0, fat: 0, amount: 100, unit: 'g' }] },
    { id: 'next', date: '2026-12-06', slot: 'lunch', description: 'Next', createdAt: 1, items: [] },
  ],
};

test('meal exports include both date boundaries, Unicode and safe spreadsheet cells', () => {
  const result = buildFitnessCsv(data, 'meals', range);
  assert.equal(result.rowCount, 1);
  assert.equal(result.csv.codePointAt(0), 0xFEFF);
  assert.match(result.csv, /"Cơm ""gà"", thêm rau","'=1\+1","1","Rau","100","g","0","0"/);
  assert.doesNotMatch(result.csv, /"next"/);
  assert.equal(buildFitnessCsv(data, 'meals', { startDate: '', endDate: '' }).rowCount, 2);
});

test('workout exports retain legacy sessions, attendance and zero load or RIR', () => {
  const result = buildFitnessCsv(data, 'workouts', range);
  assert.equal(result.rowCount, 3);
  assert.match(result.csv, /"attendance","session","Rest"/);
  assert.match(result.csv, /"set","row","0",,"0","10","0"/);
  assert.match(result.csv, /"manual","sport","Walk"/);
});

test('workout exports include logged sports and keep placeholder sets out of attendance', () => {
  const result = buildFitnessCsv({
    ...data,
    sportSessions: [
      { id: 'pitch', date: day, type: 'football', durationMin: 60, note: 'Sân 7', createdAt: 1 },
      { id: 'next', date: '2026-12-06', type: 'running', durationMin: 10, createdAt: 1 },
    ],
    workoutSessions: [...data.workoutSessions!, {
      id: 'quick', date: day, title: 'Upper', startedAt: 0, note: 'Hoàn thành theo giáo án thể hình cá nhân.',
      sets: [{ id: 'placeholder', exerciseId: 'row', setIndex: 0, reps: 10, weightKg: 20 }],
    }],
  }, 'workouts', range);
  assert.equal(result.rowCount, 5);
  assert.match(result.csv, /"pitch","sport_session","football",,,,"60","Sân 7"/);
  assert.match(result.csv, /"quick","session","Upper"[^\r\n]+,"attendance"/);
  assert.doesNotMatch(result.csv, /placeholder|"next"/);
});

test('daily nutrition exports preserve manual zeros, meal sources and locked targets', () => {
  const targetDate = '2026-12-07';
  const result = buildFitnessCsv({
    ...data,
    healthLogs: [{ date: day, caloriesIn: 150, protein: 0, nutritionComplete: true }, { date: '2026-12-06', steps: 200 }],
    nutritionSettings: { overrides: {}, tdeeOffset: 0, targetSnapshots: {
      [day]: { date: day, kcal: 2100, protein: 140, carbs: 220, fat: 65, goal: 'maintain', source: 'manual' },
      [targetDate]: { date: targetDate, kcal: 2200, protein: 140, carbs: 250, fat: 65, goal: 'maintain', source: 'template', template: 'training' },
    } },
  }, 'nutrition', { startDate: day, endDate: targetDate });
  assert.equal(result.rowCount, 2);
  assert.match(result.csv, /"true","150","manual","2100","0","manual","140","0","meal","220"/);
  assert.match(result.csv, /2026-12-07[^\r\n]+"2200"[^\r\n]+"template","training"/);
  assert.doesNotMatch(result.csv, /2026-12-06/);
});

test('measurement exports keep both measurement sources and omit out-of-range days', () => {
  const result = buildFitnessCsv(data, 'measurements', range);
  assert.equal(result.rowCount, 2);
  assert.match(result.csv, /"apple-health","70",,,,,,"0"/);
  assert.match(result.csv, /"body","body_point","71","20"/);
  assert.doesNotMatch(result.csv, /2026-12-06/);
  assert.equal(buildFitnessCsv(data, 'measurements', { startDate: '2026-12-07', endDate: '' }).rowCount, 0);
  assert.throws(() => buildFitnessCsv(data, 'measurements', { startDate: '2026-12-07', endDate: day }), RangeError);
});
