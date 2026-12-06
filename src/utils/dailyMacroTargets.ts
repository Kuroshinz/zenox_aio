import type { BodyPoint, CtgRoadmapPhase, DailyTargetSnapshot, Goal, HealthDayLog, MealLog, NutritionSettings } from '../types/productivity';
import { calorieTarget, dayTotals, macroTargets } from './fitnessMetrics';

export function latestMeasuredWeight(bodyPoints: BodyPoint[], healthLogs: HealthDayLog[]): number | undefined {
  let latestDate = '';
  let weight: number | undefined;
  for (const entry of [...bodyPoints, ...healthLogs]) {
    if (entry.date > latestDate && Number.isFinite(entry.weightKg) && (entry.weightKg ?? 0) > 0) {
      latestDate = entry.date;
      weight = entry.weightKg;
    }
  }
  return weight;
}

export function dailyMacroIntake(meals: MealLog[], date: string, log?: HealthDayLog) {
  const hasMeals = meals.some((meal) => meal.date === date && meal.items.length > 0);
  const totals = dayTotals(meals, date);
  return {
    kcal: log?.caloriesIn ?? (hasMeals ? Math.round(totals.kcal) : undefined),
    protein: log?.protein ?? (hasMeals ? Math.round(totals.protein * 10) / 10 : undefined),
    carbs: log?.carbs ?? (hasMeals ? Math.round(totals.carbs * 10) / 10 : undefined),
    fat: log?.fat ?? (hasMeals ? Math.round(totals.fat * 10) / 10 : undefined),
    hasMeals,
  };
}

export function baseDailyMacroTargets(tdee: number, weight: number, goal: Goal, settings: NutritionSettings, phase?: CtgRoadmapPhase | null) {
  const override = settings.overrides?.[goal];
  const hasOverride = [override?.kcal, override?.protein, override?.carbs, override?.fat].some((value) => (value ?? 0) > 0);
  if (phase && !hasOverride) return { kcal: phase.targetKcal, ...phase.macros, manual: false };
  return macroTargets(calorieTarget(tdee, goal, settings.tdeeOffset), weight, goal, settings);
}

export function mergeDailyTargetSnapshots(
  existing: NutritionSettings['targetSnapshots'],
  incoming: NutritionSettings['targetSnapshots'],
): NutritionSettings['targetSnapshots'] {
  if (!existing || !incoming) return incoming ?? existing;
  const result = { ...existing };
  for (const [date, target] of Object.entries(incoming)) {
    if (!result[date] || (target.updatedAt ?? 0) >= (result[date].updatedAt ?? 0)) {
      result[date] = target;
    }
  }
  return result;
}

export function isUsableDailyTarget(target: Pick<DailyTargetSnapshot, 'kcal' | 'protein' | 'carbs' | 'fat'>): boolean {
  return target.kcal > 0 && [target.kcal, target.protein, target.carbs, target.fat].every((value) => Number.isFinite(value) && value >= 0);
}
