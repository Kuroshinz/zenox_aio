import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { WorkoutSession } from '../../../types/productivity';
import { todayString } from '../../../utils/fitnessMetrics';
import { buildTrainingInsights, type TrainingMetric, type TrainingPeriod } from '../../../utils/trainingInsights';
import { workoutSetRir } from '../../../utils/workoutTracking';

const periods: TrainingPeriod[] = [4, 8, 12];
const metrics: { id: TrainingMetric; label: string; unit: string }[] = [
  { id: 'load', label: 'Tạ nặng nhất', unit: 'kg' },
  { id: 'reps', label: 'Số lần mỗi hiệp', unit: 'lần' },
  { id: 'volume', label: 'Tổng khối lượng', unit: 'kg' },
  { id: 'estimate', label: '1RM ước tính', unit: 'kg' },
];
const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const setNumberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });
const setLabels = { warmup: 'Khởi động', normal: 'Hiệp chính', dropset: 'Giảm tạ', failure: 'Đến giới hạn' };

interface Props {
  exerciseId: string;
  exerciseName: string;
  sessions: WorkoutSession[];
  cue: string;
  onCueChange: (cue: string) => void;
  onClose: () => void;
}

export function ExerciseProgressDialog({ exerciseId, exerciseName, sessions, cue, onCueChange, onClose }: Props) {
  const [period, setPeriod] = useState<TrainingPeriod>(8);
  const [metric, setMetric] = useState(metrics[0]);
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const today = todayString();
  const { rows, buckets, best, delta, measuredSessions, repRecords } = useMemo(
    () => buildTrainingInsights(sessions, exerciseId, period, today, metric.id),
    [sessions, exerciseId, period, today, metric.id],
  );
  const max = Math.max(1, ...buckets.map(({ value }) => value ?? 0));
  const format = (value: number) => `${numberFormat.format(value)} ${metric.unit}`;

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return createPortal(
    <dialog ref={dialog} aria-labelledby={headingId} onCancel={(event) => { event.preventDefault(); onClose(); }}
      className="fixed inset-0 m-auto w-[calc(100%-1.5rem)] max-w-xl max-h-[88dvh] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-black/60 dark:border-white/10 dark:bg-gray-900 dark:text-gray-100">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 dark:border-white/10 dark:bg-gray-900">
        <div>
          <p className="text-xs text-indigo-600 dark:text-indigo-300">Tiến bộ theo bài</p>
          <h2 id={headingId} className="font-bold">{exerciseName}</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Đóng tiến bộ" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg hover:bg-slate-100 dark:hover:bg-white/10">
          <X className="h-5 w-5" />
        </button>
      </header>
      <div className="space-y-4 p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div role="group" aria-label="Khoảng thời gian" className="flex rounded-xl bg-slate-100 p-1 dark:bg-white/10">
            {periods.map((weeks) => (
              <button key={weeks} type="button" aria-pressed={period === weeks} onClick={() => setPeriod(weeks)}
                className="min-h-9 rounded-lg px-2.5 text-xs font-semibold aria-pressed:bg-indigo-600 aria-pressed:text-white">
                {weeks} tuần
              </button>
            ))}
          </div>
          <label className="text-xs font-semibold">
            Chỉ số
            <select value={metric.id} onChange={(event) => setMetric(metrics.find(({ id }) => id === event.target.value) ?? metrics[0])}
              className="ml-2 min-h-10 rounded-lg border border-slate-200 bg-white px-2 dark:border-white/10 dark:bg-gray-800">
              {metrics.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
        </div>

        <div className="rounded-xl border border-slate-200 p-3 dark:border-white/10">
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div><p className="text-xs text-slate-500 dark:text-gray-400">Cao nhất mỗi buổi</p><strong>{best === null ? '—' : format(best)}</strong></div>
            <div><p className="text-xs text-slate-500 dark:text-gray-400">Từ buổi đầu đến buổi cuối</p><strong>{delta === null ? '—' : `${delta > 0 ? '+' : ''}${format(delta)}`}</strong></div>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-gray-400">
            {measuredSessions} buổi có số liệu hiệp chính. {metric.id === 'volume' ? 'Cộng khối lượng theo tuần.' : 'Lấy mức cao nhất theo tuần.'}
          </p>
          {measuredSessions > 0 && (
            <ol aria-label="Số liệu theo tuần" className="mt-3 flex items-end gap-1 border-b border-slate-200 dark:border-white/10">
              {buckets.map(({ date, value }) => {
                const dateLabel = `${date.slice(8, 10)}/${date.slice(5, 7)}`;
                const description = `Tuần từ ${dateLabel} · ${value === null ? 'Chưa có dữ liệu' : format(value)}`;
                return (
                  <li key={date} title={description} className="flex h-20 min-w-0 flex-1 items-end justify-center">
                    <span className="sr-only">{description}</span>
                    {value !== null && <span aria-hidden="true" className="w-full max-w-8 rounded-t bg-indigo-500" style={{ height: Math.max(3, value / max * 100) + '%' }} />}
                  </li>
                );
              })}
            </ol>
          )}
          {measuredSessions > 0 && (
            <details className="mt-2 text-xs text-slate-600 dark:text-gray-300">
              <summary className="cursor-pointer py-1">Xem số liệu từng tuần</summary>
              <dl className="mt-1 space-y-1">
                {buckets.map(({ date, value }) => (
                  <div key={date} className="flex justify-between gap-2">
                    <dt>Tuần từ {date.slice(8, 10)}/{date.slice(5, 7)}</dt>
                    <dd>{value === null ? 'Chưa có dữ liệu' : format(value)}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
        </div>

        {repRecords.length > 0 && <details className="rounded-xl border border-slate-200 px-3 dark:border-white/10">
          <summary className="cursor-pointer py-3 text-sm font-bold">Kỷ lục theo reps</summary>
          <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">Mức tạ cao nhất cho từng số reps trong {period} tuần.</p>
          <table className="mb-3 w-full text-left text-xs tabular-nums" aria-label="Kỷ lục theo reps">
            <thead className="text-slate-500 dark:text-slate-400">
              <tr><th scope="col">Reps</th><th scope="col">kg</th><th scope="col">RIR</th><th scope="col">Ngày</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/10">
              {repRecords.map(({ date, set }) => {
                const rir = workoutSetRir(set);
                return <tr key={set.reps}>
                  <td className="py-2.5">{set.reps}</td>
                  <td className="font-bold">{setNumberFormat.format(set.weightKg)}</td>
                  <td>{rir == null ? '—' : setNumberFormat.format(rir)}</td>
                  <td><time dateTime={date}>{date.slice(8, 10)}/{date.slice(5, 7)}/{date.slice(0, 4)}</time></td>
                </tr>;
              })}
            </tbody>
          </table>
        </details>}

        <section className="space-y-2">
          <h3 className="text-sm font-bold">Lịch sử từng hiệp</h3>
          {rows.length === 0 && <p className="text-xs text-slate-500 dark:text-gray-400">Chưa ghi hiệp tập nào cho bài này trong khoảng đã chọn.</p>}
          {rows.map(({ session, sets, workingCount, value }) => (
            <details key={session.id} className="rounded-xl border border-slate-200 px-3 text-xs dark:border-white/10">
              <summary className="cursor-pointer py-3">
                <span className="font-semibold">{session.title}</span>
                <span className="ml-2 text-slate-500 dark:text-gray-400">{session.date} · {workingCount} hiệp chính{value === null ? '' : ` · ${format(value)}`}</span>
              </summary>
              <ul className="space-y-1 pb-3">
                {sets.map((set, index) => {
                  const setNumber = Number.isInteger(set.setIndex) && set.setIndex >= 0 ? set.setIndex + 1 : index + 1;
                  const rir = workoutSetRir(set);
                  return <li key={set.id || index} className="flex flex-wrap justify-between gap-1 rounded-lg bg-slate-50 px-2 py-1.5 dark:bg-white/5">
                    <span>{setLabels[set.setType ?? 'normal']} {setNumber}</span>
                    <strong>{setNumberFormat.format(set.weightKg)} kg × {set.reps} lần</strong>
                    <span>{rir == null ? '—' : `RIR ${setNumberFormat.format(rir)}`}</span>
                  </li>;
                })}
              </ul>
            </details>
          ))}
        </section>

        <label className="block text-xs font-semibold">
          Ghi chú kỹ thuật
          <textarea rows={2} value={cue} onChange={(event) => onCueChange(event.target.value)}
            className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white p-2 dark:border-white/10 dark:bg-gray-800" />
        </label>
      </div>
    </dialog>,
    document.body,
  );
}
