import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initializeFitnessDeviceStorage, readFitnessDeviceValue, writeFitnessDeviceValue } from './fitnessDeviceStorage';

test('fitness storage acknowledges a committed write and preserves a failed deletion across reloads', async () => {
  const key = 'zenox_acc_alice__gcal_ctg_workout_sessions';
  const otherKey = 'zenox_acc_bob__gcal_ctg_workout_sessions';
  const legacy = new Map<string, string>();
  const records = new Map([[key, 'old'], [otherKey, 'other account']]);
  const pending: Array<{ finish: (commit: boolean) => void }> = [];
  let quotaExceeded = false;
  let cleanupInterrupted = false;
  const localStorage = {
    get length() { return legacy.size; },
    key: (index: number) => [...legacy.keys()][index] ?? null,
    getItem: (name: string) => legacy.get(name) ?? null,
    setItem: (name: string, value: string) => {
      if (quotaExceeded) throw new DOMException('Device storage full', 'QuotaExceededError');
      legacy.set(name, value);
    },
    removeItem: (name: string) => {
      if (cleanupInterrupted) throw new Error('Interrupted fallback cleanup');
      legacy.delete(name);
    },
  };
  const database = {
    close() {},
    transaction(_store: string, mode: IDBTransactionMode) {
      const operations: Array<() => void> = [];
      const tx = {
        oncomplete: () => {},
        onabort: () => {},
        error: null,
        objectStore: () => ({
          put: (value: string, key: string) => { operations.push(() => { records.set(key, value); }); },
          delete: (key: string) => { operations.push(() => { records.delete(key); }); },
          openCursor: () => {
            const rows = records.entries();
            const request = { result: null as { key: string; value: string; continue: () => void } | null, onsuccess: () => {} };
            const advance = () => {
              const row = rows.next();
              request.result = row.done ? null : { key: row.value[0], value: row.value[1], continue: advance };
              request.onsuccess();
              if (row.done) tx.oncomplete();
            };
            queueMicrotask(advance);
            return request;
          },
        }),
      };
      if (mode === 'readwrite') pending.push({ finish: (commit) => {
        if (commit) { operations.forEach((operation) => operation()); tx.oncomplete(); } else tx.onabort();
      } });
      return tx;
    },
  };
  const indexedDB = { open: () => {
    const request = { result: database, onsuccess: () => {} };
    queueMicrotask(() => request.onsuccess());
    return request;
  } };
  const globals = Object.getOwnPropertyDescriptors(globalThis);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: localStorage });
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: indexedDB });

  try {
    await initializeFitnessDeviceStorage();
    assert.equal(readFitnessDeviceValue(key), 'old');
    let acknowledged = false;
    const write = writeFitnessDeviceValue(key, 'edited');
    void write.then(() => { acknowledged = true; });
    assert.equal(writeFitnessDeviceValue(key, 'edited'), write);
    await Promise.resolve();
    assert.equal(acknowledged, false);
    assert.equal(records.get(key), 'old');
    pending.shift()!.finish(true);
    assert.equal(await write, true);
    assert.equal(records.get(key), 'edited');

    quotaExceeded = true;
    const failedSave = writeFitnessDeviceValue(key, 'draft');
    pending.shift()!.finish(false);
    assert.equal(await failedSave, false);
    assert.equal(records.get(key), 'edited');
    quotaExceeded = false;

    const recent = writeFitnessDeviceValue(key, 'newer edit');
    pending.shift()!.finish(false);
    assert.equal(await recent, true);
    assert.equal(localStorage.getItem(key), 'newer edit');
    await initializeFitnessDeviceStorage();
    assert.equal(readFitnessDeviceValue(key), 'newer edit');
    pending.shift()!.finish(true);
    await writeFitnessDeviceValue(key, 'newer edit');
    assert.equal(records.get(key), 'newer edit');

    const oldFallback = writeFitnessDeviceValue(key, 'fallback');
    pending.shift()!.finish(false);
    assert.equal(await oldFallback, true);
    cleanupInterrupted = true;
    const committedUpdate = writeFitnessDeviceValue(key, 'committed despite interruption');
    pending.shift()!.finish(true);
    assert.equal(await committedUpdate, true);
    assert.equal(localStorage.getItem(key), 'fallback');
    cleanupInterrupted = false;
    await initializeFitnessDeviceStorage();
    assert.equal(readFitnessDeviceValue(key), 'committed despite interruption');
    assert.equal(localStorage.getItem(key), null);
    assert.equal(pending.length, 0);

    const removal = writeFitnessDeviceValue(key, null);
    pending.shift()!.finish(false);
    assert.equal(await removal, true);
    assert.equal(records.get(key), 'committed despite interruption');
    await initializeFitnessDeviceStorage();
    assert.equal(readFitnessDeviceValue(key), null);
    const replay = writeFitnessDeviceValue(key, null);
    pending.shift()!.finish(true);
    assert.equal(await replay, true);
    assert.equal(records.has(key), false);
    assert.equal(readFitnessDeviceValue(otherKey), 'other account');
    assert.equal(legacy.size, 0);
  } finally {
    for (const name of ['localStorage', 'indexedDB']) {
      if (globals[name]) Object.defineProperty(globalThis, name, globals[name]);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
