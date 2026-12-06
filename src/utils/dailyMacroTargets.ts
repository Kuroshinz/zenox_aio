import type { BodyPoint, CtgPeriodizedRoadmap, CtgProfile, CtgRoadmapPhase, DailyTargetSnapshot, HealthDayLog, NutritionSettings } from '../types/productivity';
import { calorieTarget, isUsableDailyTarget, macroTargets, tdee } from './fitnessMetrics';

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

export { isUsableDailyTarget } from './fitnessMetrics';

export function activeMacroPhase(roadmap?: CtgPeriodizedRoadmap | null) {
  const phases = roadmap?.phases ?? [];
  return phases.find((phase) => phase.id === roadmap?.activePhaseId && phase.id !== 'none')
    ?? phases.find((phase) => phase.isCurrent) ?? phases[0];
}

export function macroReferenceWeight(
  date: string, healthLogs: readonly HealthDayLog[], bodyPoints: readonly BodyPoint[], fallback?: number,
): number {
  let latestDate = '';
  let weight = fallback && Number.isFinite(fallback) && fallback > 0 ? fallback : 65;
  // A health log takes precedence over a body measurement on the same date.
  for (const point of [...healthLogs, ...bodyPoints]) {
    if (point.date <= date && point.date > latestDate &&
      point.weightKg !== undefined && Number.isFinite(point.weightKg) && point.weightKg > 0) {
      latestDate = point.date;
      weight = point.weightKg;
    }
  }
  return weight;
}

export function resolveDailyMacroTargets(
  date: string, profile: CtgProfile, weightKg: number, settings: NutritionSettings, phase?: CtgRoadmapPhase | null,
) {
  const goal = phase
    ? phase.phaseType === 'bulk' || phase.phaseType === 'maintain' ? phase.phaseType : 'cut'
    : profile.goal;
  const estimatedTdee = tdee(profile, weightKg);
  const fallbackKcal = calorieTarget(estimatedTdee, goal, settings.tdeeOffset);
  const calculated = macroTargets(fallbackKcal, weightKg, goal, settings);
  const phaseTarget = phase ? { kcal: phase.targetKcal, ...phase.macros, manual: false } : undefined;
  const useRoadmap = phaseTarget !== undefined && !calculated.manual && isUsableDailyTarget(phaseTarget);
  const baseTargets = useRoadmap ? phaseTarget : calculated;
  const standardSource = useRoadmap ? 'roadmap' : calculated.manual ? 'manual' : 'estimate';
  const stored = settings.targetSnapshots?.[date];
  const savedTarget = stored && isUsableDailyTarget(stored) ? stored : undefined;

  return { goal, estimatedTdee, fallbackKcal, baseTargets, standardSource, savedTarget, targets: savedTarget ?? baseTargets } as const;
}
