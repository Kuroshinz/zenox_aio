import { useMemo, useRef, useState } from 'react';
import type { Exercise, PlannedSession } from '../../../types/productivity';
import { applyWorkoutImportChoice, parseWeeklyWorkout, reviewWeeklyWorkout, weeklyWorkoutTemplate } from '../../../utils/workoutScheduleImport';
import { exerciseById } from '../../../utils/fitnessMetrics';
import { notifySuccess } from '../../../utils/notify';

export function WorkoutScheduleImportDialog({ plannedSessions, customExercises, initialContent, onAdd, onUpdate, onClose, onOpenJournal }: {
  plannedSessions: PlannedSession[];
  customExercises: Exercise[];
  initialContent?: string;
  onAdd: (plan: PlannedSession) => void;
  onUpdate?: (plan: PlannedSession) => void;
  onClose: () => void;
  onOpenJournal: () => void;
}) {
  const [input, setInput] = useState(() => initialContent ?? weeklyWorkoutTemplate('markdown'));
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [fileError, setFileError] = useState('');
  const [reading, setReading] = useState(false);
  const request = useRef(0);
  const parsed = useMemo(() => parseWeeklyWorkout(input, customExercises), [input, customExercises]);
  const review = useMemo(() => reviewWeeklyWorkout(parsed.sessions, plannedSessions), [parsed.sessions, plannedSessions]);
  const changes = review.filter((entry) => entry.status === 'new' ||
    (entry.status === 'conflict' && onUpdate && entry.matches.some((plan) => plan.id === choices[entry.key]))).length;

  const setContent = (text: string) => {
    request.current++;
    setInput(text);
    setChoices({});
    setFileError('');
    setReading(false);
  };

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob(['\uFEFF', weeklyWorkoutTemplate('csv')], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'zenox-lich-tap-tuan.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-3">
      <section role="dialog" aria-modal="true" aria-labelledby="workout-schedule-import-title"
        onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}
        className="max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-xl dark:border-white/10 dark:bg-zinc-900 dark:text-white sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 id="workout-schedule-import-title" className="text-lg font-bold">Nhập lịch tập tuần</h2>
          <button type="button" className="rounded-lg px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-white/10" onClick={onClose}>Đóng</button>
        </div>
        <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">Mỗi hàng là một bài tập. Các hàng cùng ngày và tên được gộp thành một buổi lặp hằng tuần.</p>
        <div className="my-3 flex flex-wrap items-center gap-3 text-sm">
          <button type="button" className="underline" onClick={() => setContent(weeklyWorkoutTemplate('markdown'))}>Dùng mẫu Markdown</button>
          <button type="button" className="underline" onClick={downloadTemplate}>Tải mẫu CSV</button>
          <label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-2 focus-within:ring-2 dark:border-zinc-600">
            Chọn file
            <input type="file" aria-label="Chọn file lịch tập tuần" accept=".csv,.md,.markdown,text/csv,text/markdown" className="sr-only"
              onChange={async (event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (!file) return;
                const current = ++request.current;
                setReading(true);
                setFileError('');
                try {
                  const text = await file.text();
                  if (request.current === current) setContent(text);
                } catch {
                  if (request.current === current) setFileError('Không đọc được tệp.');
                } finally {
                  if (request.current === current) setReading(false);
                }
              }} />
          </label>
        </div>
        <label htmlFor="weekly-workout-content" className="block text-sm font-semibold">Nội dung Markdown hoặc CSV</label>
        <textarea id="weekly-workout-content" rows={7} value={input} onChange={(event) => setContent(event.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 font-mono text-xs dark:border-zinc-600" spellCheck={false} />
        {reading && <p role="status" className="text-xs">Đang đọc tệp…</p>}
        {fileError && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{fileError}</p>}
        {parsed.errors.length > 0 && <ul role="alert" className="my-2 max-h-36 list-inside list-disc overflow-y-auto text-xs text-red-600 dark:text-red-400">
          {parsed.errors.map((issue) => <li key={issue.line}>Dòng {issue.line} · {issue.message}</li>)}
        </ul>}
        {review.length > 0 && <div className="my-3 space-y-2" aria-label="Xem trước lịch tập">
          {review.map((entry) => (
            <details key={entry.key} open={entry.status === 'conflict' || undefined}
              className="rounded-lg border border-slate-200 px-3 py-2 dark:border-white/10">
              <summary className="cursor-pointer text-sm font-semibold">
                {entry.draft.dayOfWeek} · {entry.draft.title} · {entry.draft.prescriptions.length} bài
                {' · '}{entry.status === 'duplicate' ? 'Đã có, bỏ qua' : entry.status === 'conflict' ? 'Trùng ngày và tên, khác nội dung' : 'Buổi mới'}
              </summary>
              {entry.status === 'conflict' && onUpdate && <label className="mt-2 block text-xs">
                Xử lý {entry.draft.dayOfWeek} · {entry.draft.title}
                <select value={choices[entry.key] ?? ''}
                  onChange={(event) => { const id = event.target.value; setChoices((prev) => ({ ...prev, [entry.key]: id })); }}
                  className="mt-1 block w-full rounded border border-slate-300 bg-white p-2 dark:border-zinc-600 dark:bg-zinc-800">
                  <option value="">Giữ lịch đang có</option>
                  {entry.matches.map((match, index) => <option key={match.id} value={match.id}>
                    Cập nhật bài tập cho buổi {index + 1} · {match.prescriptions.length} bài
                  </option>)}
                </select>
              </label>}
              {entry.status === 'conflict' && (
                <div className="mt-2 space-y-1 text-xs text-slate-600 dark:text-zinc-300">
                  {entry.matches.map((match, index) => (
                    <p key={match.id}>
                      Đang có {index + 1} · {match.prescriptions.map((item) =>
                        `${exerciseById(item.exerciseId, customExercises)?.name ?? item.exerciseId} ${item.sets}×${item.reps}`,
                      ).join(', ') || 'Chưa có bài'}
                    </p>
                  ))}
                  <p className="font-semibold">Bài tập sẽ nhập</p>
                </div>
              )}
              <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-zinc-300">
                {entry.draft.prescriptions.map((prescription, index) => <li key={prescription.exerciseId}>
                  {entry.draft.exerciseNames[index]} · {prescription.sets} hiệp × {prescription.reps} rep · RIR {Number((10 - prescription.rpe).toFixed(2))} · nghỉ {prescription.restSeconds}s
                </li>)}
              </ul>
            </details>
          ))}
        </div>}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={onOpenJournal} className="text-sm underline">Nhập nhật ký từ văn bản</button>
          <button type="button" disabled={reading || Boolean(fileError) || parsed.errors.length > 0 || changes === 0}
            onClick={() => {
              for (const entry of review) {
                const change = applyWorkoutImportChoice(entry, choices[entry.key]);
                if (change?.kind === 'add') onAdd(change.plan);
                if (change?.kind === 'update') onUpdate?.(change.plan);
              }
              notifySuccess('Đã nhập lịch tập', `Đã áp dụng thay đổi cho ${changes} buổi trên lịch tuần.`);
              onClose();
            }}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
            Áp dụng {changes} buổi
          </button>
        </div>
      </section>
    </div>
  );
}
