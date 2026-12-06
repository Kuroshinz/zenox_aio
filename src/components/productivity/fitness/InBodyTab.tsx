import React, { useMemo, useState } from 'react';
import {
  Scale,
  TrendingDown,
  TrendingUp,
  Activity,
  Plus,
  Trash2,
  Calendar,
  Sparkles,
  Ruler,
  Info,
  Edit2,
  Check,
  X,
  Camera,
  Image as ImageIcon,
  Eye,
  ArrowRight,
  Upload,
  Maximize2,
  Columns,
  Layers,
  Compass,
  Zap,
  Flame,
} from 'lucide-react';
import {
  BodyCheckPhoto,
  BodyPoint,
  CtgPeriodizedRoadmap,
  CtgProfile,
  GOAL_LABEL,
  MealLog,
  NutritionSettings,
  PhotoPose,
  PlannedSession,
  WeeklyCheckinRecord,
  WorkoutSession,
} from '../../../types/productivity';
import {
  bmi,
  bmiLabel,
  bmr,
  buildWeeklyCheckinDraft,
  calorieTarget,
  deltaSummary,
  etaWeeks,
  fatMassKg,
  ffmi,
  ffmiCategory,
  fmt1,
  fmtSigned,
  leanMassKg,
  macroTargets,
  sortPoints,
  tdee,
  todayString,
  withUnit,
} from '../../../utils/fitnessMetrics';
import { ChartSeries, MultiSeriesLineChart } from '../../charts/SimpleCharts';
import { notifySuccess, notifyWarning, notifyError, notifyInfo } from '../../../utils/notify';

interface InBodyTabProps {
  points: BodyPoint[];
  profile: CtgProfile;
  bodyPhotos?: BodyCheckPhoto[];
  lang: 'vi' | 'en';
  onAddPoint: (point: Omit<BodyPoint, 'id' | 'createdAt'>) => void;
  onUpdatePoint?: (id: string, patch: Partial<BodyPoint>) => void;
  onDeletePoint: (id: string) => void;
  onAddBodyPhoto?: (photo: Omit<BodyCheckPhoto, 'id' | 'createdAt'>) => BodyCheckPhoto;
  onDeleteBodyPhoto?: (id: string) => void;
  ctgPeriodizedRoadmap?: CtgPeriodizedRoadmap | null;
  onUpdateCtgPeriodizedRoadmap?: (roadmap: CtgPeriodizedRoadmap | null) => void;
  nutritionSettings?: NutritionSettings;
  onUpdateNutritionSettings?: (patch: Partial<NutritionSettings>) => void;
  weeklyCheckins?: WeeklyCheckinRecord[];
  onAddWeeklyCheckin?: (checkin: Omit<WeeklyCheckinRecord, 'id' | 'createdAt'>) => WeeklyCheckinRecord;
  onDeleteWeeklyCheckin?: (id: string) => void;
  plannedSessions?: PlannedSession[];
  workoutSessions?: WorkoutSession[];
  meals?: MealLog[];
}

const POSE_LABELS: Record<PhotoPose, { label: string; badgeClass: string }> = {
  front: { label: 'Mặt trước', badgeClass: 'bg-blue-500/10 text-blue-500 border-blue-500/30' },
  side: { label: 'Góc nghiêng', badgeClass: 'bg-purple-500/10 text-purple-500 border-purple-500/30' },
  back: { label: 'Sau lưng', badgeClass: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30' },
  other: { label: 'Toàn thân / Khác', badgeClass: 'bg-amber-500/10 text-amber-500 border-amber-500/30' },
};

/**
 * Nén ảnh phía client bằng HTML Canvas trước khi lưu vào localStorage.
 * Giữ chất lượng cao (~1024px max dimension, quality 0.82) với dung lượng chỉ ~60-120KB.
 */
const compressImageFile = (file: File, maxDim = 1024, quality = 0.82): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không thể đọc file ảnh'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Không thể giải mã file ảnh'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
};

export const InBodyTab: React.FC<InBodyTabProps> = ({
  points,
  profile,
  bodyPhotos = [],
  lang,
  onAddPoint,
  onUpdatePoint,
  onDeletePoint,
  onAddBodyPhoto,
  onDeleteBodyPhoto,
  ctgPeriodizedRoadmap,
  onUpdateCtgPeriodizedRoadmap,
  nutritionSettings,
  onUpdateNutritionSettings,
  weeklyCheckins = [],
  onAddWeeklyCheckin,
  onDeleteWeeklyCheckin,
  plannedSessions = [],
  workoutSessions = [],
  meals = [],
}) => {
  const sorted = useMemo(() => sortPoints(points), [points]);
  const first = useMemo(() => (sorted.length > 0 ? sorted[0] : null), [sorted]);
  const latest = useMemo(() => (sorted.length > 0 ? sorted[sorted.length - 1] : null), [sorted]);

  const [range, setRange] = useState<'7d' | '30d' | '90d' | 'all'>('30d');
  const [editingPoint, setEditingPoint] = useState<BodyPoint | null>(null);

  // Body Check Photo states
  const [photoPoseFilter, setPhotoPoseFilter] = useState<'all' | PhotoPose>('all');
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoPose, setPhotoPose] = useState<PhotoPose>('front');
  const [photoDate, setPhotoDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [photoWeight, setPhotoWeight] = useState<string>(latest ? String(latest.weightKg) : '68');
  const [photoBf, setPhotoBf] = useState<string>(latest ? String(latest.bodyFatPct) : '17');
  const [photoNote, setPhotoNote] = useState('');
  const [isCompressing, setIsCompressing] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Lightbox & Compare states
  const [lightboxPhoto, setLightboxPhoto] = useState<BodyCheckPhoto | null>(null);
  const [confirmDeletePhotoId, setConfirmDeletePhotoId] = useState<string | null>(null);
  const [confirmDeleteLightbox, setConfirmDeleteLightbox] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [compareStyle, setCompareStyle] = useState<'slider' | 'side_by_side'>('slider');
  const [sliderPct, setSliderPct] = useState(50);
  const [beforePhotoId, setBeforePhotoId] = useState<string | null>(null);
  const [afterPhotoId, setAfterPhotoId] = useState<string | null>(null);
  const [checkinEnergy, setCheckinEnergy] = useState<number>(4);
  const [checkinNote, setCheckinNote] = useState<string>('');

  const curEffectiveWeight = latest?.weightKg ?? profile.targetWeightKg ?? 65;
  const curTargetKcal =
    nutritionSettings?.appliedTdeeKcal
      ? calorieTarget(nutritionSettings.appliedTdeeKcal, profile.goal)
      : calorieTarget(tdee(profile, curEffectiveWeight), profile.goal);
  const curMacroTargets = macroTargets(
    curTargetKcal,
    curEffectiveWeight,
    profile.goal,
    nutritionSettings ?? { overrides: {}, tdeeOffset: 0 }
  );
  const weeklyCheckinDraft = useMemo(
    () =>
      buildWeeklyCheckinDraft({
        weekEndDateStr: todayString(),
        bodyPoints: points,
        plannedSessions,
        workoutSessions,
        meals,
        currentTargets: { kcal: curTargetKcal, protein: curMacroTargets.protein },
        targetSnapshots: nutritionSettings?.targetSnapshots,
        bodyPhotos,
        energyScore: checkinEnergy,
        adherenceNote: checkinNote.trim() || undefined,
      }),
    [points, plannedSessions, workoutSessions, meals, curTargetKcal, curMacroTargets.protein, nutritionSettings?.targetSnapshots, bodyPhotos, checkinEnergy, checkinNote]
  );

  const sortedPhotos = useMemo(() => {
    return [...bodyPhotos].sort((a, b) => (a.date > b.date ? 1 : a.date < b.date ? -1 : 0));
  }, [bodyPhotos]);

  const filteredPhotos = useMemo(() => {
    if (photoPoseFilter === 'all') return sortedPhotos;
    return sortedPhotos.filter((p) => p.pose === photoPoseFilter);
  }, [sortedPhotos, photoPoseFilter]);

  const beforePhoto = useMemo(() => {
    if (beforePhotoId) return sortedPhotos.find((p) => p.id === beforePhotoId) || null;
    return sortedPhotos.length > 0 ? sortedPhotos[0] : null;
  }, [sortedPhotos, beforePhotoId]);

  const afterPhoto = useMemo(() => {
    if (afterPhotoId) return sortedPhotos.find((p) => p.id === afterPhotoId) || null;
    return sortedPhotos.length > 1 ? sortedPhotos[sortedPhotos.length - 1] : null;
  }, [sortedPhotos, afterPhotoId]);

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPhotoError('Vui lòng chọn file hình ảnh hợp lệ (PNG, JPG, WEBP).');
      return;
    }
    setPhotoError(null);
    setIsCompressing(true);
    try {
      const compressed = await compressImageFile(file);
      setPhotoPreview(compressed);
    } catch (err: any) {
      setPhotoError(err.message || 'Không thể xử lý hình ảnh');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleSavePhoto = (e: React.FormEvent) => {
    e.preventDefault();
    if (!photoPreview) {
      setPhotoError('Vui lòng chọn một tấm ảnh để tải lên');
      return;
    }
    onAddBodyPhoto?.({
      date: photoDate,
      photoUrl: photoPreview,
      pose: photoPose,
      weightKg: photoWeight ? Number(photoWeight) : undefined,
      bodyFatPct: photoBf ? Number(photoBf) : undefined,
      note: photoNote.trim() || undefined,
    });
    setShowPhotoModal(false);
    setPhotoPreview(null);
    setPhotoNote('');
    setPhotoError(null);
    notifySuccess('Đã tải ảnh check body!', `Ảnh góc ${POSE_LABELS[photoPose].label} đã được lưu thành công.`);
  };

  const filteredPoints = useMemo(() => {
    if (range === 'all' || sorted.length === 0) return sorted;
    const now = new Date();
    const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
    const cutoff = new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
    const subset = sorted.filter((p) => p.date >= cutoff);
    return subset.length >= 2 ? subset : sorted;
  }, [sorted, range]);

  const chartSeries: ChartSeries[] = useMemo(() => {
    return [
      {
        key: 'weight',
        label: 'Cân nặng',
        color: '#2563EB',
        unit: 'kg',
        values: filteredPoints.map((p) => ({ x: p.date.slice(5), y: p.weightKg })),
      },
      {
        key: 'bodyFat',
        label: '% Mỡ',
        color: '#2f86e8',
        unit: '%',
        values: filteredPoints.map((p) => ({ x: p.date.slice(5), y: p.bodyFatPct })),
      },
    ];
  }, [filteredPoints]);

  const currentWeight = latest ? latest.weightKg : profile.targetWeightKg;
  const currentBf = latest ? latest.bodyFatPct : profile.targetBodyFatPct;
  const userBmi = bmi(currentWeight, profile.heightCm);
  const userFfmi = ffmi(currentWeight, currentBf, profile.heightCm);
  const userLeanKg = leanMassKg(currentWeight, currentBf);
  const userFatKg = fatMassKg(currentWeight, currentBf);
  const userBmr = bmr(profile, currentWeight);
  const userTdee = tdee(profile, currentWeight);

  const delta = useMemo(() => deltaSummary(points, profile.heightCm), [points, profile.heightCm]);
  const eta = useMemo(() => {
    if (!delta || !latest) return null;
    return etaWeeks(latest.weightKg, profile.targetWeightKg, delta.weightRate);
  }, [delta, latest, profile.targetWeightKg]);

  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const todayPoint = useMemo(() => sorted.find((p) => p.date === todayStr), [sorted, todayStr]);
  const yesterdayStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return d.toISOString().slice(0, 10);
  }, []);
  const yesterdayPoint = useMemo(() => sorted.find((p) => p.date === yesterdayStr), [sorted, yesterdayStr]);

  const checkinStreak = useMemo(() => {
    let streak = 0;
    const dateSet = new Set(points.map((p) => p.date));
    const d = new Date();
    const hasToday = dateSet.has(d.toISOString().slice(0, 10));
    if (!hasToday) {
      d.setDate(d.getDate() - 1);
    }
    while (dateSet.has(d.toISOString().slice(0, 10))) {
      streak++;
      d.setDate(d.getDate() - 1);
    }
    return streak;
  }, [points]);

  // CTG Rolling 7-Day Average & Assessment
  const weeklyRollingStats = useMemo(() => {
    if (sorted.length < 2) return null;
    const now = new Date();
    const d7Cutoff = new Date(now.getTime() - 7 * 86_400_000).toISOString().slice(0, 10);
    const d14Cutoff = new Date(now.getTime() - 14 * 86_400_000).toISOString().slice(0, 10);

    const ptsLast7 = sorted.filter((p) => p.date >= d7Cutoff);
    const ptsPrev7 = sorted.filter((p) => p.date >= d14Cutoff && p.date < d7Cutoff);

    const recentPoints = ptsLast7.length >= 2 ? ptsLast7 : sorted.slice(-4);
    const priorPoints = ptsPrev7.length >= 1 ? ptsPrev7 : sorted.slice(-8, -4);

    if (recentPoints.length === 0) return null;

    const curAvgW = Math.round((recentPoints.reduce((s, p) => s + p.weightKg, 0) / recentPoints.length) * 10) / 10;
    const curAvgBf = Math.round((recentPoints.reduce((s, p) => s + p.bodyFatPct, 0) / recentPoints.length) * 10) / 10;

    let diffW: number | null = null;
    let diffBf: number | null = null;
    if (priorPoints.length > 0) {
      const prevAvgW = priorPoints.reduce((s, p) => s + p.weightKg, 0) / priorPoints.length;
      const prevAvgBf = priorPoints.reduce((s, p) => s + p.bodyFatPct, 0) / priorPoints.length;
      diffW = Math.round((curAvgW - prevAvgW) * 10) / 10;
      diffBf = Math.round((curAvgBf - prevAvgBf) * 10) / 10;
    }

    return {
      curAvgW,
      curAvgBf,
      diffW,
      diffBf,
      sampleCount: recentPoints.length,
    };
  }, [sorted]);

  const [adjustedBanner, setAdjustedBanner] = useState<string | null>(null);
  const [dismissedRecommendation, setDismissedRecommendation] = useState(false);

  const activePhase = useMemo(() => {
    if (!ctgPeriodizedRoadmap?.phases?.length) return null;
    const currentId = ctgPeriodizedRoadmap.activePhaseId;
    if (currentId && currentId !== 'none') {
      const p = ctgPeriodizedRoadmap.phases.find((item) => item.id === currentId);
      if (p) return p;
    }
    return ctgPeriodizedRoadmap.phases.find((p) => p.isCurrent) || ctgPeriodizedRoadmap.phases[0] || null;
  }, [ctgPeriodizedRoadmap]);

  const recommendedAdjustment = useMemo(() => {
    if (!weeklyRollingStats || weeklyRollingStats.diffW === null || !activePhase) return null;
    const diff = weeklyRollingStats.diffW;
    const isCut = profile.goal === 'cut';
    const isBulk = profile.goal === 'bulk';

    if (isCut) {
      if (diff < -0.7) {
        return {
          type: 'increase_carb',
          kcalDelta: 150,
          carbsDelta: 37,
          label: 'Bù +150 kcal Carb (Bảo tồn cơ nạc)',
          reason: 'Cân nặng giảm nhanh hơn -0.7kg/tuần có nguy cơ mất cơ nạc. Tăng nhẹ carb giúp giữ cơ và bảo toàn BMR.',
        };
      }
      if (diff >= -0.1) {
        return {
          type: 'decrease_carb',
          kcalDelta: -120,
          carbsDelta: -30,
          label: 'Giảm -120 kcal Carb (Phá chững cân)',
          reason: 'Cân nặng chững hoặc chưa giảm. Giảm nhẹ 120 kcal tinh bột ở bữa tối để tái tạo thâm hụt calo chuẩn.',
        };
      }
    } else if (isBulk) {
      if (diff > 0.45) {
        return {
          type: 'decrease_carb',
          kcalDelta: -150,
          carbsDelta: -37,
          label: 'Giảm -150 kcal Carb (Tránh mỡ thừa)',
          reason: 'Tăng cân nhanh hơn +0.45kg/tuần dễ tích mỡ bụng. Giảm nhẹ thặng dư để ưu tiên tăng cơ nạc sạch.',
        };
      }
      if (diff < 0.1) {
        return {
          type: 'increase_carb',
          kcalDelta: 180,
          carbsDelta: 45,
          label: 'Tăng +180 kcal Carb (Kích tăng cơ)',
          reason: 'Cân nặng chưa nhích để tạo môi trường đồng hóa (anabolic). Cần thêm thặng dư calo rõ ràng hơn.',
        };
      }
    }
    return null;
  }, [weeklyRollingStats, activePhase, profile.goal]);

  const handleApplyAutoAdjustment = () => {
    if (!recommendedAdjustment || !activePhase || !ctgPeriodizedRoadmap || !onUpdateCtgPeriodizedRoadmap) return;

    const newKcal = Math.max(1200, activePhase.targetKcal + recommendedAdjustment.kcalDelta);
    const newCarbs = Math.max(50, activePhase.macros.carbs + recommendedAdjustment.carbsDelta);

    const updatedPhases = ctgPeriodizedRoadmap.phases.map((p) => {
      if (p.id === activePhase.id) {
        return {
          ...p,
          targetKcal: newKcal,
          macros: {
            ...p.macros,
            carbs: newCarbs,
          },
          note: `${p.note ? p.note + ' · ' : ''}Hiệu chỉnh ZENOX: ${recommendedAdjustment.kcalDelta > 0 ? '+' : ''}${recommendedAdjustment.kcalDelta} kcal carb theo xu hướng 7 ngày.`,
        };
      }
      return p;
    });

    const updatedRoadmap = {
      ...ctgPeriodizedRoadmap,
      phases: updatedPhases,
      updatedAt: Date.now(),
    };

    onUpdateCtgPeriodizedRoadmap(updatedRoadmap);

    if (onUpdateNutritionSettings) {
      onUpdateNutritionSettings({
        overrides: {
          ...(nutritionSettings?.overrides || {}),
          [profile.goal]: {
            kcal: newKcal,
            protein: activePhase.macros.protein,
            carbs: newCarbs,
            fat: activePhase.macros.fat,
          },
        },
        appliedTdeeKcal: undefined,
        appliedTdeeAt: undefined,
        appliedTdeeStartWeightKg: undefined,
      });
    }

    setAdjustedBanner(`Đã cập nhật mục tiêu: Giai đoạn "${activePhase.name}" cập nhật thành ${newKcal} kcal (${newCarbs}g Carb)!`);
    setTimeout(() => setAdjustedBanner(null), 6000);
    notifySuccess(
      'Đã cập nhật mục tiêu dinh dưỡng!',
      `Giai đoạn "${activePhase.name}" cập nhật thành ${newKcal} kcal (${newCarbs}g Carb)!`,
      { category: 'nutrition', targetView: 'health' }
    );
  };

  // Form state
  const [showForm, setShowForm] = useState(false);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [weightKg, setWeightKg] = useState('68');
  const [bodyFatPct, setBodyFatPct] = useState('17');
  const [chestCm, setChestCm] = useState('99');
  const [armCm, setArmCm] = useState('34');
  const [thighCm, setThighCm] = useState('56');
  const [note, setNote] = useState('');

  const handleQuickCheckinToday = () => {
    setDate(todayStr);
    if (todayPoint) {
      setWeightKg(String(todayPoint.weightKg));
      setBodyFatPct(String(todayPoint.bodyFatPct));
      setChestCm(todayPoint.chestCm ? String(todayPoint.chestCm) : '');
      setArmCm(todayPoint.armCm ? String(todayPoint.armCm) : '');
      setThighCm(todayPoint.thighCm ? String(todayPoint.thighCm) : '');
      setNote(todayPoint.note || '');
    } else if (latest) {
      setWeightKg(String(latest.weightKg));
      setBodyFatPct(String(latest.bodyFatPct));
      setChestCm(latest.chestCm ? String(latest.chestCm) : '');
      setArmCm(latest.armCm ? String(latest.armCm) : '');
      setThighCm(latest.thighCm ? String(latest.thighCm) : '');
    }
    setShowForm(true);
  };

  // Body Fat Visual Guide state
  const [showBfGuide, setShowBfGuide] = useState(false);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const w = Number(weightKg);
    if (!weightKg || isNaN(w)) {
      notifyError('Lỗi dữ liệu!', 'Vui lòng nhập cân nặng hợp lệ.');
      return;
    }
    if (w < 30 || w > 250) {
      notifyWarning('Cảnh báo cân nặng!', 'Cân nặng cần nằm trong khoảng 30kg đến 250kg.');
      return;
    }
    const rawBf = bodyFatPct.trim();
    const fallbackBf = latest?.bodyFatPct ?? profile.targetBodyFatPct ?? 18;
    const parsedBf = rawBf === '' ? fallbackBf : Number(rawBf);
    if (isNaN(parsedBf)) {
      notifyError('Lỗi dữ liệu!', '% mỡ ước chừng không hợp lệ (hoặc để trống để giữ mức ước tính hiện tại).');
      return;
    }
    const bf = Math.max(3, Math.min(65, Math.round(parsedBf * 10) / 10));
    onAddPoint({
      date,
      weightKg: w,
      bodyFatPct: bf,
      chestCm: chestCm ? Number(chestCm) : undefined,
      armCm: armCm ? Number(armCm) : undefined,
      thighCm: thighCm ? Number(thighCm) : undefined,
      note: note.trim() || (rawBf === '' ? 'Cân nhanh (giữ % mỡ ước tính)' : undefined),
    });
    setShowForm(false);
    setNote('');
    notifySuccess(
      'Đã lưu chỉ số cơ thể!',
      rawBf === ''
        ? `Cân nặng ${w}kg (giữ ~${bf}% mỡ ước tính) đã được ghi nhận.`
        : `Cân nặng ${w}kg · ~${bf}% mỡ ước tính đã được ghi nhận.`,
      {
        category: 'fitness',
        targetView: 'health',
      }
    );
  };

  return (
    <div className="space-y-6">
      {/* Daily Body Check-in Hero Widget */}
      <div className={`p-4 md:p-5 rounded-2xl border transition-all ${
        todayPoint
          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-950 dark:text-emerald-100'
          : 'bg-amber-500/10 border-amber-500/30 text-amber-950 dark:text-amber-100'
      }`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
              todayPoint ? 'bg-emerald-500 text-white' : 'bg-amber-500 text-white animate-pulse'
            }`}>
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider">
                  {todayPoint ? 'Đã Check Body Hôm Nay' : 'Chưa Check Body Hôm Nay'}
                </span>
                {checkinStreak > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-500 text-white shadow-2xs">
                    🔥 Chuỗi {checkinStreak} ngày
                  </span>
                )}
              </div>
              <div className="text-sm font-semibold mt-0.5">
                {todayPoint ? (
                  <span>
                    Hôm nay: <strong className="font-mono text-base">{todayPoint.weightKg} kg</strong> · <strong className="font-mono">{todayPoint.bodyFatPct}%</strong> mỡ
                    {yesterdayPoint && (
                      <span className="text-xs ml-2 opacity-80 font-mono">
                        ({todayPoint.weightKg - yesterdayPoint.weightKg > 0 ? '+' : ''}{(todayPoint.weightKg - yesterdayPoint.weightKg).toFixed(1)} kg so với hôm qua)
                      </span>
                    )}
                  </span>
                ) : (
                  <span>
                    Chưa ghi nhận thể trạng ngày hôm nay ({new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit' })}).
                  </span>
                )}
              </div>
              <p className="text-xs opacity-75 mt-0.5">
                {todayPoint
                  ? 'Tuyệt vời! Hãy tiếp tục duy trì ghi nhận cân nặng và số đo mỗi sáng sau khi thức dậy.'
                  : 'Cân nặng lúc đói vào sáng sớm là chỉ số chân thực nhất để theo dõi tiến trình giảm mỡ hoặc tăng cơ.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleQuickCheckinToday}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer shadow-xs transition-colors flex items-center gap-1.5 ${
                todayPoint
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-amber-600 hover:bg-amber-700 text-white'
              }`}
            >
              {todayPoint ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>{todayPoint ? 'Cập nhật số đo hôm nay' : 'Check body hôm nay ngay'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPhotoDate(todayStr);
                setShowPhotoModal(true);
              }}
              className="px-3 py-2.5 rounded-xl bg-white/80 dark:bg-gray-800/80 hover:bg-white dark:hover:bg-gray-800 border border-gray-300 dark:border-white/[0.1] text-gray-700 dark:text-gray-200 text-xs font-semibold cursor-pointer shadow-2xs transition-colors flex items-center gap-1.5"
              title="Chụp hoặc tải ảnh check body hôm nay"
            >
              <Camera className="w-4 h-4 text-blue-500" />
              <span>Chụp ảnh body</span>
            </button>
          </div>
        </div>
      </div>

      {/* CTG Rolling 7-Day Assessment Card */}
      {weeklyRollingStats && (
        <div className="bg-gradient-to-r from-blue-900/30 via-indigo-950/20 to-[#0b101b] border border-blue-500/30 rounded-2xl p-4 md:p-5 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/5 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
                <Activity className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-white">
                    Xu Hướng Cân Nặng Trung Bình 7 Ngày (Chuẩn Khoa Học ZENOX)
                  </h4>
                  <span className="text-[10px] font-mono font-semibold px-2 py-0.2 rounded-full bg-blue-500/20 text-blue-300">
                    {weeklyRollingStats.sampleCount} mốc đo
                  </span>
                </div>
                <p className="text-[11px] text-white/50 mt-0.5">
                  Loại trừ dao động nước & muối hàng ngày để phản ánh tốc độ chuyển hóa thực tế.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto font-mono text-xs">
              <div className="px-3 py-1.5 rounded-xl bg-white/5 border border-white/5">
                <span className="text-[10px] uppercase font-sans text-white/40 mr-1.5">TB 7 Ngày:</span>
                <span className="text-white font-extrabold text-sm">{weeklyRollingStats.curAvgW} kg</span>
                <span className="text-orange-400 ml-1.5 font-bold">({weeklyRollingStats.curAvgBf}%)</span>
              </div>
              {weeklyRollingStats.diffW !== null && (
                <div className={`px-3 py-1.5 rounded-xl border font-bold text-xs flex items-center gap-1 ${
                  weeklyRollingStats.diffW <= 0
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                }`}>
                  {weeklyRollingStats.diffW <= 0 ? <TrendingDown className="w-3.5 h-3.5" /> : <TrendingUp className="w-3.5 h-3.5" />}
                  <span>{weeklyRollingStats.diffW > 0 ? `+${weeklyRollingStats.diffW}` : weeklyRollingStats.diffW} kg/tuần</span>
                </div>
              )}
            </div>
          </div>

          {/* Assessment Note */}
          <div className="text-xs text-blue-100/80 leading-relaxed flex items-start gap-2 bg-blue-500/10 p-3 rounded-xl border border-blue-500/20">
            <span className="text-base shrink-0 mt-0.5">💡</span>
            <div>
              {profile.goal === 'cut' ? (
                weeklyRollingStats.diffW !== null && weeklyRollingStats.diffW <= -0.3 && weeklyRollingStats.diffW >= -0.7 ? (
                  <span>
                    <strong>Tốc độ giảm mỡ vàng (-0.3 đến -0.7 kg/tuần):</strong> Thâm hụt calo đang hoàn hảo (~350-500 kcal/ngày). Cơ thể đang đốt mỡ tối đa và bảo toàn nguyên vẹn khối cơ nạc LBM. Hãy giữ vững lộ trình!
                  </span>
                ) : weeklyRollingStats.diffW !== null && weeklyRollingStats.diffW < -0.7 ? (
                  <span>
                    <strong>Cảnh báo giảm cân quá nhanh ({weeklyRollingStats.diffW} kg/tuần):</strong> Giảm trên 0.8kg/tuần có nguy cơ mất cơ nạc và làm chậm chuyển hóa BMR. Bạn nên bổ sung thêm 100-150 kcal từ tinh bột chậm (yến mạch, khoai lang).
                  </span>
                ) : (
                  <span>
                    <strong>Cân nặng trung bình tuần này chưa suy giảm:</strong> Nếu vừa bắt đầu tập tạ nặng hoặc đổi bài, cơ bắp có thể giữ nước bù viêm 1-2 tuần. Hãy kiên nhẫn theo dõi thêm 1 tuần hoặc kiểm tra lại lượng dầu mỡ/gia vị nêm nếm.
                  </span>
                )
              ) : (
                weeklyRollingStats.diffW !== null && weeklyRollingStats.diffW >= 0.2 && weeklyRollingStats.diffW <= 0.4 ? (
                  <span>
                    <strong>Tốc độ tăng cơ tối ưu (+0.2 đến +0.4 kg/tuần):</strong> Mức thặng dư calo lý tưởng (~200-300 kcal/ngày). Cân nặng tăng chủ yếu là khối nạc phì đại, hạn chế tối đa tích mỡ thừa.
                  </span>
                ) : weeklyRollingStats.diffW !== null && weeklyRollingStats.diffW > 0.4 ? (
                  <span>
                    <strong>Cảnh báo tăng cân nhanh (+{weeklyRollingStats.diffW} kg/tuần):</strong> Cơ bắp tự nhiên chỉ có thể tăng tối đa ~1-1.5kg nạc/tháng. Tăng nhanh hơn mức này sẽ tích mỡ thừa, nên giảm nhẹ 100-150 kcal.
                  </span>
                ) : (
                  <span>
                    <strong>Cân nặng chưa tăng để kích thích tăng cơ:</strong> Cần nạp thặng dư calo rõ ràng hơn. Hãy tăng thêm 150-200 kcal/ngày từ cơm trắng hoặc thêm 1 muỗng whey/chuối trước khi tập.
                  </span>
                )
              )}
            </div>
          </div>

          {/* Banner thông báo hiệu chỉnh thành công */}
          {adjustedBanner && (
            <div className="p-3 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-xs font-semibold flex items-center gap-2 animate-fadeIn">
              <Check className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{adjustedBanner}</span>
            </div>
          )}

          {/* Khuyến nghị & Cảnh báo thể trạng từ Huấn Luyện Viên ZENOX Pro */}
          {recommendedAdjustment && !adjustedBanner && !dismissedRecommendation && (
            <div className="p-4 rounded-2xl bg-linear-to-r from-amber-500/15 via-orange-500/10 to-transparent border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs animate-fadeIn">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                  <Zap className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-white flex items-center gap-2">
                    <span>Khuyến nghị thể trạng từ Huấn Luyện Viên ZENOX Pro:</span>
                    <span className="text-amber-300 font-mono font-extrabold">{recommendedAdjustment.label}</span>
                  </div>
                  <div className="text-[11px] text-white/70 mt-1 leading-relaxed">
                    {recommendedAdjustment.reason}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-center">
                <button
                  type="button"
                  onClick={() => {
                    notifyWarning('Khuyến nghị thể trạng ZENOX', recommendedAdjustment.reason, {
                      category: 'fitness',
                      targetView: 'health',
                    });
                    setDismissedRecommendation(true);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-white/15 hover:bg-white/10 text-white/80 hover:text-white font-medium text-xs cursor-pointer transition-colors"
                  title="Gửi nội dung này vào Thông báo hệ thống để xem lại sau"
                >
                  Gửi vào thông báo
                </button>
                <button
                  type="button"
                  onClick={handleApplyAutoAdjustment}
                  className="px-3.5 py-1.5 rounded-xl bg-linear-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-bold text-xs cursor-pointer shadow-md transition-all flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Áp dụng khuyến nghị</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedRecommendation(true)}
                  className="p-1.5 rounded-xl hover:bg-white/10 text-white/50 hover:text-white transition-colors cursor-pointer"
                  title="Bỏ qua đề xuất này"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Top Banner & Quick Target */}
      <div className="bg-gradient-to-r from-orange-500/10 via-amber-500/10 to-transparent dark:from-orange-950/30 dark:via-amber-950/20 rounded-2xl border border-orange-200 dark:border-orange-900/50 p-4 md:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-orange-500 text-white">
              {GOAL_LABEL[profile.goal]}
            </span>
            <span className="text-xs text-gray-500 dark:text-gray-400">
              Sở hữu: <span className="font-semibold text-gray-700 dark:text-gray-200">{profile.name}</span>
            </span>
          </div>
          <h2 className="text-lg md:text-xl font-bold text-gray-900 dark:text-gray-100 mt-1">
            Phân Tích Thành Phần Cơ Thể (InBody)
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            Mục tiêu: {profile.targetWeightKg} kg · {profile.targetBodyFatPct}% mỡ · Chiều cao {profile.heightCm} cm
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowBfGuide((v) => !v)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/80 dark:bg-gray-800/80 hover:bg-white dark:hover:bg-gray-800 border border-gray-300 dark:border-white/[0.1] text-gray-700 dark:text-gray-200 text-xs font-semibold cursor-pointer shadow-2xs transition-all"
            title="Xem hình ảnh đối chiếu và các phân khúc % mỡ"
          >
            <Eye className="w-4 h-4 text-blue-500" />
            <span>Bảng Chuẩn % Mỡ</span>
          </button>

          <button
            onClick={() => setShowForm((v) => !v)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold shadow-xs cursor-pointer transition-colors shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Ghi nhận InBody mới</span>
          </button>
        </div>
      </div>

      {/* Visual Body Fat Matrix Guide */}
      {showBfGuide && (
        <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl p-5 rounded-2xl border border-blue-200 dark:border-blue-900/60 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/[0.08] pb-3">
            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <Eye className="w-4 h-4 text-blue-500" />
                Bảng Ước Lượng % Mỡ Tham Khảo ({profile.sex === 'male' ? 'Nam Giới' : 'Nữ Giới'})
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                % mỡ chỉ mang tính ước chừng tương đối (mắt thường / máy InBody có sai số ±3–5%). Chạm để điền nhanh hoặc bỏ trống khi chỉ cân nặng.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowBfGuide(false)}
              className="text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
            {(profile.sex === 'male'
              ? [
                  { range: '< 10%', label: 'Cắt Nét Thi Đấu', bf: 8, color: 'border-rose-400 bg-rose-50/50 dark:bg-rose-950/20 text-rose-700 dark:text-rose-300', desc: 'Rãnh múi sâu, nổi gân máu, cơ xẻ nét rõ' },
                  { range: '10 - 14%', label: 'Fitness Chuẩn 6 Múi', bf: 12, color: 'border-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300', desc: 'Vóc dáng thể thao lý tưởng, múi bụng rõ ràng' },
                  { range: '15 - 19%', label: 'Khỏe Mạnh Cân Đối', bf: 16, color: 'border-blue-400 bg-blue-50/50 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300', desc: 'Cơ bắp săn chắc, cơ bụng phẳng, khỏe khoắn' },
                  { range: '20 - 24%', label: 'Mức Bình Thường', bf: 22, color: 'border-amber-400 bg-amber-50/50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-300', desc: 'Mỡ mềm vùng eo hông, chưa lộ cơ bụng' },
                  { range: '≥ 25%', label: 'Thừa Mỡ / Béo', bf: 27, color: 'border-red-400 bg-red-50/50 dark:bg-red-950/20 text-red-700 dark:text-red-300', desc: 'Nguy cơ tích tụ mỡ nội tạng, cần siết mỡ' },
                ]
              : [
                  { range: '< 18%', label: 'Vận Động Viên', bf: 16, color: 'border-rose-400 bg-rose-50/50 dark:bg-rose-950/20 text-rose-700 dark:text-rose-300', desc: 'Cực kỳ săn chắc, lộ cơ bắp tay và múi bụng' },
                  { range: '18 - 22%', label: 'Fitness Săn Chắc', bf: 20, color: 'border-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300', desc: 'Cơ bụng số 11, đường cong thể thao rõ rệt' },
                  { range: '23 - 27%', label: 'Vóc Dáng Lý Tưởng', bf: 24, color: 'border-blue-400 bg-blue-50/50 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300', desc: 'Thon gọn, tỷ lệ mỡ vàng, khỏe khoắn nữ tính' },
                  { range: '28 - 32%', label: 'Mức Bình Thường', bf: 30, color: 'border-amber-400 bg-amber-50/50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-300', desc: 'Đầy đặn tự nhiên, dễ duy trì năng lượng' },
                  { range: '≥ 33%', label: 'Thừa Mỡ', bf: 35, color: 'border-red-400 bg-red-50/50 dark:bg-red-950/20 text-red-700 dark:text-red-300', desc: 'Tích mỡ eo đùi, nên kết hợp cardio & thâm hụt' },
                ]
            ).map((tier) => (
              <button
                key={tier.range}
                type="button"
                onClick={() => {
                  setBodyFatPct(String(tier.bf));
                  setShowForm(true);
                  setShowBfGuide(false);
                }}
                className={`p-3 rounded-xl border text-left transition-all hover:scale-[1.02] cursor-pointer ${tier.color}`}
              >
                <div className="font-mono font-bold text-base">{tier.range}</div>
                <div className="text-xs font-bold mt-0.5">{tier.label}</div>
                <p className="text-[11px] opacity-80 mt-1 leading-snug">{tier.desc}</p>
                <div className="mt-2 text-[10px] font-semibold uppercase tracking-wider text-right">
                  Chọn {tier.bf}% →
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Add Form */}
      {showForm && (
        <form onSubmit={handleAdd} className="bg-white dark:bg-white/[0.03] backdrop-blur-xl p-4 rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/[0.08] pb-3">
            <h3 className="text-xs font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-orange-500" />
              Thêm số đo InBody & Thước dây
            </h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
            >
              Hủy
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
            <div>
              <label className="text-[10px] font-semibold text-gray-400 uppercase">Ngày</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 w-full text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
              />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-gray-400 uppercase">Cân nặng (kg)</label>
              <input
                type="number"
                step="0.1"
                required
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="mt-1 w-full text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
              />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-gray-400 uppercase">% Mỡ ước chừng (tùy chọn)</label>
              <input
                type="number"
                step="0.1"
                value={bodyFatPct}
                onChange={(e) => setBodyFatPct(e.target.value)}
                placeholder={`~${latest?.bodyFatPct ?? profile.targetBodyFatPct ?? 18}%`}
                className="mt-1 w-full text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
              />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-gray-400 uppercase">Vòng ngực (cm)</label>
              <input
                type="number"
                step="0.5"
                value={chestCm}
                onChange={(e) => setChestCm(e.target.value)}
                className="mt-1 w-full text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
              />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-gray-400 uppercase">Bắp tay (cm)</label>
              <input
                type="number"
                step="0.5"
                value={armCm}
                onChange={(e) => setArmCm(e.target.value)}
                className="mt-1 w-full text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
              />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-gray-400 uppercase">Vòng đùi (cm)</label>
              <input
                type="number"
                step="0.5"
                value={thighCm}
                onChange={(e) => setThighCm(e.target.value)}
                className="mt-1 w-full text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Ghi chú (ví dụ: Đo sáng sớm chưa ăn uống...)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="flex-1 text-xs px-3 py-2 rounded-lg border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              Lưu đo lường
            </button>
          </div>
        </form>
      )}

      {/* Main Metric Cards Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl p-3.5 rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xs">
          <div className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">Cân nặng hiện tại</div>
          <div className="text-xl font-bold text-gray-900 dark:text-gray-100 mt-1">
            {fmt1(currentWeight)} <span className="text-xs font-normal text-gray-400">kg</span>
          </div>
          <div className="text-[10px] text-gray-400 mt-0.5 font-mono">
            Mục tiêu: {profile.targetWeightKg} kg {currentWeight !== profile.targetWeightKg && (
              <span className={currentWeight > profile.targetWeightKg ? 'text-amber-400 font-semibold' : 'text-blue-400 font-semibold'}>
                ({currentWeight > profile.targetWeightKg ? `-${(currentWeight - profile.targetWeightKg).toFixed(1)}kg` : `+${(profile.targetWeightKg - currentWeight).toFixed(1)}kg`})
              </span>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl p-3.5 rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xs">
          <div className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">% Mỡ cơ thể</div>
          <div className="text-xl font-bold text-orange-600 dark:text-orange-400 mt-1">
            {fmt1(currentBf)} <span className="text-xs font-normal text-gray-400">%</span>
          </div>
          <div className="text-[10px] text-gray-400 mt-0.5 font-mono">
            Mục tiêu: {profile.targetBodyFatPct}% {currentBf !== profile.targetBodyFatPct && (
              <span className={currentBf > profile.targetBodyFatPct ? 'text-amber-400 font-semibold' : 'text-emerald-400 font-semibold'}>
                ({currentBf > profile.targetBodyFatPct ? `-${(currentBf - profile.targetBodyFatPct).toFixed(1)}%` : `+${(profile.targetBodyFatPct - currentBf).toFixed(1)}%`})
              </span>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl p-3.5 rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xs">
          <div className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">Khối cơ nạc (LBM)</div>
          <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
            {fmt1(userLeanKg)} <span className="text-xs font-normal text-gray-400">kg</span>
          </div>
          <div className="text-[10px] text-gray-400 mt-0.5">
            Khối mỡ: {fmt1(userFatKg)} kg
          </div>
        </div>

        <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl p-3.5 rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xs">
          <div className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">Chỉ số FFMI</div>
          <div className="text-xl font-bold text-rose-500 dark:text-rose-400 mt-1">
            {fmt1(userFfmi)}
          </div>
          <div className="text-[10px] text-gray-400 mt-0.5">
            {userFfmi >= 20 ? 'Cơ bắp phát triển' : 'Tiềm năng tăng cơ'}
          </div>
        </div>

        <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl p-3.5 rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xs">
          <div className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">Chỉ số BMI</div>
          <div className="text-xl font-bold text-blue-600 dark:text-blue-400 mt-1">
            {fmt1(userBmi)}
          </div>
          <div className="text-[10px] text-gray-400 mt-0.5">
            {bmiLabel(userBmi)}
          </div>
        </div>

        <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl p-3.5 rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xs">
          <div className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">BMR / TDEE</div>
          <div className="text-xl font-bold text-purple-600 dark:text-purple-400 mt-1">
            {userTdee} <span className="text-xs font-normal text-gray-400">kcal</span>
          </div>
          <div className="text-[10px] text-gray-400 mt-0.5">
            BMR nền: {userBmr} kcal
          </div>
        </div>
      </div>

      {/* Interactive InBody Trend Chart (Weight & Body Fat Dual-Series) */}
      <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] p-4 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <TrendingDown className="w-4 h-4 text-orange-500" />
              Biểu Đồ Xu Hướng Thành Phần Cơ Thể (InBody Dual-Series)
            </h3>
            <p className="text-[11px] text-gray-400 mt-0.5">
              Chạm hoặc click vào các mốc trên biểu đồ để xem chi tiết cân nặng và tỷ lệ mỡ
            </p>
          </div>
          <div className="flex items-center gap-1 bg-gray-100 dark:bg-gray-800 p-0.5 rounded-xl self-start sm:self-auto">
            {(['7d', '30d', '90d', 'all'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`px-2.5 py-1 text-[10px] font-semibold rounded-lg transition-colors cursor-pointer ${
                  range === r
                    ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 shadow-2xs font-bold'
                    : 'text-gray-500 hover:text-gray-900 dark:hover:text-gray-200'
                }`}
              >
                {r === '7d' ? '7 Ngày' : r === '30d' ? '30 Ngày' : r === '90d' ? '90 Ngày' : 'Tất Cả'}
              </button>
            ))}
          </div>
        </div>

        <MultiSeriesLineChart
          series={chartSeries}
          height={180}
          emptyLabel="Chưa có đủ dữ liệu InBody để vẽ biểu đồ."
        />
      </div>

      {/* FFMI Athletic Evaluation Card */}
      {(() => {
        const ffmiEval = ffmiCategory(userFfmi, profile.sex);
        return (
          <div className="bg-gradient-to-r from-indigo-500/10 via-purple-500/10 to-transparent dark:from-indigo-950/20 dark:via-purple-950/20 rounded-2xl border border-indigo-200 dark:border-indigo-900/50 p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-rose-500" />
                <h4 className="text-xs font-bold text-gray-900 dark:text-gray-100">
                  Đánh Giá Chỉ Số Cơ Nạc FFMI: <span className={ffmiEval.tone}>{ffmiEval.label}</span>
                </h4>
              </div>
              <span className="text-xs font-bold text-rose-500 dark:text-rose-400 font-mono">
                FFMI {fmt1(userFfmi)}
              </span>
            </div>
            <p className="text-xs text-gray-600 dark:text-gray-300 mt-1.5">
              {ffmiEval.desc}
            </p>
          </div>
        );
      })()}

      {/* Delta Rate & Tape Measurements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Progress Rate Card */}
        <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-500" />
              Tốc Độ Thay Đổi & Tiến Trình
            </h3>
            {delta && (
              <span className="text-[10px] text-gray-400 font-mono">
                {delta.weeks} tuần theo dõi
              </span>
            )}
          </div>

          {delta ? (
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-white/[0.08]">
                <div className="text-[10px] text-gray-400 uppercase font-semibold">Tốc độ cân nặng</div>
                <div className={`text-base font-bold mt-1 ${delta.weightRate <= 0 ? 'text-emerald-600' : 'text-orange-600'}`}>
                  {fmtSigned(delta.weightRate)} kg/tuần
                </div>
                <div className="text-[10px] text-gray-400 mt-0.5">
                  Tổng: {fmtSigned(delta.weightKg)} kg
                </div>
              </div>

              <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-white/[0.08]">
                <div className="text-[10px] text-gray-400 uppercase font-semibold">Tốc độ mỡ</div>
                <div className="text-base font-bold text-orange-600 dark:text-orange-400 mt-1">
                  {fmtSigned(delta.fatRate)} kg/tuần
                </div>
                <div className="text-[10px] text-gray-400 mt-0.5">
                  % mỡ: {fmtSigned(delta.bodyFatPct)}%
                </div>
              </div>

              <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-white/[0.08]">
                <div className="text-[10px] text-gray-400 uppercase font-semibold">Dự kiến đạt mục tiêu</div>
                <div className="text-base font-bold text-rose-500 dark:text-rose-400 mt-1">
                  {eta !== null ? `~${eta} tuần` : 'Đang đi đúng hướng'}
                </div>
                <div className="text-[10px] text-gray-400 mt-0.5">
                  Khối nạc: {fmtSigned(delta.leanRate)} kg/tuần
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-gray-400 py-4 text-center">
              Cần ít nhất 2 mốc đo InBody để tính toán tốc độ thay đổi.
            </p>
          )}
        </div>

        {/* Tape Measurements Card */}
        <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <Ruler className="w-4 h-4 text-blue-500" />
              Số Đo Thước Dây & Độ Thay Đổi
            </h3>
            {latest && (
              <span className="text-[10px] text-gray-400 font-mono">
                {latest.date}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              {
                label: 'Cơ nạc LBM',
                val: latest ? leanMassKg(latest.weightKg, latest.bodyFatPct) : undefined,
                init: first ? leanMassKg(first.weightKg, first.bodyFatPct) : undefined,
                unit: 'kg',
                color: 'text-rose-500 dark:text-rose-400',
                isLbm: true,
              },
              { label: 'Vòng ngực', val: latest?.chestCm, init: first?.chestCm, unit: 'cm', color: 'text-blue-600' },
              { label: 'Bắp tay', val: latest?.armCm, init: first?.armCm, unit: 'cm', color: 'text-amber-600' },
              { label: 'Vòng đùi', val: latest?.thighCm, init: first?.thighCm, unit: 'cm', color: 'text-emerald-600' },
            ].map((t) => {
              const diff = t.val !== undefined && t.init !== undefined ? Math.round((t.val - t.init) * 10) / 10 : null;
              const isGood = t.isLbm ? (diff !== null && diff > 0) : (diff !== null && diff < 0);
              return (
                <div key={t.label} className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800/50 text-center border border-gray-100 dark:border-white/[0.08]">
                  <div className="text-[10px] text-gray-400 uppercase font-semibold">{t.label}</div>
                  <div className={`text-base font-bold mt-1 ${t.color}`}>
                    {t.val ? `${t.val} ${t.unit}` : '—'}
                  </div>
                  {diff !== null && Math.abs(diff) >= 0.1 ? (
                    <div className={`text-[10px] font-semibold mt-0.5 ${isGood ? 'text-emerald-600 dark:text-emerald-400' : 'text-orange-600 dark:text-orange-400'}`}>
                      {diff > 0 ? `+${diff}` : diff} {t.unit}
                    </div>
                  ) : (
                    <div className="text-[10px] text-gray-400 mt-0.5">Ban đầu: {t.init ?? '—'}</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 4. Body Check Photos & Visual Progress */}
      <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xs p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 dark:border-white/[0.08] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Camera className="w-5 h-5 text-rose-400" />
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                Hình Ảnh Check Body &amp; Tiến Trình Thực Tế
              </h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-600/15 text-rose-400 border border-[#2563EB]/25">
                {bodyPhotos.length} ảnh
              </span>
              <span
                className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/25"
                title="Ảnh Check Body được lưu độc lập: xóa hoặc chỉnh sửa mốc đo cân nặng/InBody không làm mất ảnh."
              >
                Tách rời số đo
              </span>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Hình ảnh trực quan không bao giờ nói dối: theo dõi cơ bắp, độ nét múi bụng và tỉ lệ cơ thể thực tế
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            {bodyPhotos.length >= 2 && (
              <button
                type="button"
                onClick={() => setCompareMode((v) => !v)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                  compareMode
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'border-gray-300 dark:border-white/[0.1] text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800'
                }`}
              >
                <Columns className="w-3.5 h-3.5" />
                <span>{compareMode ? 'Đóng so sánh' : 'So sánh Trước / Sau'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (latest) {
                  setPhotoWeight(String(latest.weightKg));
                  setPhotoBf(String(latest.bodyFatPct));
                }
                setShowPhotoModal(true);
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm ảnh mới</span>
            </button>
          </div>
        </div>

        {/* Before & After Interactive Comparison View */}
        {compareMode && beforePhoto && afterPhoto && (
          <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-950/20 via-[#0b101b]/50 to-orange-950/20 border border-indigo-500/30 dark:border-indigo-500/20 space-y-4 animate-fadeIn">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span className="text-xs font-bold text-white uppercase tracking-wider">
                  Đối Chiếu Tiến Trình Trực Quan (Before &amp; After)
                </span>
              </div>

              <div className="flex items-center flex-wrap gap-2">
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-white/10 border border-white/10 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setCompareStyle('slider')}
                    className={`px-2 py-1 rounded-md font-bold cursor-pointer transition-colors ${
                      compareStyle === 'slider' ? 'bg-indigo-600 text-white' : 'text-white/70 hover:text-white'
                    }`}
                  >
                    Thanh kéo Slider
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompareStyle('side_by_side')}
                    className={`px-2 py-1 rounded-md font-bold cursor-pointer transition-colors ${
                      compareStyle === 'side_by_side' ? 'bg-indigo-600 text-white' : 'text-white/70 hover:text-white'
                    }`}
                  >
                    Song song
                  </button>
                </div>

                {(['front', 'side', 'back'] as PhotoPose[]).map((poseKey) => {
                  const samePose = sortedPhotos.filter((p) => p.pose === poseKey);
                  return (
                    <button
                      key={`pair-${poseKey}`}
                      type="button"
                      disabled={samePose.length < 2}
                      onClick={() => {
                        setBeforePhotoId(samePose[0].id);
                        setAfterPhotoId(samePose[samePose.length - 1].id);
                      }}
                      className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition-colors ${
                        samePose.length >= 2
                          ? 'bg-white/10 hover:bg-white/20 text-white border-white/20 cursor-pointer'
                          : 'bg-white/5 text-white/30 border-white/5 cursor-not-allowed'
                      }`}
                      title={
                        samePose.length >= 2
                          ? `Ghép cặp ${samePose.length} ảnh góc ${POSE_LABELS[poseKey].label}`
                          : `Cần ≥ 2 ảnh góc ${POSE_LABELS[poseKey].label} để ghép cặp`
                      }
                    >
                      Ghép {POSE_LABELS[poseKey].label} ({samePose.length})
                    </button>
                  );
                })}
              </div>

              {/* Quick diff badges */}
              <div className="flex items-center flex-wrap gap-2 text-xs">
                {(() => {
                  const daysBetween = Math.round(
                    Math.abs(new Date(afterPhoto.date).getTime() - new Date(beforePhoto.date).getTime()) / 86400000
                  );
                  const wDiff =
                    afterPhoto.weightKg !== undefined && beforePhoto.weightKg !== undefined
                      ? Math.round((afterPhoto.weightKg - beforePhoto.weightKg) * 10) / 10
                      : null;
                  const bfDiff =
                    afterPhoto.bodyFatPct !== undefined && beforePhoto.bodyFatPct !== undefined
                      ? Math.round((afterPhoto.bodyFatPct - beforePhoto.bodyFatPct) * 10) / 10
                      : null;

                  return (
                    <>
                      <span className="px-2 py-0.5 rounded-full bg-white/10 text-white/80 text-[11px] font-mono">
                        {daysBetween} ngày cách biệt
                      </span>
                      {wDiff !== null && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold font-mono ${
                            wDiff <= 0 ? 'bg-emerald-500/20 text-emerald-400' : 'bg-orange-500/20 text-orange-400'
                          }`}
                        >
                          Cân nặng: {wDiff > 0 ? `+${wDiff}` : wDiff} kg
                        </span>
                      )}
                      {bfDiff !== null && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold font-mono ${
                            bfDiff <= 0 ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
                          }`}
                        >
                          % Mỡ: {bfDiff > 0 ? `+${bfDiff}` : bfDiff}%
                        </span>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>

            {/* Interactive Overlay Slider OR Side-by-Side Dual Photos */}
            {compareStyle === 'slider' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="flex items-center justify-between bg-white/5 border border-white/10 rounded-xl px-3 py-2">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-white/20 text-white">
                      Mốc Trước (Trái)
                    </span>
                    <select
                      value={beforePhoto.id}
                      onChange={(e) => setBeforePhotoId(e.target.value)}
                      className="text-[11px] bg-white/10 text-white px-2 py-1 rounded-lg border border-white/20 focus:outline-none"
                    >
                      {sortedPhotos.map((p) => (
                        <option key={`sl-bf-${p.id}`} value={p.id} className="bg-gray-900 text-white">
                          {p.date} · {POSE_LABELS[p.pose].label} {p.weightKg ? `(${p.weightKg}kg)` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center justify-between bg-white/5 border border-white/10 rounded-xl px-3 py-2">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-rose-600 text-white">
                      Mốc Sau (Phải)
                    </span>
                    <select
                      value={afterPhoto.id}
                      onChange={(e) => setAfterPhotoId(e.target.value)}
                      className="text-[11px] bg-white/10 text-white px-2 py-1 rounded-lg border border-white/20 focus:outline-none"
                    >
                      {sortedPhotos.map((p) => (
                        <option key={`sl-af-${p.id}`} value={p.id} className="bg-gray-900 text-white">
                          {p.date} · {POSE_LABELS[p.pose].label} {p.weightKg ? `(${p.weightKg}kg)` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="relative max-w-md mx-auto aspect-[3/4] rounded-2xl overflow-hidden border border-white/15 bg-slate-950 select-none">
                  {/* Base image: After */}
                  <img
                    src={afterPhoto.photoUrl}
                    alt="After Check Body"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  {/* Clipped overlay: Before */}
                  <img
                    src={beforePhoto.photoUrl}
                    alt="Before Check Body"
                    className="absolute inset-0 w-full h-full object-cover"
                    style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
                  />
                  {/* Divider Handle */}
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.9)] pointer-events-none"
                    style={{ left: `${sliderPct}%` }}
                  >
                    <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-rose-600 border-2 border-white shadow-lg flex items-center justify-center text-[10px] font-bold text-white">
                      ↔
                    </div>
                  </div>
                  {/* Corner Date Badges */}
                  <div className="absolute bottom-3 left-3 px-2 py-1 rounded-lg bg-black/70 text-[10px] font-mono text-white pointer-events-none">
                    Trước: {beforePhoto.date} {beforePhoto.weightKg ? `· ${beforePhoto.weightKg}kg` : ''}
                  </div>
                  <div className="absolute bottom-3 right-3 px-2 py-1 rounded-lg bg-rose-600/90 text-[10px] font-mono text-white pointer-events-none">
                    Sau: {afterPhoto.date} {afterPhoto.weightKg ? `· ${afterPhoto.weightKg}kg` : ''}
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={sliderPct}
                    onChange={(e) => setSliderPct(Number(e.target.value))}
                    aria-label="Thanh kéo so sánh trước và sau"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-10"
                  />
                </div>
                <div className="flex items-center justify-center gap-3 text-[11px] text-white/60">
                  <span>Kéo thanh trượt trên ảnh hoặc bên dưới ({sliderPct}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={sliderPct}
                    onChange={(e) => setSliderPct(Number(e.target.value))}
                    className="w-36 accent-rose-500 cursor-pointer"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Before Column */}
              <div className="bg-slate-100 dark:bg-slate-800/60 rounded-xl p-3 border border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider bg-white/20 text-white">
                    Mốc Trước (Before)
                  </span>
                  <select
                    value={beforePhoto.id}
                    onChange={(e) => setBeforePhotoId(e.target.value)}
                    className="text-[11px] bg-white/10 text-white px-2 py-1 rounded-lg border border-white/20 focus:outline-none"
                  >
                    {sortedPhotos.map((p) => (
                      <option key={`bf-${p.id}`} value={p.id} className="bg-gray-900 text-white">
                        {p.date} · {POSE_LABELS[p.pose].label} {p.weightKg ? `(${p.weightKg}kg)` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div
                  onClick={() => setLightboxPhoto(beforePhoto)}
                  className="aspect-[3/4] rounded-lg overflow-hidden relative cursor-pointer group bg-slate-900/60"
                >
                  <img
                    src={beforePhoto.photoUrl}
                    alt="Before Check Body"
                    className="w-full h-full object-cover group-hover:scale-102 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex flex-col justify-end p-3">
                    <div className="flex items-center justify-between text-white text-xs">
                      <span className="font-mono font-bold">{beforePhoto.date}</span>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full border ${POSE_LABELS[beforePhoto.pose].badgeClass}`}>
                        {POSE_LABELS[beforePhoto.pose].label}
                      </span>
                    </div>
                    {(beforePhoto.weightKg || beforePhoto.bodyFatPct) && (
                      <div className="flex items-center gap-2 mt-1 text-[11px] text-white/80">
                        {beforePhoto.weightKg && <span>{beforePhoto.weightKg} kg</span>}
                        {beforePhoto.bodyFatPct && <span>· {beforePhoto.bodyFatPct}% mỡ</span>}
                      </div>
                    )}
                    {beforePhoto.note && (
                      <p className="text-[10px] text-white/60 italic truncate mt-0.5">{beforePhoto.note}</p>
                    )}
                  </div>
                </div>
              </div>

              {/* After Column */}
              <div className="bg-slate-100 dark:bg-slate-800/60 rounded-xl p-3 border border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider bg-rose-600 text-white">
                    Mốc Sau (After)
                  </span>
                  <select
                    value={afterPhoto.id}
                    onChange={(e) => setAfterPhotoId(e.target.value)}
                    className="text-[11px] bg-white/10 text-white px-2 py-1 rounded-lg border border-white/20 focus:outline-none"
                  >
                    {sortedPhotos.map((p) => (
                      <option key={`af-${p.id}`} value={p.id} className="bg-gray-900 text-white">
                        {p.date} · {POSE_LABELS[p.pose].label} {p.weightKg ? `(${p.weightKg}kg)` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div
                  onClick={() => setLightboxPhoto(afterPhoto)}
                  className="aspect-[3/4] rounded-lg overflow-hidden relative cursor-pointer group bg-slate-900/60"
                >
                  <img
                    src={afterPhoto.photoUrl}
                    alt="After Check Body"
                    className="w-full h-full object-cover group-hover:scale-102 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex flex-col justify-end p-3">
                    <div className="flex items-center justify-between text-white text-xs">
                      <span className="font-mono font-bold">{afterPhoto.date}</span>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full border ${POSE_LABELS[afterPhoto.pose].badgeClass}`}>
                        {POSE_LABELS[afterPhoto.pose].label}
                      </span>
                    </div>
                    {(afterPhoto.weightKg || afterPhoto.bodyFatPct) && (
                      <div className="flex items-center gap-2 mt-1 text-[11px] text-white/80">
                        {afterPhoto.weightKg && <span>{afterPhoto.weightKg} kg</span>}
                        {afterPhoto.bodyFatPct && <span>· {afterPhoto.bodyFatPct}% mỡ</span>}
                      </div>
                    )}
                    {afterPhoto.note && (
                      <p className="text-[10px] text-white/60 italic truncate mt-0.5">{afterPhoto.note}</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
            )}
          </div>
        )}

        {/* Filter bar by Pose */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
          {(['all', 'front', 'side', 'back', 'other'] as const).map((poseKey) => {
            const count =
              poseKey === 'all'
                ? sortedPhotos.length
                : sortedPhotos.filter((p) => p.pose === poseKey).length;
            const label = poseKey === 'all' ? 'Tất cả' : POSE_LABELS[poseKey].label;
            const active = photoPoseFilter === poseKey;

            return (
              <button
                key={poseKey}
                type="button"
                onClick={() => setPhotoPoseFilter(poseKey)}
                className={`px-3 py-1.5 rounded-xl font-medium shrink-0 transition-colors cursor-pointer flex items-center gap-1.5 ${
                  active
                    ? 'bg-rose-600 text-white font-bold shadow-xs'
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                }`}
              >
                <span>{label}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                    active ? 'bg-white/20 text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-500'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Gallery Grid or Empty State */}
        {filteredPhotos.length === 0 ? (
          <div className="py-10 px-4 rounded-2xl border-2 border-dashed border-slate-200 dark:border-white/[0.08] text-center flex flex-col items-center justify-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-orange-500/10 dark:bg-orange-950/30 flex items-center justify-center text-rose-400">
              <Camera className="w-6 h-6" />
            </div>
            <div className="max-w-md">
              <h4 className="text-sm font-bold text-gray-800 dark:text-gray-200">
                {sortedPhotos.length === 0
                  ? 'Chưa có ảnh check body nào'
                  : 'Không có ảnh trong góc chụp này'}
              </h4>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">
                Số đo trên bàn cân chỉ phản ánh 50% câu chuyện. Chụp ảnh check body định kỳ (1-2 tuần/lần)
                giúp bạn thấy rõ múi bụng, vai, ngực và độ săn chắc được cải thiện qua từng tuần!
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPhotoModal(true)}
              className="mt-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
            >
              Tải lên ảnh đầu tiên
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {filteredPhotos.map((photo) => {
              const poseMeta = POSE_LABELS[photo.pose];
              return (
                <div
                  key={photo.id}
                  className="group rounded-2xl overflow-hidden border border-slate-200 dark:border-white/[0.08] bg-gray-50 dark:bg-[#121418] flex flex-col shadow-xs hover:shadow-md transition-shadow relative"
                >
                  {/* Photo with Overlay */}
                  <div
                    onClick={() => setLightboxPhoto(photo)}
                    className="aspect-[3/4] w-full overflow-hidden relative cursor-pointer bg-slate-100 dark:bg-slate-800/60"
                  >
                    <img
                      src={photo.photoUrl}
                      alt={`Check body ${photo.date}`}
                      className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-300"
                      loading="lazy"
                    />

                    {/* Floating Pose Badge */}
                    <div className="absolute top-2 left-2">
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold backdrop-blur-md border ${poseMeta.badgeClass}`}>
                        {poseMeta.label}
                      </span>
                    </div>

                    {/* Zoom Icon Hint */}
                    <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity bg-slate-900/60 text-white p-1 rounded-lg backdrop-blur-xs">
                      <Maximize2 className="w-3.5 h-3.5" />
                    </div>

                    {/* Bottom Gradient with Date & Metric */}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-2.5 flex flex-col justify-end">
                      <div className="flex items-center justify-between text-white text-xs">
                        <span className="font-mono font-bold text-[11px]">{photo.date}</span>
                        {photo.weightKg && (
                          <span className="text-[11px] font-bold text-emerald-400">
                            {photo.weightKg} kg
                          </span>
                        )}
                      </div>
                      {photo.bodyFatPct && (
                        <div className="text-[10px] text-orange-300 font-mono mt-0.5">
                          {photo.bodyFatPct}% mỡ
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Note & Action buttons */}
                  <div className="p-2.5 flex flex-col justify-between flex-1 space-y-2">
                    {photo.note ? (
                      <p className="text-[11px] text-gray-600 dark:text-gray-300 line-clamp-2 leading-relaxed">
                        {photo.note}
                      </p>
                    ) : (
                      <span className="text-[10px] text-gray-400 italic">Không có ghi chú</span>
                    )}

                    <div className="flex items-center justify-between pt-1 border-t border-gray-100 dark:border-white/[0.08]/80 gap-1">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setBeforePhotoId(photo.id);
                            setCompareMode(true);
                          }}
                          className={`text-[10px] px-1.5 py-0.5 rounded-md font-semibold cursor-pointer transition-colors ${
                            beforePhotoId === photo.id
                              ? 'bg-blue-600 text-white'
                              : 'bg-gray-200 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-300'
                          }`}
                          title="Đặt làm mốc Trước để so sánh"
                        >
                          Trước
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAfterPhotoId(photo.id);
                            setCompareMode(true);
                          }}
                          className={`text-[10px] px-1.5 py-0.5 rounded-md font-semibold cursor-pointer transition-colors ${
                            afterPhotoId === photo.id
                              ? 'bg-rose-600 text-white'
                              : 'bg-gray-200 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-300'
                          }`}
                          title="Đặt làm mốc Sau để so sánh"
                        >
                          Sau
                        </button>
                      </div>

                      {confirmDeletePhotoId === photo.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteBodyPhoto?.(photo.id);
                              setConfirmDeletePhotoId(null);
                            }}
                            className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                          >
                            Xóa
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePhotoId(null)}
                            className="px-1.5 py-0.5 rounded bg-gray-200 dark:bg-gray-800 text-gray-700 dark:text-gray-200 text-[10px] font-semibold cursor-pointer"
                          >
                            Hủy
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePhotoId(photo.id)}
                          className="p-1 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition-colors"
                          title="Xóa ảnh này"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Weekly Check-in Inbox (Phase 4 CTG / Tracked.gg Integration) */}
      <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xs p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 dark:border-white/[0.08] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-500" />
              <h3 className="text-xs sm:text-sm font-bold text-gray-900 dark:text-gray-100 uppercase tracking-wider">
                Weekly Check-in Inbox ({weeklyCheckins.length} tuần đã lưu)
              </h3>
            </div>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
              Tổng hợp cân nặng trung bình 7 ngày ({weeklyCheckinDraft.weekStart} → {weeklyCheckinDraft.weekEnd}), độ bám lịch tập &amp; Macro 90–110%.
            </p>
          </div>
          {onAddWeeklyCheckin && (
            <button
              type="button"
              onClick={() => {
                onAddWeeklyCheckin(weeklyCheckinDraft);
                setCheckinNote('');
                notifySuccess('Đã lưu Weekly Check-in!', `Tổng kết tuần ${weeklyCheckinDraft.weekStart} → ${weeklyCheckinDraft.weekEnd}.`);
              }}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors shrink-0"
            >
              Chốt Check-in Tuần Này
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.06]">
            <div className="text-[10px] uppercase font-semibold text-gray-400">TB Cân / %Mỡ 7N</div>
            <div className="font-bold font-mono text-gray-900 dark:text-white mt-0.5">
              {weeklyCheckinDraft.avgWeightKg !== null ? `${weeklyCheckinDraft.avgWeightKg} kg` : '—'}
              {weeklyCheckinDraft.avgBodyFatPct !== null ? ` · ${weeklyCheckinDraft.avgBodyFatPct}%` : ''}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.06]">
            <div className="text-[10px] uppercase font-semibold text-gray-400">Tuân thủ Tập luyện</div>
            <div className="font-bold font-mono text-orange-500 mt-0.5">
              {weeklyCheckinDraft.completedWorkoutsCount}/{weeklyCheckinDraft.plannedWorkoutsCount} buổi ({weeklyCheckinDraft.trainingAdherencePct}%)
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.06]">
            <div className="text-[10px] uppercase font-semibold text-gray-400">Macro 90–110%</div>
            <div className="font-bold font-mono text-emerald-500 mt-0.5">
              {weeklyCheckinDraft.macroAdherencePct}% ({weeklyCheckinDraft.proteinAdherencePct}% đạt Đạm)
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.06]">
            <div className="text-[10px] uppercase font-semibold text-gray-400">Năng lượng tuần (1–5)</div>
            <div className="flex items-center gap-1 mt-1">
              {[1, 2, 3, 4, 5].map((lv) => (
                <button
                  key={lv}
                  type="button"
                  onClick={() => setCheckinEnergy(lv)}
                  className={`w-6 h-6 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                    checkinEnergy === lv
                      ? 'bg-indigo-600 text-white'
                      : 'bg-gray-200 dark:bg-white/10 text-gray-600 dark:text-gray-300'
                  }`}
                >
                  {lv}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 text-xs">
          <input
            type="text"
            value={checkinNote}
            onChange={(e) => setCheckinNote(e.target.value)}
            placeholder="Ghi chú tuần (ví dụ: Giấc ngủ tốt, kẹt công tác thứ 4, tăng tạ bench...)"
            className="flex-1 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-gray-900 px-3 py-2 text-xs text-gray-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          />
          <div className="px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800/50 text-[11px] text-indigo-800 dark:text-indigo-200">
            🤖 {weeklyCheckinDraft.coachFeedback}
          </div>
        </div>

        {weeklyCheckins.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-gray-100 dark:border-white/[0.08]">
            {weeklyCheckins.slice(0, 6).map((ci) => (
              <div
                key={ci.id}
                className="p-3 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                    <span className="font-bold text-gray-900 dark:text-white">
                      {ci.weekStart} → {ci.weekEnd}
                    </span>
                    {ci.avgWeightKg !== null && (
                      <span className="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-500 font-semibold">
                        TB {ci.avgWeightKg}kg
                      </span>
                    )}
                    <span className="px-1.5 py-0.5 rounded bg-orange-500/15 text-orange-500 font-semibold">
                      Tập {ci.trainingAdherencePct}%
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 font-semibold">
                      Macro {ci.macroAdherencePct}%
                    </span>
                    {ci.energyScore && (
                      <span className="text-gray-400">⚡ {ci.energyScore}/5</span>
                    )}
                  </div>
                  <p className="text-[11px] text-gray-600 dark:text-gray-300">
                    {ci.adherenceNote ? `${ci.adherenceNote} — ` : ''}
                    <span className="italic text-indigo-600 dark:text-indigo-300">{ci.coachFeedback}</span>
                  </p>
                </div>
                {onDeleteWeeklyCheckin && (
                  <button
                    type="button"
                    onClick={() => onDeleteWeeklyCheckin(ci.id)}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-rose-500 cursor-pointer"
                    title="Xóa bản ghi check-in tuần này"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Measurement History Table */}
      <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] shadow-xs p-4">
        <h3 className="text-xs font-bold text-gray-900 dark:text-gray-100 mb-3 flex items-center gap-2">
          <Calendar className="w-4 h-4 text-orange-500" />
          Lịch Sử Đo InBody ({points.length} lần đo)
        </h3>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-gray-600 dark:text-gray-300">
            <thead className="text-[10px] uppercase font-semibold bg-gray-50 dark:bg-gray-800/50 text-gray-400 border-b border-slate-200 dark:border-white/[0.08]">
              <tr>
                <th className="py-2.5 px-3">Ngày</th>
                <th className="py-2.5 px-3">Cân nặng</th>
                <th className="py-2.5 px-3">% Mỡ</th>
                <th className="py-2.5 px-3">Khối nạc</th>
                <th className="py-2.5 px-3">FFMI</th>
                <th className="py-2.5 px-3">Số đo (Ngực / Tay / Đùi)</th>
                <th className="py-2.5 px-3">Ghi chú</th>
                <th className="py-2.5 px-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {[...sorted].reverse().map((p) => {
                const lean = leanMassKg(p.weightKg, p.bodyFatPct);
                const userFf = ffmi(p.weightKg, p.bodyFatPct, profile.heightCm);
                return (
                  <tr key={p.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/40">
                    <td className="py-2 px-3 font-semibold text-gray-900 dark:text-gray-100 font-mono">
                      {p.date}
                    </td>
                    <td className="py-2 px-3 font-bold text-gray-800 dark:text-gray-200">
                      {fmt1(p.weightKg)} kg
                    </td>
                    <td className="py-2 px-3 text-orange-600 dark:text-orange-400 font-semibold">
                      {fmt1(p.bodyFatPct)}%
                    </td>
                    <td className="py-2 px-3 text-emerald-600 dark:text-emerald-400">
                      {fmt1(lean)} kg
                    </td>
                    <td className="py-2 px-3 font-mono">
                      {fmt1(userFf)}
                    </td>
                    <td className="py-2 px-3 text-gray-500 dark:text-gray-400">
                      {p.chestCm || '—'} / {p.armCm || '—'} / {p.thighCm || '—'} cm
                    </td>
                    <td className="py-2 px-3 text-gray-400 italic truncate max-w-xs">
                      {p.note || '—'}
                    </td>
                    <td className="py-2 px-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setEditingPoint(p)}
                          className="p-1.5 rounded-lg text-gray-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer transition-colors"
                          title="Chỉnh sửa số đo này"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeletePoint(p.id);
                            notifySuccess('Đã xóa mốc đo!', `Đã xóa mốc đo ngày ${p.date}.`, {
                              category: 'fitness',
                              targetView: 'health',
                            });
                          }}
                          className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition-colors"
                          title="Xóa mốc đo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Upload Photo Modal */}
      {showPhotoModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-3xl border border-slate-200 dark:border-white/[0.08] max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-orange-500/10 text-rose-400">
                  <Camera className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                    Tải Lên Ảnh Check Body
                  </h3>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    Nén tự động tối ưu lưu trữ offline, an toàn và bảo mật trên thiết bị
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowPhotoModal(false);
                  setPhotoPreview(null);
                  setPhotoError(null);
                }}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePhoto} className="space-y-4">
              {photoError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
                  <Info className="w-4 h-4 shrink-0" />
                  <span>{photoError}</span>
                </div>
              )}

              {/* Photo Upload / Preview Zone */}
              <div>
                <label className="block text-[11px] font-semibold uppercase text-gray-500 dark:text-gray-400 mb-1.5">
                  Hình ảnh thể hình
                </label>
                {photoPreview ? (
                  <div className="relative rounded-2xl overflow-hidden border border-gray-300 dark:border-white/[0.1] bg-slate-100 dark:bg-slate-800/60 aspect-[4/3] flex items-center justify-center">
                    <img
                      src={photoPreview}
                      alt="Preview"
                      className="max-h-full max-w-full object-contain"
                    />
                    <div className="absolute bottom-2 right-2 flex items-center gap-2">
                      <label className="px-3 py-1.5 rounded-xl bg-slate-900/70 hover:bg-black/90 text-white text-xs font-semibold backdrop-blur-xs cursor-pointer border border-white/20 transition-colors">
                        Đổi ảnh khác
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handlePhotoFileChange}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                ) : (
                  <label className="border-2 border-dashed border-gray-300 dark:border-white/[0.1] hover:border-rose-500 dark:hover:border-rose-500 rounded-2xl p-6 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors bg-gray-50 dark:bg-white/[0.03]">
                    <div className="w-12 h-12 rounded-2xl bg-orange-500/10 text-rose-400 flex items-center justify-center">
                      <Upload className="w-6 h-6" />
                    </div>
                    <div className="text-center">
                      <span className="text-xs font-bold text-gray-800 dark:text-gray-200">
                        Chọn file ảnh từ thiết bị
                      </span>
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        Hỗ trợ JPG, PNG, WEBP. Tự động nén chất lượng cao.
                      </p>
                    </div>
                    {isCompressing && (
                      <span className="text-xs text-rose-400 font-semibold animate-pulse">
                        Đang tối ưu &amp; nén ảnh...
                      </span>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoFileChange}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {/* Pose Selection */}
              <div>
                <label className="block text-[11px] font-semibold uppercase text-gray-500 dark:text-gray-400 mb-1.5">
                  Góc chụp (Pose)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['front', 'side', 'back', 'other'] as const).map((p) => {
                    const active = photoPose === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPhotoPose(p)}
                        className={`py-2 px-2.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer text-center ${
                          active
                            ? 'bg-rose-600 text-white border-[#2563EB] shadow-xs'
                            : 'border-slate-200 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        {POSE_LABELS[p].label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Date & Metrics (Prefilled from InBody) */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-semibold uppercase text-gray-400 mb-1">
                    Ngày chụp
                  </label>
                  <input
                    type="date"
                    required
                    value={photoDate}
                    onChange={(e) => setPhotoDate(e.target.value)}
                    className="w-full text-xs px-2.5 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase text-gray-400 mb-1">
                    Cân nặng (kg)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    placeholder="VD: 68.5"
                    value={photoWeight}
                    onChange={(e) => setPhotoWeight(e.target.value)}
                    className="w-full text-xs px-2.5 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase text-gray-400 mb-1">
                    % Mỡ cơ thể
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    placeholder="VD: 16.5"
                    value={photoBf}
                    onChange={(e) => setPhotoBf(e.target.value)}
                    className="w-full text-xs px-2.5 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 font-bold"
                  />
                </div>
              </div>

              {/* Note / Caption */}
              <div>
                <label className="block text-[10px] font-semibold uppercase text-gray-400 mb-1">
                  Cảm nhận &amp; Ghi chú buổi check body
                </label>
                <input
                  type="text"
                  placeholder="Ví dụ: Buổi sáng lúc bụng rỗng, cơ bụng và ngực trên bắt đầu rõ..."
                  value={photoNote}
                  onChange={(e) => setPhotoNote(e.target.value)}
                  className="w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                />
              </div>

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-gray-100 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => {
                    setShowPhotoModal(false);
                    setPhotoPreview(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={!photoPreview || isCompressing}
                  className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
                >
                  Lưu Ảnh Vào Tiến Trình
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Fullscreen Lightbox Modal */}
      {lightboxPhoto && (
        <div
          onClick={() => setLightboxPhoto(null)}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl w-full max-h-[95vh] flex flex-col bg-[#121418] rounded-3xl border border-white/10 overflow-hidden shadow-2xl relative"
          >
            {/* Top Toolbar */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-slate-100 dark:bg-slate-800/60">
              <div className="flex items-center gap-3">
                <span className="font-mono text-sm font-bold text-white">
                  {lightboxPhoto.date}
                </span>
                <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold border ${POSE_LABELS[lightboxPhoto.pose].badgeClass}`}>
                  {POSE_LABELS[lightboxPhoto.pose].label}
                </span>
                {lightboxPhoto.weightKg && (
                  <span className="text-xs text-emerald-400 font-bold font-mono">
                    {lightboxPhoto.weightKg} kg
                  </span>
                )}
                {lightboxPhoto.bodyFatPct && (
                  <span className="text-xs text-orange-400 font-bold font-mono">
                    {lightboxPhoto.bodyFatPct}% mỡ
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {confirmDeleteLightbox ? (
                  <div className="flex items-center gap-1.5 rounded-xl bg-rose-500/20 border border-rose-500/40 px-2.5 py-1">
                    <span className="text-xs text-rose-200 font-semibold">Xóa ảnh?</span>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteBodyPhoto?.(lightboxPhoto.id);
                        setConfirmDeleteLightbox(false);
                        setLightboxPhoto(null);
                      }}
                      className="px-2 py-0.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Xóa
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteLightbox(false)}
                      className="px-2 py-0.5 rounded-lg bg-white/10 text-white text-xs font-semibold cursor-pointer"
                    >
                      Hủy
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteLightbox(true)}
                    className="p-2 rounded-xl text-white/50 hover:text-rose-400 hover:bg-white/5 cursor-pointer transition-colors"
                    title="Xóa ảnh này"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteLightbox(false);
                    setLightboxPhoto(null);
                  }}
                  className="p-2 rounded-xl text-white/70 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Photo View */}
            <div className="flex-1 flex items-center justify-center p-3 sm:p-6 overflow-hidden bg-slate-900/50">
              <img
                src={lightboxPhoto.photoUrl}
                alt="Full Body Check"
                className="max-h-[68vh] w-auto max-w-full object-contain rounded-xl shadow-lg"
              />
            </div>

            {/* Note & Bottom Bar */}
            {lightboxPhoto.note && (
              <div className="px-5 py-3 bg-slate-900/60 border-t border-white/10 text-xs text-white/80">
                <span className="text-white/40 mr-1.5 font-semibold">Ghi chú:</span>
                {lightboxPhoto.note}
              </div>
            )}
          </div>
        </div>
      )}
      {editingPoint && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white dark:bg-white/[0.03] backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-white/[0.08] max-w-lg w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/[0.08] pb-3">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <Edit2 className="w-4 h-4 text-blue-500" />
                Chỉnh Sửa Mốc Đo InBody ({editingPoint.date})
              </h3>
              <button
                type="button"
                onClick={() => setEditingPoint(null)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!editingPoint) return;
                onUpdatePoint?.(editingPoint.id, {
                  date: editingPoint.date,
                  weightKg: Number(editingPoint.weightKg),
                  bodyFatPct: Number(editingPoint.bodyFatPct),
                  chestCm: editingPoint.chestCm ? Number(editingPoint.chestCm) : undefined,
                  armCm: editingPoint.armCm ? Number(editingPoint.armCm) : undefined,
                  thighCm: editingPoint.thighCm ? Number(editingPoint.thighCm) : undefined,
                  note: editingPoint.note?.trim() || undefined,
                });
                setEditingPoint(null);
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-semibold uppercase text-gray-400">Ngày đo</label>
                  <input
                    type="date"
                    value={editingPoint.date}
                    onChange={(e) => setEditingPoint({ ...editingPoint, date: e.target.value })}
                    className="mt-1 w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                    required
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold uppercase text-gray-400">Cân nặng (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={editingPoint.weightKg}
                    onChange={(e) =>
                      setEditingPoint({ ...editingPoint, weightKg: Number(e.target.value) || 0 })
                    }
                    className="mt-1 w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold uppercase text-gray-400">% Mỡ ước chừng (tùy chọn)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="3"
                    max="65"
                    value={editingPoint.bodyFatPct || ''}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!isNaN(val)) {
                        setEditingPoint({ ...editingPoint, bodyFatPct: val });
                      }
                    }}
                    placeholder="Ước chừng %"
                    className="mt-1 w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 font-bold"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold uppercase text-gray-400">Vòng ngực (cm)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={editingPoint.chestCm || ''}
                    onChange={(e) =>
                      setEditingPoint({ ...editingPoint, chestCm: Number(e.target.value) || undefined })
                    }
                    placeholder="Tùy chọn"
                    className="mt-1 w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold uppercase text-gray-400">Bắp tay (cm)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={editingPoint.armCm || ''}
                    onChange={(e) =>
                      setEditingPoint({ ...editingPoint, armCm: Number(e.target.value) || undefined })
                    }
                    placeholder="Tùy chọn"
                    className="mt-1 w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                  />
                </div>
                <div className="col-span-2">
                  <label className="text-[10px] font-semibold uppercase text-gray-400">Ghi chú</label>
                  <input
                    type="text"
                    value={editingPoint.note || ''}
                    onChange={(e) => setEditingPoint({ ...editingPoint, note: e.target.value })}
                    placeholder="Ghi chú buổi đo InBody..."
                    className="mt-1 w-full text-xs px-3 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-gray-100 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setEditingPoint(null)}
                  className="px-3.5 py-2 rounded-xl border border-gray-300 dark:border-white/[0.1] text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  Lưu Thay Đổi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

