import { useMemo, useState } from 'react';
import type { BodyPoint } from '../../../types/productivity';
import { summarizeBodyProgress } from '../../../utils/bodyProgressSummary';
import { addDays, todayString } from '../../../utils/fitnessMetrics';

export function BodyProgressSummary({ points, lang, onAddMeasurement }: {
  points: BodyPoint[];
  lang: 'vi' | 'en';
  onAddMeasurement: () => void;
}) {
  const [range, setRange] = useState('all');
  const today = todayString();
  const { measuredDays, first, latest, weightChangeKg } = useMemo(() =>
    summarizeBodyProgress(points, range === 'all' ? {} : {
      startDate: addDays(today, 1 - Number(range)),
      endDate: today,
    }), [points, range, today]);
  const vi = lang === 'vi';
  const format = new Intl.NumberFormat(vi ? 'vi-VN' : 'en-US', { maximumFractionDigits: 1 });
  const formatChange = new Intl.NumberFormat(vi ? 'vi-VN' : 'en-US', {
    maximumFractionDigits: 1, signDisplay: 'exceptZero',
  });

  return (
    <section aria-labelledby="body-progress-summary-heading" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-white/5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="body-progress-summary-heading" className="text-sm font-bold">{vi ? 'Tổng kết số đo' : 'Measurement summary'}</h3>
        <label className="flex items-center gap-2 text-xs">
          {vi ? 'Khoảng thời gian' : 'Date range'}
          <select value={range} onChange={(event) => setRange(event.target.value)}
            className="rounded-lg border border-slate-200 bg-transparent px-2 py-1.5 dark:border-white/10 dark:bg-gray-900">
            <option value="all">{vi ? 'Tất cả' : 'All time'}</option>
            {[7, 30, 90].map((days) => <option key={days} value={days}>{days} {vi ? 'ngày' : 'days'}</option>)}
          </select>
        </label>
      </div>
      {measuredDays < 2 && (
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {measuredDays === 0
            ? (vi ? 'Chưa có số đo trong khoảng này.' : 'There are no measurements in this range.')
            : (vi ? 'Có 1 ngày đo. Thêm số đo vào một ngày khác để xem chênh lệch.' : 'One day recorded. Add a measurement on another day to see the change.')}
        </p>
      )}
      {first && latest && (
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">{vi ? 'Cân nặng gần nhất' : 'Latest weight'}</dt>
            <dd className="font-semibold">{format.format(latest.weightKg)} kg · <time dateTime={latest.date}>{latest.date}</time></dd>
          </div>
          {weightChangeKg !== undefined && <>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">{vi ? 'Thay đổi cân nặng' : 'Weight change'}</dt>
              <dd className="font-semibold">{formatChange.format(weightChangeKg)} kg</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">{vi ? 'Số ngày có số đo' : 'Measured days'}</dt>
              <dd className="font-semibold">{measuredDays} · <time dateTime={first.date}>{first.date}</time> → <time dateTime={latest.date}>{latest.date}</time></dd>
            </div>
          </>}
        </dl>
      )}
      <button type="button" onClick={onAddMeasurement} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-white/10 dark:hover:bg-white/10">
        {vi ? 'Ghi số đo' : 'Log measurement'}
      </button>
    </section>
  );
}
