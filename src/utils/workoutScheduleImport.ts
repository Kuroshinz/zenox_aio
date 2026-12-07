import { MUSCLE_LABEL, type Exercise, type MuscleGroup, type PlannedSession } from '../types/productivity';

const fields = ['day', 'workout', 'exercise', 'sets', 'reps', 'rir', 'rest_seconds', 'muscle'];
const examples = [
  ['Mon', 'Upper', 'Bench Press', '3', '6-10', '2', '150', 'chest'],
  ['Mon', 'Upper', 'Lat Row', '3', '8-12', '2', '120', 'back'],
  ['Tue', 'Lower', 'Leg Press', '3', '8-12', '2', '150', 'legs'],
  ['Thu', 'Upper', 'Bench Press', '3', '6-10', '2', '150', 'chest'],
  ['Thu', 'Upper', 'Lat Row', '3', '8-12', '2', '120', 'back'],
];
const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const localDays = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];

export const scheduleCsv = [fields, ...examples].map((row) => row.join(',')).join('\r\n');
export const scheduleMarkdown = [fields, fields.map(() => '---'), ...examples]
  .map((row) => '| ' + row.join(' | ') + ' |').join('\n');

interface ImportedExercise {
  name: string;
  sets: number;
  reps: string;
  rir: number;
  restSeconds: number;
  muscle: MuscleGroup;
}

export interface ImportedWorkout {
  title: string;
  dayIndex: number;
  dayOfWeek: string;
  exercises: ImportedExercise[];
}

export function csvCell(value: unknown): string {
  let text = String(value ?? '');
  if (typeof value === 'string' && /^\s*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

function parseDelimited(text: string, delimiter: string): { line: number; cells: string[] }[] {
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let value = '';
  let quoted = false;
  let closed = false;
  let line = 1;
  let startLine = 1;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted && char === '"' && text[i + 1] === '"') {
      value += '"';
      i++;
    } else if (char === '"' && (quoted || (!value.trim() && !closed))) {
      quoted = !quoted;
      closed = !quoted;
    } else if (!quoted && (char === delimiter || char === '\n')) {
      cells.push(value.trim());
      value = '';
      closed = false;
      if (char === '\n') {
        if (cells.some(Boolean)) rows.push({ line: startLine, cells });
        cells = [];
        startLine = line + 1;
      }
    } else {
      if (!quoted && (char === '"' || (closed && char.trim()))) throw new Error(`CSV · dòng ${line}: dấu ngoặc kép không hợp lệ.`);
      value += char;
    }
    if (char === '\n') line++;
  }
  if (quoted) throw new Error(`CSV · dòng ${startLine}: thiếu dấu ngoặc kép đóng.`);
  cells.push(value.trim());
  if (cells.some(Boolean)) rows.push({ line: startLine, cells });
  return rows;
}

export function parseWorkoutSchedule(raw: string): ImportedWorkout[] {
  const input = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const markdown = input.split('\n').some((line) => /^\s*\|\s*day\s*\|/i.test(line));
  const rows = markdown
    ? input.split('\n').flatMap((row, index) => {
        if (!row.trim().startsWith('|')) return [];
        const cells = row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((cell) => cell.trim().replaceAll('\\|', '|'));
        return cells.every((cell) => /^:?-{3,}:?$/.test(cell)) ? [] : [{ line: index + 1, cells }];
      })
    : parseDelimited(input, input.split('\n').find((row) => row.trim())?.includes(';') ? ';' : ',');
  const header = rows.shift()?.cells.map((cell) => cell.toLowerCase());
  if (!header || header.length !== fields.length || fields.some((field) => !header.includes(field))) {
    throw new Error(`Cột bắt buộc: ${fields.join(', ')}.`);
  }
  if (!rows.length) throw new Error('Thêm ít nhất một bài tập.');

  const plans = new Map<string, ImportedWorkout>();
  for (const { line, cells } of rows) {
    const fail = (message: string): never => { throw new Error(`Dòng ${line}: ${message}`); };
    if (cells.length !== fields.length) fail('số cột không đúng mẫu.');
    const [day, title, name, sets, repText, rir, rest, muscleName] = fields.map((field) => cells[header.indexOf(field)]);
    const dayIndex = days.findIndex((value, index) =>
      [value.toLowerCase(), localDays[index].toLowerCase(), String(index + 1)].includes(day.toLowerCase()));
    if (dayIndex < 0) fail('ngày phải là Mon–Sun, Thứ 2–Chủ nhật hoặc 1–7.');
    if (!title || !name) fail('thiếu tên buổi hoặc tên bài tập.');
    if (!/^\d+$/.test(sets) || Number(sets) < 1 || Number(sets) > 30) fail('sets phải từ 1 đến 30.');
    const reps = repText.replace(/[–—]/g, '-').replace(/\s/g, '');
    const [low, high = low] = reps.split('-').map(Number);
    if (!/^\d{1,3}(?:-\d{1,3})?$/.test(reps) || low < 1 || high < low) fail('reps phải là số dương hoặc khoảng, ví dụ 8-12.');
    if (!/^\d(?:\.5)?$/.test(rir) || Number(rir) > 5) fail('RIR phải từ 0 đến 5, theo bước 0,5.');
    if (!/^\d+$/.test(rest) || Number(rest) > 1800) fail('rest_seconds phải từ 0 đến 1800.');
    const muscle = muscleName.toLowerCase() as MuscleGroup;
    if (!Object.hasOwn(MUSCLE_LABEL, muscle)) fail('muscle phải là chest, back, legs, shoulders, arms, core hoặc cardio.');
    const key = JSON.stringify([dayIndex, exerciseKey(title)]);
    const plan = plans.get(key) ?? { title, dayIndex, dayOfWeek: localDays[dayIndex], exercises: [] };
    if (plan.exercises.some((exercise) => exerciseKey(exercise.name) === exerciseKey(name))) {
      fail(`bài "${name}" bị lặp trong cùng buổi. Gộp số hiệp vào một dòng.`);
    }
    plan.exercises.push({ name, sets: Number(sets), reps, rir: Number(rir), restSeconds: Number(rest), muscle });
    plans.set(key, plan);
  }
  return [...plans.values()].sort((a, b) => a.dayIndex - b.dayIndex);
}

export function exerciseKey(value: string) {
  return value.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function scheduleExercise(name: string, catalog: Exercise[]): Exercise | undefined {
  const key = exerciseKey(name);
  return catalog.find((exercise) => exerciseKey(exercise.name) === key || exercise.id === key);
}

export function matchImportedWorkout(workout: ImportedWorkout, plans: PlannedSession[], catalog: Exercise[]) {
  const sameSlot = plans.filter((plan) => plan.dayIndex === workout.dayIndex && exerciseKey(plan.title) === exerciseKey(workout.title));
  if (sameSlot.length === 0) return { kind: 'new' } as const;

  const exerciseIds = workout.exercises.map((exercise) => scheduleExercise(exercise.name, catalog)?.id);
  const identical = sameSlot.some((plan) => plan.prescriptions.length === workout.exercises.length
    && workout.exercises.every((exercise, index) => {
      const prescription = plan.prescriptions[index];
      return exerciseIds[index] === prescription.exerciseId
        && prescription.sets === exercise.sets && prescription.reps === exercise.reps
        && prescription.rpe === 10 - exercise.rir && prescription.restSeconds === exercise.restSeconds;
    }));
  if (identical) return { kind: 'duplicate' } as const;
  if (sameSlot.length > 1) return { kind: 'ambiguous' } as const;
  return { kind: 'conflict', plan: sameSlot[0] } as const;
}
