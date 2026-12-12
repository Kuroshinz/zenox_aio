/**
 * Productivity domain types — shared by the Tasks & Goals, Focus, Finance and
 * Health modules. These sit next to `calendar.ts` / `multiHub.ts` and reuse the
 * same Vietnamese-first copy conventions.
 */

// ---------------------------------------------------------------------------
// Tasks & Goals
// ---------------------------------------------------------------------------

export type TaskStatus = 'todo' | 'in_progress' | 'completed';
export type TaskPriority = 'high' | 'medium' | 'low';

export interface SubTask {
  id: string;
  title: string;
  done: boolean;
}

export interface TaskItem {
  id: string;
  title: string;
  notes?: string;
  status: TaskStatus;
  priority: TaskPriority;
  /** Deadline date (YYYY-MM-DD). Required for calendar linkage. */
  dueDate?: string;
  /** When startTime is present the task is mirrored onto the calendar. */
  startTime?: string;
  endTime?: string;
  /** Minutes before the scheduled start, with an empty array disabling reminders. */
  reminders?: number[];
  /** Links to a CalendarCategory id so the chip uses the same colour. */
  categoryId: string;
  goalId?: string;
  roadmapStep?: number;
  subtasks: SubTask[];
  createdAt: number;
  updatedAt?: number;
  completedAt?: number;
}

export interface GoalItem {
  id: string;
  title: string;
  description?: string;
  categoryId: string;
  color: string;
  targetDate?: string;
  templateId?: string;
  createdAt: number;
  updatedAt?: number;
}

export interface GoalProgress {
  goalId: string;
  totalTasks: number;
  completedTasks: number;
  percent: number;
}

// ---------------------------------------------------------------------------
// Daily Habits & Routines
// ---------------------------------------------------------------------------

export type RoutineTimeOfDay = 'morning' | 'afternoon' | 'evening' | 'anytime';

export interface HabitItem {
  id: string;
  title: string;
  category: string;
  timeOfDay: RoutineTimeOfDay;
  color: string;
  targetDaysPerWeek: number;
  completedDates: string[]; // List of YYYY-MM-DD
  createdAt: number;
}

// ---------------------------------------------------------------------------
// Focus sessions
// ---------------------------------------------------------------------------

export type FocusMode = 'pomodoro' | 'stopwatch' | 'countdown';
export type PomodoroPhase = 'focus' | 'shortBreak' | 'longBreak';

export interface FocusSession {
  id: string;
  mode: FocusMode;
  phase?: PomodoroPhase;
  taskId?: string;
  goalId?: string;
  /** Human readable label captured when the session started. */
  label: string;
  startedAt: number;
  endedAt: number;
  durationSeconds: number;
  /** False when the user stopped the timer before it elapsed. */
  completed: boolean;
}

// ---------------------------------------------------------------------------
// Finance
// ---------------------------------------------------------------------------

export type TransactionType = 'income' | 'expense';

export type FinanceCategoryId =
  | 'food'
  | 'transport'
  | 'study'
  | 'work'
  | 'health'
  | 'shopping'
  | 'entertainment'
  | 'bills'
  | 'salary'
  | 'other';

export interface FinanceCategoryMeta {
  id: FinanceCategoryId;
  name: string;
  nameVi: string;
  color: string;
  type: TransactionType | 'both';
}

export interface Transaction {
  id: string;
  title: string;
  /** Always stored as a positive number; `type` carries the sign. */
  amount: number;
  type: TransactionType;
  category: FinanceCategoryId;
  date: string; // YYYY-MM-DD
  note?: string;
  createdAt: number;
}

export interface BudgetSettings {
  monthlyLimit: number;
  initialBalance?: number;
  categoryLimits: Partial<Record<FinanceCategoryId, number>>;
  currency: 'VND' | 'USD';
}

export interface FinanceSummary {
  income: number;
  expense: number;
  balance: number;
  transactionCount: number;
}

export type BudgetLevel = 'ok' | 'warning' | 'over';

export interface BudgetStatus {
  limit: number;
  spent: number;
  remaining: number;
  percent: number;
  level: BudgetLevel;
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

export type HealthSource = 'manual' | 'google-fit' | 'mock' | 'apple_health' | 'apple-health';

export interface HealthDayLog {
  date: string; // YYYY-MM-DD
  weightKg?: number;
  caloriesIn?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  nutritionComplete?: boolean;
  caloriesBurned?: number;
  waterMl?: number;
  sleepHours?: number;
  steps?: number;
  restingHrBpm?: number;
  stressScore?: number; // 1-5 subjective stress
  source?: HealthSource;
  updatedAt?: number;
}

export interface HealthProfile {
  heightCm: number;
  targetWeightKg?: number;
  dailyWaterMl: number;
  dailySteps: number;
  dailySleepHours: number;
}

export type WorkoutType = 'strength' | 'cardio' | 'flexibility' | 'sport';

export interface WorkoutLog {
  id: string;
  date: string;
  name: string;
  type: WorkoutType;
  durationMin: number;
  sets?: number;
  reps?: number;
  caloriesBurned?: number;
  note?: string;
  createdAt: number;
}

export interface WellnessCheck {
  date: string;
  stressLevel: number; // 1..5
  energyLevel: number; // 1..5
  sleepHours: number;
  note?: string;
}

// ---------------------------------------------------------------------------
// Shared metadata
// ---------------------------------------------------------------------------

export const FINANCE_CATEGORIES: FinanceCategoryMeta[] = [
  { id: 'food', name: 'Food & Drink', nameVi: 'Ăn uống', color: '#F4511E', type: 'expense' },
  { id: 'transport', name: 'Transport', nameVi: 'Di chuyển', color: '#039BE5', type: 'expense' },
  { id: 'study', name: 'Study', nameVi: 'Học tập', color: '#8E24AA', type: 'expense' },
  { id: 'work', name: 'Work', nameVi: 'Công việc', color: '#3F51B5', type: 'both' },
  { id: 'health', name: 'Health', nameVi: 'Sức khỏe', color: '#33B679', type: 'expense' },
  { id: 'shopping', name: 'Shopping', nameVi: 'Mua sắm', color: '#E67C73', type: 'expense' },
  { id: 'entertainment', name: 'Entertainment', nameVi: 'Giải trí', color: '#F6BF26', type: 'expense' },
  { id: 'bills', name: 'Bills', nameVi: 'Hóa đơn', color: '#616161', type: 'expense' },
  { id: 'salary', name: 'Salary', nameVi: 'Lương', color: '#0B8043', type: 'income' },
  { id: 'other', name: 'Other', nameVi: 'Khác', color: '#7986CB', type: 'both' },
];

export const TASK_PRIORITY_META: Record<
  TaskPriority,
  { label: string; labelVi: string; color: string; badgeClass: string }
> = {
  high: {
    label: 'High',
    labelVi: 'Cao',
    color: '#D50000',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900',
  },
  medium: {
    label: 'Medium',
    labelVi: 'Trung bình',
    color: '#F4511E',
    badgeClass:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
  },
  low: {
    label: 'Low',
    labelVi: 'Thấp',
    color: '#33B679',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
  },
};

export const TASK_STATUS_META: Record<
  TaskStatus,
  { label: string; labelVi: string; color: string }
> = {
  todo: { label: 'To do', labelVi: 'Cần làm', color: '#7986CB' },
  in_progress: { label: 'In progress', labelVi: 'Đang làm', color: '#F6BF26' },
  completed: { label: 'Completed', labelVi: 'Hoàn thành', color: '#33B679' },
};

export const DEFAULT_BUDGET: BudgetSettings = {
  monthlyLimit: 15000000,
  initialBalance: 0,
  categoryLimits: {},
  currency: 'VND',
};

export const DEFAULT_HEALTH_PROFILE: HealthProfile = {
  heightCm: 0,
  targetWeightKg: undefined,
  dailyWaterMl: 2500,
  dailySteps: 8000,
  dailySleepHours: 8,
};

// ---------------------------------------------------------------------------
// CTG Fitness & Body Composition
// ---------------------------------------------------------------------------

export type Sex = 'male' | 'female';
export type Goal = 'cut' | 'maintain' | 'bulk';

export const GOAL_LABEL: Record<Goal, string> = {
  cut: 'Giảm mỡ',
  maintain: 'Duy trì',
  bulk: 'Tăng cơ',
};

export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';

export const ACTIVITY_LABEL: Record<ActivityLevel, string> = {
  sedentary: 'Ít vận động',
  light: 'Vận động nhẹ',
  moderate: 'Vận động vừa',
  active: 'Vận động nhiều',
  very_active: 'Vận động rất nhiều',
};

export const ACTIVITY_FACTOR: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export interface AwayBreakPeriod {
  enabled: boolean;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  reason?: string;
  preserveStreaks: boolean;
}

export type CompetitionMilestone =
  | { date: string; name: string; updatedAt: number }
  | { date: null; updatedAt: number };

export interface CtgProfile {
  name: string;
  email?: string;
  avatarUrl?: string;
  isGoogleLinked?: boolean;
  sex: Sex;
  age: number;
  birthYear?: number | null;
  heightCm: number;
  goal: Goal;
  activity: ActivityLevel;
  targetWeightKg: number;
  targetBodyFatPct: number;
  stepGoal: number;
  branchId?: string;
  trainerName?: string;
  trainingStartDate?: string; // YYYY-MM-DD user-configurable first training day
  competition?: CompetitionMilestone;
  awayMode?: AwayBreakPeriod;
  /** True only after the user enters or confirms their own real body biometrics. */
  biometricsCompleted?: boolean;
}

export type PhotoPose = 'front' | 'side' | 'back' | 'other';

export interface BodyCheckPhoto {
  id: string;
  date: string; // YYYY-MM-DD
  photoUrl: string; // Base64 or URL
  pose: PhotoPose;
  weightKg?: number;
  bodyFatPct?: number;
  note?: string;
  createdAt: number;
}

export interface BodyPoint {
  id: string;
  updatedAt?: number;
  date: string; // YYYY-MM-DD
  weightKg: number;
  bodyFatPct: number;
  waistCm?: number;
  chestCm?: number;
  armCm?: number;
  thighCm?: number;
  note?: string;
  photos?: string[];
  createdAt: number;
}

export type MuscleGroup =
  | 'chest'
  | 'back'
  | 'legs'
  | 'shoulders'
  | 'arms'
  | 'core'
  | 'cardio';

export const MUSCLE_LABEL: Record<MuscleGroup, string> = {
  chest: 'Ngực',
  back: 'Lưng',
  legs: 'Chân',
  shoulders: 'Vai',
  arms: 'Tay',
  core: 'Bụng',
  cardio: 'Cardio',
};

export const MUSCLE_COLOR: Record<MuscleGroup, string> = {
  chest: '#ff6025',
  back: '#2f86e8',
  legs: '#97f64f',
  shoulders: '#c084fc',
  arms: '#f0b429',
  core: '#75c6ac',
  cardio: '#e9dbcc',
};

export interface Exercise {
  id: string;
  name: string;
  muscle: MuscleGroup;
  equipment: string;
  cue: string;
  isCustom?: boolean;
}

export type RoutineSplitTemplate =
  | 'ppl'
  | 'upper_lower'
  | 'arnold'
  | 'fullbody'
  | 'bro_split'
  | 'ppl_arnold'
  | 'calisthenics'
  | 'glute_lower'
  | 'custom';

export type CtgPhaseType = 'cut' | 'bulk' | 'minicut' | 'maintain' | 'final_cut';

export interface RoadmapNutritionTarget {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface RoadmapAdjustment {
  appliedAt: number;
  measuredFrom: string;
  measuredThrough: string;
  weeklyRateKg: number;
  before: RoadmapNutritionTarget;
  after: RoadmapNutritionTarget;
}

export interface CtgRoadmapPhase {
  id: string;
  name: string; // 'Giảm mỡ', 'Tăng cơ', 'Mini-cut', 'Giảm mỡ hoàn thiện'
  phaseType: CtgPhaseType;
  startDate: string; // '12/09/2026'
  endDate: string; // '24/10/2026'
  startWeightKg: number;
  targetWeightKg: number;
  startBodyFatPct: number;
  targetBodyFatPct: number;
  startLbmKg: number;
  targetLbmKg: number;
  startFfmi: number;
  targetFfmi: number;
  targetKcal: number;
  estimatedBmrKcal?: number;
  estimatedTdeeKcal?: number;
  macros: {
    protein: number;
    carbs: number;
    fat: number;
  };
  note?: string;
  isCurrent?: boolean;
  weeks?: number;
  block?: string;
  adjustments?: RoadmapAdjustment[];
}

export interface RoadmapRevisionRef {
  roadmapId: string;
  phaseId: string;
  revision: number;
}

export interface CtgPeriodizedRoadmap {
  id: string;
  title: string;
  createdAt: number;
  updatedAt?: number;
  phases: CtgRoadmapPhase[];
  activePhaseId?: string;
  previousPhaseId?: string;
  autoAdvanceByDate?: boolean;
  autoHandledPhaseIds?: string[];
  heightCm?: number;
  initialWeightKg?: number;
  initialBodyFatPct?: number;
  trainingMonths?: number;
  targetFfmi?: number;
  targetBodyFatPct?: number;
  activityInputs?: {
    steps: number;
    trainDays: number;
    trainDurationMin: number;
    sports: { id: string; name: string; met: number; minutes: number; sessionsPerWeek: number }[];
  };
  sex?: Sex;
  totalWeeks?: number;
  totalMonths?: number;
}

export interface SavedRoadmap {
  id: string;
  title: string;
  createdAt: number;
  date: string;
  weightKg: number;
  bodyfatPct: number;
  heightCm: number;
  sex: Sex;
  goal: Goal;
  lbmKg: number;
  bfmKg: number;
  ffmi: number;
  targetWeightKg: number;
  targetBodyfatPct: number;
  targetKcal: number;
  macros: {
    protein: number;
    carbs: number;
    fat: number;
  };
  note?: string;
}

export interface Prescription {
  exerciseId: string;
  sets: number;
  reps: string;
  rpe: number;
  restSeconds: number;
  supersetId?: string;
}

export interface WorkoutWeekSlot {
  date: string;
  startTime: string;
  durationMinutes: number;
}

export interface WorkoutWeekPlacement {
  planId: string;
  slot: WorkoutWeekSlot;
}

export interface PlannedSession {
  id: string;
  weekIndex: number;
  dayIndex: number; // 0 = Monday
  title: string;
  prescriptions: Prescription[];
  dayOfWeek?: string;
  /** One-off moves keyed by the ISO date of that week's Monday. */
  weekMoves?: Record<string, string>;
  /** Confirmed times keyed by the ISO date of the week's Monday. */
  weekSlots?: Record<string, WorkoutWeekSlot>;
  createdAt?: number;
  updatedAt?: number;
}

export interface SetLog {
  id: string;
  exerciseId: string;
  setIndex: number;
  weightKg: number;
  reps: number;
  rpe?: number;
  rir?: number; // Reps In Reserve (Tracked.gg / CTG)
  setType?: 'warmup' | 'normal' | 'dropset' | 'failure';
  isPr?: boolean;
}

export interface WorkoutSession {
  id: string;
  updatedAt?: number;
  date: string;
  sessionId?: string;
  title: string;
  startedAt: number;
  finishedAt?: number;
  sets: SetLog[];
  logMode?: 'attendance' | 'detailed';
  sessionRpe?: number;
  roadmapRef?: RoadmapRevisionRef;
  note?: string;
  /** Stable client key so finishing an interrupted draft can be retried. */
  recordingKey?: string;
}

export type SportType =
  | 'running'
  | 'cycling'
  | 'swimming'
  | 'football'
  | 'badminton'
  | 'basketball'
  | 'tennis'
  | 'other';

export const SPORT_LABEL: Record<SportType, string> = {
  running: 'Chạy bộ',
  cycling: 'Đạp xe',
  swimming: 'Bơi',
  football: 'Bóng đá',
  badminton: 'Cầu lông',
  basketball: 'Bóng rổ',
  tennis: 'Tennis',
  other: 'Bộ môn khác',
};

export const SPORT_MET: Record<SportType, number> = {
  running: 9.8,
  cycling: 7.5,
  swimming: 8.0,
  football: 7.0,
  badminton: 5.5,
  basketball: 6.5,
  tennis: 7.3,
  other: 5.0,
};

export interface SportSession {
  id: string;
  date: string;
  type: SportType;
  durationMin: number;
  note?: string;
  createdAt: number;
}

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'pre_workout' | 'post_workout';

export const MEAL_LABEL: Record<MealSlot, string> = {
  breakfast: 'Bữa sáng',
  lunch: 'Bữa trưa',
  dinner: 'Bữa tối',
  snack: 'Bữa phụ',
  pre_workout: 'Trước tập (Pre-workout)',
  post_workout: 'Sau tập (Post-workout)',
};

export interface FoodItem {
  name: string;
  amount: number;
  unit: 'g' | 'ml';
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  sugar?: number;
  sodium?: number;
  potassium?: number; // mg (Cronometer)
  magnesium?: number; // mg (Cronometer)
  calcium?: number; // mg (Cronometer)
  zinc?: number; // mg (Cronometer)
  iron?: number; // mg (Cronometer)
  vitaminD?: number; // IU (Cronometer)
  vitaminC?: number; // mg (Cronometer)
  vitaminB12?: number; // mcg (Cronometer)
  omega3?: number; // g (Cronometer)
}

export interface MealLog {
  id: string;
  updatedAt?: number;
  date: string;
  slot: MealSlot;
  description: string;
  items: FoodItem[];
  createdAt: number;
  time?: string; // HH:mm timestamp for meal timing (Cronometer)
  hungerScore?: number; // 1-5 scale (Cronometer / Satiety)
  satietyScore?: number; // 1-5 scale
  notes?: string;
}

export interface MacroOverride {
  protein?: number;
  carbs?: number;
  fat?: number;
  kcal?: number;
  source?: 'roadmap' | 'manual';
}

export interface CustomRecipe {
  id: string;
  name: string;
  servings: number;
  items: FoodItem[];
  note?: string;
  createdAt: number;
}

export type DailyMacroTemplate = 'standard' | 'training' | 'rest' | 'refeed';
export type DayTypeMacroTemplate = 'training' | 'rest';
export type DailyMacroValues = Pick<DailyTargetSnapshot, 'kcal' | 'protein' | 'carbs' | 'fat'>;
export type DayTypeTargets = Partial<Record<Goal, Partial<Record<DayTypeMacroTemplate, {
  values: DailyMacroValues | null;
  updatedAt: number;
}>>>>;

export interface DailyTargetSnapshot {
  date: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  goal: Goal;
  template?: DailyMacroTemplate;
  source?: 'template' | 'roadmap' | 'manual' | 'estimate';
  roadmapRef?: RoadmapRevisionRef;
  updatedAt?: number;
}

export interface NutritionSettings {
  overrides: Partial<Record<Goal, MacroOverride>>;
  tdeeOffset: number;
  appliedTdeeKcal?: number;
  appliedTdeeAt?: string;
  appliedTdeeStartWeightKg?: number;
  customRecipes?: CustomRecipe[];
  targetSnapshots?: Record<string, DailyTargetSnapshot>;
  dayTypeTargets?: DayTypeTargets;
  hideCaloriesMode?: boolean;
}





// ==========================================
// CRONOMETER & TRACKED.GG ENHANCED TYPES
// ==========================================

export interface CronometerScores {
  electrolyteScorePct: number;
  recoveryScorePct: number;
  vitalityScorePct: number;
  overallNutritionScorePct: number;
  potassiumMg: number;
  potassiumTargetMg: number;
  magnesiumMg: number;
  magnesiumTargetMg: number;
  calciumMg: number;
  calciumTargetMg: number;
  zincMg: number;
  zincTargetMg: number;
  ironMg: number;
  ironTargetMg: number;
  vitaminDIu: number;
  vitaminDTargetIu: number;
  vitaminCMg: number;
  vitaminCTargetMg: number;
  vitaminB12Mcg: number;
  vitaminB12TargetMcg: number;
  omega3Grams: number;
  omega3TargetGrams: number;
}

export interface MuscleVolumeLandmark {
  muscle: MuscleGroup;
  muscleLabel: string;
  currentSets: number;
  mevSets: number; // Minimum Effective Volume
  mavSets: number; // Maximum Adaptive Volume
  mrvSets: number; // Maximum Recoverable Volume
  status: 'below_mev' | 'optimal_mav' | 'near_mrv' | 'exceeded_mrv';
  statusLabel: string;
  percentageOfMav: number;
}

export interface ProgressiveOverloadComparison {
  exerciseId: string;
  exerciseName: string;
  hasPreviousData: boolean;
  previousBest?: {
    date: string;
    weightKg: number;
    reps: number;
    oneRmKg: number;
  };
  currentBest?: {
    weightKg: number;
    reps: number;
    oneRmKg: number;
  };
  weightDeltaKg: number;
  repsDelta: number;
  oneRmDeltaKg: number;
  isNewPr: boolean;
  status: 'improved' | 'maintained' | 'regressed' | 'first_time';
  headline: string;
  badgeText: string;
}

export interface WeeklyCheckinRecord {
  id: string;
  weekStart: string; // YYYY-MM-DD
  weekEnd: string; // YYYY-MM-DD
  createdAt: number;
  avgWeightKg: number | null;
  avgBodyFatPct: number | null;
  plannedWorkoutsCount: number;
  completedWorkoutsCount: number;
  trainingAdherencePct: number;
  macroAdherencePct: number;
  proteinAdherencePct: number;
  energyScore?: number; // 1-5
  adherenceNote?: string;
  coachFeedback: string;
  photoIds?: string[];
}
