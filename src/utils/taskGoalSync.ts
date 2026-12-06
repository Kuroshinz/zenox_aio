import type { GoalItem, TaskItem } from '../types/productivity';
import type { ProductivitySnapshotData } from './productivityBackup';
import { mergeWorkoutPlanDeletions } from './workoutPlanSync';

export const TASK_GOAL_DELETIONS_KEY = 'gcal_prod_task_goal_deletions';

const starterTask = 'task-user-init';
const starterGoal = 'goal-user-init';

export function readTaskGoalDeletions(value: unknown): Record<string, number> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const input = value as Record<string, unknown>;
  const deleted = new Map<string, number>();
  for (const [id, time] of Object.entries(input)) {
    if (/^(task|goal):.+$/.test(id) && typeof time === 'number' && Number.isFinite(time) && time > 0) deleted.set(id, time);
  }
  // The earlier web release stored deleted IDs without revision timestamps.
  for (const [field, namespace] of [['tasks', 'task'], ['goals', 'goal']] as const) {
    const ids = input[field];
    if (Array.isArray(ids)) {
      for (const id of ids) if (typeof id === 'string' && id.trim()) deleted.set(`${namespace}:${id}`, Number.MAX_SAFE_INTEGER);
    }
  }
  return Object.fromEntries(deleted);
}

export function mergeTaskGoalDeletions(...values: unknown[]): Record<string, number> {
  return mergeWorkoutPlanDeletions(...values.map(readTaskGoalDeletions));
}

export function filterGoals(goals: GoalItem[], deletions: Record<string, number>): GoalItem[] {
  const visible = goals.filter((goal) =>
    goal?.id && goal.id !== starterGoal && (deletions['goal:' + goal.id] ?? -1) < (goal.createdAt ?? 0));
  return visible.length === goals.length ? goals : visible;
}

export function filterTasks(tasks: TaskItem[], deletions: Record<string, number>): TaskItem[] {
  const visible = tasks.filter((task) =>
    task?.id && task.id !== starterTask && (deletions['task:' + task.id] ?? -1) < (task.createdAt ?? 0));
  let changed = visible.length !== tasks.length;
  const detached = visible.map((task) => {
    if (task.goalId !== starterGoal && (!task.goalId ||
      (deletions['goal:' + task.goalId] ?? -1) < (task.createdAt ?? 0))) return task;
    changed = true;
    return { ...task, goalId: undefined };
  });
  return changed ? detached : tasks;
}

export function cleanTaskGoalSnapshot<T extends Partial<ProductivitySnapshotData>>(snapshot: T): T {
  const deletions = readTaskGoalDeletions(snapshot.taskGoalDeletions);
  return {
    ...snapshot,
    ...(deletions && { taskGoalDeletions: deletions }),
    ...(Array.isArray(snapshot.tasks) && { tasks: filterTasks(snapshot.tasks, deletions ?? {}) }),
    ...(Array.isArray(snapshot.goals) && { goals: filterGoals(snapshot.goals, deletions ?? {}) }),
  };
}
