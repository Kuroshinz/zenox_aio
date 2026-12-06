import type { GoalItem, TaskItem } from '../types/productivity';

export const TASK_GOAL_DELETIONS_KEY = 'gcal_prod_task_goal_deletions';

export interface TaskGoalDeletions {
  tasks: string[];
  goals: string[];
}

const legacyTaskId = 'task-user-init';
const legacyGoalId = 'goal-user-init';

export function mergeTaskGoalDeletions(
  local?: TaskGoalDeletions | null,
  incoming?: TaskGoalDeletions | null,
): TaskGoalDeletions {
  const mergeIds = (first: unknown, second: unknown) => {
    const ids = [...(Array.isArray(first) ? first : []), ...(Array.isArray(second) ? second : [])];
    return Array.from(new Set(ids.filter((id): id is string => typeof id === 'string' && id.length > 0))).sort();
  };
  return {
    tasks: mergeIds(local?.tasks, incoming?.tasks),
    goals: mergeIds(local?.goals, incoming?.goals),
  };
}

export function filterDeletedGoals(goals: GoalItem[], deletions: TaskGoalDeletions): GoalItem[] {
  const removed = new Set(deletions.goals);
  removed.add(legacyGoalId);
  return goals.filter((goal) => !removed.has(goal.id));
}

export function filterDeletedTasks(tasks: TaskItem[], deletions: TaskGoalDeletions): TaskItem[] {
  const removedTasks = new Set(deletions.tasks);
  const removedGoals = new Set(deletions.goals);
  removedTasks.add(legacyTaskId);
  removedGoals.add(legacyGoalId);
  return tasks
    .filter((task) => !removedTasks.has(task.id))
    .map((task) => task.goalId && removedGoals.has(task.goalId) ? { ...task, goalId: undefined } : task);
}
