import React, { useMemo, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  CheckCircle2,
  Flame,
  Play,
  Trophy,
  Moon,
  Activity,
  Plus,
  Pencil,
  Trash2,
  X,
  Check,
  Zap,
  Layers,
  Upload,
} from 'lucide-react';
import {
  CtgRoadmapPhase,
  Exercise,
  MuscleGroup,
  PlannedSession,
  RoutineSplitTemplate,
  WorkoutSession,
  MUSCLE_LABEL,
  MUSCLE_COLOR,
} from '../../../types/productivity';
import { addDays, exerciseById, shortDate, startOfWeek, todayString } from '../../../utils/fitnessMetrics';
import { minutesToHHmm, timeToMinutes } from '../../../utils/calendarUtils';
import {
  WORKOUT_WEEKDAYS as DAYS_OF_WEEK,
  isLegacyQuickWorkoutLog,
  isPlannedWorkoutCompleted,
  isValidWorkoutSet,
  plannedWorkoutDates,
} from '../../../utils/workoutTracking';

export { WORKOUT_WEEKDAYS as DAYS_OF_WEEK, dayOfWeekToIndex } from '../../../utils/workoutTracking';

export interface TrackedScheduleMatrixProps {
  plannedSessions: PlannedSession[];
  workoutSessions: WorkoutSession[];
  customExercises?: Exercise[];
  activePhase?: CtgRoadmapPhase | null;
  onStartSession: (session: PlannedSession, date: string) => void;
  onScheduleToCalendar?: (session: PlannedSession, date: string) => void;
  onQuickLog?: (session: PlannedSession, date: string) => void;
  onMoveSessionForWeek?: (session: PlannedSession, weekStart: string, date: string | null) => void;
  onOpenWeeklyScheduler?: (weekStart: string) => void;
  onImportSchedule?: () => void;
  onViewHistory?: (date: string) => void;
  onSelectSplit?: (split: RoutineSplitTemplate) => void;
  currentSplit?: RoutineSplitTemplate;
  onOpenSyncStudio?: () => void;
  onAddSessionForDay?: (dayOfWeek: string, dayIndex: number) => void;
  onEditSession?: (session: PlannedSession) => void;
  onDeleteSession?: (id: string) => void;
  onClearAllSessions?: () => void;
  lang?: 'vi' | 'en';
}

export const TrackedScheduleMatrix: React.FC<TrackedScheduleMatrixProps> = ({
  plannedSessions,
  workoutSessions,
  customExercises,
  onStartSession,
  onScheduleToCalendar,
  onQuickLog,
  onMoveSessionForWeek,
  onOpenWeeklyScheduler,
  onImportSchedule,
  onViewHistory,
  onSelectSplit,
  currentSplit,
  onOpenSyncStudio,
  onAddSessionForDay,
  onEditSession,
  onDeleteSession,
  onClearAllSessions,
}) => {
  const today = todayString();
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [weekOffset, setWeekOffset] = useState(0);
  const [movingSessionId, setMovingSessionId] = useState<string | null>(null);
  const monday = addDays(startOfWeek(today), weekOffset * 7);

  // 1. Current Week Dates (Monday -> Sunday)
  const weekDays = useMemo(() => {
    const schedule = plannedWorkoutDates(plannedSessions, monday, addDays);
    return DAYS_OF_WEEK.map((d, idx) => {
      const dateStr = addDays(monday, idx);
      const dayPlanned = schedule.filter((item) => item.date === dateStr).map((item) => item.session);

      const completed = workoutSessions.filter((w) => w.date === dateStr);
      const completedPlans = new Set(dayPlanned.filter((plan) =>
        isPlannedWorkoutCompleted(plan, dateStr, completed, dayPlanned)).map((plan) => plan.id));
      const planned = dayPlanned.find((plan) => !completedPlans.has(plan.id));
      const isToday = dateStr === today;
      const isPast = dateStr < today;

      return {
        ...d,
        dateStr,
        dayNum: Number(dateStr.slice(-2)),
        isToday,
        isPast,
        planned,
        dayPlanned,
        completed,
        completedPlans,
        isCompleted: completed.length > 0,
      };
    });
  }, [plannedSessions, workoutSessions, today, monday]);

  const todaySchedule = weekDays.find((d) => d.isToday);

  // 2. Weekly Tracked.gg KPIs
  const weeklyMetrics = useMemo(() => {
    const total = weekDays.reduce((sum, day) => sum + day.dayPlanned.length, 0);
    const completed = weekDays.reduce((sum, day) => sum + day.completedPlans.size, 0);
    const percentage = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;

    const weekDateSet = new Set(weekDays.map((d) => d.dateStr));
    const thisWeekWorkouts = workoutSessions.filter((w) => weekDateSet.has(w.date));

    let totalVolumeKg = 0;
    let totalSets = 0;
    let totalPrs = 0;
    for (const w of thisWeekWorkouts) {
      if (isLegacyQuickWorkoutLog(w)) continue;
      for (const s of w.sets) {
        if (s.setType === 'warmup' || !isValidWorkoutSet(s)) continue;
        totalSets += 1;
        totalVolumeKg += s.weightKg * s.reps;
        if (s.isPr) totalPrs += 1;
      }
    }

    return {
      completed,
      total,
      percentage,
      totalVolumeKg: Math.round(totalVolumeKg),
      totalSets,
      totalPrs,
      workoutsDoneCount: thisWeekWorkouts.length,
    };
  }, [weekDays, workoutSessions]);

  // 3. Muscle Recovery & Readiness Index
  const muscleRecovery = useMemo(() => {
    const mainMuscles: MuscleGroup[] = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core'];
    const nowMs = Date.now();

    return mainMuscles.map((muscle) => {
      let latestTime = 0;
      for (const session of workoutSessions) {
        if (isLegacyQuickWorkoutLog(session)) continue;
        const hasMuscle = session.sets.some((set) => set.setType !== 'warmup' && isValidWorkoutSet(set)
          && exerciseById(set.exerciseId, customExercises)?.muscle === muscle);
        if (hasMuscle) {
          const t = new Date(`${session.date}T12:00:00`).getTime();
          if (t > latestTime) latestTime = t;
        }
      }

      if (latestTime === 0) {
        return {
          muscle,
          label: MUSCLE_LABEL[muscle] || muscle,
          color: MUSCLE_COLOR[muscle] || '#10B981',
          readinessPct: 100,
          timeText: 'Sẵn sàng 100%',
          badgeColor: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        };
      }

      const hoursElapsed = Math.max(0, Math.round((nowMs - latestTime) / (1000 * 60 * 60)));

      if (hoursElapsed >= 48) {
        return {
          muscle,
          label: MUSCLE_LABEL[muscle] || muscle,
          color: MUSCLE_COLOR[muscle] || '#10B981',
          readinessPct: 100,
          timeText: `${hoursElapsed}h trước`,
          badgeColor: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        };
      } else if (hoursElapsed >= 24) {
        const pct = Math.round(50 + ((hoursElapsed - 24) / 24) * 45);
        return {
          muscle,
          label: MUSCLE_LABEL[muscle] || muscle,
          color: MUSCLE_COLOR[muscle] || '#F59E0B',
          readinessPct: pct,
          timeText: `${hoursElapsed}h trước`,
          badgeColor: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
        };
      } else {
        const pct = Math.round(20 + (hoursElapsed / 24) * 30);
        return {
          muscle,
          label: MUSCLE_LABEL[muscle] || muscle,
          color: MUSCLE_COLOR[muscle] || '#F43F5E',
          readinessPct: pct,
          timeText: `${hoursElapsed}h trước`,
          badgeColor: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
        };
      }
    });
  }, [workoutSessions, customExercises]);

  const splitLabel =
    currentSplit === 'ppl'
      ? 'Push · Pull · Legs'
      : currentSplit === 'upper_lower'
      ? 'Upper / Lower'
      : currentSplit === 'arnold'
      ? 'Arnold Split'
      : currentSplit === 'bro_split'
      ? 'Bro Split 5D'
      : currentSplit === 'ppl_arnold'
      ? 'PPL × Arnold'
      : currentSplit === 'calisthenics'
      ? 'Calisthenics'
      : currentSplit === 'glute_lower'
      ? 'Glute & Lower'
      : currentSplit === 'fullbody'
      ? 'Full Body'
      : 'Custom Routine';

  return (
    <div className="space-y-4">
      <div className="bg-[#0b0e14] rounded-3xl border border-white/10 p-4 sm:p-5 shadow-xl space-y-4">
        {/* 1. Tracked.gg Header Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
              <Dumbbell className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] text-white/50 font-mono">{splitLabel}</span>
              </div>
              <h3 className="text-base sm:text-lg font-black text-white mt-0.5">
                Lịch tập tuần
              </h3>
            </div>
          </div>

          {/* Primary CRUD + Calendar Actions */}
          <div className="flex items-center gap-2 flex-wrap">
            {onOpenWeeklyScheduler && weekOffset >= 0 && plannedSessions.length > 0 && (
              <button type="button" onClick={() => onOpenWeeklyScheduler(monday)}
                className="flex min-h-9 items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-3 text-xs font-bold text-emerald-200 hover:bg-emerald-400/20">
                <Calendar className="size-3.5" aria-hidden="true" /> Xếp lịch tuần
              </button>
            )}
            {onAddSessionForDay && (
              <button
                type="button"
                onClick={() => onAddSessionForDay('Thứ 2', 0)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tạo buổi tập</span>
              </button>
            )}

            {onImportSchedule && <button type="button" onClick={onImportSchedule}
              className="flex min-h-9 items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-white hover:bg-white/10">
              <Upload className="size-3.5" aria-hidden="true" /> Nhập lịch tập
            </button>}

            {plannedSessions.length > 0 && onClearAllSessions && (
              confirmClearAll ? (
                <div className="flex items-center gap-1 bg-rose-500/15 border border-rose-500/40 rounded-xl px-2 py-1">
                  <span className="text-[11px] font-semibold text-rose-200 px-1">
                    Xóa hết {plannedSessions.length} buổi?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllSessions();
                      setConfirmClearAll(false);
                    }}
                    className="px-2 py-0.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
                  >
                    Xác nhận
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-white/80 text-[11px] font-semibold cursor-pointer"
                  >
                    Hủy
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/25 text-xs font-semibold cursor-pointer transition-colors"
                  title="Xóa toàn bộ lịch tập hiện tại để tự tạo từ đầu"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Xóa toàn bộ lịch</span>
                </button>
              )
            )}

            {onOpenSyncStudio && (
              <button
                type="button"
                onClick={onOpenSyncStudio}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-zinc-100 border border-white/10 text-xs font-semibold cursor-pointer transition-colors"
                title="Đồng bộ lịch tập tuần này vào Google Calendar và Lịch Zenox"
              >
                <Calendar className="w-3.5 h-3.5 text-zinc-400" />
                <span className="hidden sm:inline">Đồng bộ Calendar</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2" aria-label="Chọn tuần tập">
          <button type="button" aria-label="Tuần trước" onClick={() => { setWeekOffset((n) => n - 1); setMovingSessionId(null); }}
            className="rounded-lg border border-white/15 p-2 text-white hover:bg-white/10"><ChevronLeft className="h-4 w-4" /></button>
          <span className="min-w-24 text-center text-sm font-semibold text-white" aria-live="polite">
            {shortDate(monday)} – {shortDate(addDays(monday, 6))}
          </span>
          <button type="button" aria-label="Tuần sau" onClick={() => { setWeekOffset((n) => n + 1); setMovingSessionId(null); }}
            className="rounded-lg border border-white/15 p-2 text-white hover:bg-white/10"><ChevronRight className="h-4 w-4" /></button>
          {weekOffset !== 0 && <button type="button" onClick={() => { setWeekOffset(0); setMovingSessionId(null); }}
            className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-white hover:bg-white/10">Tuần này</button>}
        </div>

        {/* 2. Tracked.gg Telemetry KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.07]">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase text-white/50">
              <span>Tiến độ tuần</span>
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-lg font-black text-white font-mono">
                {weeklyMetrics.completed}/{weeklyMetrics.total}
              </span>
              <span className="text-xs font-bold text-emerald-400">
                ({weeklyMetrics.percentage}%)
              </span>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.07]">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase text-white/50">
              <span>Volume tuần</span>
              <Zap className="w-3.5 h-3.5 text-sky-400" />
            </div>
            <div className="mt-1 text-lg font-black text-white font-mono">
              {weeklyMetrics.totalVolumeKg.toLocaleString('vi-VN')} <span className="text-xs text-white/50 font-normal">kg</span>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.07]">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase text-white/50">
              <span>Tổng hiệp tập</span>
              <Layers className="w-3.5 h-3.5 text-violet-400" />
            </div>
            <div className="mt-1 text-lg font-black text-white font-mono">
              {weeklyMetrics.totalSets} <span className="text-xs text-white/50 font-normal">sets</span>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.07]">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase text-white/50">
              <span>Kỷ lục (PR)</span>
              <Flame className="w-3.5 h-3.5 text-orange-400" />
            </div>
            <div className="mt-1 text-lg font-black text-white font-mono">
              {weeklyMetrics.totalPrs} <span className="text-xs text-white/50 font-normal">PRs</span>
            </div>
          </div>
        </div>

        {/* 3. Empty State Onboarding when user cleared all workouts */}
        {plannedSessions.length === 0 ? (
          <div className="p-6 rounded-2xl border border-dashed border-white/15 bg-white/[0.02] text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center mx-auto">
              <Dumbbell className="w-6 h-6" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h4 className="text-base font-bold text-white">Lịch tập đang trống</h4>
              <p className="text-xs text-white/60">
                Bạn có thể tự thêm từng buổi tập theo lịch riêng của mình, hoặc chọn nhanh một giáo án mẫu bên dưới.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 flex-wrap">
              {onAddSessionForDay && (
                <button
                  type="button"
                  onClick={() => onAddSessionForDay('Thứ 2', 0)}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tự tạo buổi tập đầu tiên</span>
                </button>
              )}
              {onSelectSplit && (
                <>
                  <button
                    type="button"
                    onClick={() => onSelectSplit('ppl')}
                    className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold cursor-pointer"
                  >
                    Nạp mẫu PPL
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectSplit('upper_lower')}
                    className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold cursor-pointer"
                  >
                    Nạp mẫu Upper / Lower
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectSplit('fullbody')}
                    className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold cursor-pointer"
                  >
                    Nạp mẫu Full Body
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          /* 4. 7-Day Split Matrix (Mobile horizontal scroll + Desktop 7-col grid) */
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
            {weekDays.map((d) => {
              const hasWorkout = d.dayPlanned.length > 0;
              const isDone = d.isCompleted;

              return (
                <div
                  key={d.dayIndex}
                  className={`p-3 rounded-2xl border flex flex-col justify-between transition-all relative ${
                    d.isToday
                      ? 'bg-emerald-500/10 border-emerald-500/45 ring-1 ring-emerald-500/30'
                      : isDone
                      ? 'bg-emerald-500/[0.04] border-emerald-500/25'
                      : hasWorkout
                      ? 'bg-white/[0.03] border-white/10 hover:border-white/20'
                      : 'bg-black/20 border-white/[0.06]'
                  }`}
                >
                  {/* Day Header */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span
                        className={`text-[11px] font-mono font-bold ${
                          d.isToday ? 'text-emerald-400' : 'text-white/60'
                        }`}
                      >
                        {d.label}
                      </span>
                      <span
                        className={`text-xs font-mono font-black ${
                          d.isToday
                            ? 'text-slate-950 px-1.5 py-0.5 rounded-md bg-emerald-400'
                            : 'text-white/40'
                        }`}
                      >
                        {d.dayNum}
                      </span>
                    </div>

                    {isDone && onViewHistory && <button type="button" onClick={() => onViewHistory(d.dateStr)}
                      className="mb-2 text-left text-[10px] font-semibold text-emerald-300 underline underline-offset-2">
                      Xem {d.completed.length} buổi đã ghi
                    </button>}

                    {/* Workouts scheduled on this day */}
                    {hasWorkout ? (
                      <div className="space-y-2">
                        {d.dayPlanned.map((session) => {
                          const isConfirming = confirmDeleteId === session.id;
                          const isSessionDone = d.completedPlans.has(session.id);
                          const confirmedSlot = session.weekSlots?.[monday];
                          return (
                            <div
                              key={session.id}
                              className="space-y-1.5 pb-1.5 border-b border-white/[0.06] last:border-b-0 last:pb-0"
                            >
                              <div className="flex items-start justify-between gap-1">
                                <div className="text-xs font-bold text-white leading-snug line-clamp-2">
                                  {session.title}
                                </div>
                                <div className="flex items-center gap-0.5 shrink-0">
                                  {onEditSession && (
                                    <button
                                      type="button"
                                      onClick={() => onEditSession(session)}
                                      className="p-1 rounded-md text-white/45 hover:text-white hover:bg-white/10 cursor-pointer"
                                      title="Sửa buổi tập"
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                  )}
                                  {onDeleteSession && !isConfirming && (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(session.id)}
                                      className="p-1 rounded-md text-white/45 hover:text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                                      title="Xóa buổi tập này"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              {isConfirming && onDeleteSession && (
                                <div className="flex items-center justify-between gap-1 px-1.5 py-1 rounded-lg bg-rose-500/20 border border-rose-500/40">
                                  <span className="text-[10px] font-semibold text-rose-200">Xóa?</span>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onDeleteSession(session.id);
                                        setConfirmDeleteId(null);
                                      }}
                                      className="p-0.5 rounded bg-rose-600 text-white hover:bg-rose-500 cursor-pointer"
                                      title="Xác nhận xóa"
                                    >
                                      <Check className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="p-0.5 rounded bg-white/10 text-white/80 hover:bg-white/20 cursor-pointer"
                                      title="Hủy"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              )}

                              <div className="text-[10px] text-white/50 font-mono">
                                {session.prescriptions.length} bài ·{' '}
                                {session.prescriptions.reduce((acc, p) => acc + p.sets, 0)} sets
                              </div>
                              {confirmedSlot && (
                                <div className="font-mono text-xs font-semibold text-emerald-300">
                                  {confirmedSlot.startTime}–{minutesToHHmm(timeToMinutes(confirmedSlot.startTime) + confirmedSlot.durationMinutes)}
                                </div>
                              )}
                              {onMoveSessionForWeek && !isSessionDone && (
                                movingSessionId === session.id ? (
                                  <div className="space-y-1">
                                    <select aria-label={`Dời ${session.title} trong tuần`} value={d.dateStr} onChange={(event) => {
                                      onMoveSessionForWeek(session, monday, event.target.value);
                                      setMovingSessionId(null);
                                    }} className="w-full rounded-md border border-white/15 bg-slate-950 px-1 py-1.5 text-xs text-white">
                                      {weekDays.map((day) => <option key={day.dateStr} value={day.dateStr}>{day.label} · {shortDate(day.dateStr)}</option>)}
                                    </select>
                                    {session.weekMoves?.[monday] && <button type="button" onClick={() => {
                                      onMoveSessionForWeek(session, monday, null);
                                      setMovingSessionId(null);
                                    }} className="text-xs text-emerald-300">Về lịch gốc</button>}
                                  </div>
                                ) : (
                                  <button type="button" onClick={() => setMovingSessionId(session.id)}
                                    className="min-h-7 rounded-md border border-white/10 px-2 text-[11px] text-white/80 hover:bg-white/10">
                                    {session.weekMoves?.[monday] ? 'Đã dời · đổi ngày' : 'Dời trong tuần'}
                                  </button>
                                )
                              )}

                              <div className="flex items-center justify-between pt-0.5">
                                {isSessionDone ? (
                                  <span className="inline-flex items-center gap-1 text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30">
                                    <CheckCircle2 className="w-2.5 h-2.5" />
                                    Đã tập
                                  </span>
                                ) : d.dateStr <= today ? (
                                  <button
                                    type="button"
                                    onClick={() => onStartSession(session, d.dateStr)}
                                    className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 border border-emerald-500/30 cursor-pointer"
                                  >
                                    <Play className="w-2.5 h-2.5 fill-current" />
                                    <span>Tập</span>
                                  </button>
                                ) : <span className="text-[10px] text-white/55">Sắp tới</span>}

                                {onScheduleToCalendar && (
                                  <button
                                    type="button"
                                    onClick={() => onScheduleToCalendar(session, d.dateStr)}
                                    className="p-1 text-white/40 hover:text-white cursor-pointer"
                                    title="Đẩy lên Google Calendar"
                                  >
                                    <Calendar className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="space-y-2 py-1">
                        <div className="text-xs font-medium text-white/40 flex items-center gap-1">
                          <Moon className="w-3 h-3 text-white/30" />
                          <span>Nghỉ ngơi</span>
                        </div>
                        {onAddSessionForDay && (
                          <button
                            type="button"
                            onClick={() => onAddSessionForDay(d.label, d.dayIndex)}
                            className="w-full py-1.5 px-2 rounded-lg border border-dashed border-white/15 hover:border-emerald-400/50 text-[10px] font-semibold text-white/50 hover:text-emerald-300 flex items-center justify-center gap-1 cursor-pointer transition-colors"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Thêm buổi</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* 5. Today's Hero Workout Launchpad */}
        {todaySchedule?.planned && (
          <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/15 via-zinc-900 to-zinc-900 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0">
                <Play className="w-5 h-5 fill-current ml-0.5" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    Buổi Tập Hôm Nay
                  </span>
                  <span className="text-xs text-white/60">
                    {todaySchedule.planned.prescriptions.length} bài tập ·{' '}
                    {todaySchedule.planned.prescriptions.reduce((a, p) => a + p.sets, 0)} sets
                  </span>
                </div>
                <h4 className="text-base font-black text-white">{todaySchedule.planned.title}</h4>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {onEditSession && (
                <button
                  type="button"
                  onClick={() => onEditSession(todaySchedule.planned!)}
                  className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white/85 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Sửa buổi</span>
                </button>
              )}
              {onQuickLog && (
                <button
                  type="button"
                  onClick={() => onQuickLog(todaySchedule.planned!, todaySchedule.dateStr)}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white/85 text-xs font-bold cursor-pointer transition-colors"
                >
                  Đánh dấu đã tập
                </button>
              )}
              <button
                type="button"
                onClick={() => onStartSession(todaySchedule.planned!, todaySchedule.dateStr)}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-colors shadow-sm"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Bắt Đầu Tập</span>
              </button>
            </div>
          </div>
        )}

        {/* 6. Muscle Recovery & Readiness Index */}
        <div className="pt-2 border-t border-white/[0.06] space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-400" />
              <span className="text-xs font-bold text-white uppercase tracking-wider">
                Phục Hồi Nhóm Cơ (Muscle Readiness)
              </span>
            </div>
            <span className="text-[10px] text-white/40 font-mono">7 ngày qua</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {muscleRecovery.map((m) => (
              <div
                key={m.muscle}
                className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">{m.label}</span>
                  <span className={`text-[9px] px-1.5 py-0.2 rounded border font-mono font-bold ${m.badgeColor}`}>
                    {m.readinessPct}%
                  </span>
                </div>
                <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${m.readinessPct}%`,
                      backgroundColor: m.color,
                    }}
                  />
                </div>
                <div className="text-[10px] text-white/40 font-mono">{m.timeText}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
