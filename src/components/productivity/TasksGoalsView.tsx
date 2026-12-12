import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { TaskDateField } from './TaskDateField';
import { parseTaskDate, parseTaskSchedule } from '../../utils/taskScheduleInput';
import {
  Plus,
  Target,
  CheckCircle2,
  Circle,
  Clock,
  Trash2,
  ChevronDown,
  ChevronRight,
  Flag,
  Calendar as CalIcon,
  ListChecks,
  X,
  Pencil,
  Timer,
  Flame,
  Sunrise,
  Sun,
  Sunset,
  LayoutGrid,
  Sparkles,
  AlertCircle,
} from 'lucide-react';
import {
  GoalItem,
  HabitItem,
  RoutineTimeOfDay,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
  TaskItem,
  TaskPriority,
  TaskStatus,
} from '../../types/productivity';
import { CalendarCategory } from '../../types/calendar';
import { ProgressBar } from '../charts/SimpleCharts';
import {
  computeTaskCompletionRatio,
  habitCurrentStreak,
  isHabitDoneOn,
  isTaskOverdue,
  sortTasks,
} from '../../utils/productivityUtils';
import { formatDateString } from '../../utils/calendarUtils';
import { notifySuccess, notifyInfo, notifyWarning, notifyError } from '../../utils/notify';
import { missingRoadmapHabits, orderedGoalTasks, personalRoadmaps, roadmapAlreadyCreated } from '../../utils/personalRoadmaps';

interface TasksGoalsViewProps {
  tasks: TaskItem[];
  goals: GoalItem[];
  goalProgress: { goalId: string; totalTasks: number; completedTasks: number; percent: number }[];
  categories: CalendarCategory[];
  lang: 'vi' | 'en';
  onAddTask: (input: Omit<TaskItem, 'id' | 'createdAt' | 'subtasks'>) => TaskItem;
  onUpdateTask: (id: string, patch: Partial<TaskItem>) => void;
  onDeleteTask: (id: string) => void;
  onSetTaskStatus: (id: string, status: TaskStatus) => void;
  onToggleSubtask: (taskId: string, subtaskId: string) => void;
  onAddSubtask: (taskId: string, title: string) => void;
  onRemoveSubtask: (taskId: string, subtaskId: string) => void;
  onAddGoal: (goal: Omit<GoalItem, 'id' | 'createdAt'>) => GoalItem;
  onUpdateGoal: (id: string, patch: Partial<GoalItem>) => void;
  onDeleteGoal: (id: string) => void;
  onOpenTaskOnCalendar: (dateStr: string) => void;
  onStartFocus?: (taskId: string) => void;
  habits?: HabitItem[];
  onAddHabit?: (habit: Omit<HabitItem, 'id' | 'createdAt' | 'completedDates'>) => HabitItem;
  onToggleHabit?: (id: string, dateStr: string) => void;
  onDeleteHabit?: (id: string) => void;
}

const STATUS_TABS: { id: TaskStatus | 'all'; labelVi: string; labelEn: string }[] = [
  { id: 'all', labelVi: 'Tất cả', labelEn: 'All' },
  { id: 'todo', labelVi: 'Cần làm', labelEn: 'To do' },
  { id: 'in_progress', labelVi: 'Đang làm', labelEn: 'In progress' },
  { id: 'completed', labelVi: 'Hoàn thành', labelEn: 'Completed' },
];

export const TasksGoalsView: React.FC<TasksGoalsViewProps> = ({
  tasks,
  goals,
  goalProgress,
  categories,
  lang,
  onAddTask,
  onUpdateTask,
  onDeleteTask,
  onSetTaskStatus,
  onToggleSubtask,
  onAddSubtask,
  onRemoveSubtask,
  onAddGoal,
  onUpdateGoal,
  onDeleteGoal,
  onOpenTaskOnCalendar,
  onStartFocus,
  habits = [],
  onAddHabit,
  onToggleHabit,
  onDeleteHabit,
}) => {
  const [statusFilter, setStatusFilter] = useState<TaskStatus | 'all'>('all');
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | 'all'>('all');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [showGoalForm, setShowGoalForm] = useState(false);
  const [showHabitForm, setShowHabitForm] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [subtaskDraft, setSubtaskDraft] = useState<Record<string, string>>({});

  // Habit form state
  const [habitTitle, setHabitTitle] = useState('');
  const [habitTimeOfDay, setHabitTimeOfDay] = useState<RoutineTimeOfDay>('morning');
  const [habitColor, setHabitColor] = useState('#039BE5');

  const today = formatDateString(new Date());

  // --- View Mode & Quick Input
  const [viewMode, setViewMode] = useState<'list' | 'matrix'>('list');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickPriority, setQuickPriority] = useState<TaskPriority>('medium');
  const [quickDueOption, setQuickDueOption] = useState<'today' | 'tomorrow' | 'none'>('today');

  const handleQuickAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim()) return;
    const dueDate =
      quickDueOption === 'today'
        ? today
        : quickDueOption === 'tomorrow'
          ? (() => {
              const d = new Date();
              d.setDate(d.getDate() + 1);
              return formatDateString(d);
            })()
          : undefined;

    const trimmed = quickTitle.trim();
    onAddTask({
      title: trimmed,
      priority: quickPriority,
      categoryId: categories[0]?.id || 'tasks',
      dueDate,
      status: 'todo',
    });
    setQuickTitle('');
    notifySuccess(lang === 'vi' ? 'Đã thêm công việc!' : 'Task added!', trimmed, {
      category: 'task',
      targetView: 'tasks',
    });
  };

  const handleToggleTaskStatus = (t: TaskItem) => {
    const nextStatus = t.status === 'completed' ? 'todo' : 'completed';
    onSetTaskStatus(t.id, nextStatus);
    if (nextStatus === 'completed') {
      notifySuccess(lang === 'vi' ? 'Tuyệt vời! Đã hoàn thành công việc!' : 'Task completed!', t.title, {
        category: 'task',
        targetView: 'tasks',
      });
    } else {
      notifyInfo(lang === 'vi' ? 'Đã mở lại công việc' : 'Task reopened', t.title, {
        category: 'task',
        targetView: 'tasks',
      });
    }
  };

  const handleSetTaskStatusDirect = (t: TaskItem, nextStatus: TaskStatus) => {
    onSetTaskStatus(t.id, nextStatus);
    if (nextStatus === 'completed') {
      notifySuccess(lang === 'vi' ? 'Hoàn thành công việc!' : 'Task completed!', t.title, {
        category: 'task',
        targetView: 'tasks',
      });
    } else {
      notifyInfo(lang === 'vi' ? 'Cập nhật trạng thái công việc' : 'Status updated', t.title, {
        category: 'task',
        targetView: 'tasks',
      });
    }
  };

  const handleDeleteTaskWithNotify = (t: TaskItem) => {
    onDeleteTask(t.id);
    notifySuccess(lang === 'vi' ? 'Đã xóa công việc' : 'Task deleted', t.title, {
      category: 'task',
      targetView: 'tasks',
    });
  };

  const handleDeleteGoalWithNotify = (g: GoalItem) => {
    onDeleteGoal(g.id);
    notifySuccess(lang === 'vi' ? 'Đã xóa mục tiêu' : 'Goal deleted', g.title, {
      category: 'task',
      targetView: 'tasks',
    });
  };

  const weekDays = useMemo(() => {
    const now = new Date();
    const day = now.getDay();
    const mondayDiff = day === 0 ? -6 : 1 - day;
    const monday = new Date(now);
    monday.setDate(now.getDate() + mondayDiff);

    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const dateStr = formatDateString(d);
      const dayNameVi = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'][i];
      const dayNameEn = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i];
      return {
        dateStr,
        dayNum: d.getDate(),
        dayName: lang === 'vi' ? dayNameVi : dayNameEn,
        isToday: dateStr === today,
      };
    });
  }, [today, lang]);

  const matrixQuadrants = useMemo(() => {
    const q1: TaskItem[] = []; // Do First (Urgent & Important)
    const q2: TaskItem[] = []; // Schedule (Not Urgent but Important)
    const q3: TaskItem[] = []; // Delegate (Urgent but Not Important)
    const q4: TaskItem[] = []; // Eliminate (Not Urgent & Not Important)

    tasks.forEach((t) => {
      const isUrgent = Boolean(t.dueDate && t.dueDate <= today);
      const isImportant = t.priority === 'high' || Boolean(t.goalId);

      if (isUrgent && isImportant) {
        q1.push(t);
      } else if (!isUrgent && isImportant) {
        q2.push(t);
      } else if (isUrgent && !isImportant) {
        q3.push(t);
      } else {
        q4.push(t);
      }
    });

    return { q1, q2, q3, q4 };
  }, [tasks, today]);

  // --- New task form state
  const [formTitle, setFormTitle] = useState('');
  const [formPriority, setFormPriority] = useState<TaskPriority>('medium');
  const [formCategory, setFormCategory] = useState(categories[0]?.id || 'tasks');
  const [formGoal, setFormGoal] = useState('');
  const [formDueDate, setFormDueDate] = useState(today);
  const [formStartTime, setFormStartTime] = useState('');
  const [formEndTime, setFormEndTime] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [scheduleError, setScheduleError] = useState<ReturnType<typeof parseTaskSchedule>['error']>();

  // --- New goal form state
  const [goalTitle, setGoalTitle] = useState('');
  const [goalCategory, setGoalCategory] = useState(categories[0]?.id || 'study');
  const [goalTargetDate, setGoalTargetDate] = useState('');
  const [goalDescription, setGoalDescription] = useState('');
  const [editingGoal, setEditingGoal] = useState<GoalItem | null>(null);
  const [goalDateError, setGoalDateError] = useState(false);
  const vi = lang === 'vi';

  const openGoalForm = (goal?: GoalItem) => {
    setEditingGoal(goal ?? null);
    setGoalTitle(goal?.title ?? '');
    setGoalDescription(goal?.description ?? '');
    setGoalCategory(goal?.categoryId ?? categories[0]?.id ?? 'study');
    setGoalTargetDate(goal?.targetDate ?? '');
    setGoalDateError(false);
    setShowGoalForm(true);
  };

  const scheduleMessages = {
    date: vi ? 'Ngày không hợp lệ. Dùng DD/MM/YYYY hoặc YYYY-MM-DD.' : 'Enter a valid date as YYYY-MM-DD or DD/MM/YYYY.',
    start: vi ? 'Giờ bắt đầu phải hợp lệ và trước 23:59.' : 'Enter a valid start time before 23:59.',
    end: vi ? 'Giờ kết thúc không hợp lệ. Dùng giờ 24h, ví dụ 18:30.' : 'Enter a valid end time in 24-hour format, such as 18:30.',
    missingDate: vi ? 'Chọn ngày để xếp công việc lên Lịch.' : 'Choose a date to schedule this task.',
    missingStart: vi ? 'Điền giờ bắt đầu trước khi đặt giờ kết thúc.' : 'Enter a start time before setting an end time.',
    order: vi ? 'Giờ kết thúc phải sau giờ bắt đầu trong cùng ngày.' : 'The end time must be later on the same day.',
  };

  const resetTaskForm = () => {
    setFormTitle('');
    setFormPriority('medium');
    setFormCategory(categories[0]?.id || 'tasks');
    setFormGoal('');
    setFormDueDate(today);
    setFormStartTime('');
    setFormEndTime('');
    setFormNotes('');
    setEditingTask(null);
    setScheduleError(undefined);
  };

  const handleSubmitTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;
    const timing = parseTaskSchedule(formDueDate, formStartTime, formEndTime);
    if (timing.error) { setScheduleError(timing.error); return; }

    const payload = {
      title: formTitle.trim(),
      notes: formNotes.trim() || undefined,
      priority: formPriority,
      categoryId: formCategory,
      goalId: formGoal || undefined,
      ...timing.schedule,
    };

    if (editingTask) {
      onUpdateTask(editingTask.id, payload);
      notifySuccess(lang === 'vi' ? 'Đã cập nhật công việc!' : 'Task updated!', payload.title, {
        category: 'task',
        targetView: 'tasks',
      });
    } else {
      onAddTask({ ...payload, status: 'todo' });
      notifySuccess(lang === 'vi' ? 'Đã tạo công việc mới!' : 'Task created!', payload.title, {
        category: 'task',
        targetView: 'tasks',
      });
    }

    resetTaskForm();
    setShowTaskForm(false);
  };

  const handleSubmitGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalTitle.trim()) return;
    const targetDate = parseTaskDate(goalTargetDate);
    if (goalTargetDate.trim() && !targetDate) { setGoalDateError(true); return; }
    const cat = categories.find((c) => c.id === goalCategory);
    const title = goalTitle.trim();
    const payload = {
      title,
      description: goalDescription.trim() || undefined,
      categoryId: goalCategory,
      color: editingGoal?.categoryId === goalCategory ? editingGoal.color : cat?.color || '#3F51B5',
      targetDate,
    };
    if (editingGoal) onUpdateGoal(editingGoal.id, payload);
    else onAddGoal(payload);
    setShowGoalForm(false);
    notifySuccess(editingGoal
      ? (vi ? 'Đã cập nhật mục tiêu!' : 'Goal updated!')
      : (vi ? 'Đã tạo mục tiêu mới!' : 'Goal created!'), title, {
      category: 'task',
      targetView: 'tasks',
    });
  };

  const handleSubmitHabit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!habitTitle.trim() || !onAddHabit) return;
    const title = habitTitle.trim();
    onAddHabit({
      title,
      category: 'personal',
      timeOfDay: habitTimeOfDay,
      color: habitColor,
      targetDaysPerWeek: 7,
    });
    setHabitTitle('');
    setShowHabitForm(false);
    notifySuccess(lang === 'vi' ? 'Đã tạo thói quen mới!' : 'Habit created!', title, {
      category: 'task',
      targetView: 'tasks',
    });
  };

  const toggleExpanded = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const filteredTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = tasks.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (q && !`${t.title} ${t.notes || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
    return sortTasks(list);
  }, [tasks, statusFilter, priorityFilter, query]);

  const counts = useMemo(
    () => ({
      all: tasks.length,
      todo: tasks.filter((t) => t.status === 'todo').length,
      in_progress: tasks.filter((t) => t.status === 'in_progress').length,
      completed: tasks.filter((t) => t.status === 'completed').length,
      overdue: tasks.filter((t) => isTaskOverdue(t, today)).length,
    }),
    [tasks, today]
  );

  const categoryOf = (id: string) => categories.find((c) => c.id === id);

  const createPersonalRoadmap = (template: typeof personalRoadmaps[number]) => {
    if (roadmapAlreadyCreated(goals, template)) return;
    const categoryId = categories.some(category => category.id === template.categoryId)
      ? template.categoryId : categories[0]?.id ?? 'personal';
    const goal = onAddGoal({
      title: template.title[lang], description: template.description[lang],
      categoryId, color: template.color, templateId: template.id,
    });
    for (const [index, step] of template.steps.entries()) {
      onAddTask({ title: step[lang], categoryId, goalId: goal.id, roadmapStep: index + 1, status: 'todo', priority: 'medium' });
    }
    for (const habit of missingRoadmapHabits(habits, template)) {
      onAddHabit?.({
        title: habit.title[lang], category: categoryId, color: template.color,
        timeOfDay: habit.timeOfDay, targetDaysPerWeek: habit.targetDaysPerWeek,
      });
    }
    notifySuccess(lang === 'vi' ? 'Đã tạo lộ trình cá nhân' : 'Personal roadmap created', goal.title);
  };

  return (
    <div className="flex-1 flex flex-col w-full min-w-0 lg:h-full lg:overflow-y-auto bg-gray-50/50 dark:bg-transparent p-0 sm:p-5 lg:p-8 select-none">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 sm:mb-6">
        <div>
          <div className="flex items-center gap-2">
            <ListChecks className="w-6 h-6 text-rose-600 dark:text-rose-400" />
            <h1 className="text-xl md:text-2xl font-semibold text-slate-900 dark:text-white">
              {lang === 'vi' ? 'Công Việc & Mục Tiêu' : 'Tasks & Goals'}
            </h1>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            {lang === 'vi'
              ? 'Quản lý công việc theo ưu tiên và hạn chót. Task có giờ sẽ tự hiện trên Lịch.'
              : 'Manage tasks by priority and deadline. Timed tasks appear on the Calendar automatically.'}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2">
          <button
            onClick={() => {
              resetTaskForm();
              setShowTaskForm(true);
            }}
            className="flex items-center justify-center gap-1.5 min-w-0 min-h-11 px-2 sm:px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{lang === 'vi' ? 'Thêm công việc' : 'New task'}</span>
          </button>
          <button
            onClick={() => openGoalForm()}
            className="flex items-center justify-center gap-1.5 min-w-0 min-h-11 px-2 sm:px-3.5 py-2 bg-white dark:bg-white/[0.04] border border-gray-300 dark:border-white/[0.1] hover:bg-gray-50 dark:hover:bg-white/[0.08] text-gray-700 dark:text-gray-200 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
          >
            <Target className="w-4 h-4 text-rose-500" />
            <span>{lang === 'vi' ? 'Thêm mục tiêu' : 'New goal'}</span>
          </button>
        </div>
      </div>

      <details className="mb-4 rounded-xl border border-slate-200 bg-white px-3 dark:border-white/10 dark:bg-white/[0.03]">
        <summary className="min-h-11 py-3 cursor-pointer font-bold text-sm">
          {lang === 'vi' ? 'Lộ trình cá nhân' : 'Personal roadmaps'}
        </summary>
        <p className="mb-3 text-xs text-slate-600 dark:text-slate-300">
          {lang === 'vi' ? 'Chọn một mẫu để tạo mục tiêu và các bước thực hiện. Bạn có thể chỉnh tên, ngày hạn và lịch sau khi tạo.' : 'Choose a template to create a goal and its action steps. Edit names, deadlines and schedules after creating it.'}
        </p>
        <div className="grid gap-2 pb-3 sm:grid-cols-2 xl:grid-cols-3">
          {personalRoadmaps.map(template => {
            const created = roadmapAlreadyCreated(goals, template);
            return <article className="min-w-0 rounded-xl border border-slate-200 p-3 dark:border-white/10" key={template.id}>
              <h3 className="text-sm font-bold">{template.title[lang]}</h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{template.description[lang]}</p>
              <details className="my-2 text-xs">
                <summary className="cursor-pointer py-1">{lang === 'vi' ? 'Xem các bước' : 'View steps'} ({template.steps.length})</summary>
                <ol className="list-decimal space-y-1 py-1 pl-5">
                  {template.steps.map(step => <li key={step.en}>{step[lang]}</li>)}
                </ol>
                {template.habits.length > 0 && onAddHabit && <p className="mt-2 text-slate-600 dark:text-slate-300">
                  {lang === 'vi' ? 'Thói quen' : 'Habits'} · {template.habits.map(habit => habit.title[lang]).join(' · ')}
                </p>}
              </details>
              <button type="button" disabled={created} onClick={() => createPersonalRoadmap(template)}
                aria-label={lang === 'vi' ? `Tạo lộ trình ${template.title.vi}` : `Create roadmap ${template.title.en}`}
                className="min-h-11 w-full rounded-lg bg-rose-600 px-3 text-xs font-bold text-white disabled:bg-slate-200 disabled:text-slate-600 dark:disabled:bg-white/10 dark:disabled:text-slate-300">
                {created ? (lang === 'vi' ? 'Đã tạo' : 'Created') : (lang === 'vi' ? 'Tạo lộ trình' : 'Create roadmap')}
              </button>
            </article>;
          })}
        </div>
      </details>

      {/* Summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 mb-4 sm:mb-6">
        {[
          {
            label: lang === 'vi' ? 'Tổng công việc' : 'Total tasks',
            value: counts.all,
            cls: 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40',
            icon: ListChecks,
          },
          {
            label: lang === 'vi' ? 'Đang làm' : 'In progress',
            value: counts.in_progress,
            cls: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40',
            icon: Clock,
          },
          {
            label: lang === 'vi' ? 'Hoàn thành' : 'Completed',
            value: counts.completed,
            cls: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40',
            icon: CheckCircle2,
          },
          {
            label: lang === 'vi' ? 'Quá hạn' : 'Overdue',
            value: counts.overdue,
            cls: 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40',
            icon: Flag,
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white dark:bg-white/[0.03] backdrop-blur-xl min-w-0 p-2.5 sm:p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.08] shadow-xs flex items-center gap-2 sm:gap-3"
            >
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${card.cls}`}>
                <Icon className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-400 [overflow-wrap:anywhere]">
                  {card.label}
                </div>
                <div className="text-xl font-semibold text-slate-900 dark:text-white tabular-nums tracking-tight mt-0.5">{card.value}</div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 min-w-0 gap-5 sm:gap-6">
        {/* Tasks column */}
        <div className="xl:col-span-7 min-w-0 space-y-4">
          {/* Quick Task Input Bar */}
          <form
            onSubmit={handleQuickAddTask}
            className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-xl border border-slate-200 dark:border-white/[0.08] p-2.5 shadow-xs grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Plus className="w-4 h-4 text-rose-500 shrink-0 ml-1.5" />
              <input
                type="text"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder={
                  lang === 'vi' ? 'Thêm nhanh công việc…' : 'Quick add a task…'
                }
                className="w-full min-w-0 min-h-11 text-base sm:text-xs bg-transparent border-none outline-none text-gray-800 dark:text-gray-100 placeholder:text-gray-400"
              />
            </div>

            <button
              type="submit"
              disabled={!quickTitle.trim()}
              className="col-start-2 row-start-1 min-h-11 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
            >
              {lang === 'vi' ? 'Thêm' : 'Add'}
            </button>
            <div className="col-span-2 row-start-2 grid grid-cols-1 sm:grid-cols-2 min-w-0 gap-2">
              <div className="grid grid-cols-3 min-w-0 bg-slate-100 dark:bg-white/[0.05] p-0.5 rounded-lg text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setQuickPriority('high')}
                  className={`px-1 min-h-10 rounded-md transition-all cursor-pointer min-w-0 ${
                    quickPriority === 'high'
                      ? 'bg-rose-500 text-white shadow-xs'
                      : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 inline-block mr-1" />{lang === 'vi' ? 'Gấp' : 'High'}
                </button>
                <button
                  type="button"
                  onClick={() => setQuickPriority('medium')}
                  className={`px-1 min-h-10 rounded-md transition-all cursor-pointer min-w-0 ${
                    quickPriority === 'medium'
                      ? 'bg-amber-500 text-white shadow-xs'
                      : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 inline-block mr-1" />{lang === 'vi' ? 'Vừa' : 'Medium'}
                </button>
                <button
                  type="button"
                  onClick={() => setQuickPriority('low')}
                  className={`px-1 min-h-10 rounded-md transition-all cursor-pointer min-w-0 ${
                    quickPriority === 'low'
                      ? 'bg-slate-400 text-white shadow-xs'
                      : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block mr-1" />{lang === 'vi' ? 'Nhẹ' : 'Low'}
                </button>
              </div>

              <div className="grid grid-cols-3 min-w-0 bg-slate-100 dark:bg-white/[0.05] p-0.5 rounded-lg text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setQuickDueOption('today')}
                  className={`px-1 min-h-10 rounded-md transition-all cursor-pointer min-w-0 ${
                    quickDueOption === 'today'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
                  }`}
                >
                  {lang === 'vi' ? 'Hôm nay' : 'Today'}
                </button>
                <button
                  type="button"
                  onClick={() => setQuickDueOption('tomorrow')}
                  className={`px-1 min-h-10 rounded-md transition-all cursor-pointer min-w-0 ${
                    quickDueOption === 'tomorrow'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
                  }`}
                >
                  {lang === 'vi' ? 'Ngày mai' : 'Tmrw'}
                </button>
                <button
                  type="button"
                  onClick={() => setQuickDueOption('none')}
                  className={`px-1 min-h-10 rounded-md transition-all cursor-pointer min-w-0 ${
                    quickDueOption === 'none'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
                  }`}
                >
                  {lang === 'vi' ? 'Không hạn' : 'No date'}
                </button>
              </div>
            </div>
          </form>

          {/* View Mode Toggle & Filters */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2">
            <div className="p-1 rounded-full bg-white/[0.04] dark:bg-white/[0.04] backdrop-blur-2xl border border-white/[0.12] shadow-[0_4px_20px_rgba(0,0,0,0.3)] grid grid-cols-2 min-w-0 sm:flex items-center gap-1 text-xs font-semibold">
              <button
                onClick={() => setViewMode('list')}
                className={`px-2 sm:px-3.5 min-h-10 py-1.5 rounded-full flex min-w-0 items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-white text-slate-950 font-extrabold shadow-[0_2px_12px_rgba(255,255,255,0.4)]'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                <ListChecks className="w-3.5 h-3.5" />
                <span>{lang === 'vi' ? 'Danh sách' : 'List'}</span>
              </button>
              <button
                onClick={() => setViewMode('matrix')}
                className={`px-2 sm:px-3.5 min-h-10 py-1.5 rounded-full flex min-w-0 items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  viewMode === 'matrix'
                    ? 'bg-white text-slate-950 font-extrabold shadow-[0_2px_12px_rgba(255,255,255,0.4)]'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>{lang === 'vi' ? 'Ma trận Eisenhower' : 'Eisenhower Matrix'}</span>
              </button>
            </div>

            {viewMode === 'list' && (
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] min-w-0 gap-2 sm:flex sm:flex-wrap sm:flex-1 sm:justify-end">
                <div className="p-1 rounded-full bg-white/[0.04] dark:bg-white/[0.04] backdrop-blur-2xl border border-white/[0.12] shadow-[0_4px_20px_rgba(0,0,0,0.3)] col-span-2 grid grid-cols-4 sm:flex items-center gap-0.5 text-xs font-semibold">
                  {STATUS_TABS.map((tab) => (
                    <button
                      key={tab.id}
                      onClick={() => setStatusFilter(tab.id)}
                      className={`px-1 sm:px-3 min-h-10 py-1 rounded-full transition-all cursor-pointer text-[11px] leading-tight whitespace-normal ${
                        statusFilter === tab.id
                          ? 'bg-white text-slate-950 font-extrabold shadow-[0_2px_10px_rgba(255,255,255,0.4)]'
                          : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
                      }`}
                    >
                      {lang === 'vi' ? tab.labelVi : tab.labelEn}
                    </button>
                  ))}
                </div>

                <select
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value as TaskPriority | 'all')}
                  className="min-w-0 min-h-11 text-base sm:text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] text-gray-700 dark:text-gray-200"
                >
                  <option value="all">{lang === 'vi' ? 'Mọi ưu tiên' : 'All priorities'}</option>
                  <option value="high">{lang === 'vi' ? 'Cao' : 'High'}</option>
                  <option value="medium">{lang === 'vi' ? 'Trung bình' : 'Medium'}</option>
                  <option value="low">{lang === 'vi' ? 'Thấp' : 'Low'}</option>
                </select>

                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={lang === 'vi' ? 'Tìm công việc...' : 'Search tasks...'}
                  className="w-full sm:w-32 lg:w-40 min-w-0 min-h-11 text-base sm:text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] text-gray-800 dark:text-gray-100"
                />
              </div>
            )}
          </div>

          {/* Eisenhower Matrix View */}
          {viewMode === 'matrix' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Q1: Do First */}
              <div className="bg-rose-50/40 dark:bg-rose-950/20 border border-rose-300/80 dark:border-rose-900/60 rounded-2xl p-4 flex flex-col min-h-[220px]">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                    <h4 className="text-xs font-bold text-rose-700 dark:text-rose-300 uppercase tracking-wider">
                      {lang === 'vi' ? 'Q1: Làm Ngay (Khẩn cấp & Quan trọng)' : 'Q1: Do First (Urgent & Important)'}
                    </h4>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-rose-200/60 dark:bg-rose-900/40 text-rose-800 dark:text-rose-200 font-bold">
                    {matrixQuadrants.q1.length}
                  </span>
                </div>
                <p className="text-[10px] text-gray-500 dark:text-gray-400 mb-3">
                  {lang === 'vi' ? 'Hạn hôm nay/quá hạn & ưu tiên cao. Cần giải quyết ngay lập tức.' : 'Due today/overdue & high priority. Do right away.'}
                </p>
                <div className="space-y-1.5 flex-1 overflow-y-auto max-h-64">
                  {matrixQuadrants.q1.length === 0 ? (
                    <div className="text-[11px] text-gray-400 italic text-center py-6">
                      {lang === 'vi' ? 'Không có việc khẩn cấp!' : 'No urgent tasks!'}
                    </div>
                  ) : (
                    matrixQuadrants.q1.map((t) => (
                      <div
                        key={t.id}
                        className="bg-white dark:bg-white/[0.03] backdrop-blur-xl p-2.5 rounded-xl border border-rose-200/50 dark:border-rose-900/40 flex items-center justify-between gap-2 text-xs shadow-2xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => handleToggleTaskStatus(t)}
                            className="cursor-pointer shrink-0"
                          >
                            {t.status === 'completed' ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                            ) : (
                              <Circle className="w-4 h-4 text-gray-300 dark:text-gray-600 hover:text-emerald-500" />
                            )}
                          </button>
                          <span className={`truncate font-medium ${t.status === 'completed' ? 'line-through text-gray-400' : 'text-gray-800 dark:text-gray-100'}`}>
                            {t.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {onStartFocus && t.status !== 'completed' && (
                            <button
                              onClick={() => onStartFocus(t.id)}
                              className="p-1 rounded text-violet-600 hover:bg-violet-50 dark:hover:bg-violet-950/40 cursor-pointer"
                              title={lang === 'vi' ? 'Bắt đầu Focus' : 'Start Focus'}
                            >
                              <Timer className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => handleDeleteTaskWithNotify(t)}
                            className="p-1 text-gray-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Q2: Schedule */}
              <div className="bg-rose-50/40 dark:bg-rose-950/20 border border-rose-300/80 dark:border-rose-900/60 rounded-2xl p-4 flex flex-col min-h-[220px]">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                    <h4 className="text-xs font-bold text-rose-700 dark:text-rose-300 uppercase tracking-wider">
                      {lang === 'vi' ? 'Q2: Lên Kế Hoạch (Quan trọng, Chưa gấp)' : 'Q2: Schedule (Important, Not Urgent)'}
                    </h4>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-rose-200/60 dark:bg-blue-900/40 text-rose-800 dark:text-rose-200 font-bold">
                    {matrixQuadrants.q2.length}
                  </span>
                </div>
                <p className="text-[10px] text-gray-500 dark:text-gray-400 mb-3">
                  {lang === 'vi' ? 'Mục tiêu dài hạn, phát triển bản thân và dự án chiến lược.' : 'Long-term goals and strategic deep work.'}
                </p>
                <div className="space-y-1.5 flex-1 overflow-y-auto max-h-64">
                  {matrixQuadrants.q2.length === 0 ? (
                    <div className="text-[11px] text-gray-400 italic text-center py-6">
                      {lang === 'vi' ? 'Trống' : 'Empty'}
                    </div>
                  ) : (
                    matrixQuadrants.q2.map((t) => (
                      <div
                        key={t.id}
                        className="bg-white dark:bg-white/[0.03] backdrop-blur-xl p-2.5 rounded-xl border border-rose-200/50 dark:border-rose-900/40 flex items-center justify-between gap-2 text-xs shadow-2xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => handleToggleTaskStatus(t)}
                            className="cursor-pointer shrink-0"
                          >
                            {t.status === 'completed' ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                            ) : (
                              <Circle className="w-4 h-4 text-gray-300 dark:text-gray-600 hover:text-emerald-500" />
                            )}
                          </button>
                          <span className={`truncate font-medium ${t.status === 'completed' ? 'line-through text-gray-400' : 'text-gray-800 dark:text-gray-100'}`}>
                            {t.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {onStartFocus && t.status !== 'completed' && (
                            <button
                              onClick={() => onStartFocus(t.id)}
                              className="p-1 rounded text-violet-600 hover:bg-violet-50 dark:hover:bg-violet-950/40 cursor-pointer"
                              title={lang === 'vi' ? 'Bắt đầu Focus' : 'Start Focus'}
                            >
                              <Timer className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => handleDeleteTaskWithNotify(t)}
                            className="p-1 text-gray-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Q3: Delegate / Quick */}
              <div className="bg-amber-50/40 dark:bg-amber-950/20 border border-amber-300/80 dark:border-amber-900/60 rounded-2xl p-4 flex flex-col min-h-[220px]">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                    <h4 className="text-xs font-bold text-amber-700 dark:text-amber-300 uppercase tracking-wider">
                      {lang === 'vi' ? 'Q3: Xử Lý Nhanh (Gấp, Ít quan trọng)' : 'Q3: Delegate (Urgent, Not Important)'}
                    </h4>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-200/60 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 font-bold">
                    {matrixQuadrants.q3.length}
                  </span>
                </div>
                <p className="text-[10px] text-gray-500 dark:text-gray-400 mb-3">
                  {lang === 'vi' ? 'Việc lặt vặt, phản hồi tin nhắn hoặc ủy thác nếu có thể.' : 'Interfering tasks or quick operational items.'}
                </p>
                <div className="space-y-1.5 flex-1 overflow-y-auto max-h-64">
                  {matrixQuadrants.q3.length === 0 ? (
                    <div className="text-[11px] text-gray-400 italic text-center py-6">
                      {lang === 'vi' ? 'Trống' : 'Empty'}
                    </div>
                  ) : (
                    matrixQuadrants.q3.map((t) => (
                      <div
                        key={t.id}
                        className="bg-white dark:bg-white/[0.03] backdrop-blur-xl p-2.5 rounded-xl border border-amber-200/50 dark:border-amber-900/40 flex items-center justify-between gap-2 text-xs shadow-2xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => handleToggleTaskStatus(t)}
                            className="cursor-pointer shrink-0"
                          >
                            {t.status === 'completed' ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                            ) : (
                              <Circle className="w-4 h-4 text-gray-300 dark:text-gray-600 hover:text-emerald-500" />
                            )}
                          </button>
                          <span className={`truncate font-medium ${t.status === 'completed' ? 'line-through text-gray-400' : 'text-gray-800 dark:text-gray-100'}`}>
                            {t.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => handleDeleteTaskWithNotify(t)}
                            className="p-1 text-gray-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Q4: Eliminate */}
              <div className="bg-slate-50/40 dark:bg-white/[0.03] border border-slate-300/80 dark:border-white/[0.08] rounded-2xl p-4 flex flex-col min-h-[220px]">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                    <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                      {lang === 'vi' ? 'Q4: Cân Nhắc Hủy (Không gấp, Không quan trọng)' : 'Q4: Eliminate (Not Urgent, Not Important)'}
                    </h4>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-200/60 dark:bg-white/[0.05] text-slate-700 dark:text-slate-300 font-bold">
                    {matrixQuadrants.q4.length}
                  </span>
                </div>
                <p className="text-[10px] text-gray-500 dark:text-gray-400 mb-3">
                  {lang === 'vi' ? 'Việc gây xao nhãng, nên trì hoãn hoặc loại bỏ.' : 'Time-wasters or non-essential backlog.'}
                </p>
                <div className="space-y-1.5 flex-1 overflow-y-auto max-h-64">
                  {matrixQuadrants.q4.length === 0 ? (
                    <div className="text-[11px] text-gray-400 italic text-center py-6">
                      {lang === 'vi' ? 'Trống' : 'Empty'}
                    </div>
                  ) : (
                    matrixQuadrants.q4.map((t) => (
                      <div
                        key={t.id}
                        className="bg-white dark:bg-white/[0.03] backdrop-blur-xl p-2.5 rounded-xl border border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2 text-xs shadow-2xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => handleToggleTaskStatus(t)}
                            className="cursor-pointer shrink-0"
                          >
                            {t.status === 'completed' ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                            ) : (
                              <Circle className="w-4 h-4 text-gray-300 dark:text-gray-600 hover:text-emerald-500" />
                            )}
                          </button>
                          <span className={`truncate font-medium ${t.status === 'completed' ? 'line-through text-gray-400' : 'text-gray-800 dark:text-gray-100'}`}>
                            {t.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => handleDeleteTaskWithNotify(t)}
                            className="p-1 text-gray-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {/* Overdue Triage Strip */}
          {counts.overdue > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-amber-800 dark:text-amber-200 font-semibold">
                <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                <span>
                  {lang === 'vi'
                    ? `Có ${counts.overdue} công việc đang quá hạn.`
                    : `${counts.overdue} overdue task(s) need attention.`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const overdueItems = tasks.filter((t) => isTaskOverdue(t, today));
                  overdueItems.forEach((t) => onUpdateTask(t.id, { dueDate: today }));
                  notifySuccess(
                    lang === 'vi' ? 'Đã dời lịch về hôm nay!' : 'Rescheduled to today!',
                    lang === 'vi'
                      ? `${overdueItems.length} công việc quá hạn đã chuyển sang hôm nay.`
                      : `Moved ${overdueItems.length} overdue tasks to today.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold cursor-pointer transition-colors"
              >
                {lang === 'vi' ? 'Dời tất cả về hôm nay' : 'Move all to today'}
              </button>
            </div>
          )}

          {/* Task list (only in list view) */}
          {viewMode === 'list' && (
            <>
              {filteredTasks.length === 0 ? (
                <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-xl border border-dashed border-gray-300 dark:border-white/[0.1] p-10 text-center">
                  <ListChecks className="w-8 h-8 text-gray-300 dark:text-gray-600 mx-auto mb-2" />
                  <p className="text-xs text-gray-400">
                    {lang === 'vi' ? 'Không có công việc nào phù hợp bộ lọc.' : 'No tasks match this filter.'}
                  </p>
                </div>
              ) : (
            <div className="space-y-2">
              {filteredTasks.map((task) => {
                const cat = categoryOf(task.categoryId);
                const priority = TASK_PRIORITY_META[task.priority];
                const ratio = computeTaskCompletionRatio(task);
                const overdue = isTaskOverdue(task, today);
                const isOpen = expanded.has(task.id);
                const goal = goals.find((g) => g.id === task.goalId);
                const doneSubtasks = task.subtasks.filter((s) => s.done).length;

                return (
                  <div
                    key={task.id}
                    className={`bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-xl border shadow-xs transition-colors ${
                      overdue
                        ? 'border-rose-200 dark:border-rose-900/70'
                        : 'border-slate-200 dark:border-white/[0.08]'
                    }`}
                  >
                    <div className="p-3.5 flex items-start gap-3">
                      <button
                        onClick={() => handleToggleTaskStatus(task)}
                        className="mt-0.5 shrink-0 cursor-pointer"
                        title={lang === 'vi' ? 'Đánh dấu hoàn thành' : 'Toggle complete'}
                      >
                        {task.status === 'completed' ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                        ) : (
                          <Circle className="w-5 h-5 text-gray-300 dark:text-gray-600 hover:text-emerald-500 transition-colors" />
                        )}
                      </button>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <h4
                            className={`text-sm font-semibold leading-snug min-w-0 [overflow-wrap:anywhere] ${
                              task.status === 'completed'
                                ? 'line-through text-gray-400'
                                : 'text-gray-900 dark:text-gray-100'
                            }`}
                          >
                            {task.title}
                          </h4>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              onClick={() => {
                                setEditingTask(task);
                                setScheduleError(undefined);
                                setFormTitle(task.title);
                                setFormPriority(task.priority);
                                setFormCategory(task.categoryId);
                                setFormGoal(task.goalId || '');
                                setFormDueDate(task.dueDate || '');
                                setFormStartTime(task.startTime || '');
                                setFormEndTime(task.endTime || '');
                                setFormNotes(task.notes || '');
                                setShowTaskForm(true);
                              }}
                              className="p-1 text-gray-400 hover:text-rose-600 rounded cursor-pointer"
                              title={lang === 'vi' ? 'Sửa' : 'Edit'}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteTaskWithNotify(task)}
                              className="p-1 text-gray-400 hover:text-rose-600 rounded cursor-pointer"
                              title={lang === 'vi' ? 'Xóa' : 'Delete'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${priority.badgeClass}`}
                          >
                            {lang === 'vi' ? priority.labelVi : priority.label}
                          </span>
                          <span
                            className="text-[10px] px-1.5 py-0.5 rounded border font-medium text-gray-600 dark:text-gray-300 border-slate-200 dark:border-white/[0.08] flex items-center gap-1"
                            style={{ borderLeftColor: cat?.color, borderLeftWidth: 3 }}
                          >
                            {lang === 'vi' ? cat?.nameVi || task.categoryId : cat?.name || task.categoryId}
                          </span>
                          {task.dueDate && (
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-mono font-medium flex items-center gap-1 ${
                                overdue
                                  ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300'
                                  : 'bg-gray-100 text-gray-500 dark:bg-white/[0.04] dark:text-gray-400'
                              }`}
                            >
                              <CalIcon className="w-2.5 h-2.5" />
                              {task.dueDate}
                              {task.startTime && ` · ${task.startTime}${task.endTime ? '–' + task.endTime : ''}`}
                            </span>
                          )}
                          {goal && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-indigo-300 font-medium flex items-center gap-1">
                              <Target className="w-2.5 h-2.5" />
                              {goal.title}
                            </span>
                          )}
                          {task.subtasks.length > 0 && (
                            <button
                              onClick={() => toggleExpanded(task.id)}
                              className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 dark:bg-white/[0.04] text-gray-500 dark:text-gray-400 font-medium flex items-center gap-1 cursor-pointer hover:bg-gray-200 dark:hover:bg-white/[0.1]"
                            >
                              {isOpen ? (
                                <ChevronDown className="w-2.5 h-2.5" />
                              ) : (
                                <ChevronRight className="w-2.5 h-2.5" />
                              )}
                              {doneSubtasks}/{task.subtasks.length}
                            </button>
                          )}
                          {task.dueDate && task.startTime && (
                            <button
                              onClick={() => onOpenTaskOnCalendar(task.dueDate!)}
                              className="text-[10px] px-1.5 py-0.5 rounded text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-medium cursor-pointer"
                            >
                              {lang === 'vi' ? 'Xem trên Lịch' : 'View on Calendar'}
                            </button>
                          )}
                          {task.status !== 'completed' && onStartFocus && (
                            <button
                              onClick={() => onStartFocus(task.id)}
                              className="text-[10px] px-2 py-0.5 rounded text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-950/40 hover:bg-violet-100 dark:hover:bg-violet-900/50 font-medium cursor-pointer flex items-center gap-1 transition-colors"
                              title={
                                lang === 'vi'
                                  ? 'Bắt đầu phiên tập trung Pomodoro cho công việc này'
                                  : 'Start Pomodoro focus session for this task'
                              }
                            >
                              <Timer className="w-2.5 h-2.5" />
                              <span>{lang === 'vi' ? 'Tập trung' : 'Focus'}</span>
                            </button>
                          )}
                          {task.status !== 'completed' && (!task.startTime || !task.dueDate) && (
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateTask(task.id, {
                                  dueDate: task.dueDate || today,
                                  startTime: task.startTime || '09:00',
                                  endTime: task.endTime || '10:00',
                                });
                                notifySuccess(
                                  lang === 'vi' ? 'Đã đưa lên Lịch!' : 'Scheduled on Calendar!',
                                  `${task.title} (${task.dueDate || today} · ${task.startTime || '09:00'})`
                                );
                              }}
                              className="text-[10px] px-2 py-0.5 rounded text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/50 font-medium cursor-pointer flex items-center gap-1 transition-colors"
                            >
                              <CalIcon className="w-2.5 h-2.5" />
                              <span>{lang === 'vi' ? 'Lên lịch' : 'Schedule'}</span>
                            </button>
                          )}
                          {task.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() => {
                                const baseDate = task.dueDate && task.dueDate >= today ? new Date(task.dueDate) : new Date();
                                baseDate.setDate(baseDate.getDate() + 1);
                                const nextDate = formatDateString(baseDate);
                                onUpdateTask(task.id, { dueDate: nextDate });
                                notifyInfo(
                                  lang === 'vi' ? 'Đã dời sang ngày hôm sau' : 'Snoozed +1 day',
                                  `${task.title} → ${nextDate}`
                                );
                              }}
                              className="text-[10px] px-1.5 py-0.5 rounded text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.12] font-medium cursor-pointer transition-colors"
                              title={lang === 'vi' ? 'Dời hạn +1 ngày' : 'Snooze +1 day'}
                            >
                              +1d
                            </button>
                          )}
                        </div>

                        {task.subtasks.length > 0 && (
                          <div className="mt-2">
                            <ProgressBar
                              percent={Math.round(ratio * 100)}
                              color={task.status === 'completed' ? '#33B679' : cat?.color || '#3F51B5'}
                              height={4}
                            />
                          </div>
                        )}

                        {/* Sub-tasks */}
                        {isOpen && (
                          <div className="mt-2.5 pl-1 space-y-1.5 border-l-2 border-gray-100 dark:border-white/[0.08] ml-1">
                            {task.subtasks.map((sub) => (
                              <div key={sub.id} className="flex items-center gap-2 pl-2 group/sub">
                                <button
                                  onClick={() => onToggleSubtask(task.id, sub.id)}
                                  className="shrink-0 cursor-pointer"
                                >
                                  {sub.done ? (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                                  ) : (
                                    <Circle className="w-3.5 h-3.5 text-gray-300 dark:text-gray-600" />
                                  )}
                                </button>
                                <span
                                  className={`text-[11px] flex-1 ${
                                    sub.done ? 'line-through text-gray-400' : 'text-gray-700 dark:text-gray-300'
                                  }`}
                                >
                                  {sub.title}
                                </span>
                                <button
                                  onClick={() => onRemoveSubtask(task.id, sub.id)}
                                  className="opacity-0 group-hover/sub:opacity-100 text-gray-300 hover:text-rose-500 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ))}

                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                const draft = subtaskDraft[task.id] || '';
                                if (!draft.trim()) return;
                                onAddSubtask(task.id, draft);
                                setSubtaskDraft((prev) => ({ ...prev, [task.id]: '' }));
                              }}
                              className="flex items-center gap-1.5 pl-2 pt-1"
                            >
                              <Plus className="w-3 h-3 text-gray-400 shrink-0" />
                              <input
                                type="text"
                                value={subtaskDraft[task.id] || ''}
                                onChange={(e) =>
                                  setSubtaskDraft((prev) => ({ ...prev, [task.id]: e.target.value }))
                                }
                                placeholder={
                                  lang === 'vi' ? 'Thêm việc con...' : 'Add sub-task...'
                                }
                                className="flex-1 text-[11px] bg-transparent border-b border-transparent focus:border-rose-400 outline-hidden py-0.5 text-gray-700 dark:text-gray-300"
                              />
                            </form>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Status selector */}
                    <div className="px-3.5 pb-2.5 flex items-center gap-1">
                      {(['todo', 'in_progress', 'completed'] as TaskStatus[]).map((st) => {
                        const meta = TASK_STATUS_META[st];
                        const active = task.status === st;
                        return (
                          <button
                            key={st}
                            onClick={() => handleSetTaskStatusDirect(task, st)}
                            className={`text-[10px] px-2 py-0.5 rounded-full font-semibold transition-all cursor-pointer border ${
                              active
                                ? 'text-white border-transparent'
                                : 'text-gray-500 dark:text-gray-400 border-slate-200 dark:border-white/[0.08] hover:bg-gray-50 dark:hover:bg-white/[0.08]'
                            }`}
                            style={active ? { backgroundColor: meta.color } : undefined}
                          >
                            {lang === 'vi' ? meta.labelVi : meta.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          </>
        )}
        </div>

        {/* Goals column */}
        <div className="xl:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
              <Target className="w-4 h-4 text-rose-500" />
              {lang === 'vi' ? 'Mục tiêu & Tiến độ' : 'Goals & Progress'}
            </h2>
            <span className="text-[11px] text-gray-400 font-mono">{goals.length}</span>
          </div>

          {goals.length === 0 ? (
            <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-xl border border-dashed border-gray-300 dark:border-white/[0.1] p-8 text-center">
              <Target className="w-8 h-8 text-gray-300 dark:text-gray-600 mx-auto mb-2" />
              <p className="text-xs text-gray-400">
                {lang === 'vi' ? 'Chưa có mục tiêu nào.' : 'No goals yet.'}
              </p>
            </div>
          ) : (
            goals.map((goal) => {
              const prog = goalProgress.find((p) => p.goalId === goal.id);
              const percent = prog?.percent || 0;
              const linked = orderedGoalTasks(tasks, goal.id);
              return (
                <div
                  key={goal.id}
                  className="bg-white dark:bg-white/[0.03] backdrop-blur-xl p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold text-gray-900 dark:text-gray-100 leading-snug">
                        {goal.title}
                      </h4>
                      {goal.description && (
                        <p className="text-[11px] text-gray-400 mt-0.5 line-clamp-2">
                          {goal.description}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button type="button" onClick={() => openGoalForm(goal)}
                        className="grid size-8 place-items-center rounded text-gray-500 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-white/10"
                        aria-label={vi ? `Sửa mục tiêu ${goal.title}` : `Edit goal ${goal.title}`}>
                        <Pencil size={15} aria-hidden />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteGoalWithNotify(goal)}
                        className="grid size-8 place-items-center rounded text-gray-500 hover:text-rose-500"
                        aria-label={vi ? `Xóa mục tiêu ${goal.title}` : `Delete goal ${goal.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] mb-1.5">
                    <span className="text-gray-500 dark:text-gray-400 font-medium">
                      {prog?.completedTasks || 0}/{prog?.totalTasks || 0}{' '}
                      {lang === 'vi' ? 'công việc' : 'tasks'}
                    </span>
                    <span className="font-mono font-bold" style={{ color: goal.color }}>
                      {percent}%
                    </span>
                  </div>

                  <ProgressBar percent={percent} color={goal.color} height={7} />

                  {linked.length > 0 && <details className="mt-2 text-xs">
                    <summary className="min-h-10 cursor-pointer py-2 font-semibold">
                      {lang === 'vi' ? 'Các bước thực hiện' : 'Action steps'}
                    </summary>
                    <ol className="space-y-1">
                      {linked.map(task => <li key={task.id}>
                        <label className="flex min-h-11 items-center gap-2 rounded-lg bg-slate-50 p-2 dark:bg-white/5">
                          <input type="checkbox" className="size-5 shrink-0 accent-rose-600"
                            checked={task.status === 'completed'} onChange={event => onSetTaskStatus(task.id, event.target.checked ? 'completed' : 'todo')} />
                          <span className="min-w-0 break-words">{task.title}</span>
                        </label>
                      </li>)}
                    </ol>
                  </details>}

                  <div className="flex items-center justify-between mt-2 text-[10px] text-gray-400">
                    <span>
                      {linked.length === 0
                        ? lang === 'vi'
                          ? 'Chưa gắn công việc nào'
                          : 'No linked tasks'
                        : lang === 'vi'
                        ? `${linked.filter((t) => t.status !== 'completed').length} việc còn lại`
                        : `${linked.filter((t) => t.status !== 'completed').length} remaining`}
                    </span>
                    {goal.targetDate && (
                      <span className="font-mono flex items-center gap-1">
                        <CalIcon className="w-2.5 h-2.5" />
                        {goal.targetDate}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {/* Daily Habits & Routines */}
          <div className="pt-4 border-t border-slate-200 dark:border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-amber-500 fill-amber-500" />
                {lang === 'vi' ? 'Thói Quen & Routine Hàng Ngày' : 'Daily Habits & Routines'}
              </h2>
              {onAddHabit && (
                <button
                  type="button"
                  onClick={() => setShowHabitForm(true)}
                  className="flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{lang === 'vi' ? 'Thêm thói quen' : 'Add habit'}</span>
                </button>
              )}
            </div>

            <div className="space-y-2">
              {habits.map((habit) => {
                const isDone = isHabitDoneOn(habit, today);
                const streak = habitCurrentStreak(habit, today);
                return (
                  <div
                    key={habit.id}
                    className="bg-white dark:bg-white/[0.03] backdrop-blur-xl p-3 rounded-xl border border-slate-200 dark:border-white/[0.08] shadow-xs flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => onToggleHabit?.(habit.id, today)}
                          className="cursor-pointer shrink-0"
                        >
                          {isDone ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 fill-emerald-100 dark:fill-emerald-950" />
                          ) : (
                            <Circle className="w-4 h-4 text-gray-300 dark:text-gray-600 hover:text-amber-500" />
                          )}
                        </button>
                        <div className="min-w-0">
                          <p
                            className={`text-xs font-semibold truncate ${
                              isDone
                                ? 'line-through text-gray-400 dark:text-gray-500 font-normal'
                                : 'text-gray-800 dark:text-gray-100'
                            }`}
                          >
                            {habit.title}
                          </p>
                          <span className="text-[10px] text-gray-400">
                            {habit.timeOfDay === 'morning'
                              ? lang === 'vi'
                                ? 'Buổi sáng'
                                : 'Morning'
                              : habit.timeOfDay === 'afternoon'
                              ? lang === 'vi'
                                ? 'Buổi chiều'
                                : 'Afternoon'
                              : habit.timeOfDay === 'evening'
                              ? lang === 'vi'
                                ? 'Buổi tối'
                                : 'Evening'
                              : lang === 'vi'
                              ? 'Cả ngày'
                              : 'Anytime'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {streak > 0 && (
                          <span className="flex items-center gap-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-full">
                            <Flame className="w-3 h-3 text-amber-500 fill-amber-500" />
                            <span>{streak}d</span>
                          </span>
                        )}
                        {onDeleteHabit && (
                          <button
                            type="button"
                            onClick={() => onDeleteHabit(habit.id)}
                            className="p-1 text-gray-300 hover:text-rose-500 rounded cursor-pointer"
                            title={lang === 'vi' ? 'Xoá thói quen' : 'Delete habit'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 7-Day Weekly Streak Grid */}
                    <div className="pt-2 border-t border-slate-100 dark:border-white/[0.08]/80 flex items-center justify-between gap-1">
                      {weekDays.map((d) => {
                        const done = isHabitDoneOn(habit, d.dateStr);
                        return (
                          <button
                            key={d.dateStr}
                            type="button"
                            onClick={() => onToggleHabit?.(habit.id, d.dateStr)}
                            className={`flex-1 flex flex-col items-center justify-center py-1 rounded-lg text-[9px] transition-all cursor-pointer ${
                              done
                                ? 'bg-emerald-500 text-white font-bold shadow-xs'
                                : d.isToday
                                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 font-bold border border-rose-500/30'
                                  : 'bg-slate-100 dark:bg-white/[0.04] text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                            }`}
                            title={`${d.dayName} (${d.dateStr})`}
                          >
                            <span className="scale-90 opacity-80">{d.dayName}</span>
                            <span className="text-[10px] font-mono mt-0.5">{d.dayNum}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {habits.length === 0 && (
                <p className="text-xs text-gray-400 text-center py-4">
                  {lang === 'vi' ? 'Chưa có thói quen nào.' : 'No habits yet.'}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Task form modal */}
      {showTaskForm && createPortal(
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <form
            role="dialog" aria-modal="true" aria-labelledby="task-form-heading"
            onSubmit={handleSubmitTask}
            onKeyDown={(event) => {
              if (event.key === 'Escape') { event.stopPropagation(); setShowTaskForm(false); resetTaskForm(); }
            }}
            className="bg-white dark:bg-zinc-900 w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 dark:border-white/[0.08] overflow-hidden max-h-[92dvh] flex flex-col"
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-100 dark:border-white/[0.08]">
              <h3 id="task-form-heading" className="text-sm font-bold text-gray-900 dark:text-gray-100">
                {editingTask
                  ? lang === 'vi'
                    ? 'Sửa công việc'
                    : 'Edit task'
                  : lang === 'vi'
                  ? 'Thêm công việc'
                  : 'New task'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowTaskForm(false);
                  resetTaskForm();
                }}
                className="p-1 rounded-full hover:bg-gray-100 dark:hover:bg-white/[0.08] text-gray-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 overflow-y-auto">
              <div>
                <label htmlFor="task-form-title" className="block text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  {lang === 'vi' ? 'Tiêu đề' : 'Title'}
                </label>
                <input
                  type="text"
                  id="task-form-title"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  autoFocus
                  required
                  className="w-full text-xs px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-black/60 text-gray-900 dark:text-gray-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                    {lang === 'vi' ? 'Ưu tiên' : 'Priority'}
                  </label>
                  <select
                    value={formPriority}
                    onChange={(e) => setFormPriority(e.target.value as TaskPriority)}
                    className="w-full text-xs px-2.5 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-black/60 text-gray-900 dark:text-gray-100"
                  >
                    <option value="high">{lang === 'vi' ? 'Cao' : 'High'}</option>
                    <option value="medium">{lang === 'vi' ? 'Trung bình' : 'Medium'}</option>
                    <option value="low">{lang === 'vi' ? 'Thấp' : 'Low'}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                    {lang === 'vi' ? 'Danh mục' : 'Category'}
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full text-xs px-2.5 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-black/60 text-gray-900 dark:text-gray-100"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {lang === 'vi' ? c.nameVi : c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  {lang === 'vi' ? 'Thuộc mục tiêu' : 'Linked goal'}
                </label>
                <select
                  value={formGoal}
                  onChange={(e) => setFormGoal(e.target.value)}
                  className="w-full text-xs px-2.5 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-black/60 text-gray-900 dark:text-gray-100"
                >
                  <option value="">{lang === 'vi' ? '— Không gắn —' : '— None —'}</option>
                  {goals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title}
                    </option>
                  ))}
                </select>
              </div>

              <fieldset className="space-y-3 rounded-xl border border-slate-200 p-3 dark:border-white/10">
                <legend className="px-1 text-xs font-semibold">{vi ? 'Thời gian' : 'Schedule'}</legend>
                <TaskDateField label={vi ? 'Hạn chót' : 'Deadline'} lang={lang} value={formDueDate}
                  invalid={scheduleError === 'date' || scheduleError === 'missingDate'}
                  onChange={(value) => { setFormDueDate(value); setScheduleError(undefined); }} />
                <div className="flex flex-wrap gap-2 text-xs">
                  <button type="button" className="rounded-md bg-slate-100 px-2.5 py-1.5 dark:bg-white/10"
                    onClick={() => { setFormDueDate(today); setScheduleError(undefined); }}>{vi ? 'Hôm nay' : 'Today'}</button>
                  <button type="button" className="rounded-md bg-slate-100 px-2.5 py-1.5 dark:bg-white/10"
                    onClick={() => {
                      const tomorrow = new Date();
                      tomorrow.setDate(tomorrow.getDate() + 1);
                      setFormDueDate(formatDateString(tomorrow));
                      setScheduleError(undefined);
                    }}>{vi ? 'Ngày mai' : 'Tomorrow'}</button>
                  <button type="button" className="rounded-md bg-slate-100 px-2.5 py-1.5 dark:bg-white/10"
                    onClick={() => {
                      setFormDueDate('');
                      setFormStartTime('');
                      setFormEndTime('');
                      setScheduleError(undefined);
                    }}>{vi ? 'Bỏ hạn và giờ' : 'Clear deadline and times'}</button>
                  {(formStartTime || formEndTime) && <button type="button" className="rounded-md bg-slate-100 px-2.5 py-1.5 dark:bg-white/10"
                    onClick={() => { setFormStartTime(''); setFormEndTime(''); setScheduleError(undefined); }}>
                    {vi ? 'Bỏ giờ' : 'Clear times'}
                  </button>}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="min-w-0 text-xs font-semibold">
                    {vi ? 'Bắt đầu' : 'Start'}
                    <input type="text" inputMode="numeric" placeholder="09:00" autoComplete="off" value={formStartTime}
                      aria-invalid={scheduleError === 'start' || scheduleError === 'missingStart' || undefined}
                      onChange={(event) => { setFormStartTime(event.target.value); setScheduleError(undefined); }}
                      className="mt-1 min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 font-mono text-sm dark:border-gray-600 dark:bg-black/30" />
                  </label>
                  <label className="min-w-0 text-xs font-semibold">
                    {vi ? 'Kết thúc' : 'End'}
                    <input type="text" inputMode="numeric" placeholder="10:00" autoComplete="off" value={formEndTime}
                      aria-invalid={scheduleError === 'end' || scheduleError === 'order' || undefined}
                      onChange={(event) => { setFormEndTime(event.target.value); setScheduleError(undefined); }}
                      className="mt-1 min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 font-mono text-sm dark:border-gray-600 dark:bg-black/30" />
                  </label>
                </div>
                <p className="text-xs text-gray-600 dark:text-gray-400">
                  {vi ? 'Dùng giờ 24h. Bạn có thể gõ 0930 cho 09:30. Có ngày và giờ bắt đầu thì công việc sẽ hiện trên Lịch.'
                    : 'Use 24-hour time. You can type 0930 for 09:30. A date and start time put the task on the Calendar.'}
                </p>
                {scheduleError && <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">{scheduleMessages[scheduleError]}</p>}
              </fieldset>

              <div>
                <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  {lang === 'vi' ? 'Ghi chú' : 'Notes'}
                </label>
                <textarea
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  rows={2}
                  className="w-full text-xs px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-black/60 text-gray-900 dark:text-gray-100 resize-none"
                />
              </div>
            </div>

            <div className="px-5 py-3 border-t border-gray-100 dark:border-white/[0.08] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowTaskForm(false);
                  resetTaskForm();
                }}
                className="px-3.5 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/[0.08] rounded-lg cursor-pointer"
              >
                {lang === 'vi' ? 'Hủy' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
              >
                {lang === 'vi' ? 'Lưu' : 'Save'}
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}

      {/* Goal form modal */}
      {showGoalForm && createPortal(
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <form
            role="dialog" aria-modal="true" aria-labelledby="goal-form-heading"
            onSubmit={handleSubmitGoal}
            onKeyDown={(event) => {
              if (event.key === 'Escape') { event.stopPropagation(); setShowGoalForm(false); }
            }}
            className="bg-white dark:bg-zinc-900 w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 dark:border-white/[0.08] overflow-y-auto max-h-[92dvh]"
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-100 dark:border-white/[0.08]">
              <h3 id="goal-form-heading" className="text-sm font-bold text-gray-900 dark:text-gray-100">
                {editingGoal ? (vi ? 'Sửa mục tiêu' : 'Edit goal') : (vi ? 'Thêm mục tiêu' : 'New goal')}
              </h3>
              <button
                type="button"
                onClick={() => setShowGoalForm(false)}
                className="p-1 rounded-full hover:bg-gray-100 dark:hover:bg-white/[0.08] text-gray-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <div>
                <label htmlFor="goal-form-title" className="block text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  {lang === 'vi' ? 'Tên mục tiêu' : 'Goal title'}
                </label>
                <input
                  type="text"
                  id="goal-form-title"
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  autoFocus
                  required
                  className="w-full text-xs px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-black/60 text-gray-900 dark:text-gray-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                    {lang === 'vi' ? 'Danh mục' : 'Category'}
                  </label>
                  <select
                    value={goalCategory}
                    onChange={(e) => setGoalCategory(e.target.value)}
                    className="w-full text-xs px-2.5 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-black/60 text-gray-900 dark:text-gray-100"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {lang === 'vi' ? c.nameVi : c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <TaskDateField label={vi ? 'Ngày đích' : 'Target date'} lang={lang} value={goalTargetDate} invalid={goalDateError}
                  onChange={(value) => { setGoalTargetDate(value); setGoalDateError(false); }} />
              </div>
              {goalDateError && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{scheduleMessages.date}</p>}
              <label className="block text-xs font-semibold">
                {vi ? 'Mô tả' : 'Description'}
                <textarea value={goalDescription} onChange={(event) => setGoalDescription(event.target.value)} rows={3}
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm dark:border-gray-600 dark:bg-black/30" />
              </label>
              <p className="text-[10px] text-gray-400 leading-relaxed">
                {lang === 'vi'
                  ? 'Tiến độ tự động tính từ các công việc được gắn vào mục tiêu này.'
                  : 'Progress is computed automatically from the tasks linked to this goal.'}
              </p>
            </div>

            <div className="px-5 py-3 border-t border-gray-100 dark:border-white/[0.08] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowGoalForm(false)}
                className="px-3.5 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/[0.08] rounded-lg cursor-pointer"
              >
                {lang === 'vi' ? 'Hủy' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
              >
                {editingGoal ? (vi ? 'Lưu thay đổi' : 'Save changes') : (vi ? 'Tạo mục tiêu' : 'Create goal')}
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}

      {/* Habit form modal */}
      {showHabitForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSubmitHabit}
            className="bg-white dark:bg-white/[0.03] backdrop-blur-xl w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 dark:border-white/[0.08] overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-100 dark:border-white/[0.08]">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <Flame className="w-4 h-4 text-amber-500 fill-amber-500" />
                <span>{lang === 'vi' ? 'Thêm thói quen mới' : 'New Habit'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowHabitForm(false)}
                className="p-1 rounded-full hover:bg-gray-100 dark:hover:bg-white/[0.08] text-gray-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  {lang === 'vi' ? 'Tên thói quen' : 'Habit title'}
                </label>
                <input
                  type="text"
                  value={habitTitle}
                  onChange={(e) => setHabitTitle(e.target.value)}
                  autoFocus
                  required
                  placeholder={
                    lang === 'vi'
                      ? 'Ví dụ: Đọc sách 20 phút mỗi ngày...'
                      : 'e.g. Read 20 minutes daily...'
                  }
                  className="w-full text-xs px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-black/60 text-gray-900 dark:text-gray-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  {lang === 'vi' ? 'Khung thời gian' : 'Time of day'}
                </label>
                <select
                  value={habitTimeOfDay}
                  onChange={(e) => setHabitTimeOfDay(e.target.value as RoutineTimeOfDay)}
                  className="w-full text-xs px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-black/60 text-gray-900 dark:text-gray-100"
                >
                  <option value="morning">{lang === 'vi' ? 'Buổi sáng' : 'Morning'}</option>
                  <option value="afternoon">{lang === 'vi' ? 'Buổi chiều' : 'Afternoon'}</option>
                  <option value="evening">{lang === 'vi' ? 'Buổi tối' : 'Evening'}</option>
                  <option value="anytime">{lang === 'vi' ? 'Linh hoạt cả ngày' : 'Anytime'}</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowHabitForm(false)}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.08] text-gray-600 dark:text-gray-300 cursor-pointer"
                >
                  {lang === 'vi' ? 'Hủy' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={!habitTitle.trim()}
                  className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white cursor-pointer disabled:opacity-40"
                >
                  {lang === 'vi' ? 'Lưu thói quen' : 'Save habit'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

