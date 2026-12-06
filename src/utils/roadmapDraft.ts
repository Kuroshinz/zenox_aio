import type { CtgPeriodizedRoadmap, Sex } from '../types/productivity';
import { parseTaskDate } from './taskScheduleInput';

type Sport = NonNullable<CtgPeriodizedRoadmap['activityInputs']>['sports'][number];

export interface RoadmapDraft {
  version: 1;
  updatedAt: number;
  step: number;
  sex: Sex;
  height: string;
  weight: string;
  bodyFat: string;
  trainingMonths: string;
  startDate: string;
  title: string;
  targetFat: number;
  targetFfmi: number;
  steps: number;
  trainDays: number;
  trainDuration: number;
  sports: Sport[];
}

export function readRoadmapDraft(value: unknown): RoadmapDraft | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const draft = value as Partial<RoadmapDraft>;
  if (draft.version !== 1 || !Number.isInteger(draft.step) || draft.step! < 0 || draft.step! > 3 ||
      (draft.sex !== 'male' && draft.sex !== 'female')) return undefined;
  if (![draft.height, draft.weight, draft.bodyFat, draft.trainingMonths, draft.startDate, draft.title]
    .every((field) => typeof field === 'string')) return undefined;
  if (![draft.updatedAt, draft.targetFat, draft.targetFfmi, draft.steps, draft.trainDays, draft.trainDuration]
    .every((field) => typeof field === 'number' && Number.isFinite(field))) return undefined;
  if (!Array.isArray(draft.sports) || !draft.sports.every((sport) =>
    sport && typeof sport.id === 'string' && typeof sport.name === 'string' &&
    [sport.met, sport.minutes, sport.sessionsPerWeek].every(Number.isFinite))) return undefined;
  return draft as RoadmapDraft;
}

export function hasValidRoadmapPhaseDates(roadmap: CtgPeriodizedRoadmap): boolean {
  if (!roadmap.phases.length) return false;
  let previousEnd: string | undefined;
  const phaseIds = new Set<string>();
  for (const phase of roadmap.phases) {
    const start = parseTaskDate(phase.startDate);
    const end = parseTaskDate(phase.endDate);
    // Current plans use a shared end/start boundary between adjacent phases.
    if (!start || !end || start >= end || (previousEnd && start < previousEnd) || phaseIds.has(phase.id)) return false;
    phaseIds.add(phase.id);
    previousEnd = end;
  }
  return true;
}
