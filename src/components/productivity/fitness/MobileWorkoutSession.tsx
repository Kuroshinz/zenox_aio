import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, Check, ChevronDown, ChevronLeft, ChevronRight, Disc, Dumbbell, History, List, Plus, Timer, X } from 'lucide-react';
import { calculateBarbellPlates, exerciseById, EXERCISES } from '../../../utils/fitnessMetrics';
import { collectCompletedWorkoutSets, isValidWorkoutSet, workoutSetRir } from '../../../utils/workoutTracking';
import { firstEditableWorkoutSet, previousLoggedSet, completedSetComparison, adjustMobileLoad, canFillMobileSet, hasPendingWorkoutSet, MOBILE_LOAD_INCREMENTS, mobileLoadIncrement, mobileWorkoutFocusIndex, reconcileMobileNumericDraft, nextSetProgression, previousMatchingMobileSet, previousRoutineWorkout, HISTORY_PAGE_SIZE, recentExerciseWorkouts, summarizeWorkout } from '../../../utils/mobileWorkout';
import { usePersistentState } from '../../../hooks/usePersistentState';
import type { SetLog } from '../../../types/productivity';
import type { LiveWorkoutSessionViewProps } from './LiveWorkoutSessionView';
import './mobileWorkout.css';

const mobileQuery = '(max-width: 767px), (max-width: 950px) and (pointer: coarse)';
function subscribeMobile(listener: () => void) {
  const query = window.matchMedia(mobileQuery);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}
export function useMobileWorkoutLayout() {
  return useSyncExternalStore(subscribeMobile, () => window.matchMedia(mobileQuery).matches, () => false);
}

type Props = LiveWorkoutSessionViewProps & {
  restReady?: boolean;
  restNextLabel?: string;
  restPreset?: number;
  onResetRestPreset: () => void;
  onStartCustomRest: (seconds: number) => void;
  onReviewFinish: (rpe?: number) => void;
  onApplyPreviousExercise: (exerciseId: string, sets: ReadonlyMap<number, SetLog>) => void;
  onUpdateSessionNote: (note: string) => void;
  onSelectExercise: (exerciseId: string) => void;
};

function clock(seconds: number) {
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
}

function NumericField({ value, label, decimal, disabled, inputRef, onNext, onChange }: {
  value: number;
  label: string;
  decimal?: boolean;
  disabled: boolean;
  inputRef?: Ref<HTMLInputElement>;
  onNext?: () => void;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => {
    setDraft(current => reconcileMobileNumericDraft(current, value));
  }, [value]);
  return (
    <input ref={inputRef} aria-label={label} inputMode={decimal ? 'decimal' : 'numeric'}
      enterKeyHint={onNext ? 'next' : 'done'} disabled={disabled}
      value={draft ?? String(value)} onFocus={(event) => event.currentTarget.select()} onBlur={() => setDraft(null)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        if (onNext) onNext();
        else event.currentTarget.blur();
      }}
      onChange={(event) => {
        const input = event.target.value;
        if (!(decimal ? /^\d*[.,]?\d*$/ : /^\d*$/).test(input)) return;
        setDraft(input);
        if (input === '') return;
        const next = Number(input.replace(',', '.'));
        if (Number.isFinite(next)) onChange(next);
      }} />
  );
}

function SetNumericFields({ index, weightKg, reps, completed, vi, onUpdate }: {
  index: number;
  weightKg: number;
  reps: number;
  completed: boolean;
  vi: boolean;
  onUpdate: (weightKg: number, reps: number) => void;
}) {
  const repsInput = useRef<HTMLInputElement>(null);
  return <>
    <NumericField value={weightKg} decimal disabled={completed} label={(vi ? 'Tạ hiệp ' : 'Weight set ') + (index + 1)}
      onNext={() => repsInput.current?.focus()} onChange={(value) => onUpdate(value, reps)} />
    <NumericField value={reps} inputRef={repsInput} disabled={completed} label={'Reps ' + (index + 1)}
      onChange={(value) => onUpdate(weightKg, value)} />
  </>;
}

const RIR_OPTIONS = [0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 9, 10];

export function MobileWorkoutSession(props: Props) {
  const { activeSession: session, workoutSessions, customExercises = [], restSecondsLeft, restReady, restNextLabel, elapsedSeconds, lang, prs } = props;
  const vi = lang !== 'en';
  const [sheet, setSheet] = useState<'rest' | 'review' | 'cancel' | 'queue' | 'exercises' | 'plates' | 'progress' | 'note' | 'history'>();
  const [focusedSet, setFocusedSet] = useState<string>();
  const [sameRoutine, setSameRoutine] = usePersistentState('gcal_workout_mobile_history_same_routine', false);
  const [rpe, setRpe] = useState<number>();
  const [search, setSearch] = useState('');
  const [swap, setSwap] = useState(false);
  const [barWeight, setBarWeight] = useState(20);
  const [storedIncrement, setIncrement] = usePersistentState<number>('gcal_workout_mobile_load_increment', 2.5);
  const increment = mobileLoadIncrement(storedIncrement);
  const content = useRef<HTMLDivElement>(null);
  const workoutDialog = useRef<HTMLDialogElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const prescriptions = session.prescriptions;
  const index = mobileWorkoutFocusIndex(session);
  const current = prescriptions[index];
  const id = current?.exerciseId ?? '';
  const setSelected = props.onSelectExercise;
  const exerciseName = (exerciseId: string) => exerciseById(exerciseId, customExercises)?.name ?? exerciseId;
  const logged = useMemo(() => collectCompletedWorkoutSets(session), [session]);
  const totals = useMemo(() => summarizeWorkout(logged), [logged]);
  const previous = useMemo(() => previousRoutineWorkout(session, workoutSessions), [session, workoutSessions]);
  const previousStats = previous && summarizeWorkout(previous.sets);
  const [historyLimit, setHistoryLimit] = useState(HISTORY_PAGE_SIZE);
  const visibleLimit = sheet === 'history' ? historyLimit : HISTORY_PAGE_SIZE;
  const historyWindow = useMemo(() => id ? recentExerciseWorkouts(workoutSessions, {
    exerciseId: id, date: session.date, before: session.startedAt,
    routineId: sameRoutine === true ? session.planned.id : undefined,
  }, visibleLimit + 1) : [], [visibleLimit, workoutSessions, id, sameRoutine, session.startedAt, session.date, session.planned.id]);
  const history = historyWindow.slice(0, HISTORY_PAGE_SIZE);
  const lastExercise = history[0];
  const lastSets = lastExercise?.sets;
  const rows = Array.from({ length: current?.sets ?? 0 }, (_, i) => session.sets[id + '-' + i]);
  const pendingIndex = rows.findIndex((set) => set && !set.completed && (set.setType ?? 'normal') === 'normal');
  const progressionMatch = previousMatchingMobileSet(history, pendingIndex, rows[pendingIndex]);
  const progressionHistory = progressionMatch?.workout;
  const progressionBaseline = progressionMatch?.set;
  const progression = current && progressionBaseline
    ? nextSetProgression(current, progressionBaseline, increment) : undefined;
  const canApplyLast = lastSets && rows.some((set, i) => canFillMobileSet(set, lastSets.get(i)));
  const nextSetIndex = rows.findIndex((set) => set && !set.completed);
  const nextSet = rows[nextSetIndex];
  const focusedIndex = rows.findIndex((set, i) => set && !set.completed && focusedSet === id + '-' + i);
  const quickSetIndex = focusedIndex < 0 ? nextSetIndex : focusedIndex;
  const plateTarget = nextSet?.weightKg ?? rows[0]?.weightKg ?? 0;
  const resumeSet = sheet === 'review' ? firstEditableWorkoutSet(session) : undefined;
  const restSet = sheet === 'rest' && restNextLabel ? firstEditableWorkoutSet(session, index) : undefined;
  const scrollToSet = useRef(false);
  const jumpToSet = (target: { exerciseId: string; index: number }) => {
    scrollToSet.current = true;
    setSelected(target.exerciseId);
    setFocusedSet(target.exerciseId + '-' + target.index);
    setSheet(undefined);
  };
  const totalSets = prescriptions.reduce((sum, item) => sum + item.sets, 0);
  const allCurrentDone = rows.length > 0 && rows.every((set) => Boolean(set?.completed));
  const nextPendingExercise = useMemo(() => {
    const hasPending = (item: typeof prescriptions[number]) => hasPendingWorkoutSet(session, item);
    return prescriptions.find((item, pos) => pos > index && hasPending(item))
      ?? prescriptions.find((item) => item.exerciseId !== id && hasPending(item));
  }, [prescriptions, index, id, session.sets]);
  const bestCurrentE1rm = useMemo(() => {
    let best = 0;
    for (const row of rows) {
      if (!row?.completed || row.weightKg <= 0 || row.reps <= 0) continue;
      const e1rm = row.reps === 1 ? row.weightKg : Math.round(row.weightKg * (1 + row.reps / 30) * 10) / 10;
      if (e1rm > best) best = e1rm;
    }
    return best;
  }, [rows]);
  const plateBreakdown = useMemo(() => calculateBarbellPlates(plateTarget, barWeight), [plateTarget, barWeight]);

  useEffect(() => {
    content.current?.scrollTo({ top: 0 });
  }, [id]);
  useEffect(() => {
    if (sheet || !scrollToSet.current) return;
    scrollToSet.current = false;
    content.current?.querySelector('.zw-set[data-next="true"]')?.scrollIntoView({ block: 'center' });
  }, [sheet, id]);
  // Initialize a cursor for legacy drafts (or a removed exercise) without rewriting logged sets.
  useEffect(() => {
    if (id && session.focusedExerciseId !== id) setSelected(id);
  }, [id, session.focusedExerciseId, setSelected]);
  useLayoutEffect(() => {
    const element = workoutDialog.current;
    if (!element) return;
    element.showModal();
    return () => element.close();
  }, []);
  useEffect(() => {
    const element = dialog.current;
    if (!sheet || !element) return;
    element.showModal();
    return () => element.close();
  }, [sheet]);
  const move = (direction: number) => setSelected(prescriptions[index + direction]?.exerciseId ?? id);
  const reorder = (direction: 'up' | 'down') => {
    setSelected(id);
    props.onMoveExercise?.(index, direction);
  };
  const openPicker = (replace: boolean) => { setSearch(''); setSwap(replace); setSheet('exercises'); };
  const extraRest = (
    <button type="button" aria-label={vi ? 'Nghỉ thêm 30 giây' : 'Rest another 30 seconds'}
      onClick={() => props.onStartCustomRest(30)}>+30s</button>
  );
  const restAdjustments = [-15, 15].map((seconds) => {
    const label = seconds < 0
      ? (vi ? 'Giảm 15 giây nghỉ' : 'Subtract 15 seconds of rest')
      : (vi ? 'Thêm 15 giây nghỉ' : 'Add 15 seconds of rest');
    return <button key={seconds} type="button" aria-label={label} onClick={() => props.onAdjustRestTimer(seconds)}>
      {seconds < 0 ? '−15s' : '+15s'}
    </button>;
  });
  const dismissRest = () => {
    props.onSkipRestTimer();
    setSheet(undefined);
  };

  return createPortal(
    <dialog ref={workoutDialog} className="zw-live" data-workout-focus
      aria-label={vi ? 'Buổi tập đang diễn ra' : 'Active workout'}
      onCancel={(event) => event.preventDefault()}>
      <header className="zw-header">
        <button type="button" className="zw-touch" aria-label={vi ? 'Thu nhỏ buổi tập' : 'Minimize workout'} onClick={props.onMinimize}><ArrowLeft size={20} /></button>
        <div className="zw-heading">
          <strong>{session.planned.title}</strong>
          <small><Timer size={13} aria-hidden="true" />{clock(elapsedSeconds)}</small>
        </div>
        <button type="button" className="zw-finish" disabled={!logged.length} onClick={() => setSheet('review')}>{vi ? 'Xong' : 'Finish'}</button>
        <div className="zw-workout-progress">
          <progress aria-label={vi ? 'Tiến độ buổi tập' : 'Workout progress'} value={logged.length} max={totalSets || 1} />
          <span>{logged.length}/{totalSets} {vi ? 'hiệp' : 'sets'}</span>
        </div>
      </header>
      {(restSecondsLeft != null || restReady) && (
        <div className="zw-rest-banner" data-ready={restReady === true}>
          <div className="zw-rest-meta">
            {restReady ? <Check size={18} aria-hidden="true" /> : <Timer size={18} aria-hidden="true" />}
            <div>
              <strong role="status">{restReady ? (vi ? 'Hết giờ nghỉ' : 'Rest complete') : (vi ? 'Đang nghỉ' : 'Resting')}</strong>
            </div>
          </div>
          {restSecondsLeft != null && <time className="zw-rest-clock" dateTime={`PT${restSecondsLeft}S`}>{clock(restSecondsLeft)}</time>}
          <div className="zw-rest-btns">
            {restSecondsLeft != null ? restAdjustments : extraRest}
            <button type="button" className="zw-rest-skip" onClick={props.onSkipRestTimer}>
              {restReady ? (vi ? 'Đã hiểu' : 'Dismiss') : (vi ? 'Bỏ qua' : 'Skip')}
            </button>
          </div>
          {restNextLabel && <p className="zw-rest-next" title={restNextLabel}>{vi ? 'Tiếp:' : 'Next:'} {restNextLabel}</p>}
        </div>
      )}
      <div ref={content} className="zw-content">
        {current ? <>
          <section className="zw-exercise-panel" aria-labelledby="zw-current-exercise">
            <div className="zw-exercise-controls">
              <button type="button" className="zw-queue-trigger" aria-label={vi ? 'Danh sách bài tập' : 'Exercise list'} onClick={() => setSheet('queue')}>
                <List size={16} aria-hidden="true" />{vi ? 'Bài' : 'Exercise'} {index + 1}/{prescriptions.length}
              </button>
              <div className="zw-exercise-actions">
                {plateTarget >= 20 && <button type="button" className="zw-touch" aria-label={vi ? 'Tính đĩa tạ' : 'Plate calculator'} onClick={() => setSheet('plates')}>
                  <Disc size={19} aria-hidden="true" />
                </button>}
                <button type="button" className="zw-touch" aria-label={vi ? 'Lịch sử các hiệp' : 'Set history'} onClick={() => { setHistoryLimit(HISTORY_PAGE_SIZE); setSheet('history'); }}>
                  <History size={20} aria-hidden="true" />
                </button>
              </div>
            </div>
            <h2 id="zw-current-exercise">{exerciseName(id)}</h2>
            <p className="zw-exercise-target">{current.sets} {vi ? 'hiệp' : 'sets'} × {current.reps} reps
              {current.rpe > 0 && ' · RIR ' + Math.max(0, 10 - current.rpe)}
              {current.restSeconds > 0 && ' · ' + current.restSeconds + 's'}</p>
          </section>
          <div className="zw-set-grid zw-labels" aria-hidden="true"><span>{vi ? 'Hiệp' : 'Set'}</span><span>kg</span><span>Reps</span><span>RIR</span><span /></div>
          {rows.map((set, i) => {
            if (!set) return null;
            const rir = workoutSetRir(set);
            const comparison = completedSetComparison(history, i, set);
            const previous = previousMatchingMobileSet(history, i, set);
            const previousRir = previous && workoutSetRir(previous.set);
            const previousLabel = previous && `${previous.set.weightKg} kg × ${previous.set.reps}${previousRir != null ? ' · RIR ' + previousRir : ''} · ${previous.workout.date}`;
            const prevSet = i === quickSetIndex ? previousLoggedSet(rows, i) : undefined;
            return (
              <div key={id + '-' + i} className="zw-set" data-completed={set.completed} data-next={i === quickSetIndex}
                onFocusCapture={(event) => {
                  if (!set.completed && (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)) {
                    setFocusedSet(id + '-' + i);
                  }
                }}>
                <div className="zw-set-grid">
                  <button type="button" className="zw-set-type" disabled={set.completed}
                    aria-label={(vi ? 'Đổi loại hiệp ' : 'Change set type ') + (i + 1)} onClick={() => props.onCycleSetType(id, i)}>
                    {set.setType === 'warmup' ? 'W' : set.setType === 'dropset' ? 'D' : set.setType === 'failure' ? 'F' : i + 1}
                  </button>
                  <SetNumericFields index={i} weightKg={set.weightKg} reps={set.reps} completed={set.completed} vi={vi}
                    onUpdate={(weightKg, reps) => props.onUpdateSet(id, i, weightKg, reps)} />
                  <div className="zw-rir">
                    <select aria-label={'RIR ' + (i + 1)} disabled={set.completed} value={rir ?? ''}
                      onChange={(event) => {
                        const value = event.currentTarget.value;
                        props.onUpdateRir(id, i, value === '' ? undefined : Number(value));
                      }}>
                      <option value="" aria-label={vi ? 'Bỏ trống RIR' : 'Leave RIR blank'}>–</option>
                      {RIR_OPTIONS.map(n => <option key={n} value={n}>{n}</option>)}
                      {rir != null && !RIR_OPTIONS.includes(rir) && <option value={rir}>{rir}</option>}
                    </select>
                    {!set.completed && <ChevronDown size={12} aria-hidden="true" />}
                  </div>
                  <button type="button" className="zw-log" aria-pressed={set.completed} disabled={!set.completed && !isValidWorkoutSet(set)}
                    aria-label={(set.completed ? (vi ? 'Hoàn tác hiệp ' : 'Undo set ') : (vi ? 'Ghi hiệp ' : 'Log set ')) + (i + 1)}
                    onClick={() => {
                      if (set.completed) setFocusedSet(id + '-' + i);
                      props.onToggleSet(id, i, current.restSeconds);
                    }}><Check size={21} aria-hidden="true" /></button>
                </div>
                {i === quickSetIndex && (
                  <div className="zw-steppers">
                    <button type="button" onClick={() => props.onUpdateSet(id, i, adjustMobileLoad(set.weightKg, -increment), set.reps)}>−{increment}kg</button>
                    <button type="button" onClick={() => props.onUpdateSet(id, i, adjustMobileLoad(set.weightKg, increment), set.reps)}>+{increment}kg</button>
                    <button type="button" onClick={() => props.onUpdateSet(id, i, set.weightKg, Math.max(0, set.reps - 1))}>−1 rep</button>
                    <button type="button" onClick={() => props.onUpdateSet(id, i, set.weightKg, set.reps + 1)}>+1 rep</button>
                    {prevSet && (
                      <button type="button" className="zw-copy-prev" onClick={() => props.onUpdateSet(id, i, prevSet.weightKg, prevSet.reps)}>
                        {vi ? "Dùng hiệp" : "Copy set"} {prevSet.number} · {prevSet.weightKg} kg × {prevSet.reps}
                      </button>
                    )}
                  </div>
                )}
                {comparison && <p className="zw-prev-caption">
                  <span>{vi ? 'So với' : 'vs'} {comparison.date}</span>
                  <strong>{comparison.delta}</strong>
                </p>}
                {previous && (i === quickSetIndex ? <button type="button" className="zw-last zw-previous-fill"
                  aria-label={vi ? `Điền tạ và reps hiệp ${i + 1} từ lần trước` : `Fill weight and reps for set ${i + 1} from previous workout`}
                  onClick={() => props.onApplyPreviousWorkoutSet(id, i, previous.set)}>
                  <span>{vi ? 'Dùng tạ/reps lần trước' : 'Use previous weight/reps'}</span><strong>{previousLabel}</strong>
                </button> : <p className="zw-prev-caption"><span>{vi ? 'Lần trước' : 'Previous'}</span> <strong>{previousLabel}</strong></p>)}
              </div>
            );
          })}
          {allCurrentDone && nextPendingExercise && (
            <div className="zw-next-banner">
              <div>
                <span>{vi ? 'Xong bài hiện tại' : 'Exercise complete'}</span>
                <strong>{vi ? 'Tiếp theo:' : 'Up next:'} {exerciseName(nextPendingExercise.exerciseId)}</strong>
                <small>{nextPendingExercise.sets} {vi ? 'hiệp' : 'sets'} × {nextPendingExercise.reps} reps</small>
              </div>
              <button type="button" onClick={() => setSelected(nextPendingExercise.exerciseId)}>
                {vi ? 'Sang bài tiếp' : 'Next'} <ArrowRight size={16} />
              </button>
            </div>
          )}
          {allCurrentDone && !nextPendingExercise && logged.length >= totalSets && (
            <div className="zw-next-banner zw-next-complete">
              <div>
                <span>{vi ? 'Hoàn thành buổi tập' : 'Workout complete'}</span>
                <strong>{vi ? 'Đã ghi đủ toàn bộ hiệp!' : 'All sets logged!'}</strong>
              </div>
              <button type="button" onClick={() => setSheet('review')}>
                {vi ? 'Tổng kết' : 'Finish'} <Check size={16} />
              </button>
            </div>
          )}
          <div className="zw-actions">
            <button type="button" onClick={() => props.onAddSet(id)}>{vi ? 'Thêm hiệp' : 'Add set'}</button>
            {rows.length > 1 && !rows.at(-1)?.completed && <button type="button" onClick={() => props.onRemoveSet(id, rows.length - 1)}>{vi ? 'Bỏ hiệp cuối' : 'Remove last set'}</button>}
            {(canApplyLast || progression) && <button type="button" onClick={() => setSheet('progress')}>{vi ? 'Mục tiêu hiệp' : 'Set targets'}</button>}
          </div>
          <details className="zw-more"><summary>{vi ? 'Tùy chọn buổi tập' : 'Workout options'}</summary>
            <label className="zw-bar-weight">
              {vi ? 'Bước tăng/giảm tạ' : 'Weight step'}
              <select aria-label={vi ? 'Bước tăng/giảm tạ' : 'Weight step'} value={increment} onChange={event => setIncrement(mobileLoadIncrement(Number(event.target.value)))}>
                {MOBILE_LOAD_INCREMENTS.map(kg => <option key={kg} value={kg}>{kg} kg</option>)}
              </select>
            </label>
            <div className="zw-actions">
              {props.onSwapExercise && !rows.some((row) => row?.completed) && <button type="button" onClick={() => openPicker(true)}>{vi ? 'Đổi bài' : 'Swap exercise'}</button>}
              {props.onMoveExercise && prescriptions.length > 1 && <>
                <button type="button" disabled={index === 0} onClick={() => reorder('up')}>{vi ? 'Đưa bài lên' : 'Move exercise up'}</button>
                <button type="button" disabled={index === prescriptions.length - 1} onClick={() => reorder('down')}>{vi ? 'Đưa bài xuống' : 'Move exercise down'}</button>
              </>}
              <button type="button" onClick={() => setSheet('note')}>{vi ? 'Ghi chú buổi tập' : 'Workout note'}</button>
              <button type="button" onClick={() => setSheet('plates')}>{vi ? 'Tính đĩa tạ' : 'Plate calculator'}</button>
              <button type="button" onClick={() => setSheet('cancel')}>{vi ? 'Hủy buổi' : 'Discard workout'}</button>
            </div>
          </details>
        </> : <button type="button" onClick={() => openPicker(false)}>{vi ? 'Thêm bài tập' : 'Add exercise'}</button>}
      </div>
      <nav className="zw-dock" aria-label={vi ? 'Điều khiển buổi tập' : 'Workout controls'}>
        <button type="button" disabled={index === 0} onClick={() => move(-1)}><ChevronLeft size={20} />{vi ? 'Bài trước' : 'Previous'}</button>
        <button type="button" className={restSecondsLeft != null ? 'zw-rest-active' : ''} aria-label={vi ? 'Đồng hồ nghỉ' : 'Rest timer'} onClick={() => setSheet('rest')}>
          <Timer size={19} aria-hidden="true" />
          {restSecondsLeft != null ? clock(restSecondsLeft) : vi ? 'Nghỉ' : 'Rest'}
        </button>
        <button type="button" disabled={index >= prescriptions.length - 1} onClick={() => move(1)}>{vi ? 'Bài sau' : 'Next'}<ChevronRight size={20} /></button>
      </nav>
      {sheet && <dialog ref={dialog} className="zw-sheet" aria-label={vi ? 'Tùy chọn tập luyện' : 'Workout options'}
        onCancel={(event) => { event.preventDefault(); event.stopPropagation(); setSheet(undefined); }}>
        <button type="button" className="zw-sheet-close" aria-label={vi ? 'Đóng' : 'Close'} onClick={() => setSheet(undefined)}><X size={20} /></button>
        {sheet === 'queue' && <>
          <h2>{vi ? 'Danh sách bài tập' : 'Exercise list'}</h2>
          <ol className="zw-queue">
            {prescriptions.map((item, position) => {
              const done = Array.from({ length: item.sets }, (_, i) => session.sets[item.exerciseId + '-' + i])
                .filter((set) => set?.completed && isValidWorkoutSet(set)).length;
              return <li key={item.exerciseId}>
                <button type="button" aria-current={item.exerciseId === id ? 'step' : undefined} onClick={() => {
                  setSelected(item.exerciseId);
                  setSheet(undefined);
                }}>
                  <span>{done === item.sets ? <Check size={17} aria-label={vi ? 'Đã xong' : 'Complete'} /> : position + 1}</span>
                  <strong>{exerciseName(item.exerciseId)}</strong>
                  <small>{done}/{item.sets} {vi ? 'hiệp' : 'sets'}</small>
                </button>
              </li>;
            })}
          </ol>
          <button type="button" className="zw-primary" onClick={() => openPicker(false)}>{vi ? 'Thêm bài tập' : 'Add exercise'}</button>
        </>}
        {sheet === 'history' && <>
          <h2>{vi ? 'Lịch sử các hiệp' : 'Set history'}</h2>
          <p className="zw-muted">{exerciseName(id)}</p>
          {(prs[id] || bestCurrentE1rm > 0) && <p className="zw-exercise-stats zw-muted">
            {prs[id] && <span>{vi ? 'Kỷ lục' : 'Best set'} · {prs[id].weightKg} kg × {prs[id].reps}</span>}
            {bestCurrentE1rm > 0 && <span>e1RM · {bestCurrentE1rm} kg</span>}
          </p>}
          <div className="zw-actions" role="group" aria-label={vi ? 'Nguồn hiệp trước' : 'Previous set source'}>
            <button type="button" aria-pressed={sameRoutine !== true} onClick={() => { setHistoryLimit(HISTORY_PAGE_SIZE); setSameRoutine(false); }}>{vi ? 'Mọi giáo án' : 'All routines'}</button>
            <button type="button" aria-pressed={sameRoutine === true} onClick={() => { setHistoryLimit(HISTORY_PAGE_SIZE); setSameRoutine(true); }}>{vi ? 'Giáo án này' : 'This routine'}</button>
          </div>
          {!history.length && <p className="zw-muted">{vi ? 'Chưa có hiệp đã ghi trong phạm vi này.' : 'No sets logged in this scope.'}</p>}
          <ul className="zw-history-list">
            {historyWindow.slice(0, visibleLimit).map((workout) => <li key={workout.id}>
              <strong>{workout.title}</strong>
              <time dateTime={workout.date}>{workout.date}</time>
              <ol>{[...workout.sets].sort(([a], [b]) => a - b).map(([i, set]) => {
                const rir = workoutSetRir(set);
                const currentRow = rows[i];
                const difference = currentRow?.completed && completedSetComparison([workout], i, currentRow);
                const label = (vi ? 'Hiệp ' : 'Set ') + (i + 1);
                return <li key={i}>
                  <div className="zw-history-set">
                    <span>{label}{set.setType === 'warmup' ? ' · W' : set.setType === 'dropset' ? ' · D' : set.setType === 'failure' ? ' · F' : ''}</span>
                    <strong>{set.weightKg} kg × {set.reps}{rir != null ? ' · RIR ' + rir : ''}</strong>
                  </div>
                  {difference && <p className="zw-muted">
                    {vi ? 'Buổi này so với hiệp trên' : 'Current vs above'} · {difference.delta}
                  </p>}
                  {canFillMobileSet(rows[i], set) && <button type="button" className="zw-last"
                    aria-label={vi ? `Điền hiệp ${i + 1} từ ${workout.title}, ${workout.date}` : `Fill set ${i + 1} from ${workout.title}, ${workout.date}`}
                    onClick={() => {
                      props.onApplyPreviousWorkoutSet(id, i, set);
                      jumpToSet({ exerciseId: id, index: i });
                    }}>
                    {vi ? "Điền tạ/reps vào hiệp " : "Fill weight/reps into set "}{i + 1}
                  </button>}
                </li>;
              })}</ol>
            </li>)}
          </ul>
          {historyWindow.length > visibleLimit && <button type="button" className="zw-primary"
            onClick={() => setHistoryLimit(limit => limit + HISTORY_PAGE_SIZE)}>
            {vi ? 'Xem thêm buổi cũ' : 'Show older workouts'}
          </button>}
          {props.onInspectExercise && <button type="button" className="zw-primary" onClick={() => {
            setSheet(undefined);
            props.onInspectExercise?.(id);
          }}>{vi ? 'Xem biểu đồ và kỷ lục' : 'View charts and records'}</button>}
        </>}
        {sheet === 'review' && <>
          <h2>{vi ? 'Tổng kết buổi tập' : 'Workout summary'}</h2>
          {logged.length < totalSets && <p className="zw-muted">
            {vi ? `Còn ${totalSets - logged.length} hiệp chưa ghi. Lưu buổi tập sẽ chỉ lưu các hiệp đã ghi.`
              : `${totalSets - logged.length} sets remain. Saving records the sets you logged.`}
          </p>}
          {resumeSet && <button type="button" className="zw-last" onClick={() => jumpToSet(resumeSet)}>
            {vi ? 'Ghi tiếp' : 'Resume'} · {exerciseName(resumeSet.exerciseId)} · {vi ? 'Hiệp' : 'Set'} {resumeSet.index + 1}
          </button>}
          <div className="zw-review">
            {([['exercises', vi ? 'Bài' : 'Exercises'], ['sets', vi ? 'Hiệp chính' : 'Working sets'], ['reps', 'Reps'], ['volume', vi ? 'Tổng tải (kg)' : 'Volume (kg)']] as const).map(([key, label]) => {
              const delta = previousStats ? Math.round((totals[key] - previousStats[key]) * 10) / 10 : null;
              return <div key={key}><span>{label}</span><strong>{totals[key].toLocaleString(lang)}{delta !== null && <small>{delta > 0 ? '+' : ''}{delta.toLocaleString(lang)}</small>}</strong></div>;
            })}
          </div>
          {previous && <p className="zw-muted">{vi ? 'So với buổi cùng giáo án' : 'Compared with the same routine'} · {previous.date}</p>}
          <h3>{vi ? 'Độ nặng cả buổi (RPE)' : 'Session effort (RPE)'}</h3>
          <div className="zw-rpe">{Array.from({ length: 10 }, (_, i) => <button type="button" key={i} aria-pressed={rpe === i + 1} onClick={() => setRpe(i + 1)}>{i + 1}</button>)}</div>
          <label className="zw-note">
            {vi ? 'Ghi chú buổi tập' : 'Workout note'}
            <textarea rows={2} maxLength={500} value={session.note ?? ''} onChange={(event) => props.onUpdateSessionNote(event.target.value)} />
          </label>
          <button type="button" className="zw-primary" onClick={() => props.onReviewFinish(rpe)}>{rpe ? (vi ? 'Lưu buổi tập' : 'Save workout') : (vi ? 'Lưu, bỏ qua RPE' : 'Save without RPE')}</button>
        </>}
        {sheet === 'note' && <>
          <h2>{vi ? 'Ghi chú buổi tập' : 'Workout note'}</h2>
          <textarea className="zw-note-input" aria-label={vi ? 'Ghi chú buổi tập' : 'Workout note'} rows={4} maxLength={500}
            value={session.note ?? ''} onChange={(event) => props.onUpdateSessionNote(event.target.value)} />
        </>}
        {sheet === 'progress' && <>
          <h2>{vi ? 'Mục tiêu hiệp' : 'Set targets'}</h2>
          {progression && progressionBaseline && progressionHistory && <>
            <h3>{vi ? 'Đề xuất cho hiệp' : 'Suggestion for set'} {pendingIndex + 1}</h3>
            <p className="zw-muted">{vi ? 'Lần trước' : 'Previous'} ({progressionHistory.date}) · {progressionBaseline.weightKg} kg × {progressionBaseline.reps}</p>
            {progression.weightKg > progressionBaseline.weightKg && <label className="zw-bar-weight">
              {vi ? 'Mức tăng tải' : 'Load increment'}
              <select value={increment} onChange={(event) => setIncrement(mobileLoadIncrement(Number(event.target.value)))}>
                {MOBILE_LOAD_INCREMENTS.map((kg) => <option key={kg} value={kg}>{kg} kg</option>)}
              </select>
            </label>}
            <button type="button" className="zw-primary" onClick={() => {
              props.onUpdateSet(id, pendingIndex, progression.weightKg, progression.reps);
              setSheet(undefined);
            }}>{vi ? 'Điền' : 'Fill'} {progression.weightKg} kg × {progression.reps}</button>
          </>}
          {canApplyLast && lastExercise && <div className="zw-actions">
            <button type="button" onClick={() => {
              props.onApplyPreviousExercise(id, lastExercise.sets);
              setSheet(undefined);
            }}>{vi ? 'Dùng tạ và reps lần trước' : 'Use previous weights and reps'} · {lastExercise.date}</button>
          </div>}
        </>}
        {sheet === 'rest' && <>
          <h2 aria-live="polite">{restReady ? (vi ? 'Hết giờ nghỉ' : 'Rest complete') : (vi ? 'Đồng hồ nghỉ' : 'Rest timer')}</h2>
          {restNextLabel && <p className="zw-muted">{restNextLabel}</p>}
          {restSet && <button type="button" className="zw-last" onClick={() => jumpToSet(restSet)}>
            {vi ? 'Đến hiệp tiếp theo' : 'Go to next set'} · {exerciseName(restSet.exerciseId)} · {restSet.index + 1}
          </button>}
          {props.restPreset !== undefined && <div className="zw-actions">
            <button type="button" onClick={props.onResetRestPreset}>
              {vi ? `Đang dùng ${props.restPreset}s · Về mức giáo án` : `Using ${props.restPreset}s · Use plan rest`}
            </button>
          </div>}
          {restSecondsLeft != null ? <>
            <p className="zw-countdown">{clock(restSecondsLeft)}</p>
            <div className="zw-actions">{restAdjustments}
              <button type="button" onClick={dismissRest}>{vi ? 'Bỏ qua' : 'Skip'}</button>
            </div>
          </> : restReady ? (
            <div className="zw-actions">
              {extraRest}
              <button type="button" onClick={dismissRest}>{vi ? 'Đã hiểu' : 'Dismiss'}</button>
            </div>
          ) : <>
            <p className="zw-muted">{vi ? 'Mức nhanh áp dụng cho các hiệp sau trong buổi này.' : 'Quick durations also apply to later sets in this workout.'}</p>
            <div className="zw-actions">{[30, 60, 90, 120, 180, 300].map((seconds) =>
              <button type="button" key={seconds} onClick={() => { props.onStartRestPreset(seconds); setSheet(undefined); }}>{seconds}s</button>)}</div>
            <form className="zw-custom-rest" onSubmit={(event) => {
              event.preventDefault();
              const seconds = Number(new FormData(event.currentTarget).get('seconds'));
              props.onStartCustomRest(seconds);
              setSheet(undefined);
            }}>
              <label htmlFor="zw-custom-rest-seconds">{vi ? 'Chỉ lượt nghỉ này (giây)' : 'This rest only (seconds)'}</label>
              <input id="zw-custom-rest-seconds" name="seconds" type="number" inputMode="numeric" required min={1} max={3600} />
              <button type="submit">{vi ? 'Bắt đầu' : 'Start'}</button>
            </form>
          </>}
        </>}
        {sheet === 'cancel' && <>
          <h2>{vi ? 'Hủy buổi tập này?' : 'Discard this workout?'}</h2>
          <p className="zw-muted">{vi ? 'Các hiệp trong buổi đang tập sẽ bị bỏ.' : 'Sets in this active workout will be discarded.'}</p>
          <button type="button" className="zw-primary" onClick={props.onCancelSession}>{vi ? 'Xác nhận hủy' : 'Discard workout'}</button>
        </>}
        {sheet === 'exercises' && <>
          <h2>{swap ? (vi ? 'Đổi bài tập' : 'Swap exercise') : (vi ? 'Thêm bài tập' : 'Add exercise')}</h2>
          <input className="zw-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} aria-label={vi ? 'Tìm bài tập' : 'Find exercise'} placeholder={vi ? 'Tìm bài tập' : 'Find exercise'} />
          <ul className="zw-picker">{[...customExercises, ...EXERCISES].filter((exercise) =>
            !prescriptions.some((item) => item.exerciseId === exercise.id) && exercise.name.toLowerCase().includes(search.trim().toLowerCase()),
          ).slice(0, 25).map((exercise) => <li key={exercise.id}><button type="button" onClick={() => {
            if (swap) props.onSwapExercise?.(id, exercise.id);
            else props.onAddExercise(exercise.id);
            setSelected(exercise.id);
            setSheet(undefined);
          }}><Dumbbell size={15} />{exercise.name}</button></li>)}</ul>
        </>}
        {sheet === 'plates' && <>
          <h2>{vi ? 'Đĩa tạ mỗi bên' : 'Plates per side'} · {plateTarget} kg</h2>
          <label className="zw-bar-weight">{vi ? 'Thanh đòn' : 'Bar weight'} <select value={barWeight} onChange={(e) => setBarWeight(Number(e.target.value))}>{[10, 15, 20].map((weight) => <option key={weight} value={weight}>{weight} kg</option>)}</select></label>
          <div className="zw-plates-visual" aria-label={vi ? 'Đĩa tạ gợi ý' : 'Recommended plates'}>
            <span className="zw-bar-core">{barWeight}kg</span>
            {plateBreakdown.platesPerSide.length > 0 ? plateBreakdown.platesPerSide.flatMap((plate) =>
              Array.from({ length: plate.count }, (_, idx) => (
                <span key={`${plate.plateKg}-${idx}`} className="zw-plate-chip" style={{ backgroundColor: plate.color }}>
                  {plate.plateKg}
                </span>
              ))
            ) : <span className="zw-muted">{vi ? 'Chỉ dùng thanh đòn' : 'Bar only'}</span>}
          </div>
          <p className="zw-muted">
            {plateBreakdown.platesPerSide.map((plate) => plate.count + ' × ' + plate.plateKg + ' kg').join(' + ') || '—'}
            {plateBreakdown.remainderKg > 0 ? ` (${vi ? 'lệch' : 'remainder'} ${plateBreakdown.remainderKg} kg)` : ''}
          </p>
        </>}
      </dialog>}
    </dialog>,
    document.body,
  );
}
