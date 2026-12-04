import type { DailyTargetSnapshot, NutritionSettings } from '../types/productivity';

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
