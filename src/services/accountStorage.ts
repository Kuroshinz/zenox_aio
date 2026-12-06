import { CalendarCategory, CalendarEvent } from '../types/calendar';
import { deduplicateEvents, isDemoEventId } from '../utils/calendarUtils';
import { fitnessDeviceKeys, isFitnessDeviceKey, readFitnessDeviceValue, writeFitnessDeviceValue } from './fitnessDeviceStorage';
import { filterGoals, filterTasks, mergeTaskGoalDeletions, TASK_GOAL_DELETIONS_KEY } from '../utils/taskGoalSync';
import type { BodyPoint, GoalItem, MealLog, TaskItem, WorkoutSession } from '../types/productivity';
import { FITNESS_HISTORY_DELETIONS_KEY, mergeFitnessHistory } from '../utils/fitnessHistorySync';
import { mergeWorkoutPlanDeletions } from '../utils/workoutPlanSync';

/**
 * ZENOX Account-Scoped Storage Manager
 * Dev By Zenox Development
 * 
 * Guarantees strict, airtight data isolation between Google Accounts and
 * Web-Created Accounts. Each account UID has its own isolated namespace.
 */

export function getActiveUserUid(): string {
  if (typeof localStorage === 'undefined') return 'zenox_guest';
  try {
    const raw = localStorage.getItem('gcal_active_user');
    if (raw) {
      const u = JSON.parse(raw);
      if (u?.uid) return String(u.uid);
      if (u?.email) return 'usr_' + String(u.email).toLowerCase().replace(/[^a-z0-9]/g, '_');
    }
  } catch {}
  return 'zenox_guest';
}

/** Global keys that apply to the whole browser instance, not single user data */
const GLOBAL_BROWSER_KEYS = new Set<string>([
  'zenox_vault_accounts',
  'zenox_auth_session',
  'gcal_active_user',
  'zenox_workspace_entered',
  'gcal_theme',
  'gcal_lang',
  'gcal_custom_client_id',
  'vortexcal_sound_enabled',
  'vortex_health_subtab',
]);

/**
 * Derives an account-isolated storage key.
 * Example:
 * Base: 'gcal_events'
 * Web Account: 'zenox-usr-admin' -> 'zenox_acc_zenox-usr-admin__gcal_events'
 * Google Account: 'google-usr123' -> 'zenox_acc_google-usr123__gcal_events'
 */
export function getAccountStorageKey(baseKey: string, explicitUid?: string): string {
  if (GLOBAL_BROWSER_KEYS.has(baseKey)) {
    return baseKey;
  }
  const uid = explicitUid || getActiveUserUid();
  const safeUid = String(uid).replace(/[^a-zA-Z0-9_-]/g, '_');
  return `zenox_acc_${safeUid}__${baseKey}`;
}

export const accountStorage = {
  getItem(key: string, explicitUid?: string): string | null {
    if (typeof localStorage === 'undefined') return null;
    const uid = explicitUid || getActiveUserUid();
    const scopedKey = getAccountStorageKey(key, uid);
    const val = isFitnessDeviceKey(scopedKey) ? readFitnessDeviceValue(scopedKey) : localStorage.getItem(scopedKey);
    if (val !== null) return val;

    // Only allow unscoped root fallback for unauthenticated guest sessions so a
    // newly created/logged-in account never inherits another user's root data.
    if (uid === 'zenox_guest' && !GLOBAL_BROWSER_KEYS.has(key)) {
      const rootVal = localStorage.getItem(key);
      if (rootVal !== null) {
        return rootVal;
      }
    }
    return null;
  },
  setItem(key: string, value: string, explicitUid?: string): void {
    if (typeof localStorage === 'undefined') return;
    const scopedKey = getAccountStorageKey(key, explicitUid);
    if (isFitnessDeviceKey(scopedKey)) { writeFitnessDeviceValue(scopedKey, value); return; }
    try {
      localStorage.setItem(scopedKey, value);
    } catch (e) {
      console.warn('accountStorage.setItem failed (quota/privacy):', e);
    }
  },
  removeItem(key: string, explicitUid?: string): void {
    if (typeof localStorage === 'undefined') return;
    const scopedKey = getAccountStorageKey(key, explicitUid);
    if (isFitnessDeviceKey(scopedKey)) { writeFitnessDeviceValue(scopedKey, null); return; }
    localStorage.removeItem(scopedKey);
  },
  getScopedKey(key: string, explicitUid?: string): string {
    return getAccountStorageKey(key, explicitUid);
  },
};

export interface RecoverableAccountBucket {
  sourceUid: string;
  label: string;
  email?: string;
  eventsCount: number;
  tasksCount: number;
  goalsCount: number;
  transactionsCount: number;
  bodyPointsCount: number;
  workoutsCount: number;
  mealsCount: number;
  hasProfile: boolean;
  totalItems: number;
}

const PRODUCTIVITY_ARRAY_KEYS: Array<{ key: string; idField: 'id' | 'date' }> = [
  { key: 'gcal_prod_tasks', idField: 'id' },
  { key: 'gcal_prod_goals', idField: 'id' },
  { key: 'gcal_prod_focus_sessions', idField: 'id' },
  { key: 'gcal_prod_transactions', idField: 'id' },
  { key: 'gcal_prod_health_logs', idField: 'date' },
  { key: 'gcal_prod_workouts', idField: 'id' },
  { key: 'gcal_prod_wellness', idField: 'date' },
  { key: 'gcal_prod_habits', idField: 'id' },
  { key: 'gcal_ctg_body_points', idField: 'id' },
  { key: 'gcal_ctg_planned_sessions', idField: 'id' },
  { key: 'gcal_ctg_workout_sessions', idField: 'id' },
  { key: 'gcal_ctg_sports', idField: 'id' },
  { key: 'gcal_ctg_meals', idField: 'id' },
  { key: 'gcal_prod_body_photos', idField: 'id' },
  { key: 'gcal_prod_saved_roadmaps', idField: 'id' },
  { key: 'gcal_ctg_saved_roadmaps', idField: 'id' },
  { key: 'gcal_prod_custom_exercises', idField: 'id' },
  { key: 'gcal_ctg_weekly_checkins', idField: 'id' },
];

const PRODUCTIVITY_OBJECT_KEYS = [
  'gcal_prod_budget',
  'gcal_prod_health_profile',
  'gcal_ctg_profile',
  'gcal_ctg_nutrition_settings',
  'gcal_ctg_periodized_roadmap',
];

function readBucketRaw(sourceUid: string, baseKey: string): string | null {
  if (typeof localStorage === 'undefined') return null;
  if (sourceUid === '__ROOT__') {
    return localStorage.getItem(baseKey);
  }
  const safeUid = String(sourceUid).replace(/[^a-zA-Z0-9_-]/g, '_');
  const key = `zenox_acc_${safeUid}__${baseKey}`;
  return isFitnessDeviceKey(key) ? readFitnessDeviceValue(key) : localStorage.getItem(key);
}

function parseJsonSafe<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function countNonDemoEvents(sourceUid: string): number {
  const list = parseJsonSafe<CalendarEvent[]>(readBucketRaw(sourceUid, 'gcal_events'));
  if (!Array.isArray(list)) return 0;
  return list.filter((e) => e && typeof e.id === 'string' && !isDemoEventId(e.id)).length;
}

function countArrayKey(sourceUid: string, baseKey: string): number {
  const list = parseJsonSafe<unknown[]>(readBucketRaw(sourceUid, baseKey));
  return Array.isArray(list) ? list.length : 0;
}

/**
 * Read-only scan across all `localStorage` namespaces and legacy root keys so
 * stranded data under another UID prefix (e.g. `fbUid` vs `google-fbUid` vs root)
 * can be inspected and merged WITHOUT ever deleting anything.
 */
export function scanRecoverableAccountBuckets(excludeUid?: string): RecoverableAccountBucket[] {
  if (typeof localStorage === 'undefined') return [];

  const discoveredUids = new Set<string>(['__ROOT__', 'zenox_guest']);
  const localKeys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
  for (const k of [...localKeys, ...fitnessDeviceKeys()]) {
    if (!k) continue;
    const match = k.match(/^zenox_acc_(.+?)__(.+)$/);
    if (match && match[1]) {
      discoveredUids.add(match[1]);
    }
  }

  const vaultAccounts = parseJsonSafe<Array<{ id?: string; name?: string; email?: string }>>(
    localStorage.getItem('zenox_vault_accounts')
  ) || [];
  const excludedSafe = excludeUid ? String(excludeUid).replace(/[^a-zA-Z0-9_-]/g, '_') : null;

  const buckets: RecoverableAccountBucket[] = [];
  for (const uid of discoveredUids) {
    if (excludedSafe && uid === excludedSafe) continue;

    const eventsCount = countNonDemoEvents(uid);
    const tasksCount = countArrayKey(uid, 'gcal_prod_tasks');
    const goalsCount = countArrayKey(uid, 'gcal_prod_goals');
    const transactionsCount = countArrayKey(uid, 'gcal_prod_transactions');
    const bodyPointsCount = countArrayKey(uid, 'gcal_ctg_body_points');
    const workoutsCount =
      countArrayKey(uid, 'gcal_ctg_workout_sessions') + countArrayKey(uid, 'gcal_prod_workouts');
    const mealsCount = countArrayKey(uid, 'gcal_ctg_meals');
    const ctgProfile = parseJsonSafe<{ name?: string; email?: string; biometricsCompleted?: boolean; heightCm?: number }>(
      readBucketRaw(uid, 'gcal_ctg_profile')
    );
    const hasProfile = Boolean(ctgProfile?.biometricsCompleted && Number(ctgProfile?.heightCm) > 0);
    const totalItems =
      eventsCount +
      tasksCount +
      goalsCount +
      transactionsCount +
      bodyPointsCount +
      workoutsCount +
      mealsCount;

    if (totalItems === 0 && !hasProfile) continue;

    const vaultMatch = vaultAccounts.find(
      (a) => a.id && String(a.id).replace(/[^a-zA-Z0-9_-]/g, '_') === uid
    );
    const email = vaultMatch?.email || ctgProfile?.email || undefined;
    const label =
      uid === '__ROOT__'
        ? 'Bộ nhớ gốc (phiên bản cũ)'
        : uid === 'zenox_guest'
          ? 'Phiên khách (chưa đăng nhập)'
          : vaultMatch?.name || email || uid;

    buckets.push({
      sourceUid: uid,
      label,
      email,
      eventsCount,
      tasksCount,
      goalsCount,
      transactionsCount,
      bodyPointsCount,
      workoutsCount,
      mealsCount,
      hasProfile,
      totalItems,
    });
  }

  return buckets.sort((a, b) => b.totalItems - a.totalItems);
}

/**
 * Find an exact same-owner sibling namespace (e.g. `fbUid` vs `google-fbUid` or same email)
 * that still holds real data when the current namespace is empty. Read-only lookup.
 */
export function findSiblingUidWithData(
  currentUid: string,
  email?: string | null,
  firebaseUid?: string | null
): RecoverableAccountBucket | null {
  const candidates = new Set<string>();
  const cleanUid = String(currentUid);
  if (cleanUid.startsWith('google-')) {
    candidates.add(cleanUid.slice('google-'.length));
  } else {
    candidates.add(`google-${cleanUid}`);
  }
  if (firebaseUid) {
    candidates.add(firebaseUid);
    candidates.add(`google-${firebaseUid}`);
  }
  if (email) {
    candidates.add('usr_' + email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_'));
  }

  const normalizedCandidates = new Set(
    Array.from(candidates).map((c) => c.replace(/[^a-zA-Z0-9_-]/g, '_'))
  );
  const buckets = scanRecoverableAccountBuckets(currentUid);
  const cleanEmail = email?.trim().toLowerCase();

  for (const b of buckets) {
    if (normalizedCandidates.has(b.sourceUid)) return b;
    if (cleanEmail && b.email && b.email.trim().toLowerCase() === cleanEmail) return b;
  }
  return null;
}

function mergeArrayItems<T extends Record<string, any>>(
  targetArr: T[],
  sourceArr: T[],
  keyField: 'id' | 'date'
): T[] {
  const map = new Map<string, T>();
  for (const item of targetArr) {
    const k = String(item?.[keyField] || '');
    if (k) map.set(k, item);
  }
  for (const item of sourceArr) {
    const k = String(item?.[keyField] || '');
    if (!k) continue;
    const existing = map.get(k);
    if (!existing) {
      map.set(k, item);
      continue;
    }
    const existingTs = Number(existing.updatedAt || existing.createdAt || 0);
    const sourceTs = Number(item.updatedAt || item.createdAt || 0);
    if (sourceTs > existingTs) {
      map.set(k, item);
    }
  }
  return Array.from(map.values());
}

/**
 * Non-destructively copy and merge data from `sourceUid` into `targetUid`.
 * NEVER deletes or mutates `sourceUid` keys.
 */
export function mergeBucketNonDestructively(
  sourceUid: string,
  targetUid: string
): {
  mergedEvents: CalendarEvent[];
  addedOrUpdatedEvents: number;
  tasksCount: number;
  bodyPointsCount: number;
  workoutsCount: number;
} {
  const sourceEvents = parseJsonSafe<CalendarEvent[]>(readBucketRaw(sourceUid, 'gcal_events')) || [];
  const targetEvents = parseJsonSafe<CalendarEvent[]>(accountStorage.getItem('gcal_events', targetUid)) || [];

  const nonDemoSource = sourceEvents.filter((e) => e && e.id && !isDemoEventId(e.id));
  const mergedMap = new Map<string, CalendarEvent>();
  for (const ev of targetEvents) {
    if (ev?.id) mergedMap.set(ev.id, ev);
  }
  let addedOrUpdatedEvents = 0;
  for (const ev of nonDemoSource) {
    const prev = mergedMap.get(ev.id);
    if (!prev || Number(ev.updatedAt || 0) > Number(prev.updatedAt || 0)) {
      mergedMap.set(ev.id, ev);
      addedOrUpdatedEvents++;
    }
  }
  const hasReal = Array.from(mergedMap.values()).some((e) => !isDemoEventId(e.id));
  const mergedEvents = deduplicateEvents(
    hasReal ? Array.from(mergedMap.values()).filter((e) => !isDemoEventId(e.id)) : Array.from(mergedMap.values())
  );
  accountStorage.setItem('gcal_events', JSON.stringify(mergedEvents), targetUid);

  const sourceCats = parseJsonSafe<CalendarCategory[]>(readBucketRaw(sourceUid, 'gcal_categories'));
  if (Array.isArray(sourceCats) && sourceCats.length > 0) {
    const targetCats =
      parseJsonSafe<CalendarCategory[]>(accountStorage.getItem('gcal_categories', targetUid)) || [];
    const catMap = new Map<string, CalendarCategory>(targetCats.map((c) => [c.id, c]));
    for (const c of sourceCats) {
      if (c?.id && !catMap.has(c.id)) catMap.set(c.id, c);
    }
    accountStorage.setItem('gcal_categories', JSON.stringify(Array.from(catMap.values())), targetUid);
  }

  for (const { key, idField } of PRODUCTIVITY_ARRAY_KEYS) {
    const sourceList = parseJsonSafe<Record<string, any>[]>(readBucketRaw(sourceUid, key));
    if (!Array.isArray(sourceList) || sourceList.length === 0) continue;
    const targetList = parseJsonSafe<Record<string, any>[]>(accountStorage.getItem(key, targetUid)) || [];
    const mergedList = mergeArrayItems(targetList, sourceList, idField);
    accountStorage.setItem(key, JSON.stringify(mergedList), targetUid);
  }

  const deletions = mergeTaskGoalDeletions(
    parseJsonSafe<Record<string, number>>(readBucketRaw(sourceUid, TASK_GOAL_DELETIONS_KEY)),
    parseJsonSafe<Record<string, number>>(accountStorage.getItem(TASK_GOAL_DELETIONS_KEY, targetUid)),
  );
  if (Object.keys(deletions).length > 0) {
    accountStorage.setItem(TASK_GOAL_DELETIONS_KEY, JSON.stringify(deletions), targetUid);
  }
  const taskKey = 'gcal_prod_tasks';
  const goalKey = 'gcal_prod_goals';
  const tasks = parseJsonSafe<TaskItem[]>(accountStorage.getItem(taskKey, targetUid));
  const goals = parseJsonSafe<GoalItem[]>(accountStorage.getItem(goalKey, targetUid));
  if (Array.isArray(tasks)) accountStorage.setItem(taskKey, JSON.stringify(filterTasks(tasks, deletions)), targetUid);
  if (Array.isArray(goals)) accountStorage.setItem(goalKey, JSON.stringify(filterGoals(goals, deletions)), targetUid);

  const historyDeletions = mergeWorkoutPlanDeletions(
    parseJsonSafe<Record<string, number>>(readBucketRaw(sourceUid, FITNESS_HISTORY_DELETIONS_KEY)),
    parseJsonSafe<Record<string, number>>(accountStorage.getItem(FITNESS_HISTORY_DELETIONS_KEY, targetUid)),
  );
  if (Object.keys(historyDeletions).length > 0) {
    accountStorage.setItem(FITNESS_HISTORY_DELETIONS_KEY, JSON.stringify(historyDeletions), targetUid);
    for (const [key, collection] of [['gcal_ctg_workout_sessions', 'workout'], ['gcal_ctg_meals', 'meal'], ['gcal_ctg_body_points', 'body']] as const) {
      const records = parseJsonSafe<Array<WorkoutSession | MealLog | BodyPoint>>(accountStorage.getItem(key, targetUid));
      if (Array.isArray(records)) accountStorage.setItem(key,
        JSON.stringify(mergeFitnessHistory(records, [], historyDeletions, collection)), targetUid);
    }
  }

  for (const key of PRODUCTIVITY_OBJECT_KEYS) {
    const sourceObj = parseJsonSafe<Record<string, any>>(readBucketRaw(sourceUid, key));
    if (!sourceObj) continue;
    const targetObj = parseJsonSafe<Record<string, any>>(accountStorage.getItem(key, targetUid));
    if (!targetObj || (key === 'gcal_ctg_profile' && !targetObj.biometricsCompleted && sourceObj.biometricsCompleted)) {
      accountStorage.setItem(key, JSON.stringify(sourceObj), targetUid);
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('zenox-storage-hydrated', { detail: { uid: targetUid } }));
  }

  return {
    mergedEvents,
    addedOrUpdatedEvents,
    tasksCount: countArrayKey(targetUid, 'gcal_prod_tasks'),
    bodyPointsCount: countArrayKey(targetUid, 'gcal_ctg_body_points'),
    workoutsCount:
      countArrayKey(targetUid, 'gcal_ctg_workout_sessions') + countArrayKey(targetUid, 'gcal_prod_workouts'),
  };
}
