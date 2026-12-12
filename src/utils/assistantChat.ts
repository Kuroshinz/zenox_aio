import { auditTotals, type AuditSnapshot } from './personalAudit';

export const CHAT_MAX_THREADS = 20;
export const CHAT_MAX_MESSAGES = 100;
export const CHAT_MAX_QUESTION = 1000;
export const CHAT_CONTEXT_MESSAGES = 6;

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'local';
  text: string;
  createdAt: number;
  status?: 'pending' | 'failed' | 'sent';
}
export interface ChatThread {
  id: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
}

export const chatStorageKey = (uid: string) => 'zenox_assistant_chat:' + encodeURIComponent(uid);
export const chatId = () => globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);

export function parseChatHistory(raw: string | null): ChatThread[] {
  try {
    const parsed = JSON.parse(raw ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((t: any) => t && typeof t.id === 'string' && typeof t.title === 'string' &&
      Number.isFinite(t.updatedAt) && Array.isArray(t.messages) && t.messages.every((m: any) =>
        m && typeof m.id === 'string' && ['user','assistant','local'].includes(m.role) &&
        typeof m.text === 'string' && Number.isFinite(m.createdAt)))
      .map((t: ChatThread) => ({ ...t, messages: t.messages.map(m => m.status === 'pending' ? { ...m, status: 'failed' as const } : m) }));
  } catch { return []; }
}

export function readChatHistory(uid: string, storage: Pick<Storage,'getItem'> = localStorage): ChatThread[] {
  if (!uid) return [];
  try { return parseChatHistory(storage.getItem(chatStorageKey(uid))); } catch { return []; }
}
export function writeChatHistory(uid: string, threads: ChatThread[], storage: Pick<Storage,'setItem'> = localStorage) {
  if (!uid) return false;
  try { storage.setItem(chatStorageKey(uid), JSON.stringify(threads)); return true; } catch { return false; }
}

export function chatContext(messages: ChatMessage[]) {
  return messages.filter(m => m.role !== 'local' && m.status !== 'failed' && m.status !== 'pending')
    .slice(-CHAT_CONTEXT_MESSAGES).map(m => ({ role: m.role as 'user' | 'assistant', text: m.text.slice(0, 1000) }));
}

export function localDiaryReview(snapshot: AuditSnapshot, lang: 'vi' | 'en'): string {
  const t = auditTotals(snapshot);
  return lang === 'vi'
    ? `${snapshot.days} ngày đã qua: ${t.workouts} buổi tập được ghi, ${t.sets} hiệp làm việc hợp lệ, ${t.missingEffort} hiệp thiếu RIR/RPE.\nGiấc ngủ: ${t.sleep}/${snapshot.days} ngày có dữ liệu; dinh dưỡng: ${t.meals}/${snapshot.days} ngày.\nHiện có ${snapshot.overdueTasks} việc quá hạn, ${snapshot.calendarOverlap} cặp lịch hôm nay trùng giờ.\nNgày không có bản ghi không đồng nghĩa với ngày bỏ tập hay bỏ bữa.`
    : `Past ${snapshot.days} days: ${t.workouts} recorded workouts, ${t.sets} valid working sets, ${t.missingEffort} sets without valid RIR/RPE.\nSleep: ${t.sleep}/${snapshot.days} days recorded; nutrition: ${t.meals}/${snapshot.days}.\nCurrently ${snapshot.overdueTasks} overdue tasks and ${snapshot.calendarOverlap} overlapping pairs today. Blank days do not mean skipped activities.`;
}
