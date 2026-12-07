import { useState } from 'react';
import { Download } from 'lucide-react';
import type { ProductivitySnapshotData } from '../utils/productivityBackup';
import { buildFitnessCsv, type FitnessCsvGroup } from '../utils/fitnessDataCsv';

export function FitnessCsvExport({ lang, getData, onDownload }: {
  lang: 'vi' | 'en';
  getData: () => ProductivitySnapshotData;
  onDownload: (content: string, filename: string, mime: string) => void;
}) {
  const [group, setGroup] = useState<FitnessCsvGroup>('meals');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [empty, setEmpty] = useState(false);
  const vi = lang === 'vi';
  const invalidRange = Boolean(startDate && endDate && startDate > endDate);
  const field = 'mt-1 block min-h-9 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-gray-600 dark:bg-gray-800';

  return (
    <form className="space-y-2 rounded-xl border border-gray-200 bg-gray-50/50 p-3.5 text-gray-800 dark:border-gray-700 dark:bg-gray-800/40 dark:text-gray-200"
      onChange={() => setEmpty(false)}
      onSubmit={(event) => {
        event.preventDefault();
        if (invalidRange) return;
        const { csv, rowCount } = buildFitnessCsv(getData(), group, { startDate, endDate });
        if (!rowCount) { setEmpty(true); return; }
        onDownload(csv, `zenox-${group}-${startDate || 'all'}-${endDate || 'all'}.csv`, 'text/csv;charset=utf-8');
      }}>
      <h4 className="text-xs font-semibold">{vi ? 'Xuất dữ liệu sức khỏe (.csv)' : 'Export health data (.csv)'}</h4>
      <label className="block text-xs">
        {vi ? 'Nhóm dữ liệu' : 'Data group'}
        <select value={group} onChange={(event) => setGroup(event.target.value as FitnessCsvGroup)} className={field}>
          <option value="meals">{vi ? 'Bữa ăn' : 'Meals'}</option>
          <option value="nutrition">{vi ? 'Tổng kcal và macro theo ngày' : 'Daily calories and macros'}</option>
          <option value="workouts">{vi ? 'Buổi tập và thể thao' : 'Workouts and sports'}</option>
          <option value="measurements">{vi ? 'Số đo và sức khỏe' : 'Measurements and health'}</option>
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="min-w-0 text-xs">
          {vi ? 'Từ ngày' : 'From'}
          <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className={field} />
        </label>
        <label className="min-w-0 text-xs">
          {vi ? 'Đến ngày' : 'To'}
          <input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} className={field} />
        </label>
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">{vi ? 'Để trống ngày để xuất toàn bộ.' : 'Leave the dates blank to export all records.'}</p>
      {invalidRange && <p role="alert" className="text-xs text-red-600 dark:text-red-400">
        {vi ? 'Ngày kết thúc phải từ ngày bắt đầu trở đi.' : 'The end date must be on or after the start date.'}
      </p>}
      {empty && <p role="status" className="text-xs">{vi ? 'Không có dữ liệu trong khoảng đã chọn.' : 'No records in the selected range.'}</p>}
      <button type="submit" disabled={invalidRange}
        className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50">
        <Download className="size-3.5" /> {vi ? 'Xuất CSV' : 'Export CSV'}
      </button>
    </form>
  );
}
