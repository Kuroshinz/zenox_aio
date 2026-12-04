import React from 'react';
import { OverloadDayItem } from '../../types/multiHub';
import { CheckCircle, ShieldAlert } from 'lucide-react';

interface BurnoutAlertProps {
  overloadedDays: OverloadDayItem[];
  lang: 'vi' | 'en';
}

export const BurnoutAlert: React.FC<BurnoutAlertProps> = ({ overloadedDays, lang }) => {
  if (overloadedDays.length === 0) {
    return (
      <div className="flex items-center gap-3 p-4 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
        <CheckCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
        <div>
          <div className="text-xs font-bold">
            {lang === 'vi' ? 'Lịch trình cân bằng lý tưởng' : 'Well-Balanced Schedule'}
          </div>
          <div className="text-[11px] text-emerald-700 dark:text-emerald-300 mt-0.5">
            {lang === 'vi'
              ? 'Không có ngày nào vượt quá 8 giờ làm việc. Bạn đang duy trì năng suất và sức khỏe tốt!'
              : 'No days exceed 8 scheduled hours. Great job maintaining a healthy pace!'}
          </div>
        </div>
      </div>
    );
  }

  const vi = lang === 'vi';
  return (
    <section className="min-w-0 rounded-xl border border-amber-200 bg-amber-50/90 p-4 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h3 className="flex min-w-0 items-start gap-2 text-sm font-bold">
          <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>{vi ? 'Cảnh báo lịch quá tải' : 'Workload overload warning'}</span>
        </h3>
        <span className="rounded-full bg-amber-200 px-2 py-0.5 text-xs font-semibold dark:bg-amber-800/60">
          {overloadedDays.length} {vi ? 'ngày quá tải' : overloadedDays.length === 1 ? 'heavy day' : 'heavy days'}
        </span>
      </header>
      <p className="mt-2 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
        {vi
          ? 'Tổng thời gian đã xếp lịch trong các ngày dưới đây vượt mức khuyến nghị. Bạn có thể dời bớt công việc hoặc chèn khoảng nghỉ giữa các buổi.'
          : 'The total scheduled time on these days exceeds the recommended limit. Consider rescheduling or leaving breaks between sessions.'}
      </p>
      <ul className="mt-3 space-y-1.5 border-t border-amber-200/60 pt-2 dark:border-amber-800/60">
        {overloadedDays.map(({ date, reason, totalHours }) => (
          <li key={date} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-2 gap-y-1 rounded-md bg-white/65 px-2.5 py-2 text-xs dark:bg-gray-800/60">
            <time dateTime={date} className="whitespace-nowrap font-semibold tabular-nums text-amber-700 dark:text-amber-400">
              {date}
            </time>
            <strong className="whitespace-nowrap text-right tabular-nums text-amber-800 dark:text-amber-300">
              {totalHours.toLocaleString(vi ? 'vi-VN' : 'en-US')} {vi ? 'giờ' : 'h'}
            </strong>
            <p className="col-span-2 min-w-0 [overflow-wrap:anywhere] leading-relaxed text-gray-700 dark:text-gray-300">
              {reason}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
};
