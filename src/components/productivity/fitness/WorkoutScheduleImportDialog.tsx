import { useMemo, useRef, useState } from 'react';
import type { Exercise, PlannedSession } from '../../../types/productivity';
import { EXERCISES } from '../../../utils/fitnessMetrics';
import { exerciseKey, matchImportedWorkout, parseWorkoutSchedule, scheduleCsv, scheduleExercise, scheduleMarkdown } from '../../../utils/workoutScheduleImport';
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
  updatePlan?: (plan: PlannedSession) => void;
  onClose: () => void;
  onOpenLegacy: () => void;
}

export function WorkoutScheduleImportDialog({ plans, customExercises, addExercise, addPlan, updatePlan, onClose, onOpenLegacy }: Props) {
  const [input, setInput] = useState('');
  const [fileError, setFileError] = useState('');
  const [reading, setReading] = useState(false);
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(() => new Set());
  const [replacements, setReplacements] = useState<ReadonlySet<PlannedSession>>(() => new Set());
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
  const matches = useMemo(() => preview.workouts.map((workout) => ({
    workout,
    key: `${workout.dayIndex}:${exerciseKey(workout.title)}`,
    match: matchImportedWorkout(workout, plans, catalog),
  })), [preview.workouts, plans, catalog]);
  const workouts = matches.map((entry) => ({
    ...entry,
    selected: entry.match.kind === 'new' ? !excluded.has(entry.key)
      : entry.match.kind === 'conflict' && Boolean(updatePlan) && replacements.has(entry.match.plan),
  }));
  const selected = workouts.filter((entry) => entry.selected);
  const updateCount = selected.filter(({ match }) => match.kind === 'conflict').length;
  const duplicateCount = workouts.filter(({ match }) => match.kind === 'duplicate').length;
  const pendingExercises = new Set(selected.flatMap(({ workout }) => workout.exercises
    .filter((exercise) => !scheduleExercise(exercise.name, catalog)).map((exercise) => exerciseKey(exercise.name))));

  const replaceInput = (value: string) => {
    setInput(value);
    setExcluded(new Set());
    setReplacements(new Set());
    setFileError('');
  };

  const save = () => {
    const available = [...catalog];
    for (const { workout, match } of selected) {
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
      if (match.kind === 'conflict') {
        updatePlan?.({ ...match.plan, prescriptions });
        continue;
      }
      addPlan({
        id: 'import-' + Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16).padStart(8, '0')).join(''),
        weekIndex: 1, dayIndex: workout.dayIndex,
        title: workout.title, dayOfWeek: workout.dayOfWeek, prescriptions,
      });
    }
    notifySuccess('Đã nhập lịch tập', `Thêm ${selected.length - updateCount} buổi mới, cập nhật ${updateCount} buổi cũ.`);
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
            <p role="status" className="font-semibold">{selected.length - updateCount} buổi mới · {updateCount} buổi sẽ cập nhật · {duplicateCount} buổi đã có · {pendingExercises.size} bài mới</p>
            <ul className="max-h-64 space-y-2 overflow-auto">
              {workouts.map(({ workout, key, match, selected: checked }) => (
                <li key={key} className="rounded bg-slate-100 p-2 dark:bg-zinc-800">
                  <label className="flex items-center gap-2 font-semibold">
                    {match.kind === 'new' && <input type="checkbox" checked={checked}
                      onChange={(event) => {
                        const include = event.target.checked;
                        setExcluded((previous) => {
                          const next = new Set(previous);
                          if (include) next.delete(key);
                          else next.add(key);
                          return next;
                        });
                      }} />}
                    {workout.dayOfWeek} · {workout.title} · {workout.exercises.length} bài{match.kind === 'duplicate' ? ' · Đã có' : ''}
                  </label>
                  {match.kind === 'ambiguous' && <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">Có nhiều buổi cùng tên vào ngày này. Hãy đổi tên buổi trong tệp nếu muốn nhập thêm.</p>}
                  {match.kind === 'conflict' && <div className="my-2 space-y-1 text-xs">
                    <p className="font-semibold text-amber-700 dark:text-amber-400">Buổi cùng tên, cùng ngày có nội dung khác.</p>
                    <details>
                      <summary className="cursor-pointer">Xem {match.plan.prescriptions.length} bài trong lịch hiện tại</summary>
                      <ul className="mt-1 space-y-1 pl-4">
                        {match.plan.prescriptions.map((prescription, index) => <li key={`${prescription.exerciseId}:${index}`}>
                          {catalog.find((exercise) => exercise.id === prescription.exerciseId)?.name ?? prescription.exerciseId} · {prescription.sets} hiệp × {prescription.reps} lần · RIR {10 - prescription.rpe} · nghỉ {prescription.restSeconds} giây{prescription.supersetId ? ' · Superset' : ''}
                        </li>)}
                      </ul>
                    </details>
                    {updatePlan && <label className="flex items-center gap-2">
                      <input type="checkbox" checked={checked} onChange={(event) => {
                        const replace = event.target.checked;
                        setReplacements((previous) => {
                          const next = new Set(previous);
                          if (replace) next.add(match.plan);
                          else next.delete(match.plan);
                          return next;
                        });
                      }} />
                      Thay danh sách bài và thông số bằng nội dung nhập
                    </label>}
                    {checked && match.plan.prescriptions.some((prescription) => prescription.supersetId) &&
                      <p>Buổi cập nhật sẽ dùng danh sách bài riêng lẻ theo tệp nhập.</p>}
                  </div>}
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
            {updateCount ? `Lưu ${selected.length} buổi đã chọn` : selected.length ? `Thêm ${selected.length} buổi vào lịch tập` : 'Thêm vào lịch tập'}
          </button>
        </div>
      </section>
    </div>
  );
}
