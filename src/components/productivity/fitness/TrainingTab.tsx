import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  Dumbbell,
  Calendar,
  Flame,
  CheckCircle2,
  Clock,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  BookOpen,
  Plus,
  Trash2,
  Sparkles,
  Award,
  Play,
  Pause,
  RotateCcw,
  Volume2,
  X,
  Check,
  Zap,
  AlertCircle,
  ExternalLink,
  LogIn,
  History,
  Minus,
  Calculator,
  Compass,
  Target,
  TrendingUp,
  RefreshCw,
  Pencil,
  Copy,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import {
  AwayBreakPeriod,
  CtgPeriodizedRoadmap,
  CtgRoadmapPhase,
  Exercise,
  HealthDayLog,
  MUSCLE_COLOR,
  MUSCLE_LABEL,
  MuscleGroup,
  PlannedSession,
  WorkoutWeekPlacement,
  RoutineSplitTemplate,
  SetLog,
  SPORT_LABEL,
  SportSession,
  SportType,
  WorkoutSession,
} from '../../../types/productivity';
import {
  EXERCISES,
  calculate1RM,
  calculateBarbellPlates,
  calculateProgressiveOverload,
  calculateMuscleVolumeLandmarks,
  calculateMesocycleWeekPlan,
  compareProgressiveOverload,
  exerciseById,
  gymCalories,
  personalRecords,
  setVolume,
  setsByMuscle,
  sportCalories,
  todayString,
  weeklyVolume,
  addDays,
  startOfWeek,
} from '../../../utils/fitnessMetrics';
import { buildTrainingHistoryCsv, filterTrainingHistory, recordedHistorySets, summarizeTrainingHistory } from '../../../utils/trainingInsights';
import { notify, notifySuccess, notifyInfo } from '../../../utils/notify';
import { playNotificationSound, prepareNotificationSound } from '../../../utils/sound';
import { formatDateString, resolveNonConflictingSlot } from '../../../utils/calendarUtils';
import { BarChart, ProgressBar } from '../../charts/SimpleCharts';
import { TrackedScheduleMatrix, dayOfWeekToIndex } from './TrackedScheduleMatrix';
import { CtgDeloadAdvisor } from './CtgDeloadAdvisor';
import { LiveWorkoutSessionView } from './LiveWorkoutSessionView';
import { MobileWorkoutSession, useMobileWorkoutLayout } from './MobileWorkoutSession';
import { adjustWorkoutRestDeadline, workoutActivitySnapshot, workoutRestStatus } from '../../../utils/mobileWorkout';
import { ExerciseProgressDialog } from './ExerciseProgressDialog';
import { CtgCalendarSyncModal } from './CtgCalendarSyncModal';
import { SmartWorkoutImportModal } from './SmartWorkoutImportModal';
import { WorkoutScheduleImportDialog, downloadWorkoutFile } from './WorkoutScheduleImportDialog';
import { WorkoutHistoryEditor } from './WorkoutHistoryEditor';
import { CalendarEvent } from '../../../types/calendar';
import { getAccessToken, googleSignIn } from '../../../services/auth';
import { accountStorage, getActiveUserUid } from '../../../services/accountStorage';
import { usePersistentState } from '../../../hooks/usePersistentState';
import {
  collectCompletedWorkoutSets,
  workoutSetRir,
  isLegacyQuickWorkoutLog,
  isValidWorkoutSet,
  isPlannedWorkoutCompleted,
  moveWorkoutWeekDate,
  plannedWorkoutDates,
  type ActiveSessionState,
} from '../../../utils/workoutTracking';
import { notifyError, notifyWarning } from '../../../utils/notify';
import { TrainingReadinessAutoregulator } from './TrainingReadinessAutoregulator';
import { WeeklyWorkoutSchedulerDialog } from './WeeklyWorkoutSchedulerDialog';
import { validateWorkoutWeek, type WorkoutSchedulingInput } from '../../../utils/weeklyWorkoutScheduler';
import {
  triggerHaptic,
  scheduleWorkoutRestNotification,
  cancelRestTimerNotification,
  pulseWhileVisible,
  publishWorkoutActivity,
} from '../../../utils/nativeBridge';

interface TrainingTabProps {
  historyEntry?: { date?: string };
  plannedSessions: PlannedSession[];
  workoutSessions: WorkoutSession[];
  sportSessions: SportSession[];
  userWeightKg: number;
  customExercises?: Exercise[];
  onAddCustomExercise?: (exercise: Omit<Exercise, 'id'>) => Exercise;
  onDeleteCustomExercise?: (id: string) => void;
  onApplySplitTemplate?: (template: RoutineSplitTemplate) => void;
  lang: 'vi' | 'en';
  onLogWorkoutSession: (w: Omit<WorkoutSession, 'id'>) => WorkoutSession;
  onUpdateWorkoutSession?: (session: WorkoutSession) => Promise<boolean>;
  onDeleteWorkoutSession: (id: string) => void;
  onAddSportSession: (s: Omit<SportSession, 'id' | 'createdAt'>) => SportSession;
  onDeleteSportSession: (id: string) => void;
  onAddPlannedSession?: (session: PlannedSession) => void;
  onUpdatePlannedSession?: (session: PlannedSession) => void;
  onUpdateWorkoutWeek?: (weekStart: string, placements: WorkoutWeekPlacement[]) => void;
  onDeletePlannedSession?: (id: string) => void;
  onClearAllPlannedSessions?: () => void;
  onScheduleSessionToCalendar?: (title: string, date: string, color: string) => void;
  onUpsertHealthLog?: (log: HealthDayLog) => void;
  healthLogs?: HealthDayLog[];
  ctgPeriodizedRoadmap?: CtgPeriodizedRoadmap | null;
  events?: CalendarEvent[];
  workoutSchedulingEvents?: CalendarEvent[];
  onBatchScheduleToCalendar?: (newEvents: CalendarEvent[]) => Promise<void> | void;
  onClearWorkoutEventsFromCalendar?: () => Promise<number> | number | void;
  awayMode?: AwayBreakPeriod;
}

const SPORT_OPTIONS: SportType[] = [
  'running',
  'cycling',
  'swimming',
  'football',
  'badminton',
  'basketball',
  'tennis',
  'other',
];

export const TrainingTab: React.FC<TrainingTabProps> = ({
  historyEntry,
  plannedSessions,
  workoutSessions,
  sportSessions,
  userWeightKg,
  customExercises = [],
  onAddCustomExercise,
  onDeleteCustomExercise,
  onApplySplitTemplate,
  lang,
  onLogWorkoutSession,
  onUpdateWorkoutSession,
  onDeleteWorkoutSession,
  onAddSportSession,
  onDeleteSportSession,
  onAddPlannedSession,
  onUpdatePlannedSession,
  onUpdateWorkoutWeek,
  onDeletePlannedSession,
  onClearAllPlannedSessions,
  onScheduleSessionToCalendar,
  onUpsertHealthLog,
  healthLogs,
  ctgPeriodizedRoadmap,
  events = [],
  workoutSchedulingEvents = events,
  onBatchScheduleToCalendar,
  onClearWorkoutEventsFromCalendar,
  awayMode,
}) => {
  const [scheduledBanner, setScheduledBanner] = useState<string | null>(null);
  const [showSportModal, setShowSportModal] = useState(false);
  const [showLibraryModal, setShowLibraryModal] = useState(false);
  const [exerciseSearch, setExerciseSearch] = useState('');
  const [pendingPlanSync, setPendingPlanSync] = useState<{
    planned: PlannedSession;
    updatedPrescriptions: PlannedSession['prescriptions'];
  } | null>(null);
  const [inspectingExerciseId, setInspectingExerciseId] = useState<string | null>(null);
  const [exerciseCues, setExerciseCues] = useState<Record<string, string>>(() => {
    try {
      const raw = accountStorage.getItem('gcal_prod_exercise_cues');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  // 1RM & Barbell Plate Calculator states
  const [showCalculatorModal, setShowCalculatorModal] = useState(false);
  const [calcTab, setCalcTab] = useState<'1rm' | 'plates'>('1rm');
  const [oneRmWeight, setOneRmWeight] = useState('80');
  const [oneRmReps, setOneRmReps] = useState('6');
  const [plateTargetTotal, setPlateTargetTotal] = useState('90');
  const [plateBarWeight, setPlateBarWeight] = useState('20');

  const oneRmResult = useMemo(() => {
    return calculate1RM(Number(oneRmWeight) || 0, Number(oneRmReps) || 0);
  }, [oneRmWeight, oneRmReps]);

  const plateResult = useMemo(() => {
    return calculateBarbellPlates(Number(plateTargetTotal) || 0, Number(plateBarWeight) || 20);
  }, [plateTargetTotal, plateBarWeight]);

  // Sport form state
  const [sportType, setSportType] = useState<SportType>('running');
  const [sportDuration, setSportDuration] = useState('30');
  const [sportDate, setSportDate] = useState(() => todayString());
  const [sportNote, setSportNote] = useState('');

  // Workout Days Calendar & Manual Logger State
  const [calendarMonth, setCalendarMonth] = useState(() => todayString().slice(0, 7)); // YYYY-MM
  const [selectedDayFilter, setSelectedDayFilter] = useState<string | null>(historyEntry?.date ?? null);
  useEffect(() => {
    if (historyEntry) document.getElementById('zenox-workout-history')?.scrollIntoView({ block: 'start' });
  }, [historyEntry]);
  const [historyMonth, setHistoryMonth] = useState('');
  const [historyExercise, setHistoryExercise] = useState('');
  const [historyRoutine, setHistoryRoutine] = useState('');
  const [showLogPastWorkoutModal, setShowLogPastWorkoutModal] = useState(false);
  const [pastDate, setPastDate] = useState(() => todayString());
  const [pastTitle, setPastTitle] = useState('Buổi tập thể hình');
  const [pastDuration, setPastDuration] = useState('50');
  const [pastBurnedKcal, setPastBurnedKcal] = useState('260');
  const [pastNotes, setPastNotes] = useState('');

  // Active workout session tracker
  const [activeSession, setActiveSession] = usePersistentState<ActiveSessionState | null>('gcal_active_workout', null);
  const [storedRestTimer, setRestTimer] = usePersistentState<{
    sessionStartedAt: number; endsAt: number; setKey?: string;
  } | null>('gcal_workout_rest_timer', null);
  const [clockNow, setClockNow] = useState(Date.now);
  const restPreset = activeSession?.restPresetSeconds;
  const finishingSession = useRef<number | null>(null);
  const announcedRestEnd = useRef<number | null>(null);
  const currentRest = activeSession && storedRestTimer?.sessionStartedAt === activeSession.startedAt
    ? storedRestTimer : null;
  const elapsedSeconds = activeSession ? Math.max(0, Math.floor((clockNow - activeSession.startedAt) / 1000)) : 0;
  const { secondsLeft: restSecondsLeft, ready: restReady } = workoutRestStatus(currentRest?.endsAt, clockNow);
  const runningRestEnd = restReady ? undefined : currentRest?.endsAt;
  const [autoScheduleOnFinish, setAutoScheduleOnFinish] = useState(false); // DEFAULT FALSE to prevent unrequested calendar injection!
  const [showCalendarSyncModal, setShowCalendarSyncModal] = useState(false);
  const [weeklyScheduler, setWeeklyScheduler] = useState<{ weekStart: string; account: string } | null>(null);
  const currentAccount = getActiveUserUid();
  const schedulerWeek = weeklyScheduler?.account === currentAccount ? weeklyScheduler.weekStart : null;
  useEffect(() => {
    if (weeklyScheduler && weeklyScheduler.account !== currentAccount) setWeeklyScheduler(null);
  }, [weeklyScheduler, currentAccount]);

  function workoutSchedulingInput(weekStart: string): WorkoutSchedulingInput {
    const now = new Date();
    const today = formatDateString(now);
    return {
      weekStart, now, plans: plannedSessions, workouts: workoutSessions, awayMode,
      busyEvents: workoutSchedulingEvents,
      activeWorkout: activeSession ? {
        planId: activeSession.planned.id,
        date: activeSession.date ?? formatDateString(new Date(activeSession.startedAt)),
      } : undefined,
      allowedDates: Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).filter((date) => date >= today),
      startTime: '06:00', endTime: '22:00', selections: [],
    };
  }
  const [showSmartImportModal, setShowSmartImportModal] = useState(false);
  const [showScheduleImport, setShowScheduleImport] = useState(false);
  const [hasGoogleToken, setHasGoogleToken] = useState(false);
  const [googleUserEmail, setGoogleUserEmail] = useState<string | null>(null);
  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);

  useEffect(() => {
    getAccessToken()
      .then((t) => setHasGoogleToken(Boolean(t)))
      .catch(() => setHasGoogleToken(false));
    try {
      const raw = localStorage.getItem('gcal_active_user');
      if (raw) {
        const u = JSON.parse(raw);
        setGoogleUserEmail(u.email || null);
      }
    } catch {}
  }, []);

  const handleConnectGoogle = async () => {
    setIsConnectingGoogle(true);
    try {
      const { user, accessToken } = await googleSignIn();
      setGoogleUserEmail(user.email);
      setHasGoogleToken(Boolean(accessToken));
      notifySuccess('Đã kết nối Google Calendar!', `Đã liên kết với tài khoản ${user.email}`);
    } catch (err: any) {
      console.error('Google Sign-In failed:', err);
      notifyError('Lỗi kết nối Google', err?.message || 'Không thể đăng nhập tài khoản Google.');
    } finally {
      setIsConnectingGoogle(false);
    }
  };

  const [extraExerciseId, setExtraExerciseId] = useState('');
  const [isSessionMinimized, setIsSessionMinimized] = useState<boolean>(false);
  const [activeMesoWeek, setActiveMesoWeek] = useState<number>(() => {
    try {
      const saved = accountStorage.getItem('vortexcal_active_mesocycle_week');
      return saved ? parseInt(saved, 10) : 1;
    } catch {
      return 1;
    }
  });

  useEffect(() => {
    const handleMesoChange = () => {
      try {
        const saved = accountStorage.getItem('vortexcal_active_mesocycle_week');
        if (saved) setActiveMesoWeek(parseInt(saved, 10));
      } catch {
        // ignore
      }
    };
    window.addEventListener('vortexcal_meso_week_changed', handleMesoChange);
    return () => window.removeEventListener('vortexcal_meso_week_changed', handleMesoChange);
  }, []);

  // CTG Active Phase
  const ctgActivePhase = useMemo(() => {
    if (!ctgPeriodizedRoadmap || !ctgPeriodizedRoadmap.phases?.length) return null;
    if (ctgPeriodizedRoadmap.activePhaseId && ctgPeriodizedRoadmap.activePhaseId !== 'none') {
      const found = ctgPeriodizedRoadmap.phases.find((p) => p.id === ctgPeriodizedRoadmap.activePhaseId);
      if (found) return found;
    }
    const current = ctgPeriodizedRoadmap.phases.find((p) => p.isCurrent);
    return current || ctgPeriodizedRoadmap.phases[0] || null;
  }, [ctgPeriodizedRoadmap]);

  // User preference to show/hide CTG Phase Guidance Banner (respecting users with existing routines)
  const [showCtgGuidance, setShowCtgGuidance] = useState<boolean>(() => {
    try {
      const saved = accountStorage.getItem('vortexcal_show_ctg_training_guidance');
      if (saved !== null) {
        return saved === 'true';
      }
      return true;
    } catch {
      return true;
    }
  });

  const handleToggleCtgGuidance = (visible: boolean) => {
    setShowCtgGuidance(visible);
    try {
      accountStorage.setItem('vortexcal_show_ctg_training_guidance', String(visible));
    } catch {}
    if (!visible) {
      notifyInfo(
        lang === 'vi' ? 'Đã ẩn gợi ý giai đoạn' : 'ZENOX Guidance hidden',
        lang === 'vi'
          ? 'Gợi ý đã được thu gọn để không làm phiền lịch tập của bạn. Bấm "Gợi ý ZENOX" để mở lại.'
          : 'Guidance hidden to keep your routine clear. Click "ZENOX Guidance" to view anytime.'
      );
    }
  };

  // Combined Exercises & Lookup
  const allExercises = useMemo(() => [...EXERCISES, ...customExercises], [customExercises]);
  const getExercise = useCallback((id: string) => exerciseById(id, customExercises), [customExercises]);
  const mobileLayout = useMobileWorkoutLayout();
  const activitySnapshot = useMemo(() => activeSession
    ? workoutActivitySnapshot(activeSession, getExercise, runningRestEnd, lang)
    : null, [activeSession, getExercise, runningRestEnd, lang]);
  const activityPayload = activitySnapshot ? JSON.stringify(activitySnapshot) : '';
  const nextSetExercise = activitySnapshot?.next?.exercise;
  const nextSetPosition = activitySnapshot?.next?.position;
  const nextSetTarget = activitySnapshot?.next?.target;
  const restReadyTitle = lang === 'vi' ? 'Hết giờ nghỉ · Vào hiệp tiếp' : 'Rest complete · Next set';
  const restReadyBody = nextSetExercise && nextSetPosition
    ? [nextSetExercise, nextSetPosition, nextSetTarget].filter(Boolean).join(' · ')
    : lang === 'vi' ? 'Bạn có thể quay lại buổi tập.' : 'You can return to your workout.';
  const restEndsAt = currentRest?.endsAt;
  useEffect(() => {
    if (restEndsAt && restEndsAt > Date.now()) {
      void scheduleWorkoutRestNotification(restEndsAt, restReadyTitle, restReadyBody);
    }
  }, [restEndsAt, restReadyTitle, restReadyBody]);
  useEffect(() => {
    const publish = () => { if (!document.hidden) publishWorkoutActivity(activityPayload); };
    publish();
    document.addEventListener('visibilitychange', publish);
    return () => document.removeEventListener('visibilitychange', publish);
  }, [activityPayload]);
  useEffect(() => {
    const resume = () => setIsSessionMinimized(false);
    window.addEventListener('zenox-show-training', resume);
    return () => window.removeEventListener('zenox-show-training', resume);
  }, []);
  const historyOptions = useMemo(() => {
    const exercises = new Map<string, string>();
    const routines = new Map<string, string>();
    for (const session of filterTrainingHistory(workoutSessions, {})) {
      const routineKey = session.sessionId ? `id:${session.sessionId}` : `title:${session.title}`;
      if (!routines.has(routineKey)) routines.set(routineKey, session.title);
      if (isLegacyQuickWorkoutLog(session)) continue;
      for (const set of session.sets) {
        if (isValidWorkoutSet(set) && !exercises.has(set.exerciseId)) {
          exercises.set(set.exerciseId, getExercise(set.exerciseId)?.name ?? set.exerciseId);
        }
      }
    }
    const sorted = (options: Map<string, string>) => [...options].sort((a, b) => a[1].localeCompare(b[1], 'vi'));
    return { exercises: sorted(exercises), routines: sorted(routines) };
  }, [getExercise, workoutSessions]);
  const visibleHistory = useMemo(() => filterTrainingHistory(workoutSessions, {
    day: selectedDayFilter, month: historyMonth, exerciseId: historyExercise, routine: historyRoutine,
  }), [workoutSessions, selectedDayFilter, historyMonth, historyExercise, historyRoutine]);
  const hasHistoryFilter = Boolean(selectedDayFilter || historyMonth || historyExercise || historyRoutine);
  const [historyLimit, setHistoryLimit] = useState(20);
  const [editingHistory, setEditingHistory] = useState<WorkoutSession | null>(null);
  useEffect(() => setHistoryLimit(20), [selectedDayFilter, historyMonth, historyExercise, historyRoutine]);
  const historyTotals = useMemo(
    () => summarizeTrainingHistory(visibleHistory, historyExercise),
    [visibleHistory, historyExercise],
  );
  const exportHistory = () => {
    const csv = buildTrainingHistoryCsv(visibleHistory, historyExercise, (id) => getExercise(id)?.name ?? id);
    downloadWorkoutFile('zenox-lich-su-tap.csv', csv, 'text/csv;charset=utf-8');
  };

  // Custom Exercise Modal state
  const [showAddExerciseModal, setShowAddExerciseModal] = useState(false);
  const [newExName, setNewExName] = useState('');
  const [newExMuscle, setNewExMuscle] = useState<MuscleGroup>('chest');
  const [newExEquipment, setNewExEquipment] = useState('Dumbbell');
  const [newExCue, setNewExCue] = useState('');

  // Active Split Template
  const [currentSplit, setCurrentSplit] = useState<RoutineSplitTemplate>('upper_lower');

  // Workout History details state
  const [expandedWorkoutId, setExpandedWorkoutId] = useState<string | null>(null);
  const [confirmDeleteHistoryId, setConfirmDeleteHistoryId] = useState<string | null>(null);
  const [confirmDeleteCustomExId, setConfirmDeleteCustomExId] = useState<string | null>(null);
  const [confirmOptimalSplit, setConfirmOptimalSplit] = useState(false);

  // Custom Plan Creation / Edit Modal state
  const [showAddPlanModal, setShowAddPlanModal] = useState(false);
  const [editingPlanSessionId, setEditingPlanSessionId] = useState<string | null>(null);
  const [confirmDeletePlanId, setConfirmDeletePlanId] = useState<string | null>(null);
  const [confirmClearAllPlans, setConfirmClearAllPlans] = useState(false);
  const [planTitle, setPlanTitle] = useState('');
  const [planDayOfWeek, setPlanDayOfWeek] = useState('Thứ 2');
  const [planPrescriptions, setPlanPrescriptions] = useState<
    Array<{ exerciseId: string; sets: number; reps: string; rpe: number; restSeconds: number }>
  >([
    { exerciseId: 'bench-press', sets: 4, reps: '8-10', rpe: 8, restSeconds: 90 },
    { exerciseId: 'incline-dumbbell-press', sets: 3, reps: '10-12', rpe: 8, restSeconds: 75 },
  ]);

  const openCreatePlanModal = useCallback((dayOfWeek = 'Thứ 2') => {
    setEditingPlanSessionId(null);
    setPlanTitle('');
    setPlanDayOfWeek(dayOfWeek);
    setPlanPrescriptions([
      { exerciseId: 'bench-press', sets: 4, reps: '8-10', rpe: 8, restSeconds: 90 },
      { exerciseId: 'incline-dumbbell-press', sets: 3, reps: '10-12', rpe: 8, restSeconds: 75 },
    ]);
    setShowAddPlanModal(true);
  }, []);

  const openEditPlanModal = useCallback((session: PlannedSession) => {
    setEditingPlanSessionId(session.id);
    setPlanTitle(session.title);
    setPlanDayOfWeek(session.dayOfWeek || 'Thứ 2');
    setPlanPrescriptions(
      session.prescriptions.length > 0
        ? session.prescriptions.map((p) => ({ ...p }))
        : [{ exerciseId: 'bench-press', sets: 3, reps: '8-12', rpe: 8, restSeconds: 90 }]
    );
    setShowAddPlanModal(true);
  }, []);

  const handleDuplicatePlanSession = useCallback(
    (session: PlannedSession) => {
      const cloned: PlannedSession = {
        ...session,
        id: `plan-${Date.now()}`,
        title: `${session.title} (Bản sao)`,
        prescriptions: session.prescriptions.map((p) => ({ ...p })),
      };
      onAddPlannedSession?.(cloned);
      setScheduledBanner(`Đã nhân bản buổi tập "${session.title}".`);
      setTimeout(() => setScheduledBanner(null), 3000);
    },
    [onAddPlannedSession]
  );

  const handleClearAllPlans = useCallback(() => {
    if (onClearAllPlannedSessions) {
      onClearAllPlannedSessions();
    } else if (onDeletePlannedSession) {
      plannedSessions.forEach((s) => onDeletePlannedSession(s.id));
    }
    setCurrentSplit('custom');
    setConfirmClearAllPlans(false);
    setScheduledBanner('Đã xóa toàn bộ lịch tập. Bạn có thể tự tạo lịch mới theo ý mình!');
    setTimeout(() => setScheduledBanner(null), 4000);
  }, [onClearAllPlannedSessions, onDeletePlannedSession, plannedSessions]);

  const prs = personalRecords(workoutSessions);

  // Active session timers
  const activeStartedAt = activeSession?.startedAt;
  useEffect(() => {
    if (activeStartedAt === undefined) return;
    return pulseWhileVisible(() => setClockNow(Date.now()), 1000);
  }, [activeStartedAt]);

  useEffect(() => {
    if (!restReady || restEndsAt === undefined || document.hidden || announcedRestEnd.current === restEndsAt) return;
    announcedRestEnd.current = restEndsAt;
    if (clockNow - restEndsAt <= 1500 && !Capacitor.isNativePlatform()) playNotificationSound();
    if (!mobileLayout || isSessionMinimized) {
      notify('info', restReadyTitle, restReadyBody, { playSound: false, saveToHistory: false });
    }
  }, [clockNow, restReady, restEndsAt, mobileLayout, isSessionMinimized, restReadyTitle, restReadyBody]);

  const stopRestTimer = () => {
    setRestTimer(null);
    void cancelRestTimerNotification();
  };

  const startRestTimer = (seconds: number, setKey?: string) => {
    if (!activeSession || !Number.isFinite(seconds) || seconds <= 0) return;
    if (!Capacitor.isNativePlatform()) prepareNotificationSound();
    const now = Date.now();
    setClockNow(now);
    setRestTimer({ sessionStartedAt: activeSession.startedAt, endsAt: now + seconds * 1000, setKey });
  };

  const adjustRestTimer = (deltaSeconds: number) => {
    const now = Date.now();
    const endsAt = adjustWorkoutRestDeadline(currentRest?.endsAt, now, deltaSeconds);
    if (!currentRest || endsAt === undefined) return;
    setClockNow(now);
    setRestTimer({ ...currentRest, endsAt });
    if (endsAt === now) void cancelRestTimerNotification();
  };

  const handleApplyReadinessAdjustment = (adjustmentPct: number) => {
    if (adjustmentPct === 0) {
      notifyInfo('Giữ nguyên giáo án', 'Khối lượng và cường độ được giữ nguyên theo đúng kê đơn cơ sở.');
      return;
    }

    if (adjustmentPct < 0) {
      const todayStr = todayString();
      const targetSession =
        plannedWorkoutDates(plannedSessions, startOfWeek(todayStr), addDays)
          .find((item) => item.date === todayStr)?.session ||
        plannedSessions[0];
      const scale = Math.max(0.5, 1 + adjustmentPct / 100);

      if (targetSession && onUpdatePlannedSession) {
        onUpdatePlannedSession({
          ...targetSession,
          prescriptions: targetSession.prescriptions.map((p) => ({
            ...p,
            sets: Math.max(1, Math.round(p.sets * scale)),
            rpe: Math.max(5, Math.round((p.rpe - 1) * 10) / 10),
          })),
        });
      }

      // Sync deload / recovery note onto today's Zenox Calendar when fatigue triggers volume cut
      if (adjustmentPct <= -20 && onBatchScheduleToCalendar) {
        const res = resolveNonConflictingSlot(todayStr, '17:30', 45, events, {
          minHour: 6,
          maxHour: 23,
          bufferMinutes: 10,
        });
        if (res.status !== 'conflict') {
          onBatchScheduleToCalendar([
            {
              id: `ctg-deload-${Date.now()}`,
              title: `🧘 [Deload ${adjustmentPct}%] ${targetSession ? targetSession.title : 'Giảm tải phục hồi'}`,
              description: `Autoregulation Red-Zone (${adjustmentPct}% volume, hạ 1 RPE) để bảo vệ hệ thần kinh trung ương (CNS).`,
              startDate: todayStr,
              startTime: res.startTime,
              endDate: todayStr,
              endTime: res.endTime,
              allDay: false,
              calendarId: 'health',
              color: '#F43F5E',
              type: 'event',
              isCompleted: false,
              createdAt: Date.now(),
            },
          ]);
        }
      }

      setScheduledBanner(
        `Đã kích hoạt Autoregulation: Giảm ${Math.abs(adjustmentPct)}% thể tích${targetSession ? ` cho buổi "${targetSession.title}"` : ''}${adjustmentPct <= -20 && onBatchScheduleToCalendar ? ' và đồng bộ ghi chú Deload sang Lịch Zenox' : ''}!`
      );
      setTimeout(() => setScheduledBanner(null), 5000);
      notifySuccess(
        'Đã kích hoạt Autoregulation!',
        `Đã tự động giảm ${Math.abs(adjustmentPct)}% số hiệp tập${targetSession ? ` của "${targetSession.title}"` : ''} để cơ thể phục hồi tối ưu.`
      );
    } else {
      setScheduledBanner(
        `Trạng thái đỉnh cao (+${adjustmentPct}%)! Bạn có thể tự tin thêm 1 hiệp làm việc hoặc tăng 1-2.5kg cho bài compound chính hôm nay!`
      );
      setTimeout(() => setScheduledBanner(null), 5000);
      notifySuccess(
        'Sẵn sàng bứt phá PR!',
        'Cơ thể và hệ thần kinh đang ở trạng thái tối ưu (Green Zone).'
      );
    }
  };

  const handleStartActiveSession = (session: PlannedSession, date = todayString()) => {
    if (activeSession) {
      setIsSessionMinimized(false);
      return;
    }
    if (date > todayString()) return;
    const weekPlan = calculateMesocycleWeekPlan(activeMesoWeek);
    const initialSets: ActiveSessionState['sets'] = {};
    const effectivePrescriptions = session.prescriptions.map((p) => {
      // If Deload week (Week 5), cut sets by ~45%
      const setsCount = activeMesoWeek === 5 ? Math.max(2, Math.round(p.sets * 0.55)) : p.sets;
      return { ...p, sets: setsCount };
    });

    effectivePrescriptions.forEach((p) => {
      const defaultReps = parseInt(p.reps) || 10;
      for (let i = 0; i < p.sets; i++) {
        initialSets[`${p.exerciseId}-${i}`] = {
          weightKg: 0,
          reps: defaultReps,
          completed: false,
          setType: i === 0 && p.sets > 3 ? 'warmup' : 'normal',
          rpe: weekPlan.targetRpe,
          rir: weekPlan.targetRir,
        };
      }
    });
    const now = Date.now();
    setActiveSession({
      planned: session,
      prescriptions: effectivePrescriptions,
      startedAt: now,
      date,
      sets: initialSets,
    });
    setClockNow(now);
    stopRestTimer();
    setIsSessionMinimized(false);
  };

  const handleAddSetToExercise = (exerciseId: string) => {
    if (!activeSession) return;
    const prescription = activeSession.prescriptions.find((item) => item.exerciseId === exerciseId);
    if (!prescription) return;
    const newIndex = prescription.sets;
    const lastKey = `${exerciseId}-${newIndex - 1}`;
    const weightKg = activeSession.sets[lastKey]?.weightKg ?? 0;
    const reps = activeSession.sets[lastKey]?.reps ?? 10;

    const nextPrescriptions = activeSession.prescriptions.map((p) =>
      p.exerciseId === exerciseId ? { ...p, sets: p.sets + 1 } : p
    );

    setActiveSession({
      ...activeSession,
      prescriptions: nextPrescriptions,
      sets: {
        ...activeSession.sets,
        [`${exerciseId}-${newIndex}`]: {
          weightKg,
          reps,
          completed: false,
        },
      },
    });
  };

  const handleRemoveSetFromExercise = (exerciseId: string, setIndex: number) => {
    if (!activeSession) return;
    const prescription = activeSession.prescriptions.find((item) => item.exerciseId === exerciseId);
    if (!prescription || prescription.sets <= 1 || setIndex < 0 || setIndex >= prescription.sets ||
        activeSession.sets[`${exerciseId}-${setIndex}`]?.completed) return;
    const nextSets = { ...activeSession.sets };
    for (let index = setIndex; index < prescription.sets - 1; index++) {
      const next = nextSets[`${exerciseId}-${index + 1}`];
      if (next) nextSets[`${exerciseId}-${index}`] = next;
      else delete nextSets[`${exerciseId}-${index}`];
    }
    delete nextSets[`${exerciseId}-${prescription.sets - 1}`];
    const restKey = currentRest?.setKey;
    if (restKey?.slice(0, restKey.lastIndexOf('-')) === exerciseId) stopRestTimer();

    const nextPrescriptions = activeSession.prescriptions.map((p) =>
      p.exerciseId === exerciseId ? { ...p, sets: Math.max(1, p.sets - 1) } : p
    );

    setActiveSession({
      ...activeSession,
      prescriptions: nextPrescriptions,
      sets: nextSets,
    });
  };

  const handleAddExerciseToActiveSession = (exerciseId: string) => {
    if (!activeSession || !exerciseId) return;
    if (activeSession.prescriptions.some((p) => p.exerciseId === exerciseId)) return;
    const defaultSets = 3;
    const defaultReps = 10;
    const newSets: Record<string, { weightKg: number; reps: number; completed: boolean }> = { ...activeSession.sets };
    for (let i = 0; i < defaultSets; i++) {
      newSets[`${exerciseId}-${i}`] = {
        weightKg: 0,
        reps: defaultReps,
        completed: false,
      };
    }
    setActiveSession({
      ...activeSession,
      structureChanged: true,
      prescriptions: [
        ...activeSession.prescriptions,
        { exerciseId, sets: defaultSets, reps: '10', rpe: 8, restSeconds: 90 },
      ],
      sets: newSets,
    });
    setExtraExerciseId('');
  };

  const handleSwapExerciseInActiveSession = (oldExerciseId: string, newExerciseId: string) => {
    if (!activeSession || !newExerciseId || oldExerciseId === newExerciseId) return;
    if (activeSession.prescriptions.some((p) => p.exerciseId === newExerciseId)) {
      notifyWarning('Bài tập đã tồn tại', 'Bài tập thay thế đã có sẵn trong buổi tập hiện tại.');
      return;
    }
    const prescription = activeSession.prescriptions.find((item) => item.exerciseId === oldExerciseId);
    if (!prescription) return;
    const oldSetKeys = Array.from({ length: prescription.sets }, (_, index) => `${oldExerciseId}-${index}`);
    if (oldSetKeys.some((key) => activeSession.sets[key]?.completed)) {
      notifyWarning('Bài tập đã có hiệp hoàn thành', 'Thêm bài khác để giữ lại các hiệp đã ghi.');
      return;
    }
    const newSets = { ...activeSession.sets };
    oldSetKeys.forEach((key, index) => {
      const val = newSets[key];
      if (val) {
        newSets[`${newExerciseId}-${index}`] = {
          ...val,
          weightKg: 0,
          completed: false,
          isPr: false,
        };
      }
      delete newSets[key];
    });
    setActiveSession({
      ...activeSession,
      structureChanged: true,
      prescriptions: activeSession.prescriptions.map((p) =>
        p.exerciseId === oldExerciseId ? { ...p, exerciseId: newExerciseId } : p
      ),
      sets: newSets,
    });
  };

  const handleMoveExerciseInActiveSession = (index: number, direction: 'up' | 'down') => {
    if (!activeSession) return;
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (
      index < 0 ||
      index >= activeSession.prescriptions.length ||
      targetIdx < 0 ||
      targetIdx >= activeSession.prescriptions.length
    ) {
      return;
    }
    const nextPrescriptions = [...activeSession.prescriptions];
    const [moved] = nextPrescriptions.splice(index, 1);
    nextPrescriptions.splice(targetIdx, 0, moved);
    setActiveSession({
      ...activeSession,
      structureChanged: true,
      prescriptions: nextPrescriptions,
    });
  };

  const handleUpdateSet = (exerciseId: string, setIndex: number, weightKg: number, reps: number) => {
    if (!activeSession) return;
    const key = `${exerciseId}-${setIndex}`;
    setActiveSession({
      ...activeSession,
      sets: {
        ...activeSession.sets,
        [key]: {
          ...(activeSession.sets[key] || { completed: false }),
          weightKg: Number.isFinite(weightKg) ? Math.max(0, weightKg) : 0,
          reps: Number.isFinite(reps) ? Math.max(0, Math.floor(reps)) : 0,
        },
      },
    });
  };

  const handleToggleSet = (exerciseId: string, setIndex: number, restSeconds: number) => {
    if (!activeSession) return;
    const key = `${exerciseId}-${setIndex}`;
    const cur = activeSession.sets[key];
    if (!cur || (!cur.completed && !isValidWorkoutSet(cur))) return;
    const willBeCompleted = !cur.completed;
    const curPr = prs[exerciseId]?.weightKg || 0;
    const bestInSession = activeSession.prescriptions
      .find((item) => item.exerciseId === exerciseId)?.sets ?? 0;
    const alreadyLifted = Array.from({ length: bestInSession }, (_, index) =>
      activeSession.sets[`${exerciseId}-${index}`]
    ).some((set) => set?.completed && set.setType !== 'warmup' && set.weightKg >= cur.weightKg);
    const isNewPr = willBeCompleted && cur.setType !== 'warmup' && cur.weightKg > curPr && curPr > 0 && !alreadyLifted;

    const updatedSession = {
      ...activeSession,
      sets: {
        ...activeSession.sets,
        [key]: {
          ...cur,
          completed: willBeCompleted,
          isPr: isNewPr,
        },
      },
    };
    setActiveSession(updatedSession);

    if (willBeCompleted) {
      if (isNewPr) {
        triggerHaptic('success');
        notifySuccess('Kỷ Lục Mới (PR)! ⭐', `Chúc mừng! Bạn đã vượt kỷ lục bài này với mức tạ ${cur.weightKg}kg!`);
      } else {
        triggerHaptic('light');
      }
      if (workoutActivitySnapshot(updatedSession, getExercise, undefined, lang).next) {
        startRestTimer(restPreset ?? (restSeconds || 90), key);
      } else {
        stopRestTimer();
      }
    } else if (currentRest?.setKey === key) {
      stopRestTimer();
    }
  };

  const handleCycleSetType = (exerciseId: string, setIndex: number) => {
    if (!activeSession) return;
    const key = `${exerciseId}-${setIndex}`;
    const cur = activeSession.sets[key];
    if (!cur || cur.completed) return;
    const types: ('normal' | 'warmup' | 'dropset' | 'failure')[] = ['normal', 'warmup', 'dropset', 'failure'];
    const curIdx = types.indexOf(cur.setType || 'normal');
    const nextType = types[(curIdx + 1) % types.length];
    setActiveSession({
      ...activeSession,
      sets: {
        ...activeSession.sets,
        [key]: {
          ...cur,
          setType: nextType,
        },
      },
    });
  };

  const handleUpdateRir = (exerciseId: string, setIndex: number, rir: number | undefined) => {
    if (rir !== undefined && (!Number.isFinite(rir) || rir < 0 || rir > 10)) return;
    const key = `${exerciseId}-${setIndex}`;
    setActiveSession((session) => {
      const current = session?.sets[key];
      if (!session || !current || current.completed) return session;
      const { rpe: _rpe, rir: _rir, ...set } = current;
      return {
        ...session,
        sets: {
          ...session.sets,
          [key]: rir === undefined ? set : { ...set, rpe: 10 - rir, rir },
        },
      };
    });
  };

  const handleCopyPrevSet = (exerciseId: string, setIndex: number) => {
    if (!activeSession || setIndex <= 0) return;
    const prevKey = `${exerciseId}-${setIndex - 1}`;
    const prev = activeSession.sets[prevKey];
    if (prev) {
      handleUpdateSet(exerciseId, setIndex, prev.weightKg, prev.reps);
    }
  };

  const handleApplyPreviousWorkoutSet = (exerciseId: string, setIndex: number, previous: SetLog) => {
    const key = `${exerciseId}-${setIndex}`;
    setActiveSession((session) => {
      const current = session?.sets[key];
      if (!session || !current || current.completed || !isValidWorkoutSet(previous)) return session;
      const rir = workoutSetRir(previous);
      return {
        ...session,
        sets: {
          ...session.sets,
          [key]: {
            ...current, weightKg: previous.weightKg, reps: previous.reps,
            ...(rir === undefined ? {} : { rpe: previous.rpe ?? 10 - rir, rir }),
          },
        },
      };
    });
  };

  const handleApplyPreviousExercise = (exerciseId: string, previous: ReadonlyMap<number, SetLog>) => {
    setActiveSession((session) => {
      const prescription = session?.prescriptions.find((item) => item.exerciseId === exerciseId);
      if (!session || !prescription) return session;
      const sets = { ...session.sets };
      for (let index = 0; index < prescription.sets; index++) {
        const key = `${exerciseId}-${index}`;
        const current = sets[key];
        const old = previous.get(index);
        if (current && !current.completed && old && isValidWorkoutSet(old) &&
            (old.setType ?? 'normal') === (current.setType ?? 'normal')) {
          sets[key] = { ...current, weightKg: old.weightKg, reps: old.reps };
        }
      }
      return { ...session, sets };
    });
  };

  const handleApplyQuickScale = (
    exerciseId: string,
    setIndex: number,
    factor: number,
    targetSetType?: 'normal' | 'warmup' | 'dropset' | 'failure'
  ) => {
    if (!activeSession) return;
    const pres = activeSession.prescriptions.find((p) => p.exerciseId === exerciseId);
    const setCount = pres?.sets || 1;
    const safeIdx = Math.max(0, Math.min(setIndex, setCount - 1));
    const key = `${exerciseId}-${safeIdx}`;
    const cur = activeSession.sets[key];
    if (!cur || cur.completed) return;

    let refWeight = cur.weightKg || prs[exerciseId]?.weightKg || 0;
    if (targetSetType === 'dropset' && safeIdx > 0) {
      const prevSet = activeSession.sets[`${exerciseId}-${safeIdx - 1}`];
      if (prevSet && prevSet.weightKg > refWeight) {
        refWeight = prevSet.weightKg;
      }
    } else if (targetSetType === 'warmup') {
      let maxWorking = 0;
      for (let i = 0; i < setCount; i++) {
        const st = activeSession.sets[`${exerciseId}-${i}`];
        if (st && st.setType !== 'warmup' && st.weightKg > maxWorking) {
          maxWorking = st.weightKg;
        }
      }
      if (maxWorking > 0) {
        refWeight = maxWorking;
      } else if (prs[exerciseId]?.weightKg && cur.setType === 'warmup') {
        refWeight = prs[exerciseId].weightKg;
      }
    }

    const newWeight = Math.max(0, Math.round(refWeight * factor * 2) / 2);
    setActiveSession({
      ...activeSession,
      sets: {
        ...activeSession.sets,
        [key]: {
          ...cur,
          weightKg: newWeight,
          ...(targetSetType ? { setType: targetSetType } : {}),
        },
      },
    });
  };

  const handleApplyDeloadWeek = () => {
    if (plannedSessions.length === 0) return;

    plannedSessions.forEach((session) => {
      const updatedPrescriptions = session.prescriptions.map((p) => ({
        ...p,
        sets: Math.max(2, Math.round(p.sets * 0.6)),
      }));
      onUpdatePlannedSession?.({
        ...session,
        prescriptions: updatedPrescriptions,
      });
    });

    notifySuccess('Đã kích hoạt Tuần Deload!', 'Các bài tập đã được giảm số hiệp (-40%). Hãy tập trung vào kỹ thuật, kiểm soát nhịp tạ và phục hồi!');
  };

  const handleFinishActiveSession = (sessionRpe?: number) => {
    if (!activeSession || finishingSession.current === activeSession.startedAt) return;
    const sets = collectCompletedWorkoutSets(activeSession);
    if (sets.length === 0) return;
    finishingSession.current = activeSession.startedAt;
    const today = activeSession.date ?? formatDateString(new Date(activeSession.startedAt));
    const recordingKey = `live-${activeSession.startedAt}-${activeSession.planned.id}`;
    if (workoutSessions.some((item) => item.recordingKey === recordingKey)) {
      setActiveSession(null);
      stopRestTimer();
      return;
    }
    const burnedKcal = gymCalories(sets, userWeightKg);

    onLogWorkoutSession({
      date: today,
      recordingKey,
      sessionId: activeSession.planned.id,
      title: activeSession.planned.title,
      startedAt: activeSession.startedAt,
      finishedAt: Date.now(),
      sets,
      ...(sessionRpe !== undefined && Number.isInteger(sessionRpe) && sessionRpe >= 1 && sessionRpe <= 10 ? { sessionRpe } : {}),
      note: activeSession.note?.trim() ||
        `Tập trực tiếp với đồng hồ nghỉ: ${Math.round(elapsedSeconds / 60)} phút, hoàn thành ${sets.length} hiệp, đốt ~${burnedKcal} kcal.`,
    });

    // Auto-sync burned calories to Health Day Log
    if (onUpsertHealthLog) {
      const existing = (healthLogs || []).find((l) => l.date === today);
      const prevBurn = existing?.caloriesBurned || 0;
      onUpsertHealthLog({
        ...(existing || { date: today, source: 'manual' }),
        caloriesBurned: prevBurn + burnedKcal,
        date: today,
        source: 'manual',
      });
    }

    if (autoScheduleOnFinish && onScheduleSessionToCalendar) {
      onScheduleSessionToCalendar(activeSession.planned.title, today, '#E11D48');
    }

    if (activeSession.structureChanged && onUpdatePlannedSession) {
      setPendingPlanSync({
        planned: activeSession.planned,
        updatedPrescriptions: activeSession.prescriptions,
      });
    }
    setActiveSession(null);
    stopRestTimer();
    setScheduledBanner(`Xuất sắc! Đã hoàn thành buổi tập "${activeSession.planned.title}" (+${burnedKcal} kcal tiêu hao)!`);
    setTimeout(() => setScheduledBanner(null), 4000);
    notifySuccess('Xuất sắc! Hoàn thành buổi tập!', `Đã hoàn thành "${activeSession.planned.title}" (+${burnedKcal} kcal tiêu hao)!`);
  };

  const activeWorkoutStats = useMemo(() => {
    if (!activeSession) return { completedCount: 0, totalCount: 0 };
    return {
      completedCount: collectCompletedWorkoutSets(activeSession).length,
      totalCount: Object.keys(activeSession.sets).length,
    };
  }, [activeSession]);


  const measuredWorkouts = useMemo(() => workoutSessions
    .filter((session) => !isLegacyQuickWorkoutLog(session))
    .map((session) => ({ ...session, sets: session.sets.filter((set) => set.setType !== 'warmup' && isValidWorkoutSet(set)) })),
  [workoutSessions]);

  const volumeData = useMemo(() => {
    const raw = weeklyVolume(measuredWorkouts, 4, todayString());
    return raw.map((r, i) => ({
      label: `T${i + 1} (${r.weekStart.slice(5)})`,
      value: r.volume,
      color: i === raw.length - 1 ? '#2563EB' : '#2f86e8',
    }));
  }, [measuredWorkouts]);

  const muscleSets = useMemo(() => {
    return setsByMuscle(measuredWorkouts, allExercises);
  }, [measuredWorkouts, allExercises]);

  // CTG & Renaissance Periodization Muscle Volume Landmarks
  const muscleVolumeLandmarks = useMemo(() => {
    return calculateMuscleVolumeLandmarks(measuredWorkouts, 7);
  }, [measuredWorkouts]);

  const monthCalendarData = useMemo(() => {
    const [yStr, mStr] = calendarMonth.split('-');
    const year = Number(yStr);
    const month = Number(mStr);
    const firstDayOfWeek = new Date(year, month - 1, 1).getDay(); // 0 is Sunday
    const daysInMonth = new Date(year, month, 0).getDate();

    const workoutByDate = new Map<string, WorkoutSession[]>();
    workoutSessions.forEach((w) => {
      const arr = workoutByDate.get(w.date) || [];
      arr.push(w);
      workoutByDate.set(w.date, arr);
    });

    const sportByDate = new Map<string, SportSession[]>();
    sportSessions.forEach((s) => {
      const arr = sportByDate.get(s.date) || [];
      arr.push(s);
      sportByDate.set(s.date, arr);
    });

    const days = [];
    const startOffset = (firstDayOfWeek + 6) % 7; // Monday as 0
    for (let i = 0; i < startOffset; i++) {
      days.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dStr = `${calendarMonth}-${String(d).padStart(2, '0')}`;
      const ws = workoutByDate.get(dStr) || [];
      const ss = sportByDate.get(dStr) || [];
      days.push({
        dayNumber: d,
        dateStr: dStr,
        hasWorkout: ws.length > 0,
        hasSport: ss.length > 0,
        workouts: ws,
        sports: ss,
        isToday: dStr === todayString(),
      });
    }

    const totalTrainedDaysInMonth = days.filter((d) => d && (d.hasWorkout || d.hasSport)).length;

    return {
      year,
      month,
      days,
      daysInMonth,
      totalTrainedDaysInMonth,
      monthLabel: `Tháng ${month}/${year}`,
    };
  }, [calendarMonth, workoutSessions, sportSessions]);

  const workoutStreak = useMemo(() => {
    const dateSet = new Set([
      ...workoutSessions.map((w) => w.date),
      ...sportSessions.map((s) => s.date),
    ]);
    let streak = 0;
    const d = new Date();
    const today = todayString();
    if (!dateSet.has(today)) {
      d.setDate(d.getDate() - 1);
    }
    while (dateSet.has(d.toISOString().slice(0, 10))) {
      streak++;
      d.setDate(d.getDate() - 1);
    }
    return streak;
  }, [workoutSessions, sportSessions]);

  const handleShiftCalendarMonth = (delta: number) => {
    const [yStr, mStr] = calendarMonth.split('-');
    const d = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
    const newMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    setCalendarMonth(newMonth);
  };

  const handleSavePastWorkout = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pastTitle.trim() || !pastDate) return;

    const burnedKcal = Number(pastBurnedKcal) || 220;
    const sets = [
      {
        id: `s-${Date.now()}-1`,
        exerciseId: 'bench-press',
        setIndex: 0,
        weightKg: 50,
        reps: 10,
      },
    ];

    onLogWorkoutSession({
      date: pastDate,
      title: pastTitle.trim(),
      startedAt: Date.now() - (Number(pastDuration) || 50) * 60_000,
      finishedAt: Date.now(),
      sets,
      note: pastNotes.trim() || `Tập ${pastDuration} phút, đốt ~${burnedKcal} kcal.`,
    });

    if (onUpsertHealthLog) {
      const existing = (healthLogs || []).find((l) => l.date === pastDate);
      const prevBurn = existing?.caloriesBurned || 0;
      onUpsertHealthLog({
        ...(existing || { date: pastDate, source: 'manual' }),
        caloriesBurned: prevBurn + burnedKcal,
        date: pastDate,
        source: 'manual',
      });
    }

    setShowLogPastWorkoutModal(false);
    setScheduledBanner(`Đã ghi nhận buổi tập "${pastTitle.trim()}" cho ngày ${pastDate} (+${burnedKcal} kcal)!`);
    setTimeout(() => setScheduledBanner(null), 4000);
    notifySuccess('Đã lưu buổi tập!', `Đã ghi nhận "${pastTitle.trim()}" cho ngày ${pastDate} (+${burnedKcal} kcal)!`);
  };

  const handleSchedule = async (session: PlannedSession, date?: string) => {
    const targetDateStr = date ?? plannedWorkoutDates([session], startOfWeek(todayString()), addDays)[0].date;

    const resolution = resolveNonConflictingSlot(targetDateStr, '17:30', 75, events, {
      maxHour: 23,
      bufferMinutes: 15,
    });

    if (resolution.status === 'conflict') {
      const names = resolution.remainingConflicts
        .map((c) => `"${c.title}" (${c.startTime}–${c.endTime})`)
        .join(', ');
      notifyWarning('Lên lịch (đang trùng giờ)', `Ngày ${targetDateStr} trùng với ${names}.`);
    }

    const newEvent: CalendarEvent = {
      id: `scheduled-wo-${Date.now()}`,
      title: `[ZENOX] ${session.title}`,
      description: `Giáo án ZENOX (${session.dayOfWeek || 'Buổi tập'}):\n${session.prescriptions.map((p) => `• ${p.exerciseId} (${p.sets}x${p.reps})`).join('\n')}\nĐã lên lịch tối ưu bởi ZENOX.`,
      startDate: targetDateStr,
      startTime: resolution.startTime,
      endDate: targetDateStr,
      endTime: resolution.endTime,
      allDay: false,
      calendarId: 'health',
      color: '#E11D48',
      type: 'event',
      isCompleted: false,
      createdAt: Date.now(),
    };

    if (onBatchScheduleToCalendar) {
      await onBatchScheduleToCalendar([newEvent]);
    } else if (onScheduleSessionToCalendar) {
      onScheduleSessionToCalendar(session.title, targetDateStr, '#E11D48');
    }

    if (resolution.status === 'shifted') {
      const avoided = resolution.conflictingEvents.map((e) => e.title).join(', ');
      setScheduledBanner(
        `Đã tự dời "${session.title}" sang ${resolution.startTime}–${resolution.endTime} ngày ${targetDateStr} để tránh trùng "${avoided}".`
      );
      notifyWarning(
        'Đã tự dời né trùng lịch',
        `Khung 17:30 trùng "${avoided}" nên "${session.title}" được xếp sang ${resolution.startTime}–${resolution.endTime}.`
      );
    } else {
      setScheduledBanner(
        `Đã lên lịch "${session.title}" vào ngày ${targetDateStr} (${resolution.startTime} - ${resolution.endTime})!`
      );
      notifySuccess(
        'Đã lên lịch thành công!',
        `"${session.title}" vào ${session.dayOfWeek || 'Lịch'} (${targetDateStr}) ${resolution.startTime} - ${resolution.endTime}.`
      );
    }
    setTimeout(() => setScheduledBanner(null), 5000);
  };

  const handleScheduleFullWeek = async () => {
    if (plannedSessions.length === 0) return;
    if (!onBatchScheduleToCalendar && !onScheduleSessionToCalendar) return;

    const newEvents: CalendarEvent[] = [];
    const scheduledSoFar: CalendarEvent[] = [];
    let shiftedCount = 0;
    const conflictSummary: string[] = [];

    plannedWorkoutDates(plannedSessions, startOfWeek(todayString()), addDays).forEach(({ session, date: dateStr }, idx) => {

      const resolution = resolveNonConflictingSlot(
        dateStr,
        '17:30',
        75,
        [...events, ...scheduledSoFar],
        { maxHour: 23, bufferMinutes: 15 }
      );

      if (resolution.status === 'shifted') shiftedCount++;
      if (resolution.status === 'conflict') {
        const names = resolution.remainingConflicts.map((c) => c.title).join(', ');
        conflictSummary.push(`${dateStr} (${session.title} ↔ ${names})`);
      }

      const ev: CalendarEvent = {
        id: `scheduled-wo-${Date.now()}-${idx}`,
        title: `[ZENOX] ${session.title}`,
        description: `Giáo án ZENOX (${session.dayOfWeek || 'Buổi tập'}):\n${session.prescriptions.map((p) => `• ${p.exerciseId} (${p.sets}x${p.reps})`).join('\n')}`,
        startDate: dateStr,
        startTime: resolution.startTime,
        endDate: dateStr,
        endTime: resolution.endTime,
        allDay: false,
        calendarId: 'health',
        color: '#E11D48',
        type: 'event',
        isCompleted: false,
        createdAt: Date.now(),
      };
      newEvents.push(ev);
      scheduledSoFar.push(ev);
    });

    if (conflictSummary.length > 0) {
      notifyWarning('Đồng bộ có lịch trùng', `Có ${conflictSummary.length} buổi trùng lịch (${conflictSummary.join('; ')}).`);
    }

    if (onBatchScheduleToCalendar) {
      await onBatchScheduleToCalendar(newEvents);
    } else if (onScheduleSessionToCalendar) {
      newEvents.forEach((ev) => onScheduleSessionToCalendar(ev.title.replace(/^\[ZENOX\]\s*/, ''), ev.startDate, '#E11D48'));
    }

    const extraNote = shiftedCount > 0 ? ` (${shiftedCount} buổi được tự động dời sang giờ trống để tránh trùng lịch)` : '';
    setScheduledBanner(`Đã đồng bộ ${newEvents.length} buổi tập tuần này lên Lịch${extraNote}!`);
    if (shiftedCount > 0) {
      notifyWarning('Đồng bộ hoàn tất (có dời lịch)', `${shiftedCount}/${newEvents.length} buổi đã tự động chọn giờ trống tránh trùng lịch học/làm.`);
    } else {
      notifySuccess('Đã đồng bộ lịch tập tuần!', `Đã xếp ${newEvents.length} buổi tập đều khung giờ.`);
    }
    setTimeout(() => setScheduledBanner(null), 5000);
  };

  const handleSaveCustomExercise = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExName.trim()) return;
    onAddCustomExercise?.({
      name: newExName.trim(),
      muscle: newExMuscle,
      equipment: newExEquipment.trim() || 'Tự do',
      cue: newExCue.trim() || 'Tập trung cảm nhận cơ bắp',
      isCustom: true,
    });
    setScheduledBanner(`Đã thêm bài tập ngoài "${newExName.trim()}" vào thư viện!`);
    setTimeout(() => setScheduledBanner(null), 4000);
    setShowAddExerciseModal(false);
    setNewExName('');
    setNewExCue('');
  };

  const handleQuickLog = (session: PlannedSession, date = todayString()) => {
    const dayPlans = plannedWorkoutDates(plannedSessions, startOfWeek(date), addDays)
      .filter((item) => item.date === date).map((item) => item.session);
    if (date > todayString() || isPlannedWorkoutCompleted(session, date, workoutSessions, dayPlans)) return;
    const timestamp = date === todayString() ? Date.now() : new Date(`${date}T12:00:00`).getTime();
    onLogWorkoutSession({
      date,
      recordingKey: `checkoff-${date}-${session.id}`,
      sessionId: session.id,
      title: session.title,
      startedAt: timestamp,
      finishedAt: timestamp,
      sets: [],
      note: 'Đánh dấu đã tập, chưa nhập chi tiết hiệp.',
    });
    notifySuccess('Đã đánh dấu buổi tập', `Đã ghi nhận "${session.title}" ngày ${date}.`);
  };

  const handleAddSport = (e: React.FormEvent) => {
    e.preventDefault();
    const dur = Number(sportDuration);
    if (!dur || dur <= 0) return;

    const burnedKcal = sportCalories({ type: sportType, durationMin: dur } as SportSession, userWeightKg) || 160;

    onAddSportSession({
      date: sportDate,
      type: sportType,
      durationMin: dur,
      note: sportNote.trim() || undefined,
    });

    if (onUpsertHealthLog) {
      const existing = (healthLogs || []).find((l) => l.date === sportDate);
      const prevBurn = existing?.caloriesBurned || 0;
      onUpsertHealthLog({
        ...(existing || { date: sportDate, source: 'manual' }),
        caloriesBurned: prevBurn + burnedKcal,
        date: sportDate,
        source: 'manual',
      });
    }

    setShowSportModal(false);
    setSportNote('');
    setScheduledBanner(`Đã thêm buổi "${SPORT_LABEL[sportType]}" (${dur} phút, +${burnedKcal} kcal)!`);
    setTimeout(() => setScheduledBanner(null), 4000);
    notifySuccess('Đã lưu tập luyện thể thao!', `Buổi tập "${SPORT_LABEL[sportType]}" (${dur} phút, +${burnedKcal} kcal) đã được lưu.`);
  };

  const filteredExercises = allExercises.filter(
    (e) =>
      e.name.toLowerCase().includes(exerciseSearch.toLowerCase()) ||
      MUSCLE_LABEL[e.muscle]?.toLowerCase().includes(exerciseSearch.toLowerCase())
  );

  const exerciseProgressDialog = inspectingExerciseId && (
    <ExerciseProgressDialog
      key={inspectingExerciseId}
      exerciseId={inspectingExerciseId}
      exerciseName={getExercise(inspectingExerciseId)?.name ?? inspectingExerciseId}
      sessions={workoutSessions}
      cue={exerciseCues[inspectingExerciseId] ?? ''}
      onCueChange={(value) => {
        setExerciseCues((previous) => {
          const next = { ...previous, [inspectingExerciseId]: value };
          try {
            accountStorage.setItem('gcal_prod_exercise_cues', JSON.stringify(next));
          } catch {
            // Keep the cue available in the current session if storage is full.
          }
          return next;
        });
      }}
      onClose={() => setInspectingExerciseId(null)}
    />
  );

  // Live Workout Workstation Full View (ZENOX dedicated workstation view)
  if (activeSession && !isSessionMinimized) {
    const SessionView = mobileLayout ? MobileWorkoutSession : LiveWorkoutSessionView;
    return (
      <>
        <SessionView
          activeSession={activeSession}
          activeMesoWeek={activeMesoWeek}
          elapsedSeconds={elapsedSeconds}
          restSecondsLeft={restSecondsLeft}
          restReady={restReady}
          restNextLabel={[nextSetExercise, nextSetPosition, nextSetTarget].filter(Boolean).join(' · ')}
          prs={prs}
          workoutSessions={workoutSessions}
          onUpdateSet={handleUpdateSet}
          onToggleSet={handleToggleSet}
          onCycleSetType={handleCycleSetType}
          onUpdateRir={handleUpdateRir}
          onCopyPrevSet={handleCopyPrevSet}
          onApplyPreviousWorkoutSet={handleApplyPreviousWorkoutSet}
          onApplyQuickScale={handleApplyQuickScale}
          onAddSet={handleAddSetToExercise}
          onRemoveSet={handleRemoveSetFromExercise}
          onAddExercise={handleAddExerciseToActiveSession}
          onSwapExercise={handleSwapExerciseInActiveSession}
          onMoveExercise={handleMoveExerciseInActiveSession}
          onInspectExercise={(id) => setInspectingExerciseId(id)}
          onFinishSession={() => handleFinishActiveSession()}
          onReviewFinish={handleFinishActiveSession}
          onApplyPreviousExercise={handleApplyPreviousExercise}
          onUpdateSessionNote={(note: string) => setActiveSession((session) => session ? { ...session, note } : session)}
          onCancelSession={() => {
            setActiveSession(null);
            stopRestTimer();
            setIsSessionMinimized(false);
          }}
          onMinimize={() => setIsSessionMinimized(true)}
          onOpenPlateCalculator={(w) => {
            setPlateTargetTotal(String(w));
            setCalcTab('plates');
            setShowCalculatorModal(true);
          }}
          onAdjustRestTimer={adjustRestTimer}
          onSkipRestTimer={stopRestTimer}
          restPreset={restPreset}
          onResetRestPreset={() => setActiveSession((session) => {
            if (!session) return session;
            const { restPresetSeconds: _restPreset, ...withoutPreset } = session;
            return withoutPreset;
          })}
          onStartCustomRest={(seconds) => startRestTimer(seconds, currentRest?.setKey)}
          onStartRestPreset={(seconds) => {
            setActiveSession((session) => session ? { ...session, restPresetSeconds: seconds } : session);
            startRestTimer(seconds, currentRest?.setKey);
          }}
          customExercises={customExercises}
          lang={lang}
        />
        {exerciseProgressDialog}
      </>
    );
  }

  return (
    <div className="space-y-6">
      {mobileLayout && plannedSessions.length > 0 && (
        <section className="space-y-2" aria-label={lang === 'vi' ? 'Giáo án tập nhanh' : 'Quick workouts'}>
          <h3 className="text-base font-bold">{lang === 'vi' ? 'Giáo án của bạn' : 'Your routines'}</h3>
          {plannedSessions.map((plan) => (
            <article key={plan.id} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-3 py-2 dark:border-white/10 dark:bg-white/5">
              <div className="min-w-0">
                <h4 className="break-words text-sm font-bold">{plan.title}</h4>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {plan.prescriptions.length} {lang === 'vi' ? 'bài' : 'exercises'} · {plan.prescriptions.reduce((sum, item) => sum + item.sets, 0)} {lang === 'vi' ? 'hiệp' : 'sets'}
                </p>
              </div>
              <button type="button" className="min-h-11 shrink-0 rounded-xl bg-[#f5c7ae] px-3 text-xs font-bold text-[#2d1b16]"
                onClick={() => handleStartActiveSession(plan)}>
                {activeSession ? (lang === 'vi' ? 'Tiếp tục' : 'Resume') : (lang === 'vi' ? 'Bắt đầu' : 'Start')}
              </button>
            </article>
          ))}
        </section>
      )}
      {pendingPlanSync && (
        <div className="rounded-2xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/90 dark:bg-indigo-950/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-xl bg-indigo-100 dark:bg-indigo-900/60 text-indigo-600 dark:text-indigo-300 shrink-0">
              <RefreshCw className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-indigo-950 dark:text-indigo-100">
                Lịch tập "{pendingPlanSync.planned.title}" đã thay đổi trong lúc tập ({pendingPlanSync.planned.prescriptions.length} → {pendingPlanSync.updatedPrescriptions.length} bài)
              </div>
              <p className="text-[11px] text-indigo-800/80 dark:text-indigo-300/80 mt-0.5">
                Bạn có muốn cập nhật thứ tự hoặc bài tập thay thế này vào giáo án gốc cho các tuần sau không?
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const latestPlan = plannedSessions.find((session) => session.id === pendingPlanSync.planned.id);
                if (onUpdatePlannedSession && latestPlan) {
                  onUpdatePlannedSession({
                    ...latestPlan,
                    prescriptions: pendingPlanSync.updatedPrescriptions,
                  });
                  notifySuccess('Đã đồng bộ giáo án!', `Cập nhật cấu trúc bài tập cho "${latestPlan.title}".`);
                }
                setPendingPlanSync(null);
              }}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer transition-colors"
            >
              Áp dụng cho giáo án
            </button>
            <button
              type="button"
              onClick={() => setPendingPlanSync(null)}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-white/[0.06] border border-indigo-200 dark:border-indigo-800/50 text-indigo-700 dark:text-indigo-200 text-xs font-medium hover:bg-indigo-100/60 dark:hover:bg-white/[0.1] cursor-pointer transition-colors"
            >
              Chỉ giữ buổi này
            </button>
          </div>
        </div>
      )}

      {/* CTG Active Phase Training Guidance Card (Có thể ẩn / hiện theo nhu cầu) */}
      {ctgActivePhase && showCtgGuidance && (
        <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-4 md:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 text-zinc-100 relative">
          <div className="flex items-start gap-3.5 pr-8 md:pr-0">
            <div className="w-10 h-10 rounded-2xl bg-blue-500/20 border border-blue-500/30 text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30">
                  Giai Đoạn ZENOX Hiện Tại
                </span>
                <span className="text-xs text-white/50 font-mono">
                  {ctgActivePhase.startDate} – {ctgActivePhase.endDate}
                </span>
                <span className="text-xs font-bold text-white">
                  · {ctgActivePhase.name} ({ctgActivePhase.phaseType === 'bulk' ? 'Tăng cơ' : ctgActivePhase.phaseType === 'minicut' ? 'Mini-cut' : 'Giảm mỡ'})
                </span>
                {plannedSessions.length > 0 && (
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    ✓ {lang === 'vi' ? `Bạn đang có lịch riêng (${plannedSessions.length} buổi)` : `Custom routine (${plannedSessions.length})`}
                  </span>
                )}
              </div>
              <p className="text-xs text-blue-100/80 mt-1 leading-relaxed">
                {ctgActivePhase.phaseType === 'bulk' ? (
                  <span>
                    <strong>Chiến lược Tăng cơ (Hypertrophy Wave):</strong> Tận dụng thặng dư calo để tối ưu hóa phì đại cơ bắp. Ưu tiên Progressive Overload (tăng tạ/reps mỗi tuần), giữ RPE 7-9 (1-3 reps dự trữ), ngủ đủ 7-8h mỗi đêm.
                  </span>
                ) : (
                  <span>
                    <strong>Chiến lược Giữ cơ trong Thâm hụt (Preserve Lean Mass):</strong> Duy trì cường độ tạ nặng (Heavy Lifting) để gửi tín hiệu bảo toàn cơ nạc, kiểm soát volume hợp lý (8-14 sets/nhóm cơ/tuần), tránh tập đến kiệt quệ hoàn toàn (RPE 8-8.5).
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
            {onApplySplitTemplate && (() => {
              const suggested = ctgActivePhase.phaseType === 'bulk' ? 'ppl' : 'upper_lower';
              const applyOptimal = () => {
                onApplySplitTemplate(suggested);
                setConfirmOptimalSplit(false);
                notifySuccess(
                  lang === 'vi' ? 'Đã áp dụng giáo án tối ưu!' : 'Preset applied!',
                  lang === 'vi' ? `Đã nạp giáo án (${suggested.toUpperCase()}) cho giai đoạn ${ctgActivePhase.name}!` : `Applied ${suggested.toUpperCase()} template.`
                );
              };
              if (confirmOptimalSplit && plannedSessions.length > 0) {
                return (
                  <div className="flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5">
                    <span className="text-[11px] font-semibold text-amber-200">
                      {lang === 'vi' ? `Thay ${plannedSessions.length} buổi bằng ${suggested.toUpperCase()}?` : `Replace ${plannedSessions.length} sessions?`}
                    </span>
                    <button type="button" onClick={applyOptimal} className="px-2 py-1 rounded-lg bg-amber-500 text-slate-950 text-[11px] font-bold cursor-pointer">
                      {lang === 'vi' ? 'Xác nhận' : 'Confirm'}
                    </button>
                    <button type="button" onClick={() => setConfirmOptimalSplit(false)} className="px-2 py-1 rounded-lg bg-white/10 text-white text-[11px] font-semibold cursor-pointer">
                      {lang === 'vi' ? 'Hủy' : 'Cancel'}
                    </button>
                  </div>
                );
              }
              return (
                <button
                  type="button"
                  onClick={() => {
                    if (plannedSessions.length > 0) {
                      setConfirmOptimalSplit(true);
                      return;
                    }
                    applyOptimal();
                  }}
                  className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold text-xs cursor-pointer transition-colors flex items-center gap-1.5"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Nạp Giáo Án Tối Ưu ({ctgActivePhase.phaseType === 'bulk' ? 'PPL' : 'Upper/Lower'})</span>
                </button>
              );
            })()}

            <button
              type="button"
              onClick={() => handleToggleCtgGuidance(false)}
              className="p-1.5 rounded-lg text-white/50 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title={lang === 'vi' ? 'Ẩn gợi ý này (không làm phiền lịch tập)' : 'Hide guidance'}
              aria-label={lang === 'vi' ? 'Ẩn gợi ý' : 'Hide'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Top Banner */}
      <div className="bg-zinc-50 dark:bg-zinc-900/60 rounded-2xl border border-zinc-200 dark:border-white/[0.08] p-4 md:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-blue-600 text-white">
              Giáo Án Kháng Lực Cá Nhân
            </span>
            <span className="text-xs text-gray-500 dark:text-gray-400">
              Phân chia Upper / Lower · 4 buổi/tuần
            </span>
          </div>
          <h2 className="text-lg md:text-xl font-bold text-gray-900 dark:text-gray-100 mt-1">
            Lịch Tập &amp; Giáo Án Kháng Lực
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            Tích hợp trực tiếp với Google Calendar: Lên lịch buổi tập chỉ với 1 click.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {ctgActivePhase && (
            <button
              type="button"
              onClick={() => handleToggleCtgGuidance(!showCtgGuidance)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors shadow-2xs ${
                showCtgGuidance
                  ? 'border-blue-400/40 bg-blue-50/70 dark:bg-blue-950/40 text-blue-600 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700/50'
              }`}
              title={showCtgGuidance ? (lang === 'vi' ? 'Thu gọn / Ẩn gợi ý chiến lược ZENOX' : 'Hide ZENOX guidance') : (lang === 'vi' ? 'Mở lại gợi ý chiến lược tập luyện theo giai đoạn ZENOX' : 'Show ZENOX guidance')}
            >
              <Compass className="w-4 h-4 text-blue-500" />
              <span>{showCtgGuidance ? (lang === 'vi' ? 'Ẩn gợi ý ZENOX' : 'Hide ZENOX') : (lang === 'vi' ? `Gợi ý ZENOX (${ctgActivePhase.name})` : 'ZENOX Guidance')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCalculatorModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-orange-300 dark:border-orange-800/60 bg-orange-50/70 dark:bg-orange-950/30 text-orange-700 dark:text-orange-300 text-xs font-semibold hover:bg-orange-100 dark:hover:bg-orange-900/40 cursor-pointer transition-colors shadow-2xs"
            title="Tính 1RM tối đa & Máy tính xếp bánh tạ đòn Olympic"
          >
            <Calculator className="w-4 h-4 text-orange-500" />
            <span>1RM &amp; Đĩa Tạ</span>
          </button>
          <button
            onClick={() => setShowLibraryModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 text-xs font-semibold hover:bg-gray-50 dark:hover:bg-gray-700/50 cursor-pointer"
          >
            <BookOpen className="w-4 h-4 text-blue-500" />
            <span>Thư viện bài tập</span>
          </button>
          <button
            onClick={() => setShowSportModal(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm thể thao (MET)</span>
          </button>
        </div>
      </div>

      {/* Notification banner */}
      {scheduledBanner && (
        <div className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2 animate-fadeIn">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{scheduledBanner}</span>
        </div>
      )}

      {/* Training Readiness & Autoregulation Check-in / Scientific Split Quality */}
      <TrainingReadinessAutoregulator
        plannedSessions={plannedSessions}
        customExercises={customExercises}
        onApplyReadinessAdjustment={handleApplyReadinessAdjustment}
      />

      {/* Tracked.gg 7-Day Split Matrix & Muscle Recovery Radar */}
      {schedulerWeek && onUpdateWorkoutWeek && (
        <WeeklyWorkoutSchedulerDialog
          key={`${currentAccount}/${schedulerWeek}`}
          input={workoutSchedulingInput(schedulerWeek)}
          onClose={() => setWeeklyScheduler(null)}
          onConfirm={(reviewed, placements) => {
            if (getActiveUserUid() !== currentAccount) {
              setWeeklyScheduler(null);
              return { ok: false, affectedPlanIds: placements.map(({ planId }) => planId) };
            }
            const latest = workoutSchedulingInput(schedulerWeek);
            const result = validateWorkoutWeek({
              ...latest,
              allowedDates: reviewed.allowedDates, startTime: reviewed.startTime,
              endTime: reviewed.endTime, selections: reviewed.selections,
            }, reviewed, placements);
            if (result.ok) {
              onUpdateWorkoutWeek(schedulerWeek, placements);
              setWeeklyScheduler(null);
              notifySuccess('Đã lưu lịch tập', `${placements.length} buổi đã được cập nhật trong Lịch Zenox.`);
            }
            return result;
          }}
        />
      )}
      <TrackedScheduleMatrix
        plannedSessions={plannedSessions}
        workoutSessions={workoutSessions}
        activePhase={ctgActivePhase || undefined}
        onStartSession={handleStartActiveSession}
        onScheduleToCalendar={handleSchedule}
        onQuickLog={handleQuickLog}
        onOpenWeeklyScheduler={onUpdateWorkoutWeek && ((weekStart) => setWeeklyScheduler({ weekStart, account: currentAccount }))}
        onImportSchedule={onAddCustomExercise && onAddPlannedSession ? () => setShowScheduleImport(true) : undefined}
        onViewHistory={(date) => {
          setSelectedDayFilter(date);
          setHistoryMonth('');
          setHistoryExercise('');
          setHistoryRoutine('');
          document.getElementById('zenox-workout-history')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
        customExercises={customExercises}
        onMoveSessionForWeek={onUpdatePlannedSession && ((session, weekStart, date) => {
          const moved = moveWorkoutWeekDate(session, weekStart, date, addDays);
          if (moved !== session) onUpdatePlannedSession(moved);
        })}
        onOpenSyncStudio={() => setShowCalendarSyncModal(true)}
        onAddSessionForDay={(dayOfWeek) => openCreatePlanModal(dayOfWeek)}
        onEditSession={openEditPlanModal}
        onDeleteSession={(id) => {
          onDeletePlannedSession?.(id);
          setScheduledBanner('Đã xóa buổi tập khỏi lịch.');
          setTimeout(() => setScheduledBanner(null), 3000);
        }}
        onClearAllSessions={handleClearAllPlans}
        onSelectSplit={(s) => {
          setCurrentSplit(s);
          onApplySplitTemplate?.(s);
          setScheduledBanner(`Đã chuyển lịch tập sang ${s.toUpperCase()}!`);
          setTimeout(() => setScheduledBanner(null), 4000);
        }}
        currentSplit={currentSplit}
        lang={lang}
      />

      {/* ZENOX Deload & Fatigue Management Advisor */}
      <CtgDeloadAdvisor
        workoutSessions={workoutSessions}
        activePhase={ctgActivePhase}
        onApplyDeloadWeek={handleApplyDeloadWeek}
        lang={lang}
      />

      {/* Routine Split Selector & Week Synchronizer */}
      <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] p-4 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-gray-100 dark:border-white/[0.08] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-orange-500" />
              <h3 className="text-xs font-bold text-gray-900 dark:text-gray-100 uppercase tracking-wider">
                Chọn Lịch Tập &amp; Phân Chia Nhóm Cơ (Splits)
              </h3>
            </div>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
              Chuyển đổi tức thì giữa các phân chia giáo án thể hình kinh điển hoặc tự tạo buổi tập riêng
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
            <button
              type="button"
              onClick={() => setShowCalendarSyncModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-800 hover:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-100 border border-zinc-700/60 dark:border-white/10 text-xs font-semibold cursor-pointer transition-colors"
              title="Đồng bộ lịch tập sang Google Calendar"
            >
              <Calendar className="w-3.5 h-3.5 text-zinc-400" />
              <span>Đồng bộ Google Calendar</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddExerciseModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-800 hover:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-100 border border-zinc-700/60 dark:border-white/10 text-xs font-semibold cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-zinc-400" />
              <span>Thêm bài tập</span>
            </button>
          </div>
        </div>

        {/* Preset Split Chips */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
          {[
            { id: 'ppl' as const, label: 'PPL (Push - Pull - Legs)', desc: '5 buổi: Đẩy / Kéo / Chân' },
            { id: 'upper_lower' as const, label: 'Upper / Lower (UL)', desc: '4 buổi: Thân Trên / Thân Dưới' },
            { id: 'bro_split' as const, label: 'Bro Split (5 Ngày)', desc: '5 buổi: Ngực / Lưng / Vai / Chân / Tay' },
            { id: 'ppl_arnold' as const, label: 'PPL x Arnold (6 Ngày)', desc: '6 buổi: Hybrid Siêu Phì Đại' },
            { id: 'arnold' as const, label: 'Arnold Split', desc: '6 buổi: Ngực+Lưng / Vai+Tay / Chân' },
            { id: 'calisthenics' as const, label: 'Calisthenics (4 Ngày)', desc: '4 buổi: Bodyweight & Sức mạnh xà' },
            { id: 'glute_lower' as const, label: 'Glute & Lower Focus', desc: '4 buổi: Mông, Đùi Sau, Đùi Trước & Eo' },
            { id: 'fullbody' as const, label: 'Full Body 3x', desc: '3 buổi: Toàn Thân A / B / C' },
          ].map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setCurrentSplit(s.id);
                onApplySplitTemplate?.(s.id);
                setScheduledBanner(`Đã tạo và nạp thành công lịch tập ${s.label}!`);
                setTimeout(() => setScheduledBanner(null), 4000);
              }}
              className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer shrink-0 text-left ${
                currentSplit === s.id
                  ? 'bg-orange-500 text-white border-orange-500 shadow-xs'
                  : 'bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-200 border-slate-200 dark:border-white/[0.1] hover:bg-gray-100 dark:hover:bg-gray-700/60'
              }`}
            >
              <div className="font-bold">{s.label}</div>
              <div className="text-[10px] opacity-75">{s.desc}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Mesocycle Planned Sessions Grid */}
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <h3 className="text-xs font-bold text-gray-900 dark:text-gray-100 uppercase tracking-wider flex items-center gap-2">
            <Dumbbell className="w-4 h-4 text-emerald-500" />
            Chi Tiết Các Buổi Tập Trong Tuần ({plannedSessions.length})
          </h3>
          <div className="flex items-center gap-2 flex-wrap">
            {plannedSessions.length > 0 && (
              confirmClearAllPlans ? (
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-rose-500/15 border border-rose-500/40">
                  <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-300">
                    Xóa toàn bộ {plannedSessions.length} buổi?
                  </span>
                  <button
                    type="button"
                    onClick={handleClearAllPlans}
                    className="px-2 py-0.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
                  >
                    Xác nhận
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAllPlans(false)}
                    className="px-2 py-0.5 rounded-lg bg-gray-200 dark:bg-white/10 text-gray-700 dark:text-gray-200 text-[11px] font-semibold cursor-pointer"
                  >
                    Hủy
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearAllPlans(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 text-xs font-semibold cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Xóa hết lịch</span>
                </button>
              )
            )}
            <button
              type="button"
              onClick={() => openCreatePlanModal('Thứ 2')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-xs cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tạo Buổi Tập Mới</span>
            </button>
          </div>
        </div>

        {plannedSessions.length === 0 ? (
          <div className="p-6 rounded-2xl border border-dashed border-slate-300 dark:border-white/15 bg-white/50 dark:bg-white/[0.02] text-center space-y-3">
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Bạn chưa có buổi tập nào. Nhấn nút bên dưới để tự thiết kế lịch tập riêng hoặc chọn giáo án mẫu ở trên.
            </p>
            <button
              type="button"
              onClick={() => openCreatePlanModal('Thứ 2')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Tự tạo buổi tập đầu tiên</span>
            </button>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {plannedSessions.map((session) => {
            const isConfirmingDelete = confirmDeletePlanId === session.id;
            return (
            <div
              key={session.id}
              className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xs p-4 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                    <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate">
                      {session.title}
                    </h4>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {session.dayOfWeek && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                        {session.dayOfWeek}
                      </span>
                    )}
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400">
                      {session.prescriptions.length} bài
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditPlanModal(session)}
                      className="p-1 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/10 cursor-pointer transition-colors"
                      title="Chỉnh sửa buổi tập"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicatePlanSession(session)}
                      className="p-1 rounded-lg text-gray-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 cursor-pointer transition-colors"
                      title="Nhân bản buổi tập"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {onDeletePlannedSession && (
                      isConfirmingDelete ? (
                        <div className="flex items-center gap-1 ml-0.5 px-1.5 py-0.5 rounded-lg bg-rose-500/15 border border-rose-500/40">
                          <button
                            type="button"
                            onClick={() => {
                              onDeletePlannedSession(session.id);
                              setConfirmDeletePlanId(null);
                              setScheduledBanner(`Đã xóa buổi tập "${session.title}".`);
                              setTimeout(() => setScheduledBanner(null), 3000);
                            }}
                            className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                          >
                            Xóa
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePlanId(null)}
                            className="px-1.5 py-0.5 rounded bg-gray-200 dark:bg-white/10 text-gray-700 dark:text-gray-200 text-[10px] font-semibold cursor-pointer"
                          >
                            Hủy
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePlanId(session.id)}
                          className="p-1 rounded-lg text-gray-400 hover:text-rose-500 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer ml-0.5 transition-colors"
                          title="Xóa buổi tập này"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div className="space-y-2 my-3">
                  {session.prescriptions.map((pres, idx) => {
                    const ex = getExercise(pres.exerciseId);
                    const muscleLabel = ex ? MUSCLE_LABEL[ex.muscle as MuscleGroup] : 'Toàn thân';
                    const muscleColor = ex ? MUSCLE_COLOR[ex.muscle as MuscleGroup] : '#2563EB';

                    return (
                      <div
                        key={idx}
                        className="p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-white/[0.08]/80 flex items-center justify-between text-xs"
                      >
                        <div className="min-w-0 pr-2">
                          <div className="flex items-center gap-1.5 font-semibold text-gray-800 dark:text-gray-200">
                            <span
                              className="text-[9px] px-1.5 py-0.2 rounded font-bold uppercase"
                              style={{ backgroundColor: `${muscleColor}22`, color: muscleColor }}
                            >
                              {muscleLabel}
                            </span>
                            <button
                              type="button"
                              onClick={() => setInspectingExerciseId(pres.exerciseId)}
                              className="truncate text-left hover:text-indigo-600 dark:hover:text-indigo-400 hover:underline cursor-pointer transition-colors flex items-center gap-1"
                              title="Xem lịch sử E1RM, kỷ lục và ghi chú kỹ thuật"
                            >
                              <span className="truncate">{ex ? ex.name : pres.exerciseId}</span>
                            </button>
                            {pres.supersetId && (
                              <span className="text-[9px] px-1 rounded bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300">
                                Superset
                              </span>
                            )}
                          </div>
                          {ex && (
                            <div className="text-[10px] text-gray-400 italic truncate mt-0.5">
                              {ex.cue}
                            </div>
                          )}
                          {(() => {
                            const curPr = prs[pres.exerciseId];
                            const target = curPr ? calculateProgressiveOverload(curPr.weightKg, curPr.reps, pres.reps) : null;
                            if (!target) return null;
                            return (
                              <div className="mt-1 flex items-center gap-1.5 text-[10px] text-amber-600 dark:text-amber-400 font-mono">
                                <Zap className="w-3 h-3 text-amber-500 shrink-0" />
                                <span>Chỉ tiêu tới: <strong>{target.nextWeightKg}kg × {target.nextReps}r</strong> ({target.type === 'weight' ? '+tạ' : '+1 rep'})</span>
                              </div>
                            );
                          })()}
                        </div>

                        <div className="text-right shrink-0">
                          <div className="font-bold text-gray-900 dark:text-gray-100">
                            {pres.sets} × {pres.reps}
                          </div>
                          <div className="text-[10px] text-gray-400">
                            RPE {pres.rpe} · Nghỉ {pres.restSeconds}s
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 border-t border-gray-100 dark:border-white/[0.08] flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleStartActiveSession(session)}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Bắt Đầu Tập Ngay</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSchedule(session)}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold hover:bg-blue-100 cursor-pointer transition-colors"
                  title="Lên lịch vào Google Calendar"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Lên lịch</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickLog(session)}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-semibold cursor-pointer transition-colors"
                  title="Ghi nhận hoàn thành buổi tập này cho ngày hôm nay"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Xong hôm nay</span>
                </button>
              </div>
            </div>
          );
          })}
        </div>
        )}
      </div>

      {/* Weekly Training Volume (Progressive Overload) & Muscle Sets Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Weekly Volume Bar Chart */}
        <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] p-4 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h3 className="text-xs font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <Zap className="w-4 h-4 text-orange-500" />
                Khối Lượng Tập Luyện Tuần (Progressive Overload)
              </h3>
              <p className="text-[11px] text-gray-400 mt-0.5">
                Tổng tải trọng nâng (kg) qua 4 tuần gần nhất
              </p>
            </div>
          </div>

          <BarChart
            data={volumeData}
            height={150}
            color="#2563EB"
            emptyLabel="Chưa có dữ liệu buổi tập nào."
            formatValue={(v) => `${(v / 1000).toFixed(1)} tấn`}
            highlightLast={1}
          />
        </div>

        {/* CTG & Renaissance Periodization Volume Landmarks Card */}
        <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] p-4 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 dark:border-white/[0.08] pb-2.5">
            <div>
              <h3 className="text-xs font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <Target className="w-4 h-4 text-rose-500" />
                Thể Tích Tập Luyện Nhóm Cơ (MEV · MAV · MRV)
              </h3>
              <p className="text-[10px] text-gray-400 mt-0.5">
                Chuẩn khoa học ZENOX Sports Science: MEV (ngưỡng kích hoạt) · MAV (tối ưu tăng cơ) · MRV (ngưỡng quá tải)
              </p>
            </div>
            <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 shrink-0">
              7 Ngày Gần Nhất
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {muscleVolumeLandmarks.map((vm) => {
              const isBelowMev = vm.status === 'below_mev';
              const isOptimal = vm.status === 'optimal_mav';
              const isNearMrv = vm.status === 'near_mrv';
              const isExceeded = vm.status === 'exceeded_mrv';

              const barColor = isExceeded
                ? '#EF4444'
                : isNearMrv
                ? '#F59E0B'
                : isOptimal
                ? '#10B981'
                : '#94A3B8';

              return (
                <div
                  key={vm.muscle}
                  className="p-2.5 rounded-xl border border-slate-200/60 dark:border-white/[0.06] bg-gray-50/40 dark:bg-white/[0.01] flex flex-col justify-between gap-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-gray-800 dark:text-gray-200">
                      {vm.muscleLabel}
                    </span>
                    <span className={`text-[10px] font-bold font-mono px-1.5 py-0.2 rounded ${
                      isOptimal
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : isExceeded
                        ? 'bg-rose-500/20 text-rose-400 font-extrabold'
                        : isNearMrv
                        ? 'bg-amber-500/20 text-amber-400'
                        : 'bg-gray-200 dark:bg-gray-800 text-gray-400'
                    }`}>
                      {vm.currentSets} / {vm.mavSets} sets
                    </span>
                  </div>

                  <ProgressBar
                    percent={Math.min(100, Math.round((vm.currentSets / vm.mrvSets) * 100))}
                    color={barColor}
                    height={5}
                  />

                  <div className="flex items-center justify-between text-[9px] text-gray-400 font-mono">
                    <span>MEV: {vm.mevSets}</span>
                    <span className="font-semibold text-emerald-500">MAV: {vm.mavSets}</span>
                    <span className="text-rose-400">MRV: {vm.mrvSets}</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="p-2 rounded-xl bg-rose-950/20 border border-rose-500/20 text-[10px] text-rose-300/80 flex items-center gap-2">
            <Zap className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span>Nên duy trì hầu hết các nhóm cơ trong vùng MAV (12-18 sets/tuần) để tối đa hóa phì đại cơ bắp mà không gây kiệt sức.</span>
          </div>
        </div>
      </div>

      {/* Monthly Workout Calendar Tracker */}
      <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] p-4 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 dark:border-white/[0.08] pb-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-blue-500" />
            <div>
              <h3 className="text-xs font-bold text-gray-900 dark:text-gray-100 uppercase tracking-wider flex items-center gap-2">
                <span>Nhật Ký Ngày Tập &amp; Chuỗi Tập Luyện</span>
                {workoutStreak > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-500 text-white shadow-2xs">
                    Streak {workoutStreak} ngày
                  </span>
                )}
              </h3>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                Đã tập <strong>{monthCalendarData.totalTrainedDaysInMonth} ngày</strong> trong {monthCalendarData.monthLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center border border-gray-200 dark:border-white/[0.1] rounded-xl overflow-hidden bg-gray-50 dark:bg-gray-800">
              <button
                type="button"
                onClick={() => handleShiftCalendarMonth(-1)}
                className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300 cursor-pointer"
                title="Tháng trước"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 text-xs font-bold text-gray-800 dark:text-gray-200 min-w-24 text-center">
                {monthCalendarData.monthLabel}
              </span>
              <button
                type="button"
                onClick={() => handleShiftCalendarMonth(1)}
                className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300 cursor-pointer"
                title="Tháng sau"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setPastDate(todayString());
                setShowLogPastWorkoutModal(true);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold shadow-xs cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Ghi ngày tập</span>
            </button>
          </div>
        </div>

        {/* Days of week header */}
        <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-gray-400 uppercase tracking-wider">
          <span>T2</span>
          <span>T3</span>
          <span>T4</span>
          <span>T5</span>
          <span>T6</span>
          <span>T7</span>
          <span className="text-orange-500">CN</span>
        </div>

        {/* Calendar Grid */}
        <div className="grid grid-cols-7 gap-1.5">
          {monthCalendarData.days.map((day, idx) => {
            if (!day) {
              return <div key={`empty-${idx}`} className="h-14 rounded-xl bg-slate-50/40 dark:bg-slate-900/30" />;
            }
            const isSelected = selectedDayFilter === day.dateStr;
            const hasActivity = day.hasWorkout || day.hasSport;
            return (
              <div
                key={day.dateStr}
                onClick={() => {
                  if (!isSelected && historyMonth && !day.dateStr.startsWith(historyMonth)) setHistoryMonth('');
                  setSelectedDayFilter(isSelected ? null : day.dateStr);
                }}
                className={`h-14 p-1 rounded-xl border flex flex-col justify-between transition-all cursor-pointer ${
                  isSelected
                    ? 'border-blue-500 ring-2 ring-blue-500/30 bg-blue-50/50 dark:bg-blue-950/40'
                    : day.isToday
                    ? 'border-orange-400 bg-orange-50/30 dark:bg-orange-950/20'
                    : hasActivity
                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20'
                    : 'border-slate-200/70 dark:border-white/[0.08] bg-slate-50/30 dark:bg-slate-900/40 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-[11px] font-bold ${
                    day.isToday ? 'text-orange-600 dark:text-orange-400' : 'text-gray-700 dark:text-gray-300'
                  }`}>
                    {day.dayNumber}
                  </span>
                  {day.isToday && (
                    <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                  )}
                </div>

                <div className="flex items-center gap-1">
                  {day.hasWorkout && (
                    <span className="px-1 py-0.2 rounded text-[8px] font-bold bg-blue-600 text-white flex items-center gap-0.5 truncate" title={`Gym: ${day.workouts.map(w => w.title).join(', ')}`}>
                      <Dumbbell className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{day.workouts[0]?.title || 'Gym'}</span>
                    </span>
                  )}
                  {day.hasSport && (
                    <span className="px-1 py-0.2 rounded text-[8px] font-bold bg-indigo-600 text-white flex items-center gap-0.5" title={`Thể thao: ${day.sports.map(s => SPORT_LABEL[s.type]).join(', ')}`}>
                      <Flame className="w-2.5 h-2.5 shrink-0" />
                      <span>{day.sports[0]?.durationMin}p</span>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {selectedDayFilter && (
          <div className="flex items-center justify-between p-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs">
            <span className="font-semibold text-blue-800 dark:text-blue-200">
              Đang lọc theo ngày: <strong>{selectedDayFilter}</strong>
            </span>
            <button
              type="button"
              onClick={() => setSelectedDayFilter(null)}
              className="text-[11px] text-blue-600 dark:text-blue-400 font-bold hover:underline cursor-pointer"
            >
              Xem tất cả
            </button>
          </div>
        )}
      </div>

      {/* Workout Sessions History Card */}
      <div id="zenox-workout-history" className="scroll-mt-6 bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] p-4 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-orange-500" />
            <h3 className="text-xs font-bold text-gray-900 dark:text-gray-100 uppercase tracking-wider">
              Lịch Sử Buổi Tập Kháng Lực ({visibleHistory.length})
            </h3>
          </div>
          <button type="button" onClick={exportHistory} disabled={!visibleHistory.length}
            className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold disabled:opacity-40 dark:bg-white/10">Xuất CSV</button>
        </div>
        <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
          {selectedDayFilter && <span>{selectedDayFilter} · </span>}
          {historyTotals.sets} hiệp chính · {historyTotals.volume.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} kg tổng tải
        </p>

        <div className="mb-3 grid gap-2 sm:grid-cols-3">
          <label className="min-w-0 text-xs font-semibold">
            Tháng tập
            <input type="month" value={historyMonth} onChange={(event) => {
              const month = event.target.value;
              if (month && selectedDayFilter && !selectedDayFilter.startsWith(month)) setSelectedDayFilter(null);
              setHistoryMonth(month);
            }} className="mt-1 block min-h-10 w-full rounded-lg border border-slate-200 bg-white px-2 dark:border-white/10 dark:bg-gray-800" />
          </label>
          <label className="min-w-0 text-xs font-semibold">
            Lọc theo bài tập
            <select value={historyExercise} onChange={(event) => setHistoryExercise(event.target.value)}
              className="mt-1 block min-h-10 w-full rounded-lg border border-slate-200 bg-white px-2 dark:border-white/10 dark:bg-gray-800">
              <option value="">Tất cả bài tập</option>
              {historyOptions.exercises.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label className="min-w-0 text-xs font-semibold">
            Lọc theo giáo án
            <select value={historyRoutine} onChange={(event) => setHistoryRoutine(event.target.value)}
              className="mt-1 block min-h-10 w-full rounded-lg border border-slate-200 bg-white px-2 dark:border-white/10 dark:bg-gray-800">
              <option value="">Tất cả giáo án</option>
              {historyOptions.routines.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        </div>
        {hasHistoryFilter && (
          <div className="mb-3 flex flex-wrap gap-2">
            <button type="button" className="min-h-9 rounded-lg bg-slate-100 px-3 text-xs font-semibold dark:bg-white/10" onClick={() => {
              setSelectedDayFilter(null);
              setHistoryMonth('');
              setHistoryExercise('');
              setHistoryRoutine('');
            }}>Xóa bộ lọc</button>
            {historyExercise && <button type="button" className="min-h-9 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white"
              onClick={() => setInspectingExerciseId(historyExercise)}>Xem tiến bộ bài này</button>}
          </div>
        )}
        {visibleHistory.length === 0 ? (
          <div className="text-center py-6 text-gray-400 border border-dashed border-slate-200 dark:border-white/[0.08] rounded-xl">
            <Dumbbell className="w-8 h-8 mx-auto mb-2 opacity-30 text-orange-500" />
            <p className="text-xs">{hasHistoryFilter ? 'Không có buổi tập khớp bộ lọc.' : 'Chưa có buổi tập kháng lực nào.'}</p>
            {!hasHistoryFilter && <p className="text-[11px] text-gray-400 mt-1">
              Hãy nhấn "Ghi ngày tập" hoặc "Bắt Đầu Tập Ngay" ở một giáo án bên trên để trải nghiệm tracking!
            </p>}
          </div>
        ) : (
          <div className="space-y-3">
            {visibleHistory.slice(0, historyLimit).map((session) => {
              const isExpanded = expandedWorkoutId === session.id;
              const attendanceOnly = isLegacyQuickWorkoutLog(session) || session.sets.length === 0;
              const recordedSets = recordedHistorySets(session);
              const detailSets = historyExercise ? recordedHistorySets(session, historyExercise) : recordedSets;
              const workingSets = detailSets.filter((set) => set.setType !== 'warmup');
              const totalSetsCount = detailSets.length;
              const sessionVolume = workingSets.reduce((sum, s) => sum + s.weightKg * s.reps, 0);
              const estKcal = gymCalories(recordedSets, userWeightKg);
              const durationMin = !attendanceOnly && session.finishedAt
                ? Math.round((session.finishedAt - session.startedAt) / 60000)
                : 0;
              const hasDetailGap = recordedSets.length < session.sets.length;

              // Group sets by exercise
              const setsByEx: Record<string, typeof session.sets> = {};
              detailSets.forEach((st) => {
                if (!setsByEx[st.exerciseId]) setsByEx[st.exerciseId] = [];
                setsByEx[st.exerciseId].push(st);
              });

              return (
                <div
                  key={session.id}
                  className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-gray-50/60 dark:bg-gray-850/60 transition-all overflow-hidden"
                >
                  <div className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-orange-500" />
                        <span className="font-bold text-xs sm:text-sm text-gray-900 dark:text-gray-100">
                          {session.title}
                        </span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
                          {session.date}
                        </span>
                        {durationMin > 0 && (
                          <span className="text-[10px] text-gray-400">
                            ⏱ {durationMin} phút
                          </span>
                        )}
                        {session.sessionRpe !== undefined && (
                          <span className="text-[10px] font-semibold text-gray-600 dark:text-gray-300">RPE {session.sessionRpe}/10</span>
                        )}
                        {attendanceOnly ? (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold dark:bg-white/10">Chỉ ghi ngày tập</span>
                        ) : hasDetailGap && (
                          <span
                            className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 border border-amber-300/60 dark:border-amber-800/60"
                            title="Một số hiệp thiếu số lần tập hoặc có mức tạ không hợp lệ"
                          >
                            <AlertCircle className="w-3 h-3" /> Thiếu chi tiết hiệp
                          </span>
                        )}
                      </div>
                      {session.note && (
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 italic mt-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                          {session.note}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      {totalSetsCount > 0 && <div className="flex flex-wrap items-center gap-2 text-right">
                        <div className="px-2 py-1 rounded-lg bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900/40">
                          <div className="text-[9px] uppercase font-bold text-orange-600 dark:text-orange-400">Tải hiệp chính</div>
                          <div className="text-xs font-bold text-gray-800 dark:text-gray-100 font-mono">
                            {sessionVolume.toLocaleString()} kg
                          </div>
                        </div>
                        <div className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/40">
                          <div className="text-[9px] uppercase font-bold text-emerald-600 dark:text-emerald-400">Tổng hiệp</div>
                          <div className="text-xs font-bold text-gray-800 dark:text-gray-100 font-mono">
                            {totalSetsCount} hiệp
                          </div>
                        </div>
                        <div className="px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40">
                          <div className="text-[9px] uppercase font-bold text-rose-600 dark:text-rose-400">{historyExercise ? 'Tiêu thụ cả buổi' : 'Tiêu thụ'}</div>
                          <div className="text-xs font-bold text-gray-800 dark:text-gray-100 font-mono">
                            {estKcal} kcal
                          </div>
                        </div>
                      </div>}

                      <div className="flex items-center gap-1">
                        {onUpdateWorkoutSession && <button type="button" onClick={() => setEditingHistory(session)}
                          aria-label={`Sửa buổi tập ${session.title}`} className="grid min-h-11 min-w-11 place-items-center rounded-lg hover:bg-slate-200 dark:hover:bg-white/10">
                          <Pencil className="w-3.5 h-3.5" />
                        </button>}
                        {totalSetsCount > 0 && <button
                          type="button"
                          onClick={() => setExpandedWorkoutId(isExpanded ? null : session.id)}
                          className="min-h-11 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer flex items-center gap-1 text-xs"
                          title="Xem chi tiết các hiệp"
                        >
                          <span className="text-[11px] font-semibold hidden sm:inline">
                            {isExpanded ? 'Thu gọn' : 'Chi tiết'}
                          </span>
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>}
                        {confirmDeleteHistoryId === session.id ? (
                          <div className="flex items-center gap-1 px-1.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/40">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteWorkoutSession(session.id);
                                setConfirmDeleteHistoryId(null);
                              }}
                              className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Xóa
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteHistoryId(null)}
                              className="px-2 py-1 rounded bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer"
                            >
                              Hủy
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteHistoryId(session.id)}
                            className="grid min-h-11 min-w-11 place-items-center rounded-lg text-gray-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition-colors"
                            title="Xóa buổi tập này"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Expanded Accordion: List of Sets by Exercise */}
                  {isExpanded && totalSetsCount > 0 && (
                    <div className="border-t border-slate-200 dark:border-white/[0.08] p-3.5 bg-white dark:bg-gray-900/70 space-y-3 animate-fadeIn">
                      <div className="text-[11px] font-bold uppercase text-gray-400 tracking-wider">
                        Danh sách bài tập và thông số các hiệp:
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {Object.entries(setsByEx).map(([exId, setList]) => {
                          const ex = getExercise(exId);
                          const color = ex ? MUSCLE_COLOR[ex.muscle as MuscleGroup] : '#2563EB';
                          return (
                            <div
                              key={exId}
                              className="p-2.5 rounded-xl border border-gray-100 dark:border-white/[0.08] bg-gray-50 dark:bg-gray-800/40"
                            >
                              <div className="flex items-center justify-between mb-2">
                                <div className="flex items-center gap-1.5 font-bold text-xs text-gray-800 dark:text-gray-200">
                                  <span
                                    className="text-[9px] px-1.5 py-0.5 rounded font-bold uppercase"
                                    style={{ backgroundColor: `${color}22`, color }}
                                  >
                                    {ex ? MUSCLE_LABEL[ex.muscle as MuscleGroup] : 'Cơ'}
                                  </span>
                                  <span>{ex ? ex.name : exId}</span>
                                </div>
                                <button type="button" onClick={() => setInspectingExerciseId(exId)}
                                  className="min-h-8 shrink-0 rounded-md px-2 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950">
                                  Xem tiến bộ
                                </button>
                              </div>

                              <div className="space-y-1">
                                {setList.map((st, sIdx) => (
                                  <div
                                    key={st.id || sIdx}
                                    className="flex items-center justify-between text-[11px] px-2 py-1 rounded-lg bg-white dark:bg-gray-800/80 border border-gray-100 dark:border-white/[0.1]/60 font-mono"
                                  >
                                    <span className="text-gray-400">Hiệp {sIdx + 1}{st.setType === 'warmup' && ' · Khởi động'}</span>
                                    <span className="font-bold text-gray-900 dark:text-gray-100">
                                      {st.weightKg} kg × {st.reps} reps
                                    </span>
                                    <span className="text-[10px] text-gray-400">
                                      {st.setType === 'warmup' ? 'Không tính tải' : `Vol: ${st.weightKg * st.reps} kg`}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {visibleHistory.length > historyLimit && <button type="button" onClick={() => setHistoryLimit((limit) => limit + 20)}
          className="mt-3 rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-white/10">
          Xem thêm buổi tập ({visibleHistory.length - historyLimit})
        </button>}
      </div>

      {/* Bottom Grid: Personal Records + Sports Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Personal Records Table */}
        <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] p-4 shadow-xs">
          <h3 className="text-xs font-bold text-gray-900 dark:text-gray-100 uppercase tracking-wider mb-3 flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-500" />
            Kỷ Lục Cá Nhân (PR - Personal Records)
          </h3>

          <div className="divide-y divide-gray-100 dark:divide-gray-800">
            {Object.keys(prs).length === 0 ? (
              <p className="text-xs text-gray-400 py-4 text-center">Chưa có kỷ lục nào.</p>
            ) : (
              Object.entries(prs).map(([exId, record]) => {
                const ex = getExercise(exId);
                return (
                  <div key={exId} className="py-2 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-semibold text-gray-800 dark:text-gray-200">
                        {ex ? ex.name : exId}
                      </div>
                      <div className="text-[10px] text-gray-400">
                        {ex ? ex.equipment : 'Free weight'}
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-sm font-bold text-amber-600 dark:text-amber-400">
                        {record.weightKg} kg
                      </span>
                      <span className="text-[10px] text-gray-400 ml-1">× {record.reps} reps</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Sports Tracker Card */}
        <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-bold text-gray-900 dark:text-gray-100 uppercase tracking-wider flex items-center gap-2">
              <Flame className="w-4 h-4 text-rose-500" />
              Thể Thao Ngoài Gym (MET Tracker)
            </h3>
            <button
              onClick={() => setShowSportModal(true)}
              className="text-xs font-semibold text-rose-500 dark:text-rose-400 hover:underline cursor-pointer"
            >
              + Thêm buổi tập
            </button>
          </div>

          <div className="divide-y divide-gray-100 dark:divide-gray-800">
            {sportSessions.length === 0 ? (
              <p className="text-xs text-gray-400 py-4 text-center">Chưa có hoạt động thể thao nào.</p>
            ) : (
              sportSessions.slice(0, 5).map((s) => {
                const kcal = sportCalories(s, userWeightKg);
                return (
                  <div key={s.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-1.5">
                        <span>{SPORT_LABEL[s.type]}</span>
                        <span className="text-[10px] text-gray-400 font-mono">({s.date})</span>
                      </div>
                      {s.note && <div className="text-[10px] text-gray-400 italic">{s.note}</div>}
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <div className="font-bold text-rose-600 dark:text-rose-400">{kcal} kcal</div>
                        <div className="text-[10px] text-gray-400">{s.durationMin} phút</div>
                      </div>
                      <button
                        onClick={() => onDeleteSportSession(s.id)}
                        className="p-1 text-gray-300 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Add Sport Modal */}
      {showSportModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] max-w-md w-full p-5 space-y-4 shadow-xl">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <Flame className="w-4 h-4 text-rose-500" />
              Thêm Buổi Tập Thể Thao (MET)
            </h3>

            <form onSubmit={handleAddSport} className="space-y-3">
              <div>
                <label className="text-[10px] font-semibold uppercase text-gray-400">Bộ môn</label>
                <select
                  value={sportType}
                  onChange={(e) => setSportType(e.target.value as SportType)}
                  className="mt-1 w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                >
                  {SPORT_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      {SPORT_LABEL[st]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-semibold uppercase text-gray-400">Thời gian (phút)</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={sportDuration}
                    onChange={(e) => setSportDuration(e.target.value)}
                    className="mt-1 w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold uppercase text-gray-400">Ngày</label>
                  <input
                    type="date"
                    required
                    value={sportDate}
                    onChange={(e) => setSportDate(e.target.value)}
                    className="mt-1 w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-semibold uppercase text-gray-400">Ghi chú</label>
                <input
                  type="text"
                  placeholder="Ví dụ: Chạy 5km công viên, đá bóng sân 7..."
                  value={sportNote}
                  onChange={(e) => setSportNote(e.target.value)}
                  className="mt-1 w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                />
              </div>

              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 text-[11px] text-rose-700 dark:text-rose-300">
                Ước tính tiêu thụ:{' '}
                <span className="font-bold">
                  {sportCalories({ id: '', date: '', type: sportType, durationMin: Number(sportDuration) || 0, createdAt: 0 }, userWeightKg)}{' '}
                  kcal
                </span>{' '}
                (theo cân nặng {userWeightKg} kg).
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSportModal(false)}
                  className="px-3.5 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] text-xs font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Lưu hoạt động
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Exercise Library Modal */}
      {showLibraryModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] max-w-lg w-full p-5 space-y-4 shadow-xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-blue-500" />
                <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                  Thư Viện Bài Tập ({allExercises.length})
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddExerciseModal(true)}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer transition-colors flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ Bài ngoài</span>
                </button>
                <button
                  onClick={() => setShowLibraryModal(false)}
                  className="text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            </div>

            <input
              type="text"
              placeholder="Tìm kiếm bài tập hoặc nhóm cơ..."
              value={exerciseSearch}
              onChange={(e) => setExerciseSearch(e.target.value)}
              className="w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
            />

            <div className="flex-1 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800 pr-1">
              {filteredExercises.map((ex) => {
                const color = MUSCLE_COLOR[ex.muscle];
                return (
                  <div key={ex.id} className="py-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-xs text-gray-900 dark:text-gray-100">
                          {ex.name}
                        </span>
                        {ex.isCustom && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded font-extrabold uppercase bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                            Bài Ngoài
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className="text-[9px] px-1.5 py-0.5 rounded font-bold uppercase"
                          style={{ backgroundColor: `${color}22`, color }}
                        >
                          {MUSCLE_LABEL[ex.muscle]} · {ex.equipment}
                        </span>
                        {ex.isCustom && onDeleteCustomExercise && (
                          confirmDeleteCustomExId === ex.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteCustomExercise(ex.id);
                                  setConfirmDeleteCustomExId(null);
                                }}
                                className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                              >
                                Xóa
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCustomExId(null)}
                                className="px-2 py-0.5 rounded bg-gray-200 dark:bg-white/10 text-gray-700 dark:text-gray-200 text-[10px] font-semibold cursor-pointer"
                              >
                                Hủy
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCustomExId(ex.id)}
                              className="p-1 rounded text-gray-400 hover:text-rose-500 cursor-pointer transition-colors"
                              title="Xóa bài tập ngoài"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                    <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-1 italic flex items-center gap-1">
                      <span className="text-orange-500 font-bold not-italic">Cue:</span> {ex.cue}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Floating Minimized Active Workout Pill */}
      {activeSession && isSessionMinimized && (
        <div className="fixed bottom-6 right-6 z-50 bg-zinc-950/95 border border-zinc-800 rounded-xl p-3 shadow-xl flex items-center gap-3 backdrop-blur-md">
          <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
          <div className="text-xs">
            <span className="font-bold text-zinc-100 block truncate max-w-[160px]">{activeSession.planned.title}</span>
            <span className="text-[10px] text-zinc-400 font-mono">
              {String(Math.floor(elapsedSeconds / 60)).padStart(2, '0')}:{String(elapsedSeconds % 60).padStart(2, '0')} · {activeWorkoutStats.completedCount}/{activeWorkoutStats.totalCount} sets
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsSessionMinimized(false)}
            className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-white/10 text-xs font-semibold cursor-pointer transition-colors"
          >
            Mở lại
          </button>
        </div>
      )}

      {/* Create / Edit Custom Planned Session Modal */}
      {showAddPlanModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-[#11151d] rounded-3xl border border-slate-200 dark:border-white/[0.1] max-w-xl w-full p-5 space-y-4 shadow-2xl max-h-[90vh] flex flex-col animate-fadeIn">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/[0.08] pb-3">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <Dumbbell className="w-4 h-4 text-emerald-500" />
                {editingPlanSessionId ? 'Chỉnh Sửa Buổi Tập' : 'Tạo Buổi Tập Mới (Tracked Routine)'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowAddPlanModal(false);
                  setEditingPlanSessionId(null);
                }}
                className="text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!planTitle.trim()) return;
                const mappedDayIndex = dayOfWeekToIndex(planDayOfWeek);
                if (editingPlanSessionId) {
                  const updatedPlan: PlannedSession = {
                    ...plannedSessions.find((plan) => plan.id === editingPlanSessionId),
                    id: editingPlanSessionId,
                    weekIndex: 0,
                    dayIndex: mappedDayIndex,
                    title: planTitle.trim(),
                    dayOfWeek: planDayOfWeek,
                    prescriptions: planPrescriptions,
                  };
                  onUpdatePlannedSession?.(updatedPlan);
                  setScheduledBanner(`Đã cập nhật buổi tập "${updatedPlan.title}"!`);
                } else {
                  const newPlan: PlannedSession = {
                    id: `plan-${Date.now()}`,
                    weekIndex: 0,
                    dayIndex: mappedDayIndex,
                    title: planTitle.trim(),
                    dayOfWeek: planDayOfWeek,
                    prescriptions: planPrescriptions,
                  };
                  onAddPlannedSession?.(newPlan);
                  setCurrentSplit('custom');
                  setScheduledBanner(`Đã thêm buổi tập "${newPlan.title}" vào ${planDayOfWeek}!`);
                }
                setShowAddPlanModal(false);
                setEditingPlanSessionId(null);
                setTimeout(() => setScheduledBanner(null), 4000);
              }}
              className="space-y-4 flex-1 overflow-y-auto pr-1"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-[10px] font-semibold uppercase text-gray-400">Tên Giáo Án / Buổi Tập</label>
                  <input
                    type="text"
                    required
                    placeholder="Ví dụ: Leg Day (Đùi Trước & Sau), Pull Day Focus..."
                    value={planTitle}
                    onChange={(e) => setPlanTitle(e.target.value)}
                    className="mt-1 w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold uppercase text-gray-400">Thứ Trong Tuần</label>
                  <select
                    value={planDayOfWeek}
                    onChange={(e) => setPlanDayOfWeek(e.target.value)}
                    className="mt-1 w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                  >
                    {['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ Nhật'].map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Prescriptions list */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-semibold uppercase text-gray-400">
                    Danh Sách Bài Tập ({planPrescriptions.length})
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setPlanPrescriptions([
                        ...planPrescriptions,
                        { exerciseId: 'lat-pulldown', sets: 3, reps: '10-12', rpe: 8, restSeconds: 75 },
                      ]);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Thêm bài tập</span>
                  </button>
                </div>

                {planPrescriptions.map((p, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-gray-50/50 dark:bg-gray-800/40 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <select
                        value={p.exerciseId}
                        onChange={(e) => {
                          const next = [...planPrescriptions];
                          next[idx].exerciseId = e.target.value;
                          setPlanPrescriptions(next);
                        }}
                        className="flex-1 text-xs px-2.5 py-1.5 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                      >
                        {allExercises.map((ex) => (
                          <option key={ex.id} value={ex.id}>
                            {ex.name} ({MUSCLE_LABEL[ex.muscle]}){ex.isCustom ? ' [Bài Ngoài]' : ''}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-1 shrink-0">
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...planPrescriptions];
                              [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                              setPlanPrescriptions(next);
                            }}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-200/60 dark:hover:bg-white/10 cursor-pointer"
                            title="Di chuyển lên"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {idx < planPrescriptions.length - 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...planPrescriptions];
                              [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                              setPlanPrescriptions(next);
                            }}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-200/60 dark:hover:bg-white/10 cursor-pointer"
                            title="Di chuyển xuống"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {planPrescriptions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              setPlanPrescriptions(planPrescriptions.filter((_, i) => i !== idx));
                            }}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            title="Xóa bài tập này"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2 text-xs">
                      <div>
                        <span className="text-[9px] text-gray-400 uppercase font-semibold">Số hiệp</span>
                        <input
                          type="number"
                          min="1"
                          max="10"
                          value={p.sets}
                          onChange={(e) => {
                            const next = [...planPrescriptions];
                            next[idx].sets = Math.max(1, Number(e.target.value) || 1);
                            setPlanPrescriptions(next);
                          }}
                          className="mt-0.5 w-full text-center py-1 rounded-lg border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-900"
                        />
                      </div>
                      <div>
                        <span className="text-[9px] text-gray-400 uppercase font-semibold">Reps</span>
                        <input
                          type="text"
                          value={p.reps}
                          onChange={(e) => {
                            const next = [...planPrescriptions];
                            next[idx].reps = e.target.value;
                            setPlanPrescriptions(next);
                          }}
                          className="mt-0.5 w-full text-center py-1 rounded-lg border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-900"
                        />
                      </div>
                      <div>
                        <span className="text-[9px] text-gray-400 uppercase font-semibold">RPE</span>
                        <input
                          type="number"
                          min="6"
                          max="10"
                          value={p.rpe}
                          onChange={(e) => {
                            const next = [...planPrescriptions];
                            next[idx].rpe = Number(e.target.value) || 8;
                            setPlanPrescriptions(next);
                          }}
                          className="mt-0.5 w-full text-center py-1 rounded-lg border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-900"
                        />
                      </div>
                      <div>
                        <span className="text-[9px] text-gray-400 uppercase font-semibold">Nghỉ (s)</span>
                        <input
                          type="number"
                          min="30"
                          step="15"
                          value={p.restSeconds}
                          onChange={(e) => {
                            const next = [...planPrescriptions];
                            next[idx].restSeconds = Number(e.target.value) || 90;
                            setPlanPrescriptions(next);
                          }}
                          className="mt-0.5 w-full text-center py-1 rounded-lg border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-900"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-gray-100 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setShowAddPlanModal(false)}
                  className="px-4 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] text-xs font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold cursor-pointer transition-colors shadow-sm"
                >
                  Lưu Giáo Án
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Custom Exercise Modal ("Thêm Bài Ngoài") */}
      {showAddExerciseModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <Dumbbell className="w-5 h-5 text-emerald-500" />
                <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                  Thêm Bài Tập Ngoài / Tùy Chỉnh
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddExerciseModal(false)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomExercise} className="space-y-3.5">
              <div>
                <label className="block text-[10px] font-semibold uppercase text-gray-400 mb-1">
                  Tên bài tập
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ví dụ: Dumbbell Bulgarian Split Squat, Cable Lateral Raise..."
                  value={newExName}
                  onChange={(e) => setNewExName(e.target.value)}
                  className="w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-semibold uppercase text-gray-400 mb-1">
                    Nhóm cơ chính
                  </label>
                  <select
                    value={newExMuscle}
                    onChange={(e) => setNewExMuscle(e.target.value as MuscleGroup)}
                    className="w-full text-xs px-2.5 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 font-semibold"
                  >
                    <option value="chest">Ngực (Chest)</option>
                    <option value="back">Lưng (Back)</option>
                    <option value="legs">Chân &amp; Đùi (Legs)</option>
                    <option value="shoulders">Vai (Shoulders)</option>
                    <option value="arms">Tay (Arms)</option>
                    <option value="core">Bụng (Core)</option>
                    <option value="cardio">Cardio</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold uppercase text-gray-400 mb-1">
                    Thiết bị / Dụng cụ
                  </label>
                  <input
                    type="text"
                    placeholder="Barbell, Dumbbell, Cable..."
                    value={newExEquipment}
                    onChange={(e) => setNewExEquipment(e.target.value)}
                    className="w-full text-xs px-2.5 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase text-gray-400 mb-1">
                  Hướng dẫn kỹ thuật (Cue / Lưu ý tư thế)
                </label>
                <input
                  type="text"
                  placeholder="Ví dụ: Giữ lưng thẳng, hạ chậm 2 giây, không khóa khớp gối..."
                  value={newExCue}
                  onChange={(e) => setNewExCue(e.target.value)}
                  className="w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-gray-100 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setShowAddExerciseModal(false)}
                  className="px-4 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] text-xs font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer transition-colors shadow-sm"
                >
                  Thêm Vào Thư Viện
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 1RM & Barbell Plate Calculator Modal */}
      {showCalculatorModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl w-full max-w-2xl max-h-[85vh] rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="flex items-center justify-between p-4 border-b border-gray-100 dark:border-white/[0.08] bg-zinc-50 dark:bg-zinc-900/40">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400">
                  <Calculator className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                    Máy Tính 1RM &amp; Xếp Bánh Tạ Đòn (Barbell)
                  </h3>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    Công thức Epley / Brzycki &amp; quy chuẩn xếp đĩa tạ Olympic thi đấu
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCalculatorModal(false)}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Sub-tabs */}
            <div className="p-3 border-b border-gray-100 dark:border-white/[0.08] bg-gray-50/50 dark:bg-gray-900/30 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCalcTab('1rm')}
                className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  calcTab === '1rm'
                    ? 'bg-orange-500 text-white shadow-xs'
                    : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 border border-slate-200 dark:border-white/[0.1]'
                }`}
              >
                Tính 1RM &amp; Tải Trọng Tập
              </button>
              <button
                type="button"
                onClick={() => setCalcTab('plates')}
                className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  calcTab === 'plates'
                    ? 'bg-orange-500 text-white shadow-xs'
                    : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 border border-slate-200 dark:border-white/[0.1]'
                }`}
              >
                Xếp Bánh Tạ (Plate Math)
              </button>
            </div>

            {/* Tab 1: 1RM Content */}
            {calcTab === '1rm' && (
              <div className="p-5 flex-1 overflow-y-auto space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-semibold uppercase text-gray-400">
                      Mức tạ đã đẩy (kg)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min={1}
                      value={oneRmWeight}
                      onChange={(e) => setOneRmWeight(e.target.value)}
                      className="mt-1 w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold uppercase text-gray-400">
                      Số rep hoàn thành (Reps)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={oneRmReps}
                      onChange={(e) => setOneRmReps(e.target.value)}
                      className="mt-1 w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 font-bold"
                    />
                  </div>
                </div>

                {/* 1RM Highlight */}
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 text-zinc-100 text-center">
                  <span className="text-[11px] font-semibold uppercase tracking-wider opacity-90">
                    1RM Ước Tính (One Rep Max)
                  </span>
                  <div className="text-4xl font-extrabold font-mono mt-0.5 tracking-tight text-amber-500">
                    {oneRmResult.oneRepMax} <span className="text-xl text-zinc-400">kg</span>
                  </div>
                  <div className="text-[11px] opacity-90 mt-1 flex items-center justify-center gap-3">
                    <span>Epley: {oneRmResult.epley} kg</span>
                    <span>·</span>
                    <span>Brzycki: {oneRmResult.brzycki} kg</span>
                  </div>
                </div>

                {/* Percentages Table */}
                <div className="space-y-1.5">
                  <h4 className="text-[11px] font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wider">
                    Bảng Tải Trọng Tập Luyện Theo Mục Tiêu:
                  </h4>
                  <div className="border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden divide-y divide-gray-100 dark:divide-gray-800">
                    {oneRmResult.percentages.map((row) => (
                      <div
                        key={row.pct}
                        className="px-3.5 py-2 flex items-center justify-between text-xs bg-white dark:bg-gray-900/40 hover:bg-gray-50 dark:hover:bg-gray-800/40"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="w-12 font-mono font-bold text-orange-600 dark:text-orange-400">
                            {row.pct}%
                          </span>
                          <span className="text-gray-700 dark:text-gray-300">{row.description}</span>
                        </div>
                        <div className="flex items-center gap-3 font-mono">
                          <span className="text-[11px] text-gray-400">{row.targetReps}</span>
                          <span className="font-extrabold text-gray-900 dark:text-gray-100 text-sm">
                            {row.weight} kg
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2: Plates Math Content */}
            {calcTab === 'plates' && (
              <div className="p-5 flex-1 overflow-y-auto space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-semibold uppercase text-gray-400">
                      Tổng Cân Nặng Muốn Nâng (kg)
                    </label>
                    <input
                      type="number"
                      step="2.5"
                      min={plateResult.barWeightKg}
                      value={plateTargetTotal}
                      onChange={(e) => setPlateTargetTotal(e.target.value)}
                      className="mt-1 w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold uppercase text-gray-400">
                      Loại Thanh Đòn (Barbell)
                    </label>
                    <select
                      value={plateBarWeight}
                      onChange={(e) => setPlateBarWeight(e.target.value)}
                      className="mt-1 w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 font-bold"
                    >
                      <option value="20">Đòn Olympic Chuẩn Nam (20 kg)</option>
                      <option value="15">Đòn Olympic Chuẩn Nữ (15 kg)</option>
                      <option value="10">Đòn Ngắn / EZ Bar (10 kg)</option>
                      <option value="8">Đòn Thẳng Nhẹ (8 kg)</option>
                    </select>
                  </div>
                </div>

                {/* Visual Barbell Display */}
                <div className="bg-gray-900 text-white rounded-2xl p-5 shadow-inner space-y-4">
                  <div className="flex items-center justify-between text-xs text-gray-400 border-b border-slate-800 pb-2">
                    <span>
                      Đòn: <strong className="text-white">{plateResult.barWeightKg}kg</strong>
                    </span>
                    <span>
                      Mỗi bên cần lắp:{' '}
                      <strong className="text-orange-400 text-sm">{plateResult.loadedPerSideKg}kg</strong>
                    </span>
                  </div>

                  {/* Graphic Barbell */}
                  <div className="flex items-center justify-center py-4 overflow-x-auto">
                    <div className="flex items-center gap-1 bg-gray-800/80 p-3 rounded-2xl border border-gray-700">
                      {/* Left plates (mirrored) */}
                      <div className="flex items-center gap-1 flex-row-reverse">
                        {plateResult.platesPerSide.flatMap((p) =>
                          Array.from({ length: p.count }).map((_, idx) => (
                            <div
                              key={`left-${p.plateKg}-${idx}`}
                              style={{ backgroundColor: p.color }}
                              className="w-4 h-16 rounded-xs flex items-center justify-center text-[9px] font-black font-mono text-white shadow-xs"
                              title={`Bánh ${p.plateKg}kg`}
                            >
                              {p.plateKg}
                            </div>
                          ))
                        )}
                      </div>

                      {/* Bar center */}
                      <div className="w-16 h-3 bg-gray-400 rounded-sm relative flex items-center justify-center">
                        <span className="text-[8px] font-mono text-gray-900 font-bold">
                          {plateResult.barWeightKg}KG
                        </span>
                      </div>

                      {/* Right plates */}
                      <div className="flex items-center gap-1">
                        {plateResult.platesPerSide.flatMap((p) =>
                          Array.from({ length: p.count }).map((_, idx) => (
                            <div
                              key={`right-${p.plateKg}-${idx}`}
                              style={{ backgroundColor: p.color }}
                              className="w-4 h-16 rounded-xs flex items-center justify-center text-[9px] font-black font-mono text-white shadow-xs"
                              title={`Bánh ${p.plateKg}kg`}
                            >
                              {p.plateKg}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Detailed list per side */}
                  <div className="space-y-1 text-xs">
                    <div className="font-semibold text-gray-300">Danh sách bánh tạ cho MỖI BÊN:</div>
                    {plateResult.platesPerSide.length === 0 ? (
                      <p className="text-gray-500 text-[11px]">Chỉ dùng thanh đòn, chưa cần lắp thêm bánh tạ.</p>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                        {plateResult.platesPerSide.map((p) => (
                          <div
                            key={p.plateKg}
                            className="p-2 rounded-xl bg-gray-800 border border-gray-700 flex items-center gap-2"
                          >
                            <span
                              className="w-3 h-3 rounded-full shrink-0"
                              style={{ backgroundColor: p.color }}
                            />
                            <span className="font-bold text-white">{p.count}x bánh {p.plateKg} kg</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {plateResult.remainderKg > 0 && (
                      <p className="text-amber-400 text-[11px] pt-1">
                        Lưu ý: Còn dư {plateResult.remainderKg}kg do không đủ phân số bánh tạ nhỏ hơn 1.25kg.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Footer */}
            <div className="p-3 border-t border-gray-100 dark:border-white/[0.08] bg-gray-50 dark:bg-gray-900/50 flex justify-end">
              <button
                type="button"
                onClick={() => setShowCalculatorModal(false)}
                className="px-4 py-1.5 rounded-xl border border-gray-300 dark:border-white/[0.1] font-semibold text-xs text-gray-700 dark:text-gray-200 hover:bg-gray-100 cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Log Past / Custom Workout Modal */}
      {showLogPastWorkoutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 dark:border-white/[0.08] p-5 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between mb-3 border-b border-gray-100 dark:border-white/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <Dumbbell className="w-5 h-5 text-orange-500" />
                <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                  Ghi Nhận Buổi Tập Cho Ngày
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowLogPastWorkoutModal(false)}
                className="p-1 text-gray-400 hover:text-gray-600 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePastWorkout} className="space-y-3">
              <div>
                <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">
                  Ngày tập
                </label>
                <input
                  type="date"
                  value={pastDate}
                  onChange={(e) => setPastDate(e.target.value)}
                  className="w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 font-bold"
                  required
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">
                  Tên buổi tập / Giáo án
                </label>
                <input
                  type="text"
                  value={pastTitle}
                  onChange={(e) => setPastTitle(e.target.value)}
                  placeholder="VD: Đẩy Ngực &amp; Tay Sau, Chân Mông..."
                  className="w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                  required
                />
                {/* Quick suggestions from Planned Sessions or standard splits */}
                {plannedSessions.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 mt-1.5">
                    <span className="text-[10px] text-gray-400 font-medium mr-1">Giáo án hiện tại:</span>
                    {plannedSessions.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setPastTitle(s.title);
                          setPastDuration('60');
                          setPastBurnedKcal('280');
                        }}
                        className="px-2 py-0.5 text-[10px] font-semibold rounded-md bg-orange-500/15 border border-orange-500/30 text-orange-600 dark:text-orange-400 hover:bg-orange-500/25 cursor-pointer transition-colors"
                      >
                        {s.title}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-1 mt-1">
                  {['Đẩy Ngực & Tay Sau', 'Kéo Lưng & Tay Trước', 'Chân & Bụng', 'Vai & Bắp Tay', 'Full Body Toàn Thân'].map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => setPastTitle(sug)}
                      className="px-2 py-0.5 text-[10px] rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-orange-50 hover:text-orange-600 text-gray-600 dark:text-gray-300 cursor-pointer"
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">
                    Thời lượng (phút)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={240}
                    value={pastDuration}
                    onChange={(e) => setPastDuration(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 font-mono font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">
                    Calo tiêu hao ước tính (kcal)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={10}
                    value={pastBurnedKcal}
                    onChange={(e) => setPastBurnedKcal(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 font-mono font-bold text-orange-600"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">
                  Ghi chú buổi tập (RPE, cảm nhận, tạ chính)
                </label>
                <textarea
                  rows={2}
                  value={pastNotes}
                  onChange={(e) => setPastNotes(e.target.value)}
                  placeholder="VD: Bench Press 70kg x 8 reps, Squat 90kg, cơ bắp căng tốt..."
                  className="w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-gray-100 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setShowLogPastWorkoutModal(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-orange-600 hover:bg-orange-700 text-white rounded-xl shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>Lưu Buổi Tập</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ZENOX Workout Google Calendar Sync Studio Modal */}
      <CtgCalendarSyncModal
        isOpen={showCalendarSyncModal}
        onClose={() => setShowCalendarSyncModal(false)}
        activePhase={ctgActivePhase}
        existingEvents={events}
        plannedSessions={plannedSessions}
        onBatchSchedule={onBatchScheduleToCalendar}
        onClearWorkoutEvents={onClearWorkoutEventsFromCalendar}
        awayMode={awayMode}
        lang={lang}
      />

      {editingHistory && onUpdateWorkoutSession && <WorkoutHistoryEditor session={editingHistory}
        exercises={allExercises}
        exerciseName={(id) => getExercise(id)?.name ?? id}
        onClose={() => setEditingHistory(null)}
        onSave={onUpdateWorkoutSession} />}
      {showScheduleImport && onAddCustomExercise && onAddPlannedSession && <WorkoutScheduleImportDialog
        plans={plannedSessions} customExercises={customExercises} addExercise={onAddCustomExercise}
        addPlan={onAddPlannedSession} updatePlan={onUpdatePlannedSession} onClose={() => setShowScheduleImport(false)}
        onOpenLegacy={() => { setShowScheduleImport(false); setShowSmartImportModal(true); }} />}

      <SmartWorkoutImportModal
        isOpen={showSmartImportModal}
        onClose={() => setShowSmartImportModal(false)}
        userWeightKg={userWeightKg}
        customExercises={customExercises}
        prs={prs}
        onLogWorkoutSession={onLogWorkoutSession}
        onAddPlannedSession={onAddPlannedSession}
        onOpenSyncStudio={() => setShowCalendarSyncModal(true)}
        lang={lang}
      />

      {exerciseProgressDialog}
    </div>
  );
};

