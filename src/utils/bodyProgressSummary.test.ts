import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BodyPoint } from '../types/productivity';
import { summarizeBodyProgress } from './bodyProgressSummary';

const point = (date: string, weightKg: number, createdAt: number): BodyPoint => ({
  date, weightKg, createdAt, id: String(createdAt), bodyFatPct: 20,
});

test('an empty journal and one measured day do not imply a zero change', () => {
  assert.equal(summarizeBodyProgress([]).measuredDays, 0);
  const first = point('2026-12-01', 70, 1);
  const sameDay = point('2026-12-01', 69, 2);
  const summary = summarizeBodyProgress([sameDay, first]);
  assert.equal(summary.measuredDays, 1);
  assert.equal(summary.latest, sameDay);
  assert.equal(summary.weightChangeKg, undefined);
});

test('the selected window compares the first and last recorded days in order', () => {
  const first = point('2026-12-01', 70, 1);
  const middle = point('2026-12-03', 69, 2);
  const latest = point('2026-12-05', 68, 3);
  const bad = point('2026-12-06', Number.NaN, 4);
  const future = point('2026-12-07', 67, 5);
  const summary = summarizeBodyProgress([latest, bad, first, middle, future], {
    startDate: '2026-12-03', endDate: '2026-12-06',
  });
  assert.equal(summary.measuredDays, 2);
  assert.equal(summary.first, middle);
  assert.equal(summary.latest, latest);
  assert.equal(summary.weightChangeKg, -1);
  assert.equal(summarizeBodyProgress([first, { ...middle, weightKg: 70 }]).weightChangeKg, 0);
});
