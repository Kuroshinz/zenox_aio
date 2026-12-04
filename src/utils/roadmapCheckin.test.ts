import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BodyPoint } from '../types/productivity';
import { buildRoadmapCheckin } from './roadmapCheckin';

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
