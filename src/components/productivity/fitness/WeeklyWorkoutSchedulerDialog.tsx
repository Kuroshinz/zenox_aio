import { useEffect, useId, useRef, useState } from 'react';
import { CalendarCheck, X } from 'lucide-react';
import type { WorkoutWeekPlacement, WorkoutWeekSlot } from '../../../types/productivity';
import { formatDateString, minutesToHHmm, timeToMinutes } from '../../../utils/calendarUtils';
import { addDays, shortDate } from '../../../utils/fitnessMetrics';
import { WORKOUT_WEEKDAYS } from '../../../utils/workoutTracking';
import {
  getWorkoutSchedulingRows, getWorkoutSlotAlternatives, suggestWorkoutWeek, validateWorkoutWeek,
  type WorkoutProposal, type WorkoutSchedulingInput, type WorkoutSelection,
} from '../../../utils/weeklyWorkoutScheduler';

interface Props {
  input: WorkoutSchedulingInput;
  onClose: () => void;
  onConfirm: (
    reviewed: WorkoutSchedulingInput, placements: WorkoutWeekPlacement[],
  ) => ReturnType<typeof validateWorkoutWeek>;
}

const reasonText: Record<WorkoutProposal['reason'], string> = {
  preferred: 'Giữ ngày và giờ ưu tiên',
  shifted: 'Xếp vào khung giờ trống',
  'no-time': 'Không còn khung đủ dài theo thứ tự giáo án',
  'fixed-date-full': 'Ngày cố định không còn khung phù hợp',
  unavailable: 'Buổi này hiện không thể xếp lại',
};

const fieldClass = 'min-h-9 rounded-lg border border-white/20 bg-slate-900 px-2 text-white';
const buttonClass = 'min-h-9 rounded-lg border border-white/20 px-3 font-semibold text-white hover:bg-white/10 focus-visible:outline-emerald-300 disabled:opacity-45';
const primaryClass = 'min-h-9 rounded-lg bg-emerald-400 px-3 font-bold text-slate-950 hover:bg-emerald-300 focus-visible:outline-emerald-200 disabled:opacity-45';

export function WeeklyWorkoutSchedulerDialog({ input, onClose, onConfirm }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [dates, setDates] = useState(input.allowedDates);
  const [startTime, setStartTime] = useState(input.startTime);
  const [endTime, setEndTime] = useState(input.endTime);
  const [selections, setSelections] = useState<WorkoutSelection[]>(() =>
    getWorkoutSchedulingRows(input).filter((row) => row.available).map(({ plan, slot }) => ({
      planId: plan.id, durationMinutes: slot?.durationMinutes ?? 75, keepDate: false,
    })),
  );
  const [review, setReview] = useState<{ input: WorkoutSchedulingInput; rows: WorkoutProposal[] } | null>(null);
  const [edit, setEdit] = useState<{ planId: string; slot: WorkoutWeekSlot; alternatives: WorkoutWeekSlot[] } | null>(null);
  const [affected, setAffected] = useState<string[]>([]);
  const [feedback, setFeedback] = useState('');
  const weekdays = WORKOUT_WEEKDAYS.map((day) => ({ ...day, date: addDays(input.weekStart, day.dayIndex) }));
  const today = formatDateString(input.now);
  const rows = getWorkoutSchedulingRows(input);
  const placements = review?.rows.flatMap(({ planId, slot }) => slot ? [{ planId, slot }] : []) ?? [];
  const pending = (review?.rows.length ?? 0) - placements.length;
  const formValid = dates.length > 0 && startTime.length > 0 && endTime > startTime &&
    selections.length > 0 && selections.every(({ durationMinutes }) => Number.isInteger(durationMinutes) && durationMinutes > 0 && durationMinutes < 1440);
  const editDateAlternatives = edit?.alternatives.filter((slot) => slot.date === edit.slot.date) ?? [];
  const nearestTimes = editDateAlternatives.filter((slot, index, all) =>
    slot.startTime !== edit?.slot.startTime &&
    (timeToMinutes(slot.startTime) % 15 === 0 || index === 0 || index === all.length - 1),
  ).sort((a, b) => Math.abs(timeToMinutes(a.startTime) - timeToMinutes(edit?.slot.startTime ?? '')) -
    Math.abs(timeToMinutes(b.startTime) - timeToMinutes(edit?.slot.startTime ?? ''))).slice(0, 3);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  function openReview() {
    const snapshot = { ...input, now: new Date(), allowedDates: dates, startTime, endTime, selections };
    setReview({ input: snapshot, rows: suggestWorkoutWeek(snapshot) });
    setAffected([]);
    setEdit(null);
    setFeedback('');
  }

  function changeSelection(planId: string, patch: Partial<WorkoutSelection>) {
    setSelections((previous) => previous.map((row) => row.planId === planId ? { ...row, ...patch } : row));
  }

  function applyEdit() {
    if (!review || !edit) return;
    const updated = review.rows.map((row): WorkoutProposal =>
      row.planId === edit.planId ? { ...row, slot: edit.slot, reason: 'shifted' } : row);
    const proposed = updated.flatMap(({ planId, slot }) => slot ? [{ planId, slot }] : []);
    const result = validateWorkoutWeek(review.input, review.input, proposed);
    if (result.ok === false) {
      setAffected(result.affectedPlanIds);
      setFeedback('Khung giờ này trùng lịch, nằm ngoài giờ tập hoặc làm đổi thứ tự giáo án.');
      return;
    }
    setReview({ ...review, rows: updated });
    setEdit(null);
    setAffected([]);
    setFeedback('');
  }

  function removeFromReview(planId: string) {
    if (!review) return;
    const next = selections.filter((row) => row.planId !== planId);
    const snapshot = { ...review.input, selections: next };
    let remaining = review.rows.filter((row) => row.planId !== planId);
    let lostSlots = false;
    // Removing a confirmed row restores its previous time. Recheck affected
    // proposals while keeping the user's other edits.
    while (true) {
      const proposed = remaining.flatMap(({ planId: id, slot }) => slot ? [{ planId: id, slot }] : []);
      const result = validateWorkoutWeek(snapshot, snapshot, proposed);
      if (result.ok === true) break;
      lostSlots = true;
      remaining = remaining.map((row) => result.affectedPlanIds.includes(row.planId)
        ? { planId: row.planId, reason: 'no-time' }
        : row);
    }
    setSelections(next);
    setReview({ input: snapshot, rows: remaining });
    setEdit(null);
    setAffected([]);
    setFeedback(lostSlots ? 'Giờ cũ được giữ lại và ảnh hưởng đến đề xuất. Bạn có thể tính lại lịch cho các buổi còn chọn.' : '');
  }

  return (
    <dialog ref={dialog} aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      className="m-auto max-h-[90dvh] w-[calc(100%_-_1rem)] max-w-2xl overflow-y-auto rounded-2xl border border-white/15 bg-slate-950 p-0 text-white shadow-2xl backdrop:bg-black/70">
      <header className="flex items-start justify-between gap-3 border-b border-white/10 px-4 py-4 sm:px-6">
        <div>
          <h2 id={titleId} className="flex items-center gap-2 text-lg font-bold">
            <CalendarCheck className="size-5 text-emerald-300" aria-hidden="true" /> Xếp lịch tuần
          </h2>
          <p className="mt-1 text-sm text-slate-300">{shortDate(input.weekStart)} – {shortDate(addDays(input.weekStart, 6))}</p>
        </div>
        <button type="button" aria-label="Đóng xếp lịch tuần" onClick={onClose} className={buttonClass}><X className="size-4" /></button>
      </header>

      {!review ? (
        <form className="space-y-4 p-4 text-sm sm:p-6" onSubmit={(event) => { event.preventDefault(); if (formValid) openReview(); }}>
          <fieldset>
            <legend className="mb-2 font-semibold">Ngày có thể tập</legend>
            <div className="flex flex-wrap gap-2">
              {weekdays.map((day) => (
                <label key={day.date} className="flex items-center gap-1.5 rounded-lg border border-white/15 px-2.5 py-2 has-[:disabled]:opacity-45">
                  <input type="checkbox" checked={dates.includes(day.date)} disabled={day.date < today}
                    onChange={(event) => setDates(event.target.checked ? [...dates, day.date] : dates.filter((date) => date !== day.date))} />
                  {day.short}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap gap-3">
            <label className="grid gap-1">Từ giờ<input className={fieldClass} type="time" required value={startTime} onChange={(event) => setStartTime(event.target.value)} /></label>
            <label className="grid gap-1">Đến giờ<input className={fieldClass} type="time" required value={endTime} onChange={(event) => setEndTime(event.target.value)} /></label>
          </div>
          <fieldset className="space-y-2">
            <legend className="mb-2 font-semibold">Buổi muốn xếp</legend>
            {rows.map(({ plan, date, slot, available, active, complete }) => {
              const selected = selections.find((row) => row.planId === plan.id);
              return (
                <div key={plan.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 p-3">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={available && Boolean(selected)} disabled={!available}
                      onChange={(event) => setSelections(event.target.checked
                        ? [...selections, { planId: plan.id, durationMinutes: slot?.durationMinutes ?? 75, keepDate: false }]
                        : selections.filter((row) => row.planId !== plan.id))} />
                    <span>{plan.title}<small className="ml-2 text-slate-300">{complete ? 'Đã tập' : active ? 'Đang tập' : `${shortDate(date)}${slot ? ` · ${slot.startTime}` : ''}`}</small></span>
                  </label>
                  {available && selected && (
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="flex items-center gap-1.5"><input type="checkbox" checked={selected.keepDate}
                        aria-label={`Giữ ngày cho ${plan.title}`}
                        onChange={(event) => changeSelection(plan.id, { keepDate: event.target.checked })} /> Giữ ngày</label>
                      <label className="flex items-center gap-1.5">
                        <input className={`${fieldClass} w-20`} type="number" min="1" max="1439" step="1" required
                          aria-label={`Thời lượng của ${plan.title} (phút)`} value={selected.durationMinutes || ''}
                          onChange={(event) => changeSelection(plan.id, { durationMinutes: Number(event.target.value) })} /> phút
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
            {!rows.some((row) => row.available) && <p className="text-slate-300">Tuần này không còn buổi nào có thể xếp.</p>}
          </fieldset>
          <button type="submit" disabled={!formValid} className={primaryClass}>Xem đề xuất</button>
        </form>
      ) : (
        <section className="space-y-3 p-4 text-sm sm:p-6" aria-label="Đề xuất lịch tập">
          {feedback && <p role="alert" className="rounded-lg bg-amber-400/10 p-3 text-amber-200">{feedback}</p>}
          {review.rows.map(({ planId, slot, reason }) => {
            const title = review.input.plans.find((plan) => plan.id === planId)?.title ?? planId;
            return (
              <div key={planId} className={`space-y-2 rounded-xl border p-3 ${affected.includes(planId) ? 'border-amber-400' : 'border-white/15'}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold">{title}</h3>
                    {slot && <p className="my-0.5 font-mono text-emerald-300">{shortDate(slot.date)} · {slot.startTime}–{minutesToHHmm(timeToMinutes(slot.startTime) + slot.durationMinutes)}</p>}
                    <p className="text-slate-300">{reasonText[reason]}</p>
                  </div>
                  <div className="flex gap-2">
                    {slot && <button type="button" className={buttonClass} aria-label={`Đổi giờ ${title}`} onClick={() => {
                      const alternatives = getWorkoutSlotAlternatives(review.input, placements, planId);
                      setEdit({ planId, slot, alternatives });
                    }}>Đổi giờ</button>}
                    <button type="button" className={buttonClass} aria-label={`Bỏ chọn ${title}`} onClick={() => removeFromReview(planId)}>Bỏ chọn</button>
                  </div>
                </div>
                {edit?.planId === planId && (
                  <div className="flex flex-wrap items-end gap-2 border-t border-white/10 pt-2">
                    <label className="grid gap-1">Ngày mới
                      <select className={fieldClass} value={edit.slot.date} onChange={(event) => {
                        const choices = edit.alternatives.filter((slot) => slot.date === event.target.value);
                        const targetMinute = timeToMinutes(edit.slot.startTime);
                        const nearest = choices.reduce<WorkoutWeekSlot | undefined>((best, slot) =>
                          !best || Math.abs(timeToMinutes(slot.startTime) - targetMinute) < Math.abs(timeToMinutes(best.startTime) - targetMinute)
                            ? slot : best, undefined);
                        if (nearest) setEdit({ ...edit, slot: nearest });
                      }}>
                        {weekdays.filter((day) => edit.alternatives.some((slot) => slot.date === day.date))
                          .map((day) => <option key={day.date} value={day.date}>{day.label} · {shortDate(day.date)}</option>)}
                      </select>
                    </label>
                    <label className="grid gap-1">Giờ mới<input className={fieldClass} type="time" value={edit.slot.startTime}
                      onChange={(event) => setEdit({ ...edit, slot: { ...edit.slot, startTime: event.target.value } })} /></label>
                    <button type="button" className={primaryClass} onClick={applyEdit}>Áp dụng giờ</button>
                    <button type="button" className={buttonClass} onClick={() => { setEdit(null); setFeedback(''); setAffected([]); }}>Hủy đổi giờ</button>
                    {nearestTimes.length > 0 && <div className="flex w-full flex-wrap items-center gap-2">
                      <span className="text-slate-300">Giờ trống gần nhất</span>
                      {nearestTimes.map((slot) => <button key={slot.startTime} type="button" className={buttonClass}
                        onClick={() => setEdit({ ...edit, slot })}>{slot.startTime}</button>)}
                    </div>}
                  </div>
                )}
              </div>
            );
          })}
          <p aria-live="polite" className="text-slate-300">{placements.length} buổi sẽ lưu · {pending} buổi vẫn chờ xếp</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={buttonClass} onClick={() => { setReview(null); setEdit(null); setFeedback(''); setAffected([]); }}>Chỉnh lựa chọn</button>
            {pending > 0 && <button type="button" className={buttonClass} onClick={() => openReview()}>Tính lại đề xuất</button>}
            <button type="button" className={primaryClass} disabled={!placements.length || Boolean(edit) || affected.length > 0}
              onClick={() => {
                const result = onConfirm(review.input, placements);
                if (result.ok === false) {
                  setAffected(result.affectedPlanIds);
                  setFeedback('Lịch đã thay đổi. Hãy xem lại những buổi được đánh dấu trước khi lưu.');
                }
              }}>Lưu lịch tuần</button>
          </div>
        </section>
      )}
    </dialog>
  );
}
