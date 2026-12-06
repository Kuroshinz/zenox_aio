import type { BodyPoint } from '../types/productivity';

export function summarizeBodyProgress(points: readonly BodyPoint[], range: { startDate?: string; endDate?: string } = {}) {
  const byDate = new Map<string, BodyPoint>();
  for (const point of points) {
    if (!Number.isFinite(point.weightKg) || point.weightKg <= 0 ||
      (range.startDate && point.date < range.startDate) || (range.endDate && point.date > range.endDate)) continue;
    const previous = byDate.get(point.date);
    if (!previous || point.createdAt > previous.createdAt ||
      (point.createdAt === previous.createdAt && point.id > previous.id)) {
      byDate.set(point.date, point);
    }
  }
  const dates = [...byDate.keys()].sort();
  const first = byDate.get(dates[0]);
  const latest = byDate.get(dates[dates.length - 1]);
  return {
    measuredDays: dates.length,
    first,
    latest,
    weightChangeKg: dates.length > 1 && first && latest ? latest.weightKg - first.weightKg : undefined,
  };
}
