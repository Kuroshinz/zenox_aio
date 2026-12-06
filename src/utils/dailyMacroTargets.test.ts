import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_NUTRITION_SETTINGS, SEED_CTG_PROFILE } from '../data/productivitySeed';
import type { CtgRoadmapPhase, DailyTargetSnapshot, HealthDayLog, MealLog } from '../types/productivity';
import { macroReferenceWeight, resolveDailyMacroTargets } from './dailyMacroTargets';
import { calculateDailyEnergyBalance, calculateMacroAdherenceReport, calculateMacroConsistencyHeatmap, resolveDailyIntake } from './fitnessMetrics';

const date = '2026-12-05';
const yesterday = '2026-12-04';
const meal = (day: string, kcal: number): MealLog => ({
  date: day, id: day, slot: 'lunch', description: '', createdAt: 1,
  items: [{ name: 'Rice and chicken', amount: 175, unit: 'g', kcal, protein: 22, carbs: 30, fat: 5 }],
});

test('logged macro values including zero override only the fields entered', () => {
  assert.deepEqual(resolveDailyIntake([], undefined).values, {});
  const result = resolveDailyIntake([meal(date, 550)], { date, caloriesIn: 0, protein: 32 });
  assert.deepEqual(result.values, { kcal: 0, protein: 32, carbs: 30, fat: 5 });
  assert.deepEqual(result.fromHealthLog, ['kcal', 'protein']);
  assert.equal(resolveDailyIntake([meal(date, 550)], { date, caloriesIn: Number.NaN }).values.kcal, 550);
});

test('reports and energy balance reconcile manual values and meals from the same day', () => {
  const meals = [meal(yesterday, 1900), meal(date, 550)];
  const healthLogs: HealthDayLog[] = [
    { date, caloriesIn: 0, protein: 32, nutritionComplete: true },
    { date: '2026-12-03', caloriesIn: 1750 },
    { date: '2026-12-02', nutritionComplete: true },
  ];
  const params = { meals, healthLogs, currentTargets: { kcal: 2000, protein: 100 }, referenceDateStr: date };
  const report = calculateMacroAdherenceReport(params);
  assert.equal(report.loggedDays, 3);
  assert.deepEqual(report.dailyBreakdown.map(({ actualKcal }) => actualKcal), [1750, 1900, 0]);
  assert.deepEqual(calculateMacroAdherenceReport({ ...params, completedOnly: true }).dailyBreakdown.map((day) => day.date), [date]);
  assert.equal(calculateMacroConsistencyHeatmap(params).weeks.at(-1)?.at(-1)?.status, 'below');
  assert.equal(calculateDailyEnergyBalance({ meals, healthLogs, date, weightKg: 70 }).consumedKcal, 0);
});

test('a saved daily target takes precedence over an active phase or new personal settings', () => {
  const phase = { phaseType: 'bulk', targetKcal: 2600, macros: { protein: 156, carbs: 320, fat: 78 } } as CtgRoadmapPhase;
  const target: DailyTargetSnapshot = {
    date: yesterday, kcal: 2000, protein: 130, carbs: 240, fat: 60, template: 'rest', goal: 'cut',
  };
  const settings = { ...DEFAULT_NUTRITION_SETTINGS, targetSnapshots: { [yesterday]: target } };
  const past = resolveDailyMacroTargets(yesterday, SEED_CTG_PROFILE, 70, settings, phase);
  assert.equal(past.targets, target);
  assert.equal(resolveDailyMacroTargets(date, SEED_CTG_PROFILE, 70, settings, phase).targets.kcal, 2600);
  const overridden = { ...settings, overrides: { bulk: { kcal: 2300 } } };
  assert.equal(resolveDailyMacroTargets(date, SEED_CTG_PROFILE, 70, overridden, phase).targets.kcal, 2300);
  assert.equal(resolveDailyMacroTargets(yesterday, SEED_CTG_PROFILE, 70, overridden, phase).targets.kcal, 2000);
});

test('reference weight uses a valid value on or before the selected day', () => {
  const logs = [{ date, weightKg: 72 }, { date: yesterday, weightKg: 70 }];
  const points = [{ date: yesterday, id: 'p', createdAt: 1, bodyFatPct: 18, weightKg: 71 }];
  assert.equal(macroReferenceWeight(yesterday, logs, points, 65), 70);
  assert.equal(macroReferenceWeight(date, logs, points, 65), 72);
  assert.equal(macroReferenceWeight('2026-12-01', logs, points, 65), 65);
});
