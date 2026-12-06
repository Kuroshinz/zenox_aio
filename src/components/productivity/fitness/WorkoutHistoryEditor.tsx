import { useState } from 'react';
import { X } from 'lucide-react';
import type { Exercise, SetLog, WorkoutSession } from '../../../types/productivity';
import { isLegacyQuickWorkoutLog, isValidWorkoutSet } from '../../../utils/workoutTracking';

const setTypes: { value: NonNullable<SetLog['setType']>; label: string }[] = [
  { value: 'normal', label: 'Hiệp chính' },
  { value: 'warmup', label: 'Khởi động' },
  { value: 'dropset', label: 'Drop set' },
  { value: 'failure', label: 'Tới ngưỡng thất bại' },
];

export function WorkoutHistoryEditor({ session, exercises, exerciseName, onClose, onSave }: {
  session: WorkoutSession;
  exercises: Exercise[];
  exerciseName: (id: string) => string;
  onClose: () => void;
  onSave: (session: WorkoutSession) => Promise<boolean>;
}) {
  const [title, setTitle] = useState(session.title);
  const legacyAttendance = isLegacyQuickWorkoutLog(session);
  const [note, setNote] = useState(session.note ?? '');
  const [date, setDate] = useState(session.date);
  const [sets, setSets] = useState(legacyAttendance ? [] : session.sets);
  const [addedSetIds, setAddedSetIds] = useState<string[]>([]);
  const [exerciseId, setExerciseId] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const input = 'w-full min-w-0 rounded border border-slate-300 bg-transparent p-2 dark:border-zinc-600';

  const addSet = () => {
    if (!exerciseId) return;
    const id = globalThis.crypto?.randomUUID?.() ?? `history-set-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setSets((current) => {
      const exerciseSets = current.filter((set) => set.exerciseId === exerciseId);
      const setIndex = exerciseSets.reduce((next, set) =>
        Number.isInteger(set.setIndex) ? Math.max(next, set.setIndex + 1) : next, exerciseSets.length);
      return [...current, { id, exerciseId, setIndex, setType: 'normal', weightKg: 0, reps: 0 }];
    });
    setAddedSetIds((current) => [...current, id]);
  };

  return (
    <div className="fixed inset-0 z-[120] grid place-items-center bg-black/60 p-3">
      <form role="dialog" aria-modal="true" aria-labelledby="history-edit-title"
        className="max-h-[92dvh] w-full max-w-xl space-y-3 overflow-auto rounded-2xl bg-white p-5 text-sm shadow-xl dark:bg-zinc-900"
        onSubmit={async (event) => {
          event.preventDefault();
          if (saving) return;
          if (!title.trim() || !sets.every(isValidWorkoutSet)) {
            setError('Điền tên buổi tập, mức tạ từ 0 kg và số rep nguyên dương cho từng hiệp.');
            return;
          }
          setError('');
          setSaving(true);
          try {
            const saved = await onSave({
              ...session, date, title: title.trim(), note: note.trim() || undefined,
              sets: legacyAttendance && !sets.length ? session.sets : sets,
              logMode: sets.length ? 'detailed' : 'attendance',
            });
            if (saved) onClose();
            else setError('Chưa lưu được buổi tập trên thiết bị. Hãy thử lưu lại.');
          } catch {
            setError('Chưa lưu được buổi tập trên thiết bị. Hãy thử lưu lại.');
          } finally {
            setSaving(false);
          }
        }}>
        <fieldset disabled={saving} className="min-w-0 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="history-edit-title" className="text-lg font-bold">Sửa buổi tập</h2>
          <button type="button" aria-label="Đóng cửa sổ sửa buổi tập" onClick={onClose} className="grid size-11 place-items-center rounded-lg hover:bg-slate-100 dark:hover:bg-white/10">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <label className="block">Tên buổi<input required value={title} className={input} onChange={(event) => setTitle(event.target.value)} /></label>
        <label className="block">Ngày tập<input required type="date" value={date} className={input} onChange={(event) => setDate(event.target.value)} /></label>
        <label className="block">Ghi chú<textarea value={note} className={input} onChange={(event) => setNote(event.target.value)} /></label>
        {sets.map((set, index) => (
          <fieldset key={set.id || index} className="grid grid-cols-3 gap-2 rounded border border-slate-200 p-2 dark:border-zinc-700">
            <legend>
              {exerciseName(set.exerciseId)} · Hiệp {Number.isInteger(set.setIndex) && set.setIndex >= 0
                ? set.setIndex + 1 : sets.slice(0, index + 1).filter((item) => item.exerciseId === set.exerciseId).length}
            </legend>
            <div className="col-span-3">
              <label htmlFor={`history-edit-type-${index}`}>Loại hiệp</label>
              <select id={`history-edit-type-${index}`} value={set.setType ?? 'normal'} className={input} onChange={(event) => {
                const setType = setTypes.find((item) => item.value === event.target.value)?.value;
                if (setType) setSets((previous) => previous.map((item, i) => i === index ? { ...item, setType, isPr: undefined } : item));
              }}>
                {setTypes.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </div>
            <label>Kg<input className={input} type="number" inputMode="decimal" min="0" step="any" required
              value={Number.isFinite(set.weightKg) ? set.weightKg : ''}
              onChange={(event) => {
                const weightKg = event.target.valueAsNumber;
                setSets((previous) => previous.map((item, i) => i === index ? { ...item, weightKg, isPr: undefined } : item));
              }} /></label>
            <label>Rep<input className={input} type="number" inputMode="numeric" min="1" step="1" required
              value={Number.isFinite(set.reps) && set.reps > 0 ? set.reps : ''}
              onChange={(event) => {
                const reps = event.target.valueAsNumber;
                setSets((previous) => previous.map((item, i) => i === index ? { ...item, reps, isPr: undefined } : item));
              }} /></label>
            <label>RIR<input className={input} type="number" inputMode="decimal" min="0" max="10" step="any"
              value={set.rir ?? ''}
              onChange={(event) => {
                const rir = event.target.value === '' ? undefined : event.target.valueAsNumber;
                setSets((previous) => previous.map((item, i) => i === index ? {
                  ...item, rir, rpe: rir === undefined ? session.sets.find((original) => original.id === item.id)?.rpe : 10 - rir,
                } : item));
              }} /></label>
            {addedSetIds.includes(set.id) && <button type="button" className="col-span-3 justify-self-end p-2 text-xs text-rose-700 dark:text-rose-300"
              onClick={() => {
                setSets((current) => current.filter((item) => item.id !== set.id));
                setAddedSetIds((current) => current.filter((id) => id !== set.id));
              }}>Bỏ hiệp mới</button>}
          </fieldset>
        ))}
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1">
            <label htmlFor="history-edit-add-exercise">Bài tập</label>
            <select id="history-edit-add-exercise" className={input} value={exerciseId} onChange={(event) => setExerciseId(event.target.value)}>
              <option value="">Chọn bài để thêm hiệp</option>
              {exercises.map((exercise) => <option key={exercise.id} value={exercise.id}>{exercise.name}</option>)}
            </select>
          </div>
          <button type="button" disabled={!exerciseId} onClick={addSet}
            className="min-h-11 rounded border border-slate-300 px-3 font-semibold disabled:opacity-50 dark:border-zinc-600">
            Thêm hiệp
          </button>
        </div>
        {error && <p role="alert" className="text-red-600 dark:text-red-400">{error}</p>}
        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-slate-200 bg-white py-2 dark:border-zinc-700 dark:bg-zinc-900">
          <button type="button" onClick={onClose} className="rounded px-4 py-2">Hủy</button>
          <button type="submit" className="rounded bg-indigo-600 px-4 py-2 font-semibold text-white disabled:opacity-60">{saving ? 'Đang lưu…' : 'Lưu chỉnh sửa'}</button>
        </div>
        </fieldset>
      </form>
    </div>
  );
}
