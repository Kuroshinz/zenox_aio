import type { BodyPoint, MealLog, WorkoutSession } from '../types/productivity';

export const FITNESS_HISTORY_DELETIONS_KEY = 'gcal_ctg_history_deletions';

type FitnessHistoryCollection = 'workout' | 'meal' | 'body';

export function hasFitnessHistoryDeletion(deletions: Record<string, number>, collection: FitnessHistoryCollection, id: string): boolean {
  const deletedAt = deletions[collection + ':' + id];
  return Number.isFinite(deletedAt) && deletedAt > 0;
}

export function mergeFitnessHistory<T extends BodyPoint | MealLog | WorkoutSession>(
  local: T[] | undefined, remote: T[] | undefined, deletions: Record<string, number>, collection: FitnessHistoryCollection,
): T[] {
  const result = new Map<string, T>();
  const timestamp = (record: T) => {
    const time = record.updatedAt ?? ('createdAt' in record ? record.createdAt : record.finishedAt ?? record.startedAt);
    return Number.isFinite(time) ? time : 0;
  };
  for (const source of [remote, local]) {
    if (!Array.isArray(source)) continue;
    for (const record of source) {
      // A synced edit updates a record in place. A new entry uses a different ID.
      if (!record?.id || hasFitnessHistoryDeletion(deletions, collection, record.id)) continue;
      const saved = result.get(record.id);
      if (!saved || timestamp(record) > timestamp(saved)) result.set(record.id, record);
    }
  }
  return [...result.values()];
}
