import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, MessageCircle, Plus, Send } from 'lucide-react';
import { useAssistantProvider, providerName } from '../../hooks/useAssistantProvider';
import { auth } from '../../services/auth';
import { auditFindings, buildPersonalAudit, parseAuditResult, type AuditData, type AuditDays } from '../../utils/personalAudit';
import { CHAT_MAX_MESSAGES, CHAT_MAX_QUESTION, CHAT_MAX_THREADS, chatContext, chatId, localDiaryAnswer, localDiaryReview, readChatHistory, writeChatHistory, type ChatMessage, type ChatThread } from '../../utils/assistantChat';

type Props = AuditData & { accountUid: string; firebaseUid?: string; today: string; lang: 'vi' | 'en'; onClose: () => void };

export function AssistantChat({accountUid, firebaseUid, today, lang, onClose, ...data}: Props) {
  const vi = lang === 'vi';
  const providerStatus = useAssistantProvider(true);
  const freeMode = providerStatus?.mode === 'free';
  const providerLabel = providerName(providerStatus?.provider) + (freeMode ? ' Free' : '');
  const [threads, setThreads] = useState(() => readChatHistory(accountUid));
  const [selected, setSelected] = useState(() => threads[0]?.id ?? '');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [days, setDays] = useState<AuditDays>(14);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [storageError, setStorageError] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);
  const live = useRef(true);
  const current = threads.find(t => t.id === selected);
  const messages = current?.messages ?? [];
  const snapshot = useMemo(() => buildPersonalAudit(data,today,days),
    [today,days,data.events,data.tasks,data.logs,data.workouts,data.meals,data.bodyPoints,data.checkins]);
  const context = chatContext(messages);

  useEffect(() => {
    live.current = true;
    dialog.current?.showModal();
    return () => { live.current = false; controller.current?.abort(); };
  }, []);
  useEffect(() => { end.current?.scrollIntoView({block:'end'}); }, [selected,messages.length,busy]);

  const persist = (next: ChatThread[]) => {
    setThreads(next);
    setStorageError(!writeChatHistory(accountUid,next));
  };
  const upsert = (thread: ChatThread, base = threads) => [thread,...base.filter(t=>t.id!==thread.id)];
  const makeThread = (title: string): ChatThread => ({id:chatId(), title, updatedAt:Date.now(), messages:[]});
  const capacity = (count: number) => {
    if ((!current && threads.length >= CHAT_MAX_THREADS) || messages.length + count > CHAT_MAX_MESSAGES) {
      setError('capacity'); return false;
    }
    return true;
  };
  const newChat = () => { setSelected(''); setDraft(''); setError(''); setHistoryOpen(false); };
  const showLocal = () => {
    if (busy || !capacity(1)) return;
    const thread = current ?? makeThread(vi ? 'Tóm tắt nhật ký' : 'Diary review');
    const message: ChatMessage = {id:chatId(),role:'local',text:localDiaryReview(snapshot,lang),createdAt:Date.now()};
    const next = {...thread,updatedAt:Date.now(),messages:[...thread.messages,message]};
    setSelected(next.id); persist(upsert(next)); setError('');
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const question = draft.trim();
    if (!question || busy || !capacity(2)) return;
    const thread = current ?? makeThread(question.slice(0,60));
    const pending: ChatMessage = {id:chatId(),role:'user',text:question,createdAt:Date.now(),status:'pending'};
    const writing = {...thread,updatedAt:Date.now(),messages:[...thread.messages,pending]};
    const base = upsert(writing);
    setSelected(thread.id); persist(base); setDraft(''); setBusy(true); setError('');
    const abort = new AbortController(); controller.current = abort;
    const finish = (reply?: string, role: ChatMessage['role'] = 'assistant') => {
      if (!live.current) return;
      const next: ChatThread = {...writing,updatedAt:Date.now(),messages:[
        ...writing.messages.map(m=>m.id===pending.id?{...m,status:reply?(freeMode?'local' as const:'sent' as const):'failed' as const}:m),
        ...(reply?[{id:chatId(),role,text:reply,createdAt:Date.now()}]:[])
      ]};
      persist(upsert(next,base));
    };
    try {
      if (freeMode && !providerStatus?.configured) {
        finish(localDiaryAnswer(snapshot,question,lang), 'local');
        return;
      }
      const user = auth.currentUser;
      if (!user || !firebaseUid || user.uid !== firebaseUid) throw Error('sign_in');
      if (!providerStatus?.provider || !providerStatus.configured) throw Error('not_configured');
      const token = await user.getIdToken();
      if (abort.signal.aborted) return;
      const timeout = setTimeout(()=>abort.abort(),35000);
      try {
        const response = await fetch('/api/personal-audit',{
          method:'POST', headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
          body:JSON.stringify(freeMode ? {lang,consent:true,provider:'gemini',mode:'free'} : {snapshot,lang,consent:true,provider:providerStatus.provider,chat:{question,history:context}}), signal:abort.signal,
        });
        const value = await response.json().catch(()=>null);
        if (!response.ok) throw Error(value?.error || 'model_unavailable');
        const parsed = parseAuditResult(value,freeMode ? [] : auditFindings(snapshot));
        if (!parsed) throw Error('model_unavailable');
        finish(freeMode ? (vi ? 'Đối chiếu nhật ký trên thiết bị (không gửi dữ liệu cá nhân):\n' : 'On-device diary review (no personal data sent):\n') + localDiaryAnswer(snapshot,question,lang) + (vi ? '\n\nGemini Free — giải thích chung, không đọc câu hỏi:\n' : '\n\nGemini Free — general explanation, not reading the question:\n') + parsed.summary : parsed.summary, freeMode ? 'hybrid' : 'assistant');
      } finally { clearTimeout(timeout); }
    } catch (err) {
      if (freeMode) {
        finish(localDiaryAnswer(snapshot,question,lang) + (vi ? '\n\nGemini Free hiện chưa khả dụng; kết quả trên được tính cục bộ.' : '\n\nGemini Free is unavailable; the result above is local.'), 'local');
      } else {
        finish();
        if (live.current) { setError(err instanceof Error ? err.message : 'model_unavailable'); setDraft(question); }
      }
    } finally { if (live.current) setBusy(false); controller.current=null; }
  };
  const closeChat = () => { dialog.current?.close(); onClose(); };
  const errorText = error === 'sign_in' ? (vi?'Cần đăng nhập Firebase được xác thực để chat AI.':'Verified Firebase sign-in is required.')
    : error === 'not_configured' ? (vi?'AI chưa được cấu hình trên máy chủ. Câu hỏi đã lưu, bạn có thể dùng tóm tắt cục bộ.':'Server AI is not configured. Your question was saved; local review is available.')
    : error === 'provider_changed' ? (vi?'Cấu hình dịch vụ AI đã thay đổi. Mở lại chat và kiểm tra trước khi gửi.':'AI provider changed. Reopen chat before sending.')
    : error === 'not_allowed' ? (vi?'Tài khoản chưa được cấp quyền AI.':'This account is not enabled for AI.')
    : error === 'rate_limited' ? (vi?'Chờ 30 giây rồi thử lại.':'Wait 30 seconds before trying again.')
    : error === 'capacity' ? (vi?'Đã đạt giới hạn lưu trên thiết bị. Xóa một cuộc trò chuyện hoặc mở cuộc chat khác nếu còn chỗ.':'Device history limit reached. Remove a conversation or open another if space remains.')
    : (vi?'Không nhận được phản hồi AI. Câu hỏi đã được lưu; hãy thử lại.':'AI response unavailable. Your question was saved; try again.');

  return createPortal(<dialog ref={dialog} aria-label={vi?'Trò chuyện Zenox AI':'Zenox AI chat'}
    onCancel={e=>{e.preventDefault();closeChat();}}
    className="fixed inset-0 m-auto h-[100dvh] max-h-[100dvh] w-full max-w-3xl rounded-none sm:rounded-2xl bg-white text-slate-900 dark:bg-zinc-950 dark:text-white p-0 backdrop:bg-black/70 overflow-hidden">
    <div className="flex h-full min-h-0 flex-col pt-[var(--zenox-safe-top,0px)] pb-[var(--zenox-safe-bottom,0px)]">
      <header className="flex items-center justify-between gap-1 border-b border-slate-200 px-2 py-1 dark:border-white/10">
        <button type="button" onClick={e=>{e.stopPropagation();closeChat();}} aria-label={vi?'Đóng trò chuyện':'Close chat'} className="grid size-11 shrink-0 place-items-center"><ArrowLeft size={20}/></button>
        <div className="min-w-0 flex-1"><h2 className="text-sm font-bold truncate">Zenox AI</h2><p className="text-xs text-slate-500 dark:text-slate-400 truncate">{providerLabel} · {providerStatus?.configured ? (vi?'Đã cấu hình':'Configured') : (vi?'Chưa xác nhận cấu hình':'Not configured')}</p></div>
        <button type="button" disabled={busy} onClick={()=>setHistoryOpen(!historyOpen)} aria-expanded={historyOpen} className="min-h-11 rounded-lg px-2 text-xs font-semibold">{vi?'Lịch sử':'History'}</button>
        <button type="button" disabled={busy} onClick={newChat} aria-label={vi?'Chat mới':'New chat'} className="grid size-11 shrink-0 place-items-center text-rose-500"><Plus size={22}/></button>
      </header>
      {!providerStatus?.configured && <details className="shrink-0 border-b border-slate-200 px-3 text-xs dark:border-white/10">
        <summary className="cursor-pointer py-2 font-semibold">{vi?'Cấu hình kết nối AI':'AI connection setup'}</summary>
        <div className="max-h-[35dvh] overflow-y-auto space-y-2 pb-3">
          <p>{vi?'Chủ dự án cần đặt các biến trên Vercel. Chỉ hiển thị thông tin Firebase của tài khoản đang đăng nhập. Không nhập khóa Gemini tại đây.':'The project owner must configure Vercel variables. Only the signed-in Firebase account is shown. Never enter a Gemini secret here.'}</p>
          {firebaseUid && auth.currentUser?.uid === firebaseUid ? <>
            <label className="block">ZENOX_AI_ALLOWED_UIDS<input readOnly value={firebaseUid} onFocus={e=>e.target.select()} className="mt-1 w-full rounded-md border border-slate-300 bg-transparent p-2 text-base dark:border-white/20"/></label>
            <label className="block">ZENOX_AI_FIREBASE_API_KEY<input readOnly value={auth.app.options.apiKey ?? ''} onFocus={e=>e.target.select()} className="mt-1 w-full rounded-md border border-slate-300 bg-transparent p-2 text-base dark:border-white/20"/></label>
            <p>{vi?'Dự án Firebase':'Firebase project'}: {auth.app.options.projectId}</p>
          </> : <p>{vi?'Đăng nhập Google và đợi đồng bộ Firebase để hiện UID của bạn.':'Sign in with Google and wait for Firebase sync to see your own UID.'}</p>}
          <p>{vi?'Chế độ Free cần xác nhận dự án chưa bật thanh toán. Chỉ lưu GEMINI_API_KEY dưới dạng Secret trên Vercel.':'Free mode requires an unbilled project. Store GEMINI_API_KEY only as a Vercel Secret.'}</p>
        </div>
      </details>}
      {historyOpen ? <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-2">
        <h3 className="font-bold text-sm">{vi?'Cuộc trò chuyện đã lưu':'Saved conversations'}</h3>
        <p className="text-xs text-slate-500">{vi?'Lưu trên thiết bị này, tách theo tài khoản.':'Stored on this device, separated by account.'}</p>
        {threads.length===0 && <p className="text-sm">{vi?'Chưa có cuộc trò chuyện.':'No conversations yet.'}</p>}
        {threads.map(t=><div key={t.id} className="flex gap-1 rounded-xl border border-slate-200 dark:border-white/10">
          <button type="button" onClick={()=>{setSelected(t.id);setDraft('');setError('');setHistoryOpen(false);}} className="flex-1 min-w-0 text-left p-3 min-h-11">
            <span className="block text-sm font-semibold break-words">{t.title}</span>
            <span className="block text-xs text-slate-500">{new Date(t.updatedAt).toLocaleString(vi?'vi-VN':'en-US')}</span>
          </button>
          <button type="button" className="px-3 min-h-11 text-xs text-rose-500" onClick={()=>{
            if (!window.confirm(vi?'Xóa cuộc trò chuyện này khỏi thiết bị?':'Delete this conversation from this device?')) return;
            persist(threads.filter(x=>x.id!==t.id)); if(selected===t.id)newChat();
          }}>{vi?'Xóa':'Delete'}</button>
        </div>)}
      </div>: <>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-3 py-3 sm:px-6 space-y-3" role="log" aria-live="polite">
          {messages.length===0 && <div className="mx-auto max-w-sm text-center py-5 space-y-2">
            <MessageCircle size={32} className="mx-auto text-rose-500"/>
            <h3 className="font-bold text-lg">{vi?'Hôm nay bạn muốn xem lại điều gì?':'What would you like to review?'}</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">{vi?'Hỏi về số liệu đã ghi, điểm thiếu và lịch trình chưa hợp lý.':'Ask about tracked data, missing entries and scheduling conflicts.'}</p>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              {(vi?['Nhật ký tập có thiếu gì?','Lịch hôm nay có trùng không?','Tôi đã ghi dữ liệu đều chưa?']:['What is missing in my workout logs?','Any scheduling overlaps today?','How complete are my logs?']).map(q=><button key={q} onClick={()=>setDraft(q)} className="min-h-11 rounded-xl border border-slate-200 px-3 text-xs dark:border-white/10">{q}</button>)}
            </div>
          </div>}
          {messages.map(m=><div key={m.id} className={`max-w-[92%] rounded-2xl px-3 py-2.5 whitespace-pre-wrap [overflow-wrap:anywhere] text-sm ${m.role==='user'?'self-end bg-rose-600 text-white':'self-start bg-slate-100 dark:bg-white/10'}`}>
            {m.role!=='user'&&<p className="mb-1 text-[11px] font-semibold opacity-75">{m.role==='local'?(vi?'Đối chiếu cục bộ (không phải AI)':'Local review (not AI)'):m.role==='hybrid'?'Zenox · Gemini Free':'Zenox AI'}</p>}
            {m.text}
            {m.status==='failed'&&<p className="text-xs mt-1 opacity-80">{vi?'Chưa có phản hồi':'No response'}</p>}
          </div>)}
          {busy&&<p role="status" className="text-xs text-slate-500">{vi?'Đang phân tích nhật ký…':'Reviewing diary…'}</p>}
          <div ref={end}/>
        </div>
        <form onSubmit={send} className="border-t border-slate-200 p-3 space-y-2 dark:border-white/10">
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-1 text-xs"><span>{vi?'Nhật ký':'Diary'}</span><select aria-label={vi?'Khoảng dữ liệu':'Data period'} value={days} disabled={busy} onChange={e=>setDays(Number(e.target.value) as AuditDays)} className="min-h-10 rounded-lg border border-slate-200 bg-white px-2 text-base dark:border-white/10 dark:bg-zinc-900">{[7,14,30].map(n=><option key={n} value={n}>{n} {vi?'ngày':'days'}</option>)}</select></label>
            <button type="button" disabled={busy} onClick={showLocal} className="min-h-11 text-xs font-semibold text-rose-600 dark:text-rose-400">{vi?'Tóm tắt cục bộ':'Local review'}</button>
          </div>
          {freeMode && <p className="text-xs text-slate-600 dark:text-slate-300">{vi?'Free: chỉ đối chiếu nhật ký trên thiết bị. Gemini tạo giải thích chung, không đọc câu hỏi hoặc lịch sử của bạn.':'Free: diary review stays on device. Gemini gives general guidance without seeing your question or history.'}</p>}
          {storageError&&<p role="alert" className="text-xs text-amber-600">{vi?'Không lưu được lịch sử trên thiết bị.':'Could not save history on this device.'}</p>}
          {error&&<p role="status" className="text-xs text-amber-700 dark:text-amber-300">{errorText}</p>}
          <details className="text-xs text-slate-500 dark:text-slate-400"><summary className="cursor-pointer py-1">{vi?'Dữ liệu gửi & quyền riêng tư':'Data and privacy'}</summary>
            <p className="py-1">{freeMode ? (vi?'Chỉ gửi yêu cầu giải thích chung cố định và ngôn ngữ. Tin nhắn, lịch sử và nhật ký không được gửi đến Google.':'Only a fixed generic explanation request and language are sent. No messages, history or diary data are sent to Google.') : vi?`Mỗi lần gửi, ${providerLabel} nhận câu hỏi, tối đa 6 tin chat gần đây và số lượng bản ghi Zenox. Không gửi tự động nhật ký gốc. Không nhập thông tin bí mật hay dữ liệu sức khỏe cá nhân. Lịch sử lưu trên thiết bị.`:`Each send shares your question, up to 6 recent chat messages and numeric diary counts with ${providerLabel}. No raw diary is automatically sent. Do not enter secrets or personal health data. History stays on this device.`}</p>
            <pre className="max-h-24 overflow-auto whitespace-pre-wrap break-all">{JSON.stringify(freeMode ? {provider:'gemini',mode:'free',lang,consent:true} : {snapshot,provider:providerStatus?.provider,chat:{question:draft.trim(),history:context}},null,2)}</pre>
          </details>
          <div className="flex items-end gap-2">
            <textarea rows={2} maxLength={CHAT_MAX_QUESTION} disabled={busy} value={draft} onChange={e=>setDraft(e.target.value)} aria-label={vi?'Nhập câu hỏi':'Write a question'} placeholder={vi?'Hỏi về nhật ký của bạn…':'Ask about your diary…'} className="min-w-0 flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-base dark:border-white/10 dark:bg-white/5"/>
            <button type="submit" disabled={busy||!draft.trim()} aria-label={vi?'Đồng ý gửi đến AI':'Consent and send to AI'} className="grid size-12 shrink-0 place-items-center rounded-xl bg-rose-600 text-white disabled:opacity-40"><Send size={20}/></button>
          </div>
          <p className="text-[10px] text-slate-500">{freeMode ? (vi?'Bấm gửi chỉ gọi giải thích chung của Gemini Free.':'Send requests generic Gemini Free guidance only.') : vi?`Bấm gửi là đồng ý gửi dữ liệu nêu trên đến ${providerLabel}. AI có thể sai.`:`Sending consents to sharing the above data with ${providerLabel}. AI can be wrong.`}</p>
        </form>
      </>}
    </div>
  </dialog>,document.body);
}
