import {
  bmi,
  bmiLabel,
  buildTaskEvents,
  computeBudgetStatus,
  computeGoalProgress,
  computeTaskCompletionRatio,
  dailyCashFlow,
  expenseByCategory,
  filterTransactions,
  findFreeTimeSlots,
  focusMinutesByDay,
  formatDuration,
  formatMoney,
  habitCurrentStreak,
  healthAverages,
  isHabitDoneOn,
  isTaskOverdue,
  macroCalories,
  macroPercentages,
  monthPrefixOf,
  parseQuickFinanceText,
  computeMonthOverMonthDelta,
  sortTasks,
  summarizeFinance,
  taskToCalendarEvent,
  tasksDueOn,
  validateTaskSchedule,
  totalFocusMinutes,
  weightTrend,
} from './productivityUtils';
import { BudgetSettings, GoalItem, HabitItem, TaskItem, Transaction } from '../types/productivity';
import { FocusSession } from '../types/productivity';
import { HealthDayLog } from '../types/productivity';
import { CalendarEvent } from '../types/calendar';

function assert(condition: boolean, msg: string) {
  if (!condition) throw new Error(`Assertion failed: ${msg}`);
}

console.log('Running productivityUtils tests...');

// --- Tasks -----------------------------------------------------------------

const baseTask: TaskItem = {
  id: 'task-1',
  title: 'Ôn tập giải tích',
  status: 'todo',
  priority: 'high',
  dueDate: '2026-10-30',
  startTime: '09:00',
  endTime: '10:00',
  categoryId: 'study',
  subtasks: [],
  createdAt: 1000,
};

// 1. Completion ratio with no subtasks follows the task status.
assert(computeTaskCompletionRatio(baseTask) === 0, 'open task is 0%');
assert(
  computeTaskCompletionRatio({ ...baseTask, status: 'completed' }) === 1,
  'completed task is 100%'
);

// 2. Completion ratio blends completed sub-tasks with the parent status.
const withSubtasks: TaskItem = {
  ...baseTask,
  subtasks: [
    { id: 's1', title: 'Chương 1', done: true },
    { id: 's2', title: 'Chương 2', done: false },
  ],
};
assert(computeTaskCompletionRatio(withSubtasks) === 1 / 3, 'one of three units done → 33%');

// 3. Goal progress is derived from linked tasks only.
const goal: GoalItem = {
  id: 'goal-1',
  title: 'GPA 3.6',
  categoryId: 'study',
  color: '#8E24AA',
  createdAt: 1,
};
const goalProgress = computeGoalProgress(goal, [
  { ...baseTask, goalId: 'goal-1', status: 'completed' },
  { ...baseTask, id: 'task-2', goalId: 'goal-1', status: 'todo' },
]);
assert(goalProgress.totalTasks === 2, 'two linked tasks');
assert(goalProgress.completedTasks === 1, 'one completed task');
assert(goalProgress.percent === 50, 'goal progress is 50%');

// A goal with no tasks reports an explicit 0, not "complete".
const emptyGoal = computeGoalProgress(goal, []);
assert(emptyGoal.totalTasks === 0 && emptyGoal.percent === 0, 'empty goal is 0%');

// 4. Sorting puts in-progress first, then priority, then earliest deadline.
const sorted = sortTasks([
  { ...baseTask, id: 'c', status: 'completed', priority: 'high' },
  { ...baseTask, id: 'b', status: 'todo', priority: 'low' },
  { ...baseTask, id: 'a', status: 'in_progress', priority: 'medium' },
  { ...baseTask, id: 'd', status: 'todo', priority: 'high' },
]);
assert(
  sorted.map((t) => t.id).join(',') === 'a,d,b,c',
  `unexpected order: ${sorted.map((t) => t.id).join(',')}`
);

// 5. Overdue ignores completed tasks and undated tasks.
assert(isTaskOverdue(baseTask, '2026-10-31') === true, 'past deadline is overdue');
assert(isTaskOverdue(baseTask, '2026-10-30') === false, 'due today is not overdue');
assert(
  isTaskOverdue({ ...baseTask, status: 'completed' }, '2026-10-31') === false,
  'completed tasks are never overdue'
);
assert(
  isTaskOverdue({ ...baseTask, dueDate: undefined }, '2026-10-31') === false,
  'undated tasks are never overdue'
);

// 6. tasksDueOn filters by exact date.
assert(tasksDueOn([baseTask, { ...baseTask, id: 'x', dueDate: '2026-11-01' }], '2026-10-30').length === 1,
  'tasksDueOn matches one task');

// 7. Calendar mirroring requires both a date and a start time.
const mirrored = taskToCalendarEvent(baseTask, '#8E24AA');
assert(mirrored !== null, 'timed task produces an event');
assert(mirrored!.id === 'task-task-1', 'event id is prefixed to avoid collisions');
assert(mirrored!.startDate === '2026-10-30' && mirrored!.startTime === '09:00', 'event keeps date and time');
assert(mirrored!.color === '#8E24AA', 'event uses the category colour');
const missingEnd = taskToCalendarEvent({ ...baseTask, startTime: '14:15', endTime: undefined }, '#000');
assert(missingEnd?.endTime === '15:15', 'missing task end defaults to one hour after its start');
const lateTask = taskToCalendarEvent({ ...baseTask, startTime: '23:30', endTime: '00:00' }, '#000');
assert(lateTask?.endTime === '23:59', 'a legacy invalid end time is corrected within the same day');
assert(taskToCalendarEvent({ ...baseTask, startTime: undefined }, '#000') === null,
  'undated-time task is not mirrored');

const builtEvents = buildTaskEvents(
  [baseTask, { ...baseTask, id: 'task-2', startTime: undefined }],
  new Map([['study', '#8E24AA']])
);
assert(builtEvents.length === 1, 'only timed tasks become events');

// --- Focus -----------------------------------------------------------------

assert(formatDuration(0) === '00:00', 'zero formats as 00:00');
assert(formatDuration(90) === '01:30', 'ninety seconds formats as 01:30');
assert(formatDuration(3725) === '1:02:05', 'hour-scale durations include hours');

const sessions: FocusSession[] = [
  {
    id: 'f1',
    mode: 'pomodoro',
    phase: 'focus',
    label: 'Ôn thi',
    startedAt: new Date(2026, 9, 30, 9, 0, 0).getTime(),
    endedAt: new Date(2026, 9, 30, 9, 25, 0).getTime(),
    durationSeconds: 1500,
    completed: true,
  },
  {
    id: 'f2',
    mode: 'stopwatch',
    label: 'Đọc sách',
    startedAt: new Date(2026, 9, 29, 20, 0, 0).getTime(),
    endedAt: new Date(2026, 9, 29, 20, 30, 0).getTime(),
    durationSeconds: 1800,
    completed: true,
  },
];

const buckets = focusMinutesByDay(sessions, 3, new Date(2026, 9, 30));
assert(buckets.length === 3, 'three day buckets');
assert(buckets[buckets.length - 1].minutes === 25, 'today has 25 focus minutes');
assert(totalFocusMinutes(sessions, '2026-10-30', '2026-10-30') === 25, 'range filter sums one day');
assert(totalFocusMinutes(sessions) === 55, 'all sessions sum to 55 minutes');

// --- Finance ---------------------------------------------------------------

const transactions: Transaction[] = [
  { id: 't1', title: 'Lương', amount: 15000000, type: 'income', category: 'salary', date: '2026-10-01', createdAt: 1 },
  { id: 't2', title: 'Cà phê', amount: 45000, type: 'expense', category: 'food', date: '2026-10-02', createdAt: 2 },
  { id: 't3', title: 'Sách', amount: 300000, type: 'expense', category: 'study', date: '2026-10-03', createdAt: 3 },
  { id: 't4', title: 'Ăn trưa', amount: 75000, type: 'expense', category: 'food', date: '2026-10-04', createdAt: 4 },
];

const summary = summarizeFinance(transactions, '2026-10');
assert(summary.income === 15000000, 'income sums correctly');
assert(summary.expense === 420000, 'expense sums correctly');
assert(summary.balance === 14580000, 'balance is income − expense');
assert(summary.transactionCount === 4, 'all four transactions counted');

assert(summarizeFinance(transactions, '2026-11').transactionCount === 0, 'empty month has no transactions');

// Budget thresholds: <80 % ok, ≥80 % warning, ≥100 % over.
assert(computeBudgetStatus(100, 1000).level === 'ok', '10% is ok');
assert(computeBudgetStatus(800, 1000).level === 'warning', '80% is a warning');
assert(computeBudgetStatus(1000, 1000).level === 'over', '100% is over');
assert(computeBudgetStatus(500, 1000).remaining === 500, 'remaining is limit − spent');
assert(computeBudgetStatus(500, 0).level === 'ok', 'a zero limit never reports over');

assert(monthPrefixOf(new Date(2026, 9, 30)) === '2026-10', 'month prefix is zero padded');

const byCategory = expenseByCategory(transactions, '2026-10');
assert(byCategory.length === 2, 'two expense categories');
assert(byCategory[0].category === 'study', 'sorted by amount descending');
assert(byCategory[1].amount === 120000, 'food totals are merged');

const flow = dailyCashFlow(transactions, '2026-10');
assert(flow.length === 31, 'October has 31 days');
assert(flow[0].income === 15000000, 'day 1 has the salary');
assert(flow[1].expense === 45000, 'day 2 has the coffee');

assert(formatMoney(1500000, 'VND').includes('₫'), 'VND formatting includes the symbol');
assert(formatMoney(1500, 'USD').startsWith('$'), 'USD formatting includes the dollar sign');

const filtered = filterTransactions(transactions, { monthPrefix: '2026-10', category: 'food', query: 'cà' });
assert(filtered.length === 1 && filtered[0].id === 't2', 'search is case-insensitive and category-scoped');
assert(filterTransactions(transactions, { monthPrefix: '2026-10' }).length === 4, 'no filter keeps all');

const budget: BudgetSettings = { monthlyLimit: 5000000, categoryLimits: {}, currency: 'VND' };
assert(budget.monthlyLimit === 5000000, 'budget type keeps the monthly limit');

// --- Health ----------------------------------------------------------------

assert(bmi(70, 175) === 22.9, 'BMI is rounded to one decimal');
assert(bmi(0, 175) === 0, 'BMI with no weight is 0');
assert(bmiLabel(22.9, 'vi') === 'Bình thường', 'normal BMI label (vi)');
assert(bmiLabel(22.9, 'en') === 'Normal', 'normal BMI label (en)');
assert(bmiLabel(17, 'en') === 'Underweight', 'underweight label');
assert(bmiLabel(31, 'en') === 'Obese', 'obese label');
assert(bmiLabel(0, 'vi') === 'Chưa có dữ liệu', 'missing BMI label');

assert(macroCalories(150, 200, 60) === 1940, 'macro calories use 4/4/9');
const macroPct = macroPercentages(150, 200, 60);
assert(macroPct.protein + macroPct.carbs + macroPct.fat >= 99, 'macro percentages sum to ~100');
assert(macroPercentages(0, 0, 0).protein === 0, 'empty macros are 0%');

const healthLogs: HealthDayLog[] = [
  { date: '2026-10-28', weightKg: 68.5, steps: 8000, waterMl: 2000, sleepHours: 7, caloriesIn: 2100 },
  { date: '2026-10-29', weightKg: 68.1, steps: 10000, waterMl: 2500, sleepHours: 8, caloriesIn: 2300 },
  { date: '2026-10-30', weightKg: 67.9, steps: 6000, waterMl: 1500, sleepHours: 7.5, caloriesIn: 2200 },
];

const trend = weightTrend(healthLogs, 30, new Date(2026, 9, 30));
assert(trend.length === 3, 'three weight points');
assert(trend[0].date === '2026-10-28' && trend[2].weightKg === 67.9, 'weight trend is chronological');
assert(weightTrend(healthLogs, 1, new Date(2026, 9, 30)).length === 1, 'one-day window keeps only today');

const averages = healthAverages(healthLogs, 7, new Date(2026, 9, 30));
assert(averages.steps === 8000, 'average steps over three days');
assert(averages.sleepHours === 7.5, 'average sleep over three days');
assert(averages.caloriesIn === 2200, 'average calories over three days');
assert(healthAverages([], 7).steps === 0, 'no logs yields zeros');

// --- Habits & Smart Scheduler ---------------------------------------------

const sampleHabit: HabitItem = {
  id: 'h1',
  title: 'Uống 500ml nước',
  category: 'health',
  timeOfDay: 'morning',
  color: '#039BE5',
  targetDaysPerWeek: 7,
  completedDates: ['2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30'],
  createdAt: 1000,
};

assert(isHabitDoneOn(sampleHabit, '2026-10-30') === true, 'habit done today');
assert(isHabitDoneOn(sampleHabit, '2026-10-25') === false, 'habit not done');
assert(habitCurrentStreak(sampleHabit, '2026-10-30') === 4, 'streak is 4 days');
assert(habitCurrentStreak(sampleHabit, '2026-10-31') === 4, 'streak counts from yesterday if not done today yet');
assert(habitCurrentStreak(sampleHabit, '2026-11-05') === 0, 'streak is broken after missed days');

const dayEvents: CalendarEvent[] = [
  {
    id: 'e1',
    title: 'Họp sáng',
    startDate: '2026-10-30',
    startTime: '09:00',
    endDate: '2026-10-30',
    endTime: '10:00',
    allDay: false,
    calendarId: 'work',
    color: '#039BE5',
    type: 'event',
    createdAt: 1000,
  },
  {
    id: 'e2',
    title: 'Ăn trưa',
    startDate: '2026-10-30',
    startTime: '12:00',
    endDate: '2026-10-30',
    endTime: '13:00',
    allDay: false,
    calendarId: 'work',
    color: '#039BE5',
    type: 'event',
    createdAt: 1000,
  },
];

const freeSlots = findFreeTimeSlots(dayEvents, '2026-10-30', 8, 17);
assert(freeSlots.length >= 2, 'found at least two open time blocks');
assert(freeSlots[0].start === '08:00' && freeSlots[0].end === '09:00', 'first free slot is 8 to 9');
assert(freeSlots[1].start === '10:00' && freeSlots[1].end === '12:00', 'second free slot is 10 to 12');

// Regression: user-created task IDs (`task-<ts>-<rand>`) derive `task-task-...` event IDs
// and must never collide with exact SEED_TASKS IDs (`task-1`..`task-9`).
const userCreatedTask: TaskItem = {
  ...baseTask,
  id: 'task-1730000000000-ab12c',
  title: 'User task on calendar',
};
const builtUserEvents = buildTaskEvents([userCreatedTask], new Map([['study', '#8E24AA']]));
assert(builtUserEvents.length === 1, 'user task with dueDate and startTime maps to calendar event');
assert(builtUserEvents[0].id === 'task-task-1730000000000-ab12c', 'derived event keeps task- prefix');

// Quick natural finance parser + MoM delta
const coffee = parseQuickFinanceText('Cà phê sáng 35k');
assert(coffee?.amount === 35000 && coffee.type === 'expense' && coffee.category === 'food', 'parses coffee expense');
const salary = parseQuickFinanceText('Lương +15tr');
assert(salary?.amount === 15000000 && salary.type === 'income' && salary.category === 'salary', 'parses salary income');
const rent = parseQuickFinanceText('Tiền nhà 4.5tr');
assert(rent?.amount === 4500000 && rent.category === 'bills', 'parses decimal millions');
assert(computeMonthOverMonthDelta(800, 1000) === -20, 'MoM delta computes percentage drop');
assert(computeMonthOverMonthDelta(800, 0) === null, 'MoM delta handles zero previous');

console.log('All productivityUtils tests passed successfully!');


const enteredSchedule = validateTaskSchedule('29/02/2028', '0930', '10:45');
assert(enteredSchedule.dueDate === '2028-02-29' && enteredSchedule.startTime === '09:30' && enteredSchedule.endTime === '10:45', 'task schedule normalizes typed date and times');
assert(validateTaskSchedule('29/02/2027', '', '').error === 'date', 'task schedule rejects impossible dates');
assert(validateTaskSchedule('2026-12-06', '24:00', '').error === 'time', 'task schedule rejects invalid hours');
assert(validateTaskSchedule('2026-12-06', '14:00', '13:00').error === 'timeOrder', 'task schedule rejects an end before the start');
assert(validateTaskSchedule('2026-12-06', '', '13:00').error === 'missingStart', 'task schedule requires a start for an explicit end');
assert(validateTaskSchedule('', '12:00', '').error === 'missingDate', 'timed task schedule requires a date');
assert(!validateTaskSchedule('', '', '').error, 'a task can have no date and no time');
