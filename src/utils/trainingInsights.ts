import type { SetLog, WorkoutSession } from '../types/productivity';
import { addDays, calculate1RM } from './fitnessMetrics';
import { isLegacyQuickWorkoutLog, isValidWorkoutSet } from './workoutTracking';
import { csvCell } from './workoutScheduleImport';

export type TrainingPeriod = 4 | 8 | 12;
export type TrainingMetric = 'estimate' | 'load' | 'volume' | 'reps';

export function recordedHistorySets(session: WorkoutSession, exerciseId?: string): SetLog[] {
  if (isLegacyQuickWorkoutLog(session)) return [];
  return session.sets.filter((set) => (!exerciseId || set.exerciseId === exerciseId) && isValidWorkoutSet(set));
}

export function exerciseHistorySets(session: WorkoutSession, exerciseId: string): SetLog[] {
  return recordedHistorySets(session, exerciseId)
    .sort((a, b) => a.setIndex - b.setIndex);
}

export function summarizeTrainingHistory(sessions: WorkoutSession[], exerciseId?: string) {
  let sets = 0;
  let volume = 0;
  for (const session of sessions) {
    for (const set of recordedHistorySets(session, exerciseId)) {
      if (set.setType === 'warmup') continue;
      sets++;
      volume += set.weightKg * set.reps;
    }
  }
  return { sets, volume };
}

export function buildTrainingHistoryCsv(
  sessions: WorkoutSession[], exerciseId: string | undefined, exerciseName: (id: string) => string,
): string {
  const rows: unknown[][] = [['Date', 'Workout', 'Exercise', 'Set', 'Kg', 'Reps', 'RIR', 'RPE', 'Set type', 'Note', 'Session ID', 'Roadmap ID', 'Phase ID', 'Roadmap revision']];
  for (const session of sessions) {
    const identity = [session.id, session.roadmapRef?.roadmapId, session.roadmapRef?.phaseId, session.roadmapRef?.revision];
    const sets = recordedHistorySets(session, exerciseId);
    if (!exerciseId && !sets.length) {
      rows.push([session.date, session.title, '', '', '', '', '', '', '', session.note, ...identity]);
    }
    const counts = new Map<string, number>();
    for (const set of sets) {
      const count = (counts.get(set.exerciseId) ?? 0) + 1;
      counts.set(set.exerciseId, count);
      const setNumber = Number.isInteger(set.setIndex) && set.setIndex >= 0 ? set.setIndex + 1 : count;
      rows.push([session.date, session.title, exerciseName(set.exerciseId), setNumber,
        set.weightKg, set.reps, set.rir, set.rpe, set.setType, session.note, ...identity]);
    }
  }
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}

export function filterTrainingHistory(
  sessions: WorkoutSession[], filters: { day?: string | null; month?: string; exerciseId?: string; routine?: string },
): WorkoutSession[] {
  return sessions.filter((session) =>
    (!filters.day || session.date === filters.day) &&
    (!filters.month || session.date.slice(0, 7) === filters.month) &&
    (!filters.exerciseId || exerciseHistorySets(session, filters.exerciseId).length > 0) &&
    (!filters.routine || (session.sessionId ? `id:${session.sessionId}` : `title:${session.title}`) === filters.routine),
  ).sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt || a.id.localeCompare(b.id));
}

export function buildTrainingInsights(
  sessions: WorkoutSession[], exerciseId: string, weeks: TrainingPeriod, endDate: string, metric: TrainingMetric,
) {
  const startDate = addDays(endDate, -(weeks * 7 - 1));
  const rows = filterTrainingHistory(sessions, { exerciseId }).flatMap((session) => {
    if (session.date < startDate || session.date > endDate) return [];
    const sets = exerciseHistorySets(session, exerciseId);
    const working = sets.filter((set) => set.setType !== 'warmup');
    const loaded = working.filter((set) => set.weightKg > 0);
    const estimate = loaded.length ? Math.max(...loaded.map((set) => calculate1RM(set.weightKg, set.reps).oneRepMax)) : null;
    const load = working.length ? Math.max(...working.map((set) => set.weightKg)) : null;
    const volume = working.length ? working.reduce((sum, set) => sum + set.weightKg * set.reps, 0) : null;
    const reps = working.length ? Math.max(...working.map((set) => set.reps)) : null;
    return [{ session, sets, workingCount: working.length, value: { estimate, load, volume, reps }[metric] }];
  });
  const chronological = [...rows].reverse();
  const buckets = Array.from({ length: weeks }, (_, index) => {
    const first = addDays(startDate, index * 7);
    const last = addDays(first, 6);
    const values = chronological.filter(({ session }) => session.date >= first && session.date <= last)
      .flatMap(({ value }) => value === null ? [] : [value]);
    const value = values.length ? (metric === 'volume' ? values.reduce((sum, item) => sum + item, 0) : Math.max(...values)) : null;
    return { date: first, value };
  });
  const recorded = chronological.flatMap(({ value }) => value === null ? [] : [value]);
  const delta = recorded.length > 1 ? rounded(recorded.at(-1)! - recorded[0]) : null;
  const best = recorded.length ? rounded(Math.max(...recorded)) : null;
  const recordsByReps = new Map<number, { date: string; set: SetLog }>();
  for (const { session, sets } of rows) {
    for (const set of sets) {
      if (set.setType === 'warmup') continue;
      const previous = recordsByReps.get(set.reps);
      if (!previous || set.weightKg > previous.set.weightKg) {
        recordsByReps.set(set.reps, { date: session.date, set });
      }
    }
  }
  const repRecords = [...recordsByReps.values()].sort((a, b) => a.set.reps - b.set.reps);
  return { startDate, endDate, rows, buckets, best, delta, measuredSessions: recorded.length, repRecords };
}

function rounded(value: number) { return Math.round(value * 10) / 10; }
