import { useState } from 'react';
import type { CompetitionMilestone } from '../../../types/productivity';
import { todayString } from '../../../utils/fitnessMetrics';

interface Props {
  milestone?: CompetitionMilestone;
  onChange: (value: CompetitionMilestone) => void;
}

export function CompetitionMilestoneCard({ milestone, onChange }: Props) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const days = milestone?.date
    ? (Date.parse(milestone.date) - Date.parse(todayString())) / 86_400_000
    : null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-white/[0.03]">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold">Mốc thi thể hình</h3>
          {milestone?.date && days !== null && Number.isFinite(days) ? (
            <p className="mt-1 break-words text-xs text-slate-600 dark:text-slate-300">
              <strong>{milestone.name}</strong> · <time dateTime={milestone.date}>{milestone.date}</time> · {days > 0 ? `Còn ${days} ngày` : days === 0 ? 'Hôm nay' : 'Đã qua'}
            </p>
          ) : <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Lưu tên giải và ngày thi để theo dõi thời gian chuẩn bị.</p>}
        </div>
        {!editing && (
          <button type="button" className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold dark:border-white/10"
            onClick={() => {
              setName(milestone?.date ? milestone.name : '');
              setDate(milestone?.date ?? '');
              setEditing(true);
            }}>
            {milestone?.date ? 'Sửa mốc thi' : 'Thêm mốc thi'}
          </button>
        )}
      </header>
      {editing && (
        <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim() || !Number.isFinite(Date.parse(date))) return;
          onChange({ name: name.trim(), date, updatedAt: Date.now() });
          setEditing(false);
        }}>
          <label className="grid min-w-0 flex-1 basis-44 gap-1 text-xs font-medium">
            Tên giải
            <input value={name} onChange={(event) => setName(event.target.value)} required maxLength={90}
              className="min-h-10 w-full rounded-lg border border-slate-200 bg-white px-2 dark:border-white/10 dark:bg-slate-900" />
          </label>
          <label className="grid min-w-0 gap-1 text-xs font-medium">
            Ngày thi
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} required
              className="min-h-10 rounded-lg border border-slate-200 bg-white px-2 dark:border-white/10 dark:bg-slate-900" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="min-h-10 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white">Lưu mốc</button>
            <button type="button" className="min-h-10 rounded-lg border border-slate-200 px-3 text-xs dark:border-white/10"
              onClick={() => setEditing(false)}>Hủy</button>
            {milestone?.date && (
              <button type="button" className="min-h-10 px-2 text-xs text-rose-700 dark:text-rose-300" onClick={() => {
                onChange({ date: null, updatedAt: Date.now() });
                setEditing(false);
              }}>Bỏ mốc</button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
