import assert from 'node:assert/strict';
import test from 'node:test';
import { CalendarEvent } from '../types/calendar';
import { isSyncableCalendarEvent, mergeCloudAndLocalEvents } from './firestoreSync';

const makeEvent = (overrides: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: 'usr-ev-1',
  title: 'Meeting',
  startDate: '2026-11-29',
  endDate: '2026-11-29',
  startTime: '09:00',
  endTime: '10:00',
  allDay: false,
  calendarId: 'work',
  color: '#e11d48',
  type: 'event',
  createdAt: 1000,
  updatedAt: 1000,
  ...overrides,
});

test('isSyncableCalendarEvent skips derived tasks, workouts, and demo events', () => {
  assert.equal(isSyncableCalendarEvent(makeEvent({ id: 'ev-1' })), false);
  assert.equal(isSyncableCalendarEvent(makeEvent({ id: 'task-123' })), false);
  assert.equal(isSyncableCalendarEvent(makeEvent({ id: 'wo-ev-1' })), false);
  assert.equal(isSyncableCalendarEvent(makeEvent({ id: 'plan-ev-1' })), false);
  assert.equal(isSyncableCalendarEvent(makeEvent({ id: 'ev-1730000000000-abc' })), true);
  assert.equal(isSyncableCalendarEvent(makeEvent({ id: 'usr-ev-1' })), true);
});

test('mergeCloudAndLocalEvents updates newer remote, deletes known removed events, and queues offline locals', () => {
  const localNewOffline = makeEvent({ id: 'usr-offline-1', title: 'Offline Gym', updatedAt: 1200 });
  const localDeletedRemotely = makeEvent({ id: 'usr-synced-old', title: 'Deleted on Web', updatedAt: 900 });
  const localOutdated = makeEvent({ id: 'usr-shared-1', title: 'Old Title', updatedAt: 1000 });
  const remoteNewer = makeEvent({ id: 'usr-shared-1', title: 'Updated on Web', updatedAt: 2000 });
  const remoteOnly = makeEvent({ id: 'usr-web-2', title: 'Created on Web', updatedAt: 1500 });

  const result = mergeCloudAndLocalEvents({
    remoteEvents: [remoteNewer, remoteOnly],
    localEvents: [localNewOffline, localDeletedRemotely, localOutdated],
    knownCloudIds: ['usr-synced-old', 'usr-shared-1'],
  });

  const ids = result.mergedEvents.map((e) => e.id).sort();
  assert.deepEqual(ids, ['usr-offline-1', 'usr-shared-1', 'usr-web-2']);

  const shared = result.mergedEvents.find((e) => e.id === 'usr-shared-1');
  assert.equal(shared?.title, 'Updated on Web');

  assert.deepEqual(
    result.eventsToUpload.map((e) => e.id),
    ['usr-offline-1']
  );
  assert.ok(result.nextKnownCloudIds.includes('usr-offline-1'));
  assert.ok(result.nextKnownCloudIds.includes('usr-web-2'));
  assert.equal(result.nextKnownCloudIds.includes('usr-synced-old'), false);
});

test('mergeCloudAndLocalEvents keeps newer local changes and schedules upload', () => {
  const localNewer = makeEvent({ id: 'usr-shared-1', title: 'Edited on iPhone', updatedAt: 3000 });
  const remoteStale = makeEvent({ id: 'usr-shared-1', title: 'Stale Web', updatedAt: 2000 });

  const result = mergeCloudAndLocalEvents({
    remoteEvents: [remoteStale],
    localEvents: [localNewer],
    knownCloudIds: ['usr-shared-1'],
  });

  assert.equal(result.mergedEvents[0].title, 'Edited on iPhone');
  assert.deepEqual(
    result.eventsToUpload.map((e) => e.id),
    ['usr-shared-1']
  );
});
