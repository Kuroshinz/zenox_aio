import { useCallback, useEffect, useMemo } from 'react';
import { filterGoals, filterTasks, mergeTaskGoalDeletions, TASK_GOAL_DELETIONS_KEY } from '../utils/taskGoalSync';
import {
  BodyCheckPhoto,
  BodyPoint,
  BudgetSettings,
  CtgPeriodizedRoadmap,
  CtgProfile,
  CtgRoadmapPhase,
  DEFAULT_BUDGET,
  DEFAULT_HEALTH_PROFILE,
  Exercise,
  FinanceCategoryId,
  FinanceSummary,
  FocusSession,
  GoalItem,
  GoalProgress,
  HabitItem,
  HealthDayLog,
  HealthProfile,
  MealLog,
  NutritionSettings,
  PlannedSession,
  RoutineSplitTemplate,
  SavedRoadmap,
  SportSession,
  TaskItem,
  TaskStatus,
  Transaction,
  TransactionType,
  WellnessCheck,
  WeeklyCheckinRecord,
  WorkoutLog,
  WorkoutSession,
  WorkoutWeekPlacement,
} from '../types/productivity';
import {
  DEFAULT_NUTRITION_SETTINGS,
  SEED_BODY_POINTS,
  SEED_CTG_PERIODIZED_ROADMAP,
  SEED_CTG_PROFILE,
  SEED_FOCUS_SESSIONS,
  SEED_GOALS,
  SEED_HABITS,
  SEED_HEALTH_LOGS,
  SEED_MEALS,
  SEED_PLANNED_SESSIONS,
  SEED_SPORTS,
  SEED_TASKS,
  SEED_TRANSACTIONS,
  SEED_WELLNESS,
  SEED_WORKOUT_SESSIONS,
  SEED_WORKOUTS,
} from '../data/productivitySeed';
import { usePersistentState } from './usePersistentState';
import { formatDateString } from '../utils/calendarUtils';
import { activeRoadmapReference, stampRoadmapRevision } from '../utils/roadmapVersion';
import {
  computeGoalProgress,
  monthPrefixOf,
  summarizeFinance,
} from '../utils/productivityUtils';
import type { ProductivitySnapshotData } from '../utils/productivityBackup';
import { generateSplitSessions } from '../utils/fitnessMetrics';
import { applyWorkoutWeekPlacements } from '../utils/workoutTracking';
import { mergeWorkoutPlanDeletions, mergeWorkoutPlans, WORKOUT_PLAN_DELETIONS_KEY } from '../utils/workoutPlanSync';
import { mergeDailyTargetSnapshots, mergeDayTypeTargets } from '../utils/dailyMacroTargets';
import { FITNESS_HISTORY_DELETIONS_KEY, mergeFitnessHistory } from '../utils/fitnessHistorySync';

const KEYS = {
  tasks: 'gcal_prod_tasks',
  goals: 'gcal_prod_goals',
  focus: 'gcal_prod_focus_sessions',
  transactions: 'gcal_prod_transactions',
  budget: 'gcal_prod_budget',
  health: 'gcal_prod_health_logs',
  workouts: 'gcal_prod_workouts',
  wellness: 'gcal_prod_wellness',
  profile: 'gcal_prod_health_profile',
  habits: 'gcal_prod_habits',
  ctgProfile: 'gcal_ctg_profile',
  bodyPoints: 'gcal_ctg_body_points',
  plannedSessions: 'gcal_ctg_planned_sessions',
  workoutSessions: 'gcal_ctg_workout_sessions',
  sportSessions: 'gcal_ctg_sports',
  meals: 'gcal_ctg_meals',
  nutritionSettings: 'gcal_ctg_nutrition_settings',
  bodyPhotos: 'gcal_prod_body_photos',
  savedRoadmaps: 'gcal_prod_saved_roadmaps',
  ctgPeriodizedRoadmap: 'gcal_ctg_periodized_roadmap',
  savedCtgRoadmaps: 'gcal_ctg_saved_roadmaps',
  customExercises: 'gcal_prod_custom_exercises',
  weeklyCheckins: 'gcal_ctg_weekly_checkins',
} as const;

export interface ProductivityStore {
  // Tasks
  tasks: TaskItem[];
  addTask: (task: Omit<TaskItem, 'id' | 'createdAt' | 'subtasks'> & { subtasks?: TaskItem['subtasks'] }) => TaskItem;
  updateTask: (id: string, patch: Partial<TaskItem>) => void;
  deleteTask: (id: string) => void;
  setTaskStatus: (id: string, status: TaskStatus) => void;
  toggleSubtask: (taskId: string, subtaskId: string) => void;
  addSubtask: (taskId: string, title: string) => void;
  removeSubtask: (taskId: string, subtaskId: string) => void;

  // Goals
  goals: GoalItem[];
  addGoal: (goal: Omit<GoalItem, 'id' | 'createdAt'>) => GoalItem;
  updateGoal: (id: string, patch: Partial<GoalItem>) => void;
  deleteGoal: (id: string) => void;
  goalProgress: GoalProgress[];

  // Habits & Routines
  habits: HabitItem[];
  addHabit: (habit: Omit<HabitItem, 'id' | 'createdAt' | 'completedDates'>) => HabitItem;
  toggleHabitDate: (id: string, dateStr: string) => void;
  deleteHabit: (id: string) => void;

  // Focus
  sessions: FocusSession[];
  addSession: (session: FocusSession) => void;
  deleteSession: (id: string) => void;

  // Finance
  transactions: Transaction[];
  addTransaction: (tx: Omit<Transaction, 'id' | 'createdAt'>) => void;
  updateTransaction: (id: string, patch: Partial<Transaction>) => void;
  deleteTransaction: (id: string) => void;
  clearAllTransactions: () => void;
  setRealStartingBalance: (realBalance: number, clearOldTransactions?: boolean) => void;
  adjustBalanceWithTransaction: (targetBalance: number, note?: string) => void;
  resetFinance: (startingBalance?: number) => void;
  budget: BudgetSettings;
  updateBudget: (patch: Partial<BudgetSettings>) => void;
  monthSummary: (monthPrefix?: string) => FinanceSummary;

  // Health
  healthLogs: HealthDayLog[];
  upsertHealthLog: (log: HealthDayLog) => void;
  healthProfile: HealthProfile;
  updateHealthProfile: (patch: Partial<HealthProfile>) => void;
  workouts: WorkoutLog[];
  addWorkout: (w: Omit<WorkoutLog, 'id' | 'createdAt'>) => void;
  deleteWorkout: (id: string) => void;
  wellness: WellnessCheck[];
  upsertWellness: (check: WellnessCheck) => void;

  // CTG Fitness & Multitasking
  ctgProfile: CtgProfile;
  updateCtgProfile: (patch: Partial<CtgProfile>) => void;
  bodyPoints: BodyPoint[];
  addBodyPoint: (point: Omit<BodyPoint, 'id' | 'createdAt'>) => BodyPoint;
  updateBodyPoint: (id: string, patch: Partial<BodyPoint>) => void;
  deleteBodyPoint: (id: string) => void;
  bodyPhotos: BodyCheckPhoto[];
  addBodyPhoto: (photo: Omit<BodyCheckPhoto, 'id' | 'createdAt'>) => BodyCheckPhoto;
  deleteBodyPhoto: (id: string) => void;
  weeklyCheckins: WeeklyCheckinRecord[];
  addWeeklyCheckin: (checkin: Omit<WeeklyCheckinRecord, 'id' | 'createdAt'>) => WeeklyCheckinRecord;
  deleteWeeklyCheckin: (id: string) => void;
  savedRoadmaps: SavedRoadmap[];
  addSavedRoadmap: (roadmap: Omit<SavedRoadmap, 'id' | 'createdAt'>) => SavedRoadmap;
  deleteSavedRoadmap: (id: string) => void;
  ctgPeriodizedRoadmap: CtgPeriodizedRoadmap | null;
  savedCtgRoadmaps: CtgPeriodizedRoadmap[];
  updateCtgPeriodizedRoadmap: (roadmap: CtgPeriodizedRoadmap | null) => void;
  setActiveRoadmapPhase: (phaseId: string) => void;
  saveCtgRoadmapToList: (roadmap: CtgPeriodizedRoadmap) => void;
  deleteCtgRoadmapFromList: (roadmapId: string) => void;
  switchActiveCtgRoadmap: (roadmapId: string) => void;
  deleteCurrentCtgRoadmap: () => void;
  customExercises: Exercise[];
  addCustomExercise: (exercise: Omit<Exercise, 'id'>) => Exercise;
  deleteCustomExercise: (id: string) => void;
  applySplitTemplate: (template: RoutineSplitTemplate) => void;
  plannedSessions: PlannedSession[];
  addPlannedSession: (session: PlannedSession) => void;
  updatePlannedSession: (session: PlannedSession) => void;
  updateWorkoutWeek: (weekStart: string, placements: WorkoutWeekPlacement[]) => void;
  deletePlannedSession: (id: string) => void;
  clearAllPlannedSessions: () => void;
  workoutSessions: WorkoutSession[];
  logWorkoutSession: (session: Omit<WorkoutSession, 'id'>) => WorkoutSession;
  updateWorkoutSession: (session: WorkoutSession) => Promise<boolean>;
  deleteWorkoutSession: (id: string) => void;
  sportSessions: SportSession[];
  addSportSession: (sport: Omit<SportSession, 'id' | 'createdAt'>) => SportSession;
  deleteSportSession: (id: string) => void;
  meals: MealLog[];
  addMealLog: (meal: Omit<MealLog, 'id' | 'createdAt'>) => MealLog;
  updateMealLog: (id: string, patch: Partial<MealLog>) => void;
  deleteMealLog: (id: string) => void;
  nutritionSettings: NutritionSettings;
  updateNutritionSettings: (patch: Partial<NutritionSettings>) => void;

  /** Current data of every module, for a JSON backup. */
  snapshot: () => ProductivitySnapshotData;
  /** Replace every module with the contents of a validated backup. */
  restore: (data: ProductivitySnapshotData) => void;
  /** Restore every module back to its seed data (used by "Đặt lại"). */
  resetAll: () => void;
  /** Clear all user data to start 100% fresh for a new user account. */
  clearAll: (name?: string, email?: string) => void;
}

const uid = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

/**
 * Single owner for all productivity data. Every module reads and writes through
 * this hook so tasks, goals, focus sessions, money and health stay in sync
 * without duplicating state in individual views.
 */

/**
 * Scoped seed helper:
 * Admin demo account gets rich demo seed data (Sprint 42, AI Project, etc.).
 * Any other account (Google Account or Web Account) starts with their own fresh,
 * clean, isolated personal data.
 */
function getAccountScopedSeed<T>(_unusedSeed: T, starterSeed: T): T {
  return starterSeed;
}

export function useProductivityStore(): ProductivityStore {
  const [storedTasks, setTasks] = usePersistentState<TaskItem[]>(
    KEYS.tasks,
    getAccountScopedSeed(SEED_TASKS, [])
  );
  const [storedGoals, setGoals] = usePersistentState<GoalItem[]>(
    KEYS.goals,
    getAccountScopedSeed(SEED_GOALS, [])
  );
  const [storedTaskGoalDeletions, setTaskGoalDeletions] = usePersistentState<Record<string, number>>(TASK_GOAL_DELETIONS_KEY, {});
  const taskGoalDeletions = useMemo(() => mergeTaskGoalDeletions(storedTaskGoalDeletions), [storedTaskGoalDeletions]);
  const tasks = useMemo(() => filterTasks(storedTasks, taskGoalDeletions), [storedTasks, taskGoalDeletions]);
  const goals = useMemo(() => filterGoals(storedGoals, taskGoalDeletions), [storedGoals, taskGoalDeletions]);
  useEffect(() => {
    if (tasks !== storedTasks) setTasks((previous) => filterTasks(previous, taskGoalDeletions));
    if (goals !== storedGoals) setGoals((previous) => filterGoals(previous, taskGoalDeletions));
  }, [tasks, storedTasks, goals, storedGoals, taskGoalDeletions, setTasks, setGoals]);
  const [sessions, setSessions] = usePersistentState<FocusSession[]>(
    KEYS.focus,
    getAccountScopedSeed(SEED_FOCUS_SESSIONS, [])
  );
  const [transactions, setTransactions] = usePersistentState<Transaction[]>(
    KEYS.transactions,
    getAccountScopedSeed(SEED_TRANSACTIONS, [])
  );
  const [budget, setBudget] = usePersistentState<BudgetSettings>(KEYS.budget, DEFAULT_BUDGET);
  const [healthLogs, setHealthLogs] = usePersistentState<HealthDayLog[]>(
    KEYS.health,
    getAccountScopedSeed(SEED_HEALTH_LOGS, [])
  );
  const [workouts, setWorkouts] = usePersistentState<WorkoutLog[]>(
    KEYS.workouts,
    getAccountScopedSeed(SEED_WORKOUTS, [])
  );
  const [wellness, setWellness] = usePersistentState<WellnessCheck[]>(
    KEYS.wellness,
    getAccountScopedSeed(SEED_WELLNESS, [])
  );
  const [healthProfile, setHealthProfile] = usePersistentState<HealthProfile>(
    KEYS.profile,
    DEFAULT_HEALTH_PROFILE
  );
  const [habits, setHabits] = usePersistentState<HabitItem[]>(
    KEYS.habits,
    getAccountScopedSeed(SEED_HABITS, [])
  );

  // CTG Fitness States — clean zeroed biometrics until user inputs real numbers
  const [ctgProfile, setCtgProfile] = usePersistentState<CtgProfile>(
    KEYS.ctgProfile,
    getAccountScopedSeed(SEED_CTG_PROFILE, {
      sex: 'male',
      age: 0,
      heightCm: 0,
      goal: 'maintain',
      activity: 'moderate',
      targetWeightKg: 0,
      targetBodyFatPct: 0,
      stepGoal: 8000,
      biometricsCompleted: false,
      name: (() => {
        try {
          const raw = typeof window !== 'undefined' ? localStorage.getItem('gcal_active_user') : null;
          if (raw) return JSON.parse(raw)?.displayName || 'Thành viên ZENOX';
        } catch {}
        return 'Thành viên ZENOX';
      })(),
      email: (() => {
        try {
          const raw = typeof window !== 'undefined' ? localStorage.getItem('gcal_active_user') : null;
          if (raw) return JSON.parse(raw)?.email || '';
        } catch {}
        return '';
      })(),
    })
  );
  const [storedBodyPoints, setBodyPoints] = usePersistentState<BodyPoint[]>(
    KEYS.bodyPoints,
    getAccountScopedSeed(SEED_BODY_POINTS, [])
  );
  const [storedPlannedSessions, setPlannedSessions] = usePersistentState<PlannedSession[]>(
    KEYS.plannedSessions,
    getAccountScopedSeed(SEED_PLANNED_SESSIONS, [])
  );
  const [plannedSessionDeletions, setPlannedSessionDeletions] = usePersistentState<Record<string, number>>(WORKOUT_PLAN_DELETIONS_KEY, {});
  const plannedSessions = useMemo(
    () => mergeWorkoutPlans(storedPlannedSessions, [], plannedSessionDeletions),
    [storedPlannedSessions, plannedSessionDeletions],
  );
  const [fitnessHistoryDeletions, setFitnessHistoryDeletions] = usePersistentState<Record<string, number>>(FITNESS_HISTORY_DELETIONS_KEY, {});
  const bodyPoints = useMemo(() => mergeFitnessHistory(storedBodyPoints, [], fitnessHistoryDeletions, 'body'),
    [storedBodyPoints, fitnessHistoryDeletions]);
  const [storedWorkoutSessions, setWorkoutSessions, persistWorkoutSessions] = usePersistentState<WorkoutSession[]>(
    KEYS.workoutSessions,
    getAccountScopedSeed(SEED_WORKOUT_SESSIONS, [])
  );
  const [sportSessions, setSportSessions] = usePersistentState<SportSession[]>(
    KEYS.sportSessions,
    getAccountScopedSeed(SEED_SPORTS, [])
  );
  const [storedMeals, setMeals] = usePersistentState<MealLog[]>(
    KEYS.meals,
    getAccountScopedSeed(SEED_MEALS, [])
  );
  const workoutSessions = useMemo(() => mergeFitnessHistory(storedWorkoutSessions, [], fitnessHistoryDeletions, 'workout'),
    [storedWorkoutSessions, fitnessHistoryDeletions]);
  const meals = useMemo(() => mergeFitnessHistory(storedMeals, [], fitnessHistoryDeletions, 'meal'),
    [storedMeals, fitnessHistoryDeletions]);
  const [nutritionSettings, setNutritionSettings] = usePersistentState<NutritionSettings>(
    KEYS.nutritionSettings,
    DEFAULT_NUTRITION_SETTINGS
  );
  const [bodyPhotos, setBodyPhotos] = usePersistentState<BodyCheckPhoto[]>(KEYS.bodyPhotos, []);
  const [weeklyCheckins, setWeeklyCheckins] = usePersistentState<WeeklyCheckinRecord[]>(KEYS.weeklyCheckins, []);
  const [savedRoadmaps, setSavedRoadmaps] = usePersistentState<SavedRoadmap[]>(KEYS.savedRoadmaps, []);
  const [ctgPeriodizedRoadmap, setCtgPeriodizedRoadmap] = usePersistentState<CtgPeriodizedRoadmap | null>(
    KEYS.ctgPeriodizedRoadmap,
    getAccountScopedSeed(SEED_CTG_PERIODIZED_ROADMAP, null)
  );
  const [savedCtgRoadmaps, setSavedCtgRoadmaps] = usePersistentState<CtgPeriodizedRoadmap[]>(
    KEYS.savedCtgRoadmaps,
    getAccountScopedSeed([SEED_CTG_PERIODIZED_ROADMAP], [])
  );
  const [customExercises, setCustomExercises] = usePersistentState<Exercise[]>(KEYS.customExercises, []);

  // --- Tasks ---------------------------------------------------------------

  const addTask = useCallback(
    (input: Omit<TaskItem, 'id' | 'createdAt' | 'subtasks'> & { subtasks?: TaskItem['subtasks'] }) => {
      const task: TaskItem = {
        ...input,
        id: uid('task'),
        subtasks: input.subtasks || [],
        createdAt: Date.now(),
      };
      setTasks((prev) => [task, ...prev]);
      return task;
    },
    [setTasks]
  );

  const updateTask = useCallback(
    (id: string, patch: Partial<TaskItem>) => {
      setTasks((prev) =>
        prev.map((t) => (t.id === id ? { ...t, ...patch, updatedAt: Date.now() } : t))
      );
    },
    [setTasks]
  );

  const deleteTask = useCallback(
    (id: string) => {
      const deletedAt = Math.max(Date.now(), tasks.find((task) => task.id === id)?.createdAt ?? 0);
      setTaskGoalDeletions((previous) => mergeTaskGoalDeletions(previous, { ['task:' + id]: deletedAt }));
      setTasks((prev) => prev.filter((t) => t.id !== id));
    },
    [tasks, setTaskGoalDeletions, setTasks]
  );

  const setTaskStatus = useCallback(
    (id: string, status: TaskStatus) => {
      setTasks((prev) =>
        prev.map((t) =>
          t.id === id
            ? {
                ...t,
                status,
                updatedAt: Date.now(),
                completedAt: status === 'completed' ? Date.now() : undefined,
              }
            : t
        )
      );
    },
    [setTasks]
  );

  const toggleSubtask = useCallback(
    (taskId: string, subtaskId: string) => {
      setTasks((prev) =>
        prev.map((t) => {
          if (t.id !== taskId) return t;
          const subtasks = t.subtasks.map((s) =>
            s.id === subtaskId ? { ...s, done: !s.done } : s
          );
          // A task whose sub-tasks are all done but that is still open moves to
          // "in progress" so the board reflects reality without a manual click.
          const allDone = subtasks.length > 0 && subtasks.every((s) => s.done);
          const status: TaskStatus =
            allDone && t.status === 'todo' ? 'in_progress' : t.status;
          return { ...t, subtasks, status, updatedAt: Date.now() };
        })
      );
    },
    [setTasks]
  );

  const addSubtask = useCallback(
    (taskId: string, title: string) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? {
                ...t,
                subtasks: [...t.subtasks, { id: uid('sub'), title: trimmed, done: false }],
                updatedAt: Date.now(),
              }
            : t
        )
      );
    },
    [setTasks]
  );

  const removeSubtask = useCallback(
    (taskId: string, subtaskId: string) => {
      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? {
                ...t,
                subtasks: t.subtasks.filter((s) => s.id !== subtaskId),
                updatedAt: Date.now(),
              }
            : t
        )
      );
    },
    [setTasks]
  );

  // --- Goals ---------------------------------------------------------------

  const addGoal = useCallback(
    (input: Omit<GoalItem, 'id' | 'createdAt'>) => {
      const goal: GoalItem = { ...input, id: uid('goal'), createdAt: Date.now() };
      setGoals((prev) => [...prev, goal]);
      return goal;
    },
    [setGoals]
  );

  const updateGoal = useCallback(
    (id: string, patch: Partial<GoalItem>) => {
      const now = Date.now();
      setGoals((prev) => prev.map((goal) => goal.id === id
        ? { ...goal, ...patch, updatedAt: Math.max(now, (goal.updatedAt ?? goal.createdAt) + 1) }
        : goal));
    },
    [setGoals]
  );

  const deleteGoal = useCallback(
    (id: string) => {
      const deletedAt = Math.max(Date.now(), goals.find((goal) => goal.id === id)?.createdAt ?? 0);
      setTaskGoalDeletions((previous) => mergeTaskGoalDeletions(previous, { ['goal:' + id]: deletedAt }));
      setGoals((prev) => prev.filter((g) => g.id !== id));
      // Detach tasks so the goal progress of other goals stays correct and the
      // tasks themselves are preserved.
      setTasks((prev) => prev.map((t) => (t.goalId === id ? { ...t, goalId: undefined, updatedAt: deletedAt } : t)));
    },
    [goals, setTaskGoalDeletions, setGoals, setTasks]
  );

  const goalProgress = useMemo(
    () => goals.map((g) => computeGoalProgress(g, tasks)),
    [goals, tasks]
  );

  // --- Habits & Routines ----------------------------------------------------

  const addHabit = useCallback(
    (input: Omit<HabitItem, 'id' | 'createdAt' | 'completedDates'>) => {
      const habit: HabitItem = {
        ...input,
        id: uid('habit'),
        completedDates: [],
        createdAt: Date.now(),
      };
      setHabits((prev) => [habit, ...prev]);
      return habit;
    },
    [setHabits]
  );

  const toggleHabitDate = useCallback(
    (id: string, dateStr: string) => {
      setHabits((prev) =>
        prev.map((h) => {
          if (h.id !== id) return h;
          const has = h.completedDates.includes(dateStr);
          return {
            ...h,
            completedDates: has
              ? h.completedDates.filter((d) => d !== dateStr)
              : [...h.completedDates, dateStr],
          };
        })
      );
    },
    [setHabits]
  );

  const deleteHabit = useCallback(
    (id: string) => {
      setHabits((prev) => prev.filter((h) => h.id !== id));
    },
    [setHabits]
  );

  // --- Focus ---------------------------------------------------------------

  const addSession = useCallback(
    (session: FocusSession) => {
      setSessions((prev) => [session, ...prev]);
    },
    [setSessions]
  );

  const deleteSession = useCallback(
    (id: string) => {
      setSessions((prev) => prev.filter((s) => s.id !== id));
    },
    [setSessions]
  );

  // --- Finance -------------------------------------------------------------

  const addTransaction = useCallback(
    (input: Omit<Transaction, 'id' | 'createdAt'>) => {
      setTransactions((prev) => [
        { ...input, id: uid('tx'), createdAt: Date.now() },
        ...prev,
      ]);
    },
    [setTransactions]
  );

  const updateTransaction = useCallback(
    (id: string, patch: Partial<Transaction>) => {
      setTransactions((prev) =>
        prev.map((t) => (t.id === id ? { ...t, ...patch } : t))
      );
    },
    [setTransactions]
  );

  const deleteTransaction = useCallback(
    (id: string) => {
      setTransactions((prev) => prev.filter((t) => t.id !== id));
    },
    [setTransactions]
  );

  const clearAllTransactions = useCallback(() => {
    setTransactions([]);
  }, [setTransactions]);

  const updateBudget = useCallback(
    (patch: Partial<BudgetSettings>) => {
      setBudget((prev) => ({ ...prev, ...patch }));
    },
    [setBudget]
  );

  const setRealStartingBalance = useCallback(
    (realBalance: number, clearOldTransactions: boolean = false) => {
      if (clearOldTransactions) {
        setTransactions([]);
        setBudget((prev) => ({
          ...prev,
          initialBalance: realBalance,
        }));
      } else {
        const netTx = transactions.reduce(
          (acc, t) => acc + (t.type === 'income' ? t.amount : -t.amount),
          0
        );
        setBudget((prev) => ({
          ...prev,
          initialBalance: realBalance - netTx,
        }));
      }
    },
    [transactions, setBudget, setTransactions]
  );

  const adjustBalanceWithTransaction = useCallback(
    (targetBalance: number, note: string = 'Điều chỉnh số dư thực tế') => {
      const currentNet = transactions.reduce(
        (acc, t) => acc + (t.type === 'income' ? t.amount : -t.amount),
        0
      );
      const currentTotal = (budget.initialBalance || 0) + currentNet;
      const diff = targetBalance - currentTotal;
      if (diff === 0) return;

      const type: TransactionType = diff > 0 ? 'income' : 'expense';
      const amount = Math.abs(diff);
      const today = formatDateString(new Date());

      setTransactions((prev) => [
        {
          id: uid('tx'),
          title: note,
          amount,
          type,
          category: 'other',
          date: today,
          note: `Cân đối số dư lúc ${new Date().toLocaleTimeString('vi-VN')}`,
          createdAt: Date.now(),
        },
        ...prev,
      ]);
    },
    [budget.initialBalance, transactions, setTransactions]
  );

  const resetFinance = useCallback(
    (startingBalance: number = 0) => {
      setTransactions([]);
      setBudget((prev) => ({
        ...prev,
        initialBalance: startingBalance,
      }));
    },
    [setTransactions, setBudget]
  );

  const monthSummary = useCallback(
    (monthPrefix?: string) => summarizeFinance(transactions, monthPrefix ?? monthPrefixOf(new Date())),
    [transactions]
  );

  // --- Health --------------------------------------------------------------

  const upsertHealthLog = useCallback(
    (log: HealthDayLog) => {
      setHealthLogs((prev) => {
        const idx = prev.findIndex((l) => l.date === log.date);
        const merged: HealthDayLog = {
          ...(idx >= 0 ? prev[idx] : {}),
          ...log,
          updatedAt: Date.now(),
        };
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = merged;
          return copy;
        }
        return [...prev, merged].sort((a, b) => a.date.localeCompare(b.date));
      });
    },
    [setHealthLogs]
  );

  const updateHealthProfile = useCallback(
    (patch: Partial<HealthProfile>) => {
      setHealthProfile((prev) => ({ ...prev, ...patch }));
    },
    [setHealthProfile]
  );

  const addWorkout = useCallback(
    (input: Omit<WorkoutLog, 'id' | 'createdAt'>) => {
      setWorkouts((prev) => [
        { ...input, id: uid('wo'), createdAt: Date.now() },
        ...prev,
      ]);
    },
    [setWorkouts]
  );

  const deleteWorkout = useCallback(
    (id: string) => {
      setWorkouts((prev) => prev.filter((w) => w.id !== id));
    },
    [setWorkouts]
  );

  const upsertWellness = useCallback(
    (check: WellnessCheck) => {
      setWellness((prev) => {
        const idx = prev.findIndex((w) => w.date === check.date);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = check;
          return copy;
        }
        return [...prev, check].sort((a, b) => a.date.localeCompare(b.date));
      });
    },
    [setWellness]
  );

  // --- CTG Fitness Handlers ------------------------------------------------

  const recordHistoryDeletion = useCallback((key: string, previousTime: number) => {
    const deletedAt = Math.max(Date.now(), Number.isFinite(previousTime) ? previousTime : 0);
    setFitnessHistoryDeletions((previous) => mergeWorkoutPlanDeletions(previous, { [key]: deletedAt }));
  }, [setFitnessHistoryDeletions]);

  const updateCtgProfile = useCallback(
    (patch: Partial<CtgProfile>) => {
      setCtgProfile((prev) => ({ ...prev, ...patch }));
    },
    [setCtgProfile]
  );

  const addBodyPoint = useCallback(
    (input: Omit<BodyPoint, 'id' | 'createdAt'>) => {
      const point: BodyPoint = {
        ...input,
        id: uid('point'),
        createdAt: Date.now(),
      };
      setBodyPoints((prev) => [...prev, point].sort((a, b) => a.date.localeCompare(b.date)));
      return point;
    },
    [setBodyPoints]
  );

  const deleteBodyPoint = useCallback(
    (id: string) => {
      const point = bodyPoints.find((item) => item.id === id);
      if (point) recordHistoryDeletion('body:' + id, point.updatedAt ?? point.createdAt);
      setBodyPoints((prev) => prev.filter((p) => p.id !== id));
    },
    [bodyPoints, recordHistoryDeletion, setBodyPoints]
  );

  const updateBodyPoint = useCallback(
    (id: string, patch: Partial<BodyPoint>) => {
      const now = Date.now();
      setBodyPoints((prev) =>
        prev.map((p) => (p.id === id ? { ...p, ...patch, id, updatedAt: Math.max(now, (p.updatedAt ?? p.createdAt) + 1) } : p))
          .sort((a, b) => a.date.localeCompare(b.date))
      );
    },
    [setBodyPoints]
  );

  const addBodyPhoto = useCallback(
    (input: Omit<BodyCheckPhoto, 'id' | 'createdAt'>) => {
      const photo: BodyCheckPhoto = {
        ...input,
        id: uid('photo'),
        createdAt: Date.now(),
      };
      setBodyPhotos((prev) => [photo, ...prev]);
      return photo;
    },
    [setBodyPhotos]
  );

  const deleteBodyPhoto = useCallback(
    (id: string) => {
      setBodyPhotos((prev) => prev.filter((p) => p.id !== id));
    },
    [setBodyPhotos]
  );

  const addWeeklyCheckin = useCallback(
    (input: Omit<WeeklyCheckinRecord, 'id' | 'createdAt'>) => {
      const record: WeeklyCheckinRecord = {
        ...input,
        id: uid('wci'),
        createdAt: Date.now(),
      };
      setWeeklyCheckins((prev) => [record, ...prev]);
      return record;
    },
    [setWeeklyCheckins]
  );

  const deleteWeeklyCheckin = useCallback(
    (id: string) => {
      setWeeklyCheckins((prev) => prev.filter((r) => r.id !== id));
    },
    [setWeeklyCheckins]
  );

  const addSavedRoadmap = useCallback(
    (input: Omit<SavedRoadmap, 'id' | 'createdAt'>) => {
      const rm: SavedRoadmap = {
        ...input,
        id: uid('rm'),
        createdAt: Date.now(),
      };
      setSavedRoadmaps((prev) => [rm, ...prev]);
      return rm;
    },
    [setSavedRoadmaps]
  );

  const deleteSavedRoadmap = useCallback(
    (id: string) => {
      setSavedRoadmaps((prev) => prev.filter((r) => r.id !== id));
    },
    [setSavedRoadmaps]
  );

  const updateCtgPeriodizedRoadmap = useCallback(
    (roadmap: CtgPeriodizedRoadmap | null) => {
      const nextRoadmap = roadmap ? stampRoadmapRevision(roadmap, ctgPeriodizedRoadmap) : null;
      setCtgPeriodizedRoadmap(nextRoadmap);
      if (nextRoadmap?.phases.length) {
        setSavedCtgRoadmaps((prev) => {
          const idx = prev.findIndex((r) => r.id === nextRoadmap.id);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = nextRoadmap;
            return next;
          }
          return [nextRoadmap, ...prev];
        });
      }
    },
    [ctgPeriodizedRoadmap, setCtgPeriodizedRoadmap, setSavedCtgRoadmaps]
  );

  const setActiveRoadmapPhase = useCallback(
    (phaseId: string) => {
      setCtgPeriodizedRoadmap((prev) => {
        if (!prev || prev.activePhaseId === phaseId || !prev.phases.some((phase) => phase.id === phaseId)) return prev;
        const previousPhaseId =
          prev.activePhaseId && prev.activePhaseId !== phaseId
            ? prev.activePhaseId
            : prev.previousPhaseId;
        const updated = stampRoadmapRevision({
          ...prev,
          activePhaseId: phaseId,
          previousPhaseId,
          phases: prev.phases.map((p) => ({
            ...p,
            isCurrent: p.id === phaseId,
          })),
        }, prev);
        setSavedCtgRoadmaps((list) => list.map((item) => (item.id === updated.id ? updated : item)));
        return updated;
      });
    },
    [setCtgPeriodizedRoadmap, setSavedCtgRoadmaps]
  );

  const saveCtgRoadmapToList = useCallback(
    (roadmap: CtgPeriodizedRoadmap) => {
      const savedAt = Date.now();
      setSavedCtgRoadmaps((prev) => {
        const idx = prev.findIndex((r) => r.id === roadmap.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = stampRoadmapRevision(roadmap, prev[idx], savedAt);
          return next;
        }
        return [stampRoadmapRevision(roadmap, undefined, savedAt), ...prev];
      });
    },
    [setSavedCtgRoadmaps]
  );

  const deleteCtgRoadmapFromList = useCallback(
    (roadmapId: string) => {
      setSavedCtgRoadmaps((prev) => prev.filter((r) => r.id !== roadmapId));
      setCtgPeriodizedRoadmap((current) => {
        if (current?.id === roadmapId) {
          const remaining = savedCtgRoadmaps.filter((r) => r.id !== roadmapId);
          return remaining[0] || null;
        }
        return current;
      });
    },
    [savedCtgRoadmaps, setSavedCtgRoadmaps, setCtgPeriodizedRoadmap]
  );

  const switchActiveCtgRoadmap = useCallback(
    (roadmapId: string) => {
      const found = savedCtgRoadmaps.find((r) => r.id === roadmapId);
      if (found) {
        setCtgPeriodizedRoadmap(found);
      }
    },
    [savedCtgRoadmaps, setCtgPeriodizedRoadmap]
  );

  const deleteCurrentCtgRoadmap = useCallback(() => {
    if (ctgPeriodizedRoadmap) {
      setSavedCtgRoadmaps((prev) => prev.filter((r) => r.id !== ctgPeriodizedRoadmap.id));
    }
    setCtgPeriodizedRoadmap(null);
  }, [ctgPeriodizedRoadmap, setSavedCtgRoadmaps, setCtgPeriodizedRoadmap]);

  const addCustomExercise = useCallback(
    (input: Omit<Exercise, 'id'>) => {
      const ex: Exercise = {
        ...input,
        id: uid('custom-ex'),
        isCustom: true,
      };
      setCustomExercises((prev) => [...prev, ex]);
      return ex;
    },
    [setCustomExercises]
  );

  const deleteCustomExercise = useCallback(
    (id: string) => {
      setCustomExercises((prev) => prev.filter((e) => e.id !== id));
    },
    [setCustomExercises]
  );

  const recordDeletedPlans = useCallback((plans: PlannedSession[]) => {
    if (plans.length === 0) return;
    const now = Date.now();
    const removed = Object.fromEntries(plans.map((plan) => [plan.id, Math.max(now, plan.createdAt ?? 0)]));
    setPlannedSessionDeletions((previous) => mergeWorkoutPlanDeletions(previous, removed));
  }, [setPlannedSessionDeletions]);

  const replacePlannedSessions = useCallback((sessions: PlannedSession[]) => {
    const ids = new Set(sessions.map((session) => session.id));
    recordDeletedPlans(plannedSessions.filter((plan) => !ids.has(plan.id)));
    const now = Date.now();
    const previousById = new Map(plannedSessions.map((plan) => [plan.id, plan]));
    setPlannedSessions(sessions.map((session) => {
      const createdAt = Math.max(now, (plannedSessionDeletions[session.id] ?? 0) + 1,
        (previousById.get(session.id)?.createdAt ?? 0) + 1);
      return { ...session, createdAt, updatedAt: createdAt };
    }));
  }, [plannedSessions, plannedSessionDeletions, recordDeletedPlans, setPlannedSessions]);

  const applySplitTemplate = useCallback(
    (template: RoutineSplitTemplate) => replacePlannedSessions(generateSplitSessions(template)),
    [replacePlannedSessions],
  );

  const addPlannedSession = useCallback(
    (session: PlannedSession) => {
      const createdAt = Math.max(Date.now(), (plannedSessionDeletions[session.id] ?? 0) + 1);
      setPlannedSessions((prev) => [...prev, { ...session, createdAt, updatedAt: createdAt }]);
    },
    [plannedSessionDeletions, setPlannedSessions]
  );

  const updatePlannedSession = useCallback(
    (session: PlannedSession) => {
      setPlannedSessions((prev) => prev.map((s) => (s.id === session.id ? { ...session, createdAt: s.createdAt, updatedAt: Date.now() } : s)));
    },
    [setPlannedSessions]
  );

  const updateWorkoutWeek = useCallback((weekStart: string, placements: WorkoutWeekPlacement[]) => {
    const updatedAt = Date.now();
    setPlannedSessions((previous) => applyWorkoutWeekPlacements(previous, weekStart, placements, updatedAt));
  }, [setPlannedSessions]);

  const deletePlannedSession = useCallback(
    (id: string) => {
      recordDeletedPlans(plannedSessions.filter((plan) => plan.id === id));
      setPlannedSessions((prev) => prev.filter((s) => s.id !== id));
    },
    [plannedSessions, recordDeletedPlans, setPlannedSessions]
  );

  const clearAllPlannedSessions = useCallback(() => {
    replacePlannedSessions([]);
  }, [replacePlannedSessions]);

  const logWorkoutSession = useCallback(
    (input: Omit<WorkoutSession, 'id'>) => {
      const session: WorkoutSession = {
        ...input,
        id: input.recordingKey ? `ws-${input.recordingKey}` : uid('ws'),
        roadmapRef: input.roadmapRef ?? activeRoadmapReference(ctgPeriodizedRoadmap, input.date),
      };
      setWorkoutSessions((prev) => prev.some((item) => item.id === session.id) ? prev : [session, ...prev]);
      return session;
    },
    [ctgPeriodizedRoadmap, setWorkoutSessions]
  );

  const deleteWorkoutSession = useCallback(
    (id: string) => {
      const session = workoutSessions.find((item) => item.id === id);
      if (session) recordHistoryDeletion('workout:' + id, session.updatedAt ?? session.finishedAt ?? session.startedAt);
      setWorkoutSessions((prev) => prev.filter((s) => s.id !== id));
    },
    [setWorkoutSessions, workoutSessions, recordHistoryDeletion]
  );

  const updateWorkoutSession = useCallback(
    (session: WorkoutSession) => {
      if (!workoutSessions.some((item) => item.id === session.id)) return Promise.resolve(false);
      const now = Date.now();
      return persistWorkoutSessions((prev) => prev.map((s) => s.id === session.id
        ? { ...session, updatedAt: Math.max(now, (s.updatedAt ?? s.finishedAt ?? s.startedAt) + 1) } : s));
    },
    [persistWorkoutSessions, workoutSessions]
  );

  const addSportSession = useCallback(
    (input: Omit<SportSession, 'id' | 'createdAt'>) => {
      const sport: SportSession = {
        ...input,
        id: uid('sport'),
        createdAt: Date.now(),
      };
      setSportSessions((prev) => [sport, ...prev]);
      return sport;
    },
    [setSportSessions]
  );

  const deleteSportSession = useCallback(
    (id: string) => {
      setSportSessions((prev) => prev.filter((s) => s.id !== id));
    },
    [setSportSessions]
  );

  const addMealLog = useCallback(
    (input: Omit<MealLog, 'id' | 'createdAt'>) => {
      const meal: MealLog = {
        ...input,
        id: uid('meal'),
        createdAt: Date.now(),
      };
      setMeals((prev) => [meal, ...prev]);
      return meal;
    },
    [setMeals]
  );

  const deleteMealLog = useCallback(
    (id: string) => {
      const meal = meals.find((item) => item.id === id);
      if (meal) recordHistoryDeletion('meal:' + id, meal.updatedAt ?? meal.createdAt);
      setMeals((prev) => prev.filter((m) => m.id !== id));
    },
    [setMeals, meals, recordHistoryDeletion]
  );

  const updateMealLog = useCallback(
    (id: string, patch: Partial<MealLog>) => {
      const now = Date.now();
      setMeals((prev) => prev.map((m) => m.id === id
        ? { ...m, ...patch, updatedAt: Math.max(now, (m.updatedAt ?? m.createdAt) + 1) } : m));
    },
    [setMeals]
  );

  const updateNutritionSettings = useCallback(
    (patch: Partial<NutritionSettings>) => {
      setNutritionSettings((prev) => ({
        ...prev,
        ...patch,
        targetSnapshots: mergeDailyTargetSnapshots(prev.targetSnapshots, patch.targetSnapshots),
        dayTypeTargets: mergeDayTypeTargets(prev.dayTypeTargets, patch.dayTypeTargets),
      }));
    },
    [setNutritionSettings]
  );

  const snapshot = useCallback<() => ProductivitySnapshotData>(
    () => ({
      tasks,
      goals,
      taskGoalDeletions,
      sessions,
      transactions,
      budget,
      healthLogs,
      workouts,
      wellness,
      healthProfile,
      habits,
      ctgProfile,
      bodyPoints,
      plannedSessions,
      plannedSessionDeletions,
      fitnessHistoryDeletions,
      workoutSessions,
      sportSessions,
      meals,
      nutritionSettings,
      weeklyCheckins,
      savedRoadmaps,
      customExercises,
      ctgPeriodizedRoadmap,
      savedCtgRoadmaps,
    }),
    [
      tasks,
      goals,
      taskGoalDeletions,
      sessions,
      transactions,
      budget,
      healthLogs,
      workouts,
      wellness,
      healthProfile,
      habits,
      ctgProfile,
      bodyPoints,
      plannedSessions,
      plannedSessionDeletions,
      fitnessHistoryDeletions,
      workoutSessions,
      sportSessions,
      meals,
      nutritionSettings,
      weeklyCheckins,
      savedRoadmaps,
      customExercises,
      ctgPeriodizedRoadmap,
      savedCtgRoadmaps,
    ]
  );

  const restore = useCallback(
    (data: ProductivitySnapshotData) => {
      setTasks(data.tasks);
      setGoals(data.goals);
      if (data.taskGoalDeletions) {
        setTaskGoalDeletions((previous) => mergeTaskGoalDeletions(previous, data.taskGoalDeletions));
      }
      setSessions(data.sessions);
      setTransactions(data.transactions);
      setBudget(data.budget);
      setHealthLogs(data.healthLogs);
      setWorkouts(data.workouts);
      setWellness(data.wellness);
      setHealthProfile(data.healthProfile);
      if (data.habits) setHabits(data.habits);
      if (data.ctgProfile) setCtgProfile(data.ctgProfile);
      if (data.bodyPoints) setBodyPoints(data.bodyPoints);
      if (data.plannedSessions) setPlannedSessions(data.plannedSessions);
      if (data.plannedSessionDeletions) {
        setPlannedSessionDeletions((previous) => mergeWorkoutPlanDeletions(previous, data.plannedSessionDeletions));
      }
      if (data.workoutSessions) setWorkoutSessions(data.workoutSessions);
      if (data.fitnessHistoryDeletions) {
        setFitnessHistoryDeletions((previous) => mergeWorkoutPlanDeletions(previous, data.fitnessHistoryDeletions));
      }
      if (data.sportSessions) setSportSessions(data.sportSessions);
      if (data.meals) setMeals(data.meals);
      const incomingNutrition = data.nutritionSettings;
      if (incomingNutrition) {
        setNutritionSettings((previous) => ({
          ...incomingNutrition,
          targetSnapshots: mergeDailyTargetSnapshots(previous.targetSnapshots, incomingNutrition.targetSnapshots),
          dayTypeTargets: mergeDayTypeTargets(previous.dayTypeTargets, incomingNutrition.dayTypeTargets),
        }));
      }
      if (data.weeklyCheckins) setWeeklyCheckins(data.weeklyCheckins);
      if (data.savedRoadmaps) setSavedRoadmaps(data.savedRoadmaps);
      if (data.customExercises) setCustomExercises(data.customExercises);
      if (data.ctgPeriodizedRoadmap !== undefined) setCtgPeriodizedRoadmap(data.ctgPeriodizedRoadmap);
      if (data.savedCtgRoadmaps) setSavedCtgRoadmaps(data.savedCtgRoadmaps);
    },
    [
      setTasks,
      setGoals,
      setTaskGoalDeletions,
      setSessions,
      setTransactions,
      setBudget,
      setHealthLogs,
      setWorkouts,
      setWellness,
      setHealthProfile,
      setHabits,
      setCtgProfile,
      setBodyPoints,
      setPlannedSessions,
      setPlannedSessionDeletions,
      setFitnessHistoryDeletions,
      setWorkoutSessions,
      setSportSessions,
      setMeals,
      setNutritionSettings,
      setWeeklyCheckins,
      setSavedRoadmaps,
      setCustomExercises,
    ]
  );

  const resetAll = useCallback(() => {
    const now = Date.now();
    setTasks(SEED_TASKS.map((task) => ({ ...task, createdAt: Math.max(now, (taskGoalDeletions['task:' + task.id] ?? 0) + 1) })));
    setGoals(SEED_GOALS.map((goal) => ({ ...goal, createdAt: Math.max(now, (taskGoalDeletions['goal:' + goal.id] ?? 0) + 1) })));
    setSessions(SEED_FOCUS_SESSIONS);
    setTransactions(SEED_TRANSACTIONS);
    setBudget(DEFAULT_BUDGET);
    setHealthLogs(SEED_HEALTH_LOGS);
    setWorkouts(SEED_WORKOUTS);
    setWellness(SEED_WELLNESS);
    setHealthProfile(DEFAULT_HEALTH_PROFILE);
    setHabits(SEED_HABITS);
    setCtgProfile(SEED_CTG_PROFILE);
    setBodyPoints(SEED_BODY_POINTS);
    replacePlannedSessions(SEED_PLANNED_SESSIONS);
    setWorkoutSessions(SEED_WORKOUT_SESSIONS);
    setSportSessions(SEED_SPORTS);
    setMeals(SEED_MEALS);
    setNutritionSettings(DEFAULT_NUTRITION_SETTINGS);
    setBodyPhotos([]);
    setWeeklyCheckins([]);
    setSavedRoadmaps([]);
    setCtgPeriodizedRoadmap(SEED_CTG_PERIODIZED_ROADMAP);
    setSavedCtgRoadmaps([SEED_CTG_PERIODIZED_ROADMAP]);
    setCustomExercises([]);
  }, [
    taskGoalDeletions,
    setTasks,
    setGoals,
    setSessions,
    setTransactions,
    setBudget,
    setHealthLogs,
    setWorkouts,
    setWellness,
    setHealthProfile,
    setHabits,
    setCtgProfile,
    setBodyPoints,
    replacePlannedSessions,
    setWorkoutSessions,
    setSportSessions,
    setMeals,
    setNutritionSettings,
    setBodyPhotos,
    setSavedRoadmaps,
    setCtgPeriodizedRoadmap,
    setSavedCtgRoadmaps,
    setCustomExercises,
  ]);

  const clearAll = useCallback(
    (name?: string, email?: string) => {
      setTasks([]);
      setGoals([]);
      setSessions([]);
      setTransactions([]);
      setBudget(DEFAULT_BUDGET);
      setHealthLogs([]);
      setWorkouts([]);
      setWellness([]);
      setHealthProfile(DEFAULT_HEALTH_PROFILE);
      setHabits([]);
      setCtgProfile({
        sex: 'male',
        age: 0,
        heightCm: 0,
        goal: 'maintain',
        activity: 'moderate',
        targetWeightKg: 0,
        targetBodyFatPct: 0,
        stepGoal: 8000,
        biometricsCompleted: false,
        name: name?.trim() || 'Thành viên ZENOX',
        email: email?.trim() || undefined,
      });
      setBodyPoints([]);
      setPlannedSessions([]);
      setWorkoutSessions([]);
      setSportSessions([]);
      setMeals([]);
      setNutritionSettings(DEFAULT_NUTRITION_SETTINGS);
      setBodyPhotos([]);
      setWeeklyCheckins([]);
      setSavedRoadmaps([]);
      setCtgPeriodizedRoadmap(null);
      setSavedCtgRoadmaps([]);
      setCustomExercises([]);
    },
    [
      setTasks,
      setGoals,
      setSessions,
      setTransactions,
      setBudget,
      setHealthLogs,
      setWorkouts,
      setWellness,
      setHealthProfile,
      setHabits,
      setCtgProfile,
      setBodyPoints,
      setPlannedSessions,
      setWorkoutSessions,
      setSportSessions,
      setMeals,
      setNutritionSettings,
      setBodyPhotos,
      setSavedRoadmaps,
      setCtgPeriodizedRoadmap,
      setSavedCtgRoadmaps,
      setCustomExercises,
    ]
  );

  return {
    tasks,
    addTask,
    updateTask,
    deleteTask,
    setTaskStatus,
    toggleSubtask,
    addSubtask,
    removeSubtask,
    goals,
    addGoal,
    updateGoal,
    deleteGoal,
    goalProgress,
    habits,
    addHabit,
    toggleHabitDate,
    deleteHabit,
    sessions,
    addSession,
    deleteSession,
    transactions,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    clearAllTransactions,
    setRealStartingBalance,
    adjustBalanceWithTransaction,
    resetFinance,
    budget,
    updateBudget,
    monthSummary,
    healthLogs,
    upsertHealthLog,
    healthProfile,
    updateHealthProfile,
    workouts,
    addWorkout,
    deleteWorkout,
    wellness,
    upsertWellness,
    // CTG Fitness
    ctgProfile,
    updateCtgProfile,
    bodyPoints,
    addBodyPoint,
    updateBodyPoint,
    deleteBodyPoint,
    bodyPhotos,
    addBodyPhoto,
    deleteBodyPhoto,
    weeklyCheckins,
    addWeeklyCheckin,
    deleteWeeklyCheckin,
    savedRoadmaps,
    addSavedRoadmap,
    deleteSavedRoadmap,
    ctgPeriodizedRoadmap,
    savedCtgRoadmaps,
    updateCtgPeriodizedRoadmap,
    setActiveRoadmapPhase,
    saveCtgRoadmapToList,
    deleteCtgRoadmapFromList,
    switchActiveCtgRoadmap,
    deleteCurrentCtgRoadmap,
    customExercises,
    addCustomExercise,
    deleteCustomExercise,
    applySplitTemplate,
    plannedSessions,
    addPlannedSession,
    updatePlannedSession,
    updateWorkoutWeek,
    deletePlannedSession,
    clearAllPlannedSessions,
    workoutSessions,
    logWorkoutSession,
    updateWorkoutSession,
    deleteWorkoutSession,
    sportSessions,
    addSportSession,
    deleteSportSession,
    meals,
    addMealLog,
    updateMealLog,
    deleteMealLog,
    nutritionSettings,
    updateNutritionSettings,
    snapshot,
    restore,
    resetAll,
    clearAll,
  };
}

/** Today's date as YYYY-MM-DD, exposed so views share one definition. */
export const todayString = () => formatDateString(new Date());

export type { FinanceCategoryId };
