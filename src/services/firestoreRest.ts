import { CalendarCategory, CalendarEvent } from '../types/calendar';
import type { RemoteProductivityDoc, WorkspacePreferencesDoc } from './firestoreSync';

type FirestoreValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { stringValue: string }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

export function toFirestoreValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { nullValue: null };
    return Number.isInteger(val) && Math.abs(val) <= Number.MAX_SAFE_INTEGER
      ? { integerValue: String(val) }
      : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.filter((v) => v !== undefined).map(toFirestoreValue),
      },
    };
  }
  if (typeof val === 'object') {
    return {
      mapValue: {
        fields: encodeFirestoreFields(val as Record<string, unknown>),
      },
    };
  }
  return { stringValue: String(val) };
}

export function encodeFirestoreFields(obj: Record<string, unknown>): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    fields[k] = toFirestoreValue(v);
  }
  return fields;
}

export function fromFirestoreValue(val: FirestoreValue | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('stringValue' in val) return val.stringValue;
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map((item) => fromFirestoreValue(item));
  }
  if ('mapValue' in val) {
    return decodeFirestoreFields(val.mapValue?.fields || {});
  }
  return undefined;
}

export function decodeFirestoreFields(fields: Record<string, FirestoreValue> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    const decoded = fromFirestoreValue(v);
    if (decoded !== undefined) out[k] = decoded;
  }
  return out;
}

export class FirestoreRestHttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'FirestoreRestHttpError';
    this.status = status;
    this.code = code;
  }
}

async function firestoreRestFetch(
  url: string,
  idToken: string,
  init: RequestInit = {},
  timeoutMs: number = 8000
): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller && typeof setTimeout !== 'undefined'
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;

  try {
    return await fetch(url, {
      ...init,
      signal: controller?.signal,
      headers: {
        Authorization: `Bearer ${idToken}`,
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers || {}),
      },
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new FirestoreRestHttpError(408, 'unavailable', 'Kết nối tới Firebase Firestore quá thời gian chờ.');
    }
    throw new FirestoreRestHttpError(0, 'unavailable', err?.message || 'Không kết nối được tới máy chủ Firebase Firestore.');
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

function buildRestErrorFromResponse(res: Response, bodyText: string): FirestoreRestHttpError {
  let message = `Firestore HTTP ${res.status}`;
  let apiStatus = '';
  let reason = '';
  try {
    const parsed = JSON.parse(bodyText);
    if (parsed?.error?.message) message = parsed.error.message;
    if (parsed?.error?.status) apiStatus = String(parsed.error.status);
    const details = parsed?.error?.details;
    if (Array.isArray(details)) {
      for (const d of details) {
        if (d?.reason) reason = String(d.reason);
      }
    }
  } catch {
    if (bodyText) message = bodyText;
  }

  let code = 'unknown';
  if (res.status === 403 || apiStatus === 'PERMISSION_DENIED') {
    code = reason === 'SERVICE_DISABLED' ? 'permission-denied/service-disabled' : 'permission-denied';
  } else if (res.status === 404 || apiStatus === 'NOT_FOUND') {
    code = 'not-found';
  } else if (res.status === 401 || apiStatus === 'UNAUTHENTICATED') {
    code = 'unauthenticated';
  } else if (res.status >= 500 || res.status === 429) {
    code = 'unavailable';
  }
  return new FirestoreRestHttpError(res.status, code, message);
}

function docUrl(projectId: string, pathSegments: string[]): string {
  const encoded = pathSegments.map((s) => encodeURIComponent(s)).join('/');
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/${encoded}`;
}

export async function getRestDoc(
  projectId: string,
  idToken: string,
  pathSegments: string[]
): Promise<Record<string, unknown> | null> {
  const res = await firestoreRestFetch(docUrl(projectId, pathSegments), idToken, { method: 'GET' });
  if (res.status === 404) return null;
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw buildRestErrorFromResponse(res, body);
  }
  const json = (await res.json()) as { fields?: Record<string, FirestoreValue> };
  return decodeFirestoreFields(json.fields || {});
}

export async function setRestDoc(
  projectId: string,
  idToken: string,
  pathSegments: string[],
  data: Record<string, unknown>
): Promise<void> {
  const sanitized = JSON.parse(JSON.stringify(data)) as Record<string, unknown>;
  const res = await firestoreRestFetch(docUrl(projectId, pathSegments), idToken, {
    method: 'PATCH',
    body: JSON.stringify({ fields: encodeFirestoreFields(sanitized) }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw buildRestErrorFromResponse(res, body);
  }
}

export async function deleteRestDoc(
  projectId: string,
  idToken: string,
  pathSegments: string[]
): Promise<void> {
  const res = await firestoreRestFetch(docUrl(projectId, pathSegments), idToken, { method: 'DELETE' });
  if (res.status === 404) return;
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw buildRestErrorFromResponse(res, body);
  }
}

export async function listRestCollection(
  projectId: string,
  idToken: string,
  collectionPath: string[]
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const results: Array<{ id: string; data: Record<string, unknown> }> = [];
  let pageToken = '';
  let pages = 0;

  do {
    const base = docUrl(projectId, collectionPath);
    const url = pageToken ? `${base}?pageSize=300&pageToken=${encodeURIComponent(pageToken)}` : `${base}?pageSize=300`;
    const res = await firestoreRestFetch(url, idToken, { method: 'GET' });
    if (res.status === 404) return results;
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw buildRestErrorFromResponse(res, body);
    }
    const json = (await res.json()) as {
      documents?: Array<{ name: string; fields?: Record<string, FirestoreValue> }>;
      nextPageToken?: string;
    };
    for (const d of json.documents || []) {
      const parts = d.name.split('/');
      const id = decodeURIComponent(parts[parts.length - 1] || '');
      if (id) {
        results.push({ id, data: decodeFirestoreFields(d.fields || {}) });
      }
    }
    pageToken = json.nextPageToken || '';
    pages++;
  } while (pageToken && pages < 10);

  return results;
}

export async function hydrateAccountSnapshotViaRest(
  projectId: string,
  idToken: string,
  userId: string
): Promise<{
  productivity: RemoteProductivityDoc | null;
  preferences: WorkspacePreferencesDoc | null;
  events: CalendarEvent[];
}> {
  const [prodRaw, prefRaw, eventsRaw] = await Promise.all([
    getRestDoc(projectId, idToken, ['users', userId, 'productivity', 'snapshot']),
    getRestDoc(projectId, idToken, ['users', userId, 'preferences', 'workspace']),
    listRestCollection(projectId, idToken, ['users', userId, 'events']),
  ]);

  let productivity: RemoteProductivityDoc | null = null;
  if (prodRaw?.data && typeof prodRaw.updatedAt === 'number') {
    productivity = {
      data: prodRaw.data as Record<string, unknown>,
      updatedAt: prodRaw.updatedAt,
    };
  }

  let preferences: WorkspacePreferencesDoc | null = null;
  if (prefRaw && typeof prefRaw.updatedAt === 'number') {
    preferences = {
      categories: Array.isArray(prefRaw.categories) ? (prefRaw.categories as CalendarCategory[]) : undefined,
      weekStartsOnMonday:
        typeof prefRaw.weekStartsOnMonday === 'boolean' ? prefRaw.weekStartsOnMonday : undefined,
      updatedAt: prefRaw.updatedAt,
    };
  }

  const events: CalendarEvent[] = eventsRaw.map((docItem) => ({
    ...(docItem.data as unknown as CalendarEvent),
    id: docItem.id,
  }));

  return { productivity, preferences, events };
}
