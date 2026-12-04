import type { PlannedSession } from '../types/productivity';

export const WORKOUT_PLAN_DELETIONS_KEY = 'gcal_ctg_planned_session_deletions';

export function mergeWorkoutPlanDeletions(
  ...sources: Array<Record<string, number> | null | undefined>
): Record<string, number> {
  const merged = new Map<string, number>();
  for (const source of sources) {
    for (const [id, time] of Object.entries(source ?? {})) {
      if (Number.isFinite(time) && time > (merged.get(id) ?? 0)) merged.set(id, time);
    }
  }
  return Object.fromEntries(merged);
}

export function mergeWorkoutPlans(
  local: PlannedSession[],
  remote: PlannedSession[],
  deletions: Record<string, number>,
): PlannedSession[] {
  const visible = new Map<string, PlannedSession>();
  for (const plans of [remote, local]) {
    for (const plan of plans) {
      if (!plan?.id) continue;
      const createdAt = plan.createdAt ?? 0;
      const deletedAt = Object.hasOwn(deletions, plan.id) ? deletions[plan.id] : undefined;
      if (deletedAt !== undefined && createdAt <= deletedAt) continue;
      const existing = visible.get(plan.id);
      const existingCreatedAt = existing?.createdAt ?? 0;
      if (!existing || createdAt > existingCreatedAt ||
          (createdAt === existingCreatedAt && (plan.updatedAt ?? 0) > (existing.updatedAt ?? 0))) {
        visible.set(plan.id, plan);
      }
    }
  }
  return [...visible.values()];
}
