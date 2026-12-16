import type { HealthDayLog } from '../types/productivity';
import { addDays } from './fitnessMetrics';

type TrackingField = 'weightKg' | 'sleepHours' | 'steps' | 'waterMl';
export type TrackingDraft = { date: string; field: TrackingField; value: number };

export function normalizeDiaryQuestion(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').trim();
}

export function conversationalReply(question: string, lang: 'vi' | 'en') {
  const q = normalizeDiaryQuestion(question).replace(/[!?.]+$/g, '').trim();
  if (/^(hi|hello|hey|chao|chao ban|xin chao|alo)( zenox| ai)?$/.test(q)) {
    return lang === 'vi'
      ? 'Chào bạn! Hôm nay bạn muốn ghi nhanh số liệu, xem lịch hay nhìn lại tiến độ?'
      : 'Hi! Would you like to log something, check your schedule, or review your progress?';
  }
  if (/^(cam on|cam on ban|thanks|thank you|thank you zenox)$/.test(q)) {
    return lang === 'vi' ? 'Không có gì!' : 'You’re welcome!';
  }
  return undefined;
}

/** Capture explicit, single-metric commands. The caller previews the value before any write. */
export function parseTrackingDraft(question: string, today: string): TrackingDraft | undefined {
  const normalized = normalizeDiaryQuestion(question).replace(/!$/, '').replace(/(\d)\.$/, '$1');
  const command = /^(?:ghi(?: lai)?|luu|log|record)\s+(?:(hom nay|hom qua|today|yesterday)\s+)?(.+?)(?:\s+(hom nay|hom qua|today|yesterday))?$/.exec(normalized);
  if (!command || (command[1] && command[3])) return;
  const date = /hom qua|yesterday/.test(command[1] ?? command[3] ?? '') ? addDays(today, -1) : today;
  const entry = command[2];
  const weight = /^(?:can(?: nang)?|weight)\s+(\d{1,3}(?:[.,]\d{1,2})?)\s*kg$/.exec(entry);
  const sleep = /^(?:ngu|sleep)\s+(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:gio|tieng|h|hours?)(?:\s+(\d{1,2})\s*(?:phut|m|min|minutes?))?$/.exec(entry);
  const steps = /^(?:(?:buoc chan|steps)\s+)?(\d{1,6})\s*(?:buoc|steps)$/.exec(entry);
  const water = /^(?:uong(?: nuoc)?|nuoc|water)\s+(\d{1,5}(?:[.,]\d{1,2})?)\s*(ml|l|lit)$/.exec(entry);
  const decimal = (value: string) => Number(value.replace(',', '.'));
  if (weight) {
    const value = decimal(weight[1]);
    if (value >= 10 && value <= 500) return { date, field: 'weightKg', value };
  } else if (sleep) {
    const hours = decimal(sleep[1]);
    const minutes = Number(sleep[2] ?? 0);
    const value = hours + minutes / 60;
    if (minutes < 60 && (!minutes || Number.isInteger(hours)) && value > 0 && value <= 24) {
      return { date, field: 'sleepHours', value };
    }
  } else if (steps) {
    return { date, field: 'steps', value: Number(steps[1]) };
  } else if (water) {
    const value = decimal(water[1]) * (water[2] === 'ml' ? 1 : 1000);
    if (Number.isInteger(value) && value >= 0 && value <= 20000) return { date, field: 'waterMl', value };
  }
  return undefined;
}

export function trackingPatch(draft: TrackingDraft, existing?: HealthDayLog): HealthDayLog {
  return { date: draft.date, source: existing?.source ?? 'manual', [draft.field]: draft.value };
}

export function describeTracking(draft: TrackingDraft, lang: 'en' | 'vi') {
  const labels = {
    weightKg: ['Cân nặng', 'Weight', 'kg', 'kg'],
    sleepHours: ['Giấc ngủ', 'Sleep', 'giờ', 'h'],
    steps: ['Số bước', 'Steps', 'bước', 'steps'],
    waterMl: ['Tổng nước uống', 'Total water', 'ml', 'ml'],
  };
  const [viLabel, enLabel, viUnit, enUnit] = labels[draft.field];
  const value = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(draft.value);
  return lang === 'vi'
    ? viLabel + ' · ' + value + ' ' + viUnit + ' · ' + draft.date.split('-').reverse().join('/')
    : enLabel + ' · ' + value + ' ' + enUnit + ' · ' + draft.date;
}
