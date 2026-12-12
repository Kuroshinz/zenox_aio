import assert from 'node:assert/strict';
import test from 'node:test';
import { missingRoadmapHabits, orderedGoalTasks, personalRoadmaps, roadmapAlreadyCreated } from './personalRoadmaps';
import type { GoalItem, HabitItem, TaskItem } from '../types/productivity';

test('renamed and translated roadmap templates are recognized without duplicating goals', () => {
  const template = personalRoadmaps[0];
  const goal: GoalItem = { id: 'g', title: 'Renamed study plan', categoryId: 'study', color: '#8E24AA', createdAt: 1, templateId: template.id };
  assert.equal(roadmapAlreadyCreated([goal], template), true);
  assert.equal(roadmapAlreadyCreated([{ ...goal, templateId: undefined, title: template.title.en.toUpperCase() }], template), true);
  assert.equal(roadmapAlreadyCreated([{ ...goal, templateId: undefined }], template), false);
});

test('matching habits are preserved across languages and new templates only suggest missing habits', () => {
  const template = personalRoadmaps.find(item => item.id === 'recovery-routine')!;
  const existing: HabitItem = { id: 'h', title: template.habits[0].title.en, category: 'health', color: '#0D9488', timeOfDay: 'evening', targetDaysPerWeek: 4, completedDates: ['2026-12-01'], createdAt: 1 };
  assert.deepEqual(missingRoadmapHabits([existing], template), [template.habits[1]]);
});

test('linked milestones keep their intended order and exclude tasks from other goals', () => {
  const task: TaskItem = { id: 'base', title: 'Task', categoryId: 'study', goalId: 'g', status: 'todo', priority: 'medium', subtasks: [], createdAt: 1 };
  const tasks = [{ ...task, id: 'third', roadmapStep: 3 }, { ...task, id: 'other', goalId: 'other', roadmapStep: 1 },
    { ...task, id: 'first', roadmapStep: 1 }, { ...task, id: 'manual' }];
  assert.deepEqual(orderedGoalTasks(tasks, 'g').map(item => item.id), ['first', 'third', 'manual']);
});
