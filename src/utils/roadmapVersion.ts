import type { CtgPeriodizedRoadmap, RoadmapRevisionRef } from '../types/productivity';
import { parseTaskDate } from './taskScheduleInput';

function revision(roadmap: CtgPeriodizedRoadmap): number {
  return roadmap.updatedAt ?? roadmap.createdAt ?? 0;
}

export function stampRoadmapRevision(roadmap: CtgPeriodizedRoadmap, previous?: CtgPeriodizedRoadmap | null, now = Date.now()) {
  return {
    ...roadmap,
    updatedAt: Math.max(now, revision(roadmap) + 1, previous?.id === roadmap.id ? revision(previous) + 1 : 0),
  };
}

export function mergeActiveRoadmapRevision(
  local?: CtgPeriodizedRoadmap | null, remote?: CtgPeriodizedRoadmap | null,
): CtgPeriodizedRoadmap | null {
  if (!local || !remote || local.id !== remote.id) return local ?? remote ?? null;
  const latest = revision(local) > revision(remote) ? local : remote;
  const currentPhaseIds = new Set(latest.phases.map((phase) => phase.id));
  const handled = Array.from(new Set([...(local.autoHandledPhaseIds ?? []), ...(remote.autoHandledPhaseIds ?? [])]))
    .filter((id) => currentPhaseIds.has(id)).sort();
  return handled.length ? { ...latest, autoHandledPhaseIds: handled } : latest;
}

export function activeRoadmapReference(roadmap: CtgPeriodizedRoadmap | null | undefined, date: string): RoadmapRevisionRef | undefined {
  if (!roadmap) return undefined;
  const phase = roadmap.phases.find((item) => roadmap.activePhaseId ? item.id === roadmap.activePhaseId : item.isCurrent);
  if (!phase) return undefined;
  const start = parseTaskDate(phase.startDate);
  const end = parseTaskDate(phase.endDate);
  if (!start || !end || date < start || date > end) return undefined;
  return { roadmapId: roadmap.id, phaseId: phase.id, revision: revision(roadmap) };
}
