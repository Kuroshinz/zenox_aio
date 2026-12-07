import type { BodyPoint, CtgRoadmapPhase } from '../types/productivity';

type PhaseDates = Pick<CtgRoadmapPhase, 'startDate' | 'endDate'>;
type CheckinPhase = PhaseDates & Pick<CtgRoadmapPhase, 'startWeightKg' | 'targetWeightKg' | 'startBodyFatPct' | 'targetBodyFatPct'>;

function calendarDay(date: string): number | null {
  const iso = date.includes('/') ? date.split('/').reverse().map((part) => part.padStart(2, '0')).join('-') : date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const time = Date.parse(iso);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === iso ? time : null;
}

function datedWeights(phase: PhaseDates, bodyPoints: BodyPoint[], today: string) {
  const start = calendarDay(phase.startDate);
  const end = calendarDay(phase.endDate);
  const currentDay = calendarDay(today);
  if (start === null || end === null || currentDay === null || end < start) return null;

  const pointsByDay = new Map<number, BodyPoint>();
  for (const point of bodyPoints) {
    const day = calendarDay(point.date);
    if (day === null || day < start || day > Math.min(end, currentDay) || !Number.isFinite(point.weightKg) || point.weightKg <= 0) continue;
    const previous = pointsByDay.get(day);
    if (!previous || (point.updatedAt ?? point.createdAt) > (previous.updatedAt ?? previous.createdAt)) pointsByDay.set(day, point);
  }
  return { start, end, currentDay, points: [...pointsByDay].sort(([a], [b]) => b - a) };
}

export function buildRoadmapCheckin(phase: CheckinPhase, bodyPoints: BodyPoint[], today: string) {
  const data = datedWeights(phase, bodyPoints, today);
  if (!data) return null;
  const { start, end, points } = data;
  const latest = points[0];
  if (!latest) return null;

  const [day, point] = latest;
  const dateProgress = end === start ? 1 : (day - start) / (end - start);
  const weightChange = phase.targetWeightKg - phase.startWeightKg;
  const signedChange = point.weightKg - phase.startWeightKg;
  const weightProgress = weightChange === 0 ? null : Math.round(Math.max(0, Math.min(1, signedChange / weightChange)) * 100);
  const expectedWeight = phase.startWeightKg + dateProgress * weightChange;
  const bodyFat = point.bodyFatPct > 0 && point.bodyFatPct < 100 ? point.bodyFatPct : null;
  const expectedBodyFat = phase.startBodyFatPct + dateProgress * (phase.targetBodyFatPct - phase.startBodyFatPct);
  return { date: point.date, weight: point.weightKg, weightProgress, expectedWeight, bodyFat, expectedBodyFat };
}

const DAY_MS = 86_400_000;

export function getRoadmapWeightTrend(phase: PhaseDates, bodyPoints: BodyPoint[], today: string) {
  const data = datedWeights(phase, bodyPoints, today);
  if (!data || data.currentDay > data.end) return null;
  const [latest, ...older] = data.points;
  if (!latest || data.currentDay - latest[0] > 14 * DAY_MS) return null;

  const [latestDay, last] = latest;
  const candidates = older.map(([day, point]) => ({ point, days: (latestDay - day) / DAY_MS }))
    .filter(({ days }) => days >= 3 && days <= 14)
    .sort((a, b) => Math.abs(a.days - 7) - Math.abs(b.days - 7));
  const previous = candidates[0];
  if (!previous) return null;
  const first = previous.point;
  const rate = (last.weightKg - first.weightKg) / previous.days * 7;
  return { first, last, days: previous.days, weeklyRateKg: Math.round(rate * 100) / 100 };
}

export function getRoadmapCalorieDelta(phaseType: CtgRoadmapPhase['phaseType'], weeklyRateKg: number) {
  if (phaseType === 'bulk') {
    if (weeklyRateKg > 0.45) return -120;
    if (weeklyRateKg < 0.15) return 150;
  }
  if (phaseType === 'cut' || phaseType === 'minicut' || phaseType === 'final_cut') {
    if (weeklyRateKg < -0.9) return 150;
    if (weeklyRateKg > -0.35) return -100;
  }
  return 0;
}
