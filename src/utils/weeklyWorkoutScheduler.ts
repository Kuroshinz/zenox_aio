import type { CalendarEvent } from '../types/calendar';
import type {
  AwayBreakPeriod, PlannedSession, WorkoutSession, WorkoutWeekPlacement, WorkoutWeekSlot,
} from '../types/productivity';
import { doesEventOccurOnDate, formatDateString, minutesToHHmm, timeToMinutes } from './calendarUtils';
import { addDays, isDateInAwayPeriod, startOfWeek } from './fitnessMetrics';
import { dayOfWeekToIndex, getWorkoutWeekOccurrence, isPlannedWorkoutCompleted } from './workoutTracking';

export interface WorkoutSelection {
  planId: string;
  durationMinutes: number;
  keepDate: boolean;
}

export interface WorkoutSchedulingInput {
  weekStart: string;
  now: Date;
  plans: PlannedSession[];
  workouts: WorkoutSession[];
  busyEvents: CalendarEvent[];
  awayMode?: AwayBreakPeriod;
  activeWorkout?: { planId: string; date: string };
  allowedDates: string[];
  startTime: string;
  endTime: string;
  selections: WorkoutSelection[];
}

export interface WorkoutProposal {
  planId: string;
  slot?: WorkoutWeekSlot;
  reason: 'preferred' | 'shifted' | 'no-time' | 'fixed-date-full' | 'unavailable';
}

type WeekValidation = { ok: true } | { ok: false; affectedPlanIds: string[] };
type Interval = { start: number; end: number };
type Candidate = Interval & { date: string; sameDay: boolean; deviation: number; conflicts: bigint };
type Row = {
  plan: PlannedSession;
  order: number;
  selection: WorkoutSelection;
  occurrence: ReturnType<typeof getWorkoutWeekOccurrence>;
  available: boolean;
  previous: Interval | null;
  candidates: Candidate[];
};

const DAY_MINUTES = 24 * 60;
const VALID_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const isValidEndTime = (time: string) => time === '24:00' || VALID_TIME.test(time);
const bitFor = (index: number) => 1n << BigInt(index);
const originalDay = (plan: PlannedSession) => dayOfWeekToIndex(plan.dayOfWeek, plan.dayIndex);

function dateSpan(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

function slotInterval(slot: WorkoutWeekSlot | undefined, days: string[]): Interval | null {
  if (!slot || !VALID_TIME.test(slot.startTime) || !Number.isInteger(slot.durationMinutes) || slot.durationMinutes <= 0) return null;
  const day = days.indexOf(slot.date);
  const minute = timeToMinutes(slot.startTime);
  if (day < 0 || minute + slot.durationMinutes > DAY_MINUTES) return null;
  const start = day * DAY_MINUTES + minute;
  return { start, end: start + slot.durationMinutes };
}

function busyIntervals(events: CalendarEvent[], days: string[]): Interval[] {
  const intervals: Interval[] = [];
  for (const event of events) {
    if (event.allDay || !VALID_TIME.test(event.startTime) || !isValidEndTime(event.endTime)) continue;
    const start = timeToMinutes(event.startTime);
    const end = timeToMinutes(event.endTime);
    const dateLength = dateSpan(event.startDate, event.endDate || event.startDate);
    const length = dateLength === 0 && end < start ? 1 : dateLength;
    if (!Number.isFinite(length) || length < 0) continue;
    for (const [index, day] of days.entries()) {
      const recurring = Boolean(event.recurrence && event.recurrence !== 'none');
      const offsets = recurring ? Math.min(length, dateSpan(event.startDate, day)) : dateSpan(event.startDate, day);
      const first = recurring ? 0 : offsets;
      for (let offset = first; offset <= offsets && offset <= length; offset += 1) {
        if (offset < 0 || (recurring && !doesEventOccurOnDate(event, addDays(day, -offset)))) continue;
        const startMinute = offset === 0 ? start : 0;
        const endMinute = offset === length ? end : DAY_MINUTES;
        if (startMinute < endMinute) intervals.push({
          start: index * DAY_MINUTES + startMinute,
          end: index * DAY_MINUTES + endMinute,
        });
      }
    }
  }
  return intervals;
}

export function getWorkoutSchedulingRows(input: WorkoutSchedulingInput) {
  const lastDay = addDays(input.weekStart, 6);
  const canScheduleWeek = input.weekStart >= startOfWeek(formatDateString(input.now)) &&
    startOfWeek(input.weekStart) === input.weekStart;
  const occurrences = input.plans.map((plan) => ({ plan, ...getWorkoutWeekOccurrence(plan, input.weekStart, addDays) }))
    .sort((a, b) => originalDay(a.plan) - originalDay(b.plan));
  const completedIds = new Set(input.workouts.filter(
    (workout) => workout.sessionId && workout.date >= input.weekStart && workout.date <= lastDay,
  ).map((workout) => workout.sessionId));
  return occurrences.map((occurrence) => {
    const { plan, date } = occurrence;
    const dayPlans = occurrences.filter((other) => other.date === date).map((other) => other.plan);
    const active = input.activeWorkout?.planId === plan.id &&
      input.activeWorkout.date >= input.weekStart && input.activeWorkout.date <= lastDay;
    const complete = completedIds.has(plan.id) || isPlannedWorkoutCompleted(plan, date, input.workouts, dayPlans);
    const available = canScheduleWeek && !active && !complete;
    return { ...occurrence, available, active, complete };
  });
}

function prepareWeek(input: WorkoutSchedulingInput) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(input.weekStart, i));
  const today = formatDateString(input.now);
  const nowMinute = input.now.getHours() * 60 + input.now.getMinutes() +
    Number(input.now.getSeconds() > 0 || input.now.getMilliseconds() > 0);
  const selected = new Map(input.selections.map((selection) => [selection.planId, selection]));
  const rows: Row[] = [];
  const anchors: (Interval & { order: number })[] = [];
  const busy = busyIntervals(input.busyEvents.filter((event) => !event.id.startsWith('plan-ev-')), days);

  for (const [order, occurrence] of getWorkoutSchedulingRows(input).entries()) {
    const { plan, slot, available } = occurrence;
    const previous = slotInterval(slot, days);
    const selection = selected.get(plan.id);
    if ((!selection || !available) && previous) {
      busy.push(previous);
      anchors.push({ ...previous, order });
    }
    if (selection) rows.push({ plan, order, occurrence, selection, previous: available ? previous : null, available, candidates: [] });
  }

  const availabilityIsValid = VALID_TIME.test(input.startTime) && isValidEndTime(input.endTime);
  const windowStart = timeToMinutes(input.startTime);
  const windowEnd = timeToMinutes(input.endTime);
  const allowed = new Set(input.allowedDates);
  const availableDays = days.map((date, index) => ({ date, index })).filter(
    ({ date }) => allowed.has(date) && date >= today && !isDateInAwayPeriod(date, input.awayMode),
  );
  // A prefix count makes each interval check constant time even on a dense calendar.
  const blocked = new Int32Array(7 * DAY_MINUTES + 1);
  for (const range of busy) {
    blocked[range.start] += 1;
    blocked[range.end] -= 1;
  }
  let count = 0;
  let occupied = 0;
  for (let i = 0; i < blocked.length; i += 1) {
    count += blocked[i];
    blocked[i] = occupied;
    occupied += Number(count > 0);
  }

  for (const [index, row] of rows.entries()) {
    const duration = row.selection.durationMinutes;
    if (!row.available || !availabilityIsValid || !Number.isInteger(duration) || duration <= 0) continue;
    const preferredTime = row.previous ? row.previous.start % DAY_MINUTES : 17 * 60 + 30;
    const earliest = anchors.reduce((limit, anchor) => anchor.order < row.order ? Math.max(limit, anchor.end) : limit, 0);
    const latest = anchors.reduce((limit, anchor) => anchor.order > row.order ? Math.min(limit, anchor.start) : limit, 7 * DAY_MINUTES);
    const otherPrevious = rows.flatMap((other, i) => i !== index && other.previous
      ? [{ ...other.previous, bit: bitFor(i), earlier: i < index }]
      : []);
    for (const { date, index: dayIndex } of availableDays) {
      const sameDay = date === row.occurrence.date;
      if (row.selection.keepDate && !sameDay) continue;
      const firstMinute = date === today ? Math.max(windowStart, nowMinute) : windowStart;
      for (let minute = firstMinute; minute + duration <= windowEnd; minute += 1) {
        const start = dayIndex * DAY_MINUTES + minute;
        const end = start + duration;
        if (start < earliest || end > latest || blocked[end] !== blocked[start]) continue;
        let conflicts = 0n;
        for (const other of otherPrevious) {
          // Keeping the old slot would break order even when the two times don't overlap.
          const outOfOrder = other.earlier ? start < other.end : end > other.start;
          if (outOfOrder) conflicts |= other.bit;
        }
        row.candidates.push({ start, end, date, sameDay, deviation: Math.abs(minute - preferredTime), conflicts });
      }
    }
  }
  return { rows, days };
}

type Solution = { count: number; preferredDays: number; deviation: number; candidate?: Candidate; next?: Solution };
const empty: Solution = { count: 0, preferredDays: 0, deviation: 0 };

function candidateIndexAtOrAfter(candidates: Candidate[], start: number): number {
  let low = 0;
  let high = candidates.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (candidates[middle].start < start) low = middle + 1;
    else high = middle;
  }
  return low;
}

function isBetter(candidate: Solution | null, incumbent: Solution | null): boolean {
  if (!candidate) return false;
  if (!incumbent) return true;
  return (candidate.count - incumbent.count || candidate.preferredDays - incumbent.preferredDays ||
    incumbent.deviation - candidate.deviation) > 0;
}

function bestWeek(rows: Row[]): Solution | null {
  // If every row fits exactly at its first choice, its score cannot be improved.
  const preferred = rows.map((row) => row.candidates.find((candidate) => candidate.sameDay && candidate.deviation === 0));
  if (preferred.every((candidate, index) => candidate && (index === 0 || preferred[index - 1]!.end <= candidate.start))) {
    return preferred.reduceRight<Solution>((next, candidate) => ({
      count: next.count + 1, preferredDays: next.preferredDays + 1, deviation: 0, candidate, next,
    }), empty);
  }
  // Each suffix stores the best placement at or after a start minute. A candidate
  // only reserves an old slot conditionally when the other row must be replaced.
  const endings = rows.map(() => new Map<string, (Solution | null)[]>());
  const memo = rows.map(() => new Map<string, Solution | null>());

  function solve(index: number, earliest: number, retained: bigint, required: bigint): Solution | null {
    if (index === rows.length) return required === 0n ? empty : null;
    const row = rows[index];
    const bit = bitFor(index);
    const state = `${retained}/${required}`;
    const key = `${earliest}/${state}`;
    const results = memo[index];
    if (results.has(key)) return results.get(key) ?? null;

    let suffix = endings[index].get(state);
    if (!suffix) {
      suffix = new Array<Solution | null>(row.candidates.length + 1).fill(null);
      const laterBits = ~(bit - 1n | bit);
      for (let i = row.candidates.length - 1; i >= 0; i -= 1) {
        const candidate = row.candidates[i];
        suffix[i] = suffix[i + 1];
        if ((candidate.conflicts & retained) !== 0n) continue;
        const next = solve(index + 1, candidate.end, retained, (required & ~bit) | (candidate.conflicts & laterBits));
        if (!next) continue;
        const take = {
          count: next.count + 1, preferredDays: next.preferredDays + Number(candidate.sameDay),
          deviation: next.deviation + candidate.deviation, candidate, next,
        };
        if (!isBetter(suffix[i], take)) suffix[i] = take;
      }
      endings[index].set(state, suffix);
    }

    let best = suffix[candidateIndexAtOrAfter(row.candidates, earliest)];
    if ((required & bit) === 0n) {
      const skipped = solve(index + 1, earliest, row.previous ? retained | bit : retained, required);
      if (skipped && isBetter(skipped, best)) {
        best = { count: skipped.count, preferredDays: skipped.preferredDays, deviation: skipped.deviation, next: skipped };
      }
    }
    results.set(key, best);
    return best;
  }
  return solve(0, 0, 0n, 0n);
}

function toSlot(candidate: Candidate, durationMinutes: number): WorkoutWeekSlot {
  return { date: candidate.date, startTime: minutesToHHmm(candidate.start % DAY_MINUTES), durationMinutes };
}

export function suggestWorkoutWeek(input: WorkoutSchedulingInput): WorkoutProposal[] {
  const { rows } = prepareWeek(input);
  let solution = bestWeek(rows);
  return rows.map((row) => {
    const candidate = solution?.candidate;
    solution = solution?.next ?? null;
    if (candidate) {
      return {
        planId: row.plan.id,
        slot: toSlot(candidate, row.selection.durationMinutes),
        reason: candidate.sameDay && candidate.deviation === 0 ? 'preferred' : 'shifted',
      };
    }
    return {
      planId: row.plan.id,
      reason: !row.available ? 'unavailable' : row.selection.keepDate ? 'fixed-date-full' : 'no-time',
    };
  });
}

function validatePlacements(
  { rows, days }: ReturnType<typeof prepareWeek>,
  placements: WorkoutWeekPlacement[],
): Set<string> {
  const invalid = new Set<string>();
  const byId = new Map<string, WorkoutWeekSlot>();
  for (const { planId, slot } of placements) {
    if (byId.has(planId)) invalid.add(planId);
    byId.set(planId, slot);
  }
  const seen = new Set<string>();
  const retained = rows.reduce((mask, row, index) => row.previous && !byId.has(row.plan.id) ? mask | bitFor(index) : mask, 0n);
  let previous: { end: number; planId: string } | undefined;
  for (const row of rows) {
    const id = row.plan.id;
    const slot = byId.get(id);
    if (!slot) continue;
    seen.add(id);
    const range = slotInterval(slot, days);
    const candidate = range && slot.durationMinutes === row.selection.durationMinutes &&
      row.candidates[candidateIndexAtOrAfter(row.candidates, range.start)];
    if (!candidate || candidate.start !== range.start || (candidate.conflicts & retained) !== 0n) {
      invalid.add(id);
      continue;
    }
    if (previous && previous.end > candidate.start) {
      invalid.add(previous.planId);
      invalid.add(id);
    }
    previous = { end: candidate.end, planId: id };
  }
  for (const id of byId.keys()) if (!seen.has(id)) invalid.add(id);
  return invalid;
}

export function getWorkoutSlotAlternatives(
  input: WorkoutSchedulingInput,
  placements: WorkoutWeekPlacement[],
  planId: string,
): WorkoutWeekSlot[] {
  const week = prepareWeek(input);
  const row = week.rows.find((item) => item.plan.id === planId);
  if (!row) return [];
  const others = placements.filter((placement) => placement.planId !== planId);
  return row.candidates.flatMap((candidate) => {
    const slot = toSlot(candidate, row.selection.durationMinutes);
    return validatePlacements(week, [...others, { planId, slot }]).size === 0 ? [slot] : [];
  });
}

export function validateWorkoutWeek(
  latest: WorkoutSchedulingInput,
  reviewed: WorkoutSchedulingInput,
  placements: WorkoutWeekPlacement[],
): WeekValidation {
  const invalid = validatePlacements(prepareWeek(latest), placements);
  const prior = new Map(reviewed.plans.map((plan) => [plan.id, plan]));
  const current = new Map(latest.plans.map((plan) => [plan.id, plan]));
  for (const { planId } of placements) {
    const before = prior.get(planId);
    const after = current.get(planId);
    if (!before || !after || reviewed.weekStart !== latest.weekStart || originalDay(before) !== originalDay(after)) {
      invalid.add(planId);
      continue;
    }
    const first = getWorkoutWeekOccurrence(before, latest.weekStart, addDays);
    const last = getWorkoutWeekOccurrence(after, latest.weekStart, addDays);
    if (first.date !== last.date || first.slot?.startTime !== last.slot?.startTime ||
        first.slot?.durationMinutes !== last.slot?.durationMinutes) invalid.add(planId);
  }
  return invalid.size > 0 ? { ok: false, affectedPlanIds: [...invalid] } : { ok: true };
}

export function workoutCalendarPlacement(event: Pick<CalendarEvent, 'id' | 'startDate' | 'startTime' | 'endTime'>) {
  const match = /^plan-ev-(.+)-(\d{4}-\d{2}-\d{2})-confirmed$/.exec(event.id);
  if (!match || !VALID_TIME.test(event.startTime) || !isValidEndTime(event.endTime)) return undefined;
  const [, planId, weekStart] = match;
  const durationMinutes = timeToMinutes(event.endTime) - timeToMinutes(event.startTime);
  if (durationMinutes <= 0) return undefined;
  return { weekStart, placement: { planId, slot: { date: event.startDate, startTime: event.startTime, durationMinutes } } };
}
