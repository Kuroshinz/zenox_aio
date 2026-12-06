import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MealLog } from '../types/productivity';
import { dailyMacroIntake, latestMeasuredWeight } from './dailyMacroTargets';

test('daily macro intake fills gaps from meals and respects zeroes entered in the health log', () => {
  const date = '2026-12-05';
  const meals: MealLog[] = [{
    id: 'meal', date, slot: 'breakfast', description: '', createdAt: 1,
    items: [{ name: 'Breakfast', amount: 150, unit: 'g', kcal: 400, protein: 25, fat: 10, carbs: 50 }],
  }];
  assert.deepEqual(dailyMacroIntake(meals, date, { date, source: 'manual', protein: 0 }), {
    kcal: 400, protein: 0, fat: 10, carbs: 50, hasMeals: true,
  });
  assert.equal(dailyMacroIntake(meals, '2026-12-04').kcal, undefined);
  assert.equal(latestMeasuredWeight([], [
    { date, source: 'manual', weightKg: 75 },
    { date: '2026-12-06', source: 'manual', weightKg: 0 },
    { date: '2026-12-04', source: 'manual', weightKg: 74 },
  ]), 75);
});
