import assert from 'node:assert/strict';
import test from 'node:test';
import { conversationalReply, parseTrackingDraft, trackingPatch } from './dailyTracking';

test('greetings and thanks do not request a diary report', () => {
  assert.match(conversationalReply('Hi!', 'vi') ?? '', /^Chào bạn/);
  assert.equal(conversationalReply('Cảm ơn!', 'vi'), 'Không có gì!');
  assert.equal(conversationalReply('Hi, lịch hôm nay có gì?', 'vi'), undefined);
});

test('only explicit valid commands create a single-field draft', () => {
  const today = '2026-12-16';
  assert.deepEqual(parseTrackingDraft('Ghi cân 65,5 kg', today), { date: today, field: 'weightKg', value: 65.5 });
  assert.deepEqual(parseTrackingDraft('Ghi hôm qua ngủ 7 giờ 30 phút', today), { date: '2026-12-15', field: 'sleepHours', value: 7.5 });
  assert.deepEqual(parseTrackingDraft('Ghi 6500 bước', today), { date: today, field: 'steps', value: 6500 });
  assert.deepEqual(parseTrackingDraft('Ghi nước 1,5 l', today), { date: today, field: 'waterMl', value: 1500 });
  for (const input of ['ngủ 7 giờ', 'ghi ngủ 26 giờ', 'ghi ngủ 7 giờ 80 phút', 'ghi cân 65,5 kg và 6500 bước']) {
    assert.equal(parseTrackingDraft(input, today), undefined);
  }
});

test('tracking patch leaves other health values undisturbed', () => {
  const draft = { date: '2026-12-16', field: 'sleepHours' as const, value: 7.5 };
  const previous = { date: draft.date, protein: 135, sleepHours: 5 };
  const patch = trackingPatch(draft, previous);
  assert.deepEqual(patch, { date: draft.date, source: 'manual', sleepHours: 7.5 });
  assert.equal({ ...previous, ...patch }.protein, 135);
});
