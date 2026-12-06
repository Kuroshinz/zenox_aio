import {
  BodyPoint,
  BudgetSettings,
  CtgPeriodizedRoadmap,
  CtgProfile,
  Exercise,
  FocusSession,
  GoalItem,
  HabitItem,
  HealthDayLog,
  HealthProfile,
  MealLog,
  NutritionSettings,
  PlannedSession,
  SavedRoadmap,
  SportSession,
  TaskItem,
  Transaction,
  WeeklyCheckinRecord,
  WellnessCheck,
  WorkoutLog,
  WorkoutSession,
} from '../types/productivity';
import { cleanTaskGoalSnapshot, mergeTaskGoalDeletions, readTaskGoalDeletions } from './taskGoalSync';
import { mergeFitnessHistory } from './fitnessHistorySync';
import { mergeWorkoutPlanDeletions, mergeWorkoutPlans } from './workoutPlanSync';
import { parseTaskDate } from './taskScheduleInput';

/** Everything the productivity store owns, without the backup envelope. */
export interface ProductivitySnapshotData {
  tasks: TaskItem[];
  goals: GoalItem[];
  taskGoalDeletions?: Record<string, number>;
  sessions: FocusSession[];
  transactions: Transaction[];
  budget: BudgetSettings;
  healthLogs: HealthDayLog[];
  workouts: WorkoutLog[];
  wellness: WellnessCheck[];
  healthProfile: HealthProfile;
  habits?: HabitItem[];
  ctgProfile?: CtgProfile;
  bodyPoints?: BodyPoint[];
  plannedSessions?: PlannedSession[];
  plannedSessionDeletions?: Record<string, number>;
  fitnessHistoryDeletions?: Record<string, number>;
  workoutSessions?: WorkoutSession[];
  sportSessions?: SportSession[];
  meals?: MealLog[];
  nutritionSettings?: NutritionSettings;
  weeklyCheckins?: WeeklyCheckinRecord[];
  savedRoadmaps?: SavedRoadmap[];
  customExercises?: Exercise[];
  ctgPeriodizedRoadmap?: CtgPeriodizedRoadmap | null;
  savedCtgRoadmaps?: CtgPeriodizedRoadmap[];
}

export interface ProductivityBackup extends ProductivitySnapshotData {
  app: 'google-calendar-pro';
  kind: 'productivity-backup';
  version: 1;
  exportedAt: string;
}

const isArray = (value: unknown): value is unknown[] => Array.isArray(value);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function hasUniqueRecords(value: unknown, identity: 'id' | 'date'): value is Record<string, unknown>[] {
  if (!isArray(value)) return false;
  const identities = new Set<string>();
  for (const record of value) {
    if (!isObject(record)) return false;
    const id = record[identity];
    if (typeof id !== 'string' || !id.trim() || identities.has(id)) return false;
    identities.add(id);
  }
  return true;
}

export function buildProductivityBackup(data: ProductivitySnapshotData): ProductivityBackup {
  return {
    app: 'google-calendar-pro',
    kind: 'productivity-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    ...data,
  };
}

export function prepareProductivityRestore(backup: ProductivityBackup, current?: ProductivitySnapshotData): ProductivityBackup {
  const fitnessHistoryDeletions = mergeWorkoutPlanDeletions(current?.fitnessHistoryDeletions, backup.fitnessHistoryDeletions);
  const plannedSessionDeletions = mergeWorkoutPlanDeletions(current?.plannedSessionDeletions, backup.plannedSessionDeletions);
  return cleanTaskGoalSnapshot({
    ...backup,
    taskGoalDeletions: mergeTaskGoalDeletions(current?.taskGoalDeletions, backup.taskGoalDeletions),
    fitnessHistoryDeletions,
    plannedSessionDeletions,
    ...(backup.plannedSessions && { plannedSessions: mergeWorkoutPlans(backup.plannedSessions, [], plannedSessionDeletions) }),
    ...(backup.workoutSessions && { workoutSessions: mergeFitnessHistory(backup.workoutSessions, [], fitnessHistoryDeletions, 'workout') }),
    ...(backup.meals && { meals: mergeFitnessHistory(backup.meals, [], fitnessHistoryDeletions, 'meal') }),
    ...(backup.bodyPoints && { bodyPoints: mergeFitnessHistory(backup.bodyPoints, [], fitnessHistoryDeletions, 'body') }),
  });
}

/** Validate the version and the record shapes consumed immediately after restore. */
export function parseProductivityBackup(raw: unknown): ProductivityBackup | null {
  if (!isObject(raw) || raw.kind !== 'productivity-backup') return null;
  if ((raw.version !== undefined && raw.version !== 1) ||
      (raw.app !== undefined && raw.app !== 'google-calendar-pro')) return null;

  for (const key of ['tasks', 'goals', 'sessions', 'transactions', 'workouts']) {
    if (!hasUniqueRecords(raw[key], 'id')) return null;
  }
  for (const key of ['healthLogs', 'wellness']) {
    if (!hasUniqueRecords(raw[key], 'date')) return null;
  }
  for (const key of ['habits', 'bodyPoints', 'plannedSessions', 'workoutSessions', 'sportSessions',
    'meals', 'weeklyCheckins', 'savedRoadmaps', 'customExercises', 'savedCtgRoadmaps']) {
    if (raw[key] !== undefined && !hasUniqueRecords(raw[key], 'id')) return null;
  }
  if (!isObject(raw.budget) || !isObject(raw.healthProfile)) return null;
  const hasList = (key: string, child: string, withDate = false) => {
    const records = raw[key];
    return records === undefined || (isArray(records) && records.every((record) => isObject(record) &&
      (!withDate || typeof record.date === 'string') && isArray(record[child]) && record[child].every(isObject)));
  };
  if (!hasList('tasks', 'subtasks') || !hasList('workoutSessions', 'sets', true) ||
      !hasList('meals', 'items', true) || !hasList('plannedSessions', 'prescriptions')) return null;
  const isRoadmap = (value: unknown) => isObject(value) && typeof value.id === 'string' &&
    typeof value.title === 'string' && hasUniqueRecords(value.phases, 'id') && value.phases.every((phase) => {
      const { startDate, endDate, macros } = phase;
      if (typeof phase.name !== 'string' || typeof startDate !== 'string' || typeof endDate !== 'string' || !isObject(macros)) return false;
      const start = parseTaskDate(startDate);
      const end = parseTaskDate(endDate);
      return Boolean(start && end && start <= end) && [phase.targetKcal, macros.protein, macros.carbs, macros.fat,
        phase.startWeightKg, phase.targetWeightKg, phase.startBodyFatPct, phase.targetBodyFatPct,
        phase.startLbmKg, phase.targetLbmKg, phase.startFfmi, phase.targetFfmi].every(Number.isFinite);
    });
  if (raw.ctgPeriodizedRoadmap != null && !isRoadmap(raw.ctgPeriodizedRoadmap)) return null;
  if (isArray(raw.savedCtgRoadmaps) && !raw.savedCtgRoadmaps.every(isRoadmap)) return null;

  return {
    app: 'google-calendar-pro',
    kind: 'productivity-backup',
    version: 1,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : new Date().toISOString(),
    tasks: raw.tasks as TaskItem[],
    goals: raw.goals as GoalItem[],
    taskGoalDeletions: readTaskGoalDeletions(raw.taskGoalDeletions),
    sessions: raw.sessions as FocusSession[],
    transactions: raw.transactions as Transaction[],
    budget: raw.budget as unknown as BudgetSettings,
    healthLogs: raw.healthLogs as HealthDayLog[],
    workouts: raw.workouts as WorkoutLog[],
    wellness: raw.wellness as WellnessCheck[],
    healthProfile: raw.healthProfile as unknown as HealthProfile,
    habits: isArray(raw.habits) ? (raw.habits as HabitItem[]) : undefined,
    ctgProfile: isObject(raw.ctgProfile) ? (raw.ctgProfile as unknown as CtgProfile) : undefined,
    bodyPoints: isArray(raw.bodyPoints) ? (raw.bodyPoints as BodyPoint[]) : undefined,
    plannedSessions: isArray(raw.plannedSessions) ? (raw.plannedSessions as PlannedSession[]) : undefined,
    plannedSessionDeletions: isObject(raw.plannedSessionDeletions)
      ? Object.fromEntries(Object.entries(raw.plannedSessionDeletions).filter(([, value]) => typeof value === 'number' && Number.isFinite(value))) as Record<string, number>
      : undefined,
    fitnessHistoryDeletions: isObject(raw.fitnessHistoryDeletions)
      ? Object.fromEntries(Object.entries(raw.fitnessHistoryDeletions).filter(([, value]) => typeof value === 'number' && Number.isFinite(value))) as Record<string, number>
      : undefined,
    workoutSessions: isArray(raw.workoutSessions) ? (raw.workoutSessions as WorkoutSession[]) : undefined,
    sportSessions: isArray(raw.sportSessions) ? (raw.sportSessions as SportSession[]) : undefined,
    meals: isArray(raw.meals) ? (raw.meals as MealLog[]) : undefined,
    nutritionSettings: isObject(raw.nutritionSettings)
      ? (raw.nutritionSettings as unknown as NutritionSettings)
      : undefined,
    weeklyCheckins: isArray(raw.weeklyCheckins) ? (raw.weeklyCheckins as WeeklyCheckinRecord[]) : undefined,
    savedRoadmaps: isArray(raw.savedRoadmaps) ? (raw.savedRoadmaps as SavedRoadmap[]) : undefined,
    customExercises: isArray(raw.customExercises) ? (raw.customExercises as Exercise[]) : undefined,
    ctgPeriodizedRoadmap:
      raw.ctgPeriodizedRoadmap === null || isObject(raw.ctgPeriodizedRoadmap)
        ? (raw.ctgPeriodizedRoadmap as unknown as CtgPeriodizedRoadmap | null)
        : undefined,
    savedCtgRoadmaps: isArray(raw.savedCtgRoadmaps)
      ? (raw.savedCtgRoadmaps as CtgPeriodizedRoadmap[])
      : undefined,
  };
}
