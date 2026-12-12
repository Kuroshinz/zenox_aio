import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MealLog } from '../types/productivity';
import { dailyMacroIntake, latestMeasuredWeight, manualDayTypeTarget, mergeDayTypeTargets } from './dailyMacroTargets';

test('daily macro intake fills gaps from meals and respects zeroes entered in the health log', () => {
  const date = '2026-12-05';
  const meals: MealLog[] = [{
    id: 'meal', date, slot: 'breakfast', description: '', createdAt: 1,
    items: [{ name: 'Breakfast', amount: 150, unit: 'g', kcal: 400, protein: 25, fat: 10, carbs: 50 }],
  }];
  assert.deepEqual(dailyMacroIntake(meals, date, { date, source: 'manual', protein: 0 }), {
    kcal: 400, protein: 0, fat: 10, carbs: 50,
    sources: { kcal: 'meal', protein: 'manual', carbs: 'meal', fat: 'meal' },
  });
  assert.equal(dailyMacroIntake(meals, '2026-12-04').kcal, undefined);
  assert.deepEqual(dailyMacroIntake(meals, '2026-12-04').sources, {});
  assert.equal(latestMeasuredWeight([], [
    { date, source: 'manual', weightKg: 75 },
    { date: '2026-12-06', source: 'manual', weightKg: 0 },
    { date: '2026-12-04', source: 'manual', weightKg: 74 },
  ]), 75);
});

test('manual day-type targets are independent by goal and template, including reset and older sync payloads', () => {
  const training = { kcal: 2400, protein: 120, carbs: 300, fat: 80 };
  const rest = { kcal: 2200, protein: 120, carbs: 260, fat: 80 };
  const initial = { bulk: { training: { values: training, updatedAt: 10 } } };
  const both = mergeDayTypeTargets(initial, { bulk: { rest: { values: rest, updatedAt: 11 } } });
  const settings = { overrides: {}, tdeeOffset: 0, dayTypeTargets: both };
  assert.deepEqual(manualDayTypeTarget(settings, 'bulk', 'training'), training);
  assert.deepEqual(manualDayTypeTarget(settings, 'bulk', 'rest'), rest);
  assert.equal(manualDayTypeTarget(settings, 'maintain', 'training'), undefined);
  const reset = mergeDayTypeTargets(both, { bulk: { training: { values: null, updatedAt: 12 } } });
  const synced = mergeDayTypeTargets(reset, initial);
  assert.equal(manualDayTypeTarget({ ...settings, dayTypeTargets: synced }, 'bulk', 'training'), undefined);
  assert.deepEqual(manualDayTypeTarget({ ...settings, dayTypeTargets: synced }, 'bulk', 'rest'), rest);
  assert.deepEqual(mergeDayTypeTargets(synced, undefined), synced);
});

test('same-day measurements use the last edited valid body point consistently', () => {
  const date = '2026-12-05';
  const points = [
    { id: 'old', date, weightKg: 75.6, bodyFatPct: 0, createdAt: 100 },
    { id: 'edited', date, weightKg: 75.2, bodyFatPct: 0, createdAt: 50, updatedAt: 110 },
    { id: 'invalid', date, weightKg: 0, bodyFatPct: 0, createdAt: 120 },
  ];
  assert.equal(latestMeasuredWeight(points, [{ date, weightKg: 75 }]), 75.2);
  assert.equal(latestMeasuredWeight(points, [{ date: '2026-12-06', weightKg: 74.9 }]), 74.9);
});
