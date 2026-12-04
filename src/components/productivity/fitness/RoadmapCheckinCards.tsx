import type { CtgRoadmapPhase } from '../../../types/productivity';
import type { buildRoadmapCheckin } from '../../../utils/roadmapCheckin';

interface Props {
  phase: CtgRoadmapPhase;
  checkin: ReturnType<typeof buildRoadmapCheckin>;
  heightM: number;
  onOpenMeasurements?: () => void;
}

const format = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const cardClass = 'space-y-2.5 rounded-2xl border border-white/5 bg-white/5 p-4';

export function RoadmapCheckinCards({ phase, checkin, heightM, onOpenMeasurements }: Props) {
  const leanMass = checkin?.bodyFat == null ? null : checkin.weight * (1 - checkin.bodyFat / 100);
  const ffmi = leanMass === null || heightM <= 0 ? null : leanMass / (heightM * heightM) + 6.1 * (1.8 - heightM);
  const progress = checkin?.weightProgress;
  return (
    <>
      <section className={cardClass}>
        <div className="flex items-center justify-between gap-1">
          <h3 className="text-[10px] font-bold uppercase text-white/65">Check-in cân nặng</h3>
          {progress != null && <span className="text-xs font-bold text-rose-400">{progress}% mục tiêu</span>}
        </div>
        {checkin ? (
          <>
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="font-mono text-3xl font-black text-white">{format.format(checkin.weight)} kg</span>
              <time dateTime={checkin.date} className="text-xs text-white/65">{checkin.date}</time>
            </div>
            {progress != null && (
              <div role="progressbar" aria-label="Tiến độ cân nặng" aria-valuenow={progress} className="h-2 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-rose-500" style={{ width: `${progress}%` }} />
              </div>
            )}
            <p className="text-xs text-white/65">Mốc dự kiến ngày đo · {format.format(checkin.expectedWeight)} kg</p>
          </>
        ) : <p className="text-xs text-white/65">Chưa có số đo trong giai đoạn này.</p>}
        <div className="flex flex-wrap justify-between gap-1 text-xs text-white/65">
          <span>Bắt đầu {format.format(phase.startWeightKg)} kg</span>
          <span>Mục tiêu {format.format(phase.targetWeightKg)} kg</span>
        </div>
        {onOpenMeasurements && <button type="button" onClick={onOpenMeasurements}
          className="min-h-9 rounded-lg bg-white/10 px-2.5 text-xs font-semibold hover:bg-white/15">
          Mở nhật ký số đo
        </button>}
      </section>
      <section className={cardClass}>
        <div className="flex items-center justify-between gap-1">
          <h3 className="text-[10px] font-bold uppercase text-white/65">Mỡ &amp; khối nạc</h3>
          <span className="font-mono text-xs font-semibold text-orange-400">{checkin?.bodyFat == null ? '—' : `${format.format(checkin.bodyFat)}% mỡ`}</span>
        </div>
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="font-mono text-3xl font-black text-indigo-300">{leanMass === null ? '—' : format.format(leanMass)}</span>
          <span className="text-xs text-white/65">kg LBM</span>
          {ffmi !== null && <span className="ml-auto font-mono text-xs font-bold text-emerald-400">FFMI {format.format(ffmi)}</span>}
        </div>
        {checkin?.bodyFat != null && <p className="text-xs text-white/65">Mốc dự kiến ngày đo · {format.format(checkin.expectedBodyFat)}% mỡ</p>}
        <div className="flex flex-wrap justify-between gap-1 border-t border-white/5 pt-1.5 text-xs text-white/65">
          <span>Đích mỡ {format.format(phase.targetBodyFatPct)}%</span>
          <span>Đích nạc {format.format(phase.targetLbmKg)} kg</span>
          <span>FFMI {format.format(phase.targetFfmi)}</span>
        </div>
      </section>
    </>
  );
}
