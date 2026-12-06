import assert from 'node:assert/strict';
import test from 'node:test';
import { CalendarEvent } from '../types/calendar';
import { DEFAULT_BUDGET, DEFAULT_HEALTH_PROFILE } from '../types/productivity';
import { ProductivitySnapshotData } from '../utils/productivityBackup';
import {
  buildZenoxAccountSyncBundle,
  decodeSyncBundleToken,
  encodeSyncBundleToken,
  formatCloudSyncErrorMessage,
  hasMeaningfulProductivityData,
  mergeFitnessSnapshotHistory,
  isSyncableCalendarEvent,
  mergeCloudAndLocalEvents,
  mergeProductivitySnapshots,
  mergeTasksForHydration,
  serializeProductivitySnapshot,
} from './firestoreSync';
import { moveTaskTimeRange } from '../utils/dndUtils';
import { buildTaskEvents } from '../utils/productivityUtils';
import { deduplicateEvents } from '../utils/calendarUtils';
import {
  decodeFirestoreFields,
  encodeFirestoreFields,
} from './firestoreRest';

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
  assert.equal(isSyncableCalendarEvent(makeEvent({ id: 'plan-ev-1-2026-11-30-confirmed' })), false);
  assert.equal(isSyncableCalendarEvent(makeEvent({ id: 'ev-1730000000000-abc' })), true);
  assert.equal(isSyncableCalendarEvent(makeEvent({ id: 'usr-ev-1' })), true);
});

test('snapshot reconciliation retains confirmed workout times in the owning routine', () => {
  const previous = { id: 'routine', title: 'Routine', weekIndex: 0, dayIndex: 0, prescriptions: [], updatedAt: 1 };
  const weekSlots = { '2026-11-30': { date: '2026-12-01', startTime: '18:30', durationMinutes: 75 } };
  const next = { ...previous, updatedAt: 2, weekSlots };
  const merged = mergeProductivitySnapshots(
    { ...emptySnapshot(), plannedSessions: [next] },
    { ...emptySnapshot(), plannedSessions: [previous] },
  );
  assert.deepEqual(merged.plannedSessions?.[0].weekSlots, weekSlots);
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

const emptySnapshot = (): ProductivitySnapshotData => ({
  tasks: [],
  goals: [],
  sessions: [],
  transactions: [],
  budget: DEFAULT_BUDGET,
  healthLogs: [],
  workouts: [],
  wellness: [],
  healthProfile: DEFAULT_HEALTH_PROFILE,
  habits: [],
  ctgProfile: {
    name: '',
    sex: 'male',
    age: 0,
    heightCm: 0,
    goal: 'maintain',
    activity: 'moderate',
    targetWeightKg: 0,
    targetBodyFatPct: 0,
    stepGoal: 8000,
    biometricsCompleted: false,
  },
  bodyPoints: [],
  plannedSessions: [],
  workoutSessions: [],
  sportSessions: [],
  meals: [],
  weeklyCheckins: [],
  savedRoadmaps: [],
  customExercises: [],
  ctgPeriodizedRoadmap: null,
  savedCtgRoadmaps: [],
});

test('hasMeaningfulProductivityData distinguishes empty starter shell from real user data', () => {
  const empty = emptySnapshot();
  assert.equal(hasMeaningfulProductivityData(empty), false);

  const withBio = emptySnapshot();
  withBio.ctgProfile = { ...withBio.ctgProfile!, biometricsCompleted: true, heightCm: 175 };
  assert.equal(hasMeaningfulProductivityData(withBio), true);
});

test('an older snapshot can still contribute workouts and deletions by record identity', () => {
  const localWorkout = { id: 'local', startedAt: 20, title: 'Local', date: '2026-12-05', sets: [] };
  const remoteWorkout = { ...localWorkout, id: 'remote', startedAt: 10 };
  const removed = { ...localWorkout, id: 'removed', updatedAt: 90 };
  const local = { ...emptySnapshot(), workoutSessions: [localWorkout, removed] };
  const remote = {
    workoutSessions: [remoteWorkout, { ...localWorkout, title: 'Older', startedAt: 10 }],
    fitnessHistoryDeletions: { 'workout:removed': 70 },
  };
  const history = mergeFitnessSnapshotHistory(local, remote);
  assert.deepEqual(history.workoutSessions, [remoteWorkout, localWorkout]);
  assert.deepEqual(history.fitnessHistoryDeletions, remote.fitnessHistoryDeletions);
});

test('edited and deleted body measurements reconcile without losing a separate reading', () => {
  const point = { id: 'weight', date: '2026-12-05', createdAt: 10, weightKg: 70, bodyFatPct: 18 };
  const current = { ...point, weightKg: 69, updatedAt: 50 };
  const separate = { ...point, id: 'another-weight', date: '2026-12-06' };
  const local = { ...emptySnapshot(), bodyPoints: [current, separate] };
  assert.deepEqual(mergeProductivitySnapshots(local, { bodyPoints: [point] }).bodyPoints, [current, separate]);
  assert.deepEqual(mergeProductivitySnapshots(local, { fitnessHistoryDeletions: { 'body:weight': 20 } }).bodyPoints, [separate]);
});

test('legacy starter records are removed by ID without dropping a real record with the same title', () => {
  const sampleTask = {
    id: 'task-user-init', title: 'First workout', createdAt: 10, status: 'todo' as const,
    priority: 'high' as const, categoryId: 'health', subtasks: [],
  };
  const sampleGoal = { id: 'goal-user-init', title: 'Fitness goal', createdAt: 11, categoryId: 'health', color: '#33b679' };
  const personalTask = { ...sampleTask, id: 'personal-task', goalId: sampleGoal.id };
  const personalGoal = { ...sampleGoal, id: 'personal-goal' };
  const remote = { ...emptySnapshot(), tasks: [sampleTask, personalTask], goals: [sampleGoal, personalGoal] };
  const result = mergeProductivitySnapshots(emptySnapshot(), remote);
  assert.deepEqual(result.tasks, [{ ...personalTask, goalId: undefined }]);
  assert.deepEqual(result.goals, [personalGoal]);
  assert.deepEqual(mergeTasksForHydration(JSON.stringify([sampleTask]), remote.tasks), result.tasks);
});

test('task and goal deletions survive stale cloud records and sign-in hydration', () => {
  const task = {
    id: 'task-delete', title: 'Delete', createdAt: 10, updatedAt: 120, status: 'todo' as const,
    priority: 'high' as const, categoryId: 'health', subtasks: [],
  };
  const goal = { id: 'goal-delete', title: 'Delete', createdAt: 11, categoryId: 'health', color: '#33b679' };
  const linkedTask = { ...task, id: 'keep-task', goalId: goal.id };
  const stale = { ...emptySnapshot(), tasks: [task, linkedTask], goals: [goal] };
  const newest = { ...emptySnapshot(), taskGoalDeletions: { 'task:task-delete': 100, 'goal:goal-delete': 100 } };
  assert.equal(hasMeaningfulProductivityData(newest), true);
  for (const [local, remote] of [[newest, stale], [stale, newest]]) {
    const result = mergeProductivitySnapshots(local, remote);
    assert.deepEqual(result.tasks, [{ ...linkedTask, goalId: undefined }]);
    assert.deepEqual(result.goals, []);
    assert.deepEqual(result.taskGoalDeletions, newest.taskGoalDeletions);
  }
  assert.deepEqual(
    mergeTasksForHydration(JSON.stringify(stale.tasks), [], newest.taskGoalDeletions),
    [{ ...linkedTask, goalId: undefined }],
  );
});

test('deleted training days stay deleted when an older device syncs', () => {
  const deleted = { id: 'upper', title: 'Upper', weekIndex: 0, dayIndex: 0, prescriptions: [], createdAt: 10, updatedAt: 500 };
  const retained = { ...deleted, id: 'lower', title: 'Lower' };
  const completed = { id: 'log', sessionId: deleted.id, date: '2026-12-04', title: 'Upper', startedAt: 1, finishedAt: 2, sets: [] };
  const web = { ...emptySnapshot(), plannedSessionDeletions: { upper: 100 } };
  const phone = { ...emptySnapshot(), plannedSessions: [deleted, retained], workoutSessions: [completed] };
  assert.equal(hasMeaningfulProductivityData(web), true);
  assert.deepEqual(mergeProductivitySnapshots(web, phone).plannedSessions, [retained]);
  assert.deepEqual(mergeProductivitySnapshots(phone, web).workoutSessions, [completed]);
  const reapplied = { ...deleted, createdAt: 101, updatedAt: 101, title: 'New Upper' };
  assert.deepEqual(mergeProductivitySnapshots({ ...web, plannedSessions: [reapplied] }, phone).plannedSessions, [retained, reapplied]);
});

test('sync preserves macros locked on both devices and rejects a stale day target', () => {
  const first = { date: '2026-12-03', kcal: 2000, protein: 150, carbs: 215, fat: 60, goal: 'maintain' as const, updatedAt: 10 };
  const second = { ...first, date: '2026-12-04' };
  const settings = { tdeeOffset: 0, overrides: {} };
  const web = { ...emptySnapshot(), nutritionSettings: { ...settings, targetSnapshots: { [first.date]: first } } };
  const phone = { ...emptySnapshot(), nutritionSettings: { ...settings, targetSnapshots: {
    [first.date]: { ...first, kcal: 1700, updatedAt: 9 },
    [second.date]: second,
  } } };
  assert.deepEqual(mergeProductivitySnapshots(web, phone).nutritionSettings?.targetSnapshots, {
    [first.date]: first,
    [second.date]: second,
  });
});

test('mergeProductivitySnapshots preserves Web and iPhone items without overwriting', () => {
  const iphoneEmpty = emptySnapshot();
  const webFull = emptySnapshot();
  webFull.ctgProfile = {
    ...webFull.ctgProfile!,
    biometricsCompleted: true,
    heightCm: 176,
    trainingStartDate: '2026-10-01',
  };
  webFull.tasks = [
    {
      id: 't-web',
      title: 'Web Task',
      categoryId: 'work',
      status: 'todo',
      priority: 'medium',
      subtasks: [],
      createdAt: 1000,
    },
  ];

  const merged = mergeProductivitySnapshots(iphoneEmpty, webFull);
  assert.equal(merged.ctgProfile?.biometricsCompleted, true);
  assert.equal(merged.ctgProfile?.heightCm, 176);
  assert.equal(merged.ctgProfile?.trainingStartDate, '2026-10-01');
  assert.equal(merged.tasks.length, 1);
  assert.equal(merged.tasks[0].id, 't-web');
});

test('encodeSyncBundleToken and decodeSyncBundleToken roundtrip Unicode Vietnamese data', () => {
  const snap = emptySnapshot();
  snap.tasks = [
    {
      id: 't-vn',
      title: 'Tập ngực + Vai',
      categoryId: 'health',
      status: 'todo',
      priority: 'high',
      subtasks: [],
      createdAt: 1234,
    },
  ];
  const bundle = buildZenoxAccountSyncBundle({
    email: 'user@gmail.com',
    events: [makeEvent({ title: 'Lịch họp tiếng Việt' })],
    categories: [],
    weekStartsOnMonday: true,
    productivity: snap,
  });

  const token = encodeSyncBundleToken(bundle);
  assert.ok(token.startsWith('ZNXSYNC1:'));
  const decoded = decodeSyncBundleToken(token);
  assert.ok(decoded);
  assert.equal(decoded?.email, 'user@gmail.com');
  assert.equal(decoded?.events[0].title, 'Lịch họp tiếng Việt');
  assert.equal(decoded?.productivity.tasks[0].title, 'Tập ngực + Vai');
  assert.ok(formatCloudSyncErrorMessage(new Error('Permission denied on the service.')).includes('403'));
});

test('a moved or resized task survives reload and Web/iPhone reconciliation by task revision', () => {
  const web = emptySnapshot();
  web.tasks = [{
    id: 't-shared',
    title: 'Study',
    categoryId: 'work',
    status: 'todo',
    priority: 'medium',
    subtasks: [],
    createdAt: 1000,
    dueDate: '2026-11-29',
    startTime: '21:00',
    endTime: '22:00',
  }];
  const task = web.tasks[0];
  const range = moveTaskTimeRange(task.startTime!, task.endTime!, 3 * 56);
  const iphone = emptySnapshot();
  iphone.tasks = [{
    ...task,
    dueDate: '2026-11-30',
    startTime: range.startTime,
    endTime: range.endTime,
    updatedAt: 2000,
  }];
  const storedTasks = JSON.stringify(iphone.tasks);
  const afterSignIn = mergeTasksForHydration(storedTasks, web.tasks);
  assert.deepEqual(afterSignIn, iphone.tasks);
  assert.deepEqual(mergeTasksForHydration('{', web.tasks), web.tasks);

  const merged = mergeProductivitySnapshots(web, { ...iphone, tasks: afterSignIn });
  const [movedEvent] = buildTaskEvents(merged.tasks, new Map());
  assert.equal(movedEvent.startDate, '2026-11-30');
  assert.equal(movedEvent.startTime, '22:59');
  assert.equal(movedEvent.endTime, '23:59');
  assert.equal(isSyncableCalendarEvent(movedEvent), false);

  const resized = { ...merged, tasks: [{ ...merged.tasks[0], endTime: '23:44', updatedAt: 3000 }] };
  const [resizedEvent] = buildTaskEvents(mergeProductivitySnapshots(iphone, resized).tasks, new Map());
  assert.equal(resizedEvent.endTime, '23:44');
  const sameSlot = makeEvent({ ...resizedEvent, id: 'gcal-study', type: 'event' });
  const separateTask = { ...resizedEvent, id: 'task-t-other' };
  assert.deepEqual(
    deduplicateEvents([sameSlot, resizedEvent, separateTask, resizedEvent]).map((event) => event.id),
    ['gcal-study', 'task-t-shared', 'task-t-other']
  );
});

test('snapshot comparison ignores Firestore object field order and keeps task timing edits', () => {
  const first = { tasks: [{ id: 't', startTime: '10:00', endTime: '11:00' }], updatedAt: undefined };
  const reordered = { tasks: [{ endTime: '11:00', startTime: '10:00', id: 't' }] };
  assert.equal(serializeProductivitySnapshot(first), serializeProductivitySnapshot(reordered));
  reordered.tasks[0].endTime = '11:30';
  assert.notEqual(serializeProductivitySnapshot(first), serializeProductivitySnapshot(reordered));
});

test('mergeCloudAndLocalEvents keeps unconfirmed uploads out of confirmedCloudIds so failed uploads never wipe locals', () => {
  const localEv = makeEvent({ id: 'usr-local-1', title: 'Local Important Event', updatedAt: 5000 });
  const firstSync = mergeCloudAndLocalEvents({
    remoteEvents: [],
    localEvents: [localEv],
    knownCloudIds: [],
  });
  assert.deepEqual(firstSync.confirmedCloudIds, []);
  assert.deepEqual(firstSync.eventsToUpload.map((e) => e.id), ['usr-local-1']);

  // Simulate upload failure: caller only persists `confirmedCloudIds` ([]), so next empty remote
  // snapshot must still preserve `localEv`.
  const secondSync = mergeCloudAndLocalEvents({
    remoteEvents: [],
    localEvents: [localEv],
    knownCloudIds: firstSync.confirmedCloudIds,
  });
  assert.deepEqual(secondSync.mergedEvents.map((e) => e.id), ['usr-local-1']);
});

test('encodeFirestoreFields and decodeFirestoreFields roundtrip nested Vietnamese snapshots', () => {
  const sample = {
    updatedAt: 1795948505615,
    data: {
      tasks: [{ id: 't-1', title: 'Họp dự án ZENOX', done: false }],
      budget: { monthlyLimit: 5000000, ratio: 0.75, emptyVal: null },
    },
  };
  const encoded = encodeFirestoreFields(sample);
  const decoded = decodeFirestoreFields(encoded) as typeof sample;
  assert.equal(decoded.updatedAt, 1795948505615);
  assert.equal(decoded.data.tasks[0].title, 'Họp dự án ZENOX');
  assert.equal(decoded.data.tasks[0].done, false);
  assert.equal(decoded.data.budget.monthlyLimit, 5000000);
  assert.equal(decoded.data.budget.ratio, 0.75);
  assert.equal(decoded.data.budget.emptyVal, null);
});

test('mergeProductivitySnapshots preserves edited workouts, history tombstones, and daily macro snapshots', () => {
  const staleWorkout = { id: 'ws-1', date: '2026-12-06', title: 'Upper', startedAt: 100, finishedAt: 120, sets: [] };
  const editedWorkout = { ...staleWorkout, title: 'Upper (Edited)', updatedAt: 500 };
  const deletedWorkout = { id: 'ws-del', date: '2026-12-05', title: 'Deleted', startedAt: 100, finishedAt: 120, sets: [] };

  const localSnap: ProductivitySnapshotData = {
    tasks: [],
    goals: [],
    sessions: [],
    transactions: [],
    budget: DEFAULT_BUDGET,
    healthLogs: [],
    workouts: [],
    wellness: [],
    healthProfile: DEFAULT_HEALTH_PROFILE,
    workoutSessions: [editedWorkout],
    fitnessHistoryDeletions: { 'workout:ws-del': 300 },
    nutritionSettings: {
      overrides: {},
      tdeeOffset: 0,
      targetSnapshots: {
        '2026-12-06': { date: '2026-12-06', kcal: 1900, protein: 145, carbs: 220, fat: 45, goal: 'cut', updatedAt: 400 },
      },
    },
  };

  const remoteSnap: Partial<ProductivitySnapshotData> = {
    workoutSessions: [staleWorkout, deletedWorkout],
    nutritionSettings: {
      overrides: {},
      tdeeOffset: 0,
      targetSnapshots: {
        '2026-12-05': { date: '2026-12-05', kcal: 1850, protein: 145, carbs: 210, fat: 42, goal: 'cut', updatedAt: 200 },
        '2026-12-06': { date: '2026-12-06', kcal: 2100, protein: 140, carbs: 250, fat: 60, goal: 'cut', updatedAt: 100 },
      },
    },
  };

  const merged = mergeProductivitySnapshots(localSnap, remoteSnap);
  assert.deepEqual(merged.workoutSessions?.map((w) => w.id), ['ws-1']);
  assert.equal(merged.workoutSessions?.[0].title, 'Upper (Edited)');
  assert.equal(merged.nutritionSettings?.targetSnapshots?.['2026-12-05']?.kcal, 1850);
  assert.equal(merged.nutritionSettings?.targetSnapshots?.['2026-12-06']?.kcal, 1900);
});
