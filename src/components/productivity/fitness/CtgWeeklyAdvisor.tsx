import { Sparkles } from 'lucide-react';
import type { CtgRoadmapPhase } from '../../../types/productivity';
import { getRoadmapCalorieDelta, type getRoadmapWeightTrend } from '../../../utils/roadmapCheckin';

interface Props {
  phase: CtgRoadmapPhase;
  trend: ReturnType<typeof getRoadmapWeightTrend>;
  onReview?: () => void;
  onOpenCheckinExport?: () => void;
}

const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

export function CtgWeeklyAdvisor({ phase, trend, onReview, onOpenCheckinExport }: Props) {
  const delta = trend ? getRoadmapCalorieDelta(phase.phaseType, trend.weeklyRateKg) : 0;
  const adjustments = phase.adjustments ?? [];
  const alreadyApplied = adjustments.some((entry) => entry.measuredThrough === trend?.last.date);
  const rate = trend && `${trend.weeklyRateKg > 0 ? '+' : ''}${numberFormat.format(trend.weeklyRateKg)} kg/tuần`;

  return (
    <section className="space-y-3.5 rounded-3xl border border-white/10 bg-[#0b0307] p-5 shadow-xl sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-base font-black text-white">
          <Sparkles className="h-4 w-4 text-rose-400" />
          Đề xuất điều chỉnh tuần
        </h3>
        {onOpenCheckinExport && (
          <button type="button" onClick={onOpenCheckinExport}
            className="min-h-9 rounded-xl border border-rose-500/20 bg-rose-500/10 px-3 text-xs font-semibold text-rose-300">
            Xuất check-in tuần
          </button>
        )}
      </header>

      {trend ? (
        <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-sm text-white/85">
          <p className="font-bold">{rate}</p>
          <p className="mt-1 text-xs text-white/65">
            {trend.first.date} · {numberFormat.format(trend.first.weightKg)} kg → {trend.last.date} · {numberFormat.format(trend.last.weightKg)} kg ({trend.days} ngày)
          </p>
        </div>
      ) : (
        <p className="text-sm text-white/70">
          Cần hai lần đo trong giai đoạn hiện tại, cách nhau từ 3 đến 14 ngày và có lần đo gần đây.
        </p>
      )}

      {alreadyApplied ? (
        <p role="status" className="text-sm text-emerald-300">Đã áp dụng điều chỉnh cho ngày đo {trend?.last.date}.</p>
      ) : trend && delta === 0 ? (
        <p className="text-sm text-white/70">Đề xuất giữ mục tiêu hiện tại.</p>
      ) : delta !== 0 && onReview && (
        <button type="button" onClick={onReview}
          className="min-h-10 rounded-xl bg-rose-600 px-4 text-sm font-bold text-white hover:bg-rose-500">
          Xem đề xuất điều chỉnh
        </button>
      )}

      {adjustments.length > 0 && (
        <details className="rounded-xl border border-white/10 p-3 text-sm text-white/85">
          <summary className="cursor-pointer font-semibold">Lịch sử điều chỉnh ({adjustments.length})</summary>
          <ul className="mt-2 space-y-2">
            {[...adjustments].reverse().map((entry) => (
              <li key={entry.measuredThrough} className="flex flex-wrap justify-between gap-2 rounded-lg bg-white/5 p-2 text-xs">
                <span>Check-in {entry.measuredThrough}</span>
                <strong>{numberFormat.format(entry.before.kcal)} → {numberFormat.format(entry.after.kcal)} kcal/ngày</strong>
                <span className="w-full text-white/65">
                  Đạm {entry.before.protein} → {entry.after.protein} g · Carb {entry.before.carbs} → {entry.after.carbs} g · Chất béo {entry.before.fat} → {entry.after.fat} g
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
