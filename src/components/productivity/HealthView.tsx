import { CalendarEvent } from '../../types/calendar';
import React, { useMemo, useState, useEffect, lazy, Suspense } from 'react';
import {
  HeartPulse,
  Footprints,
  Droplets,
  Moon,
  Flame,
  Scale,
  Dumbbell,
  Plus,
  Trash2,
  CheckCircle2,
  Info,
  X,
  Activity,
  Utensils,
  User,
  Compass,
  Sparkles,
  Zap,
  TrendingDown,
  TrendingUp,
  ChevronRight,
  ChevronLeft,
  AlertTriangle,
  Calendar,
} from 'lucide-react';
import {
  BodyCheckPhoto,
  BodyPoint,
  CtgPeriodizedRoadmap,
  CtgProfile,
  CtgRoadmapPhase,
  Exercise,
  Goal,
  HealthDayLog,
  HealthProfile,
  HealthSource,
  MealLog,
  NutritionSettings,
  PlannedSession,
  WorkoutWeekPlacement,
  RoutineSplitTemplate,
  SavedRoadmap,
  SportSession,
  WorkoutLog,
  WorkoutSession,
  WorkoutType,
} from '../../types/productivity';
import {
  DEFAULT_NUTRITION_SETTINGS,
  SEED_BODY_POINTS,
  SEED_CTG_PROFILE,
  SEED_MEALS,
  SEED_PLANNED_SESSIONS,
  SEED_SPORTS,
  SEED_WORKOUT_SESSIONS,
} from '../../data/productivitySeed';
import { LineChart, ProgressBar, StackedBar } from '../charts/SimpleCharts';
import {
  bmi,
  bmiLabel,
  healthAverages,
  macroCalories,
  macroPercentages,
  weightTrend,
  workoutMinutesThisWeek,
} from '../../utils/productivityUtils';
import {
  calculateDailyHealthScore,
  calculateDailyEnergyBalance,
  calculateWeightWindowStats,
  generateHealthFixNextActions,
  tdee,
  parseVnDate,
  resolveAutoPhaseTransition,
  calculatePhaseJourneyHeatmap,
  buildJourneyCalendarPeriod,
  calculateWeeklyCorrelationSeries,
  addDays,
  startOfWeek,
} from '../../utils/fitnessMetrics';
import { baseDailyMacroTargets, dailyMacroIntake, isUsableDailyTarget, latestMeasuredWeight } from '../../utils/dailyMacroTargets';
import { plannedWorkoutDates } from '../../utils/workoutTracking';
import { formatDateString } from '../../utils/calendarUtils';
import { notifyInfo } from '../../utils/notify';

const InBodyTab = lazy(() => import('./fitness/InBodyTab').then((m) => ({ default: m.InBodyTab })));
const TrainingTab = lazy(() => import('./fitness/TrainingTab').then((m) => ({ default: m.TrainingTab })));
const NutritionTab = lazy(() => import('./fitness/NutritionTab').then((m) => ({ default: m.NutritionTab })));
const ProfileTab = lazy(() => import('./fitness/ProfileTab').then((m) => ({ default: m.ProfileTab })));
const RoadmapTab = lazy(() => import('./fitness/RoadmapTab').then((m) => ({ default: m.RoadmapTab })));
const HealthProgressTab = lazy(() => import('./fitness/HealthProgressTab').then((m) => ({ default: m.HealthProgressTab })));

const SubTabFallback: React.FC = () => (
  <div className="flex items-center justify-center py-16 text-xs font-mono text-zinc-400">
    Đang tải phân hệ Thể hình...
  </div>
);

export interface HealthViewProps {
  healthLogs: HealthDayLog[];
  healthProfile: HealthProfile;
  workouts: WorkoutLog[];
  lang: 'vi' | 'en';
  onUpsertHealthLog: (log: HealthDayLog) => void;
  onUpdateHealthProfile: (patch: Partial<HealthProfile>) => void;
  onAddWorkout: (w: Omit<WorkoutLog, 'id' | 'createdAt'>) => void;
  onDeleteWorkout: (id: string) => void;
  // Google Account integration
  currentUser?: { displayName?: string | null; email?: string | null; photoURL?: string | null } | null;
  onGoogleSignIn?: () => Promise<void>;
  // CTG Fitness additions
  ctgProfile?: CtgProfile;
  onUpdateCtgProfile?: (patch: Partial<CtgProfile>) => void;
  bodyPoints?: BodyPoint[];
  onAddBodyPoint?: (point: Omit<BodyPoint, 'id' | 'createdAt'>) => BodyPoint;
  onUpdateBodyPoint?: (id: string, patch: Partial<BodyPoint>) => void;
  onDeleteBodyPoint?: (id: string) => void;
  bodyPhotos?: BodyCheckPhoto[];
  onAddBodyPhoto?: (photo: Omit<BodyCheckPhoto, 'id' | 'createdAt'>) => BodyCheckPhoto;
  onDeleteBodyPhoto?: (id: string) => void;
  weeklyCheckins?: import('../../types/productivity').WeeklyCheckinRecord[];
  onAddWeeklyCheckin?: (checkin: Omit<import('../../types/productivity').WeeklyCheckinRecord, 'id' | 'createdAt'>) => import('../../types/productivity').WeeklyCheckinRecord;
  onDeleteWeeklyCheckin?: (id: string) => void;
  savedRoadmaps?: SavedRoadmap[];
  onAddSavedRoadmap?: (roadmap: Omit<SavedRoadmap, 'id' | 'createdAt'>) => SavedRoadmap;
  onDeleteSavedRoadmap?: (id: string) => void;
  ctgPeriodizedRoadmap?: CtgPeriodizedRoadmap | null;
  savedCtgRoadmaps?: CtgPeriodizedRoadmap[];
  onUpdateCtgPeriodizedRoadmap?: (roadmap: CtgPeriodizedRoadmap | null) => void;
  onSetActiveRoadmapPhase?: (phaseId: string) => void;
  onSaveCtgRoadmap?: (roadmap: CtgPeriodizedRoadmap) => void;
  onDeleteCtgRoadmap?: (roadmapId: string) => void;
  onSwitchCtgRoadmap?: (roadmapId: string) => void;
  onDeleteCurrentCtgRoadmap?: () => void;
  customExercises?: Exercise[];
  onAddCustomExercise?: (exercise: Omit<Exercise, 'id'>) => Exercise;
  onDeleteCustomExercise?: (id: string) => void;
  onApplySplitTemplate?: (template: RoutineSplitTemplate) => void;
  plannedSessions?: PlannedSession[];
  onAddPlannedSession?: (session: PlannedSession) => void;
  onUpdatePlannedSession?: (session: PlannedSession) => void;
  onUpdateWorkoutWeek?: (weekStart: string, placements: WorkoutWeekPlacement[]) => void;
  onDeletePlannedSession?: (id: string) => void;
  onClearAllPlannedSessions?: () => void;
  workoutSessions?: WorkoutSession[];
  onLogWorkoutSession?: (w: Omit<WorkoutSession, 'id'>) => WorkoutSession;
  onUpdateWorkoutSession?: (session: WorkoutSession) => Promise<boolean>;
  onDeleteWorkoutSession?: (id: string) => void;
  sportSessions?: SportSession[];
  onAddSportSession?: (s: Omit<SportSession, 'id' | 'createdAt'>) => SportSession;
  onDeleteSportSession?: (id: string) => void;
  meals?: MealLog[];
  onAddMealLog?: (m: Omit<MealLog, 'id' | 'createdAt'>) => MealLog;
  onUpdateMealLog?: (id: string, patch: Partial<MealLog>) => void;
  onDeleteMealLog?: (id: string) => void;
  nutritionSettings?: NutritionSettings;
  onUpdateNutritionSettings?: (patch: Partial<NutritionSettings>) => void;
  events?: CalendarEvent[];
  workoutSchedulingEvents?: CalendarEvent[];
  onBatchScheduleToCalendar?: (newEvents: CalendarEvent[]) => Promise<void> | void;
  onScheduleSessionToCalendar?: (title: string, date: string, color: string) => void;
  onClearWorkoutEventsFromCalendar?: () => Promise<number> | number | void;
}

type SubTab = 'overview' | 'progress' | 'roadmap' | 'inbody' | 'training' | 'nutrition' | 'profile';

const WORKOUT_TYPES: { id: WorkoutType; labelVi: string; labelEn: string; color: string }[] = [
  { id: 'strength', labelVi: 'Sức mạnh', labelEn: 'Strength', color: '#3F51B5' },
  { id: 'cardio', labelVi: 'Cardio', labelEn: 'Cardio', color: '#F4511E' },
  { id: 'flexibility', labelVi: 'Dẻo dai', labelEn: 'Flexibility', color: '#33B679' },
  { id: 'sport', labelVi: 'Thể thao', labelEn: 'Sport', color: '#8E24AA' },
];

const emptyLog = (date: string): HealthDayLog => ({ date, source: 'manual' });

export const HealthView: React.FC<HealthViewProps> = ({
  healthLogs,
  healthProfile,
  workouts,
  lang,
  onUpsertHealthLog,
  onUpdateHealthProfile,
  onAddWorkout,
  onDeleteWorkout,
  currentUser,
  onGoogleSignIn,
  ctgProfile = SEED_CTG_PROFILE,
  onUpdateCtgProfile = () => {},
  bodyPoints = SEED_BODY_POINTS,
  onAddBodyPoint = (p) => ({ ...p, id: 'tmp', createdAt: Date.now() }),
  onUpdateBodyPoint = () => {},
  onDeleteBodyPoint = () => {},
  bodyPhotos = [],
  onAddBodyPhoto = (p) => ({ ...p, id: 'tmp', createdAt: Date.now() }),
  onDeleteBodyPhoto = () => {},
  weeklyCheckins = [],
  onAddWeeklyCheckin,
  onDeleteWeeklyCheckin,
  savedRoadmaps = [],
  onAddSavedRoadmap = (r) => ({ ...r, id: 'tmp', createdAt: Date.now() }),
  onDeleteSavedRoadmap = () => {},
  ctgPeriodizedRoadmap,
  savedCtgRoadmaps = [],
  onUpdateCtgPeriodizedRoadmap,
  onSetActiveRoadmapPhase,
  onSaveCtgRoadmap,
  onDeleteCtgRoadmap,
  onSwitchCtgRoadmap,
  onDeleteCurrentCtgRoadmap,
  customExercises = [],
  onAddCustomExercise = (e) => ({ ...e, id: 'tmp', isCustom: true }),
  onDeleteCustomExercise = () => {},
  onApplySplitTemplate = () => {},
  plannedSessions = SEED_PLANNED_SESSIONS,
  onAddPlannedSession = () => {},
  onUpdatePlannedSession = () => {},
  onUpdateWorkoutWeek,
  onDeletePlannedSession = () => {},
  onClearAllPlannedSessions = () => {},
  workoutSessions = SEED_WORKOUT_SESSIONS,
  onLogWorkoutSession = (w) => ({ ...w, id: 'tmp' }),
  onUpdateWorkoutSession,
  onDeleteWorkoutSession = () => {},
  sportSessions = SEED_SPORTS,
  onAddSportSession = (s) => ({ ...s, id: 'tmp', createdAt: Date.now() }),
  onDeleteSportSession = () => {},
  meals = SEED_MEALS,
  onAddMealLog = (m) => ({ ...m, id: 'tmp', createdAt: Date.now() }),
  onUpdateMealLog = () => {},
  onDeleteMealLog = () => {},
  nutritionSettings = DEFAULT_NUTRITION_SETTINGS,
  onUpdateNutritionSettings = () => {},
  events = [],
  workoutSchedulingEvents,
  onBatchScheduleToCalendar,
  onScheduleSessionToCalendar,
  onClearWorkoutEventsFromCalendar,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<SubTab>(() => {
    const saved = localStorage.getItem('vortex_health_subtab');
    if (saved && ['overview', 'progress', 'roadmap', 'inbody', 'training', 'nutrition', 'profile'].includes(saved)) {
      return saved as SubTab;
    }
    return 'overview';
  });
  useEffect(() => {
    const openTraining = () => setActiveSubTab('training');
    window.addEventListener('zenox-show-training', openTraining);
    return () => window.removeEventListener('zenox-show-training', openTraining);
  }, []);
  const today = formatDateString(new Date());
  const todayLog = useMemo(
    () => healthLogs.find((l) => l.date === today) || emptyLog(today),
    [healthLogs, today]
  );

  const todayPlannedSession = useMemo(() => plannedWorkoutDates(plannedSessions || [], startOfWeek(today), addDays)
    .find((item) => item.date === today)?.session, [plannedSessions, today]);

  const [selectedDate, setSelectedDate] = useState(today);
  const [historyEntry, setHistoryEntry] = useState<{ date?: string }>();
  useEffect(() => {
    if (activeSubTab !== 'training') setHistoryEntry(undefined);
  }, [activeSubTab]);
  const selectedLog = useMemo(
    () => healthLogs.find((l) => l.date === selectedDate) || emptyLog(selectedDate),
    [healthLogs, selectedDate]
  );

  const [showWorkoutForm, setShowWorkoutForm] = useState(false);

  // Real Biometrics Setup Gate state (rendered when user skipped initial onboarding)
  const [setupSex, setSetupSex] = useState<'male' | 'female'>(ctgProfile.sex || 'male');
  const [setupAge, setSetupAge] = useState<string>(ctgProfile.age > 0 ? String(ctgProfile.age) : '');
  const [setupHeight, setSetupHeight] = useState<string>(
    ctgProfile.heightCm > 0 ? String(ctgProfile.heightCm) : healthProfile.heightCm > 0 ? String(healthProfile.heightCm) : ''
  );
  const [setupWeight, setSetupWeight] = useState<string>('');
  const [setupGoal, setSetupGoal] = useState<'cut' | 'maintain' | 'bulk'>(ctgProfile.goal || 'maintain');
  const [setupTargetWeight, setSetupTargetWeight] = useState<string>('');
  const [setupErr, setSetupErr] = useState<string | null>(null);

  const intake = useMemo(() => dailyMacroIntake(meals, selectedDate, selectedLog), [meals, selectedDate, selectedLog]);

  // Merge manual log with auto meal totals if manual is unpopulated
  const effectiveLog = useMemo((): HealthDayLog => ({
    ...selectedLog,
    caloriesIn: intake.kcal,
    protein: intake.protein,
    carbs: intake.carbs,
    fat: intake.fat,
  }), [selectedLog, intake]);

  // --- Workout form state
  const [woName, setWoName] = useState('');
  const [woType, setWoType] = useState<WorkoutType>('strength');
  const [woDuration, setWoDuration] = useState('45');
  const [woSets, setWoSets] = useState('');
  const [woReps, setWoReps] = useState('');
  const [woCalories, setWoCalories] = useState('');

  const averages = useMemo(() => healthAverages(healthLogs, 7), [healthLogs]);
  const trend = useMemo(() => weightTrend(healthLogs, 30), [healthLogs]);
  const weeklyWorkoutMinutes = useMemo(() => workoutMinutesThisWeek(workouts), [workouts]);

  const currentBmi = bmi(effectiveLog.weightKg || 0, healthProfile.heightCm);
  const macros = macroPercentages(effectiveLog.protein || 0, effectiveLog.carbs || 0, effectiveLog.fat || 0);
  const macroTotal = macroCalories(effectiveLog.protein || 0, effectiveLog.carbs || 0, effectiveLog.fat || 0);

  const ctgActivePhase = useMemo(() => {
    if (!ctgPeriodizedRoadmap?.phases?.length) return null;
    const currentId = ctgPeriodizedRoadmap.activePhaseId;
    if (currentId && currentId !== 'none') {
      const p = ctgPeriodizedRoadmap.phases.find((item) => item.id === currentId);
      if (p) return p;
    }
    return ctgPeriodizedRoadmap.phases.find((p) => p.isCurrent) || ctgPeriodizedRoadmap.phases[0] || null;
  }, [ctgPeriodizedRoadmap]);

  // Auto-advance roadmap phase silently when scheduled startDate arrives (no confirmation prompt)
  useEffect(() => {
    if (!ctgPeriodizedRoadmap || !onUpdateCtgPeriodizedRoadmap) return;
    const todayStr = formatDateString(new Date());
    const duePhase = resolveAutoPhaseTransition(ctgPeriodizedRoadmap, todayStr);
    if (!duePhase) return;

    const prevId = ctgPeriodizedRoadmap.activePhaseId;
    const nextHandled = Array.from(
      new Set([...(ctgPeriodizedRoadmap.autoHandledPhaseIds || []), duePhase.id])
    );
    const updatedPhases = ctgPeriodizedRoadmap.phases.map((p) => ({
      ...p,
      isCurrent: p.id === duePhase.id,
    }));

    onUpdateCtgPeriodizedRoadmap({
      ...ctgPeriodizedRoadmap,
      activePhaseId: duePhase.id,
      previousPhaseId:
        prevId && prevId !== duePhase.id ? prevId : ctgPeriodizedRoadmap.previousPhaseId,
      autoHandledPhaseIds: nextHandled,
      phases: updatedPhases,
    });

    const mappedGoal =
      duePhase.phaseType === 'bulk'
        ? 'bulk'
        : duePhase.phaseType === 'maintain'
        ? 'maintain'
        : 'cut';
    if (onUpdateNutritionSettings) {
      onUpdateNutritionSettings({
        overrides: {
          ...(nutritionSettings?.overrides || {}),
          [mappedGoal]: {
            source: 'roadmap',
            kcal: duePhase.targetKcal,
            protein: duePhase.macros.protein,
            carbs: duePhase.macros.carbs,
            fat: duePhase.macros.fat,
          },
        },
        appliedTdeeKcal: undefined,
        appliedTdeeAt: undefined,
        appliedTdeeStartWeightKg: undefined,
      });
    }
    if (onUpdateCtgProfile) {
      onUpdateCtgProfile({ goal: mappedGoal });
    }

    notifyInfo(
      'Tự động chuyển giai đoạn theo lịch',
      `Đã đến ngày ${duePhase.startDate} — hệ thống tự chuyển sang "${duePhase.name}" (${duePhase.targetKcal.toLocaleString('vi-VN')} kcal).`,
      { category: 'fitness', targetView: 'health' }
    );
  }, [ctgPeriodizedRoadmap, onUpdateCtgPeriodizedRoadmap, onUpdateNutritionSettings, onUpdateCtgProfile, nutritionSettings?.overrides]);

  const activePhaseDaysElapsed = useMemo(() => {
    if (!ctgActivePhase?.startDate) return 0;
    const start = parseVnDate(ctgActivePhase.startDate);
    const startMs = start.getTime();
    if (!Number.isFinite(startMs)) return 0;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    start.setHours(0, 0, 0, 0);
    const diffDays = Math.round((now.getTime() - start.getTime()) / 86_400_000);
    return Math.max(0, Number.isFinite(diffDays) ? diffDays : 0);
  }, [ctgActivePhase]);

  const activePhaseDaysRemaining = useMemo(() => {
    if (!ctgActivePhase?.endDate) return 0;
    const end = parseVnDate(ctgActivePhase.endDate);
    const endMs = end.getTime();
    if (!Number.isFinite(endMs)) return 0;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    end.setHours(0, 0, 0, 0);
    const diffDays = Math.round((end.getTime() - now.getTime()) / 86_400_000);
    return Math.max(0, Number.isFinite(diffDays) ? diffDays : 0);
  }, [ctgActivePhase]);

  // Macro Ring geometry
  const pCal = (effectiveLog.protein || 0) * 4;
  const cCal = (effectiveLog.carbs || 0) * 4;
  const fCal = (effectiveLog.fat || 0) * 9;
  const sumCal = pCal + cCal + fCal || 1;
  const ringCircumference = 2 * Math.PI * 34; // ~213.6
  const pLen = (pCal / sumCal) * ringCircumference;
  const cLen = (cCal / sumCal) * ringCircumference;
  const fLen = (fCal / sumCal) * ringCircumference;

  // Energy balance calculation (TDEE + workout burn vs calories in)
  const currentWeight = useMemo(() => latestMeasuredWeight(bodyPoints, healthLogs), [bodyPoints, healthLogs])
    || ctgProfile.targetWeightKg || 65;
  const effectiveWeight = effectiveLog.weightKg || currentWeight;
  const estimatedTdee = tdee(ctgProfile, effectiveWeight);
  const totalBurned = estimatedTdee + (effectiveLog.caloriesBurned || 0);
  const currentIn = effectiveLog.caloriesIn || 0;
  const netEnergy = currentIn > 0 ? currentIn - totalBurned : null;

  const activePhaseGoal: Goal = ctgActivePhase
    ? ctgActivePhase.phaseType === 'bulk'
      ? 'bulk'
      : ctgActivePhase.phaseType === 'maintain'
      ? 'maintain'
      : 'cut'
    : ctgProfile.goal;
  const savedTarget = nutritionSettings.targetSnapshots?.[selectedDate];
  const targets = savedTarget && isUsableDailyTarget(savedTarget) ? savedTarget
    : baseDailyMacroTargets(tdee(ctgProfile, currentWeight), currentWeight, activePhaseGoal, nutritionSettings, ctgActivePhase);
  const targetCalories = targets.kcal;
  const targetProteinG = targets.protein;
  const healthScore = useMemo(() => calculateDailyHealthScore(
    effectiveLog, healthProfile.dailySteps || 8000, healthProfile.dailyWaterMl || 2500, targetCalories, targetProteinG,
  ), [effectiveLog, healthProfile, targetCalories, targetProteinG]);

  const dailyEnergyBalance = useMemo(
    () =>
      calculateDailyEnergyBalance({
        date: selectedDate,
        weightKg: effectiveWeight,
        bodyFatPct: ctgProfile.targetBodyFatPct || 15,
        meals: meals || [],
        workoutSessions: workoutSessions || [],
        sportSessions: sportSessions || [],
        healthLogs: healthLogs || [],
        targetKcal: targetCalories,
      }),
    [selectedDate, effectiveWeight, ctgProfile.targetBodyFatPct, meals, workoutSessions, sportSessions, healthLogs, ctgActivePhase, targetCalories]
  );

  const weightWindowStats = useMemo(
    () => calculateWeightWindowStats(bodyPoints || [], healthLogs || [], effectiveWeight, selectedDate),
    [bodyPoints, healthLogs, effectiveWeight, selectedDate]
  );

  const weeklyCorrelation = useMemo(
    () =>
      calculateWeeklyCorrelationSeries({
        todayDateStr: selectedDate,
        weeksCount: 4,
        bodyPoints: bodyPoints || [],
        meals: meals || [],
        workoutSessions: workoutSessions || [],
        sportSessions: sportSessions || [],
      }),
    [selectedDate, bodyPoints, meals, workoutSessions, sportSessions]
  );

  const fixNextActions = useMemo(
    () =>
      generateHealthFixNextActions({
        todayStr: selectedDate,
        dayMeals: (meals || []).filter((m) => m.date === selectedDate),
        targetProteinG: targetProteinG,
        targetKcal: targetCalories,
        plannedSessions: plannedSessions || [],
        customExercises,
        bodyPoints: bodyPoints || [],
        calendarEvents: events || [],
        awayMode: ctgProfile.awayMode,
      }),
    [selectedDate, meals, targetProteinG, ctgActivePhase, targetCalories, plannedSessions, customExercises, bodyPoints, events, ctgProfile.awayMode]
  );

  const [hoveredJourneyDay, setHoveredJourneyDay] = useState<string | null>(null);
  const [journeyViewMode, setJourneyViewMode] = useState<'journey' | 'month' | 'week'>('journey');
  const [journeyCursorDate, setJourneyCursorDate] = useState<string>(() => formatDateString(new Date()));
  const journeyHeatmap = useMemo(
    () =>
      calculatePhaseJourneyHeatmap({
        trainingStartDate: ctgProfile.trainingStartDate,
        activePhase: ctgActivePhase,
        workoutSessions,
        sportSessions,
        meals,
        bodyPoints,
        healthLogs,
        awayMode: ctgProfile.awayMode,
        todayDateStr: formatDateString(new Date()),
        weeksCount: 12,
      }),
    [
      ctgProfile.trainingStartDate,
      ctgProfile.awayMode,
      ctgActivePhase,
      workoutSessions,
      sportSessions,
      meals,
      bodyPoints,
      healthLogs,
    ]
  );
  const journeyPeriodGrid = useMemo(() => {
    if (journeyViewMode === 'journey') return null;
    return buildJourneyCalendarPeriod({
      mode: journeyViewMode,
      cursorDateStr: journeyCursorDate,
      journeyStartDateStr: journeyHeatmap.startDate,
      todayDateStr: journeyHeatmap.todayDate,
      workoutSessions,
      sportSessions,
      meals,
      bodyPoints,
      healthLogs,
      awayMode: ctgProfile.awayMode,
    });
  }, [
    journeyViewMode,
    journeyCursorDate,
    journeyHeatmap.startDate,
    journeyHeatmap.todayDate,
    workoutSessions,
    sportSessions,
    meals,
    bodyPoints,
    healthLogs,
    ctgProfile.awayMode,
  ]);
  const [startDateDraft, setStartDateDraft] = useState<string>(journeyHeatmap.startDate);
  useEffect(() => {
    setStartDateDraft(journeyHeatmap.startDate);
  }, [journeyHeatmap.startDate]);
  const hoveredJourneyCell = useMemo(() => {
    const targetDate = hoveredJourneyDay || journeyHeatmap.todayDate;
    if (journeyPeriodGrid) {
      const fromPeriod = journeyPeriodGrid.cells.find((c) => c.date === targetDate);
      if (fromPeriod) return fromPeriod;
    }
    for (const wk of journeyHeatmap.journeyWeeks) {
      const found = wk.find((c) => c.date === targetDate);
      if (found) return found;
    }
    for (const wk of journeyHeatmap.weeks) {
      const found = wk.find((c) => c.date === targetDate);
      if (found) return found;
    }
    return null;
  }, [hoveredJourneyDay, journeyHeatmap, journeyPeriodGrid]);
  const targetFatG = targets.fat;
  const targetCarbsG = targets.carbs;

  const patchLog = (patch: Partial<HealthDayLog>) => {
    onUpsertHealthLog({ ...selectedLog, ...patch, date: selectedDate, source: 'manual' });
  };

  const numericInput = (
    key: keyof HealthDayLog,
    label: string,
    unit: string,
    step: number = 1,
    placeholder?: string
  ) => {
    const raw = selectedLog[key] as number | undefined;
    return (
      <label className="block">
        <span className="text-[10px] font-semibold  text-gray-400">{label}</span>
        <div className="mt-1 flex items-center gap-1.5">
          <input
            type="number"
            min={0}
            step={step}
            value={raw === undefined || raw === null ? '' : raw}
            placeholder={placeholder}
            onChange={(e) => {
              const v = e.target.value === '' ? undefined : Number(e.target.value);
              patchLog({ [key]: v } as Partial<HealthDayLog>);
            }}
            className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 font-semibold"
          />
          <span className="text-[10px] text-gray-400 shrink-0 w-8">{unit}</span>
        </div>
      </label>
    );
  };

  const handleSubmitWorkout = (e: React.FormEvent) => {
    e.preventDefault();
    if (!woName.trim()) return;
    onAddWorkout({
      date: selectedDate,
      name: woName.trim(),
      type: woType,
      durationMin: Number(woDuration) || 0,
      sets: woSets ? Number(woSets) : undefined,
      reps: woReps ? Number(woReps) : undefined,
      caloriesBurned: woCalories ? Number(woCalories) : undefined,
    });
    setWoName('');
    setWoDuration('45');
    setWoSets('');
    setWoReps('');
    setWoCalories('');
    setShowWorkoutForm(false);
  };

  const metricCards = [
    {
      label: lang === 'vi' ? 'Số bước chân' : 'Steps',
      value: (selectedLog.steps || 0).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US'),
      hint: `/ ${healthProfile.dailySteps.toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US')}`,
      percent: healthProfile.dailySteps > 0 ? Math.round(((selectedLog.steps || 0) / healthProfile.dailySteps) * 100) : 0,
      icon: Footprints,
      color: '#039BE5',
      cls: 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40',
    },
    {
      label: lang === 'vi' ? 'Nước uống' : 'Water',
      value: `${selectedLog.waterMl || 0}`,
      hint: `ml / ${healthProfile.dailyWaterMl} ml`,
      percent:
        healthProfile.dailyWaterMl > 0 ? Math.round(((selectedLog.waterMl || 0) / healthProfile.dailyWaterMl) * 100) : 0,
      icon: Droplets,
      color: '#29B6F6',
      cls: 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40',
    },
    {
      label: lang === 'vi' ? 'Giấc ngủ' : 'Sleep',
      value: `${selectedLog.sleepHours || 0}`,
      hint: `h / ${healthProfile.dailySleepHours} h`,
      percent:
        healthProfile.dailySleepHours > 0
          ? Math.round(((selectedLog.sleepHours || 0) / healthProfile.dailySleepHours) * 100)
          : 0,
      icon: Moon,
      color: '#7986CB',
      cls: 'text-rose-500 dark:text-rose-400 bg-rose-950/30 dark:bg-rose-950/40',
    },
    {
      label: lang === 'vi' ? 'Calo tiêu thụ' : 'Calories burned',
      value: `${selectedLog.caloriesBurned || 0}`,
      hint: lang === 'vi' ? 'kcal hôm nay' : 'kcal today',
      percent: 0,
      icon: Flame,
      color: '#F4511E',
      cls: 'text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/40',
    },
  ];

  const recentWorkouts = useMemo(
    () => [...workouts].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).slice(0, 8),
    [workouts]
  );

  const needsBiometricSetup =
    !ctgProfile.biometricsCompleted &&
    (bodyPoints || []).length === 0 &&
    (!ctgProfile.heightCm || ctgProfile.heightCm <= 0);

  if (needsBiometricSetup) {
    const handleCompleteBiometrics = (e: React.FormEvent) => {
      e.preventDefault();
      setSetupErr(null);
      const age = Number(setupAge);
      const heightCm = Number(setupHeight);
      const weightKg = Number(setupWeight);
      const targetWeight = setupTargetWeight ? Number(setupTargetWeight) : weightKg;

      if (!Number.isFinite(age) || age < 10 || age > 100) {
        setSetupErr(lang === 'vi' ? 'Tuổi hợp lệ từ 10 đến 100.' : 'Age must be between 10 and 100.');
        return;
      }
      if (!Number.isFinite(heightCm) || heightCm < 100 || heightCm > 250) {
        setSetupErr(lang === 'vi' ? 'Chiều cao hợp lệ từ 100 đến 250 cm.' : 'Height must be between 100 and 250 cm.');
        return;
      }
      if (!Number.isFinite(weightKg) || weightKg < 25 || weightKg > 300) {
        setSetupErr(lang === 'vi' ? 'Cân nặng hợp lệ từ 25 đến 300 kg.' : 'Weight must be between 25 and 300 kg.');
        return;
      }

      onUpdateCtgProfile({
        sex: setupSex,
        age: Math.round(age),
        heightCm: Math.round(heightCm * 10) / 10,
        goal: setupGoal,
        targetWeightKg: Math.round(targetWeight * 10) / 10,
        targetBodyFatPct: setupSex === 'male' ? 15 : 22,
        biometricsCompleted: true,
      });
      onUpdateHealthProfile({
        heightCm: Math.round(heightCm * 10) / 10,
        targetWeightKg: Math.round(targetWeight * 10) / 10,
      });
      onAddBodyPoint({
        date: today,
        weightKg: Math.round(weightKg * 10) / 10,
        bodyFatPct: 0,
        note: lang === 'vi' ? 'Chỉ số khởi tạo thực tế' : 'Initial real biometrics',
      });
    };

    return (
      <div className="flex-1 flex items-center justify-center w-full min-w-0 overflow-y-auto overflow-x-hidden p-4 sm:p-6">
        <div className="w-full max-w-md bg-white dark:bg-[#0b0306] border border-slate-200 dark:border-white/10 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
              <HeartPulse className="w-6 h-6 text-rose-500" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                {lang === 'vi' ? 'Nhập chỉ số cơ thể thực tế' : 'Enter Your Real Biometrics'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'vi'
                  ? 'ZENOX không tự điền số liệu giả. Hoàn tất thông tin để mở khóa phân hệ Sức khỏe & Dinh dưỡng.'
                  : 'ZENOX never uses placeholder biometrics. Enter your measurements to unlock Health & Nutrition.'}
              </p>
            </div>
          </div>

          {setupErr && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500 dark:text-rose-300">
              {setupErr}
            </div>
          )}

          <form onSubmit={handleCompleteBiometrics} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {lang === 'vi' ? 'Giới tính' : 'Sex'}
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/10">
                  {(['male', 'female'] as const).map((sexVal) => (
                    <button
                      key={sexVal}
                      type="button"
                      onClick={() => setSetupSex(sexVal)}
                      className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                        setupSex === sexVal
                          ? 'bg-rose-600 text-white'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {sexVal === 'male' ? (lang === 'vi' ? 'Nam' : 'Male') : (lang === 'vi' ? 'Nữ' : 'Female')}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {lang === 'vi' ? 'Tuổi' : 'Age'} *
                </label>
                <input
                  type="number"
                  min={10}
                  max={100}
                  required
                  value={setupAge}
                  onChange={(e) => setSetupAge(e.target.value)}
                  placeholder="22"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] text-slate-900 dark:text-white text-base sm:text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {lang === 'vi' ? 'Chiều cao (cm)' : 'Height (cm)'} *
                </label>
                <input
                  type="number"
                  min={100}
                  max={250}
                  step="0.5"
                  required
                  value={setupHeight}
                  onChange={(e) => setSetupHeight(e.target.value)}
                  placeholder="170"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] text-slate-900 dark:text-white text-base sm:text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {lang === 'vi' ? 'Cân nặng (kg)' : 'Weight (kg)'} *
                </label>
                <input
                  type="number"
                  min={25}
                  max={300}
                  step="0.1"
                  required
                  value={setupWeight}
                  onChange={(e) => setSetupWeight(e.target.value)}
                  placeholder="65"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] text-slate-900 dark:text-white text-base sm:text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {lang === 'vi' ? 'Mục tiêu' : 'Goal'}
                </label>
                <select
                  value={setupGoal}
                  onChange={(e) => setSetupGoal(e.target.value as 'cut' | 'maintain' | 'bulk')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-zinc-900 text-slate-900 dark:text-white text-base sm:text-xs"
                >
                  <option value="cut">{lang === 'vi' ? 'Giảm mỡ' : 'Fat Loss'}</option>
                  <option value="maintain">{lang === 'vi' ? 'Duy trì' : 'Maintain'}</option>
                  <option value="bulk">{lang === 'vi' ? 'Tăng cơ' : 'Muscle Gain'}</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {lang === 'vi' ? 'Mục tiêu (kg)' : 'Target (kg)'}
                </label>
                <input
                  type="number"
                  min={25}
                  max={300}
                  step="0.1"
                  value={setupTargetWeight}
                  onChange={(e) => setSetupTargetWeight(e.target.value)}
                  placeholder={setupWeight || '65'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] text-slate-900 dark:text-white text-base sm:text-xs font-mono"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-bold shadow-lg shadow-rose-600/25 transition-all cursor-pointer"
            >
              {lang === 'vi' ? 'Lưu chỉ số & Mở phân hệ Sức khỏe' : 'Save Biometrics & Unlock Health'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col w-full min-w-0 lg:h-full lg:overflow-y-auto lg:overflow-x-hidden bg-slate-50 dark:bg-transparent p-0 sm:p-5 lg:p-8 select-none">
      {/* ZENOX Brand Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4 mb-3 sm:mb-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-extrabold text-xl sm:text-2xl md:text-3xl tracking-tight text-slate-900 dark:text-white">
              ZEN<span className="text-rose-600 dark:text-rose-400">OX</span>
            </span>
            <span className="inline-flex items-center whitespace-nowrap text-[10px] font-extrabold tracking-wider uppercase bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 px-2.5 py-0.5 rounded-full shrink-0">
              HEALTH & MACRO
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {lang === 'vi'
              ? 'Ăn món Việt, vẫn xuống mỡ — Lộ trình tập luyện & dinh dưỡng cá nhân hóa.'
              : 'Vietnamese diet fitness — Personalized training & nutrition roadmap.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="text-base sm:text-xs px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 dark:[color-scheme:dark] text-slate-700 dark:text-slate-200"
          />
          <button
            type="button"
            onClick={() => setSelectedDate(today)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold cursor-pointer transition-colors"
          >
            {lang === 'vi' ? 'Hôm nay' : 'Today'}
          </button>
          <span className="hidden sm:inline-flex px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 whitespace-nowrap">
            {lang === 'vi' ? 'Tự nhập liệu' : 'Manual Track'}
          </span>
        </div>
      </div>

      {/* Health sections */}
      <div className="sticky top-0 z-20 pt-1 pb-2 sm:pt-2 sm:pb-3 mb-3 sm:mb-6 bg-slate-50 dark:bg-[#18191b] w-full min-w-0 max-w-full sm:bg-transparent sm:dark:bg-transparent">
        <div className="p-1 rounded-xl lg:rounded-full bg-slate-200/70 dark:bg-white/[0.05] backdrop-blur-2xl border border-slate-200 dark:border-white/[0.12] grid grid-cols-4 lg:inline-flex items-center gap-1 lg:gap-1.5 w-full lg:w-auto">
          {[
            { id: 'overview', label: lang === 'vi' ? 'Tổng quan' : 'Overview', icon: HeartPulse },
            { id: 'progress', label: lang === 'vi' ? 'Tiến độ' : 'Progress', icon: TrendingUp },
            { id: 'roadmap', label: lang === 'vi' ? 'Lộ trình' : 'Roadmap', icon: Compass },
            { id: 'inbody', label: lang === 'vi' ? 'Body Check' : 'InBody', icon: Scale },
            { id: 'training', label: lang === 'vi' ? 'Tập luyện' : 'Training', icon: Dumbbell },
            { id: 'nutrition', label: lang === 'vi' ? 'Dinh dưỡng' : 'Nutrition', icon: Utensils },
            { id: 'profile', label: lang === 'vi' ? 'Hồ sơ' : 'Profile', icon: User },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id as SubTab)}
                aria-current={isActive ? "page" : undefined}
                className={`inline-flex items-center justify-center sm:justify-start gap-1 sm:gap-2 min-h-10 min-w-0 px-1 sm:px-4 rounded-lg sm:rounded-full text-[11px] sm:text-xs leading-tight font-bold transition-all duration-200 cursor-pointer whitespace-normal ${
                  isActive
                    ? 'bg-white text-slate-950 shadow-[0_2px_12px_rgba(255,255,255,0.35)] font-extrabold'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/40 dark:hover:bg-white/[0.08] font-semibold'
                }`}
              >
                <Icon className="hidden w-3.5 h-3.5 shrink-0 min-[420px]:block sm:w-4 sm:h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <Suspense fallback={<SubTabFallback />}>
      {activeSubTab === 'progress' && (
        <HealthProgressTab lang={lang} endDate={selectedDate || today} bodyPoints={bodyPoints} healthLogs={healthLogs}
          meals={meals} workouts={workoutSessions} plans={plannedSessions} targets={nutritionSettings.targetSnapshots}
          customExercises={customExercises} onOpenSource={(tab, date) => {
            if (tab === 'training') setHistoryEntry({ date });
            if ((tab === 'overview' || tab === 'nutrition') && date) setSelectedDate(date);
            setActiveSubTab(tab);
          }} />
      )}
      {activeSubTab === 'roadmap' && (
        <RoadmapTab
          profile={ctgProfile}
          lang={lang}
          bodyPoints={bodyPoints}
          ctgPeriodizedRoadmap={ctgPeriodizedRoadmap}
          savedCtgRoadmaps={savedCtgRoadmaps}
          onUpdateCtgPeriodizedRoadmap={onUpdateCtgPeriodizedRoadmap}
          onSetActiveRoadmapPhase={onSetActiveRoadmapPhase}
          onSaveCtgRoadmap={onSaveCtgRoadmap}
          onDeleteCtgRoadmap={onDeleteCtgRoadmap}
          onSwitchCtgRoadmap={onSwitchCtgRoadmap}
          onDeleteCurrentCtgRoadmap={onDeleteCurrentCtgRoadmap}
          savedRoadmaps={savedRoadmaps}
          onAddSavedRoadmap={onAddSavedRoadmap}
          onDeleteSavedRoadmap={onDeleteSavedRoadmap}
          nutritionSettings={nutritionSettings}
          onUpdateNutritionSettings={onUpdateNutritionSettings}
          onUpdateProfile={onUpdateCtgProfile}
          onNavigateTab={(tab) => setActiveSubTab(tab as SubTab)}
          onApplySplitTemplate={onApplySplitTemplate}
          events={events}
          plannedSessions={plannedSessions}
          onBatchScheduleToCalendar={onBatchScheduleToCalendar}
          onScheduleSessionToCalendar={onScheduleSessionToCalendar}
          onClearWorkoutEventsFromCalendar={onClearWorkoutEventsFromCalendar}
        />
      )}

      {activeSubTab === 'inbody' && (
        <InBodyTab
          points={bodyPoints}
          profile={ctgProfile}
          bodyPhotos={bodyPhotos}
          lang={lang}
          onAddPoint={onAddBodyPoint}
          onUpdatePoint={onUpdateBodyPoint}
          onDeletePoint={onDeleteBodyPoint}
          onAddBodyPhoto={onAddBodyPhoto}
          onDeleteBodyPhoto={onDeleteBodyPhoto}
          ctgPeriodizedRoadmap={ctgPeriodizedRoadmap}
          onUpdateCtgPeriodizedRoadmap={onUpdateCtgPeriodizedRoadmap}
          nutritionSettings={nutritionSettings}
          onUpdateNutritionSettings={onUpdateNutritionSettings}
          weeklyCheckins={weeklyCheckins}
          onAddWeeklyCheckin={onAddWeeklyCheckin}
          onDeleteWeeklyCheckin={onDeleteWeeklyCheckin}
          plannedSessions={plannedSessions}
          workoutSessions={workoutSessions}
          meals={meals}
        />
      )}

      {activeSubTab === 'training' && (
        <TrainingTab
          historyEntry={historyEntry}
          plannedSessions={plannedSessions}
          workoutSessions={workoutSessions}
          sportSessions={sportSessions}
          userWeightKg={currentWeight}
          customExercises={customExercises}
          onAddCustomExercise={onAddCustomExercise}
          onDeleteCustomExercise={onDeleteCustomExercise}
          onApplySplitTemplate={onApplySplitTemplate}
          lang={lang}
          onLogWorkoutSession={onLogWorkoutSession}
          onUpdateWorkoutSession={onUpdateWorkoutSession}
          onDeleteWorkoutSession={onDeleteWorkoutSession}
          onAddSportSession={onAddSportSession}
          onDeleteSportSession={onDeleteSportSession}
          onAddPlannedSession={onAddPlannedSession}
          onUpdatePlannedSession={onUpdatePlannedSession}
          onUpdateWorkoutWeek={onUpdateWorkoutWeek}
          onDeletePlannedSession={onDeletePlannedSession}
          onClearAllPlannedSessions={onClearAllPlannedSessions}
          onScheduleSessionToCalendar={onScheduleSessionToCalendar}
          onUpsertHealthLog={onUpsertHealthLog}
          healthLogs={healthLogs}
          ctgPeriodizedRoadmap={ctgPeriodizedRoadmap}
          events={events}
          workoutSchedulingEvents={workoutSchedulingEvents}
          onBatchScheduleToCalendar={onBatchScheduleToCalendar}
          onClearWorkoutEventsFromCalendar={onClearWorkoutEventsFromCalendar}
          awayMode={ctgProfile.awayMode}
        />
      )}

      {activeSubTab === 'nutrition' && (
        <NutritionTab
          meals={meals}
          profile={ctgProfile}
          userWeightKg={currentWeight}
          initialDate={selectedDate}
          nutritionSettings={nutritionSettings}
          lang={lang}
          onAddMealLog={onAddMealLog}
          onUpdateMealLog={onUpdateMealLog}
          onDeleteMealLog={onDeleteMealLog}
          onUpdateNutritionSettings={onUpdateNutritionSettings}
          healthLogs={healthLogs}
          onUpsertHealthLog={onUpsertHealthLog}
          ctgPeriodizedRoadmap={ctgPeriodizedRoadmap}
          bodyPoints={bodyPoints}
          onUpdateProfile={onUpdateCtgProfile}
          workoutSessions={workoutSessions}
          sportSessions={sportSessions}
        />
      )}

      {activeSubTab === 'profile' && (
        <ProfileTab
          profile={ctgProfile}
          currentUser={currentUser}
          onGoogleSignIn={onGoogleSignIn}
          lang={lang}
          onUpdateProfile={onUpdateCtgProfile}
          bodyPoints={bodyPoints}
          healthLogs={healthLogs}
          nutritionSettings={nutritionSettings}
          ctgPeriodizedRoadmap={ctgPeriodizedRoadmap}
          savedCtgRoadmaps={savedCtgRoadmaps}
          onNavigateTab={(tab) => setActiveSubTab(tab as SubTab)}
          onSwitchCtgRoadmap={onSwitchCtgRoadmap}
          onDeleteCtgRoadmap={onDeleteCtgRoadmap}
        />
      )}
      </Suspense>

      {activeSubTab === 'overview' && (
        <div className="w-full shrink-0 flex flex-col">
          {/* CTG Active Transformation Wave Banner */}
          {ctgActivePhase ? (
            <div className="bg-gradient-to-r from-rose-950/40 via-indigo-950/30 to-[#0b101b] border border-rose-500/40 rounded-2xl sm:rounded-3xl p-3 sm:p-5 mb-4 sm:mb-6 shadow-xl relative overflow-hidden space-y-3 sm:space-y-4 shrink-0 min-h-fit">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-white/10 pb-3">
                <div className="flex items-start sm:items-center gap-2 sm:gap-3 min-w-0">
                  <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-2xl bg-rose-500/20 border border-rose-500/30 text-rose-400 flex items-center justify-center shrink-0">
                    <Compass className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <span className="inline-flex items-center text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 min-w-0">
                        Lộ Trình ZENOX Đang Chạy
                      </span>
                      <span className="text-[11px] sm:text-xs text-white/50 font-mono">
                        {ctgActivePhase.startDate} – {ctgActivePhase.endDate}
                      </span>
                      <span className="text-[11px] text-emerald-400 font-bold font-mono">
                        (Đã đi: {activePhaseDaysElapsed}d)
                      </span>
                      <span className="text-[11px] text-amber-400 font-semibold font-mono">
                        (Còn ~{activePhaseDaysRemaining}d)
                      </span>
                    </div>
                    <h3 className="text-base sm:text-lg font-black text-white mt-1">
                      {ctgActivePhase.name}
                      <span className="text-xs font-normal text-white/55 block sm:inline sm:ml-2">
                        Mục tiêu: {ctgActivePhase.startWeightKg}kg ➔ {ctgActivePhase.targetWeightKg}kg (~{ctgActivePhase.targetBodyFatPct}% mỡ)
                      </span>
                    </h3>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5 w-full md:w-auto md:flex md:flex-wrap items-center md:gap-2 shrink-0 md:self-center">
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('roadmap')}
                    className="justify-center min-h-10 min-w-0 px-1 sm:px-3 py-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-white text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1.5"
                  >
                    <span>Lộ Trình</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('nutrition')}
                    className="justify-center min-h-10 min-w-0 px-1 sm:px-3 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1.5"
                  >
                    <span>Dinh Dưỡng</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('training')}
                    className="justify-center min-h-10 min-w-0 px-1 sm:px-3 py-1.5 rounded-xl border border-orange-500/30 bg-orange-500/10 hover:bg-orange-500/20 text-orange-300 text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1.5"
                  >
                    <span>Giáo Án</span>
                  </button>
                </div>
              </div>

              {/* Quick 3 Pillar stats */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3 text-xs">
                <div className="p-3 rounded-2xl bg-white/5 border border-white/5 space-y-1">
                  <span className="text-[10px] text-white/40 uppercase font-bold block">Cân nặng & Mục tiêu</span>
                  <div className="text-base font-bold font-mono text-white">
                    {selectedLog.weightKg || ctgActivePhase.startWeightKg} <span className="text-xs text-white/40 font-normal">/ {ctgActivePhase.targetWeightKg} kg</span>
                  </div>
                </div>

                <div className="col-span-2 order-last sm:col-span-1 sm:order-none min-w-0 p-2.5 sm:p-3 rounded-2xl bg-white/5 border border-white/5 space-y-1">
                  <span className="text-[10px] text-white/40 uppercase font-bold block">Mục tiêu dinh dưỡng</span>
                  <div className="text-base font-bold font-mono text-rose-300">
                    {ctgActivePhase.targetKcal.toLocaleString('vi-VN')} kcal <span className="text-xs text-white/50 font-normal">({ctgActivePhase.macros.protein}g P / {ctgActivePhase.macros.carbs}g C / {ctgActivePhase.macros.fat}g F)</span>
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-white/5 border border-white/5 space-y-1">
                  <span className="text-[10px] text-white/40 uppercase font-bold block">Khối nạc LBM & FFMI</span>
                  <div className="text-base font-bold font-mono text-emerald-400">
                    {ctgActivePhase.targetLbmKg} kg <span className="text-xs text-white/50 font-normal">(FFMI {ctgActivePhase.targetFfmi})</span>
                  </div>
                </div>
              </div>

              {/* ZENOX Athlete Command Center Bar */}
              <div className="pt-3 border-t border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                    <span className="text-white/50 text-[10px] uppercase font-mono font-bold">Hôm Nay:</span>
                    {todayPlannedSession ? (
                      <span className="font-bold text-white">
                        🏋️ {todayPlannedSession.title} ({todayPlannedSession.prescriptions.length} bài)
                      </span>
                    ) : (
                      <span className="font-semibold text-emerald-300">
                        💤 Ngày Nghỉ Phục Hồi (Rest Day)
                      </span>
                    )}
                  </div>

                  <span className="text-white/20 hidden sm:inline">•</span>

                  <div className="hidden sm:flex items-center gap-1.5 text-amber-300 font-mono text-[11px]">
                    <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>
                      {todayPlannedSession
                        ? 'Carb Cycling: Nạp Refeed (+180 kcal) cho ngày tập'
                        : 'Carb Cycling: Hạ Carb nhẹ tăng nhạy insulin'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-start md:self-center shrink-0">
                  {todayPlannedSession ? (
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('training')}
                      className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-orange-600 hover:from-rose-500 hover:to-orange-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-md shadow-rose-950/40 transition-all"
                    >
                      <Dumbbell className="w-3.5 h-3.5" />
                      <span>Bắt Đầu Tập Ngay</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('nutrition')}
                      className="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Utensils className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Xem Bữa Ăn Hôm Nay</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setActiveSubTab('roadmap')}
                    className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-white/80 hover:text-white border border-white/10 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <span>Lộ Trình &amp; Thẻ InBody</span>
                    <ChevronRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-gradient-to-r from-blue-900/20 via-indigo-950/20 to-transparent border border-rose-500/30 rounded-3xl p-4 sm:p-5 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0 min-h-fit min-w-0">
              <div className="flex items-start sm:items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                  <Compass className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h4 className="font-bold text-white text-sm leading-snug">
                    {lang === 'vi' ? 'Chưa kích hoạt đại lộ trình chu kỳ ZENOX' : 'No active periodized ZENOX roadmap'}
                  </h4>
                  <p className="text-xs text-white/60 mt-0.5 leading-relaxed">
                    {lang === 'vi'
                      ? 'Tạo lộ trình phân kỳ nhiều giai đoạn (Bulk, Mini-cut, Cut) tối ưu hóa theo chiều cao và cân nặng cá nhân của bạn.'
                      : 'Create a multi-phase Bulk / Mini-cut / Cut roadmap tailored to your real height and weight.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveSubTab('roadmap')}
                className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-all shadow-md shrink-0 cursor-pointer flex items-center justify-center gap-1.5 w-full sm:w-auto"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>{lang === 'vi' ? 'Khởi Tạo Lộ Trình Ngay' : 'Create Roadmap'}</span>
              </button>
            </div>
          )}

          {/* Overview Training Journey & Phase Day Counter Heatmap */}
          <div className="bg-white dark:bg-[#070205] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/10 p-4 sm:p-5 mb-6 shadow-xs space-y-4 min-w-0">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-white/[0.08] pb-3.5 min-w-0">
              <div className="flex items-start sm:items-center gap-3 min-w-0">
                <div className="px-3 py-2 rounded-2xl bg-gradient-to-br from-rose-600 to-orange-500 text-white shadow-md shrink-0 text-center">
                  <div className="text-[9px] font-bold uppercase tracking-wider opacity-90">
                    {lang === 'vi' ? 'Hành trình' : 'Journey'}
                  </div>
                  <div className="text-base sm:text-xl font-black font-mono leading-tight">
                    {journeyHeatmap.dayNumber > 0
                      ? lang === 'vi'
                        ? `Ngày ${journeyHeatmap.dayNumber}`
                        : `Day ${journeyHeatmap.dayNumber}`
                      : lang === 'vi'
                        ? 'Chưa bắt đầu'
                        : 'Not started'}
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {lang === 'vi' ? 'Hành Trình Tập Luyện (Từ Ngày 1 → Nay)' : 'Personal Training Journey (Day 1 → Today)'}
                    </h3>
                    {ctgActivePhase && journeyHeatmap.phaseDayNumber !== null && journeyHeatmap.totalPhaseDays !== null && (
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-500 dark:text-indigo-300 border border-indigo-500/30"
                        title={
                          lang === 'vi'
                            ? 'Tiến độ giai đoạn lộ trình hiện tại (độc lập với ngày bắt đầu hành trình)'
                            : 'Active roadmap phase progress (independent from personal journey start date)'
                        }
                      >
                        {lang === 'vi' ? 'Giai đoạn lộ trình' : 'Roadmap Phase'}: {ctgActivePhase.name} ({lang === 'vi' ? 'Ngày' : 'Day'} {journeyHeatmap.phaseDayNumber}/{journeyHeatmap.totalPhaseDays})
                      </span>
                    )}
                    {journeyHeatmap.currentStreak > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                        🔥 {lang === 'vi' ? `Chuỗi ${journeyHeatmap.currentStreak} ngày` : `${journeyHeatmap.currentStreak}d streak`}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {lang === 'vi' ? (
                      <>
                        Bắt đầu hành trình (<strong className="font-mono text-slate-700 dark:text-white/80">{journeyHeatmap.startDate}</strong>) → hôm nay (<strong className="font-mono text-slate-700 dark:text-white/80">{journeyHeatmap.todayDate}</strong>) · Tập luyện {journeyHeatmap.activeTrainingDays} buổi · Ghi nhật ký {journeyHeatmap.loggedDays} ngày
                      </>
                    ) : (
                      <>
                        Started (<strong className="font-mono text-slate-700 dark:text-white/80">{journeyHeatmap.startDate}</strong>) → today (<strong className="font-mono text-slate-700 dark:text-white/80">{journeyHeatmap.todayDate}</strong>) · {journeyHeatmap.activeTrainingDays} sessions · {journeyHeatmap.loggedDays} logged days
                      </>
                    )}
                  </p>
                </div>
              </div>

              {/* Independent Editable Training Journey Start Date */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <Calendar className="w-3.5 h-3.5 text-rose-500" />
                  <span>{lang === 'vi' ? 'Ngày bắt đầu tập:' : 'Journey Start:'}</span>
                </span>
                <input
                  type="date"
                  aria-label={lang === 'vi' ? 'Ngày bắt đầu tập' : 'Journey start date'}
                  value={startDateDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    setStartDateDraft(val);
                    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(val);
                    if (match) {
                      const yr = Number(match[1]);
                      if (yr >= 1990 && yr <= 2100) {
                        onUpdateCtgProfile({ trainingStartDate: val });
                      }
                    }
                  }}
                  onBlur={() => {
                    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDateDraft);
                    if (match && Number(match[1]) >= 1990 && Number(match[1]) <= 2100) {
                      if (startDateDraft !== ctgProfile.trainingStartDate) {
                        onUpdateCtgProfile({ trainingStartDate: startDateDraft });
                      }
                    } else {
                      setStartDateDraft(journeyHeatmap.startDate);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-zinc-900 text-slate-900 dark:text-white dark:[color-scheme:dark] font-mono text-base sm:text-xs focus:outline-none focus:border-rose-500 cursor-pointer"
                />
                {ctgProfile.trainingStartDate !== journeyHeatmap.todayDate && (
                  <button
                    type="button"
                    onClick={() => {
                      setStartDateDraft(journeyHeatmap.todayDate);
                      onUpdateCtgProfile({ trainingStartDate: journeyHeatmap.todayDate });
                    }}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/[0.04] hover:bg-slate-200 dark:hover:bg-white/[0.1] text-[10px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    title={lang === 'vi' ? 'Đặt ngày bắt đầu hành trình về hôm nay' : 'Set journey start date to today'}
                  >
                    {lang === 'vi' ? 'Đặt hôm nay' : 'Set Today'}
                  </button>
                )}
              </div>
            </div>

            {/* View Mode Controls: Từ Ngày 1 → Nay | Theo Tháng | Theo Tuần */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 text-xs">
                {(
                  [
                    { id: 'journey', label: lang === 'vi' ? 'Từ Ngày 1 → Nay' : 'Day 1 → Today' },
                    { id: 'month', label: lang === 'vi' ? 'Theo Tháng' : 'By Month' },
                    { id: 'week', label: lang === 'vi' ? 'Theo Tuần' : 'By Week' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setJourneyViewMode(tab.id)}
                    className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                      journeyViewMode === tab.id
                        ? 'bg-rose-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-white/60 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {journeyViewMode !== 'journey' && journeyPeriodGrid && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setJourneyCursorDate(journeyHeatmap.startDate)}
                    className="px-2.5 py-1 rounded-lg border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer"
                    title="Nhảy thẳng về Ngày 1"
                  >
                    Về Ngày 1
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const d = parseVnDate(journeyCursorDate);
                      if (journeyViewMode === 'week') {
                        d.setDate(d.getDate() - 7);
                      } else {
                        d.setMonth(d.getMonth() - 1);
                      }
                      setJourneyCursorDate(formatDateString(d));
                    }}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/[0.04] hover:bg-slate-200 dark:hover:bg-white/[0.1] text-slate-700 dark:text-white cursor-pointer"
                    title={journeyViewMode === 'week' ? 'Tuần trước' : 'Tháng trước'}
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-2.5 py-1 font-mono font-bold text-slate-800 dark:text-white min-w-[120px] text-center">
                    {journeyPeriodGrid.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const d = parseVnDate(journeyCursorDate);
                      if (journeyViewMode === 'week') {
                        d.setDate(d.getDate() + 7);
                      } else {
                        d.setMonth(d.getMonth() + 1);
                      }
                      setJourneyCursorDate(formatDateString(d));
                    }}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/[0.04] hover:bg-slate-200 dark:hover:bg-white/[0.1] text-slate-700 dark:text-white cursor-pointer"
                    title={journeyViewMode === 'week' ? 'Tuần sau' : 'Tháng sau'}
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setJourneyCursorDate(journeyHeatmap.todayDate)}
                    className="px-2.5 py-1 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 dark:text-rose-300 text-[11px] font-semibold cursor-pointer"
                  >
                    Hôm nay
                  </button>
                </div>
              )}
            </div>

            {/* Responsive Heatmap Matrix (Week Cards / Full Month Calendar / 12-Week Full-Width Grid) */}
            <div className="space-y-2.5">
              {journeyViewMode === 'week' && journeyPeriodGrid && (
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                  {journeyPeriodGrid.cells.map((cell) => {
                    const cls = cell.isBeforeStart
                      ? 'bg-slate-100/70 dark:bg-white/[0.02] border-slate-200/70 dark:border-white/5 opacity-55'
                      : cell.activityLevel === 3
                      ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-950 dark:text-emerald-100'
                      : cell.activityLevel === 2
                      ? 'bg-rose-500/15 border-rose-500/50 text-rose-950 dark:text-rose-100'
                      : cell.activityLevel === 1
                      ? 'bg-amber-400/15 border-amber-400/50 text-amber-950 dark:text-amber-100'
                      : cell.isAway
                      ? 'bg-purple-500/15 border-purple-400/45 text-purple-950 dark:text-purple-100'
                      : 'bg-slate-50 dark:bg-white/[0.03] border-slate-200 dark:border-white/10';
                    const isFuture = cell.date > journeyHeatmap.todayDate;
                    return (
                      <button
                        key={cell.date}
                        type="button"
                        onClick={() => {
                          setHoveredJourneyDay(cell.date);
                          setSelectedDate(cell.date);
                        }}
                        className={`min-h-[92px] p-3 rounded-2xl border text-left flex flex-col justify-between transition-all hover:scale-[1.02] cursor-pointer ${cls} ${
                          cell.isToday ? 'ring-2 ring-rose-500 dark:ring-white' : ''
                        } ${isFuture ? 'opacity-50 border-dashed' : ''}`}
                      >
                        <div className="flex items-center justify-between gap-1 w-full">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-white/70">
                            {cell.weekdayLabel} · {cell.date.slice(8)}/{cell.date.slice(5, 7)}
                          </span>
                          {cell.dayNumber > 0 && (
                            <span className="px-1.5 py-0.5 rounded-md bg-black/10 dark:bg-white/15 font-mono text-[10px] font-extrabold text-slate-900 dark:text-white">
                              N{cell.dayNumber}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1 mt-2 text-[10px] font-semibold">
                          {(cell.hasWorkout || cell.hasSport) && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-600 dark:text-rose-300">
                              💪 Tập
                            </span>
                          )}
                          {cell.hasMeals && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                              🍽️ Ăn
                            </span>
                          )}
                          {cell.hasBodyPoint && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-700 dark:text-sky-300">
                              ⚖️ Cân
                            </span>
                          )}
                          {!cell.hasWorkout && !cell.hasSport && !cell.hasMeals && !cell.hasBodyPoint && (
                            <span className="text-slate-400 dark:text-white/35">
                              {cell.isAway ? '✈️ Away' : isFuture ? 'Sắp tới' : cell.isBeforeStart ? 'Chưa tính' : 'Nghỉ'}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {journeyViewMode === 'month' && journeyPeriodGrid && (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-7 gap-1.5 sm:gap-2 text-center text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-white/50">
                    {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((wLabel) => (
                      <div key={wLabel} className="py-1">
                        {wLabel}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                    {journeyPeriodGrid.cells.map((cell) => {
                      const isFuture = cell.date > journeyHeatmap.todayDate;
                      const bgCls = !cell.inCurrentPeriod
                        ? 'bg-slate-50/40 dark:bg-white/[0.015] border-slate-200/40 dark:border-white/[0.04] opacity-40'
                        : cell.isBeforeStart
                        ? 'bg-slate-100/60 dark:bg-white/[0.02] border-slate-200/60 dark:border-white/5 opacity-55'
                        : cell.activityLevel === 3
                        ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-950 dark:text-emerald-100'
                        : cell.activityLevel === 2
                        ? 'bg-rose-500/20 border-rose-500/60 text-rose-950 dark:text-rose-100'
                        : cell.activityLevel === 1
                        ? 'bg-amber-400/20 border-amber-400/60 text-amber-950 dark:text-amber-100'
                        : cell.isAway
                        ? 'bg-purple-500/20 border-purple-400/50 text-purple-950 dark:text-purple-100'
                        : 'bg-slate-100 dark:bg-white/[0.04] border-slate-200 dark:border-white/10';
                      return (
                        <button
                          key={cell.date}
                          type="button"
                          onMouseEnter={() => setHoveredJourneyDay(cell.date)}
                          onClick={() => {
                            setHoveredJourneyDay(cell.date);
                            setSelectedDate(cell.date);
                          }}
                          title={`${cell.date}${cell.dayNumber > 0 ? ` · Ngày thứ ${cell.dayNumber}` : ''}`}
                          className={`min-h-[56px] sm:min-h-[66px] p-1.5 sm:p-2 rounded-xl border text-left flex flex-col justify-between transition-all hover:border-rose-400 cursor-pointer ${bgCls} ${
                            cell.isToday ? 'ring-2 ring-rose-500 dark:ring-white shadow-sm' : ''
                          } ${isFuture && cell.inCurrentPeriod ? 'opacity-50 border-dashed' : ''}`}
                        >
                          <div className="flex items-center justify-between gap-1 w-full">
                            <span className="text-xs sm:text-sm font-black font-mono text-slate-900 dark:text-white leading-none">
                              {Number(cell.date.slice(8))}
                            </span>
                            {cell.dayNumber > 0 && (
                              <span className="px-1 py-0.5 rounded bg-black/10 dark:bg-white/15 font-mono text-[9px] sm:text-[10px] font-bold text-slate-800 dark:text-white leading-none">
                                N{cell.dayNumber}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 text-[10px] leading-none mt-1">
                            {(cell.hasWorkout || cell.hasSport) && <span title="Tập luyện">💪</span>}
                            {cell.hasMeals && <span title="Dinh dưỡng">🍽️</span>}
                            {cell.hasBodyPoint && <span title="Cân nặng">⚖️</span>}
                            {cell.isAway && !cell.hasWorkout && !cell.hasMeals && <span title="Away Mode">✈️</span>}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {journeyViewMode === 'journey' && (
                journeyHeatmap.journeyWeeks.length === 0 ? (
                  <div className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-white/15 text-center text-xs text-slate-500 dark:text-white/55">
                    Ngày bắt đầu đang nằm sau hôm nay ({journeyHeatmap.startDate}). Chọn lại ngày bắt đầu hoặc bấm nút ngày giai đoạn để đếm từ Ngày 1.
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1 zenox-scrollbar">
                    {journeyHeatmap.journeyWeeks.map((week, wIdx) => {
                      const firstDay = week[0];
                      const lastDay = week[week.length - 1];
                      return (
                        <div
                          key={`jwk-${wIdx}`}
                          className="p-2.5 rounded-2xl bg-slate-50/70 dark:bg-white/[0.02] border border-slate-200/80 dark:border-white/[0.06] space-y-2"
                        >
                          <div className="flex items-center justify-between text-[11px] font-mono">
                            <span className="font-bold text-slate-700 dark:text-white/85">
                              Tuần {wIdx + 1} · Ngày {firstDay.dayNumber}–{lastDay.dayNumber}
                            </span>
                            <span className="text-slate-400 dark:text-white/45">
                              {firstDay.date.slice(8)}/{firstDay.date.slice(5, 7)} → {lastDay.date.slice(8)}/{lastDay.date.slice(5, 7)}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                            {week.map((cell) => {
                              const cls =
                                cell.activityLevel === 3
                                  ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-950 dark:text-emerald-100'
                                  : cell.activityLevel === 2
                                  ? 'bg-rose-500/20 border-rose-500/60 text-rose-950 dark:text-rose-100'
                                  : cell.activityLevel === 1
                                  ? 'bg-amber-400/20 border-amber-400/60 text-amber-950 dark:text-amber-100'
                                  : cell.isAway
                                  ? 'bg-purple-500/20 border-purple-400/50 text-purple-950 dark:text-purple-100'
                                  : 'bg-white dark:bg-white/[0.04] border-slate-200 dark:border-white/10 text-slate-700 dark:text-white/80';
                              return (
                                <button
                                  key={cell.date}
                                  type="button"
                                  onMouseEnter={() => setHoveredJourneyDay(cell.date)}
                                  onClick={() => {
                                    setHoveredJourneyDay(cell.date);
                                    setSelectedDate(cell.date);
                                  }}
                                  title={`${cell.date} · Ngày thứ ${cell.dayNumber}`}
                                  className={`min-h-[68px] p-2.5 rounded-xl border text-left flex flex-col justify-between transition-all hover:scale-[1.02] hover:border-rose-400 cursor-pointer ${cls} ${
                                    cell.isToday
                                      ? 'ring-2 ring-rose-500 dark:ring-white shadow-sm'
                                      : cell.dayNumber === 1
                                      ? 'ring-1 ring-indigo-500/70'
                                      : ''
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1 w-full">
                                    <span className="font-mono text-xs font-black">
                                      N{cell.dayNumber}
                                    </span>
                                    <span className="font-mono text-[10px] opacity-70">
                                      {cell.date.slice(8)}/{cell.date.slice(5, 7)}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1 text-[10px] font-semibold mt-1">
                                    {(cell.hasWorkout || cell.hasSport) && <span>💪 Tập</span>}
                                    {cell.hasMeals && <span>🍽️ Ăn</span>}
                                    {cell.hasBodyPoint && <span>⚖️ Cân</span>}
                                    {!cell.hasWorkout && !cell.hasSport && !cell.hasMeals && !cell.hasBodyPoint && (
                                      <span className="opacity-55">
                                        {cell.isAway ? '✈️ Away' : cell.isToday ? 'Hôm nay' : 'Nghỉ'}
                                      </span>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400 pt-1">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-[2px] bg-emerald-500 inline-block" /> Tập + Ăn đủ</span>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-[2px] bg-rose-500 inline-block" /> Có tập luyện</span>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-[2px] bg-amber-400 inline-block" /> Chỉ log ăn/cân</span>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-[2px] bg-purple-500/60 inline-block" /> Away</span>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-[2px] bg-slate-200 dark:bg-white/10 inline-block" /> Nghỉ / Chưa log</span>
                </div>

                {hoveredJourneyCell && (
                  <span className="font-mono text-[11px] text-slate-700 dark:text-white/80">
                    {hoveredJourneyCell.date}
                    {hoveredJourneyCell.dayNumber > 0 ? ` (Ngày thứ ${hoveredJourneyCell.dayNumber})` : ' (Trước ngày bắt đầu)'}
                    {hoveredJourneyCell.hasWorkout || hoveredJourneyCell.hasSport ? ' · Đã tập' : ''}
                    {hoveredJourneyCell.hasMeals ? ' · Đã ghi bữa' : ''}
                    {hoveredJourneyCell.hasBodyPoint ? ' · Đã cân' : ''}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Daily Health Score Banner */}
      <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl p-4 md:p-5 rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xs mb-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          {/* Big Score Badge */}
          <div
            className="w-18 h-18 rounded-2xl flex flex-col items-center justify-center text-white shrink-0 shadow-md font-mono"
            style={{ backgroundColor: healthScore.badgeColor }}
          >
            <span className="text-2xl font-black leading-none">{healthScore.score}</span>
            <span className="text-[10px] font-semibold opacity-90 mt-0.5">/ 100 ĐIỂM</span>
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center whitespace-nowrap px-2.5 py-0.5 rounded-full text-[10px] font-bold text-white shrink-0"
                style={{ backgroundColor: healthScore.badgeColor }}
              >
                {healthScore.statusLabel}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Chỉ số sức khỏe tổng hợp ngày {selectedDate}
              </span>
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-1">
              {healthScore.score >= 85
                ? 'Tuyệt vời! Bạn đang duy trì lối sống đỉnh cao.'
                : healthScore.score >= 70
                  ? 'Rất tốt! Tiến độ rèn luyện & dinh dưỡng đang đi đúng hướng.'
                  : healthScore.score >= 50
                    ? 'Khá tốt! Hãy nạp thêm nước hoặc vận động nhẹ để tối ưu điểm số.'
                    : 'Hãy hoàn thành các mục tiêu bước chân, nước và giấc ngủ hôm nay!'}
            </h3>
          </div>
        </div>

        {/* 4 Score Pillars */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0 md:min-w-[420px]">
          {healthScore.breakdown.map((item) => (
            <div
              key={item.title}
              className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                <span className="font-semibold truncate">{item.title.split(' ')[0]}</span>
                <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                  {item.score}/{item.max}
                </span>
              </div>
              <ProgressBar percent={item.pct} color={healthScore.badgeColor} height={4} className="mb-1.5" />
              <div className="text-[10px] text-slate-600 dark:text-slate-400 truncate font-mono">
                {item.detail}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Phase 1 Command Center: Cronometer Energy Balance + Tracked 10D Weight Band + Fix Next Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 mb-6">
        {/* Left: Cronometer Dynamic Energy Balance + 10-Day Bodyweight Window */}
        <div className="lg:col-span-7 bg-white dark:bg-[#070205] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/10 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-rose-500">
                Cronometer Energy Balance · {selectedDate}
              </span>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                Cân Bằng Năng Lượng Động (BMR + Tập + TEF vs Nạp)
              </h3>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border ${
                dailyEnergyBalance.netKcal <= 0
                  ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
              }`}
            >
              Net: {dailyEnergyBalance.netKcal > 0 ? '+' : ''}
              {dailyEnergyBalance.netKcal.toLocaleString('vi-VN')} kcal
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08]">
              <div className="text-[10px] uppercase text-slate-400 font-semibold">Đã nạp</div>
              <div className="text-lg font-black font-mono text-sky-600 dark:text-sky-400 mt-0.5">
                {dailyEnergyBalance.consumedKcal.toLocaleString('vi-VN')}
              </div>
              <div className="text-[10px] text-slate-400 font-mono">
                Mục tiêu: {dailyEnergyBalance.targetKcal.toLocaleString('vi-VN')} kcal
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08]">
              <div className="text-[10px] uppercase text-slate-400 font-semibold">Tổng tiêu hao</div>
              <div className="text-lg font-black font-mono text-rose-600 dark:text-rose-400 mt-0.5">
                {dailyEnergyBalance.totalBurnedKcal.toLocaleString('vi-VN')}
              </div>
              <div className="text-[10px] text-slate-400 font-mono truncate">
                BMR {dailyEnergyBalance.bmrKcal} + Tập {dailyEnergyBalance.exerciseBurnKcal} + TEF {dailyEnergyBalance.tefKcal}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08]">
              <div className="text-[10px] uppercase text-slate-400 font-semibold">Quỹ còn lại</div>
              <div
                className={`text-lg font-black font-mono mt-0.5 ${
                  dailyEnergyBalance.remainingBudgetKcal >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-500'
                }`}
              >
                {dailyEnergyBalance.remainingBudgetKcal >= 0 ? '+' : ''}
                {dailyEnergyBalance.remainingBudgetKcal.toLocaleString('vi-VN')}
              </div>
              <div className="text-[10px] text-slate-400 font-mono">
                Bước chân: +{dailyEnergyBalance.stepsBurnKcal} kcal
              </div>
            </div>
          </div>

          <StackedBar
            segments={[
              { label: 'BMR', value: dailyEnergyBalance.bmrKcal, color: '#e11d48' },
              { label: 'Nền NEAT', value: dailyEnergyBalance.baselineActivityKcal, color: '#f59e0b' },
              { label: 'Bước chân', value: dailyEnergyBalance.stepsBurnKcal, color: '#0ea5e9' },
              { label: 'Tập luyện', value: dailyEnergyBalance.exerciseBurnKcal, color: '#10b981' },
              { label: 'TEF 10%', value: dailyEnergyBalance.tefKcal, color: '#a855f7' },
            ]}
            height={8}
          />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500 dark:text-white/55 font-mono">
            {[
              { label: 'BMR', val: dailyEnergyBalance.bmrKcal, color: '#e11d48' },
              { label: 'NEAT', val: dailyEnergyBalance.baselineActivityKcal, color: '#f59e0b' },
              { label: 'Bước', val: dailyEnergyBalance.stepsBurnKcal, color: '#0ea5e9' },
              { label: 'Tập', val: dailyEnergyBalance.exerciseBurnKcal, color: '#10b981' },
              { label: 'TEF', val: dailyEnergyBalance.tefKcal, color: '#a855f7' },
            ].map((seg) => (
              <span key={seg.label} className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: seg.color }} />
                <span>{seg.label}: {seg.val}</span>
              </span>
            ))}
          </div>

          <div className="pt-2.5 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-slate-600 dark:text-white/70">
              10-Day Weight Band (Tracked.gg):
            </span>
            <div className="flex flex-wrap items-center gap-3 font-mono">
              <span className="text-sky-500">Low: <strong>{weightWindowStats.tenDayLowKg}kg</strong></span>
              <span className="text-emerald-500">EMA: <strong>{weightWindowStats.currentEmaKg}kg</strong></span>
              <span className="text-amber-500">High: <strong>{weightWindowStats.tenDayHighKg}kg</strong></span>
              <span className="text-slate-400">
                ({weightWindowStats.weeklyDeltaKg > 0 ? '+' : ''}{weightWindowStats.weeklyDeltaKg} kg/tuần)
              </span>
            </div>
          </div>
        </div>

        {/* Right: Tracked.gg "Fix Next" Action Queue */}
        <div className="lg:col-span-5 bg-white dark:bg-[#070205] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/10 p-4 sm:p-5 shadow-xs flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-500">
                Tracked.gg Fix Next Queue
              </span>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                Việc Cần Xử Lý Ngay ({fixNextActions.length})
              </h3>
            </div>
          </div>

          {fixNextActions.length === 0 ? (
            <div className="flex-1 flex items-center gap-3 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-600 dark:text-emerald-300">
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
              <span>
                Mọi chỉ số dinh dưỡng, volume cơ bắp và lịch tập trên Lịch đều đang tối ưu, không có xung đột cần xử lý.
              </span>
            </div>
          ) : (
            <div className="space-y-2">
              {fixNextActions.map((act) => (
                <div
                  key={act.id}
                  className={`p-3 rounded-xl border flex items-start justify-between gap-2.5 text-xs ${
                    act.severity === 'high'
                      ? 'bg-rose-500/10 border-rose-500/35'
                      : act.severity === 'medium'
                      ? 'bg-amber-500/10 border-amber-500/30'
                      : 'bg-sky-500/10 border-sky-500/25'
                  }`}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        act.severity === 'high'
                          ? 'text-rose-500'
                          : act.severity === 'medium'
                          ? 'text-amber-500'
                          : 'text-sky-500'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white leading-snug">
                        {act.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-white/60 mt-0.5 leading-relaxed">
                        {act.detail}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSubTab(act.targetTab)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-white/15 hover:bg-slate-800 dark:hover:bg-white/25 text-white text-[11px] font-bold shrink-0 cursor-pointer transition-colors"
                  >
                    {act.ctaLabel}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 4-Week Multi-Metric Correlation Insight Card */}
      <div className="bg-white dark:bg-[#070205] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/10 p-4 sm:p-5 mb-6 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-sky-500">
              Multi-Metric Weekly Correlation
            </span>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
              Tương Quan 4 Tuần: Cân Nặng · Calo Trung Bình · Tần Suất Tập
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            Tính tới {selectedDate}
          </span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {weeklyCorrelation.map((wk) => {
            const maxKcal = Math.max(1, ...weeklyCorrelation.map((x) => x.avgDailyKcal), ctgActivePhase?.targetKcal || targetCalories);
            const kcalPct = Math.min(100, Math.round((wk.avgDailyKcal / maxKcal) * 100));
            return (
              <div
                key={wk.weekLabel}
                className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08] space-y-2"
              >
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="font-bold text-slate-900 dark:text-white">{wk.weekLabel}</span>
                  <span className="text-[10px] text-slate-400">{wk.rangeLabel}</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
                  <div>
                    <span className="text-[9px] uppercase text-slate-400 block">Cân TB</span>
                    <strong className="text-emerald-600 dark:text-emerald-400">
                      {wk.avgWeightKg !== null ? `${wk.avgWeightKg}kg` : '--'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[9px] uppercase text-slate-400 block">Buổi tập</span>
                    <strong className="text-rose-500">
                      {wk.sessionsCount} buổi
                    </strong>
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400 mb-1">
                    <span>Calo TB</span>
                    <span className="font-bold text-sky-600 dark:text-sky-400">
                      {wk.avgDailyKcal > 0 ? `${wk.avgDailyKcal} kcal` : '--'}
                    </span>
                  </div>
                  <ProgressBar percent={kcalPct} color="#0ea5e9" height={4} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Metric cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        {metricCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white dark:bg-white/[0.03] backdrop-blur-xl p-3.5 rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xs"
            >
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${card.cls}`}>
                  <Icon className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold text-slate-400  truncate">
                    {card.label}
                  </div>
                  <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {card.value}
                    <span className="text-[10px] font-normal text-slate-400 ml-1">{card.hint}</span>
                  </div>
                </div>
              </div>
              {card.percent > 0 && (
                <div className="mt-2.5">
                  <ProgressBar percent={card.percent} color={card.color} height={5} />
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: manual inputs */}
        <div className="xl:col-span-5 space-y-4">
          <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xs p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[10px] font-semibold  text-slate-400">
                {lang === 'vi' ? `Chỉ số ngày ${selectedDate}` : `Metrics for ${selectedDate}`}
              </h3>
              <span
                className={`text-[9px] px-1.5 py-0.5 rounded-full font-semibold  ${
                  selectedLog.source === 'google-fit'
                    ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : selectedLog.source === 'mock'
                      ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300'
                      : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {selectedLog.source === 'google-fit'
                  ? 'Google Fit'
                  : selectedLog.source === 'mock'
                    ? lang === 'vi'
                      ? 'Mô phỏng'
                      : 'Mock'
                    : lang === 'vi'
                      ? 'Nhập tay'
                      : 'Manual'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {numericInput('weightKg', lang === 'vi' ? 'Cân nặng' : 'Weight', 'kg', 0.1, '67.5')}
              {numericInput('caloriesIn', lang === 'vi' ? 'Calo nạp' : 'Calories in', 'kcal', 10, '2200')}
              {numericInput('caloriesBurned', lang === 'vi' ? 'Calo đốt' : 'Calories out', 'kcal', 10, '2400')}
              {numericInput('sleepHours', lang === 'vi' ? 'Giấc ngủ' : 'Sleep', 'h', 0.1, '7.5')}
              {numericInput('steps', lang === 'vi' ? 'Số bước' : 'Steps', 'b', 100, '8000')}
              {numericInput('waterMl', lang === 'vi' ? 'Nước' : 'Water', 'ml', 50, '2500')}
              {numericInput('restingHrBpm', lang === 'vi' ? 'Nhịp tim nghỉ' : 'Resting HR', 'bpm', 1, '60')}
              {numericInput('stressScore', lang === 'vi' ? 'Mức căng thẳng (1-5)' : 'Stress (1-5)', '/5', 1, '2')}
            </div>

            <div className="flex items-center gap-2 mt-3">
              {[250, 500].map((delta) => (
                <button
                  key={delta}
                  onClick={() => patchLog({ waterMl: Math.max(0, (selectedLog.waterMl || 0) + delta) })}
                  className="flex-1 text-[11px] font-semibold px-2 py-1.5 rounded-lg border border-sky-200 dark:border-sky-900 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-950/70 cursor-pointer"
                >
                  +{delta} ml
                </button>
              ))}
              <button
                onClick={() => patchLog({ steps: Math.max(0, (selectedLog.steps || 0) + 1000) })}
                className="flex-1 text-[11px] font-semibold px-2 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/70 cursor-pointer"
              >
                +1.000 {lang === 'vi' ? 'bước' : 'steps'}
              </button>
              <button
                onClick={() => patchLog({ waterMl: 0 })}
                className="text-[11px] font-semibold px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {lang === 'vi' ? 'Đặt lại' : 'Reset'}
              </button>
            </div>
          </div>

          {/* Macros & CTG Macro Ring */}
          <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xs p-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-[10px] font-semibold  text-slate-400">
                  {lang === 'vi' ? 'Dinh dưỡng & Tỉ lệ Macros' : 'Nutrition & Macro Ratio'}
                </h3>
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {intake.kcal === undefined ? (lang === 'vi' ? 'Chưa ghi kcal' : 'No calories logged') : `${intake.kcal} kcal`}
                </span>
              </div>
            </div>

            {/* ZENOX Macro Ring Visualization */}
            <div className="flex items-center gap-4 py-2 border-y border-slate-100 dark:border-white/[0.08]/80 mb-3">
              <div className="relative w-20 h-20 shrink-0">
                <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80">
                  <circle cx="40" cy="40" r="34" stroke="currentColor" strokeWidth="7" fill="none" className="text-slate-100 dark:text-slate-800" />
                  {/* Protein */}
                  <circle
                    cx="40"
                    cy="40"
                    r="34"
                    stroke="#75c6ac"
                    strokeWidth="7"
                    fill="none"
                    strokeDasharray={`${pLen} ${ringCircumference}`}
                    strokeLinecap="round"
                    className="transition-all duration-500"
                  />
                  {/* Carbs */}
                  <circle
                    cx="40"
                    cy="40"
                    r="34"
                    stroke="#97f64f"
                    strokeWidth="7"
                    fill="none"
                    strokeDasharray={`${cLen} ${ringCircumference}`}
                    strokeDashoffset={-pLen}
                    strokeLinecap="round"
                    className="transition-all duration-500"
                  />
                  {/* Fat */}
                  <circle
                    cx="40"
                    cy="40"
                    r="34"
                    stroke="#ff6025"
                    strokeWidth="7"
                    fill="none"
                    strokeDasharray={`${fLen} ${ringCircumference}`}
                    strokeDashoffset={-(pLen + cLen)}
                    strokeLinecap="round"
                    className="transition-all duration-500"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-xs font-black font-mono leading-none text-slate-900 dark:text-slate-100">
                    {intake.kcal ?? '—'}
                  </span>
                  <span className="text-[8px] uppercase font-bold text-slate-400">kcal</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5 flex-1 text-center">
                <div className="p-1.5 rounded-xl bg-[#75c6ac]/15 border border-[#75c6ac]/30">
                  <div className="text-[9px] font-bold text-[#1f6b54] dark:text-[#75c6ac] uppercase">Đạm (P)</div>
                  <div className="text-xs font-black font-mono text-slate-900 dark:text-slate-100">{effectiveLog.protein || 0}g</div>
                  <div className="text-[8px] text-slate-400 font-mono">/{targetProteinG}g</div>
                </div>

                <div className="p-1.5 rounded-xl bg-[#97f64f]/15 border border-[#97f64f]/30">
                  <div className="text-[9px] font-bold text-[#4c8024] dark:text-[#97f64f] uppercase">Carbs (C)</div>
                  <div className="text-xs font-black font-mono text-slate-900 dark:text-slate-100">{effectiveLog.carbs || 0}g</div>
                  <div className="text-[8px] text-slate-400 font-mono">/{targetCarbsG}g</div>
                </div>

                <div className="p-1.5 rounded-xl bg-[#ff6025]/15 border border-[#ff6025]/30">
                  <div className="text-[9px] font-bold text-[#b33900] dark:text-[#ff804d] uppercase">Béo (F)</div>
                  <div className="text-xs font-black font-mono text-slate-900 dark:text-slate-100">{effectiveLog.fat || 0}g</div>
                  <div className="text-[8px] text-slate-400 font-mono">/{targetFatG}g</div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 mb-3">
              {[
                { key: 'protein' as const, label: 'Protein', color: '#75c6ac' },
                { key: 'carbs' as const, label: 'Carbs', color: '#97f64f' },
                { key: 'fat' as const, label: 'Fat', color: '#ff6025' },
              ].map((m) => (
                <label key={m.key} className="block">
                  <span className="text-[10px] font-semibold " style={{ color: m.color }}>
                    {m.label}
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={selectedLog[m.key] ?? ''}
                    placeholder={intake.sources[m.key] === 'meal' ? String(intake[m.key]) : undefined}
                    onChange={(e) => {
                      const v = e.target.value === '' ? undefined : Number(e.target.value);
                      patchLog({ [m.key]: v } as Partial<HealthDayLog>);
                    }}
                    className="mt-1 w-full text-xs px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                  />
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    {intake.sources[m.key] === 'meal' ? (lang === 'vi' ? 'Từ bữa ăn' : 'From meals')
                      : intake.sources[m.key] === 'manual' ? (lang === 'vi' ? 'Nhập tay' : 'Manual') : null}
                  </span>
                </label>
              ))}
            </div>

            <StackedBar
              segments={[
                { value: effectiveLog.protein || 0, color: '#75c6ac', label: 'Protein' },
                { value: effectiveLog.carbs || 0, color: '#97f64f', label: 'Carbs' },
                { value: effectiveLog.fat || 0, color: '#ff6025', label: 'Fat' },
              ]}
              height={8}
            />

            <div className="flex items-center justify-between mt-2 text-[10px] text-slate-400">
              <span>
                {macros.protein}% Đạm · {macros.carbs}% Carbs · {macros.fat}% Béo
              </span>
              <span className="font-mono">
                {macroTotal > 0 ? (lang === 'vi' ? `Ước tính từ macro ${macroTotal} kcal` : `Estimated from macros ${macroTotal} kcal`)
                  : lang === 'vi' ? 'Chưa có dữ liệu' : 'No data'}
              </span>
            </div>
          </div>

          {/* ZENOX Energy Balance (Cân bằng năng lượng & Thâm hụt calo) */}
          <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xs p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-orange-500/10 text-orange-500 flex items-center justify-center">
                  <Flame className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 ">
                    {lang === 'vi' ? 'Cân Bằng Năng Lượng' : 'Energy Balance'}
                  </h3>
                  <p className="text-[10px] text-slate-400">
                    {lang === 'vi' ? 'Nạp vào vs Tiêu thụ (TDEE + Tập)' : 'Intake vs Total Burn (TDEE + Exercise)'}
                  </p>
                </div>
              </div>
              {netEnergy !== null && (
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full  ${
                    netEnergy < -100
                      ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : netEnergy > 100
                        ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300'
                        : 'bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300'
                  }`}
                >
                  {netEnergy < -100
                    ? lang === 'vi'
                      ? 'Thâm hụt calo'
                      : 'Caloric Deficit'
                    : netEnergy > 100
                      ? lang === 'vi'
                        ? 'Thặng dư calo'
                        : 'Caloric Surplus'
                      : lang === 'vi'
                        ? 'Cân bằng duy trì'
                        : 'Maintenance'}
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-white/[0.08] text-center mb-3">
              <div>
                <div className="text-[10px] font-semibold text-slate-400 uppercase">Nạp vào</div>
                <div className="text-base font-extrabold text-slate-900 dark:text-slate-100 font-mono">
                  {currentIn} <span className="text-[10px] font-normal text-slate-400">kcal</span>
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold text-slate-400 uppercase">Tiêu thụ</div>
                <div className="text-base font-extrabold text-slate-900 dark:text-slate-100 font-mono">
                  {totalBurned} <span className="text-[10px] font-normal text-slate-400">kcal</span>
                </div>
                <div className="text-[9px] text-slate-400 font-mono">TDEE {estimatedTdee} + Tập {effectiveLog.caloriesBurned || 0}</div>
              </div>
              <div>
                <div className="text-[10px] font-semibold text-slate-400 uppercase">Chênh lệch (Net)</div>
                <div
                  className={`text-base font-extrabold font-mono ${
                    netEnergy === null
                      ? 'text-slate-400'
                      : netEnergy < 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {netEnergy === null ? '—' : `${netEnergy > 0 ? '+' : ''}${netEnergy}`}
                  <span className="text-[10px] font-normal text-slate-400 ml-0.5">kcal</span>
                </div>
              </div>
            </div>

            {netEnergy !== null && currentIn > 0 && (
              <div className="p-2.5 rounded-xl border border-dashed border-slate-200 dark:border-white/[0.08] text-xs">
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">
                    {netEnergy < 0 ? '🔥 Tốc độ giảm mỡ ước tính:' : '⚡ Tốc độ tăng cân/cơ ước tính:'}
                  </span>
                  <span className="font-bold font-mono text-slate-900 dark:text-slate-100">
                    ~{((Math.abs(netEnergy) * 7) / 7700).toFixed(2)} kg / tuần
                  </span>
                </div>
                <p className="text-[10px] text-slate-400">
                  {netEnergy < -100
                    ? 'Thâm hụt năng lượng lành mạnh giúp kích hoạt đốt mỡ thừa mà vẫn bảo toàn khối cơ nạc.'
                    : netEnergy > 100
                      ? 'Thặng dư năng lượng tích cực hỗ trợ tối ưu việc tổng hợp protein và phát triển cơ bắp.'
                      : 'Năng lượng cân bằng giúp duy trì thể trọng và thúc đẩy quá trình tái cấu trúc cơ thể.'}
                </p>
              </div>
            )}
          </div>

          {/* BMI / profile */}
          <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xs p-4">
            <h3 className="text-[10px] font-semibold  text-slate-400 mb-3">
              {lang === 'vi' ? 'Chỉ số cơ thể' : 'Body metrics'}
            </h3>
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-rose-50 dark:bg-rose-950/40 flex flex-col items-center justify-center shrink-0">
                <Scale className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <span className="text-sm font-bold text-rose-600 dark:text-rose-400">{currentBmi || '—'}</span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  BMI · {bmiLabel(currentBmi, lang)}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {lang === 'vi' ? 'Chiều cao' : 'Height'} {healthProfile.heightCm} cm ·{' '}
                  {lang === 'vi' ? 'Mục tiêu' : 'Target'} {healthProfile.targetWeightKg || '—'} kg
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <input
                    type="number"
                    min={100}
                    step={1}
                    value={healthProfile.heightCm}
                    onChange={(e) => onUpdateHealthProfile({ heightCm: Number(e.target.value) || 0 })}
                    className="w-20 text-xs px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                  />
                  <span className="text-[10px] text-slate-400">cm</span>
                  <input
                    type="number"
                    min={0}
                    step={0.1}
                    value={healthProfile.targetWeightKg ?? ''}
                    onChange={(e) => onUpdateHealthProfile({ targetWeightKg: Number(e.target.value) || undefined })}
                    className="w-20 text-xs px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                  />
                  <span className="text-[10px] text-slate-400">kg</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: charts + workouts */}
        <div className="xl:col-span-7 space-y-4">
          <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xs p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[10px] font-semibold  text-slate-400">
                {lang === 'vi' ? 'Xu hướng cân nặng (30 ngày)' : 'Weight trend (30 days)'}
              </h3>
              <span className="text-[10px] text-slate-400 font-mono">
                {lang === 'vi' ? 'TB 7 ngày' : '7-day avg'}: {averages.steps.toLocaleString()} b ·{' '}
                {averages.sleepHours}h
              </span>
            </div>
            <LineChart
              data={trend.map((row) => ({ label: row.date.slice(5), value: row.weightKg }))}
              height={150}
              color="#E11D48"
              formatValue={(v) => `${v} kg`}
              emptyLabel={lang === 'vi' ? 'Chưa có dữ liệu cân nặng' : 'No weight data'}
            />
          </div>

          <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xs p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[10px] font-semibold  text-gray-400 flex items-center gap-1.5">
                <Dumbbell className="w-3.5 h-3.5" />
                {lang === 'vi' ? 'Lịch sử tập luyện' : 'Workout log'}
              </h3>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-gray-400">
                  {lang === 'vi' ? 'Tuần này' : 'This week'}: {weeklyWorkoutMinutes} min
                </span>
                <button
                  onClick={() => setShowWorkoutForm((v) => !v)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {lang === 'vi' ? 'Thêm' : 'Add'}
                </button>
              </div>
            </div>

            {showWorkoutForm && (
              <form onSubmit={handleSubmitWorkout} className="mb-3 p-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-gray-50/60 dark:bg-gray-800/40">
                <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
                  <input
                    className="col-span-2 text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                    placeholder={lang === 'vi' ? 'Tên bài tập' : 'Workout name'}
                    value={woName}
                    onChange={(e) => setWoName(e.target.value)}
                  />
                  <select
                    className="text-xs px-2 py-1.5 rounded-lg border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                    value={woType}
                    onChange={(e) => setWoType(e.target.value as WorkoutType)}
                  >
                    {WORKOUT_TYPES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {lang === 'vi' ? t.labelVi : t.labelEn}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    className="text-xs px-2 py-1.5 rounded-lg border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                    placeholder="min"
                    value={woDuration}
                    onChange={(e) => setWoDuration(e.target.value)}
                  />
                  <input
                    type="number"
                    min={0}
                    className="text-xs px-2 py-1.5 rounded-lg border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                    placeholder="sets"
                    value={woSets}
                    onChange={(e) => setWoSets(e.target.value)}
                  />
                  <input
                    type="number"
                    min={0}
                    className="text-xs px-2 py-1.5 rounded-lg border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                    placeholder="reps"
                    value={woReps}
                    onChange={(e) => setWoReps(e.target.value)}
                  />
                  <input
                    type="number"
                    min={0}
                    className="col-span-2 md:col-span-1 text-xs px-2 py-1.5 rounded-lg border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                    placeholder="kcal"
                    value={woCalories}
                    onChange={(e) => setWoCalories(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="col-span-2 md:col-span-1 px-2 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    {lang === 'vi' ? 'Lưu' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowWorkoutForm(false)}
                    className="px-2 py-1.5 rounded-lg border border-gray-300 dark:border-white/[0.1] text-[11px] font-semibold cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </form>
            )}

            {recentWorkouts.length === 0 ? (
              <p className="text-xs text-gray-400 py-6 text-center">
                {lang === 'vi' ? 'Chưa có buổi tập nào.' : 'No workouts logged yet.'}
              </p>
            ) : (
              <div className="divide-y divide-gray-100 dark:divide-gray-800 -mx-4">
                {recentWorkouts.map((wo) => {
                  const meta = WORKOUT_TYPES.find((t) => t.id === wo.type) || WORKOUT_TYPES[0];
                  return (
                    <div key={wo.id} className="flex items-center gap-3 px-4 py-2.5 group hover:bg-gray-50 dark:hover:bg-[#1e293b]">
                      <span
                        className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                        style={{ backgroundColor: `${meta.color}22`, color: meta.color }}
                      >
                        <Activity className="w-4 h-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">{wo.name}</div>
                        <div className="text-[10px] text-gray-400 truncate">
                          {wo.date} · {lang === 'vi' ? meta.labelVi : meta.labelEn} · {wo.durationMin} min
                          {wo.sets ? ` · ${wo.sets}×${wo.reps || 0}` : ''}
                          {wo.caloriesBurned ? ` · ${wo.caloriesBurned} kcal` : ''}
                        </div>
                      </div>
                      <button
                        onClick={() => onDeleteWorkout(wo.id)}
                        className="p-1 rounded-lg text-gray-300 hover:text-rose-500 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                        aria-label={lang === 'vi' ? 'Xóa buổi tập' : 'Delete workout'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xs p-4">
            <h3 className="text-[10px] font-semibold  text-gray-400 mb-2">
              {lang === 'vi' ? 'Theo dõi thể hình & sức khỏe' : 'Personal Health & Fitness Tracking'}
            </h3>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-relaxed">
              {lang === 'vi'
                ? 'Nhập các chỉ số bước chân, calo tiêu thụ, giấc ngủ, lượng nước và cân nặng hàng ngày trực tiếp vào bảng bên trên để hệ thống tự động tính điểm sức khỏe tổng hợp và vẽ biểu đồ tiến độ chính xác.'
                : 'Log daily steps, calories burned, sleep, water, and weight directly above to compute your daily health score.'}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {(['steps', 'caloriesBurned', 'waterMl', 'sleepHours', 'weightKg'] as const).map((k) => (
                <span
                  key={k}
                  className="text-[9px] px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 font-mono font-semibold"
                >
                  ✓ {k}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
      </div>
      )}
    </div>
  );
};

export type { HealthSource };

