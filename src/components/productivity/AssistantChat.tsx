import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, MessageCircle, Plus, Send } from 'lucide-react';
import { buildPersonalAudit, type AuditDays } from '../../utils/personalAudit';
import { CHAT_MAX_MESSAGES, CHAT_MAX_QUESTION, CHAT_MAX_THREADS, chatId, localDiaryReview, readChatHistory, writeChatHistory, type ChatMessage, type ChatThread } from '../../utils/assistantChat';

import { buildLocalModelInput, type LocalModelData } from '../../utils/localModelPrompt';
import { useLocalDiaryModel } from '../../hooks/useLocalDiaryModel';

type Props = LocalModelData & { accountUid: string; firebaseUid?: string; today: string; lang: 'vi' | 'en'; onClose: () => void };

export function AssistantChat({accountUid, today, lang, onClose, ...data}: Props) {
  const vi = lang === 'vi';
  const model=useLocalDiaryModel();
  const [streaming,setStreaming]=useState('');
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
  const live = useRef(true);
  const current = threads.find(t => t.id === selected);
  const messages = current?.messages ?? [];
  const snapshot = useMemo(() => buildPersonalAudit(data,today,days),
    [today,days,data.events,data.tasks,data.logs,data.workouts,data.meals,data.bodyPoints,data.checkins]);

  useEffect(() => {
    live.current = true;
    dialog.current?.showModal();
    return () => { live.current = false; };
  }, []);
  useEffect(() => { end.current?.scrollIntoView({block:'end'}); }, [selected,messages.length,busy,streaming]);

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
    const finish = (reply: string, role: ChatMessage['role'], evidence?:string) => {
      if (!live.current) return;
      const next: ChatThread = {...writing,updatedAt:Date.now(),messages:[
        ...writing.messages.map(m=>m.id===pending.id?{...m,status:'local' as const}:m),
        ...(reply?[{id:chatId(),role,text:reply,createdAt:Date.now(),...(evidence?{evidence}:{})}]:[])
      ]};
      persist(upsert(next,base));
    };
    const input=buildLocalModelInput(data,question,today,days,lang,messages);
    try {
      if(model.state==='ready') {
        const response=await model.generate(input,text=>{if(live.current)setStreaming(text);});
        finish(response,'local-model',input.evidence);
      } else {
        finish(input.evidence,'local');
      }
    } catch {
      finish(input.evidence,'local');
      if(live.current)setError('local_model_failed');
    } finally { if(live.current){setBusy(false);setStreaming('');} }
  };
  const closeChat = () => { dialog.current?.close(); onClose(); };
  const errorText=error==='capacity'?(vi?'Đã đạt giới hạn lịch sử. Mở chat khác hoặc xóa cuộc trò chuyện cũ.':'History limit reached. Start another chat or remove an old one.') : (vi?'AI local bị gián đoạn. Đã trả lại bản ghi Zenox; bạn có thể tải lại mô hình.':'Local AI was interrupted. Zenox records are shown; reload the model to try again.');

  return createPortal(<dialog ref={dialog} aria-label={vi?'Trò chuyện Zenox AI':'Zenox AI chat'}
    onCancel={e=>{e.preventDefault();closeChat();}}
    className="fixed inset-0 m-auto h-[100dvh] max-h-[100dvh] w-full max-w-3xl rounded-none sm:rounded-2xl bg-white text-slate-900 dark:bg-zinc-950 dark:text-white p-0 backdrop:bg-black/70 overflow-hidden">
    <div className="flex h-full min-h-0 flex-col pt-[var(--zenox-safe-top,0px)] pb-[var(--zenox-safe-bottom,0px)]">
      <header className="flex items-center justify-between gap-1 border-b border-slate-200 px-2 py-1 dark:border-white/10">
        <button type="button" onClick={e=>{e.stopPropagation();closeChat();}} aria-label={vi?'Đóng trò chuyện':'Close chat'} className="grid size-11 shrink-0 place-items-center"><ArrowLeft size={20}/></button>
        <div className="min-w-0 flex-1"><h2 className="text-sm font-bold truncate">Zenox AI</h2><p className="text-xs text-slate-500 dark:text-slate-400 truncate">{model.state==='ready'?(vi?'Qwen · AI local sẵn sàng':'Qwen · Local AI ready'):(vi?'Nhật ký cục bộ':'Local diary')}</p></div>
        <button type="button" disabled={busy} onClick={()=>setHistoryOpen(!historyOpen)} aria-expanded={historyOpen} className="min-h-11 rounded-lg px-2 text-xs font-semibold">{vi?'Lịch sử':'History'}</button>
        <button type="button" disabled={busy} onClick={newChat} aria-label={vi?'Chat mới':'New chat'} className="grid size-11 shrink-0 place-items-center text-rose-500"><Plus size={22}/></button>
      </header>
      <div className="shrink-0 border-b border-slate-200 px-3 py-2 dark:border-white/10" aria-label={vi?'Mô hình AI local':'Local AI model'}>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0"><p className="text-xs font-semibold">Qwen 2.5 · 0.5B</p><p className="text-[11px] text-slate-500 dark:text-slate-400">{model.state==='ready'?(vi?'Chạy trên thiết bị, không gọi API':'On-device, no API calls'):model.state==='loading'?(vi?`Đang tải mô hình · ${Math.round(model.progress*100)}%`:`Loading model · ${Math.round(model.progress*100)}%`):model.state==='unsupported'?(vi?'Thiết bị chưa hỗ trợ WebGPU':'WebGPU is unavailable'):model.state==='error'?(vi?'Không tải được AI local':'Local AI unavailable'):(vi?'Tải lần đầu cần Wi-Fi và bộ nhớ':'First load needs Wi-Fi and memory')}</p></div>
          {model.state==='loading'||model.state==='ready'?<button type="button" onClick={model.stop} className="min-h-10 shrink-0 rounded-lg border border-slate-300 px-3 text-xs font-semibold dark:border-white/20">{model.state==='loading'?(vi?'Hủy tải':'Cancel load'):busy?(vi?'Dừng':'Stop'):(vi?'Tắt AI':'Unload AI')}</button>:<button type="button" disabled={busy} onClick={()=>{setError('');void model.load();}} className="min-h-10 shrink-0 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white">{model.state==='error'||model.state==='unsupported'?(vi?'Thử lại':'Retry'):(vi?'Bật AI local':'Enable local AI')}</button>}
        </div>
        {model.state==='loading'&&<progress aria-label={vi?'Tiến trình tải AI':'AI loading progress'} value={model.progress} max={1} className="mt-1 h-2 w-full"/>}
        {model.state!=='ready'&&model.state!=='loading'&&<p className="mt-1 text-[10px] text-slate-500">{vi?'Mô hình cần khoảng 1 GB bộ nhớ GPU; chưa bật AI thì chat chỉ tra cứu nhật ký.':'The model needs roughly 1 GB GPU memory; until enabled, chat only retrieves diary records.'}</p>}
      </div>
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
            {m.role!=='user'&&<p className="mb-1 text-[11px] font-semibold opacity-75">{m.role==='local'?(vi?'Dữ liệu Zenox · cục bộ':'Zenox data · local'):m.role==='hybrid'?'Zenox · Gemini Free':m.role==='local-model'?'Zenox AI · Qwen local':'Zenox AI'}</p>}
            {m.text}
            {m.evidence&&<details className="mt-2 border-t border-slate-200 pt-1 text-xs dark:border-white/15"><summary className="cursor-pointer font-semibold">{vi?'Bản ghi được đối chiếu':'Matched records'}</summary><p className="mt-1 whitespace-pre-wrap">{m.evidence}</p></details>}
            {m.status==='failed'&&<p className="text-xs mt-1 opacity-80">{vi?'Chưa có phản hồi':'No response'}</p>}
          </div>)}
          {busy&&streaming&&<div className="max-w-[92%] self-start whitespace-pre-wrap rounded-2xl bg-slate-100 p-3 text-sm dark:bg-white/10"><p className="mb-1 text-xs font-semibold">Zenox AI · Qwen local</p>{streaming}</div>}
          {busy&&!streaming&&<p role="status" className="text-xs text-slate-500">{vi?'Đang phân tích nhật ký…':'Reviewing diary…'}</p>}
          <div ref={end}/>
        </div>
        <form onSubmit={send} className="border-t border-slate-200 p-3 space-y-2 dark:border-white/10">
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-1 text-xs"><span>{vi?'Nhật ký':'Diary'}</span><select aria-label={vi?'Khoảng dữ liệu':'Data period'} value={days} disabled={busy} onChange={e=>setDays(Number(e.target.value) as AuditDays)} className="min-h-10 rounded-lg border border-slate-200 bg-white px-2 text-base dark:border-white/10 dark:bg-zinc-900">{[7,14,30].map(n=><option key={n} value={n}>{n} {vi?'ngày':'days'}</option>)}</select></label>
            <button type="button" disabled={busy} onClick={showLocal} className="min-h-11 text-xs font-semibold text-rose-600 dark:text-rose-400">{vi?'Tóm tắt cục bộ':'Local review'}</button>
          </div>
          {storageError&&<p role="alert" className="text-xs text-amber-600">{vi?'Không lưu được lịch sử trên thiết bị.':'Could not save history on this device.'}</p>}
          {error&&<p role="status" className="text-xs text-amber-700 dark:text-amber-300">{errorText}</p>}
          <details className="text-xs text-slate-500 dark:text-slate-400"><summary className="cursor-pointer py-1">{vi?'Quyền riêng tư':'Privacy'}</summary><p>{vi?'Câu hỏi, lịch sử và bản ghi chỉ vào mô hình trên thiết bị. Lần tải đầu chỉ tải tệp mô hình công khai; không gửi nhật ký đến dịch vụ AI. AI có thể sai, hãy kiểm tra bản ghi đối chiếu.':'Questions, history and records go only to the on-device model. First load downloads public model files; no diary is sent to an AI service. AI can be wrong; check matched records.'}</p></details>
          <div className="flex items-end gap-2">
            <textarea rows={2} maxLength={CHAT_MAX_QUESTION} disabled={busy||model.state==='loading'} value={draft} onChange={e=>setDraft(e.target.value)} aria-label={vi?'Nhập câu hỏi':'Write a question'} placeholder={vi?'Hỏi về nhật ký của bạn…':'Ask about your diary…'} className="min-w-0 flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-base dark:border-white/10 dark:bg-white/5"/>
            <button type="submit" disabled={busy||model.state==='loading'||!draft.trim()} aria-label={vi?'Gửi câu hỏi':'Send question'} className="grid size-12 shrink-0 place-items-center rounded-xl bg-rose-600 text-white disabled:opacity-40"><Send size={20}/></button>
          </div>
          <p className="text-[10px] text-slate-500">{model.state==='ready'?(vi?'AI tạo câu trả lời từ nhật ký trên thiết bị.':'AI generates replies from local diary records.'):(vi?'Chế độ tra cứu dữ liệu · bật AI local để trò chuyện tự nhiên.':'Record lookup · enable local AI for natural chat.')}</p>
        </form>
      </>}
    </div>
  </dialog>,document.body);
}
