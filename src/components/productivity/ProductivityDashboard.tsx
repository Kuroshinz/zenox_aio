import React, { useMemo, useState } from 'react';
import {
  Calendar,
  ListChecks,
  Timer,
  Utensils,
  Droplets,
  Check,
  Plus,
  Clock,
  ArrowUpRight,
} from 'lucide-react';
import { CalendarEvent, CalendarViewType } from '../../types/calendar';
import {
  BudgetSettings,
  FocusSession,
  GoalItem,
  GoalProgress,
  HabitItem,
  HealthDayLog,
  HealthProfile,
  TaskItem,
  Transaction,
} from '../../types/productivity';
import {
  sortTasks,
  tasksDueOn,
  totalFocusMinutes,
} from '../../utils/productivityUtils';
import { formatDateString, doesEventOccurOnDate } from '../../utils/calendarUtils';
import { calculateDailyHealthScore } from '../../utils/fitnessMetrics';
import { notifySuccess } from '../../utils/notify';

export interface ProductivityDashboardProps {
  events: CalendarEvent[];
  tasks: TaskItem[];
  goals: GoalItem[];
  goalProgress: GoalProgress[];
  sessions: FocusSession[];
  transactions: Transaction[];
  budget: BudgetSettings;
  healthLogs: HealthDayLog[];
  healthProfile: HealthProfile;
  habits?: HabitItem[];
  lang: 'vi' | 'en';
  onNavigate: (view: CalendarViewType) => void;
  onSetTaskStatus: (id: string, status: TaskItem['status']) => void;
  onOpenEvent: (event: CalendarEvent) => void;
  onAddTask?: (title: string) => void;
  onToggleHabit?: (id: string, dateStr: string) => void;
  onScheduleTask?: (taskId: string, dateStr: string, startTime: string, endTime: string) => void;
  currentUser?: { displayName?: string | null; email?: string | null; photoURL?: string | null } | null;
  onOpenLifeCopilot?: () => void;
  onQuickAddWater?: (ml: number) => void;
  onOpenMacroModal?: () => void;
}

export const ProductivityDashboard: React.FC<ProductivityDashboardProps> = ({
  events,
  tasks,
  sessions,
  healthLogs,
  healthProfile,
  habits = [],
  lang,
  onNavigate,
  onOpenEvent,
  onAddTask,
  onToggleHabit,
  currentUser,
  onQuickAddWater,
  onOpenMacroModal,
}) => {
  const today = formatDateString(new Date());
  const [quickEventTitle, setQuickEventTitle] = useState('');

  const todayLog = useMemo(() => healthLogs.find((l) => l.date === today), [healthLogs, today]);

  const waterConsumedMl = todayLog?.waterMl || 0;
  const caloriesConsumed = todayLog?.caloriesIn || 0;
  const targetCalories = 2000;
  const calPercent = Math.min(100, Math.round((caloriesConsumed / targetCalories) * 100));

  const proteinG = todayLog?.protein || 0;
  const carbsG = todayLog?.carbs || 0;
  const fatG = todayLog?.fat || 0;
  const sleepHours = todayLog?.sleepHours || 0;

  const todayHealthScore = useMemo(() => {
    return calculateDailyHealthScore(
      todayLog || { date: today, source: 'manual' },
      healthProfile?.dailySteps || 8000,
      healthProfile?.dailyWaterMl || 2500,
      targetCalories,
      140
    );
  }, [todayLog, healthProfile, targetCalories, today]);

  const todayEvents = useMemo(() => {
    return events
      .filter((e) => doesEventOccurOnDate(e, today))
      .sort((a, b) => (a.startTime || '00:00').localeCompare(b.startTime || '00:00'));
  }, [events, today]);

  const displayTimelineEvents = useMemo(() => {
    if (todayEvents.length > 0) return todayEvents.slice(0, 6);
    const upcoming = events
      .filter((e) => e.startDate >= today)
      .sort((a, b) => `${a.startDate} ${a.startTime || '00:00'}`.localeCompare(`${b.startDate} ${b.startTime || '00:00'}`))
      .slice(0, 5);
    return upcoming.length > 0 ? upcoming : events.slice(0, 5);
  }, [todayEvents, events, today]);

  const activeHabitsList = useMemo(() => habits.slice(0, 6), [habits]);
  const completedHabitsCount = useMemo(
    () => activeHabitsList.filter((h) => h.completedDates.includes(today)).length,
    [activeHabitsList, today]
  );

  const todaysPendingTasks = useMemo(
    () => sortTasks(tasksDueOn(tasks, today)).filter((t) => t.status !== 'completed').length,
    [tasks, today]
  );
  const todayFocusMinutes = useMemo(() => totalFocusMinutes(sessions, today), [sessions, today]);

  const hour = new Date().getHours();
  const greeting =
    hour < 12
      ? lang === 'vi' ? 'Chào buổi sáng' : 'Good morning'
      : hour < 18
        ? lang === 'vi' ? 'Chào buổi chiều' : 'Good afternoon'
        : lang === 'vi' ? 'Chào buổi tối' : 'Good evening';

  const displayName =
    currentUser?.displayName || (currentUser?.email ? currentUser.email.split('@')[0] : 'Bạn');

  return (
    <div className="select-none font-sans w-full min-w-0 max-w-6xl mx-auto space-y-5 pb-10">
      {/* 1. Calm Compact Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 rounded-2xl bg-[#0e070a] border border-white/[0.08] p-4 sm:p-5">
        <div className="min-w-0 space-y-1">
          <h1 className="text-lg sm:text-xl font-bold text-white tracking-tight truncate">
            {greeting}, <span className="text-rose-400">{displayName}</span>
          </h1>
          <p className="text-xs text-zinc-400">
            {lang === 'vi'
              ? `${todayEvents.length} lịch hôm nay · ${todaysPendingTasks} việc cần làm · ${completedHabitsCount}/${activeHabitsList.length} thói quen`
              : `${todayEvents.length} events · ${todaysPendingTasks} tasks · ${completedHabitsCount}/${activeHabitsList.length} habits`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onQuickAddWater?.(250);
              notifySuccess(
                lang === 'vi' ? 'Đã ghi +250ml nước' : '+250ml water logged',
                lang === 'vi' ? 'Đã cộng vào nhật ký hôm nay.' : 'Added to daily log.'
              );
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-xs font-medium text-sky-300 cursor-pointer transition-colors"
          >
            <Droplets className="w-3.5 h-3.5 text-sky-400" />
            <span>{lang === 'vi' ? '+250ml Nước' : '+250ml'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenMacroModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-xs font-medium text-amber-300 cursor-pointer transition-colors"
          >
            <Utensils className="w-3.5 h-3.5 text-amber-400" />
            <span>{lang === 'vi' ? 'Nhập Bữa Ăn' : 'Log Meal'}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('focus')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-xs font-medium text-rose-300 cursor-pointer transition-colors"
          >
            <Timer className="w-3.5 h-3.5 text-rose-400" />
            <span>Pomodoro</span>
          </button>
        </div>
      </div>

      {/* 2. Clean 4-Metric Snapshot Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigate('health')}
          className="text-left rounded-2xl bg-[#0e070a] hover:bg-[#130a0e] border border-white/[0.08] p-4 transition-colors cursor-pointer space-y-2"
        >
          <span className="text-xs font-medium text-zinc-400 block">
            {lang === 'vi' ? 'Điểm thể lực' : 'Health Score'}
          </span>
          <div className="text-2xl font-bold text-white font-mono tabular-nums">
            {todayHealthScore.score}
            <span className="text-xs font-normal text-zinc-500">/100</span>
          </div>
          <span className="text-[11px] text-zinc-500 block">
            {lang === 'vi' ? `Nước: ${waterConsumedMl}ml` : `Water: ${waterConsumedMl}ml`}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('health')}
          className="text-left rounded-2xl bg-[#0e070a] hover:bg-[#130a0e] border border-white/[0.08] p-4 transition-colors cursor-pointer space-y-2"
        >
          <span className="text-xs font-medium text-zinc-400 block">
            {lang === 'vi' ? 'Giấc ngủ' : 'Sleep'}
          </span>
          <div className="text-2xl font-bold text-white font-mono tabular-nums">
            {sleepHours > 0 ? `${sleepHours}h` : '—'}
          </div>
          <span className="text-[11px] text-zinc-500 block">
            {lang === 'vi'
              ? `Mục tiêu: ${healthProfile?.dailySleepHours || 8}h`
              : `Goal: ${healthProfile?.dailySleepHours || 8}h`}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('tasks')}
          className="text-left rounded-2xl bg-[#0e070a] hover:bg-[#130a0e] border border-white/[0.08] p-4 transition-colors cursor-pointer space-y-2"
        >
          <span className="text-xs font-medium text-zinc-400 block">
            {lang === 'vi' ? 'Thói quen' : 'Habits'}
          </span>
          <div className="text-2xl font-bold text-white font-mono tabular-nums">
            {completedHabitsCount}
            <span className="text-xs font-normal text-zinc-500">/{activeHabitsList.length}</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className="h-full bg-rose-500 rounded-full transition-all duration-300"
              style={{
                width:
                  activeHabitsList.length > 0
                    ? `${(completedHabitsCount / activeHabitsList.length) * 100}%`
                    : '0%',
              }}
            />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('focus')}
          className="text-left rounded-2xl bg-[#0e070a] hover:bg-[#130a0e] border border-white/[0.08] p-4 transition-colors cursor-pointer space-y-2"
        >
          <span className="text-xs font-medium text-zinc-400 block">
            {lang === 'vi' ? 'Tập trung' : 'Focus'}
          </span>
          <div className="text-2xl font-bold text-white font-mono tabular-nums">
            {todayFocusMinutes}
            <span className="text-xs font-normal text-zinc-500 ml-1">
              {lang === 'vi' ? 'phút' : 'min'}
            </span>
          </div>
          <span className="text-[11px] text-zinc-500 block">
            {lang === 'vi' ? 'Bấm để mở Pomodoro' : 'Open Pomodoro'}
          </span>
        </button>
      </div>

      {/* 3. Main 2-Column Workspace: Schedule on Left/Right, Nutrition & Habits */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start min-w-0">
        {/* Left: Schedule Timeline & Quick Task */}
        <div className="lg:col-span-6 rounded-2xl bg-[#0e070a] border border-white/[0.08] p-4 sm:p-5 space-y-4 min-w-0">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.07]">
            <div>
              <h2 className="text-sm font-bold text-white">
                {lang === 'vi' ? 'Lịch trình hôm nay' : "Today's Schedule"}
              </h2>
              <p className="text-[11px] text-zinc-400">
                {todayEvents.length > 0
                  ? lang === 'vi'
                    ? `${todayEvents.length} sự kiện trong ngày`
                    : `${todayEvents.length} events today`
                  : lang === 'vi'
                    ? 'Sự kiện sắp tới'
                    : 'Upcoming events'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('month')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-zinc-300 hover:text-white cursor-pointer transition-colors"
            >
              <Calendar className="w-3.5 h-3.5 text-rose-400" />
              <span>{lang === 'vi' ? 'Mở lịch' : 'Calendar'}</span>
            </button>
          </div>

          {displayTimelineEvents.length > 0 ? (
            <div className="space-y-2.5">
              {displayTimelineEvents.map((ev) => {
                const timeLabel = ev.allDay
                  ? lang === 'vi' ? 'Cả ngày' : 'All day'
                  : `${ev.startTime || '00:00'} – ${ev.endTime || '23:59'}`;
                const chipColor = ev.color || '#e11d48';
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onOpenEvent(ev)}
                    className="w-full text-left p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.07] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: chipColor }}
                      />
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-semibold text-white truncate">
                          {ev.title}
                        </div>
                        <div className="text-[11px] text-zinc-400 font-mono flex items-center gap-1.5 mt-0.5">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>{timeLabel}</span>
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                      {ev.startDate}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-zinc-500">
              {lang === 'vi' ? 'Chưa có sự kiện nào trong lịch.' : 'No scheduled events yet.'}
            </div>
          )}

          {/* Quick Add Task */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!quickEventTitle.trim()) return;
              if (onAddTask) {
                onAddTask(quickEventTitle.trim());
                notifySuccess(
                  lang === 'vi' ? 'Đã thêm việc cần làm!' : 'Task added!',
                  quickEventTitle.trim()
                );
                setQuickEventTitle('');
              }
            }}
            className="pt-3 border-t border-white/[0.07] flex items-center gap-2"
          >
            <input
              type="text"
              value={quickEventTitle}
              onChange={(e) => setQuickEventTitle(e.target.value)}
              placeholder={lang === 'vi' ? 'Thêm nhanh việc cần làm...' : 'Quick add a task...'}
              className="flex-1 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.09] text-base sm:text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500/50"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'vi' ? 'Thêm' : 'Add'}</span>
            </button>
          </form>
        </div>

        {/* Right: Nutrition Summary & Habit Checklist */}
        <div className="lg:col-span-6 space-y-5 min-w-0">
          {/* Nutrition Card */}
          <div className="rounded-2xl bg-[#0e070a] border border-white/[0.08] p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-white">
                  {lang === 'vi' ? 'Dinh dưỡng hôm nay' : 'Daily Nutrition'}
                </h2>
                <p className="text-xs font-mono text-zinc-300 mt-0.5">
                  {caloriesConsumed > 0
                    ? `${caloriesConsumed.toLocaleString('vi-VN')} / ${targetCalories.toLocaleString('vi-VN')} kcal`
                    : lang === 'vi'
                      ? 'Chưa ghi nhận bữa ăn'
                      : 'No meals logged yet'}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenMacroModal}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-rose-300 cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'vi' ? 'Ghi nhận' : 'Log'}</span>
              </button>
            </div>

            <div className="w-full h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
              <div
                className="h-full rounded-full bg-rose-500 transition-all duration-500"
                style={{ width: `${calPercent}%` }}
              />
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                <span className="text-[10px] text-zinc-400 block">{lang === 'vi' ? 'Đạm' : 'Protein'}</span>
                <span className="text-xs font-bold text-rose-400 font-mono">{proteinG}g</span>
              </div>
              <div className="p-2 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                <span className="text-[10px] text-zinc-400 block">Carbs</span>
                <span className="text-xs font-bold text-amber-400 font-mono">{carbsG}g</span>
              </div>
              <div className="p-2 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                <span className="text-[10px] text-zinc-400 block">{lang === 'vi' ? 'Béo' : 'Fat'}</span>
                <span className="text-xs font-bold text-sky-400 font-mono">{fatG}g</span>
              </div>
            </div>
          </div>

          {/* Habits Card */}
          <div className="rounded-2xl bg-[#0e070a] border border-white/[0.08] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ListChecks className="w-4 h-4 text-rose-400" />
                <h2 className="text-sm font-bold text-white">
                  {lang === 'vi' ? 'Thói quen hôm nay' : 'Daily Habits'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 hover:text-white cursor-pointer"
              >
                <span>{lang === 'vi' ? 'Quản lý' : 'Manage'}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {activeHabitsList.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {activeHabitsList.map((habit) => {
                  const isDone = habit.completedDates.includes(today);
                  return (
                    <button
                      key={habit.id}
                      type="button"
                      onClick={() => onToggleHabit?.(habit.id, today)}
                      className={`flex items-center justify-between p-2.5 rounded-xl border transition-colors cursor-pointer text-left ${
                        isDone
                          ? 'bg-rose-500/10 border-rose-500/35 text-white'
                          : 'bg-white/[0.03] hover:bg-white/[0.06] border-white/[0.07] text-zinc-300'
                      }`}
                    >
                      <span className={`text-xs font-medium truncate pr-2 ${isDone ? 'line-through text-zinc-400' : 'text-white'}`}>
                        {habit.title}
                      </span>
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                          isDone ? 'bg-rose-600 border-rose-500 text-white' : 'border-white/20'
                        }`}
                      >
                        {isDone && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="py-4 text-center text-xs text-zinc-500 border border-dashed border-white/[0.08] rounded-xl">
                {lang === 'vi'
                  ? 'Chưa có thói quen nào. Bấm Quản lý để tạo.'
                  : 'No habits yet. Tap Manage to create one.'}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
