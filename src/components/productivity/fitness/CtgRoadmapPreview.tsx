import type { CtgPeriodizedRoadmap } from '../../../types/productivity';

const blockLabels: Record<string, string> = {
  block1: 'Giảm mỡ ban đầu',
  block2: 'Tăng cơ và điều chỉnh',
  block3: 'Điều chỉnh mỡ cuối kỳ',
  other: 'Các giai đoạn',
};

interface CtgRoadmapPreviewProps {
  roadmap: CtgPeriodizedRoadmap;
  targetBodyFatPct: number;
  canActivate: boolean;
  onBack: () => void;
  onSave?: () => void;
  onActivate: () => void;
}

export function CtgRoadmapPreview({
  roadmap, targetBodyFatPct, canActivate, onBack, onSave, onActivate,
}: CtgRoadmapPreviewProps) {
  const first = roadmap.phases[0];
  const last = roadmap.phases.at(-1);
  const fmt = (value: number) => value.toLocaleString('vi-VN', { maximumFractionDigits: 1 });
  const signed = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1, signDisplay: 'exceptZero' });
  const range = (start: number, end: number, unit = '') => `${fmt(start)} → ${fmt(end)}${unit}`;
  const blocks = new Map<string, typeof roadmap.phases>();
  for (const phase of roadmap.phases) {
    const key = phase.block && Object.hasOwn(blockLabels, phase.block) ? phase.block : 'other';
    const group = blocks.get(key) ?? [];
    group.push(phase);
    blocks.set(key, group);
  }
  const missesGoal = last && (
    last.targetFfmi < (roadmap.targetFfmi ?? 0) - 0.1 || last.targetBodyFatPct > targetBodyFatPct + 0.1
  );

  return (
    <section aria-label="Báo cáo lộ trình" className="space-y-4 text-xs">
      <h4 className="text-sm font-bold text-white">Báo cáo lộ trình</h4>
      {first && last ? (
        <>
          <dl className="grid grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-white/5 p-4 sm:grid-cols-3">
            {[
              ['Thời lượng', `${roadmap.totalWeeks ?? 0} tuần`],
              ['Kết thúc dự kiến', last.endDate],
              ['Cân nặng', range(first.startWeightKg, last.targetWeightKg, ' kg')],
              ['Mỡ cơ thể', range(first.startBodyFatPct, last.targetBodyFatPct, '%')],
              ['Khối nạc', range(first.startLbmKg, last.targetLbmKg, ' kg')],
              ['FFMI', range(first.startFfmi, last.targetFfmi)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-white/60">{label}</dt>
                <dd className="mt-1 font-semibold text-white">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="space-y-2">
            {[...blocks.entries()].map(([key, phases], index) => (
              <details key={key} open={index === 0} className="rounded-2xl border border-white/10 bg-white/5">
                <summary className="cursor-pointer px-4 py-3 font-semibold text-white">
                  {blockLabels[key]} <span className="ml-1 font-normal text-white/60">
                    {phases.length} giai đoạn · {phases.reduce((sum, phase) => sum + (phase.weeks ?? 0), 0)} tuần
                  </span>
                </summary>
                <ul className="space-y-2 px-3 pb-3">
                  {phases.map((phase) => {
                    const tdee = phase.estimatedTdeeKcal;
                    const hasTdee = tdee !== undefined && Number.isFinite(tdee) && tdee > 0;
                    const relativeEnergy = hasTdee && Number.isFinite(phase.targetKcal)
                      ? ((phase.targetKcal - tdee) / tdee) * 100
                      : undefined;
                    return (
                      <li key={phase.id} className="space-y-1 rounded-xl bg-black/30 p-3 text-white/70">
                        <div className="flex flex-wrap items-baseline justify-between gap-1">
                          <strong className="text-white">{phase.name}</strong>
                          <span>{phase.startDate} → {phase.endDate} · {phase.weeks} tuần</span>
                        </div>
                        <p>{range(phase.startWeightKg, phase.targetWeightKg, ' kg')} · {range(phase.startBodyFatPct, phase.targetBodyFatPct, '% mỡ')} · FFMI {range(phase.startFfmi, phase.targetFfmi)}</p>
                        <p>
                          <strong className="text-rose-300">{fmt(phase.targetKcal)} kcal/ngày</strong>
                          {' · '}{phase.macros.protein} g đạm · {phase.macros.carbs} g carb · {phase.macros.fat} g béo
                        </p>
                        {hasTdee && (
                          <p>
                            {phase.estimatedBmrKcal !== undefined && <>BMR {fmt(phase.estimatedBmrKcal)} kcal · </>}
                            TDEE ước tính {fmt(tdee)} kcal/ngày
                            {relativeEnergy !== undefined && <> · Mức ăn {signed.format(relativeEnergy)}% so với TDEE</>}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </details>
            ))}
          </div>
          {missesGoal && <p className="rounded-xl bg-amber-500/10 p-3 text-amber-200">
            Kết quả dự kiến còn cách ít nhất một mục tiêu. Bạn có thể quay lại điều chỉnh mục tiêu hoặc lịch hoạt động.
          </p>}
        </>
      ) : (
        <p className="rounded-xl bg-amber-500/10 p-3 text-amber-200">
          Mô hình chưa tạo được giai đoạn nào với các thông số này. Hãy xem lại mục tiêu và hoạt động.
        </p>
      )}
      {first && !canActivate && <p className="text-white/60">Bạn có thể lưu trước và kích hoạt từ ngày bắt đầu.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onBack} className="mr-auto rounded-xl border border-white/15 px-4 py-2.5 text-white">Quay lại</button>
        {onSave && <button type="button" onClick={onSave} disabled={!first} className="rounded-xl bg-white/10 px-4 py-2.5 font-semibold text-white disabled:opacity-40">Lưu lộ trình</button>}
        <button type="button" onClick={onActivate} disabled={!first || !canActivate} className="rounded-xl bg-rose-600 px-4 py-2.5 font-semibold text-white disabled:opacity-40">Kích hoạt ngay</button>
      </div>
    </section>
  );
}
