import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { getAccountStorageKey } from '../services/accountStorage';
import { isFitnessDeviceKey, readFitnessDeviceValue, writeFitnessDeviceValue } from '../services/fitnessDeviceStorage';

function readValue(key: string) {
  return isFitnessDeviceKey(key) ? readFitnessDeviceValue(key) : localStorage.getItem(key);
}

type Update<T> = T | ((prev: T) => T);

async function persistValue<T>(key: string, value: T): Promise<boolean> {
  try {
    const serialized = JSON.stringify(value);
    if (isFitnessDeviceKey(key)) return await writeFitnessDeviceValue(key, serialized);
    localStorage.setItem(key, serialized);
    return true;
  } catch {
    return false;
  }
}

/**
 * Account-isolated, localStorage-backed state.
 * Dev By Zenox Development
 *
 * Guarantees that Google accounts and Web-created accounts have
 * strictly separate, isolated data stores.
 */
export function usePersistentState<T>(
  baseKey: string,
  seed: T | (() => T)
): [T, (next: Update<T>) => void, (next: Update<T>) => Promise<boolean>] {
  const key = getAccountStorageKey(baseKey);

  const [value, setValue] = useState<T>(() => {
    try {
      const raw = readValue(key);
      if (raw !== null) return JSON.parse(raw) as T;
    } catch {
      // Malformed stored value: fall through to the seed
    }
    return typeof seed === 'function' ? (seed as () => T)() : seed;
  });

  const isFirstRun = useRef(true);
  const prevKeyRef = useRef(key);
  const committed = useRef({ key, value });
  useLayoutEffect(() => { committed.current = { key, value }; }, [key, value]);

  // Re-read immediately when external hydration (cloud / non-destructive recovery) populates this key
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleHydrated = () => {
      try {
        const raw = readValue(key);
        if (raw !== null) {
          setValue(JSON.parse(raw) as T);
        }
      } catch {}
    };
    window.addEventListener('zenox-storage-hydrated', handleHydrated);
    return () => window.removeEventListener('zenox-storage-hydrated', handleHydrated);
  }, [key]);

  // If user switches account (key changes), reload state immediately
  useEffect(() => {
    if (prevKeyRef.current !== key) {
      prevKeyRef.current = key;
      try {
        const raw = readValue(key);
        if (raw !== null) {
          setValue(JSON.parse(raw) as T);
        } else {
          setValue(typeof seed === 'function' ? (seed as () => T)() : seed);
        }
      } catch {
        setValue(typeof seed === 'function' ? (seed as () => T)() : seed);
      }
      return;
    }

    if (isFirstRun.current) {
      isFirstRun.current = false;
      return;
    }
    void persistValue(key, value);
  }, [key, value]);

  const update = useCallback((next: Update<T>) => {
    setValue((prev) => (typeof next === 'function' ? (next as (p: T) => T)(prev) : next));
  }, []);

  const updateAndPersist = useCallback((next: Update<T>) => {
    // Capture the committed value including updates React already queued for this event.
    const previous = committed.current;
    flushSync(() => update(next));
    const attempted = committed.current;
    if (attempted.key !== key) return Promise.resolve(false);
    return persistValue(key, attempted.value).then((saved) => {
      if (!saved && committed.current === attempted && previous.key === key) {
        setValue((value) => Object.is(value, attempted.value) ? previous.value : value);
      }
      return saved;
    });
  }, [key, update]);

  return [value, update, updateAndPersist];
}
