import type { BodyPoint, CtgRoadmapPhase, DailyTargetSnapshot, DayTypeMacroTemplate, DayTypeTargets, Goal, HealthDayLog, MealLog, NutritionSettings } from '../types/productivity';
import { calorieTarget, dayTotals, macroTargets } from './fitnessMetrics';

export const dailyMacroFields = ['kcal', 'protein', 'carbs', 'fat'] as const;
type DailyMacroField = typeof dailyMacroFields[number];
type MacroSource = 'manual' | 'meal';

function validWeight(weight: number | undefined): weight is number {
  return weight !== undefined && Number.isFinite(weight) && weight > 0;
}

function latestBodyPoint(points: readonly BodyPoint[]): BodyPoint | undefined {
  return points.reduce<BodyPoint | undefined>((best, item) => {
    if (!item.date || !validWeight(item.weightKg)) return best;
    if (!best || item.date > best.date || (item.date === best.date &&
        (item.updatedAt ?? item.createdAt) > (best.updatedAt ?? best.createdAt))) return item;
    return best;
  }, undefined);
}

export function latestMeasuredWeight(bodyPoints: BodyPoint[], healthLogs: HealthDayLog[]): number | undefined {
  let latestLog: HealthDayLog | undefined;
  for (const entry of healthLogs) {
    if (entry.date && validWeight(entry.weightKg) && (!latestLog || entry.date > latestLog.date || (entry.date === latestLog.date &&
        (entry.updatedAt ?? 0) > (latestLog.updatedAt ?? 0)))) {
      latestLog = entry;
    }
  }
  const latestPoint = latestBodyPoint(bodyPoints);
  return latestPoint && (!latestLog || latestPoint.date >= latestLog.date) ? latestPoint.weightKg : latestLog?.weightKg;
}

export function dailyMacroIntake(meals: MealLog[], date: string, log?: HealthDayLog) {
  const hasMeals = meals.some((meal) => meal.date === date && meal.items.length > 0);
  const totals = dayTotals(meals, date);
  const manual = { kcal: log?.caloriesIn, protein: log?.protein, carbs: log?.carbs, fat: log?.fat };
  const sources: Partial<Record<DailyMacroField, MacroSource>> = {};
  for (const field of dailyMacroFields) {
    if (manual[field] != null) sources[field] = 'manual';
    else if (hasMeals) sources[field] = 'meal';
  }
  return {
    kcal: manual.kcal ?? (hasMeals ? Math.round(totals.kcal) : undefined),
    protein: manual.protein ?? (hasMeals ? Math.round(totals.protein * 10) / 10 : undefined),
    carbs: manual.carbs ?? (hasMeals ? Math.round(totals.carbs * 10) / 10 : undefined),
    fat: manual.fat ?? (hasMeals ? Math.round(totals.fat * 10) / 10 : undefined),
    sources,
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

export function manualDayTypeTarget(settings: NutritionSettings, goal: Goal, template: DayTypeMacroTemplate) {
  const values = settings.dayTypeTargets?.[goal]?.[template]?.values;
  return values && isUsableDailyTarget(values) ? values : undefined;
}

export function mergeDayTypeTargets(existing: DayTypeTargets | undefined, incoming: DayTypeTargets | undefined): DayTypeTargets | undefined {
  if (!existing || !incoming) return incoming ?? existing;
  const result = { ...existing };
  for (const goal of ['bulk', 'maintain', 'cut'] as const) {
    if (!incoming[goal]) continue;
    const presets = { ...existing[goal] };
    for (const template of ['training', 'rest'] as const) {
      const candidate = incoming[goal]?.[template];
      if (candidate && (!presets[template] || candidate.updatedAt >= presets[template].updatedAt)) presets[template] = candidate;
    }
    result[goal] = presets;
  }
  return result;
}
