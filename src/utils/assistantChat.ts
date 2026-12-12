import { auditTotals, type AuditSnapshot } from './personalAudit';

export const CHAT_MAX_THREADS = 20;
export const CHAT_MAX_MESSAGES = 100;
export const CHAT_MAX_QUESTION = 1000;
export const CHAT_CONTEXT_MESSAGES = 6;

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'local' | 'hybrid' | 'local-model';
  text: string;
  createdAt: number;
  evidence?: string;
  status?: 'pending' | 'failed' | 'sent' | 'local';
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
        m && typeof m.id === 'string' && ['user','assistant','local','hybrid','local-model'].includes(m.role) &&
        typeof m.text === 'string' && (m.evidence === undefined || typeof m.evidence === 'string') && Number.isFinite(m.createdAt)))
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
  return messages.filter(m => (m.role === 'user' || m.role === 'assistant') && m.status !== 'failed' && m.status !== 'pending' && m.status !== 'local')
    .slice(-CHAT_CONTEXT_MESSAGES).map(m => ({ role: m.role as 'user' | 'assistant', text: m.text.slice(0, 1000) }));
}

export function localDiaryReview(snapshot: AuditSnapshot, lang: 'vi' | 'en'): string {
  const t = auditTotals(snapshot);
  return lang === 'vi'
    ? `${snapshot.days} ngày đã qua: ${t.workouts} buổi tập được ghi, ${t.sets} hiệp làm việc hợp lệ, ${t.missingEffort} hiệp thiếu RIR/RPE.\nGiấc ngủ: ${t.sleep}/${snapshot.days} ngày có dữ liệu; dinh dưỡng: ${t.meals}/${snapshot.days} ngày.\nHiện có ${snapshot.overdueTasks} việc quá hạn, ${snapshot.calendarOverlap} cặp lịch hôm nay trùng giờ.\nNgày không có bản ghi không đồng nghĩa với ngày bỏ tập hay bỏ bữa.`
    : `Past ${snapshot.days} days: ${t.workouts} recorded workouts, ${t.sets} valid working sets, ${t.missingEffort} sets without valid RIR/RPE.\nSleep: ${t.sleep}/${snapshot.days} days recorded; nutrition: ${t.meals}/${snapshot.days}.\nCurrently ${snapshot.overdueTasks} overdue tasks and ${snapshot.calendarOverlap} overlapping pairs today. Blank days do not mean skipped activities.`;
}

/** Select a factual local answer using broad topic words only; never send the question to Gemini Free. */
export function localDiaryAnswer(snapshot: AuditSnapshot, question: string, lang: 'vi' | 'en'): string {
  const normalized = question.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d');
  const t = auditTotals(snapshot);
  const vi = lang === 'vi';
  if (/\b(lich|deadline|qua han|cong viec|nhiem vu|schedule|overdue|task)\b/.test(normalized))
    return vi ? `Hiện có ${snapshot.overdueTasks} việc quá hạn và ${snapshot.calendarOverlap} cặp lịch trùng giờ hôm nay. Hãy kiểm tra các mục này trong Lịch và Nhiệm vụ; trùng giờ có thể là chủ ý.` : `There are ${snapshot.overdueTasks} overdue tasks and ${snapshot.calendarOverlap} overlapping pairs today. Review these in Tasks and Calendar; overlaps may be intentional.`;
  if (/\b(tap|gym|hiep|rir|rpe|reps|ta|workout|training|sets)\b/.test(normalized))
    return vi ? `${snapshot.days} ngày qua có ${t.workouts} buổi được ghi, ${t.sets} hiệp làm việc hợp lệ, ${t.missingEffort} hiệp thiếu RIR/RPE hợp lệ và ${t.invalidSets} hiệp cần kiểm tra tạ/reps. Dữ liệu trống không đồng nghĩa với bỏ tập; không thể kết luận kỹ thuật hoặc tiến bộ từ số lượng bản ghi.` : `${snapshot.days} days: ${t.workouts} logged workouts, ${t.sets} valid working sets, ${t.missingEffort} missing valid RIR/RPE, ${t.invalidSets} sets to review. Missing logs do not prove skipped workouts or lifting progress.`;
  if (/\b(ngu|phuc hoi|sleep|recovery)\b/.test(normalized))
    return vi ? `Giấc ngủ có bản ghi ${t.sleep}/${snapshot.days} ngày; có ${t.checkins} check-in. Ngày trống chưa biết bạn ngủ thế nào.` : `Sleep recorded on ${t.sleep}/${snapshot.days} days; ${t.checkins} check-ins. Blank days tell us nothing about sleep quality.`;
  if (/\b(an|dinh duong|macro|bua|meal|nutrition|food)\b/.test(normalized))
    return vi ? `Nhật ký dinh dưỡng có bản ghi ${t.meals}/${snapshot.days} ngày. Chỉ từ mức độ đầy đủ của bản ghi không thể kết luận về chế độ ăn.` : `Nutrition recorded on ${t.meals}/${snapshot.days} days. Record coverage alone cannot establish eating patterns.`;
  return (vi ? 'Chưa nhận diện được câu hỏi cụ thể. Đây là số liệu nhật ký hiện có:\n' : 'No specific supported topic recognized. Here is the available diary evidence:\n') + localDiaryReview(snapshot,lang);
}
