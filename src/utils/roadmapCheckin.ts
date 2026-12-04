import type { BodyPoint, CtgRoadmapPhase } from '../types/productivity';

type PhaseDates = Pick<CtgRoadmapPhase, 'startDate' | 'endDate'>;
type CheckinPhase = PhaseDates & Pick<CtgRoadmapPhase, 'startWeightKg' | 'targetWeightKg' | 'startBodyFatPct' | 'targetBodyFatPct'>;

function calendarDay(date: string): number | null {
  const iso = date.includes('/') ? date.split('/').reverse().map((part) => part.padStart(2, '0')).join('-') : date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const time = Date.parse(iso);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === iso ? time : null;
}

export function buildRoadmapCheckin(phase: CheckinPhase, bodyPoints: BodyPoint[], today: string) {
  const start = calendarDay(phase.startDate);
  const end = calendarDay(phase.endDate);
  const currentDay = calendarDay(today);
  if (start === null || end === null || currentDay === null || end < start) return null;

  const latest = bodyPoints.reduce<{ point: BodyPoint; day: number } | null>((previous, point) => {
    const day = calendarDay(point.date);
    if (day === null || day < start || day > Math.min(end, currentDay) || !Number.isFinite(point.weightKg) || point.weightKg <= 0) return previous;
    if (previous && (day < previous.day || (day === previous.day && point.createdAt < previous.point.createdAt))) return previous;
    return { point, day };
  }, null);
  if (!latest) return null;

  const { point, day } = latest;
  const dateProgress = end === start ? 1 : (day - start) / (end - start);
  const weightChange = phase.targetWeightKg - phase.startWeightKg;
  const signedChange = point.weightKg - phase.startWeightKg;
  const weightProgress = weightChange === 0 ? null : Math.round(Math.max(0, Math.min(1, signedChange / weightChange)) * 100);
  const expectedWeight = phase.startWeightKg + dateProgress * weightChange;
  const bodyFat = point.bodyFatPct > 0 && point.bodyFatPct < 100 ? point.bodyFatPct : null;
  const expectedBodyFat = phase.startBodyFatPct + dateProgress * (phase.targetBodyFatPct - phase.startBodyFatPct);
  return { date: point.date, weight: point.weightKg, weightProgress, expectedWeight, bodyFat, expectedBodyFat };
}
