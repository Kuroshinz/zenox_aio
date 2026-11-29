import assert from 'node:assert/strict';
import { DAYS_OF_WEEK, dayOfWeekToIndex } from './TrackedScheduleMatrix';

assert.equal(DAYS_OF_WEEK.length, 7);
assert.equal(dayOfWeekToIndex('Thứ 2'), 0);
assert.equal(dayOfWeekToIndex('Thứ 3'), 1);
assert.equal(dayOfWeekToIndex('Thứ 4'), 2);
assert.equal(dayOfWeekToIndex('Thứ 5'), 3);
assert.equal(dayOfWeekToIndex('Thứ 6'), 4);
assert.equal(dayOfWeekToIndex('Thứ 7'), 5);
assert.equal(dayOfWeekToIndex('Chủ Nhật'), 6);
assert.equal(dayOfWeekToIndex('T5'), 3);
assert.equal(dayOfWeekToIndex('CN'), 6);
assert.equal(dayOfWeekToIndex(undefined), 0);

console.log('TrackedScheduleMatrix.test.ts passed!');
