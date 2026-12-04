import { useEffect, useId, useRef } from 'react';
import type { RoadmapAdjustment } from '../../../types/productivity';

interface Props {
  phaseName: string;
  change: Omit<RoadmapAdjustment, 'appliedAt'>;
  syncNutrition: boolean;
  stale: boolean;
  onApply: () => void;
  onClose: () => void;
}

const metrics = [
  { key: 'kcal', label: 'Năng lượng (kcal/ngày)' },
  { key: 'protein', label: 'Đạm (g)' },
  { key: 'carbs', label: 'Carb (g)' },
  { key: 'fat', label: 'Chất béo (g)' },
] as const;
const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

export function RoadmapAdjustmentDialog({ phaseName, change, syncNutrition, stale, onApply, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(event) => { event.preventDefault(); onClose(); }}
      className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-1.5rem)] max-w-md rounded-2xl border border-white/15 bg-[#170e14] p-4 text-white shadow-2xl backdrop:bg-black/70 sm:p-5">
      <h2 id={id} className="text-lg font-bold">Duyệt điều chỉnh lộ trình</h2>
      <p className="mt-1 text-sm text-white/80">{phaseName}</p>
      <p className="mt-2 text-xs text-white/70">
        Check-in {change.measuredFrom} đến {change.measuredThrough} · {numberFormat.format(change.weeklyRateKg)} kg/tuần
      </p>
      <table className="mt-4 w-full text-sm">
        <thead className="text-xs text-white/65">
          <tr><th scope="col" className="text-left">Mục tiêu</th><th scope="col" className="text-right">Hiện tại</th><th scope="col" className="text-right">Đề xuất</th></tr>
        </thead>
        <tbody>
          {metrics.map(({ key, label }) => (
            <tr key={key} className="border-b border-white/10">
              <th scope="row" className="py-2 text-left text-xs font-medium">{label}</th>
              <td className="text-right tabular-nums">{numberFormat.format(change.before[key])}</td>
              <td className="text-right font-semibold tabular-nums">{numberFormat.format(change.after[key])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {syncNutrition && (
        <p className="mt-3 text-xs text-white/70">Khi bạn áp dụng, mục tiêu của giai đoạn này sẽ đồng bộ sang Dinh dưỡng.</p>
      )}
      {stale && <p role="alert" className="mt-3 text-sm text-amber-300">Dữ liệu đã thay đổi. Hãy đóng và mở lại đề xuất để xem số liệu mới.</p>}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onClose} className="min-h-10 rounded-xl border border-white/15 px-4 text-sm font-semibold">
          Giữ mục tiêu hiện tại
        </button>
        <button type="button" disabled={stale} onClick={onApply}
          className="min-h-10 rounded-xl bg-rose-600 px-4 text-sm font-bold hover:bg-rose-500 disabled:opacity-50">
          Áp dụng
        </button>
      </div>
    </dialog>
  );
}
