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
import { auth, getActiveFirebaseProjectInfo } from './auth';
import {
  deleteRestDoc,
  hydrateAccountSnapshotViaRest,
  setRestDoc,
} from './firestoreRest';
import { CalendarCategory, CalendarEvent } from '../types/calendar';
import { isDemoEventId } from '../utils/calendarUtils';
import type { CompetitionMilestone } from '../types/productivity';
import type { ProductivitySnapshotData } from '../utils/productivityBackup';
import { mergeWorkoutPlanDeletions, mergeWorkoutPlans, WORKOUT_PLAN_DELETIONS_KEY } from '../utils/workoutPlanSync';
import { mergeDailyTargetSnapshots, mergeDayTypeTargets } from '../utils/dailyMacroTargets';
import { buildSnapshotDocuments, readSnapshotDocument } from './productivitySnapshotStorage';
import { FITNESS_HISTORY_DELETIONS_KEY, mergeFitnessHistory } from '../utils/fitnessHistorySync';
import { mergeActiveRoadmapRevision } from '../utils/roadmapVersion';
import { cleanTaskGoalSnapshot, filterGoals, filterTasks, mergeTaskGoalDeletions, TASK_GOAL_DELETIONS_KEY } from '../utils/taskGoalSync';

function isNativeCapacitor(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() ||
        window.location.protocol === 'capacitor:'
    )
  );
}

async function getRestAuthContext(): Promise<{ projectId: string; idToken: string } | null> {
  const current = auth.currentUser;
  if (!current) return null;
  try {
    const idToken = await current.getIdToken();
    if (!idToken) return null;
    const { projectId } = getActiveFirebaseProjectInfo();
    return { projectId, idToken };
  } catch {
    return null;
  }
}

let cachedDb: ReturnType<typeof getFirestore> | null = null;
function getDb() {
  if (!cachedDb) {
    if (isNativeCapacitor()) {
      try {
        cachedDb = initializeFirestore(auth.app, {
          experimentalForceLongPolling: true,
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
  confirmedCloudIds: string[];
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

  const confirmedCloudIds = params.remoteEvents.map((e) => e.id).filter(Boolean);
  const nextKnownCloudIds = [...confirmedCloudIds];
  for (const up of eventsToUpload) {
    if (!nextKnownCloudIds.includes(up.id)) nextKnownCloudIds.push(up.id);
  }

  return { mergedEvents, eventsToUpload, nextKnownCloudIds, confirmedCloudIds };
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
  const sanitized = JSON.parse(
    JSON.stringify({ ...event, updatedAt: event.updatedAt || Date.now() })
  ) as Record<string, unknown>;
  if (isNativeCapacitor()) {
    const ctx = await getRestAuthContext();
    if (ctx) {
      await setRestDoc(ctx.projectId, ctx.idToken, ['users', userId, 'events', event.id], sanitized);
      return;
    }
  }
  try {
    const eventRef = doc(getDb(), 'users', userId, 'events', event.id);
    await setDoc(eventRef, sanitized, { merge: true });
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code.includes('unavailable') || String(err?.message || '').toLowerCase().includes('offline')) {
      const ctx = await getRestAuthContext();
      if (ctx) {
        await setRestDoc(ctx.projectId, ctx.idToken, ['users', userId, 'events', event.id], sanitized);
        return;
      }
    }
    throw err;
  }
}

/**
 * Deletes an event from Firestore.
 */
export async function deleteEventFromFirestore(
  userId: string,
  eventId: string
): Promise<void> {
  if (isNativeCapacitor()) {
    const ctx = await getRestAuthContext();
    if (ctx) {
      await deleteRestDoc(ctx.projectId, ctx.idToken, ['users', userId, 'events', eventId]);
      return;
    }
  }
  try {
    const eventRef = doc(getDb(), 'users', userId, 'events', eventId);
    await deleteDoc(eventRef);
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code.includes('unavailable') || String(err?.message || '').toLowerCase().includes('offline')) {
      const ctx = await getRestAuthContext();
      if (ctx) {
        await deleteRestDoc(ctx.projectId, ctx.idToken, ['users', userId, 'events', eventId]);
        return;
      }
    }
    throw err;
  }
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

  if (isNativeCapacitor()) {
    const ctx = await getRestAuthContext();
    if (ctx) {
      for (const ev of syncable) {
        const sanitized = JSON.parse(
          JSON.stringify({ ...ev, updatedAt: ev.updatedAt || Date.now() })
        ) as Record<string, unknown>;
        await setRestDoc(ctx.projectId, ctx.idToken, ['users', userId, 'events', ev.id], sanitized);
      }
      return syncable.length;
    }
  }

  let count = 0;
  try {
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
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code.includes('unavailable') || String(err?.message || '').toLowerCase().includes('offline')) {
      const ctx = await getRestAuthContext();
      if (ctx) {
        for (const ev of syncable) {
          const sanitized = JSON.parse(
            JSON.stringify({ ...ev, updatedAt: ev.updatedAt || Date.now() })
          ) as Record<string, unknown>;
          await setRestDoc(ctx.projectId, ctx.idToken, ['users', userId, 'events', ev.id], sanitized);
        }
        return syncable.length;
      }
    }
    throw err;
  }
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
  const db = getDb();
  const path = ['users', userId, 'productivity'] as const;
  const snapRef = doc(db, ...path, 'snapshot');
  let revision = 0;
  const stop = onSnapshot(
    snapRef,
    { includeMetadataChanges: true },
    (snap) => {
      if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
      const current = ++revision;
      void readSnapshotDocument(snap.data(), async (id) => (await getDoc(doc(db, ...path, id))).data())
        .then((data) => { if (current === revision) onSync(data); })
        .catch((err: Error) => { if (current === revision) onError?.(err); });
    },
    (err) => {
      console.warn('Firestore productivity snapshot error:', err);
      if (onError) onError(err);
    }
  );
  return () => { revision++; stop(); };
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
  const { root, chunks } = await buildSnapshotDocuments(sanitized, updatedAt);
  const path = ['users', userId, 'productivity'] as const;
  const saveViaRest = async (ctx: NonNullable<Awaited<ReturnType<typeof getRestAuthContext>>>) => {
    const entries = [...chunks];
    for (let index = 0; index < entries.length; index += 8) {
      await Promise.all(entries.slice(index, index + 8).map(([id, chunk]) =>
        setRestDoc(ctx.projectId, ctx.idToken, [...path, id], chunk)));
    }
    await setRestDoc(ctx.projectId, ctx.idToken, [...path, 'snapshot'], { ...root });
  };
  if (isNativeCapacitor()) {
    const ctx = await getRestAuthContext();
    if (ctx) {
      await saveViaRest(ctx);
      return;
    }
  }
  try {
    const db = getDb();
    const entries = [...chunks];
    for (let index = 0; index < entries.length; index += 8) {
      const batch = writeBatch(db);
      for (const [id, chunk] of entries.slice(index, index + 8)) batch.set(doc(db, ...path, id), chunk);
      await batch.commit();
    }
    await setDoc(doc(db, ...path, 'snapshot'), { ...root });
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code.includes('unavailable') || String(err?.message || '').toLowerCase().includes('offline')) {
      const ctx = await getRestAuthContext();
      if (ctx) {
        await saveViaRest(ctx);
        return;
      }
    }
    throw err;
  }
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
  if (isNativeCapacitor()) {
    const ctx = await getRestAuthContext();
    if (ctx) {
      await setRestDoc(ctx.projectId, ctx.idToken, ['users', userId, 'preferences', 'workspace'], sanitized);
      return;
    }
  }
  try {
    const prefRef = doc(getDb(), 'users', userId, 'preferences', 'workspace');
    await setDoc(prefRef, sanitized, { merge: true });
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code.includes('unavailable') || String(err?.message || '').toLowerCase().includes('offline')) {
      const ctx = await getRestAuthContext();
      if (ctx) {
        await setRestDoc(ctx.projectId, ctx.idToken, ['users', userId, 'preferences', 'workspace'], sanitized);
        return;
      }
    }
    throw err;
  }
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
  if (isNativeCapacitor()) {
    const ctx = await getRestAuthContext();
    if (ctx) {
      return hydrateAccountSnapshotViaRest(ctx.projectId, ctx.idToken, userId);
    }
  }

  try {
    const db = getDb();
    const [prodSnap, prefSnap, eventsSnap] = await Promise.race([
      Promise.all([
        getDoc(doc(db, 'users', userId, 'productivity', 'snapshot')),
        getDoc(doc(db, 'users', userId, 'preferences', 'workspace')),
        getDocs(collection(db, 'users', userId, 'events')),
      ]),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(Object.assign(new Error('offline timeout'), { code: 'unavailable' })), 7000)
      ),
    ]);

    const productivity = await readSnapshotDocument(prodSnap.data(), async (id) =>
      (await getDoc(doc(db, 'users', userId, 'productivity', id))).data());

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
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code.includes('unavailable') || String(err?.message || '').toLowerCase().includes('offline')) {
      const ctx = await getRestAuthContext();
      if (ctx) {
        return hydrateAccountSnapshotViaRest(ctx.projectId, ctx.idToken, userId);
      }
    }
    throw err;
  }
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
        ['sessions', 'gcal_prod_focus_sessions'],
        ['transactions', 'gcal_prod_transactions'],
        ['budget', 'gcal_prod_budget'],
        ['healthLogs', 'gcal_prod_health_logs'],
        ['workouts', 'gcal_prod_workouts'],
        ['wellness', 'gcal_prod_wellness'],
        ['healthProfile', 'gcal_prod_health_profile'],
        ['habits', 'gcal_prod_habits'],
        ['sportSessions', 'gcal_ctg_sports'],
        ['weeklyCheckins', 'gcal_ctg_weekly_checkins'],
        ['savedRoadmaps', 'gcal_prod_saved_roadmaps'],
        ['customExercises', 'gcal_prod_custom_exercises'],
      ];
      for (const [snapKey, storageKey] of mapping) {
        if (d[snapKey] !== undefined) {
          accountStorage.setItem(storageKey, JSON.stringify(d[snapKey]), targetUid);
        }
      }
      const readStored = <T,>(key: string, fallback: T): T => {
        try {
          const stored = accountStorage.getItem(key, targetUid);
          return stored ? JSON.parse(stored) as T : fallback;
        } catch {
          return fallback;
        }
      };
      const incoming = d as Partial<ProductivitySnapshotData>;
      const taskGoalDeletions = mergeTaskGoalDeletions(
        readStored<Record<string, number>>(TASK_GOAL_DELETIONS_KEY, {}), incoming.taskGoalDeletions);
      accountStorage.setItem(TASK_GOAL_DELETIONS_KEY, JSON.stringify(taskGoalDeletions), targetUid);
      const taskKey = 'gcal_prod_tasks';
      const goalKey = 'gcal_prod_goals';
      accountStorage.setItem(taskKey, JSON.stringify(mergeTasksForHydration(
        accountStorage.getItem(taskKey, targetUid), Array.isArray(incoming.tasks) ? incoming.tasks : [], taskGoalDeletions,
      )), targetUid);
      const localGoals = readStored<ProductivitySnapshotData['goals']>(goalKey, []);
      accountStorage.setItem(goalKey, JSON.stringify(filterGoals(mergeArrayByKey(
        Array.isArray(localGoals) ? localGoals : [], Array.isArray(incoming.goals) ? incoming.goals : [], 'id',
      ), taskGoalDeletions)), targetUid);
      const historyDeletions = mergeWorkoutPlanDeletions(
        readStored<Record<string, number>>(FITNESS_HISTORY_DELETIONS_KEY, {}), incoming.fitnessHistoryDeletions);
      accountStorage.setItem(FITNESS_HISTORY_DELETIONS_KEY, JSON.stringify(historyDeletions), targetUid);
      const workoutKey = 'gcal_ctg_workout_sessions';
      const mealKey = 'gcal_ctg_meals';
      const bodyKey = 'gcal_ctg_body_points';
      const localWorkouts = readStored<ProductivitySnapshotData['workoutSessions']>(workoutKey, []);
      const localMeals = readStored<ProductivitySnapshotData['meals']>(mealKey, []);
      const localBodyPoints = readStored<ProductivitySnapshotData['bodyPoints']>(bodyKey, []);
      if (incoming.workoutSessions || localWorkouts?.length) accountStorage.setItem(workoutKey,
        JSON.stringify(mergeFitnessHistory(localWorkouts, incoming.workoutSessions, historyDeletions, 'workout')), targetUid);
      if (incoming.meals || localMeals?.length) accountStorage.setItem(mealKey,
        JSON.stringify(mergeFitnessHistory(localMeals, incoming.meals, historyDeletions, 'meal')), targetUid);
      if (incoming.bodyPoints || localBodyPoints?.length) accountStorage.setItem(bodyKey,
        JSON.stringify(mergeFitnessHistory(localBodyPoints, incoming.bodyPoints, historyDeletions, 'body')), targetUid);
      if (incoming.ctgProfile) {
        const profileKey = 'gcal_ctg_profile';
        const localProfile = readStored<ProductivitySnapshotData['ctgProfile']>(profileKey, undefined);
        accountStorage.setItem(profileKey, JSON.stringify({
          ...incoming.ctgProfile,
          competition: latestCompetitionMilestone(localProfile?.competition, incoming.ctgProfile.competition),
        }), targetUid);
      }
      if (incoming.nutritionSettings) {
        const settingsKey = 'gcal_ctg_nutrition_settings';
        const local = readStored<ProductivitySnapshotData['nutritionSettings']>(settingsKey, undefined);
        accountStorage.setItem(settingsKey, JSON.stringify(mergeNutritionHistory(local, incoming.nutritionSettings)), targetUid);
      }
      const planKey = 'gcal_ctg_planned_sessions';
      const deletions = mergeWorkoutPlanDeletions(
        readStored<Record<string, number>>(WORKOUT_PLAN_DELETIONS_KEY, {}),
        incoming.plannedSessionDeletions,
      );
      if (Array.isArray(incoming.plannedSessions) || Object.keys(deletions).length > 0) {
        const localPlans = readStored<ProductivitySnapshotData['plannedSessions']>(planKey, []);
        const plans = mergeWorkoutPlans(
          Array.isArray(localPlans) ? localPlans : [],
          Array.isArray(incoming.plannedSessions) ? incoming.plannedSessions : [],
          deletions,
        );
        accountStorage.setItem(WORKOUT_PLAN_DELETIONS_KEY, JSON.stringify(deletions), targetUid);
        accountStorage.setItem(planKey, JSON.stringify(plans), targetUid);
      }
      if (incoming.ctgPeriodizedRoadmap !== undefined) {
        const roadmapKey = 'gcal_ctg_periodized_roadmap';
        const localRoadmap = readStored<ProductivitySnapshotData['ctgPeriodizedRoadmap']>(roadmapKey, null);
        const otherRoadmap = incoming.ctgPeriodizedRoadmap;
        const active = localRoadmap && otherRoadmap?.id === localRoadmap.id
          ? mergeActiveRoadmapRevision(localRoadmap, otherRoadmap) : otherRoadmap;
        accountStorage.setItem(roadmapKey, JSON.stringify(active), targetUid);
      }
      if (Array.isArray(incoming.savedCtgRoadmaps)) {
        const libraryKey = 'gcal_ctg_saved_roadmaps';
        const localLibrary = readStored<ProductivitySnapshotData['savedCtgRoadmaps']>(libraryKey, []);
        accountStorage.setItem(libraryKey, JSON.stringify(mergeArrayByKey(localLibrary, incoming.savedCtgRoadmaps, 'id')), targetUid);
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

  if ((hydratedProductivity || hydratedEvents > 0) && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('zenox-storage-hydrated', { detail: { uid: targetUid } }));
  }

  return { hydratedProductivity, hydratedEvents, hasBiometrics };
}

/**
 * Determine whether a productivity snapshot contains genuine user data
 * so an uninitialized device (e.g. fresh iPhone login) never uploads an empty snapshot
 * to overwrite existing Web data.
 */
export function hasMeaningfulProductivityData(
  snap: Partial<ProductivitySnapshotData> | null | undefined
): boolean {
  if (!snap) return false;
  if (Object.keys(snap.taskGoalDeletions ?? {}).length) return true;
  if (Object.keys(snap.fitnessHistoryDeletions ?? {}).length > 0) return true;
  if (Object.keys(snap.plannedSessionDeletions ?? {}).length > 0) return true;
  if (Object.keys(snap.nutritionSettings?.targetSnapshots ?? {}).length > 0) return true;
  if (Object.keys(snap.nutritionSettings?.dayTypeTargets ?? {}).length > 0) return true;
  const listFields: (keyof ProductivitySnapshotData)[] = [
    'tasks',
    'goals',
    'sessions',
    'transactions',
    'healthLogs',
    'workouts',
    'wellness',
    'habits',
    'bodyPoints',
    'plannedSessions',
    'workoutSessions',
    'sportSessions',
    'meals',
    'weeklyCheckins',
    'savedRoadmaps',
    'customExercises',
    'savedCtgRoadmaps',
  ];
  for (const key of listFields) {
    const val = snap[key];
    if (Array.isArray(val) && val.length > 0) return true;
  }
  if (snap.ctgPeriodizedRoadmap && Array.isArray(snap.ctgPeriodizedRoadmap.phases) && snap.ctgPeriodizedRoadmap.phases.length > 0) {
    return true;
  }
  if (snap.ctgProfile?.biometricsCompleted === true && Number(snap.ctgProfile?.heightCm) > 0) {
    return true;
  }
  if (snap.budget && Number(snap.budget.initialBalance) !== 0) {
    return true;
  }
  return false;
}

function mergeArrayByKey<T extends Record<string, any>>(
  localArr: T[] | undefined,
  remoteArr: T[] | undefined,
  keyField: 'id' | 'date'
): T[] {
  const map = new Map<string, T>();
  for (const item of remoteArr || []) {
    const k = String(item?.[keyField] || '');
    if (k) map.set(k, item);
  }
  for (const item of localArr || []) {
    const k = String(item?.[keyField] || '');
    if (!k) continue;
    const existing = map.get(k);
    if (!existing) {
      map.set(k, item);
      continue;
    }
    const localTs = Number(item.updatedAt || item.createdAt || 0);
    const remoteTs = Number(existing.updatedAt || existing.createdAt || 0);
    if (localTs > remoteTs) {
      map.set(k, item);
    }
  }
  return Array.from(map.values());
}

export function mergeTasksForHydration(
  storedTasks: string | null,
  remoteTasks: ProductivitySnapshotData['tasks'],
  deletions: Record<string, number> = {},
): ProductivitySnapshotData['tasks'] {
  try {
    const localTasks: unknown = storedTasks ? JSON.parse(storedTasks) : null;
    if (Array.isArray(localTasks)) {
      return filterTasks(mergeArrayByKey(localTasks, remoteTasks, 'id'), deletions);
    }
  } catch {
    // Recover the tasks from the cloud if the stored copy is malformed.
  }
  return filterTasks(remoteTasks, deletions);
}

export function serializeProductivitySnapshot(snapshot: unknown): string {
  return JSON.stringify(snapshot, (_key, value: unknown) => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return value;
    const record = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(record).sort().map((key) => [key, record[key]]));
  });
}

function mergeNutritionHistory(
  local: ProductivitySnapshotData['nutritionSettings'],
  remote: ProductivitySnapshotData['nutritionSettings'],
): ProductivitySnapshotData['nutritionSettings'] {
  if (!remote || !local) return remote ?? local;
  return {
    ...remote,
    targetSnapshots: mergeDailyTargetSnapshots(local.targetSnapshots, remote.targetSnapshots),
    dayTypeTargets: mergeDayTypeTargets(local.dayTypeTargets, remote.dayTypeTargets),
  };
}

function latestCompetitionMilestone(local?: CompetitionMilestone, remote?: CompetitionMilestone) {
  return (local?.updatedAt ?? 0) > (remote?.updatedAt ?? 0) ? local : remote ?? local;
}

export function mergeFitnessSnapshotHistory(local: ProductivitySnapshotData, remote: Partial<ProductivitySnapshotData>) {
  const fitnessHistoryDeletions = mergeWorkoutPlanDeletions(local.fitnessHistoryDeletions, remote.fitnessHistoryDeletions);
  return {
    fitnessHistoryDeletions,
    healthLogs: mergeArrayByKey(local.healthLogs, remote.healthLogs, 'date'),
    bodyPoints: mergeFitnessHistory(local.bodyPoints, remote.bodyPoints, fitnessHistoryDeletions, 'body'),
    workoutSessions: mergeFitnessHistory(local.workoutSessions, remote.workoutSessions, fitnessHistoryDeletions, 'workout'),
    meals: mergeFitnessHistory(local.meals, remote.meals, fitnessHistoryDeletions, 'meal'),
  };
}

/**
 * Non-destructive two-way merge for Productivity & Fitness snapshots between Web and iPhone.
 * Preserves items created on either device and reconciles biometrics / roadmaps cleanly.
 */
export function mergeProductivitySnapshots(
  localSnap: ProductivitySnapshotData,
  remoteSnap: Partial<ProductivitySnapshotData> | null | undefined
): ProductivitySnapshotData {
  if (!remoteSnap) return cleanTaskGoalSnapshot(localSnap);

  const localHasBio = Boolean(
    localSnap.ctgProfile?.biometricsCompleted && Number(localSnap.ctgProfile?.heightCm) > 0
  );
  const remoteHasBio = Boolean(
    remoteSnap.ctgProfile?.biometricsCompleted && Number(remoteSnap.ctgProfile?.heightCm) > 0
  );

  const mergedCtgProfile = {
    ...(remoteSnap.ctgProfile || {}),
    ...(localSnap.ctgProfile || {}),
    ...(remoteHasBio && !localHasBio ? remoteSnap.ctgProfile : {}),
    biometricsCompleted: Boolean(
      localSnap.ctgProfile?.biometricsCompleted || remoteSnap.ctgProfile?.biometricsCompleted
    ),
    trainingStartDate:
      localSnap.ctgProfile?.trainingStartDate ?? remoteSnap.ctgProfile?.trainingStartDate,
    competition: latestCompetitionMilestone(localSnap.ctgProfile?.competition, remoteSnap.ctgProfile?.competition),
  } as ProductivitySnapshotData['ctgProfile'];

  const plannedSessionDeletions = mergeWorkoutPlanDeletions(localSnap.plannedSessionDeletions, remoteSnap.plannedSessionDeletions);
  const taskGoalDeletions = mergeTaskGoalDeletions(localSnap.taskGoalDeletions, remoteSnap.taskGoalDeletions);
  return cleanTaskGoalSnapshot({
    tasks: mergeArrayByKey(localSnap.tasks, remoteSnap.tasks, 'id'),
    goals: mergeArrayByKey(localSnap.goals, remoteSnap.goals, 'id'),
    taskGoalDeletions,
    sessions: mergeArrayByKey(localSnap.sessions, remoteSnap.sessions, 'id'),
    transactions: mergeArrayByKey(localSnap.transactions, remoteSnap.transactions, 'id'),
    budget:
      Number(localSnap.budget?.initialBalance || 0) !== 0
        ? localSnap.budget
        : remoteSnap.budget || localSnap.budget,
    workouts: mergeArrayByKey(localSnap.workouts, remoteSnap.workouts, 'id'),
    wellness: mergeArrayByKey(localSnap.wellness, remoteSnap.wellness, 'date'),
    healthProfile:
      Number(localSnap.healthProfile?.heightCm || 0) > 0
        ? localSnap.healthProfile
        : remoteSnap.healthProfile || localSnap.healthProfile,
    habits: mergeArrayByKey(localSnap.habits, remoteSnap.habits, 'id'),
    ctgProfile: mergedCtgProfile,
    plannedSessions: mergeWorkoutPlans(localSnap.plannedSessions ?? [], remoteSnap.plannedSessions ?? [], plannedSessionDeletions),
    plannedSessionDeletions,
    ...mergeFitnessSnapshotHistory(localSnap, remoteSnap),
    sportSessions: mergeArrayByKey(localSnap.sportSessions, remoteSnap.sportSessions, 'id'),
    nutritionSettings: mergeNutritionHistory(localSnap.nutritionSettings, remoteSnap.nutritionSettings),
    weeklyCheckins: mergeArrayByKey(localSnap.weeklyCheckins, remoteSnap.weeklyCheckins, 'id'),
    savedRoadmaps: mergeArrayByKey(localSnap.savedRoadmaps, remoteSnap.savedRoadmaps, 'id'),
    customExercises: mergeArrayByKey(localSnap.customExercises, remoteSnap.customExercises, 'id'),
    ctgPeriodizedRoadmap: mergeActiveRoadmapRevision(localSnap.ctgPeriodizedRoadmap, remoteSnap.ctgPeriodizedRoadmap),
    savedCtgRoadmaps: mergeArrayByKey(localSnap.savedCtgRoadmaps, remoteSnap.savedCtgRoadmaps, 'id'),
  });
}

export function formatCloudSyncErrorMessage(err: unknown, lang: 'vi' | 'en' = 'vi'): string {
  const code = String((err as any)?.code || '');
  const raw = String((err as any)?.message || err || '');
  const lower = raw.toLowerCase();

  if (
    code.includes('permission-denied') ||
    lower.includes('permission denied on the service') ||
    lower.includes('service_disabled') ||
    lower.includes('missing or insufficient permissions')
  ) {
    return lang === 'vi'
      ? 'Cloud Firestore trên Firebase Project hiện chưa được bật API hoặc chưa mở Rules quyền đọc/ghi (HTTP 403 PERMISSION_DENIED). Hãy bật Cloud Firestore API trong Firebase Console rồi bấm "Sửa lỗi & Đồng bộ lại".'
      : 'Cloud Firestore API or Security Rules blocked access (403 PERMISSION_DENIED). Enable Cloud Firestore API in Firebase Console, then tap "Repair & Re-sync".';
  }
  if (code.includes('not-found') || lower.includes('database') && lower.includes('not found')) {
    return lang === 'vi'
      ? 'Firebase Project chưa tạo cơ sở dữ liệu Firestore (default).'
      : 'Firestore database has not been created on this Firebase project.';
  }
  if (code.includes('unavailable') || lower.includes('offline')) {
    return lang === 'vi'
      ? 'Không kết nối được tới máy chủ Firebase Firestore (mạng yếu hoặc ngoại tuyến).'
      : 'Unable to reach Firebase Firestore (weak connection or offline).';
  }
  return raw || (lang === 'vi' ? 'Lỗi đồng bộ Cloud Firestore.' : 'Cloud Firestore sync error.');
}

export interface ZenoxAccountSyncBundle {
  kind: 'zenox-account-sync';
  version: 1;
  exportedAt: string;
  email?: string;
  events: CalendarEvent[];
  categories: CalendarCategory[];
  weekStartsOnMonday: boolean;
  productivity: ProductivitySnapshotData;
}

export function buildZenoxAccountSyncBundle(input: {
  email?: string;
  events: CalendarEvent[];
  categories: CalendarCategory[];
  weekStartsOnMonday: boolean;
  productivity: ProductivitySnapshotData;
}): ZenoxAccountSyncBundle {
  return {
    kind: 'zenox-account-sync',
    version: 1,
    exportedAt: new Date().toISOString(),
    email: input.email,
    events: input.events.filter(isSyncableCalendarEvent),
    categories: input.categories,
    weekStartsOnMonday: input.weekStartsOnMonday,
    productivity: input.productivity,
  };
}

export function parseZenoxAccountSyncBundle(raw: unknown): ZenoxAccountSyncBundle | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.kind !== 'zenox-account-sync' || !obj.productivity || typeof obj.productivity !== 'object') {
    return null;
  }
  return {
    kind: 'zenox-account-sync',
    version: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    email: typeof obj.email === 'string' ? obj.email : undefined,
    events: Array.isArray(obj.events) ? (obj.events as CalendarEvent[]) : [],
    categories: Array.isArray(obj.categories) ? (obj.categories as CalendarCategory[]) : [],
    weekStartsOnMonday: Boolean(obj.weekStartsOnMonday),
    productivity: obj.productivity as ProductivitySnapshotData,
  };
}

export function encodeSyncBundleToken(bundle: ZenoxAccountSyncBundle): string {
  const json = JSON.stringify(bundle);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return 'ZNXSYNC1:' + btoa(binary);
}

export function decodeSyncBundleToken(input: string): ZenoxAccountSyncBundle | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  try {
    if (trimmed.startsWith('ZNXSYNC1:')) {
      const b64 = trimmed.slice('ZNXSYNC1:'.length).trim();
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const json = new TextDecoder().decode(bytes);
      return parseZenoxAccountSyncBundle(JSON.parse(json));
    }
    if (trimmed.startsWith('{')) {
      return parseZenoxAccountSyncBundle(JSON.parse(trimmed));
    }
  } catch {}
  return null;
}
