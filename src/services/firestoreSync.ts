import {
  getFirestore,
  initializeFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import { auth } from './auth';
import { CalendarCategory, CalendarEvent } from '../types/calendar';
import { isDemoEventId } from '../utils/calendarUtils';

let cachedDb: ReturnType<typeof getFirestore> | null = null;
function getDb() {
  if (!cachedDb) {
    const isNative =
      typeof window !== 'undefined' &&
      Boolean(
        (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() ||
          window.location.protocol === 'capacitor:'
      );
    if (isNative) {
      try {
        cachedDb = initializeFirestore(auth.app, {
          experimentalAutoDetectLongPolling: true,
        });
      } catch {
        cachedDb = getFirestore(auth.app);
      }
    } else {
      cachedDb = getFirestore(auth.app);
    }
  }
  return cachedDb;
}

export function isSyncableCalendarEvent(event: CalendarEvent): boolean {
  if (!event?.id) return false;
  if (isDemoEventId(event.id)) return false;
  if (
    event.id.startsWith('task-') ||
    event.id.startsWith('wo-ev-') ||
    event.id.startsWith('plan-ev-')
  ) {
    return false;
  }
  return true;
}

/**
 * Pure two-way reconciliation between remote Firestore events and local events.
 * - Updates existing events when remote has a strictly newer `updatedAt`.
 * - Removes events that were previously known from Cloud (`knownCloudIds`) or have a
 *   `googleEventId` once they disappear from Firestore (deleted on another device).
 * - Preserves brand-new offline local events (not yet uploaded) and returns them in `eventsToUpload`.
 */
export function mergeCloudAndLocalEvents(params: {
  remoteEvents: CalendarEvent[];
  localEvents: CalendarEvent[];
  knownCloudIds?: Iterable<string>;
  pendingDeletedIds?: Iterable<string>;
}): {
  mergedEvents: CalendarEvent[];
  eventsToUpload: CalendarEvent[];
  nextKnownCloudIds: string[];
} {
  const knownSet = new Set(params.knownCloudIds || []);
  const pendingDeletedSet = new Set(params.pendingDeletedIds || []);
  const remoteMap = new Map<string, CalendarEvent>();

  for (const ev of params.remoteEvents) {
    if (!ev?.id || pendingDeletedSet.has(ev.id)) continue;
    remoteMap.set(ev.id, ev);
  }

  const mergedEvents: CalendarEvent[] = [];
  const eventsToUpload: CalendarEvent[] = [];
  const seenIds = new Set<string>();

  for (const local of params.localEvents) {
    if (!local?.id || pendingDeletedSet.has(local.id)) continue;
    seenIds.add(local.id);

    const remote = remoteMap.get(local.id);
    if (remote) {
      remoteMap.delete(local.id);
      const useRemote = (remote.updatedAt || 0) >= (local.updatedAt || 0);
      mergedEvents.push(useRemote ? remote : local);
      if (!useRemote && isSyncableCalendarEvent(local)) {
        eventsToUpload.push(local);
      }
      continue;
    }

    // Missing from Firestore: if this event previously lived on Cloud, another device deleted it.
    if (knownSet.has(local.id)) {
      continue;
    }

    mergedEvents.push(local);
    if (isSyncableCalendarEvent(local)) {
      eventsToUpload.push(local);
    }
  }

  for (const remote of remoteMap.values()) {
    if (!seenIds.has(remote.id)) {
      mergedEvents.push(remote);
    }
  }

  const nextKnownCloudIds = params.remoteEvents.map((e) => e.id).filter(Boolean);
  for (const up of eventsToUpload) {
    if (!nextKnownCloudIds.includes(up.id)) nextKnownCloudIds.push(up.id);
  }

  return { mergedEvents, eventsToUpload, nextKnownCloudIds };
}

/**
 * Sets up a real-time listener for the authenticated user's calendar events.
 */
export function subscribeUserEvents(
  userId: string,
  onSync: (events: CalendarEvent[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const eventsCol = collection(getDb(), 'users', userId, 'events');

  return onSnapshot(
    eventsCol,
    (snapshot) => {
      const remoteEvents: CalendarEvent[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as CalendarEvent;
        remoteEvents.push({ ...data, id: docSnap.id });
      });
      onSync(remoteEvents);
    },
    (err) => {
      console.warn('Firestore sync snapshot error:', err);
      if (onError) onError(err);
    }
  );
}

/**
 * Saves or updates a single event to Firestore.
 */
export async function saveEventToFirestore(
  userId: string,
  event: CalendarEvent
): Promise<void> {
  if (!isSyncableCalendarEvent(event)) return;
  const eventRef = doc(getDb(), 'users', userId, 'events', event.id);
  const sanitized = JSON.parse(
    JSON.stringify({ ...event, updatedAt: event.updatedAt || Date.now() })
  ) as Record<string, unknown>;
  await setDoc(eventRef, sanitized, { merge: true });
}

/**
 * Deletes an event from Firestore.
 */
export async function deleteEventFromFirestore(
  userId: string,
  eventId: string
): Promise<void> {
  const eventRef = doc(getDb(), 'users', userId, 'events', eventId);
  await deleteDoc(eventRef);
}

/**
 * Uploads a batch of events to Firestore (initial full sync / offline backfill).
 */
export async function batchUploadEvents(
  userId: string,
  events: CalendarEvent[]
): Promise<number> {
  const syncable = events.filter(isSyncableCalendarEvent);
  if (syncable.length === 0) return 0;

  let count = 0;
  // Firestore writeBatch limit is 500 writes per batch.
  for (let i = 0; i < syncable.length; i += 400) {
    const chunk = syncable.slice(i, i + 400);
    const batch = writeBatch(getDb());
    for (const ev of chunk) {
      const eventRef = doc(getDb(), 'users', userId, 'events', ev.id);
      const sanitized = JSON.parse(
        JSON.stringify({ ...ev, updatedAt: ev.updatedAt || Date.now() })
      ) as Record<string, unknown>;
      batch.set(eventRef, sanitized, { merge: true });
      count++;
    }
    await batch.commit();
  }

  return count;
}

export interface RemoteProductivityDoc {
  data: Record<string, unknown>;
  updatedAt: number;
}

/**
 * Subscribe to the user's cross-device productivity & fitness snapshot in Firestore.
 */
export function subscribeProductivitySnapshot(
  userId: string,
  onSync: (docData: RemoteProductivityDoc | null) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const snapRef = doc(getDb(), 'users', userId, 'productivity', 'snapshot');
  return onSnapshot(
    snapRef,
    (snap) => {
      if (!snap.exists()) {
        onSync(null);
        return;
      }
      const raw = snap.data() as { data?: Record<string, unknown>; updatedAt?: number };
      if (raw?.data && typeof raw.updatedAt === 'number') {
        onSync({ data: raw.data, updatedAt: raw.updatedAt });
      } else {
        onSync(null);
      }
    },
    (err) => {
      console.warn('Firestore productivity snapshot error:', err);
      if (onError) onError(err);
    }
  );
}

/**
 * Persist the user's productivity & fitness snapshot to Firestore for Web <-> iPhone sync.
 */
export async function saveProductivitySnapshot(
  userId: string,
  snapshot: unknown,
  updatedAt: number = Date.now()
): Promise<void> {
  const sanitized = JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>;
  const snapRef = doc(getDb(), 'users', userId, 'productivity', 'snapshot');
  await setDoc(snapRef, { data: sanitized, updatedAt }, { merge: true });
}

export interface WorkspacePreferencesDoc {
  categories?: CalendarCategory[];
  weekStartsOnMonday?: boolean;
  updatedAt: number;
}

export function subscribeWorkspacePreferences(
  userId: string,
  onSync: (prefs: WorkspacePreferencesDoc | null) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const prefRef = doc(getDb(), 'users', userId, 'preferences', 'workspace');
  return onSnapshot(
    prefRef,
    (snap) => {
      if (!snap.exists()) {
        onSync(null);
        return;
      }
      const raw = snap.data() as WorkspacePreferencesDoc;
      if (raw && typeof raw.updatedAt === 'number') {
        onSync(raw);
      } else {
        onSync(null);
      }
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function saveWorkspacePreferences(
  userId: string,
  prefs: Omit<WorkspacePreferencesDoc, 'updatedAt'>,
  updatedAt: number = Date.now()
): Promise<void> {
  const sanitized = JSON.parse(JSON.stringify({ ...prefs, updatedAt })) as Record<string, unknown>;
  const prefRef = doc(getDb(), 'users', userId, 'preferences', 'workspace');
  await setDoc(prefRef, sanitized, { merge: true });
}

/**
 * One-shot hydration used right after Login / Register before rendering Workspace or onboarding gates
 * so iPhone App immediately inherits existing Web biometrics, tasks, roadmaps, and calendar events.
 */
export async function hydrateAccountSnapshotFromFirestore(userId: string): Promise<{
  productivity: RemoteProductivityDoc | null;
  preferences: WorkspacePreferencesDoc | null;
  events: CalendarEvent[];
}> {
  const db = getDb();
  const [prodSnap, prefSnap, eventsSnap] = await Promise.all([
    getDoc(doc(db, 'users', userId, 'productivity', 'snapshot')),
    getDoc(doc(db, 'users', userId, 'preferences', 'workspace')),
    getDocs(collection(db, 'users', userId, 'events')),
  ]);

  let productivity: RemoteProductivityDoc | null = null;
  if (prodSnap.exists()) {
    const raw = prodSnap.data() as { data?: Record<string, unknown>; updatedAt?: number };
    if (raw?.data && typeof raw.updatedAt === 'number') {
      productivity = { data: raw.data, updatedAt: raw.updatedAt };
    }
  }

  let preferences: WorkspacePreferencesDoc | null = null;
  if (prefSnap.exists()) {
    const raw = prefSnap.data() as WorkspacePreferencesDoc;
    if (raw && typeof raw.updatedAt === 'number') {
      preferences = raw;
    }
  }

  const events: CalendarEvent[] = [];
  eventsSnap.forEach((d) => {
    events.push({ ...(d.data() as CalendarEvent), id: d.id });
  });

  return { productivity, preferences, events };
}

/**
 * Hydrate an account's localStorage namespace directly from Firestore right after login/signup
 * on a new device so onboarding/dashboard reads Web-synced data immediately.
 */
export async function hydrateLocalAccountFromFirestore(
  firebaseUid: string,
  targetUid: string
): Promise<{
  hydratedProductivity: boolean;
  hydratedEvents: number;
  hasBiometrics: boolean;
}> {
  const { accountStorage } = await import('./accountStorage');
  const remote = await hydrateAccountSnapshotFromFirestore(firebaseUid);
  let hydratedProductivity = false;
  let hydratedEvents = 0;
  let hasBiometrics = false;

  if (remote.productivity?.data) {
    const localTs = Number(accountStorage.getItem('gcal_prod_cloud_ts', targetUid) || '0');
    if (remote.productivity.updatedAt > localTs) {
      const d = remote.productivity.data as Record<string, unknown>;
      const mapping: Array<[string, string]> = [
        ['tasks', 'gcal_prod_tasks'],
        ['goals', 'gcal_prod_goals'],
        ['sessions', 'gcal_prod_focus_sessions'],
        ['transactions', 'gcal_prod_transactions'],
        ['budget', 'gcal_prod_budget'],
        ['healthLogs', 'gcal_prod_health_logs'],
        ['workouts', 'gcal_prod_workouts'],
        ['wellness', 'gcal_prod_wellness'],
        ['healthProfile', 'gcal_prod_health_profile'],
        ['habits', 'gcal_prod_habits'],
        ['ctgProfile', 'gcal_ctg_profile'],
        ['bodyPoints', 'gcal_ctg_body_points'],
        ['plannedSessions', 'gcal_ctg_planned_sessions'],
        ['workoutSessions', 'gcal_ctg_workout_sessions'],
        ['sportSessions', 'gcal_ctg_sports'],
        ['meals', 'gcal_ctg_meals'],
        ['nutritionSettings', 'gcal_ctg_nutrition_settings'],
        ['weeklyCheckins', 'gcal_ctg_weekly_checkins'],
        ['savedRoadmaps', 'gcal_prod_saved_roadmaps'],
        ['customExercises', 'gcal_prod_custom_exercises'],
        ['ctgPeriodizedRoadmap', 'gcal_ctg_periodized_roadmap'],
        ['savedCtgRoadmaps', 'gcal_ctg_saved_roadmaps'],
      ];
      for (const [snapKey, storageKey] of mapping) {
        if (d[snapKey] !== undefined) {
          accountStorage.setItem(storageKey, JSON.stringify(d[snapKey]), targetUid);
        }
      }
      accountStorage.setItem('gcal_prod_cloud_ts', String(remote.productivity.updatedAt), targetUid);
      hydratedProductivity = true;

      const ctgProfile = d.ctgProfile as { biometricsCompleted?: boolean; heightCm?: number } | undefined;
      const bodyPoints = d.bodyPoints as unknown[] | undefined;
      if (
        (ctgProfile?.biometricsCompleted === true && Number(ctgProfile?.heightCm) > 0) ||
        (Array.isArray(bodyPoints) && bodyPoints.length > 0)
      ) {
        hasBiometrics = true;
      }
    }
  }

  if (remote.preferences) {
    const localPrefTs = Number(accountStorage.getItem('gcal_pref_cloud_ts', targetUid) || '0');
    if (remote.preferences.updatedAt > localPrefTs) {
      if (Array.isArray(remote.preferences.categories)) {
        accountStorage.setItem(
          'gcal_categories',
          JSON.stringify(remote.preferences.categories),
          targetUid
        );
      }
      if (typeof remote.preferences.weekStartsOnMonday === 'boolean') {
        accountStorage.setItem(
          'gcal_week_starts_monday',
          JSON.stringify(remote.preferences.weekStartsOnMonday),
          targetUid
        );
      }
      accountStorage.setItem('gcal_pref_cloud_ts', String(remote.preferences.updatedAt), targetUid);
    }
  }

  if (remote.events.length > 0) {
    let localEvents: CalendarEvent[] = [];
    let knownCloudIds: string[] = [];
    try {
      const rawEv = accountStorage.getItem('gcal_events', targetUid);
      if (rawEv) localEvents = JSON.parse(rawEv);
      const rawKnown = accountStorage.getItem('gcal_cloud_event_ids', targetUid);
      if (rawKnown) knownCloudIds = JSON.parse(rawKnown);
    } catch {}

    const reconciled = mergeCloudAndLocalEvents({
      remoteEvents: remote.events,
      localEvents,
      knownCloudIds,
    });
    accountStorage.setItem('gcal_events', JSON.stringify(reconciled.mergedEvents), targetUid);
    accountStorage.setItem(
      'gcal_cloud_event_ids',
      JSON.stringify(reconciled.nextKnownCloudIds),
      targetUid
    );
    hydratedEvents = remote.events.length;
  }

  return { hydratedProductivity, hydratedEvents, hasBiometrics };
}
