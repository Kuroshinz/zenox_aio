import type { Exercise, SetLog, WorkoutSession } from '../types/productivity';
import { isLegacyQuickWorkoutLog, isValidWorkoutSet, workoutSetRir, type ActiveSessionState, type LiveSet } from './workoutTracking';

type ExerciseWorkoutHistory = {
  id: string;
  date: string;
  title: string;
  sets: Map<number, SetLog>;
};

export function workoutRestStatus(endsAt: number | undefined, now: number) {
  if (endsAt === undefined || !Number.isFinite(endsAt)) return { secondsLeft: null, ready: false };
  if (endsAt <= now) return { secondsLeft: null, ready: true };
  return { secondsLeft: Math.ceil((endsAt - now) / 1000), ready: false };
}

export function adjustWorkoutRestDeadline(endsAt: number | undefined, now: number, deltaSeconds: number) {
  if (endsAt === undefined || !Number.isFinite(endsAt) || endsAt <= now) return;
  return Math.max(now, endsAt + deltaSeconds * 1000);
}

export function summarizeWorkout(sets: WorkoutSession['sets']) {
  const working = sets.filter((set) => set.setType !== 'warmup' && isValidWorkoutSet(set));
  return {
    exercises: new Set(working.map((set) => set.exerciseId)).size,
    sets: working.length,
    reps: working.reduce((total, set) => total + set.reps, 0),
    volume: Math.round(working.reduce((total, set) => total + set.weightKg * set.reps, 0) * 10) / 10,
  };
}

export function previousRoutineWorkout(session: ActiveSessionState, history: WorkoutSession[]) {
  return history.filter((workout) =>
    workout.sessionId === session.planned.id && (workout.finishedAt ?? workout.startedAt) <= session.startedAt &&
    !isLegacyQuickWorkoutLog(workout) && summarizeWorkout(workout.sets).sets > 0,
  ).sort((a, b) => (b.finishedAt ?? b.startedAt) - (a.finishedAt ?? a.startedAt))[0];
}

export const HISTORY_PAGE_SIZE = 5;

export function recentExerciseWorkouts(
  history: WorkoutSession[],
  match: { exerciseId: string; date?: string; before: number; routineId?: string },
  limit = HISTORY_PAGE_SIZE,
) {
  const matching = history.filter((workout) => (!match.routineId || workout.sessionId === match.routineId) &&
    (!match.date || workout.date <= match.date) &&
    (workout.finishedAt ?? workout.startedAt) <= match.before && !isLegacyQuickWorkoutLog(workout))
    .sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt);
  const recent: ExerciseWorkoutHistory[] = [];
  for (const workout of matching) {
    const sets = new Map(workout.sets.filter((set) => set.exerciseId === match.exerciseId && isValidWorkoutSet(set))
      .map((set) => [set.setIndex, set]));
    if (!sets.size) continue;
    recent.push({ id: workout.id, date: workout.date, title: workout.title, sets });
    if (recent.length >= limit) break;
  }
  return recent;
}

export function canFillMobileSet(current: LiveSet | undefined, previous: SetLog | undefined): previous is SetLog {
  return Boolean(current && !current.completed && previous && isValidWorkoutSet(previous) &&
    (current.setType ?? 'normal') === (previous.setType ?? 'normal'));
}

export function previousMatchingMobileSet(history: readonly ExerciseWorkoutHistory[], index: number, current: LiveSet | undefined) {
  for (const workout of history) {
    const set = workout.sets.get(index);
    if (canFillMobileSet(current, set)) return { workout, set };
  }
}

export function completedSetComparison(history: readonly ExerciseWorkoutHistory[], index: number, current: LiveSet) {
  if (!current.completed || !isValidWorkoutSet(current)) return;
  const match = previousMatchingMobileSet(history, index, { ...current, completed: false });
  if (!match) return;
  const before = workoutSetRir(match.set);
  const now = workoutSetRir(current);
  const signed = (n: number) => (n > 0 ? '+' : '') + n;
  const kg = Math.round((current.weightKg - match.set.weightKg) * 1000) / 1000;
  const reps = current.reps - match.set.reps;
  const parts = [signed(kg) + ' kg', signed(reps) + (Math.abs(reps) === 1 ? ' rep' : ' reps')];
  if (before != null && now != null) parts.push('RIR ' + signed(Number((now - before).toFixed(3))));
  return { date: match.workout.date, delta: parts.join(' · ') };
}

/** Microplates and machines can use fractional kg increments; keep gram precision. */
export const MOBILE_LOAD_INCREMENTS = [0.125, 0.25, 0.5, 1, 1.25, 2, 2.5, 5] as const;
export function mobileLoadIncrement(value: unknown) {
  return typeof value === 'number' && MOBILE_LOAD_INCREMENTS.some(step => step === value) ? value : 2.5;
}

export function adjustMobileLoad(weightKg: number, deltaKg: number) {
  if (!Number.isFinite(weightKg) || !Number.isFinite(deltaKg)) return weightKg;
  const next = Math.max(0, weightKg + deltaKg);
  return Number.isFinite(next) ? Math.round(next * 1000) / 1000 : weightKg;
}

/** Keep comma decimals/trailing separators while typing, unless an external control changes the value. */
export function reconcileMobileNumericDraft(draft: string | null, value: number): string | null {
  if (draft === null || draft.trim() === '') return null;
  return Number(draft.replace(',', '.')) === value ? draft : null;
}

export function nextSetProgression(
  target: Pick<ActiveSessionState['prescriptions'][number], 'reps' | 'rpe'>,
  previous: WorkoutSession['sets'][number],
  incrementKg: number,
) {
  const range = target.reps.trim().match(/^(\d+)(?:\s*[-–—]\s*(\d+))?$/);
  if (!range || !isValidWorkoutSet(previous) || (previous.setType && previous.setType !== 'normal')) return;
  const lower = Number(range[1]);
  const upper = Number(range[2] ?? range[1]);
  if (lower < 1 || upper < lower || !Number.isFinite(target.rpe) || target.rpe < 1 || target.rpe > 10) return;

  const previousRir = workoutSetRir(previous);
  if (previousRir == null || previousRir < 10 - target.rpe) return;

  if (previous.reps < upper) return { weightKg: previous.weightKg, reps: previous.reps + 1 };
  if (previous.weightKg > 0 && Number.isFinite(incrementKg) && incrementKg > 0) {
    return { weightKg: adjustMobileLoad(previous.weightKg, incrementKg), reps: lower };
  }
}

/** An invalid completed row is not counted as a logged set. */
export function hasPendingWorkoutSet(session: ActiveSessionState, prescription: ActiveSessionState['prescriptions'][number]) {
  return Array.from({ length: prescription.sets }, (_, i) => session.sets[`${prescription.exerciseId}-${i}`])
    .some(set => !set?.completed || !isValidWorkoutSet(set));
}

/** Resume the last viewed exercise; old drafts without a cursor resume the first unfinished one. */
export function mobileWorkoutFocusIndex(session: ActiveSessionState) {
  const saved = session.prescriptions.findIndex(p => p.exerciseId === session.focusedExerciseId);
  if (saved >= 0) return saved;
  const pending = session.prescriptions.findIndex(p => hasPendingWorkoutSet(session, p));
  return pending >= 0 ? pending : Math.max(0, session.prescriptions.length - 1);
}

export function workoutActivitySnapshot(
  session: ActiveSessionState,
  getExercise: (id: string) => Exercise | undefined,
  restEnd: number | undefined,
  lang: 'vi' | 'en',
) {
  let completed = 0;
  let total = 0;
  const pending: { exerciseIndex: number; exercise: string; position: string; target?: string }[] = [];
  session.prescriptions.forEach((prescription, exerciseIndex) => {
    for (let index = 0; index < prescription.sets; index++) {
      total++;
      const entry = session.sets[`${prescription.exerciseId}-${index}`];
      if (entry?.completed && isValidWorkoutSet(entry)) {
        completed++;
      } else {
        pending.push({
          exerciseIndex,
          exercise: getExercise(prescription.exerciseId)?.name ?? prescription.exerciseId,
          position: lang === 'vi' ? `Bài ${exerciseIndex + 1} · Hiệp ${index + 1}` : `Exercise ${exerciseIndex + 1} · Set ${index + 1}`,
          target: entry && isValidWorkoutSet(entry) ? `${entry.weightKg} kg × ${entry.reps}` : undefined,
        });
      }
    }
  });
  const focusIndex = mobileWorkoutFocusIndex(session);
  const nextPending = pending.find(item => item.exerciseIndex >= focusIndex) ?? pending[0];
  const next = nextPending && { exercise: nextPending.exercise, position: nextPending.position, target: nextPending.target };
  return { sessionId: String(session.startedAt), startedAt: session.startedAt, title: session.planned.title, completed, total, restEnd, next, lang };
}

export function previousLoggedSet(rows: readonly (LiveSet | undefined)[], index: number) {
  const target = rows[index];
  if (!target || target.completed) return;
  for (let i = index - 1; i >= 0; i--) {
    const source = rows[i];
    if (!source?.completed || !isValidWorkoutSet(source) ||
      (source.setType ?? 'normal') !== (target.setType ?? 'normal')) continue;
    if (source.weightKg === target.weightKg && source.reps === target.reps) return;
    return { number: i + 1, weightKg: source.weightKg, reps: source.reps };
  }
}

export function firstEditableWorkoutSet(session: ActiveSessionState, start = 0) {
  const plan = session.prescriptions;
  for (let offset = 0; offset < plan.length; offset++) {
    const { exerciseId, sets } = plan[(start + offset) % plan.length];
    for (let index = 0; index < sets; index++) {
      const row = session.sets[exerciseId + '-' + index];
      if (row && !row.completed) return { exerciseId, index };
    }
  }
}
