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

import { mergeTaskGoalDeletions, type TaskGoalDeletions } from './taskGoalSync';

/** Everything the productivity store owns, without the backup envelope. */
export interface ProductivitySnapshotData {
  tasks: TaskItem[];
  goals: GoalItem[];
  taskGoalDeletions?: TaskGoalDeletions;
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

export function buildProductivityBackup(data: ProductivitySnapshotData): ProductivityBackup {
  return {
    app: 'google-calendar-pro',
    kind: 'productivity-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    ...data,
  };
}

function hasIdentity(value: unknown, field: string): value is Record<string, unknown> {
  return isObject(value) && typeof value[field] === 'string' && value[field].trim().length > 0;
}

function hasUniqueRecords(value: unknown, identity: 'id' | 'date'): boolean {
  if (!isArray(value)) return false;
  const keys = new Set<unknown>();
  for (const record of value) {
    if (!hasIdentity(record, identity) || keys.has(record[identity])) return false;
    keys.add(record[identity]);
  }
  return true;
}

const hasObjectList = (value: unknown) => isArray(value) && value.every(isObject);

/** Validate the version, record identities and nested containers used by fitness views. */
export function parseProductivityBackup(raw: unknown): ProductivityBackup | null {
  if (!isObject(raw) || raw.kind !== 'productivity-backup') return null;
  // Older exports can lack the app/version markers.
  if ((raw.app !== undefined && raw.app !== 'google-calendar-pro') || (raw.version !== undefined && raw.version !== 1)) return null;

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
  if (raw.taskGoalDeletions !== undefined && (!isObject(raw.taskGoalDeletions) ||
    ![raw.taskGoalDeletions.tasks, raw.taskGoalDeletions.goals].every((ids) => isArray(ids) && ids.every((id) => typeof id === 'string' && id.length > 0)))) return null;
  if (!isObject(raw.budget) || !isObject(raw.healthProfile)) return null;
  if (raw.ctgProfile !== undefined && !isObject(raw.ctgProfile)) return null;
  if (raw.plannedSessionDeletions !== undefined && !isObject(raw.plannedSessionDeletions)) return null;

  const datedRecords = (value: unknown, valid: (record: Record<string, unknown>) => boolean) =>
    value === undefined || (isArray(value) && value.every((record) => hasIdentity(record, 'date') && valid(record)));
  if (!datedRecords(raw.meals, (meal) => hasObjectList(meal.items))) return null;
  if (!datedRecords(raw.workoutSessions, (session) => hasObjectList(session.sets))) return null;
  if (!datedRecords(raw.bodyPoints, (point) => typeof point.weightKg === 'number' && Number.isFinite(point.weightKg))) return null;
  if (isArray(raw.plannedSessions) && !raw.plannedSessions.every((item) => isObject(item) && hasObjectList(item.prescriptions))) return null;

  const validRoadmap = (value: unknown) => hasIdentity(value, 'id') &&
    isArray(value.phases) && value.phases.every((phase) => hasIdentity(phase, 'id') && isObject(phase.macros));
  if (raw.ctgPeriodizedRoadmap != null && !validRoadmap(raw.ctgPeriodizedRoadmap)) return null;
  if (isArray(raw.savedCtgRoadmaps) && !raw.savedCtgRoadmaps.every(validRoadmap)) return null;
  if (raw.nutritionSettings !== undefined) {
    const settings = raw.nutritionSettings;
    if (!isObject(settings) || (settings.overrides !== undefined && !isObject(settings.overrides))) return null;
    if (settings.targetSnapshots !== undefined &&
      (!isObject(settings.targetSnapshots) || !Object.values(settings.targetSnapshots).every(isObject))) return null;
    if (settings.customRecipes !== undefined && !hasObjectList(settings.customRecipes)) return null;
  }

  return {
    app: 'google-calendar-pro',
    kind: 'productivity-backup',
    version: 1,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : new Date().toISOString(),
    tasks: raw.tasks as TaskItem[],
    goals: raw.goals as GoalItem[],
    taskGoalDeletions: raw.taskGoalDeletions
      ? mergeTaskGoalDeletions(raw.taskGoalDeletions as unknown as TaskGoalDeletions)
      : undefined,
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
