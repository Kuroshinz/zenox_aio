import React, { useMemo, useState } from 'react';
import { addDays } from '../../utils/fitnessMetrics';
import { useAssistantProvider, providerName } from '../../hooks/useAssistantProvider';
import { auth } from '../../services/auth';
import { auditFindings, auditTotals, buildPersonalAudit, parseAuditResult, type AuditCode, type AuditData, type AuditDays } from '../../utils/personalAudit';
import type { CalendarViewType } from '../../types/calendar';

type Props = AuditData & { today: string; lang: 'vi' | 'en'; firebaseUid?: string; onNavigate: (view: CalendarViewType) => void };

export function PersonalAuditPanel({ today, lang, firebaseUid, onNavigate, ...data }: Props) {
  const vi = lang === 'vi';
  const [open, setOpen] = useState(false);
  const providerStatus = useAssistantProvider(open);
  const freeMode = providerStatus?.mode === 'free';
  const providerLabel = providerName(providerStatus?.provider) + (freeMode ? ' Free' : '');
  const [days, setDays] = useState<AuditDays>(14);
  const [responseState, setResult] = useState<{ key: string; result: NonNullable<ReturnType<typeof parseAuditResult>> } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const snapshot = useMemo(() => open ? buildPersonalAudit(data, today, days) : null,
    [open, days, today, data.events, data.tasks, data.logs, data.workouts, data.meals, data.bodyPoints, data.checkins]);
  const snapshotKey = JSON.stringify(snapshot);
  const result = responseState?.key === snapshotKey ? responseState.result : null;
  const t = snapshot ? auditTotals(snapshot) : null;
  const codes = snapshot ? auditFindings(snapshot) : [];
  const findings: Record<AuditCode, { text: string; action: string; view: CalendarViewType }> | null = t && {
    overdueTasks: { text: vi ? `${snapshot!.overdueTasks} việc chưa hoàn thành đã quá hạn.` : `${snapshot!.overdueTasks} open tasks are overdue.`, action: vi ? 'Xem lại hạn và ưu tiên.' : 'Review deadlines and priorities.', view: 'tasks' },
    calendarOverlap: { text: vi ? `${snapshot!.calendarOverlap} cặp sự kiện có giờ trùng hôm nay.` : `${snapshot!.calendarOverlap} pairs of timed entries overlap today.`, action: vi ? 'Kiểm tra xem có chủ ý hay cần dời lịch.' : 'Check whether the overlap is intentional.', view: 'day' },
    missingEffort: { text: vi ? `${t.missingEffort}/${t.sets} hiệp làm việc chưa có RIR/RPE hợp lệ.` : `${t.missingEffort}/${t.sets} working sets lack valid RIR/RPE.`, action: vi ? 'Kiểm tra lịch sử; chỉ bổ sung nếu còn nhớ.' : 'Review history; add details only if remembered.', view: 'health' },
    invalidSets: { text: vi ? `${t.invalidSets} hiệp có tạ hoặc số reps không hợp lệ.` : `${t.invalidSets} sets have invalid load or reps.`, action: vi ? 'Kiểm tra lại dữ liệu đã nhập.' : 'Review the recorded values.', view: 'health' },
    sleepCoverage: { text: vi ? `Có nhật ký giấc ngủ ${t.sleep}/${days} ngày.` : `Sleep recorded on ${t.sleep}/${days} days.`, action: vi ? 'Ngày trống chưa cho biết bạn ngủ thế nào.' : 'Blank days do not indicate how you slept.', view: 'health' },
    mealCoverage: { text: vi ? `Có nhật ký dinh dưỡng ${t.meals}/${days} ngày.` : `Nutrition recorded on ${t.meals}/${days} days.`, action: vi ? 'Nhật ký chưa đủ để kết luận về chế độ ăn.' : 'Incomplete records cannot establish eating patterns.', view: 'health' },
    attendanceOnly: { text: vi ? `${t.workouts - t.detailed} buổi chỉ đánh dấu đã tập.` : `${t.workouts - t.detailed} attendance-only workouts.`, action: vi ? 'Không dùng các buổi này để suy ra mức tạ hay tiến bộ.' : 'Do not infer load or progress from these sessions.', view: 'health' },
  };
  const run = async () => {
    if (!snapshot || busy) return;
    setResult(null); setError(''); setBusy(true);
    try {
      const user = auth.currentUser;
      if (!user || !firebaseUid || user.uid !== firebaseUid) throw Error('sign_in');
      if (!providerStatus?.provider || !providerStatus.configured) throw Error('not_configured');
      const token = await user.getIdToken();
      const response = await fetch('/api/personal-audit', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify(freeMode ? { lang, consent: true, provider:'gemini', mode:'free' } : { snapshot, lang, consent: true, provider: providerStatus.provider }), signal: AbortSignal.timeout(35000),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw Error(body?.error || 'model_unavailable');
      const parsed = parseAuditResult(body, freeMode ? [] : auditFindings(snapshot));
      if (!parsed) throw Error('model_unavailable');
      setResult({ key: snapshotKey, result: parsed });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'model_unavailable');
    } finally { setBusy(false); }
  };
  const ordered = [...(result?.priorities ?? []), ...codes.filter(code => !result?.priorities.includes(code))];
  // Discard stale model results when the underlying snapshot changes.
  return <section aria-label={vi ? 'Trợ lý phân tích Zenox' : 'Zenox review assistant'} className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-white/[0.03] min-w-0">
    <button type="button" className="flex w-full min-h-11 items-center justify-between gap-2 text-left" aria-expanded={open}
      disabled={busy} onClick={() => { setOpen(!open); setResult(null); setError(''); }}>
      <span><span className="block text-sm font-bold">{vi ? 'Trợ lý phân tích Zenox' : 'Zenox review assistant'}</span>
        <span className="block text-xs text-slate-600 dark:text-slate-300">{vi ? 'Dựa trên nhật ký của bạn, không tìm kiếm bên ngoài.' : 'Based on your diary, without external search.'}</span></span>
      <span aria-hidden className="text-rose-500 font-bold text-lg">{open ? '−' : '+'}</span>
    </button>
    {snapshot && t && findings && <div className="space-y-3 pt-3">
      <label className="flex items-center justify-between gap-2 text-xs font-semibold">
        {vi ? 'Khoảng nhật ký (đến hôm qua)' : 'Diary period (through yesterday)'}
        <select disabled={busy} value={days} onChange={e => { setDays(Number(e.target.value) as AuditDays); setResult(null); setError(''); }}
          className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-base sm:text-sm dark:border-white/10 dark:bg-zinc-900">
          {[7,14,30].map(n => <option key={n} value={n}>{n} {vi ? 'ngày' : 'days'}</option>)}
        </select>
      </label>
      <p className="text-xs text-slate-600 dark:text-slate-300">{vi ? `${t.workouts} buổi tập · ${t.sets} hiệp làm việc hợp lệ · ${t.checkins} check-in đã ghi. Hạn việc và trùng lịch tính ở hôm nay.` : `${t.workouts} workouts · ${t.sets} valid working sets · ${t.checkins} check-ins. Deadlines and overlaps use today.`}</p>
      <details className="rounded-lg border border-slate-200 p-2 dark:border-white/10">
        <summary className="min-h-11 cursor-pointer py-3 text-xs font-semibold">{vi ? 'Nhật ký từng ngày' : 'Daily record coverage'}</summary>
        <p className="mb-2 text-xs text-slate-600 dark:text-slate-300">{vi ? 'Có bản ghi không có nghĩa là đã ghi đầy đủ; ngày trống không phải ngày thất bại.' : 'A record does not prove completeness; blank days are not failures.'}</p>
        <ul className="space-y-1">
          {snapshot.daily.map((day, index) => {
            const date = addDays(today, index - days);
            return <li key={date} className="rounded-lg bg-slate-50 p-2 text-xs dark:bg-white/5">
              <strong className="tabular-nums">{date}</strong>
              <p className="mt-1">{vi ? `${day.workouts} buổi · ${day.sets} hiệp · ${day.missingEffort} hiệp thiếu RIR/RPE` : `${day.workouts} workouts · ${day.sets} sets · ${day.missingEffort} without effort`}</p>
              <p className="text-slate-600 dark:text-slate-300">{vi ? 'Ngủ' : 'Sleep'} {day.sleep ? '✓' : '—'} · {vi ? 'Bữa ăn' : 'Meals'} {day.meals ? '✓' : '—'} · {vi ? 'Cân nặng' : 'Weight'} {day.weight ? '✓' : '—'} · Check-in {day.checkins}</p>
            </li>;
          }).reverse()}
        </ul>
      </details>
      <h3 className="text-xs font-bold">{vi ? 'Những điểm cần xem lại' : 'Items to review'}</h3>
      {result && <div className="rounded-xl bg-rose-50 p-3 dark:bg-rose-950/30">
        <p className="text-xs font-bold mb-1">{freeMode ? (vi?'Gemini Free · giải thích chung':'Gemini Free · general explanation') : vi ? 'Nhận xét từ mô hình AI' : 'AI model review'}</p>
        <p className="text-sm break-words whitespace-pre-wrap">{result.summary}</p>
        <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{vi ? 'AI có thể sai. Đối chiếu với số liệu dưới đây.' : 'AI may be wrong. Check against the evidence below.'}</p>
      </div>}
      <ul className="space-y-2">
        {ordered.map(code => <li key={code} className="rounded-lg border border-slate-200 p-2 dark:border-white/10">
          <p className="text-sm font-medium">{findings[code].text}</p>
          <p className="text-xs text-slate-600 dark:text-slate-300">{findings[code].action}</p>
          <button type="button" className="min-h-11 px-1 text-xs font-semibold text-rose-600 dark:text-rose-400" onClick={() => onNavigate(findings[code].view)}>{vi ? 'Mở nhật ký' : 'Open records'}</button>
        </li>)}
      </ul>
      <div className="rounded-lg border border-slate-200 p-3 dark:border-white/10 space-y-2">
        <p className="text-xs">{freeMode ? (vi?'Gemini Free chỉ nhận một yêu cầu giải thích chung cố định và ngôn ngữ, không nhận số liệu nhật ký. Đối chiếu nhật ký phía trên thực hiện trên thiết bị.':'Gemini Free receives only a fixed generic request and language, no diary values. Evidence above is computed on-device.') : vi ? `${providerLabel} chỉ nhận số lượng bản ghi theo ngày, số hiệp thiếu dữ liệu, số việc quá hạn và trùng lịch, không nhận tên, ghi chú, ảnh, số đo hoặc thông tin đăng nhập. Bấm nút là đồng ý gửi bản tóm tắt một lần; không tự gửi.` : `${providerLabel} receives daily record counts, missing set data, overdue and overlap counts only, without names, notes, photos, measurements, or login data. Pressing the button consents to one request; nothing is sent automatically.`}</p>
        <details className="text-xs"><summary className="cursor-pointer py-2">{vi ? 'Xem chính xác dữ liệu sẽ gửi' : 'Preview exact data to send'}</summary>
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all text-[11px]">{JSON.stringify(freeMode ? {provider:'gemini',mode:'free',lang,consent:true} : snapshot, null, 2)}</pre>
        </details>
        <button type="button" disabled={busy} onClick={run}
          className="w-full min-h-11 rounded-lg bg-rose-600 px-3 text-sm font-bold text-white disabled:opacity-50">
          {busy ? (vi ? 'Đang phân tích…' : 'Reviewing…') : (vi ? 'Đồng ý gửi & phân tích AI' : 'Consent & run AI review')}
        </button>
        {error && <p role="status" className="text-xs text-amber-700 dark:text-amber-300">
          {error === 'not_configured' ? (vi ? 'AI chưa được cấu hình trên máy chủ. Kiểm tra cục bộ vẫn hoạt động.' : 'Server AI is not configured. Local review still works.') :
          error === 'provider_changed' ? (vi ? 'Dịch vụ AI đã thay đổi. Mở lại để kiểm tra trước khi gửi.' : 'AI provider changed. Reopen before sending.') :
          error === 'sign_in' ? (vi ? 'Cần đăng nhập tài khoản Firebase được xác thực để sử dụng AI.' : 'Sign in with a verified Firebase account to use AI.') :
          error === 'rate_limited' ? (vi ? 'Chờ 30 giây trước khi phân tích lại.' : 'Wait 30 seconds before reviewing again.') :
          error === 'not_allowed' ? (vi ? 'Tài khoản chưa được cấp quyền AI.' : 'This account is not enabled for AI.') :
          (vi ? 'Chưa nhận được phân tích AI. Hãy thử lại sau; kết quả cục bộ vẫn có sẵn.' : 'AI review unavailable. Try again later; local evidence is still available.')}
        </p>}
      </div>
    </div>}
  </section>;
}
