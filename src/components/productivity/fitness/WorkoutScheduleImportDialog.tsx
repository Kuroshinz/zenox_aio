import { useMemo, useState } from 'react';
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
  const [input, setInput] = useState(scheduleMarkdown);
  const [fileError, setFileError] = useState('');
  const [reading, setReading] = useState(false);
  const catalog = useMemo(() => [...customExercises, ...EXERCISES], [customExercises]);
  const preview = useMemo(() => {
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
  const newWorkouts = preview.workouts.filter((workout) => !isDuplicate(workout));
  const pendingExercises = new Set(newWorkouts.flatMap((workout) => workout.exercises
    .filter((exercise) => !scheduleExercise(exercise.name, catalog)).map((exercise) => exerciseKey(exercise.name))));

  const save = () => {
    const available = [...catalog];
    for (const workout of newWorkouts) {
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
    notifySuccess('Đã nhập lịch tập', `Đã thêm ${newWorkouts.length} buổi vào lịch hằng tuần.`);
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
                setFileError('');
                setReading(true);
                try { setInput(await file.text()); }
                catch { setFileError('Không đọc được tệp.'); }
                finally { setReading(false); }
              }} />
          </label>
        </div>
        <label className="block text-sm font-semibold" htmlFor="schedule-import-content">Nội dung Markdown hoặc CSV</label>
        <textarea id="schedule-import-content" value={input}
          onChange={(event) => { setInput(event.target.value); setFileError(''); }}
          rows={8} spellCheck={false} className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 font-mono text-xs dark:border-zinc-600" />
        {(fileError || preview.error) && <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">{fileError || preview.error}</p>}
        {preview.workouts.length > 0 && (
          <div className="my-3 space-y-1 text-sm">
            <p className="font-semibold">{newWorkouts.length} buổi mới · {preview.workouts.length - newWorkouts.length} buổi trùng · {pendingExercises.size} bài mới</p>
            <ul className="max-h-40 space-y-1 overflow-auto">
              {preview.workouts.map((workout) => (
                <li key={workout.dayIndex + ':' + workout.title} className="rounded bg-slate-100 px-2 py-1 dark:bg-zinc-800">
                  {workout.dayOfWeek} · {workout.title} · {workout.exercises.length} bài{isDuplicate(workout) ? ' · Đã có' : ''}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={onOpenLegacy} className="text-sm underline">Nhập nhật ký từ văn bản</button>
          <button type="button" onClick={save} disabled={reading || Boolean(fileError) || !newWorkouts.length}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Thêm vào lịch tập</button>
        </div>
      </section>
    </div>
  );
}
