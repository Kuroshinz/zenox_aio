import type { ProductivitySnapshotData } from './productivityBackup';

export type FitnessCsvGroup = 'meals' | 'workouts' | 'measurements';
export interface FitnessCsvRange {
  startDate: string;
  endDate: string;
}

type CsvCell = string | number | boolean | undefined;

function escapeCell(value: CsvCell): string {
  if (value === undefined || (typeof value === 'number' && !Number.isFinite(value))) return '';
  // Preserve numeric negatives while neutralizing formulas in text from user input or files.
  const text = typeof value === 'string' && /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/.test(value) ? "'" + value : String(value);
  return '"' + text.replaceAll('"', '""') + '"';
}

export function buildFitnessCsv(data: ProductivitySnapshotData, group: FitnessCsvGroup, range: FitnessCsvRange) {
  if (range.startDate && range.endDate && range.startDate > range.endDate) {
    throw new RangeError('The start date is after the end date.');
  }
  const includes = (date: string) => (!range.startDate || date >= range.startDate) &&
    (!range.endDate || date <= range.endDate);
  const columns: Record<FitnessCsvGroup, string[]> = {
    meals: ['date', 'meal_id', 'slot', 'time', 'description', 'notes', 'item_index', 'food', 'amount', 'unit',
      'kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g', 'sugar_g', 'sodium_mg', 'potassium_mg', 'magnesium_mg',
      'calcium_mg', 'zinc_mg', 'iron_mg', 'vitamin_d_iu', 'vitamin_c_mg', 'vitamin_b12_mcg', 'omega3_g'],
    workouts: ['date', 'workout_id', 'record_type', 'title', 'plan_id', 'started_at_ms', 'finished_at_ms',
      'duration_min', 'note', 'set_id', 'exercise_id', 'set_index', 'set_type', 'weight_kg', 'reps', 'rir', 'rpe', 'sets', 'kcal'],
    measurements: ['date', 'measurement_id', 'source', 'weight_kg', 'body_fat_pct', 'waist_cm', 'chest_cm',
      'arm_cm', 'thigh_cm', 'steps', 'water_ml', 'sleep_hours', 'resting_hr_bpm', 'note'],
  };

  const rows: CsvCell[][] = [];
  if (group === 'meals') {
    for (const meal of data.meals ?? []) {
      if (!includes(meal.date)) continue;
      const base = [meal.date, meal.id, meal.slot, meal.time, meal.description, meal.notes];
      if (!meal.items.length) rows.push(base);
      meal.items.forEach((food, index) => rows.push([...base, index + 1, food.name, food.amount, food.unit,
        food.kcal, food.protein, food.carbs, food.fat, food.fiber, food.sugar, food.sodium, food.potassium,
        food.magnesium, food.calcium, food.zinc, food.iron, food.vitaminD, food.vitaminC, food.vitaminB12, food.omega3]));
    }
  } else if (group === 'workouts') {
    for (const session of data.workoutSessions ?? []) {
      if (!includes(session.date)) continue;
      const duration = session.finishedAt !== undefined && session.finishedAt >= session.startedAt
        ? (session.finishedAt - session.startedAt) / 60_000 : undefined;
      const base = [session.date, session.id, 'session', session.title, session.sessionId,
        session.startedAt, session.finishedAt, duration, session.note];
      if (!session.sets.length) rows.push(base);
      for (const set of session.sets) {
        rows.push([...base, set.id, set.exerciseId, set.setIndex, set.setType, set.weightKg, set.reps, set.rir, set.rpe]);
      }
    }
    for (const workout of data.workouts) {
      if (!includes(workout.date)) continue;
      rows.push([workout.date, workout.id, workout.type, workout.name, undefined, undefined, undefined,
        workout.durationMin, workout.note, undefined, undefined, undefined, undefined, undefined,
        workout.reps, undefined, undefined, workout.sets, workout.caloriesBurned]);
    }
  } else {
    for (const point of data.bodyPoints ?? []) {
      if (!includes(point.date)) continue;
      rows.push([point.date, point.id, 'body_point', point.weightKg, point.bodyFatPct, point.waistCm,
        point.chestCm, point.armCm, point.thighCm, undefined, undefined, undefined, undefined, point.note]);
    }
    for (const day of data.healthLogs) {
      if (!includes(day.date)) continue;
      if ([day.weightKg, day.steps, day.waterMl, day.sleepHours, day.restingHrBpm].every((value) => value === undefined)) continue;
      rows.push([day.date, day.date, day.source ?? 'health_log', day.weightKg, undefined, undefined,
        undefined, undefined, undefined, day.steps, day.waterMl, day.sleepHours, day.restingHrBpm]);
    }
  }

  rows.sort((a, b) => String(a[0]).localeCompare(String(b[0])) || String(a[1]).localeCompare(String(b[1])));
  const header = columns[group];
  const csv = [header, ...rows].map((row) => header.map((_, index) => escapeCell(row[index])).join(',')).join('\r\n');
  return { csv: '\uFEFF' + csv + '\r\n', rowCount: rows.length };
}
