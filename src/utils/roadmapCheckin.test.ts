import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BodyPoint } from '../types/productivity';
import { buildRoadmapCheckin, getRoadmapCalorieDelta, getRoadmapWeightTrend } from './roadmapCheckin';

const phase = { startDate: '01/12/2026', endDate: '11/12/2026', startWeightKg: 80, targetWeightKg: 78, startBodyFatPct: 20, targetBodyFatPct: 18 };
const point = (date: string, weightKg: number, createdAt = 1, bodyFatPct = 19): BodyPoint =>
  ({ id: String(createdAt), date, weightKg, bodyFatPct, createdAt });

test('uses the latest measurement day within the phase and reports movement in the goal direction', () => {
  const actual = buildRoadmapCheckin(phase, [
    point('2026-12-06', 81, 2), point('2026-12-05', 78, 100),
    point('2026-12-07', 77), point('2026-11-30', 77),
  ], '2026-12-06');
  assert.deepEqual(actual, { date: '2026-12-06', weight: 81, expectedWeight: 79, weightProgress: 0, bodyFat: 19, expectedBodyFat: 19 });
  assert.equal(buildRoadmapCheckin(phase, [point('2026-12-06', 79)], '2026-12-07')?.weightProgress, 50);
});

test('shows no progress without a valid in-phase measurement and supports maintenance', () => {
  assert.equal(buildRoadmapCheckin(phase, [point('2026-11-30', 79), point('2026-12-32', 79)], '2026-12-07'), null);
  const result = buildRoadmapCheckin({ ...phase, targetWeightKg: 80 }, [point('2026-12-06', 80, 1, 0)], '2026-12-07');
  assert.equal(result?.weightProgress, null);
  assert.equal(result?.bodyFat, null);
  assert.equal(result?.expectedWeight, 80);
});

test('uses dated measurements nearest one week in the phase, without counting same-day entries twice', () => {
  const trend = getRoadmapWeightTrend(phase, [
    point('2026-11-30', 60, 500), point('2026-12-12', 120, 1),
    point('2026-12-02', 80, 100), point('2026-12-06', 100, 300),
    point('2026-12-09', 90, 2), point('2026-12-09', 79, 3),
  ], '2026-12-10');
  assert.equal(trend?.first.date, '2026-12-02');
  assert.equal(trend?.last.weightKg, 79);
  assert.equal(trend?.weeklyRateKg, -1);
  assert.equal(getRoadmapCalorieDelta('cut', -1), 150);
  assert.equal(getRoadmapCalorieDelta('maintain', 0.5), 0);
  assert.equal(getRoadmapCalorieDelta('bulk', 0.45), 0);
});

test('cannot suggest a change using closely spaced, expired or stale measurements', () => {
  const short = [point('2026-12-06', 81), point('2026-12-08', 81)];
  assert.equal(getRoadmapWeightTrend(phase, short, '2026-12-10'), null);
  const valid = [point('2026-12-01', 82), point('2026-12-08', 81)];
  assert.equal(getRoadmapWeightTrend(phase, valid, '2026-12-12'), null);
  assert.equal(getRoadmapWeightTrend({ ...phase, endDate: '31/12/2026' }, valid, '2026-12-23'), null);
});

test('an edited measurement is used by both check-in and trend on its original measurement day', () => {
  const points = [
    point('2026-12-02', 80, 1),
    { ...point('2026-12-09', 79, 2), updatedAt: 10 },
    point('2026-12-09', 83, 3),
  ];
  assert.equal(buildRoadmapCheckin(phase, points, '2026-12-09')?.weight, 79);
  assert.equal(getRoadmapWeightTrend(phase, points, '2026-12-09')?.weeklyRateKg, -1);
});
