import type { CtgPeriodizedRoadmap } from '../../../types/productivity';
import { CtgTrajectoryChart } from './CtgTrajectoryChart';

const blocksByType: Record<string, { label: string; description?: string }> = {
  block1: { label: 'Giảm mỡ ban đầu', description: 'Đưa tỷ lệ mỡ về mốc khởi đầu của mô hình. Có thể xen kẽ giai đoạn duy trì nếu cần.' },
  block2: { label: 'Tăng cơ và điều chỉnh', description: 'Các đợt tăng khối nạc hướng tới FFMI mục tiêu, xen kẽ điều chỉnh tỷ lệ mỡ khi mô hình cần.' },
  block3: { label: 'Điều chỉnh mỡ cuối kỳ', description: 'Đưa tỷ lệ mỡ dự kiến về mốc bạn đã chọn.' },
  maintenance: { label: 'Duy trì và theo dõi', description: 'Giữ mốc thể trạng hiện tại để theo dõi trước khi điều chỉnh mục tiêu.' },
  other: { label: 'Các giai đoạn' },
};

const signedPercent = new Intl.NumberFormat('vi-VN', {
  style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 1,
});

interface CtgRoadmapPreviewProps {
  roadmap: CtgPeriodizedRoadmap;
  title?: string;
  canActivate?: boolean;
  impact?: { plannedWorkoutsPerWeek: number; lockedTargetDays: number };
  onBack: () => void;
  onSave?: () => void;
  onActivate?: () => void;
}

export function CtgRoadmapPreview({
  roadmap, title, canActivate, impact, onBack, onSave, onActivate,
}: CtgRoadmapPreviewProps) {
  const first = roadmap.phases[0];
  const last = roadmap.phases.at(-1);
  const { targetBodyFatPct } = roadmap;
  const fmt = (value: number) => value.toLocaleString('vi-VN', { maximumFractionDigits: 1 });
  const range = (start: number, end: number, unit = '') => `${fmt(start)} → ${fmt(end)}${unit}`;
  const blocks = new Map<string, typeof roadmap.phases>();
  for (const phase of roadmap.phases) {
    const key = phase.block && Object.hasOwn(blocksByType, phase.block) ? phase.block : 'other';
    const group = blocks.get(key) ?? [];
    group.push(phase);
    blocks.set(key, group);
  }
  const ffmiGap = last ? (roadmap.targetFfmi ?? 0) - last.targetFfmi : 0;
  const bodyFatGap = last && targetBodyFatPct !== undefined ? last.targetBodyFatPct - targetBodyFatPct : 0;
  const activity = roadmap.activityInputs;

  return (
    <section aria-label="Báo cáo lộ trình" className="space-y-4 text-xs">
      <h4 className="text-sm font-bold text-white">{title || 'Báo cáo lộ trình'}</h4>
      {first && last ? (
        <>
          <dl className="grid grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-white/5 p-4 sm:grid-cols-3">
            {[
              ['Thời lượng', `${roadmap.totalWeeks ?? 0} tuần${roadmap.totalMonths ? ' · khoảng ' + fmt(roadmap.totalMonths) + ' tháng' : ''}`],
              ['Bắt đầu', first.startDate],
              ['Kết thúc dự kiến', last.endDate],
              ['Cân nặng', range(first.startWeightKg, last.targetWeightKg, ' kg')],
              ['Mỡ cơ thể', range(first.startBodyFatPct, last.targetBodyFatPct, '%')],
              ['Khối nạc', range(first.startLbmKg, last.targetLbmKg, ' kg')],
              ['FFMI', range(first.startFfmi, last.targetFfmi)],
              ...(targetBodyFatPct !== undefined ? [['Mỡ cơ thể mục tiêu', `${fmt(targetBodyFatPct)}%`]] : []),
              ...(roadmap.targetFfmi !== undefined ? [['FFMI mục tiêu', fmt(roadmap.targetFfmi)]] : []),
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-white/60">{label}</dt>
                <dd className="mt-1 font-semibold text-white">{value}</dd>
              </div>
            ))}
          </dl>
          {roadmap.trainingMonths !== undefined && (
            <p className="rounded-xl bg-white/5 p-3 text-white/70">
              Mô hình bắt đầu từ số đo hiện tại và tính đến {roadmap.trainingMonths} tháng đã tập khi ước tính
              tốc độ tăng khối nạc. Các mốc trong báo cáo là dự báo.
            </p>
          )}
          {activity && (
            <p className="rounded-xl bg-white/5 p-3 text-white/70">
              {fmt(activity.steps)} bước/ngày · {activity.trainDays} buổi tập kháng lực/tuần
              {activity.trainDays > 0 && ` × ${activity.trainDurationMin} phút`}
              {activity.sports.length > 0 && ` · ${activity.sports.map((sport) =>
                `${sport.name} (${sport.sessionsPerWeek} buổi/tuần × ${sport.minutes} phút)`).join(', ')}`}
            </p>
          )}
          {impact && activity && (
            <dl className="grid gap-2 rounded-xl border border-white/10 p-3 text-white/75 sm:grid-cols-2">
              <div>
                <dt className="font-semibold text-white">Tần suất tập</dt>
                <dd>Giáo án hiện tại {impact.plannedWorkoutsPerWeek} buổi/tuần · dự kiến theo lộ trình {activity.trainDays} buổi/tuần.</dd>
              </div>
              <div>
                <dt className="font-semibold text-white">Mục tiêu kcal và macro</dt>
                <dd>{impact.lockedTargetDays} ngày trong lộ trình dùng mục tiêu đã chốt. Các ngày còn lại dùng mục tiêu theo cài đặt hiện hành.</dd>
              </div>
            </dl>
          )}
          <details className="rounded-2xl border border-white/10">
            <summary className="cursor-pointer px-4 py-3 font-semibold text-white">Biểu đồ dự báo thể trạng</summary>
            <CtgTrajectoryChart
              phases={roadmap.phases}
              currentWeight={first.startWeightKg}
              currentBf={first.startBodyFatPct}
              currentLbm={first.startLbmKg}
              preview
            />
          </details>
          <div className="space-y-2">
            {[...blocks.entries()].map(([key, phases], index) => (
              <details key={key} open={index === 0} className="rounded-2xl border border-white/10 bg-white/5">
                <summary className="cursor-pointer px-4 py-3 font-semibold text-white">
                  {blocksByType[key].label} <span className="ml-1 font-normal text-white/60">
                    {phases.length} giai đoạn · {phases.reduce((sum, phase) => sum + (phase.weeks ?? 0), 0)} tuần
                  </span>
                </summary>
                {blocksByType[key].description && (
                  <p className="px-4 pb-3 text-white/60">{blocksByType[key].description}</p>
                )}
                <ul className="space-y-2 px-3 pb-3">
                  {phases.map((phase) => (
                    <li key={phase.id} className="space-y-1 rounded-xl bg-black/30 p-3 text-white/70">
                      <div className="flex flex-wrap items-baseline justify-between gap-1">
                        <strong className="text-white">{phase.name}</strong>
                        <span>{phase.startDate} → {phase.endDate} · {phase.weeks} tuần</span>
                      </div>
                      <p>{range(phase.startWeightKg, phase.targetWeightKg, ' kg')} · {range(phase.startBodyFatPct, phase.targetBodyFatPct, '% mỡ')} · FFMI {range(phase.startFfmi, phase.targetFfmi)}</p>
                      <p>Khối nạc {range(phase.startLbmKg, phase.targetLbmKg, ' kg')}</p>
                      <p>
                        <strong className="text-rose-300">{fmt(phase.targetKcal)} kcal/ngày</strong>
                        {' · '}{phase.macros.protein} g đạm · {phase.macros.carbs} g carb · {phase.macros.fat} g béo
                      </p>
                      {phase.estimatedTdeeKcal !== undefined && phase.estimatedTdeeKcal > 0 && (
                        <p>
                          {phase.estimatedBmrKcal !== undefined && `BMR ${fmt(phase.estimatedBmrKcal)} kcal · `}
                          TDEE {fmt(phase.estimatedTdeeKcal)} kcal · Mức ăn so với TDEE:{' '}
                          {signedPercent.format((phase.targetKcal - phase.estimatedTdeeKcal) / phase.estimatedTdeeKcal)}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
          {(ffmiGap > 0.1 || bodyFatGap > 0.1) && (
            <div className="space-y-1 rounded-xl bg-amber-500/10 p-3 text-amber-200">
              <p className="font-semibold">Khoảng cách đến mục tiêu cuối lộ trình</p>
              {ffmiGap > 0.1 && <p>FFMI còn thiếu {fmt(ffmiGap)} điểm.</p>}
              {bodyFatGap > 0.1 && <p>Tỷ lệ mỡ còn cao hơn mục tiêu {fmt(bodyFatGap)} điểm phần trăm.</p>}
            </div>
          )}
        </>
      ) : (
        <p className="rounded-xl bg-amber-500/10 p-3 text-amber-200">
          Mô hình chưa tạo được giai đoạn nào với các thông số này. Hãy xem lại mục tiêu và hoạt động.
        </p>
      )}
      {first && onActivate && !canActivate && <p className="text-white/60">Bạn có thể lưu trước và kích hoạt từ ngày bắt đầu.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onBack} className="mr-auto rounded-xl border border-white/15 px-4 py-2.5 text-white">Quay lại</button>
        {onSave && <button type="button" onClick={onSave} disabled={!first} className="rounded-xl bg-white/10 px-4 py-2.5 font-semibold text-white disabled:opacity-40">Lưu lộ trình</button>}
        {onActivate && <button type="button" onClick={onActivate} disabled={!first || !canActivate} className="rounded-xl bg-rose-600 px-4 py-2.5 font-semibold text-white disabled:opacity-40">Kích hoạt ngay</button>}
      </div>
    </section>
  );
}
