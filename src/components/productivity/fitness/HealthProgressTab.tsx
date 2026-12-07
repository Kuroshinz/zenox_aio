import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import type { Exercise } from '../../../types/productivity';
import { addDays, exerciseById, todayString } from '../../../utils/fitnessMetrics';
import { buildHealthProgress, buildHealthProgressCsv, healthProgressPeriods, progressMacros, type HealthProgressPeriod } from '../../../utils/healthProgress';
import { LineChart } from '../../charts/SimpleCharts';
import { downloadWorkoutFile } from './WorkoutScheduleImportDialog';

type ProgressSource = 'training' | 'nutrition' | 'inbody' | 'overview';
type Props = Omit<Parameters<typeof buildHealthProgress>[0], 'period' | 'completeDaysOnly'> & {
  lang: 'vi' | 'en';
  customExercises: Exercise[];
  onOpenSource: (tab: ProgressSource, date?: string) => void;
};

export function HealthProgressTab({ lang, customExercises, onOpenSource, ...data }: Props) {
  const [period, setPeriod] = useState<HealthProgressPeriod>(7);
  const [showDays, setShowDays] = useState(false);
  const [completeDaysOnly, setCompleteDaysOnly] = useState(false);
  const [includeToday, setIncludeToday] = useState(true);
  const { endDate: selectedEndDate, bodyPoints, healthLogs, meals, workouts, plans, targets } = data;
  const endsToday = selectedEndDate === todayString();
  const endDate = endsToday && !includeToday ? addDays(selectedEndDate, -1) : selectedEndDate;
  const report = useMemo(() => buildHealthProgress({ period, endDate, bodyPoints, healthLogs, meals, workouts, plans, targets, completeDaysOnly }),
    [period, endDate, bodyPoints, healthLogs, meals, workouts, plans, targets, completeDaysOnly]);
  const vi = lang === 'vi';
  const format = new Intl.NumberFormat(vi ? 'vi-VN' : 'en-US', { maximumFractionDigits: 1 });
  const formatNumber = (value?: number) => value === undefined ? '—' : format.format(value);
  const panel = 'min-w-0 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-white/[0.04]';
  const link = 'text-sm font-semibold text-indigo-600 hover:underline dark:text-indigo-300';
  const macroLabels = { kcal: 'Kcal', protein: 'Protein', carbs: 'Carbs', fat: 'Fat' };
  const lastWeight = report.weight.at(-1);
  const lastSleep = report.sleep.at(-1);
  const startDate = report.rows[0].date;

  return (
    <section aria-labelledby="health-progress-title" className="space-y-4 pb-6 text-slate-900 dark:text-slate-100">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="health-progress-title" className="text-lg font-bold">{vi ? 'Tiến độ sức khỏe' : 'Health progress'}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{startDate} → {endDate}</p>
          {endsToday && <label className="mt-2 inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={includeToday} onChange={(event) => setIncludeToday(event.target.checked)} />
            {vi ? 'Tính cả hôm nay' : 'Include today'}
          </label>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label={vi ? 'Khoảng theo dõi' : 'Reporting period'} className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-white/10">
            {healthProgressPeriods.map((days) => (
              <button key={days} type="button" aria-pressed={period === days} onClick={() => setPeriod(days)}
                className={`rounded-lg px-3 py-2 text-xs font-semibold ${period === days ? 'bg-indigo-600 text-white' : 'text-slate-700 dark:text-slate-200'}`}>
                {days} {vi ? 'ngày' : 'days'}
              </button>
            ))}
          </div>
          <button type="button" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold dark:border-white/10"
            onClick={() => downloadWorkoutFile(`zenox-tien-do-${startDate}_${endDate}${completeDaysOnly ? '-dinh-duong-ghi-du' : ''}.csv`, buildHealthProgressCsv(report), 'text/csv;charset=utf-8')}>
            <Download className="size-4" aria-hidden="true" />{vi ? 'Xuất CSV' : 'Export CSV'}
          </button>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className={panel}>
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-semibold">{vi ? 'Cân nặng' : 'Weight'}</h3>
            <button type="button" className={link} onClick={() => onOpenSource('inbody', lastWeight?.date)}>{vi ? 'Xem số đo' : 'View measurements'}</button>
          </div>
          {lastWeight && <p className="text-sm">
            <strong>{formatNumber(lastWeight.kg)} kg</strong> · {lastWeight.date}
            {report.weightChange !== undefined && <span> · {report.weightChange > 0 ? '+' : ''}{formatNumber(report.weightChange)} kg</span>}
          </p>}
          <LineChart data={report.weight.map(({ date, kg }) => ({ label: date.slice(5), value: kg }))}
            height={142} color="#4f46e5" formatValue={(value) => `${formatNumber(value)} kg`}
            emptyLabel={vi ? 'Chưa có số đo trong khoảng này' : 'No measurements in this period'} />
          {report.weight.length === 1 && <p className="text-xs text-slate-500 dark:text-slate-400">
            {vi ? 'Cần thêm một ngày đo để tính thay đổi.' : 'Record another day to see the change.'}
          </p>}
        </div>

        <div className={panel}>
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-semibold">{vi ? 'Giấc ngủ' : 'Sleep'}</h3>
            {lastSleep && <button type="button" className={link} onClick={() => onOpenSource('overview', lastSleep.date)}>
              {vi ? 'Mở nhật ký' : 'Open log'}
            </button>}
          </div>
          {lastSleep && <p className="text-sm">
            <strong>{formatNumber(report.averageSleep)} {vi ? 'giờ trung bình' : 'h average'}</strong>
            {' · '}{report.sleep.length}/{period} {vi ? 'ngày đã ghi' : 'days logged'}
          </p>}
          <LineChart data={report.sleep.map(({ date, hours }) => ({ label: date.slice(5), value: hours }))}
            height={142} color="#0891b2" formatValue={(value) => `${formatNumber(value)} h`}
            emptyLabel={vi ? 'Chưa ghi giấc ngủ trong khoảng này' : 'No sleep logged in this period'} />
        </div>

        <div className={panel}>
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-semibold">{vi ? 'Tập luyện' : 'Training'}</h3>
            <button type="button" className={link} onClick={() => onOpenSource('training')}>{vi ? 'Xem lịch sử' : 'View history'}</button>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            {[
              { label: vi ? 'Buổi đã ghi' : 'Logged workouts', value: report.training.workouts },
              { label: vi ? 'Hoàn thành theo lịch hiện tại' : 'Completed on current schedule', value: `${report.training.completedPlans}/${report.training.planned}` },
              { label: vi ? 'Hiệp chính' : 'Working sets', value: report.training.workingSets },
              { label: vi ? 'Tổng tải hiệp chính' : 'Working-set volume', value: `${formatNumber(report.training.volumeKg)} kg` },
            ].map(({ label, value }) => <div key={label}><p className="text-slate-500 dark:text-slate-400">{label}</p><p className="text-lg font-bold">{value}</p></div>)}
          </div>
          {report.exercises.length > 0 && <details className="mt-3 border-t border-slate-200 pt-2 text-sm dark:border-white/10">
            <summary className="cursor-pointer font-semibold">{vi ? 'Tải theo bài tập' : 'Volume by exercise'}</summary>
            <ul className="mt-2 max-h-56 space-y-2 overflow-auto">
              {report.exercises.map(({ id, workingSets, volumeKg }) => <li key={id} className="flex justify-between gap-2 text-xs">
                <span>{exerciseById(id, customExercises)?.name ?? id}</span><span className="shrink-0">{workingSets} {vi ? 'hiệp' : 'sets'} · {formatNumber(volumeKg)} kg</span>
              </li>)}
            </ul>
          </details>}
        </div>
      </div>

      <div className={panel}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-semibold">{vi ? 'Dinh dưỡng' : 'Nutrition'}</h3>
          <button type="button" className={link} onClick={() => onOpenSource('nutrition', endDate)}>{vi ? 'Mở nhật ký' : 'Open diary'}</button>
        </div>
        <div className="mb-3 mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <p>{report.loggedDays}/{period} {completeDaysOnly
            ? (vi ? 'ngày ghi đủ có dữ liệu' : 'complete days with data') : (vi ? 'ngày có dữ liệu' : 'days with data')}</p>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={completeDaysOnly} onChange={(event) => setCompleteDaysOnly(event.target.checked)} />
            {vi ? 'Chỉ tính ngày ghi đủ' : 'Only complete days'}
          </label>
        </div>
        {report.loggedDays === 0 ? <p className="text-sm">{completeDaysOnly
          ? (vi ? 'Chưa có ngày ghi đủ trong khoảng này.' : 'No complete days in this period.')
          : (vi ? 'Chưa có dữ liệu dinh dưỡng trong khoảng này.' : 'No nutrition data in this period.')}</p> : <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {report.macros.map(({ macro, days, targetDays, average, targetPct }) => <div key={macro} className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-white/5">
              <div className="font-semibold">{macroLabels[macro]}</div>
              <div className="my-1 text-lg font-bold">{formatNumber(average)} {average !== undefined && (macro === 'kcal' ? 'kcal' : 'g')}</div>
              <div className="text-slate-600 dark:text-slate-300">{days}/{period} {vi ? 'ngày tính TB' : 'days averaged'}</div>
              {targetPct !== undefined && <p className="mt-1">{formatNumber(targetPct)}% · {targetDays} {vi ? 'ngày chốt mục tiêu' : 'days with locked targets'}</p>}
            </div>)}
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {vi ? 'Tỷ lệ mục tiêu chỉ tính ngày có cả số thực tế và mục tiêu đã chốt.' : 'Target percentages use days with both actual intake and locked targets.'}
          </p>
        </>}
      </div>

      <div className={panel}>
        <button type="button" aria-expanded={showDays} onClick={() => setShowDays((current) => !current)} className="font-semibold">
          {showDays ? (vi ? 'Thu gọn chi tiết theo ngày' : 'Hide daily details') : (vi ? 'Xem chi tiết theo ngày' : 'Show daily details')}
        </button>
        {showDays && <div className="mt-3 overflow-auto">
          <table className="w-full whitespace-nowrap text-left text-xs">
            <thead className="text-slate-500 dark:text-slate-300"><tr>
              {[vi ? 'Ngày' : 'Date', vi ? 'Cân nặng' : 'Weight', vi ? 'Buổi tập' : 'Workouts', 'Kcal', 'Protein', 'Carbs', 'Fat', vi ? 'Ngủ (giờ)' : 'Sleep (h)'].map((label) =>
                <th key={label} scope="col" className="px-2 py-2">{label}</th>)}
            </tr></thead>
            <tbody>{[...report.rows].reverse().map((row) => <tr key={row.date} className="border-t border-slate-100 dark:border-white/10">
              <th scope="row" className="px-2 py-2 font-medium">{row.date}</th>
              <td className="px-2 py-2">{formatNumber(row.weightKg)}</td>
              <td className="px-2 py-2">{row.workouts > 0 ? <button type="button" className={link} onClick={() => onOpenSource('training', row.date)}>{row.workouts}</button> : '—'}</td>
              {progressMacros.map((macro) => {
                const source = row.sources[macro];
                const value = formatNumber(row.actual[macro]);
                return <td key={macro} className="px-2 py-2">
                  {source ? <button type="button" className={link} onClick={() => onOpenSource(source === 'manual' ? 'overview' : 'nutrition', row.date)}>
                    {value}<span className="ml-1 text-[10px] font-normal text-slate-500 dark:text-slate-400">
                      {source === 'manual' ? (vi ? 'Nhập tay' : 'Manual') : (vi ? 'Bữa ăn' : 'Meals')}
                    </span>
                  </button> : value}
                </td>;
              })}
              <td className="px-2 py-2">{row.sleepHours === undefined ? '—' :
                <button type="button" className={link} onClick={() => onOpenSource('overview', row.date)}>{formatNumber(row.sleepHours)}</button>}
              </td>
            </tr>)}</tbody>
          </table>
        </div>}
      </div>
    </section>
  );
}
