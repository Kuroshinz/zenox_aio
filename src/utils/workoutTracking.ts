import type { PlannedSession, SetLog, WorkoutSession, WorkoutWeekPlacement, WorkoutWeekSlot } from '../types/productivity';

export const WORKOUT_WEEKDAYS = [
  { dayIndex: 0, label: 'Thứ 2', short: 'T2' },
  { dayIndex: 1, label: 'Thứ 3', short: 'T3' },
  { dayIndex: 2, label: 'Thứ 4', short: 'T4' },
  { dayIndex: 3, label: 'Thứ 5', short: 'T5' },
  { dayIndex: 4, label: 'Thứ 6', short: 'T6' },
  { dayIndex: 5, label: 'Thứ 7', short: 'T7' },
  { dayIndex: 6, label: 'Chủ Nhật', short: 'CN' },
];

export function dayOfWeekToIndex(dayOfWeek?: string, fallback = 0): number {
  const label = dayOfWeek?.trim().toLowerCase();
  const match = WORKOUT_WEEKDAYS.find((day) => day.label.toLowerCase() === label || day.short.toLowerCase() === label);
  return match?.dayIndex ?? fallback;
}

type ShiftDate = (date: string, days: number) => string;

export function getWorkoutWeekOccurrence(
  plan: PlannedSession,
  weekStart: string,
  shiftDate: ShiftDate,
): { date: string; slot?: WorkoutWeekSlot } {
  const slot = plan.weekSlots?.[weekStart];
  if (slot) return { date: slot.date, slot };
  const dayIndex = dayOfWeekToIndex(plan.dayOfWeek, plan.dayIndex);
  return { date: plan.weekMoves?.[weekStart] ?? shiftDate(weekStart, dayIndex) };
}

export function moveWorkoutWeekDate(
  plan: PlannedSession,
  weekStart: string,
  date: string | null,
  shiftDate: ShiftDate,
): PlannedSession {
  if (date && (date < weekStart || date > shiftDate(weekStart, 6))) return plan;
  const weekMoves = { ...plan.weekMoves };
  const weekSlots = { ...plan.weekSlots };
  const originalDate = shiftDate(weekStart, dayOfWeekToIndex(plan.dayOfWeek, plan.dayIndex));
  if (date && date !== originalDate) weekMoves[weekStart] = date;
  else delete weekMoves[weekStart];
  delete weekSlots[weekStart];
  return { ...plan, weekMoves, weekSlots };
}

export function applyWorkoutWeekPlacements(
  plans: PlannedSession[],
  weekStart: string,
  placements: WorkoutWeekPlacement[],
  updatedAt: number,
): PlannedSession[] {
  if (placements.length === 0) return plans;
  const byId = new Map(placements.map(({ planId, slot }) => [planId, slot]));
  return plans.map((plan) => {
    const slot = byId.get(plan.id);
    if (!slot) return plan;
    return {
      ...plan,
      weekMoves: { ...plan.weekMoves, [weekStart]: slot.date },
      weekSlots: { ...plan.weekSlots, [weekStart]: slot },
      updatedAt,
    };
  });
}

export function plannedWorkoutDates(
  sessions: PlannedSession[],
  weekStart: string,
  shiftDate: ShiftDate,
) {
  return sessions.map((session) => ({
    session,
    date: getWorkoutWeekOccurrence(session, weekStart, shiftDate).date,
  }));
}

export function isPlannedWorkoutCompleted(
  planned: PlannedSession,
  date: string,
  workouts: WorkoutSession[],
  dayPlans: PlannedSession[],
) {
  if (workouts.some((workout) => workout.date === date && workout.sessionId === planned.id)) return true;
  const title = planned.title.trim().toLowerCase();
  return dayPlans.filter((item) => item.title.trim().toLowerCase() === title).length === 1 &&
    workouts.some((workout) => workout.date === date && !workout.sessionId && workout.title.trim().toLowerCase() === title);
}

export type LiveSet = Pick<SetLog, 'weightKg' | 'reps' | 'setType' | 'rpe' | 'rir' | 'isPr'> & {
  completed: boolean;
};

export interface ActiveSessionState {
  planned: PlannedSession;
  startedAt: number;
  date?: string;
  prescriptions: PlannedSession['prescriptions'];
  sets: Record<string, LiveSet>;
  note?: string;
  structureChanged?: boolean;
  restPresetSeconds?: number;
  /** Local workout cursor; absent from legacy drafts. */
  focusedExerciseId?: string;
}

/** A prescription is a target; actual effort starts unknown until explicitly recorded. */
export function createWorkoutDraftSets(prescriptions: ActiveSessionState['prescriptions']): ActiveSessionState['sets'] {
  return Object.fromEntries(prescriptions.flatMap(p => Array.from({ length: p.sets }, (_, index) => [
    `${p.exerciseId}-${index}`,
    { weightKg: 0, reps: parseInt(p.reps) || 10, completed: false, setType: index === 0 && p.sets > 3 ? 'warmup' : 'normal' } as LiveSet,
  ])));
}

/** Historical load is a convenience, not a measurement of today's effort. */
export function copyPreviousSetLoad(current: LiveSet, previous: SetLog): LiveSet {
  if (current.completed || !isValidWorkoutSet(previous)) return current;
  return { ...current, weightKg: previous.weightKg, reps: previous.reps };
}

interface PreviousExerciseSets {
  date: string;
  sets: Map<number, SetLog>;
}

// Earlier Zenox versions created placeholder sets for this exact quick-log action.
export const isLegacyQuickWorkoutLog = (session: WorkoutSession): boolean =>
  session.logMode === 'attendance' ||
  (session.logMode !== 'detailed' && session.note === 'Hoàn thành theo giáo án thể hình cá nhân.');

export function previousWorkoutSets(
  sessions: WorkoutSession[],
  match: { exerciseIds: readonly string[]; plannedSessionId?: string; before: number; date?: string },
): Map<string, PreviousExerciseSets> {
  const exerciseIds = new Set(match.exerciseIds);
  const latest = new Map<string, PreviousExerciseSets>();
  const ordered = sessions.filter((session) =>
    !isLegacyQuickWorkoutLog(session) &&
    (!match.plannedSessionId || session.sessionId === match.plannedSessionId) &&
    (!match.date || session.date <= match.date) &&
    (session.finishedAt ?? session.startedAt) <= match.before
  ).sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt);

  for (const session of ordered) {
    if (!session.sets.some(isValidWorkoutSet)) continue;
    const current = new Map<string, Map<number, SetLog>>();
    for (const set of session.sets) {
      if (!exerciseIds.has(set.exerciseId) || latest.has(set.exerciseId) || !isValidWorkoutSet(set)) continue;
      const sets = current.get(set.exerciseId) ?? new Map<number, SetLog>();
      sets.set(set.setIndex, set);
      current.set(set.exerciseId, sets);
    }
    for (const [exerciseId, sets] of current) latest.set(exerciseId, { date: session.date, sets });
    if (match.plannedSessionId || latest.size === exerciseIds.size) break;
  }
  return latest;
}

export function isValidWorkoutSet(set: Pick<SetLog, 'weightKg' | 'reps'>): boolean {
  return Number.isFinite(set.weightKg) && set.weightKg >= 0 && Number.isInteger(set.reps) && set.reps > 0;
}

export function workoutSetRir({ rir, rpe }: Pick<SetLog, 'rir' | 'rpe'>): number | undefined {
  const value = rir ?? (rpe == null ? undefined : 10 - rpe);
  return value != null && Number.isFinite(value) && value >= 0 && value <= 10 ? value : undefined;
}

export function collectCompletedWorkoutSets(session: ActiveSessionState): SetLog[] {
  return session.prescriptions.flatMap(({ exerciseId, sets }) =>
    Array.from({ length: sets }, (_, setIndex) => {
      const set = session.sets[`${exerciseId}-${setIndex}`];
      if (!set?.completed || !isValidWorkoutSet(set)) return [];
      const { completed: _completed, ...metrics } = set;
      return [{ ...metrics, id: `s-${session.startedAt}-${exerciseId}-${setIndex}`, exerciseId, setIndex }];
    }).flat()
  );
}
