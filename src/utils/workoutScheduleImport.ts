import type { Exercise, PlannedSession, Prescription } from '../types/productivity';
import { findWorkoutExercise } from './workoutParser';
import { dayOfWeekToIndex, WORKOUT_WEEKDAYS } from './workoutTracking';

const columns = ['day', 'workout', 'exercise', 'sets', 'reps', 'rir', 'rest_seconds'];
const upper = [
  ['Bench Press', '3', '6-10', '2', '150'],
  ['Lat Pulldown', '3', '8-12', '2', '120'],
  ['Lat Row', '3', '8-12', '2', '120'],
];
const lower = [
  ['Leg Press', '3', '8-12', '2', '150'],
  ['Leg Curl', '3', '10-15', '2', '90'],
];
const weekdays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export function weeklyWorkoutTemplate(format: 'markdown' | 'csv'): string {
  const rows = [
    ...upper.map((exercise) => ['Mon', 'Upper', ...exercise]),
    ...lower.map((exercise) => ['Tue', 'Lower', ...exercise]),
    ...upper.map((exercise) => ['Thu', 'Upper', ...exercise]),
    ...lower.map((exercise) => ['Fri', 'Lower', ...exercise]),
  ];
  if (format === 'csv') return [columns, ...rows].map((row) => row.join(',')).join('\r\n');
  return [columns, columns.map(() => '---'), ...rows].map((row) => '| ' + row.join(' | ') + ' |').join('\n');
}

export function plannedWorkoutsToWeeklyCsv(plans: PlannedSession[]): string {
  const rows = plans.flatMap((plan) => plan.prescriptions.map((item) => [
    weekdays[dayOfWeekToIndex(plan.dayOfWeek, plan.dayIndex)], plan.title, item.exerciseId,
    item.sets, item.reps, Number((10 - item.rpe).toFixed(3)), item.restSeconds,
  ]));
  return [columns, ...rows].map((row) => row.map((cell) => '"' + String(cell).replaceAll('"', '""') + '"').join(',')).join('\r\n');
}

type ScheduleDraft = Pick<PlannedSession, 'dayIndex' | 'dayOfWeek' | 'title' | 'prescriptions'> & { exerciseNames: string[] };
type Row = { line: number; cells: string[] };
type ParseResult = { sessions: ScheduleDraft[]; errors: { line: number; message: string }[] };

function readCsv(text: string): Row[] {
  const rows: Row[] = [];
  let line = 1;
  let start = 1;
  let cells: string[] = [];
  let value = '';
  let quoted = false;
  let closed = false;
  const delimiter = text.split('\n').find((entry) => entry.trim())?.includes(';') ? ';' : ',';
  const endCell = () => { cells.push(value.trim()); value = ''; closed = false; };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted && char === '"' && text[i + 1] === '"') {
      value += '"';
      i++;
    } else if (char === '"' && (quoted || (!value.trim() && !closed))) {
      quoted = !quoted;
      closed = !quoted;
    } else if (!quoted && (char === delimiter || char === '\n')) {
      endCell();
      if (char === '\n') {
        if (cells.some(Boolean)) rows.push({ line: start, cells });
        cells = [];
        start = line + 1;
      }
    } else {
      if (!quoted && (char === '"' || (closed && char.trim()))) throw { line, message: 'Dấu ngoặc kép CSV không hợp lệ.' };
      value += char;
    }
    if (char === '\n') line++;
  }
  if (quoted) throw { line: start, message: 'Thiếu dấu ngoặc kép đóng.' };
  endCell();
  if (cells.some(Boolean)) rows.push({ line: start, cells });
  return rows;
}

const isMarkdownDecoration = (line: string) => /^\x60{3}/.test(line) || /^#{1,6}\s/.test(line);

function readMarkdown(text: string): Row[] {
  const rows: Row[] = [];
  for (const [index, raw] of text.split('\n').entries()) {
    const line = raw.trim();
    if (!line || isMarkdownDecoration(line)) continue;
    if (!line.includes('|')) throw { line: index + 1, message: 'Mỗi hàng của bảng Markdown cần dấu | để phân cột.' };
    const cells = line.replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map((cell) => cell.trim().replaceAll('\\|', '|'));
    if (cells.every((cell) => /^:?-{3,}:?$/.test(cell))) continue;
    rows.push({ line: index + 1, cells });
  }
  return rows;
}

const normalizeTitle = (title: string) => title.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
const normalizeReps = (reps: string) => reps.trim().replace(/[–—]/g, '-').replace(/\s*-\s*/g, '-');
const sessionKey = (title: string, dayIndex: number) => JSON.stringify([dayIndex, normalizeTitle(title)]);

export function parseWeeklyWorkout(text: string, customExercises: Exercise[] = []): ParseResult {
  const input = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (!input.trim()) return { sessions: [], errors: [] };
  let rows: Row[];
  try {
    const headerLine = input.split('\n').map((line) => line.trim())
      .find((line) => line && !isMarkdownDecoration(line));
    rows = headerLine?.includes('|') ? readMarkdown(input) : readCsv(input);
  } catch (error) {
    const issue = error as ParseResult['errors'][number];
    return { sessions: [], errors: [issue] };
  }
  const header = rows.shift();
  const names = header?.cells.map((cell) => cell.toLowerCase());
  if (!names || names.length !== columns.length || !columns.every((column) => names.includes(column))) {
    return { sessions: [], errors: [{ line: header?.line ?? 1, message: 'Cột yêu cầu · ' + columns.join(', ') }] };
  }
  const positions = columns.map((column) => names.indexOf(column));
  const plans = new Map<string, ScheduleDraft>();
  const errors: ParseResult['errors'] = [];
  for (const { line, cells } of rows) {
    const [day, title, exercise, sets, reps, rir, rest] = positions.map((index) => cells[index] ?? '');
    const dayIndex = dayOfWeekToIndex(day, weekdays.indexOf(day.toLowerCase()));
    const match = exercise && findWorkoutExercise(exercise, customExercises);
    const repRange = normalizeReps(reps);
    const [min, max = min] = repRange.split('-').map(Number);
    const error =
      cells.length !== columns.length ? 'Số cột khác với hàng tiêu đề.'
      : dayIndex < 0 ? 'Dùng Mon–Sun hoặc Thứ 2–Chủ Nhật cho cột day.'
      : !title ? 'Thiếu tên buổi tập.'
      : !match ? `Chưa có bài "${exercise}" trong thư viện. Dùng tên hoặc mã bài tập đã có.`
      : !/^\d+$/.test(sets) || Number(sets) < 1 || Number(sets) > 30 ? 'Sets phải là số nguyên từ 1 đến 30.'
      : !/^\d{1,3}(?:-\d{1,3})?$/.test(repRange) || min < 1 || max < min ? 'Reps phải là số dương hoặc khoảng, ví dụ 8-12.'
      : !/^\d(?:[.,]\d+)?$/.test(rir) || Number(rir.replace(',', '.')) > 9 ? 'RIR phải từ 0 đến 9.'
      : !/^\d+$/.test(rest) || Number(rest) > 1800 ? 'rest_seconds phải là số nguyên từ 0 đến 1800.'
      : undefined;
    if (error || !match) {
      errors.push({ line, message: error ?? 'Thiếu bài tập.' });
      continue;
    }
    const key = sessionKey(title, dayIndex);
    const draft = plans.get(key) ?? { title, dayIndex, dayOfWeek: WORKOUT_WEEKDAYS[dayIndex].label, prescriptions: [], exerciseNames: [] };
    if (draft.prescriptions.some((item) => item.exerciseId === match.id)) {
      errors.push({ line, message: `Bài "${exercise}" đã có trong buổi này. Gộp các hiệp vào một hàng.` });
      continue;
    }
    draft.exerciseNames.push(exercise);
    draft.prescriptions.push({
      exerciseId: match.id, sets: Number(sets), reps: repRange, rpe: 10 - Number(rir.replace(',', '.')), restSeconds: Number(rest),
    });
    plans.set(key, draft);
  }
  if (!rows.length) errors.push({ line: header!.line, message: 'Thêm ít nhất một hàng bài tập.' });
  return { sessions: [...plans.values()].sort((a, b) => a.dayIndex - b.dayIndex), errors };
}

function sameExercises(first: Prescription[], second: Prescription[]) {
  return first.length === second.length && first.every((entry, index) => {
    const other = second[index];
    return entry.exerciseId === other.exerciseId && entry.sets === other.sets &&
      normalizeReps(entry.reps) === normalizeReps(other.reps) && entry.rpe === other.rpe &&
      entry.restSeconds === other.restSeconds && entry.supersetId === other.supersetId;
  });
}

export function reviewWeeklyWorkout(sessions: ScheduleDraft[], existing: PlannedSession[]) {
  return sessions.map((draft) => {
    const key = sessionKey(draft.title, draft.dayIndex);
    const matches = existing.filter((plan) => sessionKey(plan.title, dayOfWeekToIndex(plan.dayOfWeek, plan.dayIndex)) === key);
    const status = matches.some((plan) => sameExercises(plan.prescriptions, draft.prescriptions))
      ? 'duplicate' : matches.length ? 'conflict' : 'new';
    return { key, draft, matches, status };
  });
}

export function applyWorkoutImportChoice(
  entry: ReturnType<typeof reviewWeeklyWorkout>[number], replaceId?: string,
): { kind: 'add' | 'update'; plan: PlannedSession } | undefined {
  const { draft, status, matches } = entry;
  if (status === 'new') {
    return { kind: 'add', plan: {
      id: 'import-plan-' + Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16).padStart(8, '0')).join(''),
      weekIndex: 0, dayIndex: draft.dayIndex, dayOfWeek: draft.dayOfWeek, title: draft.title, prescriptions: draft.prescriptions,
    } };
  }
  const match = status === 'conflict' ? matches.find((item) => item.id === replaceId) : undefined;
  if (match) return { kind: 'update', plan: { ...match, prescriptions: draft.prescriptions } };
}
