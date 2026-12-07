import type { MealLog } from '../types/productivity';
import { dailyMacroFields, dailyMacroIntake, isUsableDailyTarget } from './dailyMacroTargets';
import type { ProductivitySnapshotData } from './productivityBackup';
import { isLegacyQuickWorkoutLog } from './workoutTracking';

export type FitnessCsvGroup = 'meals' | 'nutrition' | 'workouts' | 'measurements';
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
    nutrition: ['date', 'nutrition_complete', ...dailyMacroFields.flatMap((macro) => [
      `${macro}_actual`, `${macro}_source`, `${macro}_locked_target`,
    ]), 'target_source', 'target_template'],
    workouts: ['date', 'workout_id', 'record_type', 'title', 'plan_id', 'started_at_ms', 'finished_at_ms',
      'duration_min', 'note', 'set_id', 'exercise_id', 'set_index', 'set_type', 'weight_kg', 'reps', 'rir', 'rpe', 'sets', 'kcal', 'log_mode'],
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
  } else if (group === 'nutrition') {
    const mealsByDate = new Map<string, MealLog[]>();
    for (const meal of data.meals ?? []) {
      if (!includes(meal.date) || !meal.items.length) continue;
      const dayMeals = mealsByDate.get(meal.date);
      if (dayMeals) dayMeals.push(meal);
      else mealsByDate.set(meal.date, [meal]);
    }
    const logs = new Map(data.healthLogs.filter((log) => includes(log.date)).map((log) => [log.date, log]));
    const targets = data.nutritionSettings?.targetSnapshots ?? {};
    const dates = new Set([...mealsByDate.keys(), ...logs.keys(), ...Object.keys(targets).filter(includes)]);
    for (const date of dates) {
      const log = logs.get(date);
      const intake = dailyMacroIntake(mealsByDate.get(date) ?? [], date, log);
      const saved = targets[date];
      const target = saved && isUsableDailyTarget(saved) ? saved : undefined;
      if (!target && log?.nutritionComplete === undefined && !Object.keys(intake.sources).length) continue;
      rows.push([date, log?.nutritionComplete, ...dailyMacroFields.flatMap((macro) => [
        intake[macro], intake.sources[macro], target?.[macro],
      ]), target?.source, target?.template]);
    }
  } else if (group === 'workouts') {
    for (const session of data.workoutSessions ?? []) {
      if (!includes(session.date)) continue;
      const duration = session.finishedAt !== undefined && session.finishedAt >= session.startedAt
        ? (session.finishedAt - session.startedAt) / 60_000 : undefined;
      const base = [session.date, session.id, 'session', session.title, session.sessionId,
        session.startedAt, session.finishedAt, duration, session.note];
      const attendance = isLegacyQuickWorkoutLog(session);
      if (attendance || !session.sets.length) {
        const row: CsvCell[] = [...base];
        row[columns.workouts.length - 1] = attendance ? 'attendance' : session.logMode;
        rows.push(row);
      } else {
        for (const set of session.sets) {
          rows.push([...base, set.id, set.exerciseId, set.setIndex, set.setType, set.weightKg, set.reps, set.rir, set.rpe,
            undefined, undefined, session.logMode]);
        }
      }
    }
    for (const workout of data.workouts) {
      if (!includes(workout.date)) continue;
      rows.push([workout.date, workout.id, workout.type, workout.name, undefined, undefined, undefined,
        workout.durationMin, workout.note, undefined, undefined, undefined, undefined, undefined,
        workout.reps, undefined, undefined, workout.sets, workout.caloriesBurned]);
    }
    for (const sport of data.sportSessions ?? []) {
      if (!includes(sport.date)) continue;
      rows.push([sport.date, sport.id, 'sport_session', sport.type, undefined, undefined, undefined,
        sport.durationMin, sport.note]);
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
