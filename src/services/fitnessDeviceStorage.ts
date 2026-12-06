import { notifyWarning } from '../utils/notify';

const store = 'fitness';
const deletionPrefix = 'zenox_fitness_deleted__';
const fallbackPrefix = 'zenox_fitness_pending__';
const replayedPrefix = 'zenox_fitness_replayed__';
const data = new Map<string, string | null>();
const pendingWrites = new Map<string, { value: string | null; result: Promise<boolean> }>();
let database: IDBDatabase | undefined;
let warned = false;

export function isFitnessDeviceKey(key: string): boolean {
  return /^zenox_acc_.+__(?:gcal_ctg_.+|gcal_prod_(?:health_logs|health_profile|workouts|body_photos|custom_exercises|saved_roadmaps))$/.test(key);
}

function updateDatabase(key: string, value: string | null, fallbackId?: string | null): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!database) { reject(new Error('IndexedDB unavailable')); return; }
    const transaction = database.transaction(store, 'readwrite');
    const records = transaction.objectStore(store);
    if (value === null) records.delete(key);
    else records.put(value, key);
    if (fallbackId) records.put(fallbackId, replayedPrefix + key);
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function initializeFitnessDeviceStorage(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const replayed = new Map<string, string>();
  try {
    database = await new Promise<IDBDatabase>((resolve, reject) => {
      const opening = indexedDB.open('zenox-device', 1);
      opening.onupgradeneeded = () => opening.result.createObjectStore(store);
      opening.onsuccess = () => resolve(opening.result);
      opening.onerror = () => reject(opening.error);
      opening.onblocked = () => reject(new Error('IndexedDB blocked'));
    });
    database.onversionchange = () => { database?.close(); database = undefined; };
    await new Promise<void>((resolve, reject) => {
      const transaction = database!.transaction(store, 'readonly');
      const reading = transaction.objectStore(store).openCursor();
      reading.onsuccess = () => {
        const cursor = reading.result;
        if (!cursor) return;
        if (typeof cursor.key === 'string' && typeof cursor.value === 'string') {
          if (cursor.key.startsWith(replayedPrefix)) replayed.set(cursor.key.slice(replayedPrefix.length), cursor.value);
          else if (isFitnessDeviceKey(cursor.key)) data.set(cursor.key, cursor.value);
        }
        cursor.continue();
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
  } catch {
    database?.close();
    database = undefined;
    data.clear();
    return;
  }
  try {
    const legacyKeys = new Set<string>();
    for (let index = 0; index < localStorage.length; index++) {
      const entry = localStorage.key(index);
      const key = entry?.startsWith(deletionPrefix) ? entry.slice(deletionPrefix.length) : entry;
      if (key && isFitnessDeviceKey(key)) legacyKeys.add(key);
    }
    for (const key of legacyKeys) {
      const deletion = localStorage.getItem(deletionPrefix + key);
      const fallback = localStorage.getItem(fallbackPrefix + key);
      if ((deletion ?? fallback) && (deletion ?? fallback) === replayed.get(key)) {
        // The previous transaction committed even if the browser closed before local cleanup.
        try {
          localStorage.removeItem(key);
          localStorage.removeItem(deletionPrefix + key);
          localStorage.removeItem(fallbackPrefix + key);
        } catch {}
        continue;
      }
      if (deletion !== null) {
        void writeFitnessDeviceValue(key, null);
        continue;
      }
      const raw = localStorage.getItem(key);
      if (raw !== null) void writeFitnessDeviceValue(key, raw);
    }
  } catch {
    // IndexedDB remains usable if localStorage is disabled.
  }
}

function fallbackToken() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function fitnessDeviceKeys(): Iterable<string> {
  return [...data].flatMap(([key, value]) => value === null ? [] : [key]);
}

export function readFitnessDeviceValue(key: string): string | null {
  if (data.has(key)) return data.get(key)!;
  return localStorage.getItem(deletionPrefix + key) === null ? localStorage.getItem(key) : null;
}

/** Resolves after IndexedDB commits or the local fallback succeeds. */
export function writeFitnessDeviceValue(key: string, value: string | null): Promise<boolean> {
  const pending = pendingWrites.get(key);
  if (pending?.value === value) return pending.result;
  data.set(key, value);

  const writeFallback = () => {
    if (data.get(key) !== value) return false;
    try {
      const deletionKey = deletionPrefix + key;
      if (value === null) {
        localStorage.setItem(deletionKey, fallbackToken());
        localStorage.removeItem(key);
        localStorage.removeItem(fallbackPrefix + key);
      } else {
        localStorage.setItem(key, value);
        localStorage.removeItem(deletionKey);
        try { localStorage.setItem(fallbackPrefix + key, fallbackToken()); } catch {}
      }
      if (!database) data.delete(key);
      return true;
    } catch {
      if (!warned) {
        warned = true;
        notifyWarning('Không lưu được dữ liệu trên thiết bị', 'Hãy xuất bản sao lưu JSON trước khi đóng ứng dụng.');
      }
      return false;
    }
  };

  if (!database) return Promise.resolve(writeFallback());
  let previousFallback: string | null | undefined;
  let previousFallbackId: string | null | undefined;
  let previousDeletion: string | null | undefined;
  const deletionKey = deletionPrefix + key;
  const fallbackKey = fallbackPrefix + key;
  try {
    previousFallback = localStorage.getItem(key);
    previousDeletion = localStorage.getItem(deletionKey);
    previousFallbackId = localStorage.getItem(fallbackKey);
    if (previousFallback !== null && previousFallbackId === null && previousDeletion === null) {
      const token = fallbackToken();
      localStorage.setItem(fallbackKey, token);
      previousFallbackId = token;
    }
  } catch {}
  const result: Promise<boolean> = updateDatabase(key, value, previousDeletion ?? previousFallbackId).then(() => {
    if (pendingWrites.get(key)?.result !== result) return false;
    try {
      if (localStorage.getItem(key) === previousFallback && localStorage.getItem(fallbackKey) === previousFallbackId) {
        localStorage.removeItem(key);
        localStorage.removeItem(fallbackKey);
      }
      if (localStorage.getItem(deletionKey) === previousDeletion) localStorage.removeItem(deletionKey);
    } catch {}
    return true;
  }, () => pendingWrites.get(key)?.result === result && writeFallback()).finally(() => {
    if (pendingWrites.get(key)?.result === result) pendingWrites.delete(key);
  });
  pendingWrites.set(key, { value, result });
  return result;
}
