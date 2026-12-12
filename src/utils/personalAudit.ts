import type { CalendarEvent } from '../types/calendar';
import type { BodyPoint, HealthDayLog, MealLog, TaskItem, WeeklyCheckinRecord, WorkoutSession } from '../types/productivity';
import { addDays } from './fitnessMetrics';
import { isLegacyQuickWorkoutLog, isValidWorkoutSet, workoutSetRir } from './workoutTracking';

export const auditCodes = ['overdueTasks', 'calendarOverlap', 'missingEffort', 'invalidSets', 'sleepCoverage', 'mealCoverage', 'attendanceOnly'] as const;
export type AuditCode = typeof auditCodes[number];
export type AuditDays = 7 | 14 | 30;
export interface AuditDay {
  workouts: number; detailed: number; sets: number; missingEffort: number; invalidSets: number;
  sleep: 0 | 1; meals: 0 | 1; weight: 0 | 1; checkins: number;
}
export interface AuditSnapshot {
  days: AuditDays;
  daily: AuditDay[];
  overdueTasks: number;
  calendarOverlap: number;
}
export interface AuditData {
  events: CalendarEvent[]; tasks: TaskItem[]; logs: HealthDayLog[];
  workouts: WorkoutSession[]; meals: MealLog[]; bodyPoints: BodyPoint[]; checkins: WeeklyCheckinRecord[];
}
const valid = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const timeMinutes = (value: string) => {
  if (!/^\d{2}:\d{2}$/.test(value)) return -1;
  const [h, m] = value.split(':').map(Number);
  return h <= 23 && m <= 59 ? h * 60 + m : -1;
};

export function buildPersonalAudit(data: AuditData, today: string, days: AuditDays): AuditSnapshot {
  // Previous complete days only. Missing data is not evidence of a missed activity.
  const daily: AuditDay[] = Array.from({ length: days }, (_, index) => {
    const date = addDays(today, index - days);
    const logs = data.logs.filter(log => log.date === date);
    const workouts = data.workouts.filter(workout => workout.date === date);
    const detailed = workouts.filter(workout => !isLegacyQuickWorkoutLog(workout));
    const allSets = detailed.flatMap(workout => workout.sets || []);
    const sets = allSets.filter(isValidWorkoutSet).filter(set => set.setType !== 'warmup');
    return {
      workouts: workouts.length, detailed: detailed.length, sets: sets.length,
      missingEffort: sets.filter(set => workoutSetRir(set) === undefined).length,
      invalidSets: allSets.filter(set => !isValidWorkoutSet(set)).length,
      sleep: logs.some(log => valid(log.sleepHours) && log.sleepHours > 0 && log.sleepHours <= 24) ? 1 : 0,
      meals: data.meals.some(meal => meal.date === date && meal.items?.length > 0) ||
        logs.some(log => log.nutritionComplete === true || (valid(log.caloriesIn) && log.caloriesIn > 0)) ? 1 : 0,
      weight: logs.some(log => valid(log.weightKg) && log.weightKg > 0) ||
        data.bodyPoints.some(point => point.date === date && valid(point.weightKg) && point.weightKg > 0) ? 1 : 0,
      checkins: data.checkins.filter(checkin => checkin.weekEnd === date).length,
    };
  });
  // Only today's explicitly dated, non-all-day timed entries; do not infer recurring/overnight conflicts.
  const timed = data.events.filter(event => !event.allDay && event.type !== 'reminder' &&
    event.startDate === today && event.endDate === today && !event.isCompleted)
    .map(event => ({ start: timeMinutes(event.startTime), end: timeMinutes(event.endTime), id: event.id }))
    .filter(event => event.start >= 0 && event.end > event.start)
    .sort((a,b) => a.start - b.start);
  let calendarOverlap = 0;
  for (let i=0; i<timed.length; i++) {
    for (let j=i+1; j<timed.length && timed[j].start < timed[i].end; j++) {
      if (timed[i].id !== timed[j].id) calendarOverlap++;
    }
  }
  return { days, daily, overdueTasks: data.tasks.filter(t => t.status !== 'completed' && t.dueDate && t.dueDate < today).length, calendarOverlap };
}

export function auditTotals(snapshot: AuditSnapshot) {
  const total = (key: keyof AuditDay) => snapshot.daily.reduce((sum, day) => sum + day[key], 0);
  return { workouts: total('workouts'), detailed: total('detailed'), sets: total('sets'),
    missingEffort: total('missingEffort'), invalidSets: total('invalidSets'), sleep: total('sleep'),
    meals: total('meals'), weight: total('weight'), checkins: total('checkins') };
}

export function auditFindings(snapshot: AuditSnapshot): AuditCode[] {
  const t = auditTotals(snapshot);
  return [
    ...(snapshot.calendarOverlap ? ['calendarOverlap'] as const : []),
    ...(snapshot.overdueTasks ? ['overdueTasks'] as const : []),
    ...(t.invalidSets ? ['invalidSets'] as const : []),
    ...(t.missingEffort ? ['missingEffort'] as const : []),
    ...(t.workouts > t.detailed ? ['attendanceOnly'] as const : []),
    ...(t.sleep < snapshot.days ? ['sleepCoverage'] as const : []),
    ...(t.meals < snapshot.days ? ['mealCoverage'] as const : []),
  ];
}

// An explicit allowlist of numeric fields is the entire model input. Never forward notes, titles,
// identifiers, account data, measurement values, prompts, or extra client-supplied properties.
export function parseAuditSnapshot(raw: unknown): AuditSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.days !== 7 && obj.days !== 14 && obj.days !== 30) return null;
  if (!Array.isArray(obj.daily) || obj.daily.length !== obj.days) return null;
  const integer = (v: unknown, max = 10000): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;
  if (!integer(obj.overdueTasks) || !integer(obj.calendarOverlap)) return null;
  const daily: AuditDay[] = [];
  for (const row of obj.daily) {
    if (!row || typeof row !== 'object') return null;
    const { workouts, detailed, sets, missingEffort, invalidSets, sleep, meals, weight, checkins } = row;
    if (![workouts, detailed, sets, missingEffort, invalidSets, checkins].every(v => integer(v)) ||
      ![sleep, meals, weight].every(v => integer(v, 1)) || detailed > workouts || missingEffort > sets) return null;
    daily.push({ workouts, detailed, sets, missingEffort, invalidSets, sleep, meals, weight, checkins });
  }
  return { days: obj.days, daily, overdueTasks: obj.overdueTasks, calendarOverlap: obj.calendarOverlap };
}

export function parseAuditResult(raw: unknown, codes: AuditCode[]) {
  if (!raw || typeof raw !== 'object') return null;
  const { summary, priorities } = raw as { summary?: unknown; priorities?: unknown };
  if (typeof summary !== 'string' || !summary.trim() || summary.length > 600 ||
    !Array.isArray(priorities) || priorities.length > 4 ||
    priorities.some(code => !codes.includes(code)) || new Set(priorities).size !== priorities.length) return null;
  return { summary: summary.trim(), priorities: priorities as AuditCode[] };
}
