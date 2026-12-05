import type { Exercise, WorkoutSession } from '../types/productivity';
import { isLegacyQuickWorkoutLog, isValidWorkoutSet, type ActiveSessionState } from './workoutTracking';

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

export function workoutActivitySnapshot(
  session: ActiveSessionState,
  getExercise: (id: string) => Exercise | undefined,
  restEnd: number | undefined,
  lang: 'vi' | 'en',
) {
  let completed = 0;
  let total = 0;
  let next: { exercise: string; position: string; target?: string } | undefined;
  session.prescriptions.forEach((prescription, exerciseIndex) => {
    for (let index = 0; index < prescription.sets; index++) {
      total++;
      const entry = session.sets[`${prescription.exerciseId}-${index}`];
      if (entry?.completed && isValidWorkoutSet(entry)) {
        completed++;
      } else if (!next) {
        next = {
          exercise: getExercise(prescription.exerciseId)?.name ?? prescription.exerciseId,
          position: lang === 'vi' ? `Bài ${exerciseIndex + 1} · Hiệp ${index + 1}` : `Exercise ${exerciseIndex + 1} · Set ${index + 1}`,
          target: entry && isValidWorkoutSet(entry) ? `${entry.weightKg} kg × ${entry.reps}` : undefined,
        };
      }
    }
  });
  return { sessionId: String(session.startedAt), startedAt: session.startedAt, title: session.planned.title, completed, total, restEnd, next, lang };
}
