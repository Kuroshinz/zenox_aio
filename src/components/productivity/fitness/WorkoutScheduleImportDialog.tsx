import { useMemo, useRef, useState } from 'react';
import type { Exercise, PlannedSession } from '../../../types/productivity';
import { EXERCISES } from '../../../utils/fitnessMetrics';
import { exerciseKey, parseWorkoutSchedule, scheduleCsv, scheduleExercise, scheduleMarkdown } from '../../../utils/workoutScheduleImport';
import { notifySuccess } from '../../../utils/notify';

export function downloadWorkoutFile(name: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface Props {
  plans: PlannedSession[];
  customExercises: Exercise[];
  addExercise: (exercise: Omit<Exercise, 'id'>) => Exercise;
  addPlan: (plan: PlannedSession) => void;
  onClose: () => void;
  onOpenLegacy: () => void;
}

export function WorkoutScheduleImportDialog({ plans, customExercises, addExercise, addPlan, onClose, onOpenLegacy }: Props) {
  const [input, setInput] = useState('');
  const [fileError, setFileError] = useState('');
  const [reading, setReading] = useState(false);
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(() => new Set());
  const fileRead = useRef(0);
  const catalog = useMemo(() => [...customExercises, ...EXERCISES], [customExercises]);
  const preview = useMemo(() => {
    if (!input.trim()) return { workouts: [], error: '' };
    try {
      return { workouts: parseWorkoutSchedule(input), error: '' };
    } catch (err) {
      return { workouts: [], error: err instanceof Error ? err.message : String(err) };
    }
  }, [input]);
  const isDuplicate = (workout: (typeof preview.workouts)[number]) => plans.some((plan) =>
    plan.dayIndex === workout.dayIndex && exerciseKey(plan.title) === exerciseKey(workout.title)
    && plan.prescriptions.length === workout.exercises.length
    && workout.exercises.every((exercise, index) => {
      const prescription = plan.prescriptions[index];
      return scheduleExercise(exercise.name, catalog)?.id === prescription.exerciseId
        && prescription.sets === exercise.sets && prescription.reps === exercise.reps
        && prescription.rpe === 10 - exercise.rir && prescription.restSeconds === exercise.restSeconds;
    }));
  const workouts = preview.workouts.map((workout) => ({
    workout,
    key: `${workout.dayIndex}:${exerciseKey(workout.title)}`,
    duplicate: isDuplicate(workout),
  }));
  const selected = workouts.filter(({ key, duplicate }) => !duplicate && !excluded.has(key)).map(({ workout }) => workout);
  const duplicateCount = workouts.filter(({ duplicate }) => duplicate).length;
  const pendingExercises = new Set(selected.flatMap((workout) => workout.exercises
    .filter((exercise) => !scheduleExercise(exercise.name, catalog)).map((exercise) => exerciseKey(exercise.name))));

  const replaceInput = (value: string) => {
    setInput(value);
    setExcluded(new Set());
    setFileError('');
  };

  const save = () => {
    const available = [...catalog];
    for (const workout of selected) {
      const prescriptions = workout.exercises.map((exercise) => {
        let match = scheduleExercise(exercise.name, available);
        if (!match) {
          match = addExercise({ name: exercise.name, muscle: exercise.muscle, equipment: '', cue: '' });
          available.push(match);
        }
        return {
          exerciseId: match.id, sets: exercise.sets, reps: exercise.reps,
          rpe: 10 - exercise.rir, restSeconds: exercise.restSeconds,
        };
      });
      addPlan({
        id: 'import-' + Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16).padStart(8, '0')).join(''),
        weekIndex: 1, dayIndex: workout.dayIndex,
        title: workout.title, dayOfWeek: workout.dayOfWeek, prescriptions,
      });
    }
    notifySuccess('Đã nhập lịch tập', `Đã thêm ${selected.length} buổi vào lịch hằng tuần.`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[120] grid place-items-center bg-black/60 p-3">
      <section role="dialog" aria-modal="true" aria-labelledby="schedule-import-title"
        className="max-h-[92dvh] w-full max-w-3xl overflow-auto rounded-2xl bg-white p-5 text-slate-900 shadow-xl dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-center justify-between gap-2">
          <h2 id="schedule-import-title" className="text-lg font-bold">Nhập lịch tập</h2>
          <button type="button" className="px-3 py-2 text-sm" onClick={onClose}>Đóng</button>
        </div>
        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">Mỗi dòng là một bài tập. Các dòng cùng ngày và tên buổi được gộp thành một buổi tập hằng tuần.</p>
        <div className="my-3 flex flex-wrap items-center gap-3 text-sm">
          <button type="button" className="underline" onClick={() => downloadWorkoutFile('zenox-lich-tap.md', scheduleMarkdown, 'text/markdown;charset=utf-8')}>Tải mẫu Markdown</button>
          <button type="button" className="underline" onClick={() => downloadWorkoutFile('zenox-lich-tap.csv', '\uFEFF' + scheduleCsv, 'text/csv;charset=utf-8')}>Tải mẫu CSV</button>
          <label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-2 dark:border-zinc-600">
            Chọn file
            <input type="file" aria-label="Chọn file lịch tập" accept=".csv,.md,.markdown,text/csv,text/markdown" className="sr-only"
              onChange={async (event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (!file) return;
                const read = ++fileRead.current;
                setFileError('');
                setReading(true);
                try {
                  const content = await file.text();
                  if (read !== fileRead.current) return;
                  replaceInput(content);
                  if (!content.trim()) setFileError('Tệp không có nội dung.');
                } catch {
                  if (read === fileRead.current) setFileError('Không đọc được tệp.');
                } finally {
                  if (read === fileRead.current) setReading(false);
                }
              }} />
          </label>
        </div>
        <label className="block text-sm font-semibold" htmlFor="schedule-import-content">Nội dung Markdown hoặc CSV</label>
        <textarea id="schedule-import-content" value={input}
          placeholder="Dán bảng theo mẫu hoặc chọn tệp lịch tập."
          onChange={(event) => {
            fileRead.current++;
            setReading(false);
            replaceInput(event.target.value);
          }}
          rows={8} spellCheck={false} className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 font-mono text-xs dark:border-zinc-600" />
        {reading && <p role="status" className="mt-2 text-sm text-slate-500 dark:text-zinc-400">Đang đọc tệp…</p>}
        {(fileError || preview.error) && <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">{fileError || preview.error}</p>}
        {!reading && !fileError && workouts.length > 0 && (
          <div className="my-3 space-y-1 text-sm">
            <p role="status" className="font-semibold">{selected.length}/{workouts.length - duplicateCount} buổi mới đã chọn · {duplicateCount} buổi đã có · {pendingExercises.size} bài mới</p>
            <ul className="max-h-64 space-y-2 overflow-auto">
              {workouts.map(({ workout, key, duplicate }) => (
                <li key={key} className="rounded bg-slate-100 p-2 dark:bg-zinc-800">
                  <label className="flex items-center gap-2 font-semibold">
                    <input type="checkbox" checked={!duplicate && !excluded.has(key)} disabled={duplicate}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setExcluded((previous) => {
                          const next = new Set(previous);
                          if (checked) next.delete(key);
                          else next.add(key);
                          return next;
                        });
                      }} />
                    {workout.dayOfWeek} · {workout.title} · {workout.exercises.length} bài{duplicate ? ' · Đã có' : ''}
                  </label>
                  <ul className="mt-1 space-y-1 pl-5 text-xs text-slate-600 dark:text-zinc-300">
                    {workout.exercises.map((exercise) => (
                      <li key={exerciseKey(exercise.name)}>
                        {exercise.name} · {exercise.sets} hiệp × {exercise.reps} lần · RIR {exercise.rir} · nghỉ {exercise.restSeconds} giây
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={onOpenLegacy} className="text-sm underline">Nhập nhật ký từ văn bản</button>
          <button type="button" onClick={save} disabled={reading || Boolean(fileError) || !selected.length}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
            {selected.length ? `Thêm ${selected.length} buổi vào lịch tập` : 'Thêm vào lịch tập'}
          </button>
        </div>
      </section>
    </div>
  );
}
