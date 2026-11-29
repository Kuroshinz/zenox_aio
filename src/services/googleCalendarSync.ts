import { clearAccessToken } from './auth';
import { accountStorage } from './accountStorage';
import { CalendarEvent } from '../types/calendar';

export class GoogleAuthExpiredError extends Error {
  code = 'GOOGLE_AUTH_EXPIRED';
  status = 401;
  constructor(message?: string) {
    super(
      message ||
        'Phiên xác thực Google Calendar đã hết hạn. Vui lòng kết nối lại để tiếp tục đồng bộ.'
    );
    this.name = 'GoogleAuthExpiredError';
  }
}

export interface GoogleCalendarApiItem {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: {
    dateTime?: string;
    date?: string;
  };
  end?: {
    dateTime?: string;
    date?: string;
  };
  hangoutLink?: string;
  recurrence?: string[];
  recurringEventId?: string;
  updated?: string;
  status?: string;
  attendees?: Array<{ email: string; displayName?: string; responseStatus?: string }>;
}

export type GoogleSyncOutboxOp =
  | {
      kind: 'delete';
      googleEventId: string;
      localId?: string;
      timestamp: number;
    }
  | {
      kind: 'upsert';
      eventId: string;
      googleEventId?: string;
      eventSnapshot: CalendarEvent;
      timestamp: number;
    };

const GOOGLE_SYNC_OUTBOX_KEY = 'zenox_google_sync_outbox';

function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatLocalTime(d: Date): string {
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${min}`;
}

function formatLocalIsoOffset(d: Date): string {
  const offsetMinutes = -d.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absMin = Math.abs(offsetMinutes);
  const hh = String(Math.floor(absMin / 60)).padStart(2, '0');
  const mm = String(absMin % 60).padStart(2, '0');
  return `${sign}${hh}:${mm}`;
}

function addDaysToDateStr(dateStr: string, days: number): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  d.setDate(d.getDate() + days);
  return formatLocalDate(d);
}

/** Extract Google Calendar API event ID from either a CalendarEvent or raw event ID string. */
export function getGoogleEventId(eventOrId: CalendarEvent | string): string | null {
  if (typeof eventOrId === 'string') {
    return eventOrId.startsWith('gcal-') ? eventOrId.slice(5) : null;
  }
  if (eventOrId.googleEventId) return eventOrId.googleEventId;
  if (eventOrId.id.startsWith('gcal-')) return eventOrId.id.slice(5);
  return null;
}

/** Return the inclusive [windowStart, windowEnd] YYYY-MM-DD bounds used by fetchGoogleCalendarEvents. */
export function getDefaultGoogleSyncWindow(nowMs: number = Date.now()): {
  windowStart: string;
  windowEnd: string;
  timeMinIso: string;
  timeMaxIso: string;
} {
  const minDate = new Date(nowMs - 30 * 24 * 60 * 60 * 1000);
  const maxDate = new Date(nowMs + 90 * 24 * 60 * 60 * 1000);
  return {
    windowStart: formatLocalDate(minDate),
    windowEnd: formatLocalDate(maxDate),
    timeMinIso: minDate.toISOString(),
    timeMaxIso: maxDate.toISOString(),
  };
}

export function buildGoogleCalendarPayload(event: CalendarEvent): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    summary: event.title,
    description: event.description || '',
    location: event.location || '',
  };

  if (event.allDay) {
    const endInclusive = event.endDate || event.startDate;
    payload.start = { date: event.startDate };
    // Google Calendar all-day end.date is exclusive (+1 day)
    payload.end = { date: addDaysToDateStr(endInclusive, 1) };
  } else {
    const startTime = event.startTime || '09:00';
    const endDate = event.endDate || event.startDate;
    const endTime = event.endTime || '10:00';
    const [sy, sm, sd] = event.startDate.split('-').map(Number);
    const [sh, smin] = startTime.split(':').map(Number);
    const offset = formatLocalIsoOffset(new Date(sy || 2026, (sm || 1) - 1, sd || 1, sh || 9, smin || 0));
    const timeZone =
      (typeof Intl !== 'undefined' && Intl.DateTimeFormat().resolvedOptions().timeZone) ||
      'Asia/Ho_Chi_Minh';
    payload.start = {
      dateTime: `${event.startDate}T${startTime}:00${offset}`,
      timeZone,
    };
    payload.end = {
      dateTime: `${endDate}T${endTime}:00${offset}`,
      timeZone,
    };
  }

  if (event.recurrence && event.recurrence !== 'none') {
    const rruleMap: Record<string, string> = {
      daily: 'RRULE:FREQ=DAILY',
      weekly: 'RRULE:FREQ=WEEKLY',
      weekdays: 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
      monthly: 'RRULE:FREQ=MONTHLY',
      yearly: 'RRULE:FREQ=YEARLY',
    };
    if (rruleMap[event.recurrence]) {
      payload.recurrence = [rruleMap[event.recurrence]];
    }
  }

  if (event.guests && event.guests.length > 0) {
    payload.attendees = event.guests.map((g) => ({ email: g.email }));
  }

  return payload;
}

/**
 * Fetch events from user's primary Google Calendar across up to 5 paginated chunks.
 */
export async function fetchGoogleCalendarEvents(accessToken: string): Promise<CalendarEvent[]> {
  try {
    const { timeMinIso, timeMaxIso } = getDefaultGoogleSyncWindow();
    const collectedItems: GoogleCalendarApiItem[] = [];
    let pageToken: string | undefined;
    let pageCount = 0;

    do {
      const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
      url.searchParams.set('singleEvents', 'true');
      url.searchParams.set('orderBy', 'startTime');
      url.searchParams.set('showDeleted', 'false');
      url.searchParams.set('timeMin', timeMinIso);
      url.searchParams.set('timeMax', timeMaxIso);
      url.searchParams.set('maxResults', '2500');
      if (pageToken) {
        url.searchParams.set('pageToken', pageToken);
      }

      const res = await fetch(url.toString(), {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
      });

      if (!res.ok) {
        let detailMsg = `Google Calendar API Error: ${res.status}`;
        try {
          const errJson = await res.json();
          if (errJson?.error?.message) {
            detailMsg = errJson.error.message;
          }
        } catch {
          const raw = await res.text();
          if (raw) detailMsg = raw;
        }
        console.error('Google Calendar fetch error:', detailMsg);

        if (
          res.status === 401 ||
          detailMsg.toLowerCase().includes('invalid authentication credentials') ||
          detailMsg.toLowerCase().includes('unauthenticated')
        ) {
          clearAccessToken();
          throw new GoogleAuthExpiredError(
            'Phiên xác thực Google Calendar đã hết hạn. Vui lòng kết nối lại để tiếp tục đồng bộ hai chiều.'
          );
        }

        if (res.status === 403 && detailMsg.toLowerCase().includes('has not been used')) {
          throw new Error(
            'Dự án Google Cloud của bạn chưa BẬT Google Calendar API. Hãy vào Google Cloud Console > APIs & Services > Library > tìm "Google Calendar API" và bấm ENABLE (BẬT).'
          );
        }
        throw new Error(detailMsg);
      }

      const data = await res.json();
      const items: GoogleCalendarApiItem[] = data.items || [];
      collectedItems.push(...items);
      pageToken = data.nextPageToken;
      pageCount++;
    } while (pageToken && pageCount < 5);

    const activeItems = collectedItems.filter(
      (item) => item && item.status !== 'cancelled' && (item.start?.dateTime || item.start?.date)
    );

    return activeItems.map((item) => {
      const isAllDay = Boolean(item.start?.date && !item.start?.dateTime);
      let startDate = item.start?.date || '';
      let startTime = '09:00';

      if (item.start?.dateTime) {
        const dt = new Date(item.start.dateTime);
        startDate = formatLocalDate(dt);
        startTime = formatLocalTime(dt);
      }

      let endDate = item.end?.date || startDate;
      let endTime = '10:00';
      if (item.end?.dateTime) {
        const dt = new Date(item.end.dateTime);
        endDate = formatLocalDate(dt);
        endTime = formatLocalTime(dt);
      } else if (isAllDay && item.end?.date && item.start?.date) {
        const startParts = item.start.date.split('-').map(Number);
        const endParts = item.end.date.split('-').map(Number);
        const startD = new Date(startParts[0], startParts[1] - 1, startParts[2]);
        const endD = new Date(endParts[0], endParts[1] - 1, endParts[2]);
        const diffDays = Math.round((endD.getTime() - startD.getTime()) / (1000 * 60 * 60 * 24));

        if (diffDays <= 1) {
          endDate = startDate;
        } else {
          endD.setDate(endD.getDate() - 1);
          endDate = formatLocalDate(endD);
        }
      }

      let parsedRecurrence: CalendarEvent['recurrence'];
      if (Array.isArray(item.recurrence)) {
        const rruleLine = item.recurrence.find((r) => r.toUpperCase().startsWith('RRULE:'));
        if (rruleLine) {
          const upper = rruleLine.toUpperCase();
          if (upper.includes('FREQ=DAILY')) parsedRecurrence = 'daily';
          else if (upper.includes('FREQ=WEEKLY') && upper.includes('BYDAY=MO,TU,WE,TH,FR')) parsedRecurrence = 'weekdays';
          else if (upper.includes('FREQ=WEEKLY')) parsedRecurrence = 'weekly';
          else if (upper.includes('FREQ=MONTHLY')) parsedRecurrence = 'monthly';
          else if (upper.includes('FREQ=YEARLY')) parsedRecurrence = 'yearly';
        }
      }

      return {
        id: `gcal-${item.id}`,
        googleEventId: item.id,
        title: item.summary || '(Không có tiêu đề)',
        description: item.description,
        location: item.location,
        startDate,
        startTime,
        endDate,
        endTime,
        allDay: isAllDay,
        calendarId: 'personal',
        color: '#039BE5',
        meetUrl: item.hangoutLink,
        recurrence: parsedRecurrence,
        recurringEventId: item.recurringEventId,
        type: 'event',
        guests: item.attendees?.map((a) => ({
          email: a.email,
          name: a.displayName,
          status: (a.responseStatus === 'accepted' ? 'accepted' : 'tentative') as 'accepted' | 'tentative',
        })),
        createdAt: Date.now(),
        updatedAt: item.updated ? Date.parse(item.updated) : Date.now(),
      };
    });
  } catch (error) {
    console.error('Failed to fetch from Google Calendar:', error);
    throw error;
  }
}

/**
 * Push a new event to Google Calendar and return the assigned Google event ID.
 */
export async function createGoogleCalendarEvent(
  accessToken: string,
  event: CalendarEvent
): Promise<string | null> {
  try {
    const payload = buildGoogleCalendarPayload(event);
    const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      if (res.status === 401) {
        clearAccessToken();
      }
      throw new Error(`Failed to create event on Google Calendar: ${res.status}`);
    }

    const data = await res.json();
    return data.id || null;
  } catch (error) {
    console.error('Failed to create event on Google Calendar:', error);
    return null;
  }
}

/**
 * Update an existing event on Google Calendar via PATCH.
 */
export async function updateGoogleCalendarEvent(
  accessToken: string,
  googleEventId: string,
  event: CalendarEvent
): Promise<'ok' | 'not_found' | 'error'> {
  try {
    const cleanId = googleEventId.startsWith('gcal-') ? googleEventId.slice(5) : googleEventId;
    const payload = buildGoogleCalendarPayload(event);
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(cleanId)}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );

    if (res.status === 401) {
      clearAccessToken();
      return 'error';
    }
    if (res.status === 404 || res.status === 410) {
      return 'not_found';
    }
    return res.ok ? 'ok' : 'error';
  } catch (error) {
    console.error('Failed to update event on Google Calendar:', error);
    return 'error';
  }
}

/**
 * Delete an event from Google Calendar (treats 404 and 410 Gone as already removed).
 */
export async function deleteGoogleCalendarEvent(
  accessToken: string,
  eventId: string
): Promise<boolean> {
  try {
    const cleanId = eventId.startsWith('gcal-') ? eventId.slice(5) : eventId;
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(cleanId)}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );
    if (res.status === 401) {
      clearAccessToken();
      return false;
    }
    return res.ok || res.status === 404 || res.status === 410;
  } catch (error) {
    console.error('Failed to delete event from Google Calendar:', error);
    return false;
  }
}

export function readGoogleSyncOutbox(uid?: string): GoogleSyncOutboxOp[] {
  try {
    const raw = accountStorage.getItem(GOOGLE_SYNC_OUTBOX_KEY, uid);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeGoogleSyncOutbox(ops: GoogleSyncOutboxOp[], uid?: string): void {
  try {
    if (ops.length === 0) {
      accountStorage.removeItem(GOOGLE_SYNC_OUTBOX_KEY, uid);
    } else {
      accountStorage.setItem(GOOGLE_SYNC_OUTBOX_KEY, JSON.stringify(ops), uid);
    }
  } catch {}
}

/**
 * Enqueue a pending delete or upsert to replay on next online Google sync.
 * Deletes supersede earlier upserts for the same event so deleted items never get recreated.
 */
export function enqueueGoogleSyncOp(op: GoogleSyncOutboxOp, uid?: string): void {
  const existing = readGoogleSyncOutbox(uid);
  const filtered = existing.filter((item) => {
    if (op.kind === 'delete') {
      if (item.kind === 'delete') {
        return item.googleEventId !== op.googleEventId;
      }
      const sameGoogle = item.googleEventId && item.googleEventId === op.googleEventId;
      const sameLocal = op.localId && item.eventId === op.localId;
      return !sameGoogle && !sameLocal;
    }
    // op.kind === 'upsert'
    if (item.kind === 'upsert') {
      return item.eventId !== op.eventId;
    }
    return true;
  });
  filtered.push(op);
  writeGoogleSyncOutbox(filtered.slice(-100), uid);
}

/** Return Google IDs / local IDs with pending deletes so pull reconciliation will not resurrect them. */
export function getGoogleSyncPendingDeletes(uid?: string): Set<string> {
  const out = new Set<string>();
  for (const op of readGoogleSyncOutbox(uid)) {
    if (op.kind === 'delete') {
      out.add(op.googleEventId);
      out.add(`gcal-${op.googleEventId}`);
      if (op.localId) out.add(op.localId);
    }
  }
  return out;
}

/**
 * Flush queued offline Google Calendar deletes/updates/creates BEFORE pulling Google state.
 */
export async function flushGoogleSyncOutbox(
  accessToken: string,
  uid?: string
): Promise<{ linkedIds: Record<string, string>; remaining: number }> {
  const ops = readGoogleSyncOutbox(uid);
  if (ops.length === 0) return { linkedIds: {}, remaining: 0 };

  const remainingOps: GoogleSyncOutboxOp[] = [];
  const linkedIds: Record<string, string> = {};

  for (const op of ops) {
    if (op.kind === 'delete') {
      const ok = await deleteGoogleCalendarEvent(accessToken, op.googleEventId);
      if (!ok) remainingOps.push(op);
      continue;
    }

    const gId = op.googleEventId || getGoogleEventId(op.eventSnapshot);
    if (gId) {
      const status = await updateGoogleCalendarEvent(accessToken, gId, op.eventSnapshot);
      if (status === 'error') {
        remainingOps.push(op);
      }
      // If 'ok' or 'not_found' (deleted on Google), drop op cleanly
    } else {
      const createdId = await createGoogleCalendarEvent(accessToken, op.eventSnapshot);
      if (createdId) {
        linkedIds[op.eventId] = createdId;
      } else {
        remainingOps.push(op);
      }
    }
  }

  writeGoogleSyncOutbox(remainingOps, uid);
  return { linkedIds, remaining: remainingOps.length };
}
