import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSnapshotDocuments, readSnapshotDocument } from './productivitySnapshotStorage';
import { mergeFitnessHistory } from '../utils/fitnessHistorySync';

test('legacy snapshots and large chunked snapshots both round trip', async () => {
  const small = { workoutSessions: [{ title: 'Buổi tập' }] };
  const inline = await buildSnapshotDocuments(small, 1);
  assert.deepEqual(await readSnapshotDocument({ ...inline.root }, async () => null), { data: small, updatedAt: 1 });
  const large = { workoutSessions: [{ note: 'a'.repeat(179965) + '🏋️'.repeat(250000) }] };
  const split = await buildSnapshotDocuments(large, 2);
  assert.ok(split.chunks.size > 2);
  assert.ok([...split.chunks.values()].every(({ content }) => Buffer.byteLength(content) < 750000));
  assert.deepEqual(await readSnapshotDocument({ ...split.root }, async (id) => split.chunks.get(id)), { data: large, updatedAt: 2 });
  await assert.rejects(readSnapshotDocument({ ...split.root }, async () => null), /part is missing/);
  const first = split.root.parts![0];
  await assert.rejects(readSnapshotDocument({ ...split.root }, async (id) => {
    const part = split.chunks.get(id)!;
    return id === first ? { content: part.content.replace('aaa', 'bbb') } : part;
  }), /invalid content/);
});

test('an older device cannot replace edited workouts or revive deleted records', () => {
  const workout = { id: 'session', startedAt: 50, finishedAt: 60, title: 'Old', date: '2026-12-05', sets: [] };
  const edited = { ...workout, title: 'Edited', updatedAt: 70 };
  assert.deepEqual(mergeFitnessHistory([edited], [workout], {}, 'workout'), [edited]);
  assert.deepEqual(mergeFitnessHistory([workout], [edited], { 'workout:session': 80 }, 'workout'), []);
  // A device that edits while offline must not restore a deleted record when it reconnects.
  const offlineEdit = { ...edited, updatedAt: 90 };
  const replacement = { ...edited, id: 'new-session', updatedAt: 90 };
  assert.deepEqual(mergeFitnessHistory([], [offlineEdit, replacement], { 'workout:session': 80 }, 'workout'), [replacement]);
});
