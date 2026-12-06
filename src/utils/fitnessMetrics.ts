import {
  ACTIVITY_FACTOR,
  BodyPoint,
  CtgPeriodizedRoadmap,
  CtgProfile,
  CtgRoadmapPhase,
  Exercise,
  FoodItem,
  Goal,
  HealthDayLog,
  MealLog,
  MealSlot,
  MEAL_LABEL,
  MuscleGroup,
  NutritionSettings,
  PlannedSession,
  RoutineSplitTemplate,
  SPORT_MET,
  SetLog,
  Sex,
  SportSession,
  SportType,
  WorkoutSession,
  CronometerScores,
  MuscleVolumeLandmark,
  ProgressiveOverloadComparison,
  MUSCLE_LABEL,
  CustomRecipe,
  DailyTargetSnapshot,
  AwayBreakPeriod,
  BodyCheckPhoto,
  WeeklyCheckinRecord,
} from '../types/productivity';
import { CalendarEvent } from '../types/calendar';
import { findConflictingEvents, isWorkoutCalendarEvent, minutesToHHmm, timeToMinutes } from './calendarUtils';
import { getWorkoutWeekOccurrence, isLegacyQuickWorkoutLog, isPlannedWorkoutCompleted, isValidWorkoutSet, plannedWorkoutDates } from './workoutTracking';

// ---------------------------------------------------------------------------
// Dates & Formatting
// ---------------------------------------------------------------------------

export function formatDateString(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function todayString(): string {
  return formatDateString(new Date());
}

export function parseDateString(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Parses `DD/MM/YYYY`, `YYYY-MM-DD`, or `DD-MM-YY` Vietnamese date strings safely. */
export function parseVnDate(str: string): Date {
  if (!str || typeof str !== 'string') return new Date(NaN);
  const trimmed = str.trim();
  const parts = trimmed.split(/[/.-]/);
  if (parts.length === 3) {
    const p0 = parseInt(parts[0], 10);
    const p1 = parseInt(parts[1], 10);
    const p2 = parseInt(parts[2], 10);
    if (isNaN(p0) || isNaN(p1) || isNaN(p2)) return new Date(NaN);
    if (parts[0].length === 4) {
      return new Date(p0, p1 - 1, p2);
    }
    const year = p2 < 100 ? 2000 + p2 : p2;
    return new Date(year, p1 - 1, p0);
  }
  return new Date(trimmed);
}

/** `2026-10-30` -> `30/10` */
export function shortDate(s: string): string {
  const [, m, d] = s.split('-');
  return `${d}/${m}`;
}

/** `2026-10-30` -> `30/10/2026` */
export function longDate(s: string): string {
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}

const WEEKDAY = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];

export function weekdayLabel(s: string): string {
  return WEEKDAY[parseDateString(s).getDay()];
}

/** Monday-based week start for the week containing `s`. */
export function startOfWeek(s: string): string {
  const d = parseDateString(s);
  const shift = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - shift);
  return formatDateString(d);
}

export function addDays(s: string, days: number): string {
  const d = parseDateString(s);
  d.setDate(d.getDate() + days);
  return formatDateString(d);
}

export function daysBetween(from: string, to: string): number {
  const a = parseDateString(from).getTime();
  const b = parseDateString(to).getTime();
  return Math.round((b - a) / 86_400_000);
}

// ---------------------------------------------------------------------------
// Number formatting
// ---------------------------------------------------------------------------

const vi1 = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const vi0 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });

export function fmt1(n: number): string {
  return vi1.format(n);
}

export function fmt0(n: number): string {
  return vi0.format(n);
}

/** `1500` -> `1.500`; signed for deltas. */
export function fmtSigned(n: number, digits = 1): string {
  if (Math.abs(n) < 0.05) return '0';
  const body = digits === 0 ? fmt0(Math.abs(n)) : fmt1(Math.abs(n));
  return `${n > 0 ? '+' : '−'}${body}`;
}

/** `value` with a unit, or `—` when the value is unknown. */
export function withUnit(value: number | null | undefined, unit: string, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${digits === 0 ? fmt0(value) : fmt1(value)} ${unit}`;
}

export function sexLabel(sex: Sex): string {
  return sex === 'male' ? 'Nam' : 'Nữ';
}

// ---------------------------------------------------------------------------
// Body composition & InBody
// ---------------------------------------------------------------------------

/** Body-fat based BMI-style index: lean mass (kg) / height (m)². */
export function ffmi(weightKg: number, bodyFatPct: number, heightCm: number): number {
  if (weightKg <= 0 || heightCm <= 0) return 0;
  const lean = weightKg * (1 - bodyFatPct / 100);
  const m = heightCm / 100;
  return Math.round((lean / (m * m)) * 10) / 10;
}

export function fatMassKg(weightKg: number, bodyFatPct: number): number {
  return Math.round(weightKg * (bodyFatPct / 100) * 10) / 10;
}

export function leanMassKg(weightKg: number, bodyFatPct: number): number {
  return Math.round((weightKg - fatMassKg(weightKg, bodyFatPct)) * 10) / 10;
}

export function bmi(weightKg: number, heightCm: number): number {
  if (weightKg <= 0 || heightCm <= 0) return 0;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

export function bmiLabel(value: number): string {
  if (value <= 0) return 'Chưa có dữ liệu';
  if (value < 18.5) return 'Thiếu cân';
  if (value < 25) return 'Bình thường';
  if (value < 30) return 'Thừa cân';
  return 'Béo phì';
}

export function ffmiCategory(value: number, sex: Sex = 'male'): { label: string; tone: string; desc: string } {
  if (value <= 0) return { label: 'Chưa đủ dữ liệu', tone: 'text-gray-400', desc: 'Cần thêm chỉ số cân nặng và % mỡ.' };
  if (sex === 'male') {
    if (value < 18) return { label: 'Dưới trung bình', tone: 'text-amber-500', desc: 'Cần tăng cường dinh dưỡng và tập khối lượng để dày cơ.' };
    if (value < 20) return { label: 'Trung bình', tone: 'text-blue-500', desc: 'Mức cơ nạc của người bình thường, nền tảng tốt để phát triển.' };
    if (value < 22) return { label: 'Tốt / Đô vừa', tone: 'text-emerald-500', desc: 'Hình thể cân đối, cơ bắp săn chắc rõ nét.' };
    if (value < 25) return { label: 'Rất tốt / Vận động viên', tone: 'text-indigo-500', desc: 'Khối lượng cơ nạc ấn tượng đạt chuẩn fitness thi đấu.' };
    return { label: 'Thượng thừa / Giới hạn tự nhiên', tone: 'text-purple-500', desc: 'Đỉnh cao tiềm năng di truyền cơ nạc tự nhiên.' };
  } else {
    if (value < 14) return { label: 'Dưới trung bình', tone: 'text-amber-500', desc: 'Cần tăng cường dinh dưỡng và khối lượng cơ.' };
    if (value < 16) return { label: 'Trung bình', tone: 'text-blue-500', desc: 'Mức cơ nạc cơ bản khỏe mạnh.' };
    if (value < 18) return { label: 'Tốt / Săn chắc', tone: 'text-emerald-500', desc: 'Cơ bắp thon gọn, săn chắc lý tưởng.' };
    if (value < 21) return { label: 'Rất tốt / Vận động viên', tone: 'text-indigo-500', desc: 'Khối lượng cơ nạc chuẩn vận động viên chuyên nghiệp.' };
    return { label: 'Thượng thừa', tone: 'text-purple-500', desc: 'Mức cơ nạc vượt trội.' };
  }
}

export interface BodyPointDerived extends BodyPoint {
  fatKg: number;
  leanKg: number;
  ffmi: number;
  bmi: number;
}

export function derivePoint(p: BodyPoint, heightCm: number): BodyPointDerived {
  return {
    ...p,
    fatKg: fatMassKg(p.weightKg, p.bodyFatPct),
    leanKg: leanMassKg(p.weightKg, p.bodyFatPct),
    ffmi: ffmi(p.weightKg, p.bodyFatPct, heightCm),
    bmi: bmi(p.weightKg, heightCm),
  };
}

export function sortPoints(points: BodyPoint[]): BodyPoint[] {
  return [...points].sort((a, b) => a.date.localeCompare(b.date));
}

export function latestPoint(points: BodyPoint[]): BodyPoint | null {
  const sorted = sortPoints(points);
  return sorted.length > 0 ? sorted[sorted.length - 1] : null;
}

export interface DeltaSummary {
  weightKg: number;
  fatKg: number;
  leanKg: number;
  bodyFatPct: number;
  ffmi: number;
  weeks: number;
  /** kg per week, negative = losing. */
  weightRate: number;
  fatRate: number;
  leanRate: number;
}

export function deltaSummary(points: BodyPoint[], heightCm: number): DeltaSummary | null {
  const sorted = sortPoints(points);
  if (sorted.length < 2) return null;

  const first = derivePoint(sorted[0], heightCm);
  const last = derivePoint(sorted[sorted.length - 1], heightCm);
  const weeks = Math.max(daysBetween(first.date, last.date) / 7, 1 / 7);

  const round = (n: number) => Math.round(n * 100) / 100;

  return {
    weightKg: round(last.weightKg - first.weightKg),
    fatKg: round(last.fatKg - first.fatKg),
    leanKg: round(last.leanKg - first.leanKg),
    bodyFatPct: round(last.bodyFatPct - first.bodyFatPct),
    ffmi: round(last.ffmi - first.ffmi),
    weeks: Math.round(weeks * 10) / 10,
    weightRate: round((last.weightKg - first.weightKg) / weeks),
    fatRate: round((last.fatKg - first.fatKg) / weeks),
    leanRate: round((last.leanKg - first.leanKg) / weeks),
  };
}

/**
 * Estimated weeks until the target is reached, using the observed rate.
 */
export function etaWeeks(current: number, target: number, ratePerWeek: number): number | null {
  const gap = target - current;
  if (Math.abs(gap) < 0.05) return 0;
  if (ratePerWeek === 0) return null;
  if (Math.sign(gap) !== Math.sign(ratePerWeek)) return null;
  return Math.max(1, Math.round(Math.abs(gap / ratePerWeek)));
}

// ---------------------------------------------------------------------------
// Energy & Metabolism
// ---------------------------------------------------------------------------

export function getCtgProfileAge(profile: Pick<CtgProfile, 'age' | 'birthYear'>, year = new Date().getFullYear()): number {
  const ageFromYear = year - Number(profile.birthYear);
  if (Number.isInteger(profile.birthYear) && ageFromYear >= 10 && ageFromYear <= 120) return ageFromYear;
  return Number.isFinite(profile.age) && profile.age > 0 ? profile.age : 0;
}

export function getCtgTrainingMonths(startDate?: string, asOf = new Date()): number | undefined {
  if (!startDate) return undefined;
  const start = parseAnyDateStr(startDate);
  if (formatDateString(start) !== startDate || startDate > formatDateString(asOf)) return undefined;
  const yearMonths = (asOf.getFullYear() - start.getFullYear()) * 12;
  return yearMonths + asOf.getMonth() - start.getMonth() - Number(asOf.getDate() < start.getDate());
}

/** Mifflin–St Jeor formula */
export function bmr(profile: CtgProfile, weightKg: number): number {
  const age = getCtgProfileAge(profile);
  if (![weightKg, profile.heightCm, age].every((value) => Number.isFinite(value) && value > 0)) return 0;
  const base = 10 * weightKg + 6.25 * profile.heightCm - 5 * age;
  const value = profile.sex === 'male' ? base + 5 : base - 161;
  return Math.round(value);
}

export function tdee(profile: CtgProfile, weightKg: number): number {
  const base = bmr(profile, weightKg);
  const multiplier = ACTIVITY_FACTOR[profile.activity];
  return Number.isFinite(multiplier) ? Math.round(base * multiplier) : 0;
}

/** Goal-driven kcal target: −15% to cut, +10% to bulk, flat to maintain. */
export function calorieTarget(tdeeValue: number, goal: Goal, offset = 0): number {
  if (!Number.isFinite(tdeeValue) || tdeeValue <= 0) return 0;
  const factor = goal === 'cut' ? 0.85 : goal === 'bulk' ? 1.1 : 1;
  return Math.round(tdeeValue * factor + (Number.isFinite(offset) ? offset : 0));
}

export interface MacroTargets {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  manual: boolean;
}

/**
 * Protein 1.8-2.0 g/kg, fat 20% of kcal during cut (capped 30-55g) or 25% for maintain/bulk, carbs fill the rest.
 */
export function macroTargets(
  kcal: number,
  weightKg: number,
  goal: Goal,
  settings: NutritionSettings
): MacroTargets {
  const override = settings?.overrides?.[goal];
  if (
    override &&
    ((override.protein ?? 0) > 0 || (override.carbs ?? 0) > 0 || (override.fat ?? 0) > 0 || (override.kcal ?? 0) > 0)
  ) {
    const energy = override.kcal || kcal;
    const p = override.protein ?? Math.round((Number.isFinite(weightKg) ? weightKg : 0) * (goal === 'cut' ? 2.0 : 1.8));
    const defaultFat = goal === 'cut'
      ? Math.max(30, Math.min(55, Math.round((energy * 0.2) / 9)))
      : Math.round((energy * 0.25) / 9);
    const f = override.fat ?? defaultFat;
    const c = override.carbs ?? Math.max(0, Math.round((energy - p * 4 - f * 9) / 4));
    const totalKcal = override.kcal || Math.round(p * 4 + c * 4 + f * 9);
    return {
      kcal: totalKcal,
      protein: p,
      carbs: c,
      fat: f,
      manual: true,
    };
  }

  if (!Number.isFinite(kcal) || !Number.isFinite(weightKg) || kcal <= 0 || weightKg <= 0) {
    return { kcal: 0, protein: 0, carbs: 0, fat: 0, manual: false };
  }

  const protein = Math.round(weightKg * (goal === 'cut' ? 2.0 : 1.8));
  const fat = goal === 'cut'
    ? Math.max(30, Math.min(55, Math.round((kcal * 0.2) / 9)))
    : Math.round((kcal * 0.25) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));

  return {
    kcal: Math.round(protein * 4 + carbs * 4 + fat * 9),
    protein,
    carbs,
    fat,
    manual: false,
  };
}

/** MET-based estimate for non-gym sports. */
export function sportCalories(session: SportSession, weightKg: number): number {
  if (weightKg <= 0 || session.durationMin <= 0) return 0;
  return Math.round((SPORT_MET[session.type] * 3.5 * weightKg * session.durationMin) / 200);
}

/** Gym energy estimate based on lifted volume and sets. */
export function gymCalories(sets: SetLog[], weightKg: number): number {
  if (weightKg <= 0) return 0;
  const volume = sets.reduce((sum, s) => sum + s.weightKg * s.reps, 0);
  return Math.round(volume * 0.012 + sets.length * 3.5);
}

// ---------------------------------------------------------------------------
// Nutrition logs
// ---------------------------------------------------------------------------

export interface MealTotals {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

const EMPTY_TOTALS: MealTotals = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

export function mealTotals(meal: MealLog): MealTotals {
  return meal.items.reduce<MealTotals>(
    (acc, item) => ({
      kcal: acc.kcal + (item.kcal || 0),
      protein: acc.protein + (item.protein || 0),
      carbs: acc.carbs + (item.carbs || 0),
      fat: acc.fat + (item.fat || 0),
    }),
    { ...EMPTY_TOTALS }
  );
}

export function dayTotals(meals: MealLog[], date: string): MealTotals {
  return meals
    .filter((m) => m.date === date)
    .reduce<MealTotals>(
      (acc, meal) => {
        const t = mealTotals(meal);
        return {
          kcal: acc.kcal + t.kcal,
          protein: acc.protein + t.protein,
          carbs: acc.carbs + t.carbs,
          fat: acc.fat + t.fat,
        };
      },
      { ...EMPTY_TOTALS }
    );
}

export function averageIntake(meals: MealLog[], days: number, today: string): number {
  const from = addDays(today, -(days - 1));
  const scoped = meals.filter((m) => m.date >= from && m.date <= today);
  if (scoped.length === 0) return 0;
  const dates = new Set(scoped.map((m) => m.date));
  const total = scoped.reduce((sum, m) => sum + mealTotals(m).kcal, 0);
  return Math.round(total / Math.max(dates.size, 1));
}

export function itemFromTotals(name: string, amount: number, unit: 'g' | 'ml', t: MealTotals): FoodItem {
  return { name, amount, unit, kcal: t.kcal, protein: t.protein, carbs: t.carbs, fat: t.fat };
}

/**
 * Heuristic parser for Vietnamese food description.
 */
export const FOOD_LEXICON: { keys: string[]; per100: MealTotals; unit: 'g' | 'ml' }[] = [
  { keys: ['cơm trắng', 'cơm', 'cơm nguội'], per100: { kcal: 130, protein: 2.7, carbs: 28, fat: 0.3 }, unit: 'g' },
  { keys: ['cơm tấm', 'sườn'], per100: { kcal: 185, protein: 7.5, carbs: 28, fat: 5 }, unit: 'g' },
  { keys: ['ức gà', 'gà'], per100: { kcal: 165, protein: 31, carbs: 0, fat: 3.6 }, unit: 'g' },
  { keys: ['thịt bò', 'bò'], per100: { kcal: 250, protein: 26, carbs: 0, fat: 15 }, unit: 'g' },
  { keys: ['thịt lợn', 'thịt heo', 'heo', 'lợn'], per100: { kcal: 240, protein: 26, carbs: 0, fat: 14 }, unit: 'g' },
  { keys: ['trứng', 'hột gà'], per100: { kcal: 155, protein: 13, carbs: 1.1, fat: 11 }, unit: 'g' },
  { keys: ['cá hồi', 'hồi'], per100: { kcal: 208, protein: 20, carbs: 0, fat: 13 }, unit: 'g' },
  { keys: ['cá ngừ', 'cá'], per100: { kcal: 132, protein: 28, carbs: 0, fat: 1.2 }, unit: 'g' },
  { keys: ['tôm'], per100: { kcal: 99, protein: 24, carbs: 0.2, fat: 0.3 }, unit: 'g' },
  { keys: ['khoai lang'], per100: { kcal: 86, protein: 1.6, carbs: 20, fat: 0.1 }, unit: 'g' },
  { keys: ['yến mạch', 'oats'], per100: { kcal: 389, protein: 16.9, carbs: 66, fat: 6.9 }, unit: 'g' },
  { keys: ['sữa tươi', 'sữa'], per100: { kcal: 42, protein: 3.4, carbs: 5, fat: 1 }, unit: 'ml' },
  { keys: ['sữa chua', 'yogurt'], per100: { kcal: 60, protein: 3.5, carbs: 5, fat: 3 }, unit: 'g' },
  { keys: ['whey', 'protein'], per100: { kcal: 385, protein: 75, carbs: 8, fat: 4 }, unit: 'g' },
  { keys: ['chuối'], per100: { kcal: 89, protein: 1.1, carbs: 23, fat: 0.3 }, unit: 'g' },
  { keys: ['táo'], per100: { kcal: 52, protein: 0.3, carbs: 14, fat: 0.2 }, unit: 'g' },
  { keys: ['bơ', 'avocado'], per100: { kcal: 160, protein: 2, carbs: 9, fat: 15 }, unit: 'g' },
  { keys: ['hạt', 'hạnh nhân', 'hạt điều'], per100: { kcal: 580, protein: 21, carbs: 22, fat: 50 }, unit: 'g' },
  { keys: ['rau', 'salad', 'cải', 'muống'], per100: { kcal: 25, protein: 1.5, carbs: 4, fat: 0.3 }, unit: 'g' },
  { keys: ['phở'], per100: { kcal: 105, protein: 6, carbs: 16, fat: 2 }, unit: 'g' },
  { keys: ['bún bò', 'bún'], per100: { kcal: 115, protein: 6.5, carbs: 17, fat: 2.5 }, unit: 'g' },
  { keys: ['bún chả'], per100: { kcal: 155, protein: 8.5, carbs: 20, fat: 4.5 }, unit: 'g' },
  { keys: ['bánh mì'], per100: { kcal: 265, protein: 9, carbs: 49, fat: 3.2 }, unit: 'g' },
  { keys: ['xôi'], per100: { kcal: 280, protein: 5, carbs: 58, fat: 2.5 }, unit: 'g' },
  { keys: ['đậu hũ', 'đậu phụ'], per100: { kcal: 76, protein: 8, carbs: 1.9, fat: 4.8 }, unit: 'g' },
];

export interface ParsedFood {
  item: FoodItem;
  recognised: boolean;
}

const DEFAULT_AMOUNT = 100;

export function parseFoodText(text: string): ParsedFood[] {
  const segments = text
    .split(/[,;\n+]| và /gi)
    .map((s) => s.trim())
    .filter(Boolean);

  return segments.map((segment) => {
    const lower = segment.toLowerCase();

    // Quantity: "200g", "200 g", "1 bát", "2 quả" -> first number wins
    const numMatch = /(\d+(?:[.,]\d+)?)\s*(g|gram|ml|kg|l)?/.exec(lower);
    let amount = DEFAULT_AMOUNT;
    let unit: 'g' | 'ml' = 'g';

    if (numMatch) {
      const raw = Number(numMatch[1].replace(',', '.'));
      const suffix = numMatch[2];
      if (Number.isFinite(raw) && raw > 0) {
        if (suffix === 'kg' || suffix === 'l') amount = raw * 1000;
        else if (suffix === 'g' || suffix === 'gram' || suffix === 'ml') amount = raw;
        else amount = raw * DEFAULT_AMOUNT; // "2 quả" -> assume 100g portion
      }
      if (suffix === 'ml' || suffix === 'l') unit = 'ml';
    }

    const entry = FOOD_LEXICON.find((f) => f.keys.some((k) => lower.includes(k)));
    if (!entry) {
      // Sensible baseline estimation instead of leaving raw 0 kcal
      const factor = amount / 100;
      return {
        item: {
          name: segment,
          amount,
          unit,
          kcal: Math.round(135 * factor),
          protein: Math.round(6.5 * factor * 10) / 10,
          carbs: Math.round(18 * factor * 10) / 10,
          fat: Math.round(3.5 * factor * 10) / 10,
        },
        recognised: false,
      };
    }

    const factor = amount / 100;
    return {
      item: {
        name: segment,
        amount,
        unit: entry.unit === 'ml' ? 'ml' : unit,
        kcal: Math.round(entry.per100.kcal * factor),
        protein: Math.round(entry.per100.protein * factor * 10) / 10,
        carbs: Math.round(entry.per100.carbs * factor * 10) / 10,
        fat: Math.round(entry.per100.fat * factor * 10) / 10,
      },
      recognised: true,
    };
  });
}

export interface MacroTextItem {
  slot: MealSlot;
  name: string;
  amount: number;
  unit: 'g' | 'ml';
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

function parseMacroMealSlot(val: string): MealSlot {
  const lower = String(val).toLowerCase();
  if (lower.includes('break') || lower.includes('sáng')) return 'breakfast';
  if (lower.includes('lunch') || lower.includes('trưa')) return 'lunch';
  if (lower.includes('din') || lower.includes('tối')) return 'dinner';
  return 'snack';
}

/**
 * Offline parser for structured macro snippets, JSON blocks, markdown tables,
 * or bulleted meal descriptions (e.g. "1. Ức gà (200g): 330 kcal, 62g protein").
 */
export function parseMacroTextResponse(rawText: string, defaultSlot: MealSlot = 'lunch'): MacroTextItem[] {
  if (!rawText || !rawText.trim()) return [];
  const text = rawText.trim();

  let jsonString = '';
  const codeBlockMatch = /```(?:json)?\s*([\s\S]*?)\s*```/i.exec(text);
  if (codeBlockMatch) {
    jsonString = codeBlockMatch[1].trim();
  } else {
    const bracketMatch = /\[\s*\{[\s\S]*\}\s*\]/.exec(text);
    if (bracketMatch) {
      jsonString = bracketMatch[0].trim();
    } else {
      const singleObjMatch = /\{[\s\S]*"name"[\s\S]*\}/.exec(text);
      if (singleObjMatch) {
        jsonString = `[${singleObjMatch[0].trim()}]`;
      }
    }
  }

  if (jsonString) {
    try {
      const parsed = JSON.parse(jsonString);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      const validItems: MacroTextItem[] = [];

      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const name = String(item.name || item.food || item.item || 'Món ăn').trim();
        const slot = parseMacroMealSlot(item.slot || item.meal || defaultSlot);
        const amount = Number(item.amount || item.weight || item.quantity) || 150;
        const unit = item.unit === 'ml' ? 'ml' : 'g';
        const kcal = Number(item.kcal || item.calories || item.calorie) || 0;
        const protein = Number(item.protein || item.prot || item.p) || 0;
        const carbs = Number(item.carbs || item.carb || item.c) || 0;
        const fat = Number(item.fat || item.f) || 0;

        if (name && (kcal > 0 || protein > 0 || carbs > 0 || fat > 0)) {
          validItems.push({
            slot,
            name,
            amount: Math.round(amount),
            unit,
            kcal: Math.round(kcal || protein * 4 + carbs * 4 + fat * 9),
            protein: Math.round(protein * 10) / 10,
            carbs: Math.round(carbs * 10) / 10,
            fat: Math.round(fat * 10) / 10,
          });
        }
      }

      if (validItems.length > 0) return validItems;
    } catch {
      // JSON parse failed, fall through to line-by-line parser
    }
  }

  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const heuristicItems: MacroTextItem[] = [];

  for (const line of lines) {
    if (/^\|?[-:\s|]+\|?$/.test(line)) continue;
    let cleanLine = line.replace(/^[-*•\d.]+\s*/, '').replace(/^\|\s*/, '').replace(/\s*\|$/, '');

    let itemSlot = defaultSlot;
    const slotPrefixMatch = /^(?:bữa\s+)?(sáng|trưa|tối|phụ|breakfast|lunch|dinner|snack)\s*[:\-–]\s*(.*)$/i.exec(cleanLine);
    if (slotPrefixMatch) {
      itemSlot = parseMacroMealSlot(slotPrefixMatch[1]);
      cleanLine = slotPrefixMatch[2].trim();
    }

    const kcalMatch = /(\d+(?:\.\d+)?)\s*(?:kcal|calo|calories)/i.exec(cleanLine);
    const pMatch = /(\d+(?:\.\d+)?)\s*g?\s*(?:protein|đạm|p\b)/i.exec(cleanLine);
    const cMatch = /(\d+(?:\.\d+)?)\s*g?\s*(?:carbs|carb|tinh bột|c\b)/i.exec(cleanLine);
    const fMatch = /(\d+(?:\.\d+)?)\s*g?\s*(?:fat|chất béo|mỡ|béo|f\b)/i.exec(cleanLine);

    if (kcalMatch || pMatch || cMatch || fMatch) {
      let namePart = cleanLine
        .replace(/\(.*?\)/g, '')
        .replace(/\[.*?\]/g, '')
        .split(/[:|]/)[0]
        .replace(/(\d+(?:\.\d+)?)\s*(?:kcal|calo|calories|protein|đạm|p|carbs|carb|tinh bột|c|fat|chất béo|béo|f)\b.*/i, '')
        .trim();

      if (!namePart || namePart.length < 2) {
        namePart = cleanLine.split(/[,-]/)[0].trim();
      }

      const kcal = kcalMatch ? Number(kcalMatch[1]) : 0;
      const protein = pMatch ? Number(pMatch[1]) : 0;
      const carbs = cMatch ? Number(cMatch[1]) : 0;
      const fat = fMatch ? Number(fMatch[1]) : 0;
      const calcKcal = kcal > 0 ? kcal : Math.round(protein * 4 + carbs * 4 + fat * 9);

      if (namePart && (calcKcal > 0 || protein > 0 || carbs > 0 || fat > 0)) {
        heuristicItems.push({
          slot: itemSlot,
          name: namePart.replace(/^[-*•:\s]+/, '').trim() || 'Món ăn',
          amount: 150,
          unit: 'g',
          kcal: calcKcal,
          protein: Math.round(protein * 10) / 10,
          carbs: Math.round(carbs * 10) / 10,
          fat: Math.round(fat * 10) / 10,
        });
      }
    }
  }

  return heuristicItems;
}

// ---------------------------------------------------------------------------
// Training & Volume
// ---------------------------------------------------------------------------

export function setVolume(sets: SetLog[]): number {
  return Math.round(sets.reduce((sum, s) => sum + s.weightKg * s.reps, 0));
}

export function sessionDurationMin(session: WorkoutSession): number {
  if (!session.finishedAt) return 0;
  return Math.max(1, Math.round((session.finishedAt - session.startedAt) / 60_000));
}

export function weeklyVolume(
  sessions: WorkoutSession[],
  weeks: number,
  today: string
): { weekStart: string; volume: number; sessions: number }[] {
  const rows: { weekStart: string; volume: number; sessions: number }[] = [];
  const currentWeek = startOfWeek(today);

  for (let i = weeks - 1; i >= 0; i--) {
    const weekStart = addDays(currentWeek, -7 * i);
    const weekEnd = addDays(weekStart, 6);
    const scoped = sessions.filter((s) => s.date >= weekStart && s.date <= weekEnd);
    rows.push({
      weekStart,
      volume: scoped.reduce((sum, s) => sum + setVolume(s.sets), 0),
      sessions: scoped.length,
    });
  }

  return rows;
}

export function setsByMuscle(
  sessions: WorkoutSession[],
  exercises: { id: string; muscle: string }[]
): Record<string, number> {
  const byId = new Map(exercises.map((e) => [e.id, e.muscle]));
  const out: Record<string, number> = {};
  for (const session of sessions) {
    for (const set of session.sets) {
      const muscle = byId.get(set.exerciseId);
      if (!muscle) continue;
      out[muscle] = (out[muscle] || 0) + 1;
    }
  }
  return out;
}

export function personalRecords(sessions: WorkoutSession[]): Record<string, { weightKg: number; reps: number }> {
  const out: Record<string, { weightKg: number; reps: number }> = {};
  for (const session of sessions) {
    if (isLegacyQuickWorkoutLog(session)) continue;
    for (const set of session.sets) {
      if (set.setType === 'warmup' || !isValidWorkoutSet(set)) continue;
      const current = out[set.exerciseId];
      if (!current || set.weightKg > current.weightKg) {
        out[set.exerciseId] = { weightKg: set.weightKg, reps: set.reps };
      }
    }
  }
  return out;
}

export function buildWorkoutEvents(
  workoutSessions: WorkoutSession[],
  plannedSessions: PlannedSession[],
  currentWeekStart: string
): Array<{
  id: string;
  title: string;
  description?: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  allDay: boolean;
  calendarId: string;
  color: string;
  type: 'event';
  isCompleted?: boolean;
  createdAt: number;
}> {
  const events: Array<{
    id: string;
    title: string;
    description?: string;
    startDate: string;
    startTime: string;
    endDate: string;
    endTime: string;
    allDay: boolean;
    calendarId: string;
    color: string;
    type: 'event';
    isCompleted?: boolean;
    createdAt: number;
  }> = [];

  // Completed workout sessions
  for (const w of workoutSessions) {
    const started = new Date(w.startedAt);
    const finished = w.finishedAt && w.finishedAt > w.startedAt ? new Date(w.finishedAt) : null;
    const sets = isLegacyQuickWorkoutLog(w) ? [] : w.sets.filter(isValidWorkoutSet);
    const hasDuration = !isLegacyQuickWorkoutLog(w) && (finished !== null || sets.length > 0);
    const hasActualDate = formatDateString(started) === w.date;
    const startTimeStr = hasDuration ? `${String(started.getHours()).padStart(2, '0')}:${String(started.getMinutes()).padStart(2, '0')}` : '00:00';
    const startMinute = Math.floor(w.startedAt / 60_000) * 60_000;
    const end = finished
      ? new Date(Math.max(finished.getTime(), startMinute + 60_000))
      : new Date(w.startedAt + 3600000);
    const endTimeStr = hasDuration ? `${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}` : '23:59';
    const endDate = hasDuration ? formatDateString(end) : w.date;

    events.push({
      id: `wo-ev-${w.id}`,
      title: `💪 ${w.title}`,
      description: sets.length
        ? `Đã hoàn thành ${sets.length} hiệp tập. Tổng khối lượng: ${setVolume(sets.filter((set) => set.setType !== 'warmup')).toLocaleString()} kg.`
        : w.note || 'Đã tập. Chưa ghi chi tiết từng hiệp.',
      startDate: w.date,
      startTime: hasActualDate ? startTimeStr : '00:00',
      endDate: hasActualDate ? endDate : w.date,
      endTime: hasActualDate ? endTimeStr : '23:59',
      allDay: !hasDuration || !hasActualDate,
      calendarId: 'health',
      color: '#ff6025',
      type: 'event',
      isCompleted: true,
      createdAt: w.startedAt,
    });
  }

  // Confirmed times replace the current week's defaults by occurrence, including future bookings.
  const weeks = new Set([currentWeekStart]);
  for (const plan of plannedSessions) {
    for (const week of Object.keys(plan.weekSlots ?? {})) {
      if (week > currentWeekStart) weeks.add(week);
    }
  }
  for (const week of [...weeks].sort()) {
    const schedule = plannedSessions.map((plan) => ({ plan, ...getWorkoutWeekOccurrence(plan, week, addDays) }));
    for (const { plan: p, date: sessionDate, slot } of schedule) {
      if (!slot && week !== currentWeekStart) continue;
      const dayPlans = schedule.filter((item) => item.date === sessionDate).map((item) => item.plan);
      if (isPlannedWorkoutCompleted(p, sessionDate, workoutSessions, dayPlans)) continue;
      const endMinute = slot ? timeToMinutes(slot.startTime) + slot.durationMinutes : undefined;
      events.push({
        id: slot ? `plan-ev-${p.id}-${week}-confirmed` : `plan-ev-${p.id}-${sessionDate}`,
        title: `🏋️ Giáo án: ${p.title}`,
        description: `Lịch tập theo kế hoạch (${p.prescriptions.length} bài tập).`,
        startDate: sessionDate,
        startTime: slot?.startTime ?? '17:30',
        endDate: sessionDate,
        endTime: endMinute === undefined ? '18:45' : endMinute === 1440 ? '24:00' : minutesToHHmm(endMinute),
        allDay: false,
        calendarId: 'health',
        color: '#2f86e8',
        type: 'event',
        isCompleted: false,
        createdAt: Date.now(),
      });
    }
  }

  return events;
}

// ---------------------------------------------------------------------------
// Standard Exercise Library
// ---------------------------------------------------------------------------

export const EXERCISES: Exercise[] = [
  { id: 'bench-press', name: 'Bench Press', muscle: 'chest', equipment: 'Barbell', cue: 'Siết vai, chạm ngực, đẩy thẳng' },
  { id: 'incline-db-press', name: 'Incline Dumbbell Press', muscle: 'chest', equipment: 'Dumbbell', cue: 'Ghế 30°, cổ tay thẳng' },
  { id: 'cable-fly', name: 'Cable Fly', muscle: 'chest', equipment: 'Cable', cue: 'Khuỷu hơi cong, ép ngực' },
  { id: 'lat-pulldown', name: 'Lat Pulldown', muscle: 'back', equipment: 'Cable', cue: 'Kéo bằng khuỷu, không ngả người' },
  { id: 'barbell-row', name: 'Barbell Row', muscle: 'back', equipment: 'Barbell', cue: 'Lưng trung tính, kéo về rốn' },
  { id: 'seated-cable-row', name: 'Seated Cable Row', muscle: 'back', equipment: 'Cable', cue: 'Ưỡn ngực, siết bả vai' },
  { id: 'pull-up', name: 'Pull Up', muscle: 'back', equipment: 'Bodyweight', cue: 'Vai hạ trước khi kéo' },
  { id: 'back-squat', name: 'Back Squat', muscle: 'legs', equipment: 'Barbell', cue: 'Gối theo mũi chân, thở ra khi lên' },
  { id: 'romanian-deadlift', name: 'Romanian Deadlift', muscle: 'legs', equipment: 'Barbell', cue: 'Đẩy hông ra sau, giữ tạ sát chân' },
  { id: 'leg-press', name: 'Leg Press', muscle: 'legs', equipment: 'Machine', cue: 'Không khoá gối, gối không đổ vào trong' },
  { id: 'leg-curl', name: 'Leg Curl', muscle: 'legs', equipment: 'Machine', cue: 'Siết mông, kéo chậm 2 giây' },
  { id: 'calf-raise', name: 'Calf Raise', muscle: 'legs', equipment: 'Machine', cue: 'Xuống hết biên, giữ 1 giây' },
  { id: 'ohp', name: 'Overhead Press', muscle: 'shoulders', equipment: 'Barbell', cue: 'Siết bụng, không ưỡn lưng' },
  { id: 'lateral-raise', name: 'Lateral Raise', muscle: 'shoulders', equipment: 'Dumbbell', cue: 'Nâng tới ngang vai, khuỷu dẫn' },
  { id: 'face-pull', name: 'Face Pull', muscle: 'shoulders', equipment: 'Cable', cue: 'Kéo về trán, xoay ngoài' },
  { id: 'barbell-curl', name: 'Barbell Curl', muscle: 'arms', equipment: 'Barbell', cue: 'Khuỷu cố định, không đu' },
  { id: 'triceps-pushdown', name: 'Triceps Pushdown', muscle: 'arms', equipment: 'Cable', cue: 'Khuỷu sát thân, duỗi hết' },
  { id: 'hammer-curl', name: 'Hammer Curl', muscle: 'arms', equipment: 'Dumbbell', cue: 'Cổ tay trung tính' },
  { id: 'cable-crunch', name: 'Cable Crunch', muscle: 'core', equipment: 'Cable', cue: 'Gập bụng, không kéo tay' },
  { id: 'hanging-leg-raise', name: 'Hanging Leg Raise', muscle: 'core', equipment: 'Bodyweight', cue: 'Không đung đưa' },
  { id: 'plank', name: 'Plank', muscle: 'core', equipment: 'Bodyweight', cue: 'Siết bụng, mông ngang vai' },
  { id: 'treadmill', name: 'Treadmill', muscle: 'cardio', equipment: 'Machine', cue: 'Nhịp đều, thở mũi' },
  { id: 'hip-thrust', name: 'Barbell Hip Thrust', muscle: 'legs', equipment: 'Barbell', cue: 'Tựa lưng ghế, siết đỉnh mông 1 giây, cằm gập nhẹ' },
  { id: 'bulgarian-split-squat', name: 'Bulgarian Split Squat', muscle: 'legs', equipment: 'Dumbbell', cue: 'Chân sau kê ghế, dồn trọng tâm chân trước' },
  { id: 'incline-barbell-press', name: 'Incline Barbell Press', muscle: 'chest', equipment: 'Barbell', cue: 'Ghế nghiêng 30-45 độ, hạ tạ chạm ngực trên' },
  { id: 'chest-dips', name: 'Chest Dips', muscle: 'chest', equipment: 'Bodyweight', cue: 'Hơi đổ người ra trước 15 độ, mở rộng cùi chỏ nhẹ' },
  { id: 'cable-lateral-raise', name: 'Cable Lateral Raise', muscle: 'shoulders', equipment: 'Cable', cue: 'Kéo dây ngang vai, duy trì kháng lực liên tục' },
  { id: 'rear-delt-fly', name: 'Rear Delt Fly', muscle: 'shoulders', equipment: 'Dumbbell', cue: 'Cúi người gập hông, mở rộng hai cánh tay ép vai sau' },
  { id: 'incline-db-curl', name: 'Incline Dumbbell Curl', muscle: 'arms', equipment: 'Dumbbell', cue: 'Ghế 45 độ, căng dãn tối đa bắp tay trước' },
  { id: 'skull-crusher', name: 'Skull Crusher', muscle: 'arms', equipment: 'Barbell', cue: 'Hạ tạ về đỉnh đầu, cố định cùi chỏ vuông góc' },
  { id: 'straight-arm-pulldown', name: 'Straight Arm Pulldown', muscle: 'back', equipment: 'Cable', cue: 'Tay thẳng khóa nhẹ khớp, kéo ép cơ xô sát người' },
  { id: 'push-up', name: 'Standard Push Up', muscle: 'chest', equipment: 'Bodyweight', cue: 'Siết bụng, hạ người ngực gần chạm sàn, đẩy dứt khoát' },
  { id: 'diamond-push-up', name: 'Diamond Push Up', muscle: 'arms', equipment: 'Bodyweight', cue: 'Hai bàn tay chụm hình kim cương, tập trung tay sau' },
  { id: 'pike-push-up', name: 'Pike Push Up', muscle: 'shoulders', equipment: 'Bodyweight', cue: 'Đẩy hông cao hình chữ V ngược, dồn lực vào vai' },
  { id: 'inverted-row', name: 'Inverted Row / Bodyweight Row', muscle: 'back', equipment: 'Bodyweight', cue: 'Giữ thân thẳng như tấm ván, kéo ngực sát xà' },
  { id: 'chin-up', name: 'Chin Up (Lòng bàn tay hướng vào)', muscle: 'arms', equipment: 'Bodyweight', cue: 'Kéo cằm vượt xà, kích hoạt bắp tay trước cực đại' },
  { id: 'dips', name: 'Parallel Bar Dips', muscle: 'arms', equipment: 'Bodyweight', cue: 'Thân thẳng góc 90 độ, đẩy thẳng khóa tay sau' },
  { id: 'deadlift', name: 'Barbell Deadlift', muscle: 'back', equipment: 'Barbell', cue: 'Khóa chặt xô, gồng core, đạp chân kéo tạ sát cẳng chân' },
  { id: 'cable-kickback', name: 'Cable Glute Kickback', muscle: 'legs', equipment: 'Cable', cue: 'Đá gót chân ra sau, siết chặt đỉnh cơ mông 1 giây' },
  { id: 'leg-extension', name: 'Leg Extension', muscle: 'legs', equipment: 'Machine', cue: 'Đá duỗi gối, siết cứng đùi trước đỉnh chuyển động' },
  { id: 'shrugs', name: 'Dumbbell Shrugs', muscle: 'shoulders', equipment: 'Dumbbell', cue: 'Nâng vai sát tai, giữ 1 giây không xoay khớp vai' },
  { id: 'abductor-machine', name: 'Hip Abduction Machine', muscle: 'legs', equipment: 'Machine', cue: 'Mở rộng gối ép kháng lực, tập trung mép mông trên' },
  { id: 'pec-deck', name: 'Pec Deck Machine Fly', muscle: 'chest', equipment: 'Machine', cue: 'Khuỷu tay tì đệm, ép cơ ngực chạm nhau đỉnh co' },
  { id: 't-bar-row', name: 'Chest Supported T-Bar Row', muscle: 'back', equipment: 'Machine', cue: 'Ngực tựa đệm, kéo cùi chỏ về hông siết chặt lưng xô' },
  { id: 'pullover', name: 'Top Half Pullover', muscle: 'back', equipment: 'Cable', cue: 'Khóa nhẹ khớp khuỷu, kéo ép cơ xô nửa biên độ trên' },
  { id: 'preacher-curl', name: 'Preacher Curl', muscle: 'arms', equipment: 'Barbell', cue: 'Tựa bắp tay lên đệm dốc, cô lập bắp tay trước' },
  { id: 'overhead-triceps-ext', name: 'Overhead Rope Triceps Extension', muscle: 'arms', equipment: 'Cable', cue: 'Dây thừng kéo qua đầu, tách hai đầu dây duỗi tay sau' },
  { id: 'machine-shoulder-press', name: 'Gymleco / Machine Shoulder Press', muscle: 'shoulders', equipment: 'Machine', cue: 'Đẩy thẳng tạ máy, kiểm soát hạ chậm 2 giây' },
];

export const exerciseById = (id: string, customList: Exercise[] = []): Exercise | undefined =>
  [...EXERCISES, ...customList].find((e) => e.id === id);

export const generateSplitSessions = (template: RoutineSplitTemplate): PlannedSession[] => {
  switch (template) {
    case 'ppl':
      return [
        {
          id: 'ppl-push',
          weekIndex: 0,
          dayIndex: 0,
          title: 'Push (Đẩy: Ngực, Vai & Tay sau)',
          dayOfWeek: 'Thứ 2',
          prescriptions: [
            { exerciseId: 'bench-press', sets: 4, reps: '6-8', rpe: 8, restSeconds: 120 },
            { exerciseId: 'incline-db-press', sets: 3, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'ohp', sets: 3, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'lateral-raise', sets: 4, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'triceps-pushdown', sets: 3, reps: '10-12', rpe: 9, restSeconds: 60 },
          ],
        },
        {
          id: 'ppl-pull',
          weekIndex: 0,
          dayIndex: 1,
          title: 'Pull (Kéo: Lưng & Tay trước)',
          dayOfWeek: 'Thứ 3',
          prescriptions: [
            { exerciseId: 'lat-pulldown', sets: 4, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'barbell-row', sets: 4, reps: '6-8', rpe: 8, restSeconds: 120 },
            { exerciseId: 'face-pull', sets: 4, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'barbell-curl', sets: 3, reps: '10-12', rpe: 8, restSeconds: 60 },
            { exerciseId: 'hammer-curl', sets: 3, reps: '10-12', rpe: 8, restSeconds: 60 },
          ],
        },
        {
          id: 'ppl-legs',
          weekIndex: 0,
          dayIndex: 2,
          title: 'Legs & Core (Chân & Bụng)',
          dayOfWeek: 'Thứ 4',
          prescriptions: [
            { exerciseId: 'back-squat', sets: 4, reps: '6-8', rpe: 8, restSeconds: 120 },
            { exerciseId: 'romanian-deadlift', sets: 3, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'leg-press', sets: 3, reps: '10-12', rpe: 8, restSeconds: 90 },
            { exerciseId: 'leg-curl', sets: 3, reps: '10-12', rpe: 9, restSeconds: 60 },
            { exerciseId: 'calf-raise', sets: 4, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'hanging-leg-raise', sets: 3, reps: '12-15', rpe: 8, restSeconds: 60 },
          ],
        },
        {
          id: 'ppl-push-2',
          weekIndex: 0,
          dayIndex: 3,
          title: 'Push Hypertrophy (Đẩy Phì Đại)',
          dayOfWeek: 'Thứ 5',
          prescriptions: [
            { exerciseId: 'incline-db-press', sets: 4, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'cable-fly', sets: 3, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'lateral-raise', sets: 4, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'triceps-pushdown', sets: 4, reps: '10-12', rpe: 9, restSeconds: 60 },
          ],
        },
        {
          id: 'ppl-pull-2',
          weekIndex: 0,
          dayIndex: 4,
          title: 'Pull Hypertrophy (Kéo Phì Đại)',
          dayOfWeek: 'Thứ 6',
          prescriptions: [
            { exerciseId: 'pull-up', sets: 4, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'seated-cable-row', sets: 4, reps: '10-12', rpe: 8, restSeconds: 90 },
            { exerciseId: 'face-pull', sets: 3, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'hammer-curl', sets: 3, reps: '10-12', rpe: 8, restSeconds: 60 },
          ],
        },
      ];
    case 'upper_lower':
      return [
        {
          id: 'ul-upper-1',
          weekIndex: 0,
          dayIndex: 0,
          title: 'Upper Power (Thân Trên Sức Mạnh)',
          dayOfWeek: 'Thứ 2',
          prescriptions: [
            { exerciseId: 'bench-press', sets: 4, reps: '5-6', rpe: 8, restSeconds: 120 },
            { exerciseId: 'barbell-row', sets: 4, reps: '6-8', rpe: 8, restSeconds: 120 },
            { exerciseId: 'ohp', sets: 3, reps: '6-8', rpe: 8, restSeconds: 90 },
            { exerciseId: 'lat-pulldown', sets: 3, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'barbell-curl', sets: 3, reps: '8-10', rpe: 8, restSeconds: 60 },
          ],
        },
        {
          id: 'ul-lower-1',
          weekIndex: 0,
          dayIndex: 1,
          title: 'Lower Power (Thân Dưới Sức Mạnh)',
          dayOfWeek: 'Thứ 3',
          prescriptions: [
            { exerciseId: 'back-squat', sets: 4, reps: '5-6', rpe: 8, restSeconds: 150 },
            { exerciseId: 'romanian-deadlift', sets: 3, reps: '6-8', rpe: 8, restSeconds: 120 },
            { exerciseId: 'leg-press', sets: 3, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'calf-raise', sets: 4, reps: '10-12', rpe: 9, restSeconds: 60 },
            { exerciseId: 'cable-crunch', sets: 3, reps: '12-15', rpe: 8, restSeconds: 60 },
          ],
        },
        {
          id: 'ul-upper-2',
          weekIndex: 0,
          dayIndex: 3,
          title: 'Upper Hypertrophy (Thân Trên Phì Đại)',
          dayOfWeek: 'Thứ 5',
          prescriptions: [
            { exerciseId: 'incline-db-press', sets: 4, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'seated-cable-row', sets: 4, reps: '10-12', rpe: 8, restSeconds: 90 },
            { exerciseId: 'lateral-raise', sets: 4, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'cable-fly', sets: 3, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'triceps-pushdown', sets: 3, reps: '10-12', rpe: 9, restSeconds: 60 },
          ],
        },
        {
          id: 'ul-lower-2',
          weekIndex: 0,
          dayIndex: 4,
          title: 'Lower Hypertrophy (Thân Dưới Phì Đại)',
          dayOfWeek: 'Thứ 6',
          prescriptions: [
            { exerciseId: 'leg-press', sets: 4, reps: '10-12', rpe: 8, restSeconds: 90 },
            { exerciseId: 'leg-curl', sets: 4, reps: '10-12', rpe: 9, restSeconds: 60 },
            { exerciseId: 'calf-raise', sets: 4, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'hanging-leg-raise', sets: 3, reps: '12-15', rpe: 8, restSeconds: 60 },
            { exerciseId: 'plank', sets: 3, reps: '45-60s', rpe: 8, restSeconds: 60 },
          ],
        },
      ];
    case 'arnold':
      return [
        {
          id: 'arn-cb-1',
          weekIndex: 0,
          dayIndex: 0,
          title: 'Chest & Back (Ngực & Lưng Xô)',
          dayOfWeek: 'Thứ 2',
          prescriptions: [
            { exerciseId: 'bench-press', sets: 4, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'barbell-row', sets: 4, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'incline-db-press', sets: 3, reps: '10-12', rpe: 8, restSeconds: 90 },
            { exerciseId: 'lat-pulldown', sets: 3, reps: '10-12', rpe: 8, restSeconds: 90 },
            { exerciseId: 'cable-fly', sets: 3, reps: '12-15', rpe: 9, restSeconds: 60 },
          ],
        },
        {
          id: 'arn-sa-1',
          weekIndex: 0,
          dayIndex: 1,
          title: 'Shoulders & Arms (Vai & Tay)',
          dayOfWeek: 'Thứ 3',
          prescriptions: [
            { exerciseId: 'ohp', sets: 4, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'lateral-raise', sets: 4, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'face-pull', sets: 3, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'barbell-curl', sets: 3, reps: '10-12', rpe: 8, restSeconds: 60 },
            { exerciseId: 'triceps-pushdown', sets: 3, reps: '10-12', rpe: 9, restSeconds: 60 },
            { exerciseId: 'hammer-curl', sets: 3, reps: '10-12', rpe: 8, restSeconds: 60 },
          ],
        },
        {
          id: 'arn-legs-1',
          weekIndex: 0,
          dayIndex: 2,
          title: 'Legs & Core (Chân & Bụng)',
          dayOfWeek: 'Thứ 4',
          prescriptions: [
            { exerciseId: 'back-squat', sets: 4, reps: '8-10', rpe: 8, restSeconds: 120 },
            { exerciseId: 'romanian-deadlift', sets: 3, reps: '10-12', rpe: 8, restSeconds: 90 },
            { exerciseId: 'leg-press', sets: 3, reps: '10-12', rpe: 8, restSeconds: 90 },
            { exerciseId: 'leg-curl', sets: 3, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'hanging-leg-raise', sets: 3, reps: '12-15', rpe: 8, restSeconds: 60 },
          ],
        },
      ];
    case 'bro_split':
      return [
        {
          id: 'bro-chest',
          weekIndex: 0,
          dayIndex: 0,
          title: 'Chest Day (Ngực & Tay Sau)',
          dayOfWeek: 'Thứ 2',
          prescriptions: [
            { exerciseId: 'bench-press', sets: 4, reps: '6-8', rpe: 8, restSeconds: 120 },
            { exerciseId: 'incline-db-press', sets: 4, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'cable-fly', sets: 3, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'chest-dips', sets: 3, reps: '8-10', rpe: 8, restSeconds: 75 },
            { exerciseId: 'triceps-pushdown', sets: 4, reps: '10-12', rpe: 9, restSeconds: 60 },
          ],
        },
        {
          id: 'bro-back',
          weekIndex: 0,
          dayIndex: 1,
          title: 'Back Day (Lưng Xô & Tay Trước)',
          dayOfWeek: 'Thứ 3',
          prescriptions: [
            { exerciseId: 'deadlift', sets: 4, reps: '5-6', rpe: 8, restSeconds: 120 },
            { exerciseId: 'lat-pulldown', sets: 4, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'barbell-row', sets: 4, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'seated-cable-row', sets: 3, reps: '10-12', rpe: 8, restSeconds: 75 },
            { exerciseId: 'barbell-curl', sets: 4, reps: '10-12', rpe: 8, restSeconds: 60 },
          ],
        },
        {
          id: 'bro-shoulders',
          weekIndex: 0,
          dayIndex: 2,
          title: 'Shoulders Day (Vai & Cầu Vai)',
          dayOfWeek: 'Thứ 4',
          prescriptions: [
            { exerciseId: 'ohp', sets: 4, reps: '6-8', rpe: 8, restSeconds: 90 },
            { exerciseId: 'lateral-raise', sets: 4, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'rear-delt-fly', sets: 4, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'face-pull', sets: 3, reps: '12-15', rpe: 8, restSeconds: 60 },
            { exerciseId: 'shrugs', sets: 4, reps: '10-12', rpe: 8, restSeconds: 60 },
          ],
        },
        {
          id: 'bro-legs',
          weekIndex: 0,
          dayIndex: 3,
          title: 'Leg Day (Đùi Trước, Đùi Sau & Bắp Chân)',
          dayOfWeek: 'Thứ 5',
          prescriptions: [
            { exerciseId: 'back-squat', sets: 4, reps: '6-8', rpe: 8, restSeconds: 120 },
            { exerciseId: 'leg-press', sets: 4, reps: '10-12', rpe: 8, restSeconds: 90 },
            { exerciseId: 'romanian-deadlift', sets: 3, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'leg-curl', sets: 3, reps: '10-12', rpe: 9, restSeconds: 60 },
            { exerciseId: 'calf-raise', sets: 4, reps: '12-15', rpe: 9, restSeconds: 60 },
          ],
        },
        {
          id: 'bro-arms-abs',
          weekIndex: 0,
          dayIndex: 4,
          title: 'Arms & Abs Pump (Bắp Tay & Bụng Siêu Pump)',
          dayOfWeek: 'Thứ 6',
          prescriptions: [
            { exerciseId: 'skull-crusher', sets: 4, reps: '8-10', rpe: 8, restSeconds: 75 },
            { exerciseId: 'incline-db-curl', sets: 4, reps: '10-12', rpe: 8, restSeconds: 75 },
            { exerciseId: 'triceps-pushdown', sets: 3, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'hammer-curl', sets: 3, reps: '10-12', rpe: 9, restSeconds: 60 },
            { exerciseId: 'hanging-leg-raise', sets: 4, reps: '12-15', rpe: 8, restSeconds: 60 },
            { exerciseId: 'cable-crunch', sets: 3, reps: '15-20', rpe: 8, restSeconds: 60 },
          ],
        },
      ];
    case 'ppl_arnold':
      return [
        {
          id: 'ppla-push',
          weekIndex: 0,
          dayIndex: 0,
          title: 'Push Heavy (Ngực Nặng & Vai)',
          dayOfWeek: 'Thứ 2',
          prescriptions: [
            { exerciseId: 'bench-press', sets: 4, reps: '6-8', rpe: 8, restSeconds: 120 },
            { exerciseId: 'ohp', sets: 3, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'incline-db-press', sets: 3, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'lateral-raise', sets: 4, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'triceps-pushdown', sets: 3, reps: '10-12', rpe: 9, restSeconds: 60 },
          ],
        },
        {
          id: 'ppla-pull',
          weekIndex: 0,
          dayIndex: 1,
          title: 'Pull Heavy (Lưng Dày & Tay Trước)',
          dayOfWeek: 'Thứ 3',
          prescriptions: [
            { exerciseId: 'barbell-row', sets: 4, reps: '6-8', rpe: 8, restSeconds: 120 },
            { exerciseId: 'lat-pulldown', sets: 4, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'straight-arm-pulldown', sets: 3, reps: '12-15', rpe: 8, restSeconds: 60 },
            { exerciseId: 'barbell-curl', sets: 3, reps: '8-10', rpe: 8, restSeconds: 60 },
            { exerciseId: 'face-pull', sets: 3, reps: '12-15', rpe: 9, restSeconds: 60 },
          ],
        },
        {
          id: 'ppla-legs-a',
          weekIndex: 0,
          dayIndex: 2,
          title: 'Legs A (Đùi Trước & Bắp Chân)',
          dayOfWeek: 'Thứ 4',
          prescriptions: [
            { exerciseId: 'back-squat', sets: 4, reps: '6-8', rpe: 8, restSeconds: 120 },
            { exerciseId: 'leg-press', sets: 4, reps: '10-12', rpe: 8, restSeconds: 90 },
            { exerciseId: 'bulgarian-split-squat', sets: 3, reps: '10-12', rpe: 8, restSeconds: 90 },
            { exerciseId: 'calf-raise', sets: 4, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'plank', sets: 3, reps: '45-60s', rpe: 8, restSeconds: 60 },
          ],
        },
        {
          id: 'ppla-chest-back',
          weekIndex: 0,
          dayIndex: 3,
          title: 'Arnold Chest & Back (Ngực & Lưng Antagonist)',
          dayOfWeek: 'Thứ 5',
          prescriptions: [
            { exerciseId: 'incline-barbell-press', sets: 4, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'pull-up', sets: 4, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'cable-fly', sets: 3, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'seated-cable-row', sets: 3, reps: '10-12', rpe: 8, restSeconds: 75 },
          ],
        },
        {
          id: 'ppla-shoulders-arms',
          weekIndex: 0,
          dayIndex: 4,
          title: 'Arnold Shoulders & Arms (Vai & Cánh Tay)',
          dayOfWeek: 'Thứ 6',
          prescriptions: [
            { exerciseId: 'cable-lateral-raise', sets: 4, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'rear-delt-fly', sets: 4, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'incline-db-curl', sets: 3, reps: '10-12', rpe: 8, restSeconds: 60 },
            { exerciseId: 'skull-crusher', sets: 3, reps: '10-12', rpe: 8, restSeconds: 60 },
            { exerciseId: 'hammer-curl', sets: 3, reps: '10-12', rpe: 9, restSeconds: 60 },
          ],
        },
        {
          id: 'ppla-legs-b',
          weekIndex: 0,
          dayIndex: 5,
          title: 'Legs B (Đùi Sau, Mông & Bụng)',
          dayOfWeek: 'Thứ 7',
          prescriptions: [
            { exerciseId: 'romanian-deadlift', sets: 4, reps: '8-10', rpe: 8, restSeconds: 120 },
            { exerciseId: 'hip-thrust', sets: 4, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'leg-curl', sets: 4, reps: '10-12', rpe: 9, restSeconds: 60 },
            { exerciseId: 'hanging-leg-raise', sets: 4, reps: '12-15', rpe: 8, restSeconds: 60 },
          ],
        },
      ];
    case 'calisthenics':
      return [
        {
          id: 'cal-push',
          weekIndex: 0,
          dayIndex: 0,
          title: 'Calisthenics Push (Đẩy Thể Trọng)',
          dayOfWeek: 'Thứ 2',
          prescriptions: [
            { exerciseId: 'chest-dips', sets: 4, reps: '8-12', rpe: 8, restSeconds: 90 },
            { exerciseId: 'push-up', sets: 4, reps: '15-20', rpe: 8, restSeconds: 60 },
            { exerciseId: 'pike-push-up', sets: 3, reps: '8-10', rpe: 8, restSeconds: 75 },
            { exerciseId: 'diamond-push-up', sets: 3, reps: '10-12', rpe: 9, restSeconds: 60 },
            { exerciseId: 'plank', sets: 3, reps: '60s', rpe: 8, restSeconds: 60 },
          ],
        },
        {
          id: 'cal-pull',
          weekIndex: 0,
          dayIndex: 1,
          title: 'Calisthenics Pull (Kéo Thể Trọng & Xà)',
          dayOfWeek: 'Thứ 3',
          prescriptions: [
            { exerciseId: 'pull-up', sets: 4, reps: '6-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'chin-up', sets: 4, reps: '6-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'inverted-row', sets: 4, reps: '10-12', rpe: 8, restSeconds: 75 },
            { exerciseId: 'hanging-leg-raise', sets: 4, reps: '12-15', rpe: 8, restSeconds: 60 },
          ],
        },
        {
          id: 'cal-legs',
          weekIndex: 0,
          dayIndex: 3,
          title: 'Lower Body & Explosive (Chân & Bộc Phát)',
          dayOfWeek: 'Thứ 5',
          prescriptions: [
            { exerciseId: 'bulgarian-split-squat', sets: 4, reps: '12-15', rpe: 8, restSeconds: 75 },
            { exerciseId: 'hip-thrust', sets: 4, reps: '12-15', rpe: 8, restSeconds: 75 },
            { exerciseId: 'calf-raise', sets: 4, reps: '15-20', rpe: 9, restSeconds: 60 },
            { exerciseId: 'plank', sets: 4, reps: '60s', rpe: 8, restSeconds: 60 },
          ],
        },
        {
          id: 'cal-fullbody',
          weekIndex: 0,
          dayIndex: 4,
          title: 'Full Body Mastery (Toàn Thân Kháng Lực)',
          dayOfWeek: 'Thứ 6',
          prescriptions: [
            { exerciseId: 'pull-up', sets: 3, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'chest-dips', sets: 3, reps: '10-12', rpe: 8, restSeconds: 90 },
            { exerciseId: 'push-up', sets: 4, reps: '15-20', rpe: 8, restSeconds: 60 },
            { exerciseId: 'hanging-leg-raise', sets: 4, reps: '12-15', rpe: 8, restSeconds: 60 },
          ],
        },
      ];
    case 'fullbody':
    default:
      return [
        {
          id: 'fb-day-1',
          weekIndex: 0,
          dayIndex: 0,
          title: 'Full Body A (Toàn Thân - Squat & Push)',
          dayOfWeek: 'Thứ 2',
          prescriptions: [
            { exerciseId: 'back-squat', sets: 3, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'bench-press', sets: 3, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'lat-pulldown', sets: 3, reps: '10-12', rpe: 8, restSeconds: 90 },
            { exerciseId: 'lateral-raise', sets: 3, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'hanging-leg-raise', sets: 3, reps: '12-15', rpe: 8, restSeconds: 60 },
          ],
        },
        {
          id: 'fb-day-2',
          weekIndex: 0,
          dayIndex: 2,
          title: 'Full Body B (Toàn Thân - Hinge & OHP)',
          dayOfWeek: 'Thứ 4',
          prescriptions: [
            { exerciseId: 'romanian-deadlift', sets: 3, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'ohp', sets: 3, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'barbell-row', sets: 3, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'leg-curl', sets: 3, reps: '10-12', rpe: 9, restSeconds: 60 },
            { exerciseId: 'triceps-pushdown', sets: 3, reps: '10-12', rpe: 9, restSeconds: 60 },
          ],
        },
        {
          id: 'fb-day-3',
          weekIndex: 0,
          dayIndex: 4,
          title: 'Full Body C (Toàn Thân - Hypertrophy)',
          dayOfWeek: 'Thứ 6',
          prescriptions: [
            { exerciseId: 'leg-press', sets: 3, reps: '10-12', rpe: 8, restSeconds: 90 },
            { exerciseId: 'incline-db-press', sets: 3, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'pull-up', sets: 3, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'barbell-curl', sets: 3, reps: '10-12', rpe: 8, restSeconds: 60 },
            { exerciseId: 'plank', sets: 3, reps: '45-60s', rpe: 8, restSeconds: 60 },
          ],
        },
      ];
    case 'glute_lower':
      return [
        {
          id: 'gl-day-1',
          weekIndex: 0,
          dayIndex: 0,
          title: 'Glute Power & Hinge (Mông Cực Đại & Đùi Sau)',
          dayOfWeek: 'Thứ 2',
          prescriptions: [
            { exerciseId: 'hip-thrust', sets: 4, reps: '8-10', rpe: 8, restSeconds: 120 },
            { exerciseId: 'romanian-deadlift', sets: 4, reps: '8-10', rpe: 8, restSeconds: 90 },
            { exerciseId: 'bulgarian-split-squat', sets: 3, reps: '10-12', rpe: 8, restSeconds: 90 },
            { exerciseId: 'leg-curl', sets: 3, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'cable-crunch', sets: 3, reps: '12-15', rpe: 8, restSeconds: 60 },
          ],
        },
        {
          id: 'gl-day-2',
          weekIndex: 0,
          dayIndex: 1,
          title: 'Upper Body Toning (Thân Trên Thon Gọn & Vai Săn)',
          dayOfWeek: 'Thứ 3',
          prescriptions: [
            { exerciseId: 'lat-pulldown', sets: 4, reps: '10-12', rpe: 8, restSeconds: 75 },
            { exerciseId: 'incline-db-press', sets: 3, reps: '10-12', rpe: 8, restSeconds: 75 },
            { exerciseId: 'cable-lateral-raise', sets: 4, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'straight-arm-pulldown', sets: 3, reps: '12-15', rpe: 8, restSeconds: 60 },
            { exerciseId: 'triceps-pushdown', sets: 3, reps: '12-15', rpe: 9, restSeconds: 60 },
          ],
        },
        {
          id: 'gl-day-3',
          weekIndex: 0,
          dayIndex: 3,
          title: 'Quad & Glute Hypertrophy (Đùi Trước & Mông)',
          dayOfWeek: 'Thứ 5',
          prescriptions: [
            { exerciseId: 'back-squat', sets: 4, reps: '8-10', rpe: 8, restSeconds: 120 },
            { exerciseId: 'leg-press', sets: 4, reps: '10-12', rpe: 8, restSeconds: 90 },
            { exerciseId: 'hip-thrust', sets: 3, reps: '10-12', rpe: 9, restSeconds: 90 },
            { exerciseId: 'calf-raise', sets: 4, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'hanging-leg-raise', sets: 3, reps: '12-15', rpe: 8, restSeconds: 60 },
          ],
        },
        {
          id: 'gl-day-4',
          weekIndex: 0,
          dayIndex: 4,
          title: 'Full Body Circuit & Core (Toàn Thân & Vòng Eo)',
          dayOfWeek: 'Thứ 6',
          prescriptions: [
            { exerciseId: 'bulgarian-split-squat', sets: 3, reps: '12-15', rpe: 8, restSeconds: 75 },
            { exerciseId: 'seated-cable-row', sets: 3, reps: '10-12', rpe: 8, restSeconds: 75 },
            { exerciseId: 'face-pull', sets: 3, reps: '12-15', rpe: 9, restSeconds: 60 },
            { exerciseId: 'plank', sets: 3, reps: '45-60s', rpe: 8, restSeconds: 60 },
            { exerciseId: 'treadmill', sets: 1, reps: '20 min', rpe: 7, restSeconds: 60 },
          ],
        },
      ];
  }
};

// ---------------------------------------------------------------------------
// Adaptive Mesocycle Periodization Models
// ---------------------------------------------------------------------------

export interface MesocyclePhaseInfo {
  phase: number;
  nameVi: string;
  nameEn: string;
  durationWeeks: string;
  intensityRpe: string;
  volumeTarget: string;
  repsRange: string;
  color: string;
  descriptionVi: string;
  nutritionTipVi: string;
}

export const MESOCYCLE_PHASES: MesocyclePhaseInfo[] = [
  {
    phase: 1,
    nameVi: 'Giai Đoạn 1: Tích Lũy Dung Tích (Accumulation)',
    nameEn: 'Phase 1: Volume Accumulation',
    durationWeeks: 'Tuần 1 - 4',
    intensityRpe: 'RPE 7 - 8',
    volumeTarget: '12 - 16 hiệp / nhóm cơ / tuần',
    repsRange: '10 - 15 reps',
    color: '#0ea5e9',
    descriptionVi: 'Xây dựng nền tảng kích thước cơ bắp, rèn luyện kỹ thuật cơ bản và chuẩn bị sức bền cho các đợt tăng tải kế tiếp.',
    nutritionTipVi: 'Duy trì lượng đạm cao (2.0g/kg), nạp đủ carb trước và sau tập để tối ưu glycogen cơ bắp.',
  },
  {
    phase: 2,
    nameVi: 'Giai Đoạn 2: Quá Tải Lũy Tiến (Progressive Overload)',
    nameEn: 'Phase 2: Intensification',
    durationWeeks: 'Tuần 5 - 8',
    intensityRpe: 'RPE 8 - 9',
    volumeTarget: '14 - 18 hiệp / nhóm cơ / tuần',
    repsRange: '6 - 10 reps',
    color: '#f59e0b',
    descriptionVi: 'Tăng trọng lượng tạ thêm 2.5 - 5% hoặc cố gắng thêm 1-2 reps mỗi buổi. Kích thích tối đa các sợi cơ co giật nhanh.',
    nutritionTipVi: 'Nếu bulking hãy giữ thặng dư nhẹ +200-300 kcal. Nếu cutting hãy giữ protein 2.2-2.4g/kg để chống mất cơ.',
  },
  {
    phase: 3,
    nameVi: 'Giai Đoạn 3: Đỉnh Cao Kích Thích (Peak & Definition)',
    nameEn: 'Phase 3: Peak Hypertrophy',
    durationWeeks: 'Tuần 9 - 11',
    intensityRpe: 'RPE 9 - 10',
    volumeTarget: '16 - 20 hiệp / nhóm cơ / tuần',
    repsRange: '8 - 12 reps (áp dụng Drop-set)',
    color: '#ff6025',
    descriptionVi: 'Đạt ngưỡng kích hoạt cơ tối đa, sử dụng drop-set và superset ở hiệp cuối để vắt kiệt sợi cơ và gia tăng độ dày thớ cơ.',
    nutritionTipVi: 'Uống đủ 2.5 - 3 lít nước hàng ngày và bổ sung điện giải trong suốt các buổi tập cường độ cao.',
  },
  {
    phase: 4,
    nameVi: 'Giai Đoạn 4: Xả Tải Chủ Động (Deload Recovery)',
    nameEn: 'Phase 4: Active Deload',
    durationWeeks: 'Tuần 12',
    intensityRpe: 'RPE 6 - 7',
    volumeTarget: '6 - 8 hiệp / nhóm cơ / tuần (giảm 50%)',
    repsRange: '8 - 10 reps (tạ nhẹ hơn 30%)',
    color: '#10b981',
    descriptionVi: 'Hạ tải trọng để phục hồi thần kinh trung ương (CNS), khớp và gân cơ. Ngăn ngừa hội chứng quá tải (Overtraining).',
    nutritionTipVi: 'Đưa calo về mức cân bằng duy trì (Maintenance), ngủ đủ 8 tiếng để cơ thể tái tạo mô cơ hoàn chỉnh.',
  },
];

/**
 * Recommends intelligent progressive overload based on previous performance
 */
export function calculateProgressiveOverload(
  lastWeightKg: number,
  lastReps: number,
  targetRepsRange: string = '8-10'
): { nextWeightKg: number; nextReps: number; tipVi: string; type: 'weight' | 'reps' } {
  const parts = targetRepsRange.split('-').map((s) => parseInt(s.trim()));
  const maxRepTarget = parts.length > 1 ? parts[1] : 10;
  const minRepTarget = parts[0] || 8;

  if (lastReps >= maxRepTarget) {
    // Reached top of rep range -> Add weight
    const increment = lastWeightKg >= 60 ? 2.5 : 1.25;
    const nextWeight = lastWeightKg + increment;
    return {
      nextWeightKg: nextWeight,
      nextReps: minRepTarget,
      tipVi: `Đã hoàn thành mốc ${lastReps} reps! Tăng +${increment}kg lên ${nextWeight}kg với mục tiêu ${minRepTarget} reps.`,
      type: 'weight',
    };
  } else {
    // Add 1 rep at current weight (Double Progression)
    return {
      nextWeightKg: lastWeightKg,
      nextReps: lastReps + 1,
      tipVi: `Giữ mức tạ ${lastWeightKg}kg và cố gắng đạt ${lastReps + 1} reps (+1 rep overload).`,
      type: 'reps',
    };
  }
}

// ---------------------------------------------------------------------------
// 6.5. CTG Periodized Roadmap Generator (Đại Lộ Trình Phân Kỳ Chu Kỳ Dài Hạn)
// ---------------------------------------------------------------------------

export interface GenerateCtgRoadmapParams {
  sex: Sex;
  heightCm: number;
  currentWeightKg: number;
  currentBodyFatPct: number;
  targetFfmi?: number;
  targetWeightKg?: number;
  targetBodyFatPct?: number;
  targetBfPct?: number;
  steps?: number;
  trainDays?: number;
  trainDurationMin?: number;
  trainingMonths?: number;
  otherSports?: readonly { met: number; minutes: number; sessionsPerWeek: number }[];
  startDate?: string;
}

export function estimateCtgRoadmapEnergy(
  weightKg: number,
  heightCm: number,
  leanKg: number,
  activity: Pick<GenerateCtgRoadmapParams, 'steps' | 'trainDays' | 'trainDurationMin' | 'otherSports'>,
) {
  const metCalories = (met: number, minutes: number) => met * 3.5 * weightKg / 200 * minutes;
  const bmr = Math.round(370 + 21.6 * leanKg);
  const steps = Math.round(0.00057 * weightKg * (activity.steps ?? 8000) * (0.415 * heightCm / 100));
  const resistance = Math.round(metCalories(6, (activity.trainDays ?? 4) * (activity.trainDurationMin ?? 60) / 7));
  const other = Math.round((activity.otherSports ?? []).reduce(
    (total, sport) => total + metCalories(sport.met, sport.minutes * sport.sessionsPerWeek / 7), 0,
  ));
  const tef = Math.round(bmr * 0.1);
  return { bmr, steps, resistance, other, tef, tdee: bmr + steps + resistance + other + tef };
}

function formatVnDateStr(d: Date): string {
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

export function parseAnyDateStr(dStr?: string): Date {
  if (!dStr) return new Date();
  if (dStr.includes('/')) {
    const parts = dStr.trim().split('/');
    if (parts.length === 3) {
      return new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
    }
  }
  if (dStr.includes('-')) {
    const parts = dStr.trim().split('-');
    if (parts.length === 3) {
      return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    }
  }
  return new Date();
}

function addWeeksToDate(date: Date, weeks: number): Date {
  const d = new Date(date.getTime());
  d.setDate(d.getDate() + weeks * 7);
  return d;
}

export interface CtgBodyAssessment {
  lbmKg: number;
  ffmi: number;
  ffmiBand: string;
  bodyfatBand: string;
  plan: 'cut' | 'lean_bulk' | 'maintain';
  planLabelVi: string;
  rationaleVi: string;
  projection: {
    targetWeightKg: number;
    targetBodyfatPct: number;
  } | null;
}

/**
 * Assessment model extracted from CTG Fitness (/chon-lo-trinh/):
 * Evaluates LBM, FFMI band, Body Fat band, and recommends Cut / Lean Bulk / Maintain.
 */
export function assessCtgBodyComposition(params: {
  sex: Sex;
  heightCm: number;
  weightKg: number;
  bodyfatPct: number;
}): CtgBodyAssessment {
  const isFemale = params.sex === 'female';
  const ref = isFemale
    ? { targetFfmi: 16, idealBodyfatPct: 25, highFatPct: 30 }
    : { targetFfmi: 19, idealBodyfatPct: 15, highFatPct: 20 };

  const ffmiBands = isFemale
    ? [{ max: 16, label: 'Ít cơ' }, { max: 20, label: 'Lý tưởng' }, { max: 22, label: 'Sát giới hạn' }]
    : [{ max: 19, label: 'Ít cơ' }, { max: 23, label: 'Lý tưởng' }, { max: 25, label: 'Sát giới hạn' }];

  const bfBands = isFemale
    ? [{ max: 18, label: 'Thấp-Khô' }, { max: 30, label: 'Lý tưởng' }, { max: 40, label: 'Mỡ cao' }]
    : [{ max: 10, label: 'Thấp-Khô' }, { max: 20, label: 'Lý tưởng' }, { max: 30, label: 'Mỡ cao' }];

  const pickBand = (bands: { max: number; label: string }[], fallback: string, val: number) => {
    for (const b of bands) {
      if (val < b.max) return b.label;
    }
    return fallback;
  };

  const safeW = Math.max(30, params.weightKg || 65);
  const safeH = Math.max(120, params.heightCm || 170);
  const safeBf = Math.max(4, Math.min(60, params.bodyfatPct || 18));
  const hM = safeH / 100;
  const lbmKg = Math.round(safeW * (1 - safeBf / 100) * 10) / 10;
  const ffmiVal = Math.round((lbmKg / (hM * hM)) * 10) / 10;
  const ffmiBand = pickBand(ffmiBands, 'Chất ngoại sinh', ffmiVal);
  const bodyfatBand = pickBand(bfBands, 'Béo phì', safeBf);

  if (safeBf > ref.highFatPct) {
    const targetWeightKg = Math.round((lbmKg / (1 - ref.idealBodyfatPct / 100)) * 10) / 10;
    const needsBulkAfter = ffmiVal < ref.targetFfmi;
    return {
      lbmKg,
      ffmi: ffmiVal,
      ffmiBand,
      bodyfatBand,
      plan: 'cut',
      planLabelVi: 'Cắt mỡ',
      rationaleVi:
        `Tỷ lệ mỡ ${safeBf}% đang cao hơn ngưỡng ${ref.highFatPct}%. Ưu tiên cắt mỡ về khoảng ${ref.idealBodyfatPct}% — tương đương ${targetWeightKg.toFixed(1)}kg nếu giữ nguyên khối cơ.` +
        (needsBulkAfter ? ` Sau đó nên chuyển sang tăng cơ vì FFMI ${ffmiVal.toFixed(1)} vẫn dưới mức ${ref.targetFfmi}.` : ''),
      projection: { targetWeightKg, targetBodyfatPct: ref.idealBodyfatPct },
    };
  }

  if (ffmiVal < ref.targetFfmi) {
    const muscleNeeded = (ref.targetFfmi - ffmiVal) * (hM * hM);
    const fatGain = muscleNeeded * 0.5;
    const targetWeightKg = Math.round((safeW + muscleNeeded + fatGain) * 10) / 10;
    const totalFatAfter = safeW - lbmKg + fatGain;
    const targetBodyfatPct = Math.round((totalFatAfter / targetWeightKg) * 1000) / 10;
    return {
      lbmKg,
      ffmi: ffmiVal,
      ffmiBand,
      bodyfatBand,
      plan: 'lean_bulk',
      planLabelVi: 'Tăng cơ (Lean Bulk)',
      rationaleVi: `Tỷ lệ mỡ ${safeBf}% ở mức ổn định, nhưng FFMI ${ffmiVal.toFixed(1)} dưới mức ${ref.targetFfmi}. Cần thêm khoảng ${muscleNeeded.toFixed(1)}kg cơ — tăng chậm lên ~${targetWeightKg.toFixed(1)}kg là hợp lý.`,
      projection: { targetWeightKg, targetBodyfatPct },
    };
  }

  return {
    lbmKg,
    ffmi: ffmiVal,
    ffmiBand,
    bodyfatBand,
    plan: 'maintain',
    planLabelVi: 'Duy trì / Recomp',
    rationaleVi: `Tỷ lệ mỡ ${safeBf}% và FFMI ${ffmiVal.toFixed(1)} đều ở vùng tốt. Duy trì và tinh chỉnh dần (vừa giảm mỡ vừa lên cơ).`,
    projection: null,
  };
}

/**
 * Unified, exact-kcal macro solver used across CTG Roadmap & Nutrition phases.
 * Guarantees low, consistent fat during cutting (<= 22% kcal, LBM-anchored) and exact P*4+C*4+F*9 === targetKcal.
 */
export function computePhaseMacroTargets(params: {
  phaseType: 'cut' | 'bulk' | 'minicut' | 'maintain' | 'final_cut' | 'recomp';
  targetKcal: number;
  lbmKg: number;
}): { targetKcal: number; protein: number; carbs: number; fat: number } {
  const safeLbm = Math.max(25, params.lbmKg || 50);
  const rawKcal = Math.max(1100, Math.round(params.targetKcal || 1800));

  let protein: number;
  let fat: number;

  if (params.phaseType === 'minicut') {
    protein = Math.round(safeLbm * 2.45);
    const fatCapByPct = Math.round((rawKcal * 0.2) / 9);
    fat = Math.max(28, Math.min(45, Math.round(safeLbm * 0.5), fatCapByPct));
  } else if (params.phaseType === 'cut' || params.phaseType === 'final_cut') {
    protein = Math.round(safeLbm * 2.25);
    const fatCapByPct = Math.round((rawKcal * 0.22) / 9);
    fat = Math.max(30, Math.min(50, Math.round(safeLbm * 0.55), fatCapByPct));
  } else if (params.phaseType === 'recomp') {
    protein = Math.round(safeLbm * 2.2);
    fat = Math.max(36, Math.min(60, Math.round(safeLbm * 0.72)));
  } else if (params.phaseType === 'bulk') {
    protein = Math.round(safeLbm * 2.1);
    fat = Math.max(45, Math.min(85, Math.round(safeLbm * 0.95)));
  } else {
    protein = Math.round(safeLbm * 2.05);
    fat = Math.max(40, Math.min(72, Math.round(safeLbm * 0.85)));
  }

  const remKcal = Math.max(200, rawKcal - protein * 4 - fat * 9);
  const carbs = Math.round(remKcal / 4);
  const exactKcal = protein * 4 + carbs * 4 + fat * 9;

  return { targetKcal: exactKcal, protein, carbs, fat };
}

export function calculatePhaseNutrition(
  sex: Sex,
  heightCm: number,
  avgWeightKg: number,
  phaseType: 'cut' | 'bulk' | 'minicut' | 'maintain' | 'final_cut',
  lbmKg?: number
): { targetKcal: number; protein: number; carbs: number; fat: number } {
  const safeWeight = Math.max(30, avgWeightKg || 65);
  const estLbm = lbmKg && lbmKg > 15 ? lbmKg : safeWeight * (sex === 'female' ? 0.77 : 0.84);
  const bmrEst = Math.round(370 + 21.6 * estLbm);
  const tdeeEst = bmrEst * 1.48; // moderate training activity aligned with Katch-McArdle roadmap

  let rawTargetKcal: number;
  if (phaseType === 'bulk') {
    rawTargetKcal = Math.round(tdeeEst * 1.1);
  } else if (phaseType === 'minicut') {
    rawTargetKcal = Math.max(bmrEst, Math.round(tdeeEst * 0.72));
  } else if (phaseType === 'cut') {
    rawTargetKcal = Math.max(bmrEst, Math.round(tdeeEst * 0.8));
  } else if (phaseType === 'final_cut') {
    rawTargetKcal = Math.max(bmrEst, Math.round(tdeeEst * 0.85));
  } else {
    rawTargetKcal = Math.round(tdeeEst);
  }

  return computePhaseMacroTargets({
    phaseType,
    targetKcal: rawTargetKcal,
    lbmKg: estLbm,
  });
}

/**
 * Generates an end-to-end science-backed CTG periodized roadmap with alternating
 * Hypertrophy Bulk & Mini-cut waves for any height, weight, bodyfat, and sex.
 */
export function generateCtgPeriodizedRoadmap(
  params: GenerateCtgRoadmapParams
): CtgPeriodizedRoadmap {
  const r = params.sex || 'male';
  const isFemale = r === 'female';
  const heightCm = Math.max(120, Math.min(220, params.heightCm || 172));
  const currentWeightKg = Math.max(30, Math.min(250, params.currentWeightKg || 68));
  // Strictly clamp bodyfat between 4% and 55% to prevent any input error or overflow!
  const currentBodyFatPct = Math.max(4, Math.min(55, params.currentBodyFatPct || 18));

  const targetFfmi = params.targetFfmi ? Math.min(24.5, Math.max(16, params.targetFfmi)) : (isFemale ? 19.5 : 22.0);
  const targetBfPct = params.targetBodyFatPct ? Math.min(42, Math.max(8, params.targetBodyFatPct)) : (isFemale ? 20.0 : 12.0);

  // ZENOX Biological Constants
  const rf = { male: 25, female: 21.2 };
  const Fje = { male: 15, female: 23 };
  const rl = [
    { ffmi: 19.31, rate: 0.296 },
    { ffmi: 20.87, rate: 0.276 },
    { ffmi: 22.7, rate: 0.126 },
    { ffmi: 24.32, rate: 0.0144 },
  ];
  const c_ = 25.934;
  const rV = (e: number) => Math.max(0, Math.min(1, e));

  function Bje(e: number, t: 'male' | 'female') {
    const n = e / (rf[t] / 25), rObj = rl[rl.length - 1];
    if (n >= c_) return 0;
    if (n >= rObj.ffmi) {
      const i = (c_ - n) / (c_ - rObj.ffmi);
      return rObj.rate * i * i;
    }
    if (n <= rl[0].ffmi) {
      const [i, a] = rl;
      const o = (Math.log(a.rate) - Math.log(i.rate)) / (a.ffmi - i.ffmi);
      return Math.exp(Math.log(i.rate) + o * (n - i.ffmi));
    }
    for (let i = 0; i < rl.length - 1; i++) {
      const a = rl[i], o = rl[i + 1];
      if (n >= a.ffmi && n <= o.ffmi) {
        const l = (n - a.ffmi) / (o.ffmi - a.ffmi);
        return Math.exp(Math.log(a.rate) * (1 - l) + Math.log(o.rate) * l);
      }
    }
    return 0;
  }

  function zje(e: number) {
    if (e <= 0) return 0;
    const t = 395 / 2.45 / 8;
    const n = Math.min(e / 2.45 / 8, t);
    return (1 - Math.exp(-n / 7.15)) / (1 - Math.exp(-t / 7.15));
  }

  function Uje(e: number) {
    return rV((0.16 + 31e-5 * e) / (0.16 + 31e-5 * 311));
  }

  function fS(e: number, t: number, n: 'male' | 'female', rFactor: number, iDelta: number) {
    return e * (Bje(t, n) / 100) * rV(rFactor) * Uje(iDelta / 7);
  }

  function hS(eDelta: number, tGain: number) {
    return (eDelta - tGain * 1800) / 7700;
  }

  function iV(eFfmi: number, tSex: 'male' | 'female') {
    const n = (rf[tSex] - eFfmi) / (rf[tSex] / 25);
    return n >= 4.5
      ? { goal: 'minicut', label: 'Mini-cut', maxWeeks: 4 }
      : n >= 3
      ? { goal: 'cut', label: 'Giảm mỡ', maxWeeks: 0 }
      : n >= 0.7
      ? { goal: 'recomp', label: 'Tăng cơ + giảm mỡ', maxWeeks: 0 }
      : { goal: 'maintain', label: 'Ăn bằng', maxWeeks: 24, timed: true };
  }

  function Hje(eFfmi: number, tSex: 'male' | 'female') {
    return (rf[tSex] - eFfmi) / (rf[tSex] / 25) >= 3 ? 'cut' : 'recomp';
  }

  const HW: Record<string, number> = { bulk: 1.1, maintain: 1, recomp: 0.9, cut: 0.8, minicut: 0.7 };
  const HE: Record<string, number> = { bulk: 2, maintain: 2.2, recomp: 2.6, cut: 2.7, minicut: 2.9 };
  const WE: Record<string, number> = { bulk: 1.25, maintain: 1.05, recomp: 0.9, cut: 0.65, minicut: 0.55 };
  const Gm = { male: 5, female: 12 };
  const Ul = { male: 15, female: 23 };

  const VE = (h: number) => Math.pow(h * 0.01, 2);
  const KE = (lbm: number, h: number) => {
    const n = h * 0.01, r = VE(h);
    return r > 0 ? lbm / r + 6.1 * (1.8 - n) : 0;
  };

  const Ku = 200, aA = 60, aV = 5, mS = 2, sV = 12, oV = 8;

  let p = currentWeightKg;
  let g = currentBodyFatPct;
  const l = targetFfmi;
  const c = targetBfPct;
  const u = Math.max(Gm[r], Math.min(45, c));
  const f = Ul[r];
  const d = zje((params.trainDays ?? 4) * (params.trainDurationMin ?? 60));
  const trainingMonths = params.trainingMonths !== undefined && Number.isFinite(params.trainingMonths)
    ? Math.max(0, Math.floor(params.trainingMonths))
    : undefined;
  // Planning heuristic for future gain. Current body composition always comes from the user's measurements.
  const trainingExperienceFactor = (weeks: number) => trainingMonths === undefined
    ? 1
    : Math.max(0.4, 24 / (24 + trainingMonths + weeks / 4.33));

  let v = 0, y = false, x = false;
  const b = () => p * (1 - g / 100);
  const w = () => KE(b(), heightCm);
  const _ = () => estimateCtgRoadmapEnergy(p, heightCm, b(), params);
  const j = (F: number) => (5e-4 * F) / 52;

  let k = w() >= l - 0.02 ? 0 : null;
  let S = g <= u + 0.05 ? 0 : null;

  interface RawPhase {
    type: string;
    label: string;
    mealGoal: string;
    stopReason: string;
    mergedCount: number;
    startMacros: { caloGoal: number; protein: number; fat: number; carb: number; pct: number };
    phaseNum: number;
    isSpecialPhase: 'minicut' | 'dietbreak' | null;
    block: 'block1' | 'block2' | 'block3' | 'maintenance';
    startW: number;
    endW: number;
    startBF: number;
    endBF: number;
    startLBM: number;
    endLBM: number;
    startFFMI: number;
    endFFMI: number;
    weeks: number;
    pctMagnitude: number;
    macros: { caloGoal: number; protein: number; fat: number; carb: number; pct: number };
    prescriptionBmr: number;
    prescriptionTdee: number;
  }

  const C: RawPhase[] = [];

  const M = (
    F: string,
    T: string,
    L: string,
    $: RawPhase['block'],
    K: () => boolean,
    Q = 0,
    te?: (B: number, le: number, be: number) => boolean,
    se = false
  ) => {
    const le = p, ne = g, re = b(), D = w(), H = _();
    let B = 0, G = 'đạt mốc', A = 0, oe = H.bmr, ue = H.tdee, je = false;
    const Ne = Math.round((HW[T] - 1) * 100);

    for (; K() && B < aA; ) {
      const Le = _();
      oe = Le.bmr;
      ue = Le.tdee;
      const st = ue * (1 + Ne / 100);
      A = Math.max(oe, st);
      je = st < oe;
      const Ze = (A - ue) * 7;
      const Mt = $ === 'maintenance' ? 0 : fS(b(), w(), r, d * trainingExperienceFactor(v), Ze);
      if (se && Mt < j(b())) {
        y = true;
        G = 'kịch trần thực tế';
        break;
      }
      const be = hS(Ze, Mt);
      const Ee = b() + Mt;
      p = p + Mt + be;
      g = Math.max(4, ((p - Ee) / p) * 100);
      B++;
      v++;
      if (k === null && w() >= l - 0.02) k = v;
      if (S === null && g <= u + 0.05) S = v;
      if (Q && B >= Q) {
        G = 'hết số tuần';
        break;
      }
      if (te != null && te(B, le, be)) {
        G = 'chững';
        break;
      }
    }

    if (B >= aA && K()) {
      x = true;
      G = 'giới hạn mô phỏng';
    }

    if (B > 0) {
      const phaseMacroType =
        T === 'bulk' || T === 'minicut' || T === 'cut' || T === 'maintain' || T === 'recomp'
          ? T
          : 'maintain';
      const solved = computePhaseMacroTargets({
        phaseType: phaseMacroType,
        targetKcal: Math.round(A),
        lbmKg: b(),
      });
      const Ze = {
        caloGoal: solved.targetKcal,
        protein: solved.protein,
        fat: solved.fat,
        carb: solved.carbs,
        pct: Ne,
      };
      C.push({
        type: L,
        label: F,
        mealGoal: T,
        stopReason: G,
        mergedCount: 1,
        startMacros: { ...Ze },
        phaseNum: C.length + 1,
        isSpecialPhase: L === 'MiniCut' ? 'minicut' : L === 'DietBreak' ? 'dietbreak' : null,
        block: $,
        startW: Math.round(le * 10) / 10,
        endW: Math.round(p * 10) / 10,
        startBF: Math.round(ne * 10) / 10,
        endBF: Math.round(g * 10) / 10,
        startLBM: Math.round(re * 10) / 10,
        endLBM: Math.round(b() * 10) / 10,
        startFFMI: Math.round(D * 10) / 10,
        endFFMI: Math.round(w() * 10) / 10,
        weeks: B,
        pctMagnitude: Math.abs(Ne),
        macros: Ze,
        prescriptionBmr: oe,
        prescriptionTdee: ue,
      });
    }
    return G;
  };

  const E = (F: number, T: number) => F >= oV || ((T - p) / T) * 100 >= aV;
  const P = (F: number, T: number, L?: number) => g + (L || 0) > f + 3;
  const R = (F: 'block1' | 'block2' | 'block3') => {
    let T = 0;
    M('Diet break', 'maintain', 'DietBreak', F, () => T++ < mS, mS);
  };

  let I = 0;
  // When the plan has no pending muscle-gain work, the selected fat target takes priority.
  // Legacy callers without training history retain the original initial-cut threshold.
  const initialCutTarget = trainingMonths !== undefined && (k === 0 || d === 0) ? u : f;
  const startsAtGoal = k === 0 && S === 0;
  if (trainingMonths === undefined || !startsAtGoal) {
    for (; g > initialCutTarget + 0.05 && I++ < Ku;) {
      M('Giảm mỡ', 'cut', 'Block1', 'block1', () => g > initialCutTarget + 0.05, 0, E);
      if (g <= initialCutTarget + 0.05) break;
      R('block1');
    }
  }

  // Block 2: Hypertrophy bulk waves with minicuts/diet breaks
  for (I = 0; w() < l - 0.02 && I++ < Ku; ) {
    const F = v, T = b();
    if (M('Tăng cơ', 'bulk', 'Block2', 'block2', () => w() < l - 0.02, sV, P, true), y || v === F || w() >= l - 0.02) break;
    const L = iV(w(), r);
    M(L.label, L.goal, L.goal === 'maintain' ? 'DietBreak' : 'MiniCut', 'block2', L.timed ? () => true : () => g > f, L.maxWeeks, L.timed ? void 0 : E);
    const $ = v - F;
    if ($ > 0 && b() - T < j(b()) * $) {
      y = true;
      break;
    }
  }

  // Block 3: Final Cut to target bodyfat if needed
  for (I = 0; g > u + 0.05 && I++ < Ku; ) {
    const F = M('Điều chỉnh %mỡ', Hje(w(), r), 'Block3', 'block3', () => g > u + 0.05, 0, E);
    if (g > u + 0.05 && F === 'chững') R('block3');
    else break;
  }

  if (C.length === 0 && trainingMonths !== undefined) {
    M('Duy trì và theo dõi', 'maintain', 'Maintenance', 'maintenance', () => true, 4);
  }

  // Phase Merging ZENOX Wave Standard
  const O: RawPhase[] = [];
  for (const F of C) {
    const T = O[O.length - 1];
    if (T && T.label === F.label && T.block === F.block) {
      T.weeks += F.weeks;
      T.mergedCount = (T.mergedCount ?? 1) + 1;
      T.macros = F.macros;
      T.prescriptionBmr = F.prescriptionBmr;
      T.prescriptionTdee = F.prescriptionTdee;
      T.endW = F.endW;
      T.endBF = F.endBF;
      T.endLBM = F.endLBM;
      T.endFFMI = F.endFFMI;
      T.stopReason = F.stopReason;
    } else {
      O.push({ ...F, phaseNum: O.length + 1 });
    }
  }

  // Map into CtgRoadmapPhase
  let curDate = parseAnyDateStr(params.startDate);
  const today = new Date();
  const phases: CtgRoadmapPhase[] = O.map((pRaw, idx) => {
    const durWeeks = Math.max(1, pRaw.weeks);
    const endDate = addWeeksToDate(curDate, durWeeks);

    const mappedType: 'cut' | 'bulk' | 'minicut' | 'maintain' | 'final_cut' =
      pRaw.label === 'Mini-cut' ? 'minicut' :
      pRaw.mealGoal === 'maintain' ? 'maintain' :
      pRaw.label === 'Tăng cơ' ? 'bulk' :
      pRaw.block === 'block3' ? 'final_cut' : 'cut';

    const phaseObj: CtgRoadmapPhase = {
      weeks: durWeeks,
      block: pRaw.block,
      id: `ctg-p${idx + 1}`,
      name: pRaw.label,
      phaseType: mappedType,
      startDate: formatVnDateStr(curDate),
      endDate: formatVnDateStr(endDate),
      startWeightKg: pRaw.startW,
      targetWeightKg: pRaw.endW,
      startBodyFatPct: pRaw.startBF,
      targetBodyFatPct: pRaw.endBF,
      startLbmKg: pRaw.startLBM,
      targetLbmKg: pRaw.endLBM,
      startFfmi: pRaw.startFFMI,
      targetFfmi: pRaw.endFFMI,
      targetKcal: pRaw.macros.caloGoal,
      estimatedBmrKcal: pRaw.prescriptionBmr,
      estimatedTdeeKcal: pRaw.prescriptionTdee,
      macros: {
        protein: pRaw.macros.protein,
        carbs: pRaw.macros.carb,
        fat: pRaw.macros.fat,
      },
      note: `${pRaw.label} (${durWeeks} tuần): ${pRaw.stopReason === 'đạt mốc' ? 'Hoàn thành mốc chỉ số chu kỳ' : pRaw.stopReason}.`,
    };

    curDate = endDate;
    return phaseObj;
  });

  // Determine active phase based on today
  let activePhaseId = phases[0]?.id;
  for (const ph of phases) {
    const s = parseAnyDateStr(ph.startDate);
    const e = parseAnyDateStr(ph.endDate);
    if (today >= s && today <= e) {
      activePhaseId = ph.id;
      ph.isCurrent = true;
      break;
    }
  }
  if (!phases.some((ph) => ph.isCurrent) && phases[0]) {
    phases[0].isCurrent = true;
  }

  return {
    id: `ctg-roadmap-${Date.now()}`,
    title: `Lộ Trình Chu Kỳ ZENOX (${phases.length} Giai Đoạn)`,
    createdAt: Date.now(),
    activePhaseId,
    heightCm,
    initialWeightKg: currentWeightKg,
    initialBodyFatPct: currentBodyFatPct,
    trainingMonths,
    targetFfmi,
    targetBodyFatPct: targetBfPct,
    sex: r,
    phases,
    totalWeeks: v,
    totalMonths: Math.round((v / 4.33) * 10) / 10,
  };
}

// ---------------------------------------------------------------------------
// 7. US Navy Body Fat Calculator (Thước Dây Hải Quân Mỹ)
// ---------------------------------------------------------------------------

/**
 * Calculates Body Fat Percentage using the US Navy Circumference Method.
 * Men: %BF = 495 / (1.0324 - 0.19077 * log10(waist - neck) + 0.15456 * log10(height)) - 450
 * Women: %BF = 495 / (1.29579 - 0.35004 * log10(waist + hip - neck) + 0.22100 * log10(height)) - 450
 * Measurements in cm.
 */
export function calculateNavyBodyFat(
  sex: Sex,
  heightCm: number,
  waistCm: number,
  neckCm: number,
  hipCm?: number
): number {
  if (heightCm <= 0 || waistCm <= 0 || neckCm <= 0) return 0;

  if (sex === 'male') {
    const diff = waistCm - neckCm;
    if (diff <= 0) return 0;
    const logDiff = Math.log10(diff);
    const logHeight = Math.log10(heightCm);
    const denominator = 1.0324 - 0.19077 * logDiff + 0.15456 * logHeight;
    if (denominator <= 0) return 0;
    const bf = 495 / denominator - 450;
    return Math.max(3, Math.min(50, Math.round(bf * 10) / 10));
  } else {
    const hip = hipCm || waistCm * 1.15; // default fallback if hip not specified
    const sum = waistCm + hip - neckCm;
    if (sum <= 0) return 0;
    const logSum = Math.log10(sum);
    const logHeight = Math.log10(heightCm);
    const denominator = 1.29579 - 0.35004 * logSum + 0.221 * logHeight;
    if (denominator <= 0) return 0;
    const bf = 495 / denominator - 450;
    return Math.max(8, Math.min(60, Math.round(bf * 10) / 10));
  }
}

// ---------------------------------------------------------------------------
// 8. One Rep Max (1RM) & Barbell Plate Calculator
// ---------------------------------------------------------------------------

export interface OneRepMaxResult {
  oneRepMax: number;
  epley: number;
  brzycki: number;
  percentages: {
    pct: number;
    weight: number;
    targetReps: string;
    description: string;
  }[];
}

/**
 * Calculates 1RM from submaximal weight and reps using standard Epley & Brzycki models.
 */
export function calculate1RM(weightKg: number, reps: number): OneRepMaxResult {
  if (weightKg <= 0 || reps <= 0) {
    return {
      oneRepMax: 0,
      epley: 0,
      brzycki: 0,
      percentages: [],
    };
  }

  if (reps === 1) {
    const val = Math.round(weightKg * 10) / 10;
    return {
      oneRepMax: val,
      epley: val,
      brzycki: val,
      percentages: buildPercentages(val),
    };
  }

  // Epley: weight * (1 + reps / 30)
  const epley = Math.round(weightKg * (1 + reps / 30) * 10) / 10;
  // Brzycki: weight * (36 / (37 - reps))
  const brzycki = reps < 37 ? Math.round(weightKg * (36 / (37 - reps)) * 10) / 10 : epley;

  // Average of both
  const oneRepMax = Math.round(((epley + brzycki) / 2) * 10) / 10;

  return {
    oneRepMax,
    epley,
    brzycki,
    percentages: buildPercentages(oneRepMax),
  };
}

function buildPercentages(max: number) {
  const table = [
    { pct: 100, targetReps: '1 rep', description: 'Kỷ lục tối đa (Max Effort)' },
    { pct: 95, targetReps: '2 reps', description: 'Sức mạnh cực đại (Peak Power)' },
    { pct: 90, targetReps: '3-4 reps', description: 'Phát triển sức mạnh (Heavy Strength)' },
    { pct: 85, targetReps: '5-6 reps', description: 'Sức mạnh nền tảng (Strength Core)' },
    { pct: 80, targetReps: '7-8 reps', description: 'Tăng cơ & Sức mạnh (Hypertrophy/Strength)' },
    { pct: 75, targetReps: '9-10 reps', description: 'Tăng cơ tối ưu (Pure Hypertrophy)' },
    { pct: 70, targetReps: '11-12 reps', description: 'Tăng cơ khối lượng cao (Volume Hypertrophy)' },
    { pct: 65, targetReps: '13-15 reps', description: 'Sức bền cơ bắp (Endurance Strength)' },
    { pct: 60, targetReps: '16-20 reps', description: 'Khởi động & Sức bền (Pump / Warmup)' },
  ];

  return table.map((row) => ({
    ...row,
    weight: Math.round((max * (row.pct / 100)) * 2) / 2, // round to nearest 0.5kg
  }));
}

export interface BarbellPlateBreakdown {
  targetTotalKg: number;
  barWeightKg: number;
  loadedPerSideKg: number;
  platesPerSide: {
    plateKg: number;
    count: number;
    color: string;
  }[];
  remainderKg: number;
}

/**
 * Calculates the exact plates required on each side of an Olympic barbell.
 * Standard Olympic plate denominations: 20kg, 15kg, 10kg, 5kg, 2.5kg, 1.25kg.
 */
export function calculateBarbellPlates(
  targetTotalKg: number,
  barWeightKg: number = 20
): BarbellPlateBreakdown {
  const standardPlates = [
    { kg: 20, color: '#2563EB' }, // Blue
    { kg: 15, color: '#EAB308' }, // Yellow
    { kg: 10, color: '#16A34A' }, // Green
    { kg: 5, color: '#DC2626' },  // Red/White
    { kg: 2.5, color: '#4B5563' },// Charcoal
    { kg: 1.25, color: '#9CA3AF' },// Silver
  ];

  if (targetTotalKg <= barWeightKg) {
    return {
      targetTotalKg,
      barWeightKg,
      loadedPerSideKg: 0,
      platesPerSide: [],
      remainderKg: 0,
    };
  }

  const weightNeededTotal = targetTotalKg - barWeightKg;
  let remainingPerSide = weightNeededTotal / 2;
  const platesPerSide: { plateKg: number; count: number; color: string }[] = [];

  for (const p of standardPlates) {
    if (remainingPerSide >= p.kg) {
      const count = Math.floor(remainingPerSide / p.kg);
      remainingPerSide = Math.round((remainingPerSide - count * p.kg) * 100) / 100;
      platesPerSide.push({
        plateKg: p.kg,
        count,
        color: p.color,
      });
    }
  }

  const loadedPerSideKg = (weightNeededTotal / 2) - remainingPerSide;

  return {
    targetTotalKg,
    barWeightKg,
    loadedPerSideKg: Math.round(loadedPerSideKg * 100) / 100,
    platesPerSide,
    remainderKg: Math.round(remainingPerSide * 2 * 100) / 100,
  };
}

// ---------------------------------------------------------------------------
// 9. Comprehensive Vietnamese Food Catalog & Preset Combos
// ---------------------------------------------------------------------------

export type FoodCategory =
  | 'pho_bun'
  | 'rice_dish'
  | 'protein'
  | 'carbs'
  | 'dairy_whey'
  | 'veg_soup'
  | 'drinks_snacks';

export const FOOD_CATEGORY_LABEL: Record<FoodCategory, string> = {
  pho_bun: 'Phở & Bún Mì',
  rice_dish: 'Cơm & Món Chính',
  protein: 'Thịt & Hải Sản',
  carbs: 'Khoai & Tinh Bột',
  dairy_whey: 'Trứng, Sữa & Whey',
  veg_soup: 'Rau Xanh & Canh',
  drinks_snacks: 'Đồ Uống & Ăn Vặt',
};

export interface CatalogFoodItem {
  id: string;
  name: string;
  category: FoodCategory;
  servingLabel: string;
  servingGramsOrMl: number;
  unit: 'g' | 'ml';
  kcalPerServing: number;
  protein: number;
  carbs: number;
  fat: number;
  note?: string;
}

export const VIETNAMESE_FOOD_CATALOG: CatalogFoodItem[] = [
  // Phở & Bún
  {
    id: 'pho-bo-tai',
    name: 'Phở Bò Tái Nạc',
    category: 'pho_bun',
    servingLabel: '1 Tô chuẩn',
    servingGramsOrMl: 550,
    unit: 'g',
    kcalPerServing: 430,
    protein: 34,
    carbs: 58,
    fat: 6,
    note: 'Bánh phở tươi + 150g thăn bò tái, nước dùng thanh ít váng dầu',
  },
  {
    id: 'pho-ga-xe',
    name: 'Phở Gà Xé Nạc',
    category: 'pho_bun',
    servingLabel: '1 Tô chuẩn',
    servingGramsOrMl: 500,
    unit: 'g',
    kcalPerServing: 390,
    protein: 32,
    carbs: 55,
    fat: 4.5,
    note: 'Ức gà xé bỏ da, nhiều rau hành',
  },
  {
    id: 'bun-bo-hue',
    name: 'Bún Bò Huế (Bắp Bò Nạc)',
    category: 'pho_bun',
    servingLabel: '1 Tô chuẩn',
    servingGramsOrMl: 600,
    unit: 'g',
    kcalPerServing: 480,
    protein: 35,
    carbs: 62,
    fat: 9,
    note: 'Thịt bắp bò nạc, bỏ mỡ nổi, kèm nhiều giá rau sống',
  },
  {
    id: 'bun-cha-ha-noi',
    name: 'Bún Chả Hà Nội (Nạc Nướng)',
    category: 'pho_bun',
    servingLabel: '1 Phần suất',
    servingGramsOrMl: 400,
    unit: 'g',
    kcalPerServing: 510,
    protein: 36,
    carbs: 65,
    fat: 11,
    note: 'Thịt nạc nướng than hoa, bún tươi, nước mắm dưa góp',
  },
  {
    id: 'banh-canh-cua',
    name: 'Bánh Canh Cua Thịt Nạc',
    category: 'pho_bun',
    servingLabel: '1 Tô chuẩn',
    servingGramsOrMl: 500,
    unit: 'g',
    kcalPerServing: 420,
    protein: 28,
    carbs: 56,
    fat: 8,
    note: 'Thịt cua, tôm, thịt nạc dăm, bánh canh bột gạo',
  },
  {
    id: 'hu-tieu-nam-vang',
    name: 'Hủ Tiếu Nam Vang Nước',
    category: 'pho_bun',
    servingLabel: '1 Tô chuẩn',
    servingGramsOrMl: 500,
    unit: 'g',
    kcalPerServing: 440,
    protein: 29,
    carbs: 60,
    fat: 8.5,
    note: 'Tôm tươi, thịt nạc, trứng cút, nước hầm xương',
  },

  // Cơm & Món Chính
  {
    id: 'com-tam-suon-cha',
    name: 'Cơm Tấm Sườn Nạc + Trứng Ốp La',
    category: 'rice_dish',
    servingLabel: '1 Dĩa chuẩn',
    servingGramsOrMl: 380,
    unit: 'g',
    kcalPerServing: 560,
    protein: 38,
    carbs: 68,
    fat: 14,
    note: 'Sườn nướng lọc mỡ, 1 trứng ốp la lòng đào, dưa chuột cà chua',
  },
  {
    id: 'com-trang-bat',
    name: 'Cơm Trắng (1 Bát Đầy)',
    category: 'rice_dish',
    servingLabel: '1 Bát đầy (150g)',
    servingGramsOrMl: 150,
    unit: 'g',
    kcalPerServing: 195,
    protein: 4,
    carbs: 42,
    fat: 0.5,
    note: 'Nguồn tinh bột kinh điển, dễ tiêu hóa trước và sau tập',
  },
  {
    id: 'com-ga-xoi-mo',
    name: 'Cơm Gà Luộc Xé Gừng',
    category: 'rice_dish',
    servingLabel: '1 Dĩa chuẩn',
    servingGramsOrMl: 350,
    unit: 'g',
    kcalPerServing: 480,
    protein: 36,
    carbs: 62,
    fat: 8,
    note: 'Gà ta xé bỏ da, cơm nấu nước luộc gà ít mỡ',
  },
  {
    id: 'banh-mi-thit-nuong',
    name: 'Bánh Mì Kẹp Thịt Nạc Nướng',
    category: 'rice_dish',
    servingLabel: '1 Ổ chuẩn',
    servingGramsOrMl: 180,
    unit: 'g',
    kcalPerServing: 410,
    protein: 24,
    carbs: 52,
    fat: 11,
    note: 'Bánh mì giòn, thịt nạc ướp sả, đồ chua, dưa leo, ngò',
  },
  {
    id: 'bo-ne-banh-mi',
    name: 'Bò Né Trứng Ốp La + 1 Bánh Mì',
    category: 'rice_dish',
    servingLabel: '1 Chảo gang',
    servingGramsOrMl: 300,
    unit: 'g',
    kcalPerServing: 540,
    protein: 38,
    carbs: 48,
    fat: 20,
    note: '120g bít tết bò mềm, 1 trứng, patê ít, ăn kèm bánh mì giòn',
  },

  // Protein Nạc
  {
    id: 'uc-ga-ap-chao',
    name: 'Ức Gà Áp Chảo Thảo Mộc (200g)',
    category: 'protein',
    servingLabel: '200g nạc tươi',
    servingGramsOrMl: 200,
    unit: 'g',
    kcalPerServing: 330,
    protein: 62,
    carbs: 0,
    fat: 7,
    note: 'Vua protein thể hình, 0g carb, giàu leucine phục hồi cơ',
  },
  {
    id: 'thit-bo-ap-chao',
    name: 'Thăn Bò Áp Chảo / Xào Cần Tây (150g)',
    category: 'protein',
    servingLabel: '150g thăn nạc',
    servingGramsOrMl: 150,
    unit: 'g',
    kcalPerServing: 310,
    protein: 40,
    carbs: 3,
    fat: 14,
    note: 'Giàu kẽm, sắt và creatine tự nhiên tăng sức mạnh',
  },
  {
    id: 'ca-hoi-nuong',
    name: 'Cá Hồi Na Uy Nướng Muối Tiêu (150g)',
    category: 'protein',
    servingLabel: '150g fillet',
    servingGramsOrMl: 150,
    unit: 'g',
    kcalPerServing: 312,
    protein: 30,
    carbs: 0,
    fat: 19.5,
    note: 'Nguồn Omega-3 EPA/DHA vàng giúp kháng viêm khớp và tim mạch',
  },
  {
    id: 'ca-ngu-ngam-nuoc',
    name: 'Cá Ngừ Ngâm Nước Khoáng (1 Hộp)',
    category: 'protein',
    servingLabel: '1 Hộp (140g)',
    servingGramsOrMl: 140,
    unit: 'g',
    kcalPerServing: 160,
    protein: 36,
    carbs: 0,
    fat: 1.5,
    note: 'Tiện lợi, gần như 100% protein tinh khiết',
  },
  {
    id: 'tom-hap-sa',
    name: 'Tôm Sú Hấp Sả (200g)',
    category: 'protein',
    servingLabel: '200g thịt tôm',
    servingGramsOrMl: 200,
    unit: 'g',
    kcalPerServing: 198,
    protein: 48,
    carbs: 0.5,
    fat: 0.6,
    note: 'Siêu nạc, cực ít chất béo, vị ngọt tự nhiên',
  },
  {
    id: 'dau-hu-trang',
    name: 'Đậu Hũ Trắng Luộc / Sốt Cà (150g)',
    category: 'protein',
    servingLabel: '150g miếng',
    servingGramsOrMl: 150,
    unit: 'g',
    kcalPerServing: 115,
    protein: 12,
    carbs: 3,
    fat: 7,
    note: 'Protein thực vật dồi dào, canxi và isoflavone tốt cho tim mạch',
  },

  // Carbs Tốt
  {
    id: 'khoai-lang-luoc',
    name: 'Khoai Lang Mật Luộc (1 Củ vừa)',
    category: 'carbs',
    servingLabel: '1 Củ (180g)',
    servingGramsOrMl: 180,
    unit: 'g',
    kcalPerServing: 155,
    protein: 2.8,
    carbs: 36,
    fat: 0.2,
    note: 'Chỉ số GI thấp, giải phóng năng lượng bền bỉ suốt buổi tập',
  },
  {
    id: 'yen-mach-nau',
    name: 'Yến Mạch Cán Dẹt Nấu (50g khô)',
    category: 'carbs',
    servingLabel: '1 Bát cháo (50g khô)',
    servingGramsOrMl: 200,
    unit: 'g',
    kcalPerServing: 195,
    protein: 8.5,
    carbs: 33,
    fat: 3.5,
    note: 'Giàu chất xơ beta-glucan giảm cholesterol và no lâu',
  },
  {
    id: 'chuoi-tieu',
    name: 'Chuối Tiêu Chín (1 Quả vừa)',
    category: 'carbs',
    servingLabel: '1 Quả (120g)',
    servingGramsOrMl: 120,
    unit: 'g',
    kcalPerServing: 105,
    protein: 1.3,
    carbs: 27,
    fat: 0.4,
    note: 'Giàu kali chống chuột rút, cung cấp carb nhanh trước tập 30p',
  },
  {
    id: 'bap-ngot-luoc',
    name: 'Bắp Ngọt Luộc (1 Bắp)',
    category: 'carbs',
    servingLabel: '1 Bắp (160g)',
    servingGramsOrMl: 160,
    unit: 'g',
    kcalPerServing: 140,
    protein: 5,
    carbs: 30,
    fat: 2,
    note: 'Chất xơ cao, vị ngọt tự nhiên, tạo cảm giác thỏa mãn khi thèm ngọt',
  },

  // Trứng, Sữa & Whey
  {
    id: 'whey-isolate',
    name: 'Whey Protein Isolate (1 Muỗng)',
    category: 'dairy_whey',
    servingLabel: '1 Muỗng (30g)',
    servingGramsOrMl: 30,
    unit: 'g',
    kcalPerServing: 120,
    protein: 27,
    carbs: 1,
    fat: 0.5,
    note: 'Hấp thu nhanh sau tập, kích hoạt tổng hợp protein cơ bắp (MPS)',
  },
  {
    id: 'trung-ga-luoc',
    name: 'Trứng Gà Luộc (2 Quả)',
    category: 'dairy_whey',
    servingLabel: '2 Quả (110g)',
    servingGramsOrMl: 110,
    unit: 'g',
    kcalPerServing: 155,
    protein: 13,
    carbs: 1,
    fat: 10.5,
    note: 'Nguồn choline nuôi dưỡng não bộ và vitamin A/D/E/K',
  },
  {
    id: 'long-trang-trung',
    name: 'Lòng Trắng Trứng Chiên/Luộc (100g)',
    category: 'dairy_whey',
    servingLabel: '100g (~3 lòng trắng)',
    servingGramsOrMl: 100,
    unit: 'g',
    kcalPerServing: 52,
    protein: 11,
    carbs: 0.7,
    fat: 0.2,
    note: 'Thuần protein, 0g mỡ, lý tưởng cho giai đoạn siết cơ sâu',
  },
  {
    id: 'sua-chua-hy-lap',
    name: 'Sữa Chua Hy Lạp Không Đường',
    category: 'dairy_whey',
    servingLabel: '1 Hộp (120g)',
    servingGramsOrMl: 120,
    unit: 'g',
    kcalPerServing: 90,
    protein: 10,
    carbs: 4.5,
    fat: 3,
    note: 'Gấp đôi protein so với sữa chua thông thường, nhiều lợi khuẩn đường ruột',
  },
  {
    id: 'sua-tuoi-khong-duong',
    name: 'Sữa Tươi Tiệt Trùng Không Đường',
    category: 'dairy_whey',
    servingLabel: '1 Hộp (200ml)',
    servingGramsOrMl: 200,
    unit: 'ml',
    kcalPerServing: 120,
    protein: 7,
    carbs: 10,
    fat: 6,
    note: 'Canxi sinh học cao, tiện mang theo uống kèm bữa phụ',
  },

  // Rau Xanh & Canh
  {
    id: 'rau-muong-luoc',
    name: 'Rau Muống Luộc Nước Chanh (1 Dĩa)',
    category: 'veg_soup',
    servingLabel: '1 Dĩa (200g)',
    servingGramsOrMl: 200,
    unit: 'g',
    kcalPerServing: 45,
    protein: 3.2,
    carbs: 6,
    fat: 0.4,
    note: 'Món quốc dân Việt Nam, thanh nhiệt, dồi dào chất xơ',
  },
  {
    id: 'canh-cai-nau-thit',
    name: 'Canh Cải Xanh Nấu Thịt Bằm (1 Bát)',
    category: 'veg_soup',
    servingLabel: '1 Bát tô',
    servingGramsOrMl: 250,
    unit: 'ml',
    kcalPerServing: 85,
    protein: 8,
    carbs: 3,
    fat: 4,
    note: 'Ấm bụng, bổ sung nước và vi chất cho bữa cơm gia đình',
  },
  {
    id: 'canh-chua-ca-loc',
    name: 'Canh Chua Cá Lóc Nam Bộ',
    category: 'veg_soup',
    servingLabel: '1 Bát tô',
    servingGramsOrMl: 300,
    unit: 'ml',
    kcalPerServing: 160,
    protein: 16,
    carbs: 12,
    fat: 4.5,
    note: 'Cá lóc đồng nạc, đậu bắp, bạc hà, cà chua, me chua thanh mát',
  },
  {
    id: 'bong-cai-xanh-luoc',
    name: 'Bông Cải Xanh (Broccoli) Luộc (150g)',
    category: 'veg_soup',
    servingLabel: '150g',
    servingGramsOrMl: 150,
    unit: 'g',
    kcalPerServing: 52,
    protein: 4.2,
    carbs: 9,
    fat: 0.6,
    note: 'Chống oxy hóa Sulforaphane mạnh mẽ, siêu thực phẩm thể hình',
  },

  // Đồ Uống & Ăn Vặt Lành Mạnh
  {
    id: 'ca-phe-den-khong-duong',
    name: 'Cà Phê Đen Đá Không Đường (Americano)',
    category: 'drinks_snacks',
    servingLabel: '1 Ly (250ml)',
    servingGramsOrMl: 250,
    unit: 'ml',
    kcalPerServing: 5,
    protein: 0.3,
    carbs: 0.5,
    fat: 0.1,
    note: 'Tăng tỉnh táo, kích thích đốt mỡ tự nhiên trước tập 30 phút',
  },
  {
    id: 'tra-xanh-tuoi',
    name: 'Nước Trà Xanh Tươi Hãm Nóng/Đá',
    category: 'drinks_snacks',
    servingLabel: '1 Ly (300ml)',
    servingGramsOrMl: 300,
    unit: 'ml',
    kcalPerServing: 2,
    protein: 0,
    carbs: 0.4,
    fat: 0,
    note: 'EGCG chống lão hóa, thanh lọc độc tố',
  },
  {
    id: 'hat-hanh-nhan',
    name: 'Hạt Hạnh Nhân Sấy Tự Nhiên (30g)',
    category: 'drinks_snacks',
    servingLabel: '1 Nắm nhỏ (30g)',
    servingGramsOrMl: 30,
    unit: 'g',
    kcalPerServing: 175,
    protein: 6.3,
    carbs: 6.5,
    fat: 15,
    note: 'Chất béo đơn bất bão hòa tốt cho tim mạch và Vitamin E',
  },
];

export interface MealComboPreset {
  id: string;
  name: string;
  goalType: 'cut' | 'maintain' | 'bulk';
  slot: MealSlot;
  totalKcal: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  items: FoodItem[];
  description: string;
}

export const BALANCED_MEAL_COMBOS: MealComboPreset[] = [
  {
    id: 'combo-sang-pho-bo',
    name: 'Bữa Sáng Năng Lượng: Phở Bò Tái Nạc + 1 Trứng Chần',
    goalType: 'maintain',
    slot: 'breakfast',
    totalKcal: 510,
    totalProtein: 40,
    totalCarbs: 58,
    totalFat: 11,
    description: 'Bát phở bò tái chuẩn vị Việt kết hợp trứng chần lòng đào giàu đạm cho cả buổi sáng sung mãn.',
    items: [
      { name: 'Phở Bò Tái Nạc', amount: 550, unit: 'g', kcal: 430, protein: 34, carbs: 58, fat: 6 },
      { name: 'Trứng Chần Lòng Đào', amount: 55, unit: 'g', kcal: 80, protein: 6, carbs: 0, fat: 5 },
    ],
  },
  {
    id: 'combo-trua-com-tam-fitness',
    name: 'Bữa Trưa Siết Mỡ: Cơm Tấm Sườn Nạc + Canh Khổ Qua',
    goalType: 'cut',
    slot: 'lunch',
    totalKcal: 590,
    totalProtein: 42,
    totalCarbs: 68,
    totalFat: 15,
    description: 'Cơm tấm sườn nướng ít mỡ + trứng ốp la, ăn kèm canh khổ qua dồn thịt băm thanh nhiệt giải ngấy.',
    items: [
      { name: 'Cơm Tấm Sườn Nạc + Ốp La', amount: 380, unit: 'g', kcal: 560, protein: 38, carbs: 68, fat: 14 },
      { name: 'Canh Khổ Qua Thịt Băm', amount: 200, unit: 'ml', kcal: 30, protein: 4, carbs: 0, fat: 1 },
    ],
  },
  {
    id: 'combo-pre-workout',
    name: 'Bữa Phụ Trước Tập: 1 Chuối Chín + 1 Scoop Whey Isolate',
    goalType: 'bulk',
    slot: 'snack',
    totalKcal: 225,
    totalProtein: 28.3,
    totalCarbs: 28,
    totalFat: 0.9,
    description: 'Nạp trước tập 30-45 phút: chuối nạp glycogen nhanh kết hợp whey isolate nạp amino acid bảo vệ cơ bắp.',
    items: [
      { name: 'Chuối Tiêu Chín', amount: 120, unit: 'g', kcal: 105, protein: 1.3, carbs: 27, fat: 0.4 },
      { name: 'Whey Protein Isolate', amount: 30, unit: 'g', kcal: 120, protein: 27, carbs: 1, fat: 0.5 },
    ],
  },
  {
    id: 'combo-toi-uc-ga-khoai-lang',
    name: 'Bữa Tối Tăng Cơ: Ức Gà Áp Chảo + Khoai Lang + Rau Luộc',
    goalType: 'cut',
    slot: 'dinner',
    totalKcal: 530,
    totalProtein: 68,
    totalCarbs: 42,
    totalFat: 7.6,
    description: 'Bộ ba dinh dưỡng vàng: 200g ức gà áp chảo thơm lừng, 1 củ khoai lang ngọt bùi và dĩa rau muống luộc.',
    items: [
      { name: 'Ức Gà Áp Chảo (200g)', amount: 200, unit: 'g', kcal: 330, protein: 62, carbs: 0, fat: 7 },
      { name: 'Khoai Lang Mật Luộc', amount: 180, unit: 'g', kcal: 155, protein: 2.8, carbs: 36, fat: 0.2 },
      { name: 'Rau Muống Luộc', amount: 200, unit: 'g', kcal: 45, protein: 3.2, carbs: 6, fat: 0.4 },
    ],
  },
];

// ---------------------------------------------------------------------------
// 10. Daily Health Score (Chỉ số Sức Khỏe Toàn Diện 0 - 100)
// ---------------------------------------------------------------------------

export interface HealthScoreResult {
  score: number;
  status: 'excellent' | 'good' | 'moderate' | 'needs_improvement';
  statusLabel: string;
  badgeColor: string;
  breakdown: {
    title: string;
    score: number;
    max: number;
    pct: number;
    detail: string;
    icon: string;
  }[];
}

export function calculateDailyHealthScore(
  log: HealthDayLog,
  targetSteps: number = 8000,
  targetWaterMl: number = 2500,
  targetKcal: number = 2000,
  targetProtein: number = 140
): HealthScoreResult {
  // 1. Steps (max 25)
  const steps = log.steps || 0;
  const stepPct = Math.min(1.2, targetSteps > 0 ? steps / targetSteps : 0);
  const stepScore = Math.min(25, Math.round(stepPct * 25));

  // 2. Hydration (max 25)
  const water = log.waterMl || 0;
  const waterPct = Math.min(1.2, targetWaterMl > 0 ? water / targetWaterMl : 0);
  const waterScore = Math.min(25, Math.round(waterPct * 25));

  // 3. Sleep (max 25): ideal 7-8 hours
  const sleep = log.sleepHours || 0;
  let sleepScore = 0;
  if (sleep >= 7 && sleep <= 9) sleepScore = 25;
  else if (sleep >= 6) sleepScore = 18;
  else if (sleep >= 5) sleepScore = 12;
  else if (sleep > 0) sleepScore = 6;

  // 4. Nutrition / Protein (max 25)
  const protein = log.protein || 0;
  const proteinPct = Math.min(1.2, targetProtein > 0 ? protein / targetProtein : 0);
  const nutritionScore = Math.min(25, Math.round(proteinPct * 25));

  const total = Math.min(100, Math.max(0, stepScore + waterScore + sleepScore + nutritionScore));

  let status: HealthScoreResult['status'] = 'moderate';
  let statusLabel = 'Trung Bình';
  let badgeColor = '#F59E0B';

  if (total >= 85) {
    status = 'excellent';
    statusLabel = 'Xuất Sắc';
    badgeColor = '#10B981';
  } else if (total >= 70) {
    status = 'good';
    statusLabel = 'Tốt';
    badgeColor = '#3B82F6';
  } else if (total >= 50) {
    status = 'moderate';
    statusLabel = 'Khá';
    badgeColor = '#F59E0B';
  } else {
    status = 'needs_improvement';
    statusLabel = 'Cần Cải Thiện';
    badgeColor = '#EF4444';
  }

  return {
    score: total,
    status,
    statusLabel,
    badgeColor,
    breakdown: [
      {
        title: 'Vận Động (Bước Chân)',
        score: stepScore,
        max: 25,
        pct: Math.round((stepScore / 25) * 100),
        detail: `${steps.toLocaleString()} / ${targetSteps.toLocaleString()} bước`,
        icon: 'Footprints',
      },
      {
        title: 'Nước Uống (Hydration)',
        score: waterScore,
        max: 25,
        pct: Math.round((waterScore / 25) * 100),
        detail: `${water} / ${targetWaterMl} ml`,
        icon: 'Droplets',
      },
      {
        title: 'Giấc Ngủ (Phục Hồi)',
        score: sleepScore,
        max: 25,
        pct: Math.round((sleepScore / 25) * 100),
        detail: sleep > 0 ? `${sleep} giờ ngủ` : 'Chưa ghi nhận',
        icon: 'Moon',
      },
      {
        title: 'Dinh Dưỡng (Protein Nạp)',
        score: nutritionScore,
        max: 25,
        pct: Math.round((nutritionScore / 25) * 100),
        detail: `${Math.round(protein)}g / ${targetProtein}g protein`,
        icon: 'Utensils',
      },
    ],
  };
}


// ---------------------------------------------------------------------------
// 12. ZENOX Adaptive Metabolism & Nutrition Analytics
// ---------------------------------------------------------------------------

export interface AdaptiveTDEEResult {
  adaptiveTdee: number;
  staticTdee: number;
  differenceKcal: number;
  trendWeightKg: number;
  rawWeightKg: number;
  weightTrendDeltaPerWeekKg: number;
  averageDailyIntakeKcal: number;
  confidenceScore: number; // 0 - 100%
  loggedDaysCount: number;
  analysisMessage: string;
  recommendedCaloTarget: number;
}

/**
 * Calculates smoothed trend weights using Exponential Moving Average (EMA) with alpha = 0.15
 * (Filters out sodium, water retention, and glycogen noise with ZENOX dynamic smoothing).
 */
export function calculateTrendWeights(bodyPoints: BodyPoint[]): {
  currentRaw: number;
  currentTrend: number;
  trendPoints: Array<{ date: string; rawWeight: number; trendWeight: number }>;
  weeklyRateKg: number;
} {
  if (!bodyPoints || bodyPoints.length === 0) {
    return { currentRaw: 68, currentTrend: 68, trendPoints: [], weeklyRateKg: 0 };
  }

  const sorted = [...bodyPoints].sort((a, b) => (a.date > b.date ? 1 : a.date < b.date ? -1 : 0));
  const alpha = 0.15; // Smooth exponential weighting
  let runningTrend = sorted[0].weightKg;

  const trendPoints = sorted.map((pt) => {
    runningTrend = Math.round((runningTrend * (1 - alpha) + pt.weightKg * alpha) * 100) / 100;
    return {
      date: pt.date,
      rawWeight: pt.weightKg,
      trendWeight: runningTrend,
    };
  });

  const currentRaw = sorted[sorted.length - 1].weightKg;
  const currentTrend = trendPoints[trendPoints.length - 1].trendWeight;

  // Calculate 7-day rate of change
  let weeklyRateKg = 0;
  if (trendPoints.length >= 2) {
    const last = trendPoints[trendPoints.length - 1];
    const prevIndex = Math.max(0, trendPoints.length - 8);
    const prev = trendPoints[prevIndex];
    const days = Math.max(1, (new Date(last.date).getTime() - new Date(prev.date).getTime()) / (86400 * 1000));
    weeklyRateKg = Math.round(((last.trendWeight - prev.trendWeight) / days) * 7 * 100) / 100;
  }

  return {
    currentRaw,
    currentTrend,
    trendPoints,
    weeklyRateKg,
  };
}

/**
 * ZENOX Adaptive Expenditure Engine:
 * Dynamically recalibrates TDEE based on logged calorie intake vs real weight trend rate.
 */
export function calculateAdaptiveTDEE(
  meals: MealLog[],
  bodyPoints: BodyPoint[],
  currentStaticTdee: number,
  goal: Goal = 'bulk',
  ctgPhaseTargetKcal?: number
): AdaptiveTDEEResult {
  const trendResult = calculateTrendWeights(bodyPoints);
  const now = new Date();
  const twoWeeksAgo = new Date(now.getTime() - 14 * 86400 * 1000);
  const todayStr = now.toISOString().slice(0, 10);

  // Determine baseline maintenance TDEE
  // If CTG phase target is provided (e.g. 2302 kcal for bulk with +10% surplus), baseline maintenance is Math.round(2302 / 1.1) = 2093 kcal.
  let baselineTdee = currentStaticTdee;
  if (ctgPhaseTargetKcal && ctgPhaseTargetKcal > 0) {
    baselineTdee = goal === 'bulk'
      ? Math.round(ctgPhaseTargetKcal / 1.1)
      : goal === 'cut'
      ? Math.round(ctgPhaseTargetKcal / 0.85)
      : ctgPhaseTargetKcal;
  }

  // Group meals by date within the last 14 days
  const dailyCalories: Record<string, number> = {};
  for (const m of meals || []) {
    const mDate = new Date(m.date);
    if (mDate >= twoWeeksAgo && mDate <= now) {
      const kcal = (m.items || []).reduce((sum, it) => sum + (it.kcal || 0), 0);
      dailyCalories[m.date] = (dailyCalories[m.date] || 0) + kcal;
    }
  }

  // Filter out incomplete days (e.g. today with < 1200 kcal or partial logs < 800 kcal)
  const allLoggedDates = Object.keys(dailyCalories);
  const completedDates = allLoggedDates.filter((date) => {
    const totalKcal = dailyCalories[date];
    if (date === todayStr && totalKcal < 1200) return false;
    return totalKcal >= 800;
  });

  const loggedDaysCount = completedDates.length;

  // Confidence based on number of completed log days in last 14 days
  const confidenceScore = Math.min(100, Math.round((loggedDaysCount / 7) * 100));

  let finalAdaptiveTdee: number;
  let recommendedCaloTarget: number;
  let differenceKcal: number;
  let analysisMessage = '';

  if (loggedDaysCount < 4) {
    // Insufficient data: adhere strictly to baseline / CTG phase roadmap to prevent false deficits
    finalAdaptiveTdee = baselineTdee;
    differenceKcal = 0;
    recommendedCaloTarget = ctgPhaseTargetKcal && ctgPhaseTargetKcal > 0
      ? ctgPhaseTargetKcal
      : goal === 'bulk'
      ? Math.round(baselineTdee * 1.1)
      : goal === 'cut'
      ? Math.round(baselineTdee * 0.85)
      : baselineTdee;

    analysisMessage = ctgPhaseTargetKcal
      ? `Đang đồng bộ tiêu chuẩn theo lộ trình Giai đoạn ZENOX (${ctgPhaseTargetKcal.toLocaleString('vi-VN')} kcal). Cần thêm ít nhất 4-7 ngày ghi nhận bữa ăn đầy đủ để hệ thống tự động hiệu chỉnh chuyển hóa.`
      : 'Chưa đủ dữ liệu ghi nhận bữa ăn liên tục (cần ít nhất 4-7 ngày). Hệ thống đang duy trì mức tiêu hao cơ sở chuẩn.';
  } else {
    // Sufficient data: calculate adaptive expenditure
    const totalIntake = completedDates.reduce((sum, d) => sum + dailyCalories[d], 0);
    const averageDailyIntakeKcal = Math.round(totalIntake / loggedDaysCount);

    // Rate: weeklyRateKg in kg/week => Daily energy surplus/deficit = (weeklyRateKg * 7700) / 7
    const dailyWeightEnergyDelta = (trendResult.weeklyRateKg * 7700) / 7;

    // Expenditure = Intake - Energy stored/burned from tissue
    let rawAdaptiveTdee = Math.round(averageDailyIntakeKcal - dailyWeightEnergyDelta);

    // Damping: limit max deviation from baseline to prevent wild swings (±150 kcal max adjustment per week)
    const maxDeviation = 150;
    rawAdaptiveTdee = Math.max(baselineTdee - maxDeviation, Math.min(baselineTdee + maxDeviation, rawAdaptiveTdee));

    // Safeguard clamping
    finalAdaptiveTdee = Math.max(1200, Math.min(3800, rawAdaptiveTdee));
    differenceKcal = finalAdaptiveTdee - baselineTdee;

    recommendedCaloTarget = goal === 'bulk'
      ? Math.round(finalAdaptiveTdee * 1.1)
      : goal === 'cut'
      ? Math.round(finalAdaptiveTdee * 0.85)
      : finalAdaptiveTdee;

    if (trendResult.weeklyRateKg < -0.15) {
      analysisMessage = `Cân nặng xu hướng giảm ${Math.abs(trendResult.weeklyRateKg)}kg/tuần. Tiêu hao chuyển hóa thực tế đạt ${finalAdaptiveTdee.toLocaleString('vi-VN')} kcal/ngày.`;
    } else if (trendResult.weeklyRateKg > 0.15) {
      analysisMessage = `Cân nặng xu hướng tăng +${trendResult.weeklyRateKg}kg/tuần. Mức tiêu hao trao đổi chất thực tế là ${finalAdaptiveTdee.toLocaleString('vi-VN')} kcal/ngày.`;
    } else {
      analysisMessage = `Cân nặng xu hướng ổn định (${trendResult.weeklyRateKg}kg/tuần). Mức tiêu hao trao đổi chất đạt ${finalAdaptiveTdee.toLocaleString('vi-VN')} kcal/ngày.`;
    }
  }

  const averageDailyIntakeKcal = completedDates.length > 0
    ? Math.round(completedDates.reduce((sum, d) => sum + dailyCalories[d], 0) / completedDates.length)
    : baselineTdee;

  return {
    adaptiveTdee: finalAdaptiveTdee,
    staticTdee: baselineTdee,
    differenceKcal,
    trendWeightKg: trendResult.currentTrend,
    rawWeightKg: trendResult.currentRaw,
    weightTrendDeltaPerWeekKg: trendResult.weeklyRateKg,
    averageDailyIntakeKcal,
    confidenceScore,
    loggedDaysCount,
    analysisMessage,
    recommendedCaloTarget,
  };
}

export interface MpsFeedingWindow {
  slot: MealSlot;
  slotLabel: string;
  proteinGrams: number;
  calories: number;
  hitsMpsTrigger: boolean; // >= threshold
  leucineGrams: number; // estimated ~8.5% of total protein
}

export interface ProteinDistributionResult {
  totalProteinGrams: number;
  targetProteinGrams: number;
  windows: MpsFeedingWindow[];
  successfulMpsTriggers: number;
  optimalFeedingWindowsCount: number;
  distributionScorePct: number;
  feedback: string;
}

/**
 * ZENOX Muscle Protein Synthesis (MPS) & Leucine Threshold Distribution:
 * Analyzes whether protein intake is distributed optimally across 3-5 meals to hit leucine threshold.
 */
export function calculateProteinDistribution(
  todayMeals: MealLog[],
  targetProtein: number,
  lbmKg: number = 55
): ProteinDistributionResult {
  const mpsThreshold = Math.max(25, Math.round(lbmKg * 0.38)); // ~25g - 40g per meal
  const slots: MealSlot[] = ['breakfast', 'lunch', 'pre_workout', 'post_workout', 'dinner', 'snack'];

  const slotMap: Record<MealSlot, { protein: number; calories: number }> = {
    breakfast: { protein: 0, calories: 0 },
    lunch: { protein: 0, calories: 0 },
    dinner: { protein: 0, calories: 0 },
    snack: { protein: 0, calories: 0 },
    pre_workout: { protein: 0, calories: 0 },
    post_workout: { protein: 0, calories: 0 },
  };

  for (const m of todayMeals || []) {
    const s = m.slot || 'snack';
    for (const it of m.items || []) {
      if (slotMap[s]) {
        slotMap[s].protein += it.protein || 0;
        slotMap[s].calories += it.kcal || 0;
      }
    }
  }

  const windows: MpsFeedingWindow[] = [];
  let successfulMpsTriggers = 0;
  let activeSlotsCount = 0;

  for (const s of slots) {
    const data = slotMap[s];
    if (data.protein > 0 || data.calories > 0) {
      activeSlotsCount++;
      const p = Math.round(data.protein);
      const hits = p >= mpsThreshold;
      if (hits) successfulMpsTriggers++;
      windows.push({
        slot: s,
        slotLabel: MEAL_LABEL[s] || s,
        proteinGrams: p,
        calories: Math.round(data.calories),
        hitsMpsTrigger: hits,
        leucineGrams: Math.round(p * 0.085 * 10) / 10,
      });
    }
  }

  const totalProteinGrams = Object.values(slotMap).reduce((acc, d) => acc + Math.round(d.protein), 0);
  const optimalFeedingWindowsCount = 4;
  const distributionScorePct = Math.min(100, Math.round((successfulMpsTriggers / optimalFeedingWindowsCount) * 100));

  let feedback = '';
  if (successfulMpsTriggers >= 4) {
    feedback = 'Hoàn hảo! Bạn đã kích hoạt tối đa 4 đợt tổng hợp protein cơ bắp (MPS) trong ngày.';
  } else if (successfulMpsTriggers >= 3) {
    feedback = 'Rất tốt! 3 bữa ăn đạt ngưỡng leucine tối ưu giúp duy trì đồng hóa cơ nạc liên tục.';
  } else if (successfulMpsTriggers >= 1) {
    feedback = `Đã kích hoạt ${successfulMpsTriggers} lần MPS (ngưỡng ${mpsThreshold}g đạm/bữa). Hãy phân bổ đạm đều sang các bữa khác thay vì dồn vào một bữa.`;
  } else {
    feedback = `Chưa có bữa nào đạt ngưỡng Leucine (${mpsThreshold}g protein). Hãy bổ sung thêm ức gà, trứng hoặc whey vào mỗi bữa.`;
  }

  return {
    totalProteinGrams,
    targetProteinGrams: targetProtein,
    windows,
    successfulMpsTriggers,
    optimalFeedingWindowsCount,
    distributionScorePct,
    feedback,
  };
}

export interface MicronutrientSummary {
  fiberGrams: number;
  fiberTargetGrams: number;
  fiberScorePct: number;
  sodiumMg: number;
  sodiumTargetMg: number;
  sugarGrams: number;
  sugarLimitGrams: number;
  waterMl: number;
  waterTargetMl: number;
  waterScorePct: number;
}

/**
 * Calculates essential micronutrients and hydration status
 */
export function calculateMicronutrientSummary(
  todayMeals: MealLog[],
  waterMl: number = 0
): MicronutrientSummary {
  let fiberGrams = 0;
  let sugarGrams = 0;
  let sodiumMg = 0;

  for (const m of todayMeals || []) {
    for (const it of m.items || []) {
      fiberGrams += it.fiber || 0;
      sugarGrams += it.sugar || 0;
      sodiumMg += it.sodium || 0;
    }
  }

  // If fiber wasn't explicitly logged on items, estimate realistically based on food names and carbs
  if (fiberGrams === 0) {
    for (const m of todayMeals || []) {
      for (const it of m.items || []) {
        const nameLower = (it.name || '').toLowerCase();
        if (nameLower.includes('khoai') || nameLower.includes('yến mạch') || nameLower.includes('gạo lứt') || nameLower.includes('rau') || nameLower.includes('chuối')) {
          fiberGrams += Math.round((it.carbs || 0) * 0.12);
        } else if ((it.carbs || 0) > 20) {
          fiberGrams += Math.round((it.carbs || 0) * 0.05);
        }
      }
    }
  }

  const fiberTargetGrams = 30; // standard fiber target
  const fiberScorePct = Math.min(100, Math.round((fiberGrams / fiberTargetGrams) * 100));

  const waterTargetMl = 3000;
  const waterScorePct = Math.min(100, Math.round((waterMl / waterTargetMl) * 100));

  return {
    fiberGrams: Math.round(fiberGrams),
    fiberTargetGrams,
    fiberScorePct,
    sodiumMg: Math.round(sodiumMg),
    sodiumTargetMg: 2300,
    sugarGrams: Math.round(sugarGrams),
    sugarLimitGrams: 50,
    waterMl,
    waterTargetMl,
    waterScorePct,
  };
}

export interface CarbCyclingTargets {
  trainingDay: { kcal: number; protein: number; carbs: number; fat: number };
  restDay: { kcal: number; protein: number; carbs: number; fat: number };
  refeedDay: { kcal: number; protein: number; carbs: number; fat: number };
}

/**
 * ZENOX Carb Cycling Strategy:
 * Splits daily calorie and carb budget between Training Days, Rest Days, and Refeed Days.
 */
export function calculateCarbCyclingTargets(
  baseKcal: number,
  baseProtein: number,
  baseCarbs: number,
  baseFat: number,
  goal: Goal = 'maintain'
): CarbCyclingTargets {
  // Training Day: +15% carbs, slightly leaner fat for clean glycogen fueling
  const trainingCarbs = Math.round(baseCarbs * 1.15);
  const trainingFat = Math.max(25, Math.round(baseFat * (goal === 'cut' ? 0.92 : 0.95)));
  const trainingKcal = baseProtein * 4 + trainingCarbs * 4 + trainingFat * 9;

  // Rest Day: -20% carbs; during cutting keep fat flat (no +10% fat spike)
  const restCarbs = Math.round(baseCarbs * 0.8);
  const restFat = goal === 'cut' ? baseFat : Math.round(baseFat * 1.08);
  const restKcal = baseProtein * 4 + restCarbs * 4 + restFat * 9;

  // Refeed Day: +50% carbs, ultra-low fat (<25g-30g), maintenance kcal to restore leptin
  const refeedFat = Math.max(20, Math.min(30, Math.round(baseFat * 0.5)));
  const refeedKcal = Math.round(baseKcal * 1.05);
  const refeedCarbs = Math.round((refeedKcal - (baseProtein * 4 + refeedFat * 9)) / 4);

  return {
    trainingDay: { kcal: trainingKcal, protein: baseProtein, carbs: trainingCarbs, fat: trainingFat },
    restDay: { kcal: restKcal, protein: baseProtein, carbs: restCarbs, fat: restFat },
    refeedDay: { kcal: refeedKcal, protein: baseProtein, carbs: refeedCarbs, fat: refeedFat },
  };
}


// ==========================================
// CRONOMETER ADVANCED MICRONUTRIENTS & SCORES
// ==========================================

/**
 * Calculates Cronometer-grade micronutrient targets, scores and bio-markers
 */
export function calculateCronometerNutrientScores(
  todayMeals: MealLog[] = [],
  waterMl: number = 0,
  targetProtein: number = 140
): CronometerScores {
  let potassiumMg = 0;
  let magnesiumMg = 0;
  let calciumMg = 0;
  let zincMg = 0;
  let ironMg = 0;
  let vitaminDIu = 0;
  let vitaminCMg = 0;
  let vitaminB12Mcg = 0;
  let omega3Grams = 0;
  let totalProtein = 0;

  for (const m of todayMeals || []) {
    for (const it of m.items || []) {
      totalProtein += it.protein || 0;
      const est = estimateItemMicronutrients(it);
      potassiumMg += est.potassium;
      magnesiumMg += est.magnesium;
      calciumMg += est.calcium;
      zincMg += est.zinc;
      ironMg += est.iron;
      vitaminDIu += est.vitaminD;
      vitaminCMg += est.vitaminC;
      vitaminB12Mcg += est.vitaminB12;
      omega3Grams += est.omega3;
    }
  }

  // Reference targets
  const potassiumTargetMg = 3400;
  const magnesiumTargetMg = 400;
  const calciumTargetMg = 1000;
  const zincTargetMg = 11;
  const ironTargetMg = 14;
  const vitaminDTargetIu = 800;
  const vitaminCTargetMg = 90;
  const vitaminB12TargetMcg = 2.4;
  const omega3TargetGrams = 2.0;

  // Cronometer Scores (0 - 100)
  const electrolyteScorePct = Math.min(
    100,
    Math.round(
      0.45 * Math.min(100, (potassiumMg / potassiumTargetMg) * 100) +
        0.35 * Math.min(100, (magnesiumMg / magnesiumTargetMg) * 100) +
        0.20 * Math.min(100, (waterMl / 3000) * 100)
    )
  );

  const recoveryScorePct = Math.min(
    100,
    Math.round(
      0.40 * Math.min(100, (totalProtein / Math.max(1, targetProtein)) * 100) +
        0.30 * Math.min(100, (magnesiumMg / magnesiumTargetMg) * 100) +
        0.30 * Math.min(100, (zincMg / zincTargetMg) * 100)
    )
  );

  const vitalityScorePct = Math.min(
    100,
    Math.round(
      0.35 * Math.min(100, (vitaminCMg / vitaminCTargetMg) * 100) +
        0.35 * Math.min(100, (vitaminDIu / vitaminDTargetIu) * 100) +
        0.30 * Math.min(100, (ironMg / ironTargetMg) * 100)
    )
  );

  const overallNutritionScorePct = Math.round(
    (electrolyteScorePct + recoveryScorePct + vitalityScorePct) / 3
  );

  return {
    electrolyteScorePct,
    recoveryScorePct,
    vitalityScorePct,
    overallNutritionScorePct,
    potassiumMg: Math.round(potassiumMg),
    potassiumTargetMg,
    magnesiumMg: Math.round(magnesiumMg),
    magnesiumTargetMg,
    calciumMg: Math.round(calciumMg),
    calciumTargetMg,
    zincMg: Math.round(zincMg * 10) / 10,
    zincTargetMg,
    ironMg: Math.round(ironMg * 10) / 10,
    ironTargetMg,
    vitaminDIu: Math.round(vitaminDIu),
    vitaminDTargetIu,
    vitaminCMg: Math.round(vitaminCMg),
    vitaminCTargetMg,
    vitaminB12Mcg: Math.round(vitaminB12Mcg * 10) / 10,
    vitaminB12TargetMcg,
    omega3Grams: Math.round(omega3Grams * 10) / 10,
    omega3TargetGrams,
  };
}

// ==========================================
// ZENOX PERFORMANCE VOLUME LANDMARKS
// ==========================================

export const VOLUME_LANDMARKS_CONFIG: Record<
  MuscleGroup,
  { mev: number; mav: number; mrv: number }
> = {
  chest: { mev: 8, mav: 14, mrv: 22 },
  back: { mev: 10, mav: 16, mrv: 24 },
  legs: { mev: 10, mav: 16, mrv: 22 },
  shoulders: { mev: 8, mav: 16, mrv: 24 },
  arms: { mev: 8, mav: 14, mrv: 20 },
  core: { mev: 4, mav: 10, mrv: 16 },
  cardio: { mev: 3, mav: 6, mrv: 10 },
};

const SECONDARY_MUSCLES_MAP: Record<string, MuscleGroup[]> = {
  'bench-press': ['shoulders', 'arms'],
  'incline-db-press': ['shoulders', 'arms'],
  'dumbbell-fly': ['shoulders'],
  'push-ups': ['shoulders', 'arms'],
  'dips': ['chest', 'arms'],
  'barbell-row': ['arms'],
  'pullup': ['arms'],
  'lat-pulldown': ['arms'],
  'seated-cable-row': ['arms'],
  'deadlift': ['legs', 'core'],
  'squat': ['core'],
  'rdl': ['back'],
  'leg-press': ['core'],
  'ohp': ['arms'],
  'db-shoulder-press': ['arms'],
};

/**
 * Calculates current weekly working sets per muscle group against MEV, MAV, and MRV,
 * including 0.5 fractional sets for secondary synergist muscles (CTG standard).
 */
export function calculateMuscleVolumeLandmarks(
  workoutSessions: WorkoutSession[] = [],
  lookbackDays: number = 7
): MuscleVolumeLandmark[] {
  const cutoffTime = Date.now() - lookbackDays * 86400000;
  const recentSessions = (workoutSessions || []).filter((s) => {
    const sessionTime = s.startedAt || new Date(s.date).getTime();
    return sessionTime >= cutoffTime;
  });

  const muscleSets: Partial<Record<MuscleGroup, number>> = {};
  const exerciseMap = new Map(EXERCISES.map((e) => [e.id, e.muscle]));

  for (const session of recentSessions) {
    for (const s of session.sets || []) {
      const muscle = exerciseMap.get(s.exerciseId) as MuscleGroup | undefined;
      if (!muscle) continue;
      muscleSets[muscle] = (muscleSets[muscle] || 0) + 1;
      const secondary = SECONDARY_MUSCLES_MAP[s.exerciseId];
      if (secondary) {
        for (const sec of secondary) {
          if (sec !== muscle) {
            muscleSets[sec] = (muscleSets[sec] || 0) + 0.5;
          }
        }
      }
    }
  }

  const groups: MuscleGroup[] = [
    'chest',
    'back',
    'legs',
    'shoulders',
    'arms',
    'core',
    'cardio',
  ];

  return groups.map((m) => {
    const currentSets = muscleSets[m] || 0;
    const config = VOLUME_LANDMARKS_CONFIG[m] || { mev: 8, mav: 14, mrv: 20 };
    let status: MuscleVolumeLandmark['status'] = 'below_mev';
    let statusLabel = 'Dưới MEV (Chưa đủ kích thích)';

    if (currentSets < config.mev) {
      status = 'below_mev';
      statusLabel = `${currentSets}/${config.mev} sets · Dưới MEV`;
    } else if (currentSets <= config.mav + 2) {
      status = 'optimal_mav';
      statusLabel = `${currentSets} sets · Vùng MAV Tối Ưu 🔥`;
    } else if (currentSets <= config.mrv) {
      status = 'near_mrv';
      statusLabel = `${currentSets} sets · Sát Ngưỡng MRV ⚠️`;
    } else {
      status = 'exceeded_mrv';
      statusLabel = `${currentSets}/${config.mrv} sets · Vượt Quá MRV ⛔`;
    }

    const percentageOfMav = Math.round((currentSets / config.mav) * 100);

    return {
      muscle: m,
      muscleLabel: MUSCLE_LABEL[m] || m,
      currentSets,
      mevSets: config.mev,
      mavSets: config.mav,
      mrvSets: config.mrv,
      status,
      statusLabel,
      percentageOfMav,
    };
  });
}

// ==========================================
// ZENOX PROGRESSIVE OVERLOAD COMPARISON
// ==========================================

/**
 * Compares current workout sets against previous session history to detect Progressive Overload & PRs
 */
export function compareProgressiveOverload(
  exerciseId: string,
  currentSets: { weightKg: number; reps: number }[] = [],
  previousSessions: WorkoutSession[] = [],
  exerciseName: string = 'Bài tập'
): ProgressiveOverloadComparison {
  const activeCurrentSets = (currentSets || []).filter((s) => s.weightKg > 0 && s.reps > 0);

  // Find previous sessions that contained this exercise, sorted descending by date
  const sortedSessions = [...(previousSessions || [])].sort(
    (a, b) => (b.startedAt || new Date(b.date).getTime()) - (a.startedAt || new Date(a.date).getTime())
  );

  let prevBest: { date: string; weightKg: number; reps: number; oneRmKg: number } | undefined;

  for (const session of sortedSessions) {
    const matchSets = (session.sets || []).filter(
      (s) => s.exerciseId === exerciseId && s.weightKg > 0 && s.reps > 0
    );
    if (matchSets.length > 0) {
      // Find best set in this session based on estimated 1RM
      let best1Rm = 0;
      let bestSet = matchSets[0];
      for (const st of matchSets) {
        const est = calculate1RM(st.weightKg, st.reps).oneRepMax;
        if (est > best1Rm) {
          best1Rm = est;
          bestSet = st;
        }
      }
      prevBest = {
        date: session.date,
        weightKg: bestSet.weightKg,
        reps: bestSet.reps,
        oneRmKg: best1Rm,
      };
      break;
    }
  }

  // Calculate current best set
  let currBest: { weightKg: number; reps: number; oneRmKg: number } | undefined;
  if (activeCurrentSets.length > 0) {
    let best1Rm = 0;
    let bestSet = activeCurrentSets[0];
    for (const st of activeCurrentSets) {
      const est = calculate1RM(st.weightKg, st.reps).oneRepMax;
      if (est > best1Rm) {
        best1Rm = est;
        bestSet = st;
      }
    }
    currBest = {
      weightKg: bestSet.weightKg,
      reps: bestSet.reps,
      oneRmKg: best1Rm,
    };
  }

  if (!prevBest) {
    return {
      exerciseId,
      exerciseName,
      hasPreviousData: false,
      currentBest: currBest,
      weightDeltaKg: 0,
      repsDelta: 0,
      oneRmDeltaKg: 0,
      isNewPr: false,
      status: 'first_time',
      headline: 'Buổi đầu tiên thiết lập mốc cơ sở',
      badgeText: 'Mốc Khởi Đầu',
    };
  }

  if (!currBest) {
    return {
      exerciseId,
      exerciseName,
      hasPreviousData: true,
      previousBest: prevBest,
      weightDeltaKg: 0,
      repsDelta: 0,
      oneRmDeltaKg: 0,
      isNewPr: false,
      status: 'maintained',
      headline: `Buổi trước: ${prevBest.weightKg}kg × ${prevBest.reps} reps (1RM ~${prevBest.oneRmKg}kg)`,
      badgeText: 'Mục Tiêu Vượt Qua',
    };
  }

  const weightDeltaKg = currBest.weightKg - prevBest.weightKg;
  const repsDelta = currBest.reps - prevBest.reps;
  const oneRmDeltaKg = Math.round((currBest.oneRmKg - prevBest.oneRmKg) * 10) / 10;

  const isImproved = oneRmDeltaKg > 0.5 || weightDeltaKg > 0 || (weightDeltaKg === 0 && repsDelta > 0);
  const isMaintained = Math.abs(oneRmDeltaKg) <= 0.5;

  let headline = '';
  let badgeText = '';
  let status: ProgressiveOverloadComparison['status'] = 'maintained';

  if (isImproved) {
    status = 'improved';
    if (weightDeltaKg > 0) {
      headline = `+${weightDeltaKg}kg tạ so với buổi trước (${currBest.weightKg}kg vs ${prevBest.weightKg}kg)! Kỷ lục mới!`;
      badgeText = '🔥 Tăng Tiến Mức Tạ (PR)';
    } else {
      headline = `+${repsDelta} reps với mức tạ ${currBest.weightKg}kg! Sức bền tăng tiến!`;
      badgeText = '⚡ Tăng Tiến Reps (PR)';
    }
  } else if (isMaintained) {
    status = 'maintained';
    headline = `Duy trì ổn định mức tạ ${currBest.weightKg}kg × ${currBest.reps} reps`;
    badgeText = '✓ Giữ Vững Phong Độ';
  } else {
    status = 'regressed';
    headline = `Giảm nhẹ ${Math.abs(oneRmDeltaKg)}kg 1RM so với lần trước (${prevBest.date})`;
    badgeText = 'Cần Phục Hồi Thêm';
  }

  return {
    exerciseId,
    exerciseName,
    hasPreviousData: true,
    previousBest: prevBest,
    currentBest: currBest,
    weightDeltaKg,
    repsDelta,
    oneRmDeltaKg,
    isNewPr: isImproved,
    status,
    headline,
    badgeText,
  };
}

// ==========================================
// KHOA HỌC THỂ THAO & CHU KỲ HÓA (EXERCISE SCIENCE & PERIODIZATION)
// Chuẩn tối ưu hóa: ZENOX Sports Science & Hypertrophy Lab,
// Brad Schoenfeld (Hypertrophy Meta-analyses), ISSN Position Stands, Eric Helms (3DMJ)
// ==========================================

export interface MesocycleWeekInfo {
  weekNumber: number;
  title: string;
  stage: 'entry_mev' | 'ramp_mav' | 'overreach_mrv' | 'deload';
  targetRir: number;
  targetRpe: number;
  volumeMultiplier: number; // Tỉ lệ hiệp so với tuần cơ sở
  summary: string;
  scientificRationale: string;
  actionGuidance: string[];
}

export function calculateMesocycleWeekPlan(weekNumber: number): MesocycleWeekInfo {
  const normalizedWeek = ((weekNumber - 1) % 5) + 1;

  switch (normalizedWeek) {
    case 1:
      return {
        weekNumber: 1,
        title: 'Tuần 1: Khởi động Chu kỳ (MEV Entry)',
        stage: 'entry_mev',
        targetRir: 3,
        targetRpe: 7,
        volumeMultiplier: 1.0,
        summary: 'Bắt đầu ở Khối lượng Hiệu quả Tối thiểu (MEV) với RIR 3 (còn 3 reps trong bình).',
        scientificRationale: 'Tạo đà thích nghi thần kinh - cơ sau tuần Deload trước mà không gây tổn thương mô quá mức. Cho phép cơ thể nhạy cảm với phì đại (hypertrophic sensitivity).',
        actionGuidance: [
          'Thực hiện đúng số hiệp cơ sở được kê đơn.',
          'Dừng mỗi hiệp khi còn 3 lần lặp nữa mới tới thất bại (RIR 3 / RPE 7).',
          'Tập trung tối đa vào kỹ thuật chuẩn và phạm vi chuyển động đầy đủ (Full ROM).',
        ],
      };
    case 2:
      return {
        weekNumber: 2,
        title: 'Tuần 2: Tích lũy Tải trọng (MAV Ramp 1)',
        stage: 'ramp_mav',
        targetRir: 2,
        targetRpe: 8,
        volumeMultiplier: 1.1,
        summary: 'Tiến vào dải Thích nghi Tối đa (MAV) với RIR 2 (còn 2 reps trong bình).',
        scientificRationale: 'Cơ bắp bắt đầu kháng cự với kích thích của Tuần 1. Tăng nhẹ tải trọng (2.5%) hoặc thêm 1 hiệp cho các bài compound để duy trì tín hiệu mTOR.',
        actionGuidance: [
          'Tăng nhẹ mức tạ 1-2.5kg hoặc tăng 1 rep so với Tuần 1.',
          'Độ khó đẩy lên RIR 2 (RPE 8) - cảm giác nặng rõ rệt ở những rep cuối.',
          'Ghi nhận mức độ mỏi cơ (DOMS) để điều chỉnh tuần tiếp theo.',
        ],
      };
    case 3:
      return {
        weekNumber: 3,
        title: 'Tuần 3: Đỉnh cao Thích nghi (MAV Ramp 2)',
        stage: 'ramp_mav',
        targetRir: 1,
        targetRpe: 9,
        volumeMultiplier: 1.25,
        summary: 'Điểm ngọt ngào nhất của chu kỳ phì đại (Sweet Spot) với RIR 1.',
        scientificRationale: 'Khai thác tối đa đơn vị vận động ngưỡng cao (High-threshold motor units). Tuyển dụng gần như 100% sợi cơ Type II.',
        actionGuidance: [
          'Đẩy mạnh cường độ: chỉ để lại đúng 1 rep dự trữ (RIR 1 / RPE 9).',
          'Có thể thêm 1 hiệp phụ (back-off set) cho các nhóm cơ ưu tiên.',
          'Tăng cường ăn carb quanh buổi tập và ngủ đủ 7.5 - 8.5 tiếng để phục hồi.',
        ],
      };
    case 4:
      return {
        weekNumber: 4,
        title: 'Tuần 4: Quá tải Vượt ngưỡng (MRV Overreaching)',
        stage: 'overreach_mrv',
        targetRir: 0,
        targetRpe: 10,
        volumeMultiplier: 1.35,
        summary: 'Chạm trần Khối lượng Phục hồi Tối đa (MRV) với RIR 0 (Failure có kiểm soát).',
        scientificRationale: 'Functional Overreaching: cố ý tích tụ lượng mệt mỏi đỉnh điểm trong thời gian ngắn để kích hoạt siêu bù đắp (Supercompensation) sau khi xả tải.',
        actionGuidance: [
          'Tập đến gần hoặc chạm ngưỡng thất bại kỹ thuật (Technical Failure) ở hiệp cuối.',
          'Chấp nhận cảm giác mỏi cơ toàn thân và hiệu suất bắt đầu chững lại.',
          'Chuẩn bị tâm lý chuyển sang tuần Deload tiếp theo.',
        ],
      };
    case 5:
    default:
      return {
        weekNumber: 5,
        title: 'Tuần 5: Xả tải Chủ động (Deload & Resensitization)',
        stage: 'deload',
        targetRir: 4,
        targetRpe: 6,
        volumeMultiplier: 0.55,
        summary: 'Giảm 45-50% số hiệp, giữ nguyên hoặc giảm nhẹ mức tạ để xả mệt mỏi.',
        scientificRationale: 'Tiêu biến mệt mỏi hệ thần kinh trung ương (CNS fatigue), chữa lành vi chấn thương gân khớp, và khôi phục độ nhạy của thụ thể sợi cơ với kích thích phì đại.',
        actionGuidance: [
          'Cắt giảm 40-50% tổng số hiệp tập so với Tuần 4.',
          'Duy trì mức tạ vừa phải, dừng ở RIR 3-4 (cực kỳ thoải mái, không kiệt sức).',
          'Rời phòng gym với cảm giác sảng khoái và tràn đầy năng lượng tích lũy.',
        ],
      };
  }
}

export interface TrainingReadinessInput {
  sleepHours: number;
  sleepQuality: number; // 1-5
  sorenessLevel: number; // 1-5 (1=rất đau nhức, 5=hoàn toàn tươi mới)
  jointAche: number; // 1-5 (1=đau khớp rõ, 5=khớp êm ru)
  stressEnergy: number; // 1-5 (1=kiệt sức/stress cao, 5=tràn đầy sinh lực)
}

export interface TrainingReadinessResult {
  score: number; // 0 - 100
  level: 'optimal' | 'moderate' | 'fatigued' | 'critical';
  title: string;
  color: string;
  volumeAdjustmentPct: number; // e.g. +10%, 0%, -20%, -50%
  rpeAdjustment: number; // e.g. 0, -0.5, -1, -2
  actionHeadline: string;
  detailedAdvice: string[];
}

export function calculateTrainingReadiness(input: TrainingReadinessInput): TrainingReadinessResult {
  // Trọng số: Giấc ngủ (30%), Độ đau cơ (25%), Khớp (20%), Căng thẳng/Năng lượng (25%)
  const sleepFactor = Math.min(100, (input.sleepHours / 8) * 50 + (input.sleepQuality / 5) * 50);
  const sorenessFactor = (input.sorenessLevel / 5) * 100;
  const jointFactor = (input.jointAche / 5) * 100;
  const stressFactor = (input.stressEnergy / 5) * 100;

  const totalScore = Math.round(
    sleepFactor * 0.3 + sorenessFactor * 0.25 + jointFactor * 0.2 + stressFactor * 0.25
  );

  if (totalScore >= 85) {
    return {
      score: totalScore,
      level: 'optimal',
      title: 'Trạng Thái Tối Ưu (Green Zone - Peak Readiness)',
      color: '#10b981',
      volumeAdjustmentPct: 5,
      rpeAdjustment: 0,
      actionHeadline: 'Hệ thần kinh và cơ bắp đang ở đỉnh cao! Sẵn sàng chinh phục PR mới.',
      detailedAdvice: [
        'Hôm nay bạn hoàn toàn có thể tự tin đẩy mức tạ tăng tiến (+1-2.5kg).',
        'Có thể thực hiện thêm 1 hiệp nếu cảm thấy lực còn dồi dào ở hiệp cuối.',
        'Khai thác triệt để buổi tập này với cường độ RPE 8-9.',
      ],
    };
  }

  if (totalScore >= 68) {
    return {
      score: totalScore,
      level: 'moderate',
      title: 'Trạng Thái Tốt (Standard Zone - High Performance)',
      color: '#3b82f6',
      volumeAdjustmentPct: 0,
      rpeAdjustment: 0,
      actionHeadline: 'Sẵn sàng tập luyện theo đúng kế hoạch kê đơn (Prescribed Plan).',
      detailedAdvice: [
        'Thực hiện chuẩn xác số hiệp và reps như lịch trình.',
        'Khởi động kỹ nhóm cơ chính và khớp liên quan trước khi vào working set.',
        'Giữ RIR ở mức 1-2, không nhất thiết phải ép tới failure nếu chưa đến tuần peak.',
      ],
    };
  }

  if (totalScore >= 50) {
    return {
      score: totalScore,
      level: 'fatigued',
      title: 'Cảnh Báo Mệt Mỏi (Yellow Zone - Accumulated Fatigue)',
      color: '#f59e0b',
      volumeAdjustmentPct: -25,
      rpeAdjustment: -1,
      actionHeadline: 'Cơ thể đang tích tụ mệt mỏi đáng kể. Cần tự điều chỉnh (Autoregulation).',
      detailedAdvice: [
        'Nên giảm 1 hiệp cho mỗi bài tập để bảo vệ hệ thần kinh trung ương.',
        'Hạ bớt 5-10% mức tạ nếu tốc độ phát lực (bar velocity) bị chậm rõ rệt.',
        'Tránh tập tới failure; giữ RIR >= 2-3 để đảm bảo an toàn kỹ thuật.',
      ],
    };
  }

  return {
    score: totalScore,
    level: 'critical',
    title: 'Báo Động Quá Tải (Red Zone - Deload / Recovery Needed)',
    color: '#ef4444',
    volumeAdjustmentPct: -50,
    rpeAdjustment: -2,
    actionHeadline: 'Nguy cơ chấn thương và quá tải cấp tính cao! Đề xuất Active Recovery.',
    detailedAdvice: [
      'Chuyển buổi tập hôm nay thành buổi đi dạo nhẹ (LISS cardio) hoặc giãn cơ cơ động (Mobility).',
      'Nếu vẫn muốn nâng tạ: Chỉ tập 50% số hiệp với mức tạ nhẹ (RPE 5-6), không đẩy nặng.',
      'Ưu tiên hàng đầu hôm nay là dinh dưỡng bù đắp, uống nước và ngủ bù sớm.',
    ],
  };
}

export interface SplitMuscleFrequencyItem {
  muscle: MuscleGroup;
  muscleLabel: string;
  weeklySets: number;
  frequencyDays: number;
  landmarkEvaluation: 'below_mev' | 'mev' | 'mav_sweet_spot' | 'mrv_near' | 'mrv_exceeded';
  statusLabel: string;
  statusColor: string;
  scientificFeedback: string;
}

export function evaluateSplitScientificQuality(
  sessions: PlannedSession[],
  customList: Exercise[] = []
): {
  items: SplitMuscleFrequencyItem[];
  averageFrequency: number;
  junkVolumeWarnings: string[];
  scientificScore: number; // 0 - 100
} {
  const muscleSets: Record<MuscleGroup, number> = {
    chest: 0,
    back: 0,
    legs: 0,
    shoulders: 0,
    arms: 0,
    core: 0,
    cardio: 0,
  };

  const muscleDays: Record<MuscleGroup, Set<number>> = {
    chest: new Set(),
    back: new Set(),
    legs: new Set(),
    shoulders: new Set(),
    arms: new Set(),
    core: new Set(),
    cardio: new Set(),
  };

  const junkVolumeWarnings: string[] = [];

  sessions.forEach((s) => {
    const sessionMuscleSets: Partial<Record<MuscleGroup, number>> = {};

    s.prescriptions.forEach((p) => {
      const ex = exerciseById(p.exerciseId, customList);
      if (!ex) return;
      const m = ex.muscle;
      muscleSets[m] = (muscleSets[m] || 0) + p.sets;
      muscleDays[m].add(s.dayIndex);
      sessionMuscleSets[m] = (sessionMuscleSets[m] || 0) + p.sets;
    });

    // Cảnh báo Junk volume (> 10-12 sets cho 1 nhóm cơ trong cùng 1 buổi)
    Object.entries(sessionMuscleSets).forEach(([mKey, setsCount]) => {
      if (setsCount && setsCount > 10) {
        const m = mKey as MuscleGroup;
        junkVolumeWarnings.push(
          `Buổi "${s.title}": Có ${setsCount} sets cho ${MUSCLE_LABEL[m]} trong 1 buổi. Nghiên cứu của Brad Schoenfeld chỉ ra rằng trên 10 sets/buổi/nhóm cơ có xu hướng sinh ra "Junk Volume" (thể tích rác) do mệt mỏi tích tụ làm giảm khả năng kích thích cơ bắp.`
        );
      }
    });
  });

  const items: SplitMuscleFrequencyItem[] = (Object.keys(muscleSets) as MuscleGroup[])
    .filter((m) => muscleSets[m] > 0)
    .map((m) => {
      const totalSets = muscleSets[m];
      const freq = muscleDays[m].size;
      const config = VOLUME_LANDMARKS_CONFIG[m] || { mev: 8, mav: 14, mrv: 22 };
      const mavLow = Math.max(config.mev, config.mav - 2);
      const mavHigh = config.mav + 2;

      let evaluation: SplitMuscleFrequencyItem['landmarkEvaluation'] = 'mav_sweet_spot';
      let statusLabel = 'Tối Ưu (MAV)';
      let statusColor = '#10b981';
      let scientificFeedback = `Tần suất ${freq}x/tuần và ${totalSets} sets/tuần hoàn toàn rơi vào dải phì đại cơ lý tưởng (MAV: ${mavLow}-${mavHigh} sets).`;

      if (totalSets < config.mev) {
        evaluation = 'below_mev';
        statusLabel = 'Dưới MEV';
        statusColor = '#f59e0b';
        scientificFeedback = `${totalSets} sets/tuần dưới mức hiệu quả tối thiểu (MEV: ${config.mev} sets). Khó tạo ra tín hiệu phì đại rõ rệt, chỉ đủ duy trì.`;
      } else if (totalSets <= mavLow) {
        evaluation = 'mev';
        statusLabel = 'Cơ Bản (MEV)';
        statusColor = '#3b82f6';
        scientificFeedback = `Đạt ngưỡng khởi động chu kỳ (${config.mev}-${mavLow} sets). Rất tốt cho tuần đầu của mesocycle.`;
      } else if (totalSets > config.mrv) {
        evaluation = 'mrv_exceeded';
        statusLabel = 'Vượt MRV!';
        statusColor = '#ef4444';
        scientificFeedback = `${totalSets} sets/tuần vượt trần phục hồi (MRV: ${config.mrv} sets). Nguy cơ cao gây quá tải hệ thần kinh và teo cơ do không kịp phục hồi.`;
      } else if (totalSets >= mavHigh) {
        evaluation = 'mrv_near';
        statusLabel = 'Cận MRV (Peak)';
        statusColor = '#8b5cf6';
        scientificFeedback = `Khối lượng rất cao (${totalSets} sets), gần ngưỡng phục hồi tối đa. Thích hợp cho tuần Peak 4 trước Deload.`;
      }

      if (freq === 1 && totalSets >= 10) {
        scientificFeedback += ' Lưu ý: Tần suất 1x/tuần kém hiệu quả hơn 2x/tuần theo phân tích tổng hợp (meta-analysis). Nên tách ra 2 buổi.';
      }

      return {
        muscle: m,
        muscleLabel: MUSCLE_LABEL[m],
        weeklySets: totalSets,
        frequencyDays: freq,
        landmarkEvaluation: evaluation,
        statusLabel,
        statusColor,
        scientificFeedback,
      };
    });

  const avgFreq =
    items.length > 0
      ? Math.round((items.reduce((acc, curr) => acc + curr.frequencyDays, 0) / items.length) * 10) / 10
      : 0;

  // Tính điểm khoa học (0-100)
  let score = 75;
  if (avgFreq >= 1.8) score += 15;
  if (junkVolumeWarnings.length === 0) score += 10;
  else score -= Math.min(20, junkVolumeWarnings.length * 5);

  return {
    items,
    averageFrequency: avgFreq,
    junkVolumeWarnings,
    scientificScore: Math.min(100, Math.max(30, score)),
  };
}

export interface PeriWorkoutNutritionPlan {
  preWorkout: {
    timingText: string;
    carbsGrams: number;
    proteinGrams: number;
    fatsGrams: number;
    hydrationMl: number;
    recommendedFoods: string[];
    scientificPurpose: string;
  };
  intraWorkout: {
    hydrationMl: number;
    sodiumMg: number;
    carbsGramsOptional: number;
    notes: string;
  };
  postWorkout: {
    timingText: string;
    proteinGrams: number;
    carbsGrams: number;
    leucineGrams: number;
    recommendedFoods: string[];
    scientificPurpose: string;
  };
  evidenceBasedSupplements: {
    name: string;
    tier: 'A_Grade' | 'B_Grade';
    dosage: string;
    bestTiming: string;
    provenBenefit: string;
    citation: string;
  }[];
}

export function calculatePeriWorkoutNutrition(
  weightKg: number,
  goal: Goal = 'maintain'
): PeriWorkoutNutritionPlan {
  const isCut = goal === 'cut';
  const isBulk = goal === 'bulk';

  // Pre-workout: 0.35-0.5g carbs/kg, 0.3-0.4g protein/kg
  const preCarbs = Math.round(weightKg * (isCut ? 0.35 : isBulk ? 0.55 : 0.45));
  const preProtein = Math.round(weightKg * 0.35);
  const preFat = Math.round(weightKg * 0.12);

  // Post-workout: 0.4-0.5g protein/kg (đảm bảo ~3g leucine), 0.5-0.8g carbs/kg
  const postProtein = Math.round(weightKg * (isCut ? 0.45 : 0.4));
  const postCarbs = Math.round(weightKg * (isCut ? 0.45 : isBulk ? 0.85 : 0.65));

  return {
    preWorkout: {
      timingText: '1 - 2 giờ trước buổi tập',
      carbsGrams: preCarbs,
      proteinGrams: preProtein,
      fatsGrams: preFat,
      hydrationMl: 400 + Math.round(weightKg * 2),
      recommendedFoods: [
        `Yến mạch (${Math.round(preCarbs * 1.5)}g) nấu với 1 muỗng Whey Protein + 1 quả chuối`,
        `1 củ khoai lang luộc (${Math.round(preCarbs * 3.5)}g) + 120g ức gà áp chảo`,
        `Bánh mì ngũ cốc nguyên cám + 3 lòng trắng trứng + 1 lòng đỏ quả trứng`,
      ],
      scientificPurpose: 'Làm đầy kho dự trữ Glycogen trong cơ bắp, ổn định đường huyết, và cung cấp acid amin tự do trong máu để ngăn chặn dị hóa cơ bắp trong lúc tập.',
    },
    intraWorkout: {
      hydrationMl: 500 + Math.round(weightKg * 3),
      sodiumMg: 400 + Math.round(weightKg * 4),
      carbsGramsOptional: isBulk ? 25 : 0,
      notes: 'Uống từng ngụm nhỏ 150-200ml mỗi 15-20 phút. Bổ sung một nhúm nhỏ muối khoáng/điện giải nếu tập trong môi trường nóng hoặc đổ nhiều mồ hôi.',
    },
    postWorkout: {
      timingText: 'Trong vòng 30 - 120 phút sau khi kết thúc buổi tập',
      proteinGrams: postProtein,
      carbsGrams: postCarbs,
      leucineGrams: 3.2,
      recommendedFoods: [
        `1 muỗng Whey Isolate (25g protein) + ${Math.round(postCarbs * 2)}g cơm trắng + 150g cá hồi hoặc thịt bò nạc`,
        `Cơm trắng hoặc phở gà (${Math.round(postCarbs * 3.2)}g) + 150g ức gà/tôm hấp + rau củ quả`,
        `Sữa chua Hy Lạp (Greek Yogurt 200g) + 1 quả chuối chín + việt quất và các loại hạt`,
      ],
      scientificPurpose: 'Kích hoạt công tắc mTOR khởi phát Tổng hợp Protein Cơ bắp (MPS) nhờ hàm lượng Leucine cao (>= 3g), đồng thời tái nạp Glycogen nhanh chóng.',
    },
    evidenceBasedSupplements: [
      {
        name: 'Creatine Monohydrate',
        tier: 'A_Grade',
        dosage: '3 - 5g mỗi ngày (không cần phase xả tải, uống đều đặn mỗi ngày)',
        bestTiming: 'Cùng bữa ăn bất kỳ hoặc ngay sau buổi tập với carb/protein',
        provenBenefit: 'Tăng lượng phosphocreatine tế bào, tăng 5-15% sức mạnh tối đa và khả năng lặp lại hiệp nặng, kéo nước vào tế bào cơ.',
        citation: 'ISSN Position Stand on Creatine (Buford et al., JISSN 2017)',
      },
      {
        name: 'Caffeine Anhydrous / Cà phê đen',
        tier: 'A_Grade',
        dosage: '3 - 6 mg/kg thể trọng (~150 - 300mg)',
        bestTiming: '45 - 60 phút trước khi bắt đầu tập',
        provenBenefit: 'Ức chế thụ thể Adenosine, giảm cảm nhận gắng sức (RPE), tăng khả năng phát lực tối đa và sức bền yếm khí.',
        citation: 'ISSN Position Stand on Caffeine and Exercise Performance (Guest et al., JISSN 2021)',
      },
      {
        name: 'Whey Protein Isolate / Concentrate',
        tier: 'A_Grade',
        dosage: '25 - 40g mỗi lần (tương đương 1-1.5 muỗng)',
        bestTiming: 'Sau tập hoặc giữa các bữa ăn khi thiếu hụt protein thức ăn thô',
        provenBenefit: 'Cung cấp đầy đủ 9 acid amin thiết yếu (EAA) với hàm lượng Leucine tự nhiên cao nhất (11-12%), hấp thu nhanh.',
        citation: 'ISSN Position Stand: Protein and Exercise (Jäger et al., JISSN 2017)',
      },
      {
        name: 'Vitamin D3 + K2',
        tier: 'A_Grade',
        dosage: '2000 - 5000 IU Vitamin D3 + 100mcg K2 (MK-7) mỗi ngày',
        bestTiming: 'Buổi sáng cùng bữa ăn có chất béo',
        provenBenefit: 'Tối ưu hóa nồng độ Testosterone tự nhiên, tăng mật độ xương và khả năng miễn dịch, hỗ trợ chức năng co cơ.',
        citation: 'Owens et al., Sports Med 2018 (Vitamin D and the Athlete)',
      },
      {
        name: 'Omega-3 Dầu Cá (EPA & DHA)',
        tier: 'A_Grade',
        dosage: '2000 - 3000 mg tổng EPA + DHA mỗi ngày',
        bestTiming: 'Cùng bữa ăn chính',
        provenBenefit: 'Giảm viêm hệ thống, bảo vệ màng khớp và tăng độ nhạy đồng hóa của cơ bắp với protein nạp vào.',
        citation: 'Smith et al., Am J Clin Nutr (Omega-3 fatty acids augment muscle protein synthesis)',
      },
    ],
  };
}

export interface RefeedPlanResult {
  isRefeedRecommended: boolean;
  frequencyDays: number; // e.g. every 7 days or 14 days
  refeedCalories: number;
  refeedCarbsGrams: number;
  refeedProteinGrams: number;
  refeedFatsGrams: number;
  scientificMechanism: string;
  guidelines: string[];
}

export function calculateRefeedTargets(
  weightKg: number,
  tdeeValue: number,
  goal: Goal = 'cut',
  bodyFatPct = 15
): RefeedPlanResult {
  const isLean = bodyFatPct <= 12;
  const isCut = goal === 'cut';

  if (!isCut) {
    return {
      isRefeedRecommended: false,
      frequencyDays: 0,
      refeedCalories: tdeeValue,
      refeedCarbsGrams: Math.round((tdeeValue * 0.5) / 4),
      refeedProteinGrams: Math.round(weightKg * 2.0),
      refeedFatsGrams: Math.round((tdeeValue * 0.25) / 9),
      scientificMechanism: 'Bạn đang không ở trong giai đoạn thâm hụt calo (Cutting) nên không cần áp dụng Refeed chống thích nghi chuyển hóa.',
      guidelines: ['Duy trì chế độ ăn ổn định hàng ngày theo dải calo mục tiêu.'],
    };
  }

  // Refeed ở mức calo duy trì (TDEE) hoặc cao hơn nhẹ 5%
  const refeedCals = Math.round(tdeeValue);
  // Protein giữ ổn định 2.0-2.2g/kg
  const refeedProtein = Math.round(weightKg * 2.0);
  // Fat hạ thấp xuống mức tối thiểu (30-40g) để nhường chỗ cho Carb tối đa
  const refeedFats = Math.max(30, Math.round(weightKg * 0.5));
  // Carb = phần calo còn lại / 4
  const remainingCals = refeedCals - (refeedProtein * 4 + refeedFats * 9);
  const refeedCarbs = Math.max(150, Math.round(remainingCals / 4));

  // Tần suất: người càng nạc (body fat thấp) càng cần refeed thường xuyên hơn
  const frequency = isLean ? 5 : bodyFatPct <= 16 ? 7 : 12;

  return {
    isRefeedRecommended: true,
    frequencyDays: frequency,
    refeedCalories: refeedCals,
    refeedCarbsGrams: refeedCarbs,
    refeedProteinGrams: refeedProtein,
    refeedFatsGrams: refeedFats,
    scientificMechanism: 'Tăng đột biến lượng carbohydrate nạp vào trong 24-48h giúp kích hoạt lại nồng độ Leptin huyết thanh (hormone báo no & điều hòa chuyển hóa), nạp đầy Glycogen cơ bắp bị cạn kiệt, và giảm nồng độ Cortisol do thâm hụt calo kéo dài sinh ra (Theo nghiên cứu thích nghi chuyển hóa Trexler et al. & Campbell et al.).',
    guidelines: [
      `Áp dụng 1 ngày Refeed mỗi ${frequency} ngày thâm hụt calo.`,
      `Tập trung 70-80% lượng Carb từ thực phẩm tinh bột sạch (cơm trắng, khoai tây, mì sợi, yến mạch, hoa quả).`,
      `Giữ lượng chất béo ở mức rất thấp (${refeedFats}g) để hạn chế tích lũy mỡ thừa khi nạp lượng carb lớn.`,
      `Đừng lo lắng nếu cân nặng hôm sau tăng nhẹ 0.5-1.5kg: đây hoàn toàn là nước và glycogen được giữ trong sợi cơ, không phải mỡ!`,
    ],
  };
}

// ============================================================================
// PHASE 1: CRONOMETER ENERGY BALANCE, TRACKED 10D TREND + FIX NEXT & CTG 3-TIER TDEE
// ============================================================================

export interface DailyEnergyBalance {
  date: string;
  bmrKcal: number;
  baselineActivityKcal: number;
  stepsBurnKcal: number;
  exerciseBurnKcal: number;
  tefKcal: number;
  totalBurnedKcal: number;
  consumedKcal: number;
  netKcal: number;
  targetKcal: number;
  remainingBudgetKcal: number;
  goalStatus: 'on_track' | 'under_eating' | 'over_target';
}

/**
 * Cronometer-style Dynamic Daily Energy Balance combining Katch-McArdle BMR,
 * baseline NEAT, logged steps, gym & sport expenditure, and 10% TEF.
 */
export function calculateDailyEnergyBalance(params: {
  date: string;
  weightKg: number;
  bodyFatPct?: number;
  meals: MealLog[];
  workoutSessions?: WorkoutSession[];
  sportSessions?: SportSession[];
  healthLogs?: HealthDayLog[];
  targetKcal?: number;
}): DailyEnergyBalance {
  const {
    date,
    weightKg,
    bodyFatPct = 15,
    meals = [],
    workoutSessions = [],
    sportSessions = [],
    healthLogs = [],
    targetKcal = 0,
  } = params;

  const safeWeight = Math.max(30, weightKg || 65);
  const lbm = leanMassKg(safeWeight, bodyFatPct);
  const bmrKcal = Math.round(370 + 21.6 * lbm);
  const baselineActivityKcal = Math.round(bmrKcal * 0.2);

  const dayLog = healthLogs.find((l) => l.date === date);
  const steps = Math.max(0, dayLog?.steps || 0);
  const stepsBurnKcal = Math.round(steps * 0.04 * (safeWeight / 70));

  const dayWorkoutsBurn = workoutSessions
    .filter((w) => w.date === date)
    .reduce((sum, w) => sum + gymCalories(w.sets, safeWeight), 0);
  const daySportsBurn = sportSessions
    .filter((s) => s.date === date)
    .reduce((sum, s) => sum + sportCalories(s, safeWeight), 0);
  const exerciseBurnKcal = Math.round(dayWorkoutsBurn + daySportsBurn);

  const consumedKcal = Math.round(
    meals
      .filter((m) => m.date === date)
      .reduce((sum, m) => sum + (m.items || []).reduce((s, it) => s + (it.kcal || 0), 0), 0)
  );
  const tefKcal = Math.round(consumedKcal * 0.1);

  const totalBurnedKcal =
    bmrKcal + baselineActivityKcal + stepsBurnKcal + exerciseBurnKcal + tefKcal;
  const netKcal = consumedKcal - totalBurnedKcal;
  const effectiveTarget = targetKcal > 0 ? Math.round(targetKcal) : totalBurnedKcal;
  const remainingBudgetKcal = effectiveTarget - consumedKcal;

  let goalStatus: DailyEnergyBalance['goalStatus'] = 'on_track';
  if (consumedKcal > effectiveTarget * 1.1) {
    goalStatus = 'over_target';
  } else if (consumedKcal > 0 && consumedKcal < bmrKcal * 0.85) {
    goalStatus = 'under_eating';
  }

  return {
    date,
    bmrKcal,
    baselineActivityKcal,
    stepsBurnKcal,
    exerciseBurnKcal,
    tefKcal,
    totalBurnedKcal,
    consumedKcal,
    netKcal,
    targetKcal: effectiveTarget,
    remainingBudgetKcal,
    goalStatus,
  };
}

export interface WeightWindowStats {
  currentRawKg: number;
  currentEmaKg: number;
  tenDayHighKg: number;
  tenDayLowKg: number;
  sevenDayAvgKg: number;
  weeklyDeltaKg: number;
  sampleCount10d: number;
}

/**
 * Computes Tracked.gg-style 10-day bodyweight High/Low band and 7-day rolling mean alongside EMA.
 */
export function calculateWeightWindowStats(
  bodyPoints: BodyPoint[] = [],
  healthLogs: HealthDayLog[] = [],
  fallbackWeightKg = 68,
  referenceDateStr?: string
): WeightWindowStats {
  const byDate = new Map<string, number>();
  for (const log of healthLogs) {
    if (log.weightKg && log.weightKg > 20) {
      byDate.set(log.date, log.weightKg);
    }
  }
  for (const pt of bodyPoints) {
    if (pt.weightKg && pt.weightKg > 20) {
      byDate.set(pt.date, pt.weightKg);
    }
  }

  const mergedPoints: BodyPoint[] = Array.from(byDate.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, weightKg], idx) => ({
      id: `merged-wt-${idx}`,
      date,
      weightKg,
      bodyFatPct: 15,
      createdAt: idx,
    }));

  if (mergedPoints.length === 0) {
    return {
      currentRawKg: fallbackWeightKg,
      currentEmaKg: fallbackWeightKg,
      tenDayHighKg: fallbackWeightKg,
      tenDayLowKg: fallbackWeightKg,
      sevenDayAvgKg: fallbackWeightKg,
      weeklyDeltaKg: 0,
      sampleCount10d: 0,
    };
  }

  const trendRes = calculateTrendWeights(mergedPoints);
  const refDate = referenceDateStr || mergedPoints[mergedPoints.length - 1].date;
  const refTime = new Date(refDate + 'T00:00:00').getTime();
  const tenDaysAgoTime = refTime - 9 * 86400 * 1000;
  const sevenDaysAgoTime = refTime - 6 * 86400 * 1000;

  const last10 = mergedPoints.filter((p) => {
    const t = new Date(p.date + 'T00:00:00').getTime();
    return t >= tenDaysAgoTime && t <= refTime;
  });
  const pool10 = last10.length > 0 ? last10 : mergedPoints.slice(-10);
  const weights10 = pool10.map((p) => p.weightKg);

  const last7 = mergedPoints.filter((p) => {
    const t = new Date(p.date + 'T00:00:00').getTime();
    return t >= sevenDaysAgoTime && t <= refTime;
  });
  const pool7 = last7.length > 0 ? last7 : mergedPoints.slice(-7);
  const sevenDayAvgKg =
    Math.round((pool7.reduce((s, p) => s + p.weightKg, 0) / pool7.length) * 100) / 100;

  return {
    currentRawKg: trendRes.currentRaw,
    currentEmaKg: trendRes.currentTrend,
    tenDayHighKg: Math.max(...weights10),
    tenDayLowKg: Math.min(...weights10),
    sevenDayAvgKg,
    weeklyDeltaKg: trendRes.weeklyRateKg,
    sampleCount10d: last10.length,
  };
}

export interface ThreeTierTdeeResult {
  bmrKcal: number;
  roadmapTdee: number;
  checkinActivityTdee: number;
  inferredTdee: number;
  inferredWithinBounds: boolean;
  lowerBoundKcal: number;
  upperBoundKcal: number;
  checkinMinusRoadmapKcal: number;
  inferredMinusCheckinKcal: number;
  recommendedTargetKcal: number;
  rawTargetBeforeBmrFloor: number;
  bmrFloorApplied: boolean;
  loggedDaysCount: number;
  confidencePct: number;
}

/**
 * CTG 3-Tier TDEE Triangle:
 * 1) Roadmap TDEE (declared profile/phase baseline)
 * 2) Check-in Activity TDEE (BMR + logged steps + gym/sport + TEF)
 * 3) Back-solved Inferred TDEE from EMA weight change vs intake, clamped within 0.5–4.0 × BMR,
 *    with automatic BMR safety floor for recommended target calories.
 */
export function calculateThreeTierTdee(params: {
  profile: CtgProfile;
  weightKg: number;
  bodyFatPct?: number;
  goal: Goal;
  meals: MealLog[];
  bodyPoints: BodyPoint[];
  workoutSessions?: WorkoutSession[];
  sportSessions?: SportSession[];
  healthLogs?: HealthDayLog[];
  ctgPhaseTargetKcal?: number;
}): ThreeTierTdeeResult {
  const {
    profile,
    weightKg,
    bodyFatPct = profile.targetBodyFatPct || 15,
    goal,
    meals = [],
    bodyPoints = [],
    workoutSessions = [],
    sportSessions = [],
    healthLogs = [],
    ctgPhaseTargetKcal,
  } = params;

  const safeWeight = Math.max(30, weightKg || profile.targetWeightKg || 65);
  const lbm = leanMassKg(safeWeight, bodyFatPct);
  const bmrKcal = Math.round(370 + 21.6 * lbm);
  const lowerBoundKcal = Math.round(bmrKcal * 0.5);
  const upperBoundKcal = Math.round(bmrKcal * 4.0);

  const staticProfileTdee = tdee(profile, safeWeight);
  const roadmapTdee =
    ctgPhaseTargetKcal && ctgPhaseTargetKcal > 0
      ? goal === 'bulk'
        ? Math.round(ctgPhaseTargetKcal / 1.1)
        : goal === 'cut'
        ? Math.round(ctgPhaseTargetKcal / 0.85)
        : Math.round(ctgPhaseTargetKcal)
      : staticProfileTdee;

  // Compute check-in activity TDEE across recent active/logged dates (up to last 14 days)
  const activeDates = new Set<string>();
  for (const l of healthLogs) {
    if ((l.steps || 0) > 0 || (l.caloriesBurned || 0) > 0) activeDates.add(l.date);
  }
  for (const w of workoutSessions) activeDates.add(w.date);
  for (const s of sportSessions) activeDates.add(s.date);

  const sortedActiveDates = Array.from(activeDates).sort().slice(-14);
  let checkinActivityTdee = staticProfileTdee;
  if (sortedActiveDates.length > 0) {
    const burns = sortedActiveDates.map((d) =>
      calculateDailyEnergyBalance({
        date: d,
        weightKg: safeWeight,
        bodyFatPct,
        meals,
        workoutSessions,
        sportSessions,
        healthLogs,
      }).totalBurnedKcal
    );
    checkinActivityTdee = Math.round(burns.reduce((a, b) => a + b, 0) / burns.length);
  }

  const adaptive = calculateAdaptiveTDEE(
    meals,
    bodyPoints,
    staticProfileTdee,
    goal,
    ctgPhaseTargetKcal
  );

  const rawInferred = adaptive.adaptiveTdee;
  const inferredWithinBounds = rawInferred >= lowerBoundKcal && rawInferred <= upperBoundKcal;
  const inferredTdee = Math.max(lowerBoundKcal, Math.min(upperBoundKcal, rawInferred));

  const referenceMaintenance =
    adaptive.loggedDaysCount >= 4 ? inferredTdee : checkinActivityTdee;

  const rawTargetBeforeBmrFloor =
    goal === 'bulk'
      ? Math.round(referenceMaintenance * 1.1)
      : goal === 'cut'
      ? Math.round(referenceMaintenance * 0.85)
      : Math.round(referenceMaintenance);

  const bmrFloorApplied = rawTargetBeforeBmrFloor < bmrKcal;
  const recommendedTargetKcal = bmrFloorApplied ? bmrKcal : rawTargetBeforeBmrFloor;

  return {
    bmrKcal,
    roadmapTdee,
    checkinActivityTdee,
    inferredTdee,
    inferredWithinBounds,
    lowerBoundKcal,
    upperBoundKcal,
    checkinMinusRoadmapKcal: checkinActivityTdee - roadmapTdee,
    inferredMinusCheckinKcal: inferredTdee - checkinActivityTdee,
    recommendedTargetKcal,
    rawTargetBeforeBmrFloor,
    bmrFloorApplied,
    loggedDaysCount: adaptive.loggedDaysCount,
    confidencePct: adaptive.confidenceScore,
  };
}

export interface HealthFixNextAction {
  id: string;
  severity: 'high' | 'medium' | 'low';
  title: string;
  detail: string;
  ctaLabel: string;
  targetTab: 'nutrition' | 'training' | 'inbody' | 'roadmap' | 'profile';
}

/**
 * Generates Tracked.gg-style "Fix Next" prioritized actions from nutrition gaps,
 * under-MEV muscle volume, calendar workout conflicts, and stale body check-ins.
 */
export function generateHealthFixNextActions(params: {
  todayStr: string;
  dayMeals: MealLog[];
  targetProteinG: number;
  targetKcal: number;
  plannedSessions: PlannedSession[];
  customExercises?: Exercise[];
  bodyPoints: BodyPoint[];
  calendarEvents?: CalendarEvent[];
  awayMode?: AwayBreakPeriod;
}): HealthFixNextAction[] {
  const {
    todayStr,
    dayMeals = [],
    targetProteinG,
    targetKcal,
    plannedSessions = [],
    customExercises = [],
    bodyPoints = [],
    calendarEvents = [],
    awayMode,
  } = params;

  const actions: HealthFixNextAction[] = [];
  const isAwayToday = isDateInAwayPeriod(todayStr, awayMode);

  if (isAwayToday && awayMode) {
    actions.push({
      id: 'fix-away-mode-active',
      severity: 'low',
      title: `Away Mode đang bật (đến ${awayMode.endDate})`,
      detail: `${awayMode.reason ? `Lý do: ${awayMode.reason}. ` : ''}Hệ thống tạm ngưng nhắc thiếu buổi tập & bảo toàn chuỗi kỷ luật của bạn.`,
      ctaLabel: 'Quản lý nghỉ phép',
      targetTab: 'profile',
    });
  }

  // 1. Check calendar workout conflicts in upcoming 7 days (suppressed while Away Mode active)
  const todayTime = new Date(todayStr + 'T00:00:00').getTime();
  const nextWeekTime = todayTime + 7 * 86400 * 1000;
  const upcomingWorkouts = isAwayToday
    ? []
    : calendarEvents.filter((ev) => {
        if (!isWorkoutCalendarEvent(ev) || ev.allDay) return false;
        const t = new Date(ev.startDate + 'T00:00:00').getTime();
        return t >= todayTime && t <= nextWeekTime;
      });

  const conflictedWorkouts = upcomingWorkouts.filter((wo) => {
    const conflicts = findConflictingEvents(wo, calendarEvents).filter(
      (c) => !isWorkoutCalendarEvent(c)
    );
    return conflicts.length > 0;
  });

  if (conflictedWorkouts.length > 0) {
    const firstWo = conflictedWorkouts[0];
    const firstConflict = findConflictingEvents(firstWo, calendarEvents).find(
      (c) => !isWorkoutCalendarEvent(c)
    );
    actions.push({
      id: 'fix-workout-conflict',
      severity: 'high',
      title: `${conflictedWorkouts.length} buổi tập sắp tới đang trùng lịch`,
      detail: `Ví dụ: "${firstWo.title}" (${firstWo.startDate} ${firstWo.startTime}) đè với "${firstConflict?.title || 'sự kiện khác'}".`,
      ctaLabel: 'Đồng bộ né trùng',
      targetTab: 'training',
    });
  }

  // 2. Check under-MEV muscles in split
  if (plannedSessions.length > 0) {
    const splitQuality = evaluateSplitScientificQuality(plannedSessions, customExercises);
    const belowMev = splitQuality.items.filter((it) => it.landmarkEvaluation === 'below_mev');
    if (belowMev.length > 0) {
      actions.push({
        id: 'fix-below-mev',
        severity: 'medium',
        title: `${belowMev.length} nhóm cơ đang dưới ngưỡng kích thích tối thiểu (MEV)`,
        detail: `${belowMev.map((m) => `${m.muscleLabel} (${m.weeklySets} sets)`).join(', ')}. Nên thêm 2-4 hiệp/tuần.`,
        ctaLabel: 'Tối ưu giáo án',
        targetTab: 'training',
      });
    }
  }

  // 3. Protein / Calorie check for today
  const totals = dayMeals.reduce(
    (acc, m) => {
      for (const it of m.items || []) {
        acc.kcal += it.kcal || 0;
        acc.protein += it.protein || 0;
      }
      return acc;
    },
    { kcal: 0, protein: 0 }
  );

  if (targetProteinG > 0 && totals.protein < targetProteinG * 0.6) {
    const missingP = Math.round(targetProteinG - totals.protein);
    actions.push({
      id: 'fix-protein-gap',
      severity: totals.kcal > 0 ? 'medium' : 'low',
      title: `Còn thiếu ${missingP}g Protein cho hôm nay`,
      detail: `Đã nạp ${Math.round(totals.protein)}/${Math.round(targetProteinG)}g đạm (${Math.round(totals.kcal)}/${Math.round(targetKcal)} kcal).`,
      ctaLabel: 'Gợi ý món giàu đạm',
      targetTab: 'nutrition',
    });
  } else if (targetKcal > 0 && totals.kcal > targetKcal * 1.15) {
    actions.push({
      id: 'fix-kcal-over',
      severity: 'medium',
      title: `Calo nạp vượt +${Math.round(totals.kcal - targetKcal)} kcal mục tiêu`,
      detail: 'Cân nhắc đi bộ thêm 3.000 bước hoặc giảm nhẹ tinh bột vào ngày mai.',
      ctaLabel: 'Xem nhật ký ăn',
      targetTab: 'nutrition',
    });
  }

  // 4. Stale body check-in (> 7 days)
  const sortedPoints = [...bodyPoints].sort((a, b) => a.date.localeCompare(b.date));
  const latestBp = sortedPoints[sortedPoints.length - 1];
  const daysSinceCheckin = latestBp
    ? Math.floor((todayTime - new Date(latestBp.date + 'T00:00:00').getTime()) / 86400000)
    : 999;

  if (!isAwayToday && (!latestBp || daysSinceCheckin > 7)) {
    actions.push({
      id: 'fix-stale-checkin',
      severity: daysSinceCheckin > 14 ? 'medium' : 'low',
      title: latestBp
        ? `Đã ${daysSinceCheckin} ngày chưa cập nhật số đo cơ thể`
        : 'Chưa có số đo cân nặng / InBody nào',
      detail: 'Ghi cân nặng định kỳ giúp hệ thống tính TDEE suy ngược chính xác hơn.',
      ctaLabel: 'Check-in ngay',
      targetTab: 'inbody',
    });
  }

  return actions.slice(0, 4);
}

// ============================================================================
// PHASE 2: CRONOMETER NUTRIENT ORACLE, UPPER LIMITS, RECIPE BUILDER & CTG 90-110% ADHERENCE
// ============================================================================

export type OracleNutrientKey =
  | 'potassium'
  | 'magnesium'
  | 'calcium'
  | 'zinc'
  | 'iron'
  | 'vitaminD'
  | 'vitaminC'
  | 'vitaminB12'
  | 'omega3'
  | 'fiber'
  | 'protein';

export interface EstimatedFoodMicros {
  potassium: number;
  magnesium: number;
  calcium: number;
  zinc: number;
  iron: number;
  vitaminD: number;
  vitaminC: number;
  vitaminB12: number;
  omega3: number;
  fiber: number;
  sodium: number;
  sugar: number;
}

/**
 * Shared micronutrient estimator for logged FoodItems & catalog items so both
 * Cronometer scoring and the Nutrient Oracle share identical food profiles.
 */
export function estimateItemMicronutrients(it: {
  name?: string;
  amount?: number;
  protein?: number;
  carbs?: number;
  potassium?: number;
  magnesium?: number;
  calcium?: number;
  zinc?: number;
  iron?: number;
  vitaminD?: number;
  vitaminC?: number;
  vitaminB12?: number;
  omega3?: number;
  fiber?: number;
  sodium?: number;
  sugar?: number;
}): EstimatedFoodMicros {
  const name = (it.name || '').toLowerCase();
  const amountRatio = Math.max(0.5, (it.amount || 100) / 100);
  const prot = it.protein || 0;
  const carb = it.carbs || 0;

  let potassium = it.potassium ?? 0;
  if (it.potassium === undefined) {
    if (name.includes('chuối')) potassium += Math.round(360 * amountRatio);
    else if (name.includes('khoai')) potassium += Math.round(450 * amountRatio);
    else if (name.includes('bơ')) potassium += Math.round(420 * amountRatio);
    else if (name.includes('cá hồi')) potassium += Math.round(380 * amountRatio);
    else if (name.includes('bò') || name.includes('gà')) potassium += Math.round(300 * amountRatio);
    else if (name.includes('rau') || name.includes('canh')) potassium += Math.round(250 * amountRatio);
  }

  let magnesium = it.magnesium ?? 0;
  if (it.magnesium === undefined) {
    if (name.includes('yến mạch') || name.includes('hạt')) magnesium += Math.round(140 * amountRatio);
    else if (name.includes('gạo lứt') || name.includes('chuối')) magnesium += Math.round(35 * amountRatio);
    else if (name.includes('rau')) magnesium += Math.round(40 * amountRatio);
    else if (prot > 20) magnesium += Math.round(25 * amountRatio);
  }

  let calcium = it.calcium ?? 0;
  if (it.calcium === undefined) {
    if (name.includes('sữa') || name.includes('whey') || name.includes('chua')) calcium += Math.round(220 * amountRatio);
    else if (name.includes('đậu phụ') || name.includes('đậu hũ') || name.includes('phô mai')) calcium += Math.round(180 * amountRatio);
    else if (name.includes('rau')) calcium += Math.round(50 * amountRatio);
  }

  let zinc = it.zinc ?? 0;
  if (it.zinc === undefined) {
    if (name.includes('bò') || name.includes('hàu') || name.includes('thịt đỏ')) zinc += Math.round(5.5 * amountRatio * 10) / 10;
    else if (name.includes('gà') || name.includes('trứng')) zinc += Math.round(2.0 * amountRatio * 10) / 10;
    else if (prot > 15) zinc += Math.round(1.2 * amountRatio * 10) / 10;
  }

  let iron = it.iron ?? 0;
  if (it.iron === undefined) {
    if (name.includes('bò') || name.includes('gan') || name.includes('tiết')) iron += Math.round(4.0 * amountRatio * 10) / 10;
    else if (name.includes('trứng') || name.includes('rau')) iron += Math.round(1.8 * amountRatio * 10) / 10;
    else if (prot > 15) iron += Math.round(1.2 * amountRatio * 10) / 10;
  }

  let vitaminD = it.vitaminD ?? 0;
  if (it.vitaminD === undefined) {
    if (name.includes('cá hồi') || name.includes('hồi')) vitaminD += Math.round(400 * amountRatio);
    else if (name.includes('trứng')) vitaminD += Math.round(45 * amountRatio);
    else if (name.includes('sữa')) vitaminD += Math.round(80 * amountRatio);
  }

  let vitaminC = it.vitaminC ?? 0;
  if (it.vitaminC === undefined) {
    if (name.includes('cam') || name.includes('ổi') || name.includes('bưởi') || name.includes('chanh')) vitaminC += Math.round(60 * amountRatio);
    else if (name.includes('rau') || name.includes('cà chua') || name.includes('ớt')) vitaminC += Math.round(25 * amountRatio);
    else if (name.includes('chuối') || name.includes('táo') || name.includes('khoai')) vitaminC += Math.round(12 * amountRatio);
  }

  let vitaminB12 = it.vitaminB12 ?? 0;
  if (it.vitaminB12 === undefined) {
    if (name.includes('cá hồi') || name.includes('bò') || name.includes('thịt')) vitaminB12 += Math.round(2.1 * amountRatio * 10) / 10;
    else if (name.includes('trứng') || name.includes('sữa')) vitaminB12 += Math.round(0.8 * amountRatio * 10) / 10;
    else if (prot > 20) vitaminB12 += Math.round(0.6 * amountRatio * 10) / 10;
  }

  let omega3 = it.omega3 ?? 0;
  if (it.omega3 === undefined) {
    if (name.includes('cá hồi') || name.includes('cá ngừ') || name.includes('cá thu')) omega3 += Math.round(1.8 * amountRatio * 10) / 10;
    else if (name.includes('hạt chia') || name.includes('óc chó')) omega3 += Math.round(1.2 * amountRatio * 10) / 10;
    else if (name.includes('trứng')) omega3 += 0.15;
  }

  let fiber = it.fiber ?? 0;
  if (it.fiber === undefined) {
    if (name.includes('rau') || name.includes('yến mạch') || name.includes('hạt') || name.includes('gạo lứt')) fiber += Math.round(4.5 * amountRatio * 10) / 10;
    else if (name.includes('khoai') || name.includes('chuối') || name.includes('ổi') || name.includes('bơ')) fiber += Math.round(3.0 * amountRatio * 10) / 10;
    else if (carb > 20) fiber += 1.5;
  }

  let sodium = it.sodium ?? 0;
  if (it.sodium === undefined) {
    if (name.includes('phở') || name.includes('bún') || name.includes('mì')) sodium += 850;
    else if (name.includes('cơm tấm') || name.includes('nước mắm') || name.includes('kho')) sodium += 620;
    else if (name.includes('bánh mì') || name.includes('xúc xích')) sodium += 540;
    else sodium += 120;
  }

  let sugar = it.sugar ?? 0;
  if (it.sugar === undefined) {
    if (name.includes('trà sữa') || name.includes('chè') || name.includes('nước ngọt')) sugar += 28;
    else if (name.includes('chuối') || name.includes('cam') || name.includes('táo') || name.includes('sữa')) sugar += 9;
    else if (carb > 30) sugar += 4;
  }

  return {
    potassium,
    magnesium,
    calcium,
    zinc,
    iron,
    vitaminD,
    vitaminC,
    vitaminB12,
    omega3,
    fiber,
    sodium,
    sugar,
  };
}

export interface NutrientOracleSuggestion {
  food: CatalogFoodItem;
  nutrientKey: OracleNutrientKey;
  estimatedAmount: number;
  unit: string;
  pctOfDailyTarget: number;
  densityPer100Kcal: number;
  fitsRemainingBudget: boolean;
}

const ORACLE_TARGETS: Record<OracleNutrientKey, { target: number; unit: string; labelVi: string }> = {
  potassium: { target: 3400, unit: 'mg', labelVi: 'Kali (Potassium)' },
  magnesium: { target: 400, unit: 'mg', labelVi: 'Magie (Magnesium)' },
  calcium: { target: 1000, unit: 'mg', labelVi: 'Canxi (Calcium)' },
  zinc: { target: 11, unit: 'mg', labelVi: 'Kẽm (Zinc)' },
  iron: { target: 14, unit: 'mg', labelVi: 'Sắt (Iron)' },
  vitaminD: { target: 800, unit: 'IU', labelVi: 'Vitamin D' },
  vitaminC: { target: 90, unit: 'mg', labelVi: 'Vitamin C' },
  vitaminB12: { target: 2.4, unit: 'µg', labelVi: 'Vitamin B12' },
  omega3: { target: 2.0, unit: 'g', labelVi: 'Omega-3' },
  fiber: { target: 28, unit: 'g', labelVi: 'Chất xơ (Fiber)' },
  protein: { target: 140, unit: 'g', labelVi: 'Chất đạm (Protein)' },
};

export function getOracleNutrientMeta(key: OracleNutrientKey) {
  return ORACLE_TARGETS[key];
}

/**
 * Cronometer Nutrient Oracle (100% deterministic over VIETNAMESE_FOOD_CATALOG):
 * Ranks foods by highest density of the selected deficient micronutrient per 100 kcal
 * while flagging whether adding 1 serving stays inside remaining daily calories.
 */
export function recommendFoodsForNutrient(
  nutrientKey: OracleNutrientKey,
  remainingKcal = 9999,
  limit = 5
): NutrientOracleSuggestion[] {
  const meta = ORACLE_TARGETS[nutrientKey];
  const results: NutrientOracleSuggestion[] = [];

  for (const food of VIETNAMESE_FOOD_CATALOG) {
    let val = 0;
    if (nutrientKey === 'protein') {
      val = food.protein;
    } else {
      const est = estimateItemMicronutrients({
        name: food.name,
        amount: food.servingGramsOrMl,
        protein: food.protein,
        carbs: food.carbs,
      });
      val = est[nutrientKey] || 0;
    }

    if (val <= 0) continue;
    const kcal = Math.max(40, food.kcalPerServing);
    const densityPer100Kcal = Math.round(((val / kcal) * 100) * 100) / 100;
    const pctOfDailyTarget = Math.min(200, Math.round((val / meta.target) * 100));
    const fitsRemainingBudget = food.kcalPerServing <= Math.max(150, remainingKcal + 80);

    results.push({
      food,
      nutrientKey,
      estimatedAmount: Math.round(val * 10) / 10,
      unit: meta.unit,
      pctOfDailyTarget,
      densityPer100Kcal,
      fitsRemainingBudget,
    });
  }

  return results
    .sort((a, b) => {
      if (a.fitsRemainingBudget !== b.fitsRemainingBudget) {
        return a.fitsRemainingBudget ? -1 : 1;
      }
      return b.densityPer100Kcal - a.densityPer100Kcal;
    })
    .slice(0, Math.max(1, limit));
}

export interface NutrientUpperLimitAlert {
  nutrient: string;
  current: number;
  upperLimit: number;
  unit: string;
  note: string;
}

/**
 * Flags daily intakes exceeding evidence-based Tolerable Upper Intake Levels (UL).
 */
export function evaluateMicronutrientUpperLimits(
  dayMeals: MealLog[] = [],
  cronoScores?: CronometerScores
): NutrientUpperLimitAlert[] {
  let sodiumMg = 0;
  let sugarG = 0;
  for (const m of dayMeals) {
    for (const it of m.items || []) {
      const est = estimateItemMicronutrients(it);
      sodiumMg += est.sodium;
      sugarG += est.sugar;
    }
  }

  const scores = cronoScores || calculateCronometerNutrientScores(dayMeals, 0, 140);
  const alerts: NutrientUpperLimitAlert[] = [];

  if (sodiumMg > 2300) {
    alerts.push({
      nutrient: 'Natri (Sodium)',
      current: Math.round(sodiumMg),
      upperLimit: 2300,
      unit: 'mg',
      note: 'Vượt mốc WHO 2.300 mg/ngày — dễ gây giữ nước tạm thời và tăng cân ảo sáng mai.',
    });
  }
  if (sugarG > 50) {
    alerts.push({
      nutrient: 'Đường đơn (Sugar)',
      current: Math.round(sugarG),
      upperLimit: 50,
      unit: 'g',
      note: 'Cao hơn ngưỡng khuyến nghị 50g/ngày, dễ gây dao động đường huyết.',
    });
  }
  if (scores.ironMg > 45) {
    alerts.push({
      nutrient: 'Sắt (Iron)',
      current: Math.round(scores.ironMg * 10) / 10,
      upperLimit: 45,
      unit: 'mg',
      note: 'Vượt ngưỡng an toàn tối đa UL 45 mg/ngày.',
    });
  }
  if (scores.zincMg > 40) {
    alerts.push({
      nutrient: 'Kẽm (Zinc)',
      current: Math.round(scores.zincMg * 10) / 10,
      upperLimit: 40,
      unit: 'mg',
      note: 'Vượt ngưỡng tối đa UL 40 mg/ngày, có thể cản trở hấp thu Đồng.',
    });
  }
  if (scores.vitaminDIu > 4000) {
    alerts.push({
      nutrient: 'Vitamin D',
      current: Math.round(scores.vitaminDIu),
      upperLimit: 4000,
      unit: 'IU',
      note: 'Vượt ngưỡng an toàn hàng ngày 4.000 IU.',
    });
  }

  return alerts;
}

/**
 * Computes 1-serving FoodItem payload for a CustomRecipe divided by `servings`.
 */
export function calculateRecipePerServing(recipe: Pick<CustomRecipe, 'name' | 'servings' | 'items'>): {
  totalKcal: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  perServingItem: FoodItem;
} {
  const safeServings = Math.max(1, Math.round(recipe.servings || 1));
  let kcal = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  let grams = 0;
  let fiber = 0;
  let potassium = 0;
  let magnesium = 0;
  let calcium = 0;
  let zinc = 0;
  let iron = 0;
  let vitaminD = 0;
  let vitaminC = 0;
  let vitaminB12 = 0;
  let omega3 = 0;

  for (const it of recipe.items || []) {
    kcal += it.kcal || 0;
    protein += it.protein || 0;
    carbs += it.carbs || 0;
    fat += it.fat || 0;
    grams += it.amount || 100;
    const est = estimateItemMicronutrients(it);
    fiber += est.fiber;
    potassium += est.potassium;
    magnesium += est.magnesium;
    calcium += est.calcium;
    zinc += est.zinc;
    iron += est.iron;
    vitaminD += est.vitaminD;
    vitaminC += est.vitaminC;
    vitaminB12 += est.vitaminB12;
    omega3 += est.omega3;
  }

  return {
    totalKcal: Math.round(kcal),
    totalProtein: Math.round(protein * 10) / 10,
    totalCarbs: Math.round(carbs * 10) / 10,
    totalFat: Math.round(fat * 10) / 10,
    perServingItem: {
      name: `${recipe.name} (1/${safeServings} phần)`,
      amount: Math.max(50, Math.round(grams / safeServings)),
      unit: 'g',
      kcal: Math.round(kcal / safeServings),
      protein: Math.round((protein / safeServings) * 10) / 10,
      carbs: Math.round((carbs / safeServings) * 10) / 10,
      fat: Math.round((fat / safeServings) * 10) / 10,
      fiber: Math.round((fiber / safeServings) * 10) / 10,
      potassium: Math.round(potassium / safeServings),
      magnesium: Math.round(magnesium / safeServings),
      calcium: Math.round(calcium / safeServings),
      zinc: Math.round((zinc / safeServings) * 10) / 10,
      iron: Math.round((iron / safeServings) * 10) / 10,
      vitaminD: Math.round(vitaminD / safeServings),
      vitaminC: Math.round(vitaminC / safeServings),
      vitaminB12: Math.round((vitaminB12 / safeServings) * 10) / 10,
      omega3: Math.round((omega3 / safeServings) * 100) / 100,
    },
  };
}

export interface MacroAdherenceDayItem {
  date: string;
  actualKcal: number;
  actualProtein: number;
  historicalTargetKcal: number;
  historicalTargetProtein: number;
  hasLockedSnapshot: boolean;
  status: 'in_range' | 'above' | 'below';
  proteinMet: boolean;
}

export interface MacroAdherenceReport {
  windowDays: number;
  loggedDays: number;
  inRangeDays: number; // 90% - 110% of historical/effective target kcal
  aboveRangeDays: number; // > 110%
  belowRangeDays: number; // < 90%
  proteinMetDays: number; // >= 90% protein target
  adherencePct: number;
  proteinAdherencePct: number;
  avgDeltaVsHistoricalKcal: number;
  avgDeltaVsCurrentKcal: number;
  dailyBreakdown: MacroAdherenceDayItem[];
}

/**
 * Computes CTG-grade 14-day adherence against locked historical DailyTargetSnapshots
 * ("Các ngày đã chốt mục tiêu được giữ nguyên") vs current targets.
 */
export function calculateMacroAdherenceReport(params: {
  meals: MealLog[];
  currentTargets: { kcal: number; protein: number };
  targetSnapshots?: Record<string, DailyTargetSnapshot>;
  referenceDateStr?: string;
  windowDays?: number;
}): MacroAdherenceReport {
  const {
    meals = [],
    currentTargets,
    targetSnapshots = {},
    referenceDateStr = todayString(),
    windowDays = 14,
  } = params;

  const refDate = new Date(referenceDateStr + 'T00:00:00');
  const startDate = new Date(refDate.getTime() - (Math.max(1, windowDays) - 1) * 86400 * 1000);
  const startStr = formatDateString(startDate);

  const byDate = new Map<string, { kcal: number; protein: number }>();
  for (const m of meals) {
    if (m.date < startStr || m.date > referenceDateStr) continue;
    const prev = byDate.get(m.date) || { kcal: 0, protein: 0 };
    for (const it of m.items || []) {
      prev.kcal += it.kcal || 0;
      prev.protein += it.protein || 0;
    }
    byDate.set(m.date, prev);
  }

  const dailyBreakdown: MacroAdherenceDayItem[] = [];
  let inRangeDays = 0;
  let aboveRangeDays = 0;
  let belowRangeDays = 0;
  let proteinMetDays = 0;
  let sumDeltaHistorical = 0;
  let sumDeltaCurrent = 0;

  const sortedDates = Array.from(byDate.keys()).sort();
  for (const date of sortedDates) {
    const totals = byDate.get(date)!;
    if (totals.kcal <= 0) continue;

    const snap = targetSnapshots[date];
    const histKcal = Math.max(1, snap?.kcal ?? currentTargets.kcal);
    const histProtein = Math.max(1, snap?.protein ?? currentTargets.protein);
    const ratio = totals.kcal / histKcal;

    let status: MacroAdherenceDayItem['status'] = 'in_range';
    if (ratio > 1.1) {
      status = 'above';
      aboveRangeDays++;
    } else if (ratio < 0.9) {
      status = 'below';
      belowRangeDays++;
    } else {
      inRangeDays++;
    }

    const proteinMet = totals.protein >= histProtein * 0.9;
    if (proteinMet) proteinMetDays++;

    sumDeltaHistorical += totals.kcal - histKcal;
    sumDeltaCurrent += totals.kcal - Math.max(1, currentTargets.kcal);

    dailyBreakdown.push({
      date,
      actualKcal: Math.round(totals.kcal),
      actualProtein: Math.round(totals.protein),
      historicalTargetKcal: Math.round(histKcal),
      historicalTargetProtein: Math.round(histProtein),
      hasLockedSnapshot: Boolean(snap),
      status,
      proteinMet,
    });
  }

  const loggedDays = dailyBreakdown.length;
  return {
    loggedDays,
    windowDays,
    inRangeDays,
    aboveRangeDays,
    belowRangeDays,
    proteinMetDays,
    adherencePct: loggedDays > 0 ? Math.round((inRangeDays / loggedDays) * 100) : 0,
    proteinAdherencePct: loggedDays > 0 ? Math.round((proteinMetDays / loggedDays) * 100) : 0,
    avgDeltaVsHistoricalKcal: loggedDays > 0 ? Math.round(sumDeltaHistorical / loggedDays) : 0,
    avgDeltaVsCurrentKcal: loggedDays > 0 ? Math.round(sumDeltaCurrent / loggedDays) : 0,
    dailyBreakdown,
  };
}

// ============================================================================
// PHASE 3: EXERCISE DRILLDOWN (E1RM/VOLUME), SWAP CANDIDATES & SESSION QUALITY
// ============================================================================

export interface ExerciseSessionTimelineEntry {
  sessionId: string;
  date: string;
  sessionTitle: string;
  topWeightKg: number;
  topReps: number;
  bestOneRmKg: number;
  totalTonnageKg: number;
  avgRpe: number | null;
  avgRir: number | null;
  setsCount: number;
}

export interface ExerciseHistoryDrilldown {
  exerciseId: string;
  exerciseName: string;
  bestOneRmKg: number;
  maxWeightKg: number;
  bestRepSet: { weightKg: number; reps: number; date: string } | null;
  totalSessionsCount: number;
  totalWorkingSets: number;
  latestOneRmDeltaKg: number;
  timeline: ExerciseSessionTimelineEntry[];
}

/**
 * Computes Tracked.gg-style per-exercise drilldown (E1RM progression, PR wall, tonnage & RIR history).
 */
export function getExerciseHistoryDrilldown(
  exerciseId: string,
  workoutSessions: WorkoutSession[] = [],
  customExercises: Exercise[] = []
): ExerciseHistoryDrilldown {
  const ex = exerciseById(exerciseId, customExercises);
  const timeline: ExerciseSessionTimelineEntry[] = [];
  let bestOneRmKg = 0;
  let maxWeightKg = 0;
  let bestRepSet: { weightKg: number; reps: number; date: string } | null = null;
  let totalWorkingSets = 0;

  const sorted = [...workoutSessions].sort((a, b) => a.date.localeCompare(b.date));
  for (const session of sorted) {
    const sets = (session.sets || []).filter((s) => s.exerciseId === exerciseId);
    if (sets.length === 0) continue;

    const workingSets = sets.filter((s) => s.setType !== 'warmup');
    const evalSets = workingSets.length > 0 ? workingSets : sets;
    totalWorkingSets += workingSets.length;
    let sessionTopWeight = 0;
    let sessionTopReps = 0;
    let sessionBest1Rm = 0;
    let sessionTonnage = 0;
    let rpeSum = 0;
    let rpeCount = 0;
    let rirSum = 0;
    let rirCount = 0;

    for (const st of evalSets) {
      const w = st.weightKg || 0;
      const r = st.reps || 0;
      sessionTonnage += w * r;
      const e1rm = calculate1RM(w, r).oneRepMax;
      if (e1rm > sessionBest1Rm) {
        sessionBest1Rm = e1rm;
        sessionTopWeight = w;
        sessionTopReps = r;
      }
      if (e1rm > bestOneRmKg) bestOneRmKg = e1rm;
      if (w > maxWeightKg) maxWeightKg = w;
      if (!bestRepSet || e1rm > calculate1RM(bestRepSet.weightKg, bestRepSet.reps).oneRepMax) {
        bestRepSet = { weightKg: w, reps: r, date: session.date };
      }
      if (st.rpe !== undefined) {
        rpeSum += st.rpe;
        rpeCount++;
        const impliedRir = st.rir !== undefined ? st.rir : Math.max(0, 10 - st.rpe);
        rirSum += impliedRir;
        rirCount++;
      } else if (st.rir !== undefined) {
        rirSum += st.rir;
        rirCount++;
      }
    }

    timeline.push({
      sessionId: session.id,
      date: session.date,
      sessionTitle: session.title,
      topWeightKg: sessionTopWeight,
      topReps: sessionTopReps,
      bestOneRmKg: Math.round(sessionBest1Rm * 10) / 10,
      totalTonnageKg: Math.round(sessionTonnage),
      avgRpe: rpeCount > 0 ? Math.round((rpeSum / rpeCount) * 10) / 10 : null,
      avgRir: rirCount > 0 ? Math.round((rirSum / rirCount) * 10) / 10 : null,
      setsCount: sets.length,
    });
  }

  const latestOneRmDeltaKg =
    timeline.length >= 2
      ? Math.round((timeline[timeline.length - 1].bestOneRmKg - timeline[timeline.length - 2].bestOneRmKg) * 10) / 10
      : 0;

  return {
    exerciseId,
    exerciseName: ex?.name || exerciseId,
    bestOneRmKg: Math.round(bestOneRmKg * 10) / 10,
    maxWeightKg,
    bestRepSet,
    totalSessionsCount: timeline.length,
    totalWorkingSets,
    latestOneRmDeltaKg,
    timeline,
  };
}

/**
 * Returns same-muscle swap candidates first (Tracked/CTG "Thay thế bài này bằng"),
 * excluding `excludeIds`.
 */
export function getSwapCandidatesForExercise(
  exerciseId: string,
  customExercises: Exercise[] = [],
  excludeIds: string[] = []
): Exercise[] {
  const pool = [...EXERCISES, ...customExercises];
  const current = pool.find((e) => e.id === exerciseId);
  const exclude = new Set([exerciseId, ...excludeIds]);

  const candidates = pool.filter((e) => !exclude.has(e.id));
  if (!current) return candidates;

  return candidates.sort((a, b) => {
    const aSame = a.muscle === current.muscle ? 1 : 0;
    const bSame = b.muscle === current.muscle ? 1 : 0;
    if (aSame !== bSame) return bSame - aSame;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Identifies CTG's "Buổi thiếu chi tiết set" — sessions with 0 sets or incomplete set metrics.
 */
export function findSessionDetailGaps(workoutSessions: WorkoutSession[] = []): Set<string> {
  const incompleteIds = new Set<string>();
  for (const s of workoutSessions) {
    const sets = s.sets || [];
    if (sets.length === 0 || sets.some((st) => (st.weightKg || 0) <= 0 && (st.reps || 0) <= 0)) {
      incompleteIds.add(s.id);
    }
  }
  return incompleteIds;
}

// ============================================================================
// PHASE 4: AWAY MODE, 12-WEEK MACRO HEATMAP & WEEKLY CHECK-IN INBOX
// ============================================================================

export function isDateInAwayPeriod(dateStr: string, awayMode?: AwayBreakPeriod): boolean {
  if (!awayMode || !awayMode.enabled) return false;
  if (!awayMode.startDate || !awayMode.endDate) return false;
  const start = awayMode.startDate <= awayMode.endDate ? awayMode.startDate : awayMode.endDate;
  const end = awayMode.startDate <= awayMode.endDate ? awayMode.endDate : awayMode.startDate;
  return dateStr >= start && dateStr <= end;
}

function shiftDateYmd(ymd: string, deltaDays: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

export interface MacroHeatmapCell {
  date: string;
  status: 'in_range' | 'above' | 'below' | 'away' | 'empty';
  actualKcal: number;
  targetKcal: number;
  actualProtein: number;
  targetProtein: number;
}

export interface MacroConsistencyHeatmapResult {
  weeks: MacroHeatmapCell[][];
  adherentDays: number;
  loggedDays: number;
  awayDays: number;
  consistencyPct: number;
  currentStreak: number;
  bestStreak: number;
}

/**
 * Generates a 12-week (84-day) CTG/Tracked Macro Consistency Heatmap
 * checking historical 90-110% calorie adherence while preserving streaks across Away days.
 */
export function calculateMacroConsistencyHeatmap(params: {
  meals: MealLog[];
  currentTargets: { kcal: number; protein: number };
  targetSnapshots?: Record<string, DailyTargetSnapshot>;
  referenceDateStr: string;
  weeksCount?: number;
  awayMode?: AwayBreakPeriod;
}): MacroConsistencyHeatmapResult {
  const {
    meals = [],
    currentTargets,
    targetSnapshots = {},
    referenceDateStr,
    weeksCount = 12,
    awayMode,
  } = params;

  const totalDays = Math.max(7, weeksCount * 7);
  const byDate = new Map<string, { kcal: number; protein: number }>();
  for (const m of meals) {
    let kcal = 0;
    let protein = 0;
    for (const it of m.items || []) {
      kcal += it.kcal || 0;
      protein += it.protein || 0;
    }
    const prev = byDate.get(m.date) || { kcal: 0, protein: 0 };
    byDate.set(m.date, { kcal: prev.kcal + kcal, protein: prev.protein + protein });
  }

  const cells: MacroHeatmapCell[] = [];
  let adherentDays = 0;
  let loggedDays = 0;
  let awayDays = 0;
  let runningStreak = 0;
  let bestStreak = 0;

  for (let offset = -(totalDays - 1); offset <= 0; offset++) {
    const date = shiftDateYmd(referenceDateStr, offset);
    const snap = targetSnapshots[date];
    const targetKcal = Math.max(1, snap?.kcal ?? currentTargets.kcal);
    const targetProtein = Math.max(1, snap?.protein ?? currentTargets.protein);
    const dayTotals = byDate.get(date);
    const isAway = isDateInAwayPeriod(date, awayMode);

    if (dayTotals && dayTotals.kcal > 0) {
      loggedDays++;
      const ratio = dayTotals.kcal / targetKcal;
      let status: MacroHeatmapCell['status'] = 'in_range';
      if (ratio > 1.1) {
        status = 'above';
        if (!isAway || !awayMode?.preserveStreaks) runningStreak = 0;
      } else if (ratio < 0.9) {
        status = 'below';
        if (!isAway || !awayMode?.preserveStreaks) runningStreak = 0;
      } else {
        adherentDays++;
        runningStreak++;
        if (runningStreak > bestStreak) bestStreak = runningStreak;
      }
      cells.push({
        date,
        status,
        actualKcal: Math.round(dayTotals.kcal),
        targetKcal: Math.round(targetKcal),
        actualProtein: Math.round(dayTotals.protein),
        targetProtein: Math.round(targetProtein),
      });
    } else if (isAway) {
      awayDays++;
      cells.push({
        date,
        status: 'away',
        actualKcal: 0,
        targetKcal: Math.round(targetKcal),
        actualProtein: 0,
        targetProtein: Math.round(targetProtein),
      });
    } else {
      // Only break streak on past unlogged days before today
      if (date < referenceDateStr) runningStreak = 0;
      cells.push({
        date,
        status: 'empty',
        actualKcal: 0,
        targetKcal: Math.round(targetKcal),
        actualProtein: 0,
        targetProtein: Math.round(targetProtein),
      });
    }
  }

  const weeks: MacroHeatmapCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }

  return {
    weeks,
    adherentDays,
    loggedDays,
    awayDays,
    consistencyPct: loggedDays > 0 ? Math.round((adherentDays / loggedDays) * 100) : 0,
    currentStreak: runningStreak,
    bestStreak,
  };
}

/**
 * Builds a pre-filled 7-day Weekly Check-in Record combining body composition averages,
 * workout plan adherence, macro adherence, and progress photos from that week.
 */
export function buildWeeklyCheckinDraft(params: {
  weekEndDateStr: string;
  bodyPoints: BodyPoint[];
  plannedSessions: PlannedSession[];
  workoutSessions: WorkoutSession[];
  meals: MealLog[];
  currentTargets: { kcal: number; protein: number };
  targetSnapshots?: Record<string, DailyTargetSnapshot>;
  bodyPhotos?: BodyCheckPhoto[];
  energyScore?: number;
  adherenceNote?: string;
}): Omit<WeeklyCheckinRecord, 'id' | 'createdAt'> {
  const {
    weekEndDateStr,
    bodyPoints = [],
    plannedSessions = [],
    workoutSessions = [],
    meals = [],
    currentTargets,
    targetSnapshots = {},
    bodyPhotos = [],
    energyScore,
    adherenceNote,
  } = params;

  const weekStart = shiftDateYmd(weekEndDateStr, -6);
  const weekEnd = weekEndDateStr;

  const weekPoints = bodyPoints.filter((p) => p.date >= weekStart && p.date <= weekEnd);
  const avgWeightKg =
    weekPoints.length > 0
      ? Math.round((weekPoints.reduce((s, p) => s + p.weightKg, 0) / weekPoints.length) * 10) / 10
      : null;
  const avgBodyFatPct =
    weekPoints.length > 0
      ? Math.round((weekPoints.reduce((s, p) => s + p.bodyFatPct, 0) / weekPoints.length) * 10) / 10
      : null;

  const completedWorkoutsCount = workoutSessions.filter(
    (s) => s.date >= weekStart && s.date <= weekEnd
  ).length;
  const plannedWorkoutsCount = Math.max(plannedSessions.length, completedWorkoutsCount);
  const trainingAdherencePct =
    plannedWorkoutsCount > 0
      ? Math.min(100, Math.round((completedWorkoutsCount / plannedWorkoutsCount) * 100))
      : completedWorkoutsCount > 0
      ? 100
      : 0;

  const macroReport = calculateMacroAdherenceReport({
    meals,
    currentTargets,
    targetSnapshots,
    referenceDateStr: weekEnd,
    windowDays: 7,
  });

  const weekPhotoIds = bodyPhotos
    .filter((ph) => ph.date >= weekStart && ph.date <= weekEnd)
    .map((ph) => ph.id);

  let coachFeedback = 'Dữ liệu tuần đã được tổng hợp đầy đủ.';
  if (trainingAdherencePct >= 80 && macroReport.adherencePct >= 70) {
    coachFeedback =
      'Tuần kỷ luật xuất sắc! Giữ nguyên mức calo & tiếp tục tăng tải lũy tiến 1–2.5kg ở buổi tới.';
  } else if (macroReport.loggedDays > 0 && macroReport.proteinAdherencePct < 60) {
    coachFeedback =
      'Lưu ý: Mức đạm đạt mục tiêu tuần này còn thấp (<60%). Ưu tiên bổ sung Whey/Ức gà/Trứng để giữ cơ.';
  } else if (trainingAdherencePct < 60 && plannedSessions.length > 0) {
    coachFeedback =
      'Số buổi tập hoàn thành dưới 60% kế hoạch. Cân nhắc dời khung giờ sang buổi sáng hoặc bật Away Mode nếu bận.';
  } else if (avgWeightKg === null) {
    coachFeedback =
      'Nên cân cơ thể ít nhất 2–3 sáng/tuần để biểu đồ EMA và TDEE suy ngược bám sát thực tế hơn.';
  }

  return {
    weekStart,
    weekEnd,
    avgWeightKg,
    avgBodyFatPct,
    plannedWorkoutsCount,
    completedWorkoutsCount,
    trainingAdherencePct,
    macroAdherencePct: macroReport.adherencePct,
    proteinAdherencePct: macroReport.proteinAdherencePct,
    energyScore,
    adherenceNote,
    coachFeedback,
    photoIds: weekPhotoIds,
  };
}

/**
 * Checks whether a subsequent roadmap phase has reached its scheduled `startDate`
 * on `referenceDateStr` (default: local today) so it can auto-advance silently without confirmation.
 * Respects `autoAdvanceByDate === false` and `autoHandledPhaseIds` so manual reverts aren't overridden.
 */
export function resolveAutoPhaseTransition(
  roadmap: CtgPeriodizedRoadmap | null | undefined,
  referenceDateStr?: string
): CtgRoadmapPhase | null {
  if (!roadmap || !roadmap.phases?.length || roadmap.autoAdvanceByDate === false) {
    return null;
  }

  const today = referenceDateStr ? parseVnDate(referenceDateStr) : new Date();
  if (!Number.isFinite(today.getTime())) return null;
  today.setHours(0, 0, 0, 0);

  const phases = roadmap.phases;
  let activeIdx = phases.findIndex((p) => p.id === roadmap.activePhaseId);
  if (activeIdx < 0) activeIdx = phases.findIndex((p) => p.isCurrent);
  if (activeIdx < 0) activeIdx = 0;

  const handled = new Set(roadmap.autoHandledPhaseIds || []);
  let scheduledCandidate: CtgRoadmapPhase | null = null;

  for (let i = activeIdx + 1; i < phases.length; i++) {
    const ph = phases[i];
    const start = parseVnDate(ph.startDate);
    if (!Number.isFinite(start.getTime())) continue;
    start.setHours(0, 0, 0, 0);

    if (today >= start) {
      const end = parseVnDate(ph.endDate);
      if (Number.isFinite(end.getTime())) {
        end.setHours(23, 59, 59, 999);
        if (today <= end) {
          scheduledCandidate = ph;
          break;
        }
      }
      scheduledCandidate = ph;
    }
  }

  if (!scheduledCandidate || handled.has(scheduledCandidate.id)) {
    return null;
  }
  return scheduledCandidate;
}

export interface JourneyHeatmapDayCell {
  date: string; // YYYY-MM-DD
  dayNumber: number; // 1-based day count from startDate (<=0 if before startDate)
  hasWorkout: boolean;
  hasSport: boolean;
  hasMeals: boolean;
  hasBodyPoint: boolean;
  activityLevel: 0 | 1 | 2 | 3;
  isToday: boolean;
  isBeforeStart: boolean;
  isAway: boolean;
}

export interface PhaseJourneyHeatmapResult {
  startDate: string; // YYYY-MM-DD
  todayDate: string; // YYYY-MM-DD
  dayNumber: number; // 1-based since startDate (0 if startDate is after todayDate)
  phaseDayNumber: number | null;
  totalPhaseDays: number | null;
  daysRemainingInPhase: number | null;
  activeTrainingDays: number;
  loggedDays: number;
  currentStreak: number;
  weeks: JourneyHeatmapDayCell[][];
  /** Full chronological timeline grouped by 7-day journey weeks starting strictly at Day 1 (N1) up to today. */
  journeyWeeks: JourneyHeatmapDayCell[][];
}

function createJourneyDayCell(params: {
  date: string;
  dayNumber: number;
  isToday: boolean;
  isBeforeStart: boolean;
  workoutDates: Set<string>;
  sportDates: Set<string>;
  mealDates: Set<string>;
  bodyDates: Set<string>;
  healthActiveDates: Set<string>;
  awayMode?: AwayBreakPeriod;
}): JourneyHeatmapDayCell {
  const {
    date,
    dayNumber,
    isToday,
    isBeforeStart,
    workoutDates,
    sportDates,
    mealDates,
    bodyDates,
    healthActiveDates,
    awayMode,
  } = params;
  const hasWorkout = workoutDates.has(date);
  const hasSport = sportDates.has(date);
  const hasMeals = mealDates.has(date);
  const hasBodyPoint = bodyDates.has(date);
  const isAway = isDateInAwayPeriod(date, awayMode);

  let activityLevel: 0 | 1 | 2 | 3 = 0;
  if ((hasWorkout || hasSport) && (hasMeals || hasBodyPoint)) {
    activityLevel = 3;
  } else if (hasWorkout || hasSport) {
    activityLevel = 2;
  } else if (hasMeals || hasBodyPoint || healthActiveDates.has(date)) {
    activityLevel = 1;
  }

  return {
    date,
    dayNumber,
    hasWorkout,
    hasSport,
    hasMeals,
    hasBodyPoint,
    activityLevel,
    isToday,
    isBeforeStart,
    isAway,
  };
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Builds the Overview Training Journey & Phase Day Counter Heatmap:
 * tracks "Ngày thứ N" from custom `trainingStartDate` (or active phase start / earliest log)
 * up to `todayDateStr`, alongside an interactive 12-week daily activity matrix.
 */
export function calculatePhaseJourneyHeatmap(params: {
  trainingStartDate?: string;
  activePhase?: CtgRoadmapPhase | null;
  workoutSessions?: WorkoutSession[];
  sportSessions?: SportSession[];
  meals?: MealLog[];
  bodyPoints?: BodyPoint[];
  healthLogs?: HealthDayLog[];
  awayMode?: AwayBreakPeriod;
  todayDateStr: string;
  weeksCount?: number;
}): PhaseJourneyHeatmapResult {
  const {
    trainingStartDate,
    activePhase,
    workoutSessions = [],
    sportSessions = [],
    meals = [],
    bodyPoints = [],
    healthLogs = [],
    awayMode,
    todayDateStr,
    weeksCount = 12,
  } = params;

  const todayDate = parseVnDate(todayDateStr);
  todayDate.setHours(0, 0, 0, 0);
  const safeTodayYmd = Number.isFinite(todayDate.getTime()) ? toIsoDate(todayDate) : todayDateStr;

  // Resolve training journey start date strictly from user's chosen trainingStartDate
  // (never silently override with roadmap activePhase.startDate — roadmap phase progress is tracked separately)
  let resolvedStart: Date | null = null;
  if (trainingStartDate) {
    const p = parseVnDate(trainingStartDate);
    if (Number.isFinite(p.getTime())) resolvedStart = p;
  }
  if (!resolvedStart) {
    const candidateDates = [
      ...workoutSessions.map((w) => w.date),
      ...sportSessions.map((s) => s.date),
      ...bodyPoints.map((b) => b.date),
      ...meals.map((m) => m.date),
    ].filter(Boolean).sort();
    if (candidateDates.length > 0) {
      const p = parseVnDate(candidateDates[0]);
      if (Number.isFinite(p.getTime())) resolvedStart = p;
    }
  }
  if (!resolvedStart) resolvedStart = new Date(todayDate);
  resolvedStart.setHours(0, 0, 0, 0);
  const startYmd = toIsoDate(resolvedStart);

  const rawDiffDays = Math.round((todayDate.getTime() - resolvedStart.getTime()) / 86_400_000);
  const dayNumber = rawDiffDays >= 0 ? rawDiffDays + 1 : 0;

  let phaseDayNumber: number | null = null;
  let totalPhaseDays: number | null = null;
  let daysRemainingInPhase: number | null = null;
  if (activePhase?.startDate && activePhase?.endDate) {
    const ps = parseVnDate(activePhase.startDate);
    const pe = parseVnDate(activePhase.endDate);
    if (Number.isFinite(ps.getTime()) && Number.isFinite(pe.getTime())) {
      ps.setHours(0, 0, 0, 0);
      pe.setHours(0, 0, 0, 0);
      const total = Math.max(1, Math.round((pe.getTime() - ps.getTime()) / 86_400_000) + 1);
      const elapsed = Math.round((todayDate.getTime() - ps.getTime()) / 86_400_000) + 1;
      totalPhaseDays = total;
      phaseDayNumber = elapsed <= 0 ? 0 : Math.min(total, elapsed);
      daysRemainingInPhase = Math.max(0, Math.round((pe.getTime() - todayDate.getTime()) / 86_400_000));
    }
  }

  const workoutDates = new Set(workoutSessions.map((w) => w.date));
  const sportDates = new Set(sportSessions.map((s) => s.date));
  const mealDates = new Set(meals.filter((m) => (m.items || []).length > 0).map((m) => m.date));
  const bodyDates = new Set(bodyPoints.map((b) => b.date));
  const healthActiveDates = new Set(
    healthLogs.filter((h) => (h.steps || 0) >= 4000 || (h.caloriesBurned || 0) > 0).map((h) => h.date)
  );

  // Count active training & logged days strictly from resolved startDate up to today
  let activeTrainingDays = 0;
  let loggedDays = 0;
  let currentStreak = 0;

  if (dayNumber > 0) {
    const scanDays = Math.min(dayNumber, 3650);
    for (let i = 0; i < scanDays; i++) {
      const dStr = shiftDateYmd(startYmd, i);
      if (dStr > safeTodayYmd) break;
      const hasWo = workoutDates.has(dStr);
      const hasSp = sportDates.has(dStr);
      const hasMl = mealDates.has(dStr);
      const hasBp = bodyDates.has(dStr);
      if (hasWo || hasSp) activeTrainingDays++;
      if (hasWo || hasSp || hasMl || hasBp || healthActiveDates.has(dStr)) loggedDays++;
    }

    for (let offset = 0; offset < scanDays; offset++) {
      const dStr = shiftDateYmd(safeTodayYmd, -offset);
      if (dStr < startYmd) break;
      const isActive =
        workoutDates.has(dStr) ||
        sportDates.has(dStr) ||
        mealDates.has(dStr) ||
        bodyDates.has(dStr) ||
        healthActiveDates.has(dStr);
      const isAway = isDateInAwayPeriod(dStr, awayMode);
      if (isActive || isAway) {
        currentStreak++;
      } else if (offset > 0) {
        break;
      }
    }
  }

  const totalCells = Math.max(7, weeksCount * 7);
  const cells: JourneyHeatmapDayCell[] = [];
  for (let offset = -(totalCells - 1); offset <= 0; offset++) {
    const date = shiftDateYmd(safeTodayYmd, offset);
    const isBeforeStart = date < startYmd;
    const cellDayNum = isBeforeStart
      ? 0
      : Math.round((parseVnDate(date).getTime() - resolvedStart.getTime()) / 86_400_000) + 1;
    cells.push(
      createJourneyDayCell({
        date,
        dayNumber: cellDayNum,
        isToday: date === safeTodayYmd,
        isBeforeStart,
        workoutDates,
        sportDates,
        mealDates,
        bodyDates,
        healthActiveDates,
        awayMode,
      })
    );
  }

  const weeks: JourneyHeatmapDayCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }

  // Full sequential timeline strictly from Day 1 (startYmd) to Today (safeTodayYmd)
  const journeyDays: JourneyHeatmapDayCell[] = [];
  if (dayNumber > 0) {
    const spanDays = Math.min(dayNumber, 3650);
    for (let i = 0; i < spanDays; i++) {
      const date = shiftDateYmd(startYmd, i);
      if (date > safeTodayYmd) break;
      journeyDays.push(
        createJourneyDayCell({
          date,
          dayNumber: i + 1,
          isToday: date === safeTodayYmd,
          isBeforeStart: false,
          workoutDates,
          sportDates,
          mealDates,
          bodyDates,
          healthActiveDates,
          awayMode,
        })
      );
    }
  }
  const journeyWeeks: JourneyHeatmapDayCell[][] = [];
  for (let i = 0; i < journeyDays.length; i += 7) {
    journeyWeeks.push(journeyDays.slice(i, i + 7));
  }

  return {
    startDate: startYmd,
    todayDate: safeTodayYmd,
    dayNumber,
    phaseDayNumber,
    totalPhaseDays,
    daysRemainingInPhase,
    activeTrainingDays,
    loggedDays,
    currentStreak,
    weeks,
    journeyWeeks,
  };
}

export interface JourneyPeriodCell extends JourneyHeatmapDayCell {
  weekdayLabel: string;
  inCurrentPeriod: boolean;
}

export interface JourneyCalendarPeriodResult {
  mode: 'week' | 'month';
  label: string;
  periodStart: string;
  periodEnd: string;
  cells: JourneyPeriodCell[];
}

const WEEKDAY_SHORT_LABELS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

/**
 * Builds an expanded Week (7-day) or Month (T2-CN calendar grid) journey matrix
 * so users can inspect every day's `Ngày thứ N` and logged activity without squinting at tiny dots.
 */
export function buildJourneyCalendarPeriod(params: {
  mode: 'week' | 'month';
  cursorDateStr: string;
  journeyStartDateStr: string;
  todayDateStr: string;
  workoutSessions?: WorkoutSession[];
  sportSessions?: SportSession[];
  meals?: MealLog[];
  bodyPoints?: BodyPoint[];
  healthLogs?: HealthDayLog[];
  awayMode?: AwayBreakPeriod;
}): JourneyCalendarPeriodResult {
  const {
    mode,
    cursorDateStr,
    journeyStartDateStr,
    todayDateStr,
    workoutSessions = [],
    sportSessions = [],
    meals = [],
    bodyPoints = [],
    healthLogs = [],
    awayMode,
  } = params;

  const cursor = parseVnDate(cursorDateStr);
  const safeCursor = Number.isFinite(cursor.getTime()) ? cursor : new Date();
  safeCursor.setHours(0, 0, 0, 0);

  const journeyStart = parseVnDate(journeyStartDateStr);
  const safeStart = Number.isFinite(journeyStart.getTime()) ? journeyStart : new Date(safeCursor);
  safeStart.setHours(0, 0, 0, 0);
  const startYmd = toIsoDate(safeStart);

  const workoutDates = new Set(workoutSessions.map((w) => w.date));
  const sportDates = new Set(sportSessions.map((s) => s.date));
  const mealDates = new Set(meals.filter((m) => (m.items || []).length > 0).map((m) => m.date));
  const bodyDates = new Set(bodyPoints.map((b) => b.date));
  const healthActiveDates = new Set(
    healthLogs.filter((h) => (h.steps || 0) >= 4000 || (h.caloriesBurned || 0) > 0).map((h) => h.date)
  );

  let gridStart: Date;
  let gridEnd: Date;
  let label = '';
  const targetMonth = safeCursor.getMonth();
  const targetYear = safeCursor.getFullYear();

  if (mode === 'week') {
    const dow = safeCursor.getDay();
    const offsetToMon = dow === 0 ? -6 : 1 - dow;
    gridStart = new Date(safeCursor);
    gridStart.setDate(safeCursor.getDate() + offsetToMon);
    gridEnd = new Date(gridStart);
    gridEnd.setDate(gridStart.getDate() + 6);
    label = `Tuần ${toIsoDate(gridStart).slice(5).split('-').reverse().join('/')} – ${toIsoDate(gridEnd).slice(5).split('-').reverse().join('/')}`;
  } else {
    const firstOfMonth = new Date(targetYear, targetMonth, 1);
    const lastOfMonth = new Date(targetYear, targetMonth + 1, 0);
    const startDow = firstOfMonth.getDay();
    const endDow = lastOfMonth.getDay();
    gridStart = new Date(firstOfMonth);
    gridStart.setDate(firstOfMonth.getDate() - (startDow === 0 ? 6 : startDow - 1));
    gridEnd = new Date(lastOfMonth);
    gridEnd.setDate(lastOfMonth.getDate() + (endDow === 0 ? 0 : 7 - endDow));
    label = `Tháng ${String(targetMonth + 1).padStart(2, '0')}/${targetYear}`;
  }

  const cells: JourneyPeriodCell[] = [];
  const totalGridDays = Math.round((gridEnd.getTime() - gridStart.getTime()) / 86_400_000) + 1;

  for (let i = 0; i < totalGridDays; i++) {
    const cur = new Date(gridStart);
    cur.setDate(gridStart.getDate() + i);
    const date = toIsoDate(cur);
    const isBeforeStart = date < startYmd;
    const dayNumber = isBeforeStart
      ? 0
      : Math.round((cur.getTime() - safeStart.getTime()) / 86_400_000) + 1;
    const hasWorkout = workoutDates.has(date);
    const hasSport = sportDates.has(date);
    const hasMeals = mealDates.has(date);
    const hasBodyPoint = bodyDates.has(date);
    const isAway = isDateInAwayPeriod(date, awayMode);

    let activityLevel: 0 | 1 | 2 | 3 = 0;
    if ((hasWorkout || hasSport) && (hasMeals || hasBodyPoint)) {
      activityLevel = 3;
    } else if (hasWorkout || hasSport) {
      activityLevel = 2;
    } else if (hasMeals || hasBodyPoint || healthActiveDates.has(date)) {
      activityLevel = 1;
    }

    const dow = cur.getDay();
    const weekdayIdx = dow === 0 ? 6 : dow - 1;
    cells.push({
      date,
      dayNumber,
      hasWorkout,
      hasSport,
      hasMeals,
      hasBodyPoint,
      activityLevel,
      isToday: date === todayDateStr,
      isBeforeStart,
      isAway,
      weekdayLabel: WEEKDAY_SHORT_LABELS[weekdayIdx],
      inCurrentPeriod: mode === 'week' ? true : cur.getMonth() === targetMonth,
    });
  }

  return {
    mode,
    label,
    periodStart: toIsoDate(gridStart),
    periodEnd: toIsoDate(gridEnd),
    cells,
  };
}

export interface WeeklyCorrelationPoint {
  weekLabel: string;
  rangeLabel: string;
  avgWeightKg: number | null;
  avgDailyKcal: number;
  sessionsCount: number;
  totalTonnageKg: number;
}

/**
 * Computes a 4-week rolling correlation series combining Bodyweight, Average Daily Calories,
 * and Training Frequency/Tonnage for the Overview insights card.
 */
export function calculateWeeklyCorrelationSeries(params: {
  todayDateStr: string;
  weeksCount?: number;
  bodyPoints?: BodyPoint[];
  meals?: MealLog[];
  workoutSessions?: WorkoutSession[];
  sportSessions?: SportSession[];
}): WeeklyCorrelationPoint[] {
  const {
    todayDateStr,
    weeksCount = 4,
    bodyPoints = [],
    meals = [],
    workoutSessions = [],
    sportSessions = [],
  } = params;

  const anchor = parseVnDate(todayDateStr);
  const safeAnchor = Number.isFinite(anchor.getTime()) ? anchor : new Date();
  safeAnchor.setHours(0, 0, 0, 0);

  const count = Math.max(1, Math.min(12, weeksCount));
  const result: WeeklyCorrelationPoint[] = [];

  for (let w = count - 1; w >= 0; w--) {
    const weekEndOffset = -w * 7;
    const weekStartOffset = weekEndOffset - 6;
    const weekStartStr = shiftDateYmd(toIsoDate(safeAnchor), weekStartOffset);
    const weekEndStr = shiftDateYmd(toIsoDate(safeAnchor), weekEndOffset);

    const weekPoints = bodyPoints.filter((bp) => bp.date >= weekStartStr && bp.date <= weekEndStr && bp.weightKg > 0);
    const avgWeightKg =
      weekPoints.length > 0
        ? Math.round((weekPoints.reduce((sum, bp) => sum + bp.weightKg, 0) / weekPoints.length) * 10) / 10
        : null;

    const kcalByDate = new Map<string, number>();
    for (const m of meals) {
      if (m.date >= weekStartStr && m.date <= weekEndStr && (m.items || []).length > 0) {
        const mealKcal = m.items.reduce((s, it) => s + (it.kcal || 0), 0);
        kcalByDate.set(m.date, (kcalByDate.get(m.date) || 0) + mealKcal);
      }
    }
    const avgDailyKcal =
      kcalByDate.size > 0
        ? Math.round(Array.from(kcalByDate.values()).reduce((a, b) => a + b, 0) / kcalByDate.size)
        : 0;

    const weekWorkouts = workoutSessions.filter((wo) => wo.date >= weekStartStr && wo.date <= weekEndStr);
    const weekSports = sportSessions.filter((sp) => sp.date >= weekStartStr && sp.date <= weekEndStr);
    const totalTonnageKg = Math.round(
      weekWorkouts.reduce(
        (sum, wo) =>
          sum +
          (wo.sets || []).reduce((s, st) => s + (st.weightKg || 0) * (st.reps || 0), 0),
        0
      )
    );

    result.push({
      weekLabel: w === 0 ? 'Tuần này' : `T-${w}`,
      rangeLabel: `${weekStartStr.slice(8)}/${weekStartStr.slice(5, 7)}–${weekEndStr.slice(8)}/${weekEndStr.slice(5, 7)}`,
      avgWeightKg,
      avgDailyKcal,
      sessionsCount: weekWorkouts.length + weekSports.length,
      totalTonnageKg,
    });
  }

  return result;
}
