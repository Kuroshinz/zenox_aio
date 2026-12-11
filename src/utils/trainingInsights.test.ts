import assert from 'node:assert/strict';
import test from 'node:test';
import type { SetLog, WorkoutSession } from '../types/productivity';
import { buildTrainingHistoryCsv, buildTrainingInsights, filterTrainingHistory, summarizeTrainingHistory } from './trainingInsights';

const set = (weightKg: number, reps = 8, setType?: SetLog['setType']): SetLog =>
  ({ id: 'set', exerciseId: 'bench-press', setIndex: 0, weightKg, reps, setType, rir: 0 });
const workout = (id: string, date: string, sets: SetLog[], sessionId = 'upper'): WorkoutSession =>
  ({ id, date, sets, sessionId, title: 'Upper body', startedAt: 0 });

test('progress excludes attendance, warmups and invalid sets, retaining zero load and zero RIR', () => {
  const sessions = [
    workout('old', '2026-10-20', [set(25)]),
    workout('bodyweight', '2026-11-12', [set(0, 10)]),
    workout('last', '2026-12-04', [set(40), set(200, 4, 'warmup'), set(98, 0)]),
    workout('warmup', '2026-11-28', [set(110, 4, 'warmup')]),
    workout('attended', '2026-11-13', []),
    { ...workout('legacy', '2026-11-20', [set(90)]), note: 'Hoàn thành theo giáo án thể hình cá nhân.' },
  ];
  const result = buildTrainingInsights(sessions, 'bench-press', 4, '2026-12-04', 'load');
  assert.deepEqual(result.rows.map(({ session, value }) => [session.id, value]), [['last', 40], ['warmup', null], ['bodyweight', 0]]);
  assert.equal(result.delta, 40);
  assert.equal(result.rows[0].sets[0].rir, 0);
  assert.equal(buildTrainingInsights(sessions, 'bench-press', 8, '2026-12-04', 'load').rows.length, 4);
  assert.equal(buildTrainingInsights(sessions, 'bench-press', 4, '2026-12-04', 'estimate').delta, null);
});

test('month, exercise and stable routine identity combine, and volume sums within a week', () => {
  const first = workout('a', '2026-12-03', [set(20)]);
  const second = workout('b', '2026-12-04', [set(30)], 'other');
  const old = workout('c', '2026-11-30', [set(10)]);
  assert.deepEqual(filterTrainingHistory([first, second, old], { month: '2026-12', routine: 'id:upper', exerciseId: 'bench-press' }).map(({ id }) => id), ['a']);
  const volume = buildTrainingInsights([first, second], 'bench-press', 4, '2026-12-04', 'volume');
  assert.equal(volume.buckets.at(-1)?.value, 400);
  assert.deepEqual(volume.buckets.slice(0, -1).map(({ value }) => value), [null, null, null]);
});

test('rep records count matching repetitions within the period, preferring recent ties and real working sets', () => {
  const sessions = [
    workout('older', '2026-11-20', [set(40, 8), set(30, 12)]),
    workout('latest', '2026-12-04', [{ ...set(40, 8), rir: 2 }, set(35.25, 12), set(200, 8, 'warmup'), set(0, 15)]),
    workout('outside', '2026-10-01', [set(80, 8)]),
    workout('other-exercise', '2026-12-04', [{ ...set(500, 8), exerciseId: 'other' }]),
    { ...workout('attendance', '2026-12-04', [set(100, 8)]), logMode: 'attendance' as const },
  ];
  const { repRecords } = buildTrainingInsights(sessions, 'bench-press', 4, '2026-12-04', 'volume');
  assert.deepEqual(repRecords.map(({ date, set }) => [set.reps, set.weightKg, set.rir, date]), [
    [8, 40, 2, '2026-12-04'], [12, 35.25, 0, '2026-12-04'], [15, 0, 0, '2026-12-04'],
  ]);
});

test('exercise-filtered totals and CSV use the selected exercise only', () => {
  const session = workout('mixed', '2026-12-04', [
    set(30), { ...set(60, 3, 'warmup'), setIndex: Number.NaN }, set(80, 0),
    { ...set(100), exerciseId: 'lat-row' },
  ]);
  const attendance = workout('attendance', '2026-12-03', []);
  const sessions = [session, attendance];
  const name = (id: string) => id;

  assert.deepEqual(summarizeTrainingHistory(sessions, 'bench-press'), { sets: 1, volume: 240 });
  assert.deepEqual(summarizeTrainingHistory(sessions), { sets: 2, volume: 1040 });
  const csv = buildTrainingHistoryCsv(sessions, 'bench-press', name);
  assert.equal(csv.split('\r\n').length, 3);
  assert.match(csv, /"bench-press","1","30","8","0"/);
  assert.match(csv, /"bench-press","2","60","3","0"/);
  assert.match(csv, /"warmup"/);
  assert.doesNotMatch(csv, /lat-row|attendance/);
  assert.match(buildTrainingHistoryCsv(sessions, undefined, name), /"attendance"/);
});
