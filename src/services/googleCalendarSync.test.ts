import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal localStorage polyfill for accountStorage inside Node test environment
const store = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, String(v)),
    removeItem: (k: string) => store.delete(k),
    clear: () => store.clear(),
  },
});

import {
  buildGoogleCalendarPayload,
  enqueueGoogleSyncOp,
  flushGoogleSyncOutbox,
  getGoogleEventId,
  getGoogleSyncPendingDeletes,
  readGoogleSyncOutbox,
} from './googleCalendarSync';
import { CalendarEvent } from '../types/calendar';

const sampleEvent: CalendarEvent = {
  id: 'ev-1739999999-abc',
  title: 'Họp Sprint Review',
  description: 'Review kết quả tuần',
  location: 'Google Meet',
  startDate: '2026-11-29',
  startTime: '14:00',
  endDate: '2026-11-29',
  endTime: '15:30',
  allDay: false,
  calendarId: 'work',
  color: '#E11D48',
  type: 'event',
  createdAt: 1,
};

test('getGoogleEventId extracts from googleEventId or gcal- prefix cleanly', () => {
  assert.equal(getGoogleEventId('gcal-abc123'), 'abc123');
  assert.equal(getGoogleEventId('ev-1739999999-abc'), null);
  assert.equal(getGoogleEventId({ ...sampleEvent, googleEventId: 'remote-999' }), 'remote-999');
  assert.equal(getGoogleEventId({ ...sampleEvent, id: 'gcal-xyz' }), 'xyz');
});

test('buildGoogleCalendarPayload shifts allDay end.date to Google exclusive +1 day', () => {
  const payload = buildGoogleCalendarPayload({
    ...sampleEvent,
    allDay: true,
    startDate: '2026-11-29',
    endDate: '2026-11-29',
  });
  assert.deepEqual(payload.start, { date: '2026-11-29' });
  assert.deepEqual(payload.end, { date: '2026-11-30' });

  const timedPayload = buildGoogleCalendarPayload(sampleEvent);
  assert.match((timedPayload.start as { dateTime: string }).dateTime, /^2026-11-29T14:00:00[+-]\d{2}:\d{2}$/);
  assert.match((timedPayload.end as { dateTime: string }).dateTime, /^2026-11-29T15:30:00[+-]\d{2}:\d{2}$/);

  const recurringPayload = buildGoogleCalendarPayload({
    ...sampleEvent,
    recurrence: 'weekdays',
  });
  assert.deepEqual(recurringPayload.recurrence, ['RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR']);
  assert.ok((recurringPayload.start as { timeZone?: string }).timeZone);
});

test('enqueueGoogleSyncOp delete supersedes pending upsert and blocks resurrection', () => {
  store.clear();
  const uid = 'uid-sync-1';

  enqueueGoogleSyncOp(
    {
      kind: 'upsert',
      eventId: sampleEvent.id,
      googleEventId: 'g-event-42',
      eventSnapshot: { ...sampleEvent, googleEventId: 'g-event-42' },
      timestamp: 100,
    },
    uid
  );
  assert.equal(readGoogleSyncOutbox(uid).length, 1);

  enqueueGoogleSyncOp(
    {
      kind: 'delete',
      googleEventId: 'g-event-42',
      localId: sampleEvent.id,
      timestamp: 200,
    },
    uid
  );

  const ops = readGoogleSyncOutbox(uid);
  assert.equal(ops.length, 1);
  assert.equal(ops[0].kind, 'delete');

  const pendingDeletes = getGoogleSyncPendingDeletes(uid);
  assert.equal(pendingDeletes.has('g-event-42'), true);
  assert.equal(pendingDeletes.has('gcal-g-event-42'), true);
  assert.equal(pendingDeletes.has(sampleEvent.id), true);
});

test('flushGoogleSyncOutbox executes DELETE (treating 410 Gone as deleted), PATCH, and POST', async () => {
  store.clear();
  const uid = 'uid-sync-2';
  const calls: Array<{ url: string; method: string }> = [];

  enqueueGoogleSyncOp(
    { kind: 'delete', googleEventId: 'gone-id', localId: 'gcal-gone-id', timestamp: 1 },
    uid
  );
  enqueueGoogleSyncOp(
    {
      kind: 'upsert',
      eventId: 'gcal-edit-id',
      googleEventId: 'edit-id',
      eventSnapshot: { ...sampleEvent, id: 'gcal-edit-id', googleEventId: 'edit-id', title: 'Updated Title' },
      timestamp: 2,
    },
    uid
  );
  enqueueGoogleSyncOp(
    {
      kind: 'upsert',
      eventId: sampleEvent.id,
      eventSnapshot: sampleEvent,
      timestamp: 3,
    },
    uid
  );

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method || 'GET';
    calls.push({ url, method });

    if (method === 'DELETE') {
      return new Response('', { status: 410 });
    }
    if (method === 'PATCH') {
      return new Response(JSON.stringify({ id: 'edit-id' }), { status: 200 });
    }
    if (method === 'POST') {
      return new Response(JSON.stringify({ id: 'created-google-77' }), { status: 200 });
    }
    return new Response('', { status: 500 });
  }) as typeof fetch;

  try {
    const res = await flushGoogleSyncOutbox('mock-access-token', uid);
    assert.equal(res.remaining, 0);
    assert.equal(res.linkedIds[sampleEvent.id], 'created-google-77');
    assert.equal(readGoogleSyncOutbox(uid).length, 0);
    assert.equal(calls.filter((c) => c.method === 'DELETE').length, 1);
    assert.equal(calls.filter((c) => c.method === 'PATCH').length, 1);
    assert.equal(calls.filter((c) => c.method === 'POST').length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
