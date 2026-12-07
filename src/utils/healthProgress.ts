import type { BodyPoint, HealthDayLog, MealLog, NutritionSettings, PlannedSession, WorkoutSession } from '../types/productivity';
import { dailyMacroFields, dailyMacroIntake, isUsableDailyTarget, latestMeasuredWeight } from './dailyMacroTargets';
import { addDays, formatDateString, startOfWeek } from './fitnessMetrics';
import { recordedHistorySets } from './trainingInsights';
import { isPlannedWorkoutCompleted, plannedWorkoutDates } from './workoutTracking';
import { csvCell } from './workoutScheduleImport';

export const healthProgressPeriods = [7, 30, 90] as const;
export type HealthProgressPeriod = typeof healthProgressPeriods[number];
export const progressMacros = dailyMacroFields;

interface HealthProgressInput {
  period: HealthProgressPeriod;
  endDate: string;
  bodyPoints: BodyPoint[];
  healthLogs: HealthDayLog[];
  meals: MealLog[];
  workouts: WorkoutSession[];
  plans: PlannedSession[];
  targets?: NutritionSettings['targetSnapshots'];
  completeDaysOnly?: boolean;
}

function groupByDate<T extends { date: string }>(records: T[]): Map<string, T[]> {
  const byDate = new Map<string, T[]>();
  for (const record of records) {
    const group = byDate.get(record.date);
    if (group) group.push(record);
    else byDate.set(record.date, [record]);
  }
  return byDate;
}

export function buildHealthProgress(input: HealthProgressInput) {
  const start = addDays(input.endDate, 1 - input.period);
  const logs = groupByDate(input.healthLogs);
  const measurements = groupByDate(input.bodyPoints);
  const meals = groupByDate(input.meals);
  const workouts = groupByDate(input.workouts);
  const schedule = new Map<string, PlannedSession[]>();
  const exerciseVolumes = new Map<string, { workingSets: number; volumeKg: number }>();

  for (let week = startOfWeek(start); week <= input.endDate; week = addDays(week, 7)) {
    for (const { session, date } of plannedWorkoutDates(input.plans, week, addDays)) {
      const created = session.createdAt ? new Date(session.createdAt) : undefined;
      if (created && Number.isFinite(created.getTime()) && date < formatDateString(created)) continue;
      const saved = schedule.get(date);
      if (saved) saved.push(session);
      else schedule.set(date, [session]);
    }
  }

  const rows = Array.from({ length: input.period }, (_, offset) => {
    const date = addDays(start, offset);
    const log = logs.get(date)?.[0];
    const storedSleep = log?.sleepHours;
    const sleepHours = typeof storedSleep === 'number' && Number.isFinite(storedSleep) && storedSleep >= 0 && storedSleep <= 24
      ? storedSleep : undefined;
    const points = measurements.get(date) ?? [];
    const weightKg = latestMeasuredWeight(points, logs.get(date) ?? []);
    const workoutLogs = workouts.get(date) ?? [];
    const planned = schedule.get(date) ?? [];
    const sets = workoutLogs.flatMap((workout) => recordedHistorySets(workout))
      .filter((set) => set.setType !== 'warmup');
    for (const set of sets) {
      const item = exerciseVolumes.get(set.exerciseId) ?? { workingSets: 0, volumeKg: 0 };
      item.workingSets++;
      item.volumeKg += set.weightKg * set.reps;
      exerciseVolumes.set(set.exerciseId, item);
    }
    const complete = Boolean(log?.nutritionComplete);
    const includeNutrition = !input.completeDaysOnly || complete;
    const actual = includeNutrition ? dailyMacroIntake(meals.get(date) ?? [], date, log) : dailyMacroIntake([], date);
    const target = input.targets?.[date];
    return {
      date, weightKg, sleepHours, sleepSource: sleepHours === undefined ? undefined : log?.source,
      planned: planned.length, workouts: workoutLogs.length,
      completedPlans: planned.filter((session) => isPlannedWorkoutCompleted(session, date, workoutLogs, planned)).length,
      workingSets: sets.length, volumeKg: sets.reduce((total, set) => total + set.weightKg * set.reps, 0),
      actual, sources: actual.sources, complete, target: includeNutrition && target && isUsableDailyTarget(target) ? target : undefined,
    };
  });

  const weight = rows.flatMap((row) => row.weightKg === undefined ? [] : [{ date: row.date, kg: row.weightKg }]);
  const sleep = rows.flatMap((row) => row.sleepHours === undefined ? [] : [{ date: row.date, hours: row.sleepHours }]);
  return {
    rows, weight, sleep,
    averageSleep: sleep.length ? sleep.reduce((total, { hours }) => total + hours, 0) / sleep.length : undefined,
    weightChange: weight.length > 1 ? weight.at(-1)!.kg - weight[0].kg : undefined,
    training: rows.reduce((total, row) => ({
      planned: total.planned + row.planned,
      completedPlans: total.completedPlans + row.completedPlans,
      workouts: total.workouts + row.workouts,
      workingSets: total.workingSets + row.workingSets,
      volumeKg: total.volumeKg + row.volumeKg,
    }), { planned: 0, completedPlans: 0, workouts: 0, workingSets: 0, volumeKg: 0 }),
    exercises: [...exerciseVolumes].map(([id, volume]) => ({ id, ...volume }))
      .sort((a, b) => b.volumeKg - a.volumeKg || b.workingSets - a.workingSets || a.id.localeCompare(b.id)),
    loggedDays: rows.filter(({ actual }) => progressMacros.some((macro) => actual[macro] !== undefined)).length,
    macros: progressMacros.map((macro) => {
      let days = 0;
      let actualTotal = 0;
      let targetDays = 0;
      let comparableActual = 0;
      let comparableTarget = 0;
      for (const row of rows) {
        const value = row.actual[macro];
        if (value === undefined) continue;
        days++;
        actualTotal += value;
        if (row.target?.[macro] === undefined || row.target[macro] <= 0) continue;
        targetDays++;
        comparableActual += value;
        comparableTarget += row.target[macro];
      }
      return {
        macro, days, targetDays,
        average: days ? actualTotal / days : undefined,
        targetPct: targetDays ? 100 * comparableActual / comparableTarget : undefined,
      };
    }),
  };
}

export function buildHealthProgressCsv(report: ReturnType<typeof buildHealthProgress>): string {
  const header = ['Date', 'Weight kg', 'Workouts logged', 'Current plans', 'Plans completed', 'Working sets', 'Volume kg',
    ...progressMacros.flatMap((macro) => [macro + ' actual', macro + ' locked target']), 'Nutrition complete',
    ...progressMacros.map((macro) => macro + ' actual source'), 'Sleep hours', 'Sleep day log source'];
  const rows = report.rows.map((row) => [
    row.date, row.weightKg, row.workouts, row.planned, row.completedPlans, row.workingSets, row.volumeKg,
    ...progressMacros.flatMap((macro) => [row.actual[macro], row.target?.[macro]]), row.complete ? 1 : 0,
    ...progressMacros.map((macro) => row.sources[macro]), row.sleepHours, row.sleepSource,
  ]);
  return '\uFEFF' + [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}
