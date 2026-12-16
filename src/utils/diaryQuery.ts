import type { CtgPeriodizedRoadmap, Exercise, GoalItem, GoalProgress, HabitItem, NutritionSettings, PlannedSession } from '../types/productivity';
import type { AuditData, AuditDays } from './personalAudit';
import { addDays, EXERCISES, startOfWeek } from './fitnessMetrics';
import { dailyMacroIntake, isUsableDailyTarget } from './dailyMacroTargets';
import { isLegacyQuickWorkoutLog, isValidWorkoutSet, plannedWorkoutDates, workoutSetRir } from './workoutTracking';

import { doesEventOccurOnDate, formatDateString } from './calendarUtils';

export type DiaryQueryData = AuditData & {
  customExercises?: Exercise[];
  plannedSessions?: PlannedSession[];
  roadmap?: CtgPeriodizedRoadmap | null;
  goals?: GoalItem[];
  goalProgress?: GoalProgress[];
  habits?: HabitItem[];
  nutritionSettings?: NutritionSettings;
};
type Topic = 'workout' | 'weight' | 'sleep' | 'nutrition' | 'tasks' | 'calendar' | 'checkin' | 'activity' | 'habits' | 'plans';
const fold = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g,'d').replace(/[^a-z0-9]+/g,' ').trim();
const contains = (text: string, term: string) => (` ${text} `).includes(` ${term} `);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const fmt = (v: number) => String(Math.round(v * 100) / 100);
const dateLabel = (date: string) => date.split('-').reverse().join('/');
const patterns: Record<Topic, RegExp> = {
  workout: /\b(tap|gym|hiep|rir|rpe|reps|ta|workout|training|sets|pr|ky luc)\b/,
  weight: /\b(can nang|can hien tai|can hom nay|can hom qua|can bao nhieu|bao nhieu kg|weight|bodyweight|tang can|giam can)\b/,
  sleep: /\b(ngu|giac ngu|sleep|phuc hoi|recovery)\b/,
  nutrition: /\b(an|bua|dinh duong|macro|calo|calories|kcal|protein|dam|carb|carbs|fat|beo|meal|nutrition|food)\b/,
  tasks: /\b(cong viec|nhiem vu|deadline|qua han|tasks?|overdue)\b/,
  calendar: /\b(lich|su kien|calendar|schedule|trung gio)\b/,
  checkin: /\b(check in|checkin|check ins|kiem tra tuan)\b/,
  activity: /\b(buoc chan|buoc|steps|nuoc|water)\b/,
  habits: /\b(thoi quen|habit|habits|streak)\b/,
  plans: /\b(lo trinh|giao an|muc tieu|roadmap|plan|goals?)\b/,
};
function dateRange(question: string, today: string, days: AuditDays, latest: boolean) {
  const q = fold(question);
  const explicit = question.match(/\b(\d{4}-\d{2}-\d{2})\b/)?.[1] ?? (()=>{const m=question.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/);return m?`${m[3]??today.slice(0,4)}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`:undefined})();
  if (explicit) {if (!Number.isNaN(Date.parse(explicit)) && new Date(explicit+'T00:00:00Z').toISOString().slice(0,10)===explicit) return {start:explicit,end:explicit,latest:false};return null;}
  if (/\b(hom qua|yesterday)\b/.test(q)) return {start:addDays(today,-1),end:addDays(today,-1),latest:false};
  if (/\b(ngay mai|tomorrow)\b/.test(q)) return {start:addDays(today,1),end:addDays(today,1),latest:false};
  if (/\b(hom nay|today)\b/.test(q)) return {start:today,end:today,latest:false};
  if (/\b(thang nay|this month|thang truoc|last month)\b/.test(q)) {
    const first = today.slice(0, 7) + '-01';
    if (/\b(thang truoc|last month)\b/.test(q)) {
      const end = addDays(first, -1);
      return { start: end.slice(0, 7) + '-01', end, latest: false };
    }
    return { start: first, end: today, latest: false };
  }
  const requested = q.match(/\b(\d{1,3})\s*(ngay|days|tuan|weeks)\b/);
  if (requested) {const n=Number(requested[1])*(/tuan|weeks/.test(requested[2])?7:1);if(n>0&&n<=90)return {start:addDays(today,1-n),end:today,latest:false};}
  if (/\b(tuan nay|this week|tuan truoc|last week)\b/.test(q)) {const weekday=(new Date(today+'T12:00:00Z').getUTCDay()+6)%7;const monday=addDays(today,-weekday);return /tuan truoc|last week/.test(q)?{start:addDays(monday,-7),end:addDays(monday,-1),latest:false}:{start:monday,end:today,latest:false};}
  return {start:latest?'0000-01-01':addDays(today,1-days),end:today,latest};
}

/** Local-only retrieval of explicit records. Never pass this output or question to a free model. */
export function answerDiaryQuestion(data: DiaryQueryData, question: string, today: string, days: AuditDays, lang: 'vi'|'en', previousQuestions: string[] = []): string {
  const vi=lang==='vi', q=fold(question);
  const exercises=[...EXERCISES,...(data.customExercises??[])];
  const exerciseMatches=(text:string)=>exercises.filter(e=>contains(text,fold(e.name))||contains(text,fold(e.id))).sort((a,b)=>b.name.length-a.name.length);
  let exercise=exerciseMatches(q)[0];
  let topics=(Object.keys(patterns) as Topic[]).filter(k=>patterns[k].test(q));
  if(exercise&&!topics.includes('workout'))topics.push('workout');
  const asksTrainingPlan = /\b(lich tap|tap gi|buoi tap nao|training schedule|what should i train)\b/.test(q);
  if (asksTrainingPlan && !exercise) {
    topics = topics.filter(topic => topic !== 'workout' && topic !== 'calendar');
    if (!topics.includes('plans')) topics.push('plans');
  }
  // "Lịch sử" is not necessarily a calendar query; exercise name is more specific.
  if(exercise&&contains(q,'lich su'))topics=topics.filter(t=>t!=='calendar');
  if(topics.includes('workout')&&topics.includes('weight')&&!/\b(can nang|bodyweight|weight change|tang can|giam can)\b/.test(q))topics=topics.filter(t=>t!=='weight');
  const followup=/^(con |the con |roi |va |what about |how about )/.test(q)||/^(hom qua|hom nay|yesterday|today|tuan truoc|tuan nay)$/.test(q);
  if(followup&&!topics.length){for(const prev of [...previousQuestions].reverse()){const p=fold(prev);exercise=exerciseMatches(p)[0];topics=(Object.keys(patterns) as Topic[]).filter(k=>patterns[k].test(p));if(exercise){topics=['workout'];}if(topics.length)break;}}
  const dailyReview = /\b(tom tat|tong ket|nhin lai|review|recap|summary)\b/.test(q);
  const asksNextAction = /\b(nen lam gi|viec gi truoc|uu tien gi|what should i do|what should i prioritize)\b/.test(q);
  if (dailyReview && !topics.length) topics = ['calendar', 'tasks', 'workout', 'nutrition', 'sleep', 'habits', 'activity'];
  if (asksNextAction && !topics.length) topics = ['calendar', 'tasks', 'habits'];
  if (topics.includes('plans') && topics.includes('nutrition')) topics = topics.filter(topic => topic !== 'plans');
  if (!topics.length) return vi?'Mình chưa xác định được dữ liệu bạn muốn xem. Bạn có thể hỏi cụ thể tên bài tập, tạ/reps/RIR, cân nặng, macro, giấc ngủ, check-in, lịch hoặc nhiệm vụ (kèm ngày nếu cần). Mình chỉ sử dụng dữ liệu Zenox.':'I cannot identify the requested records. Ask about an exercise, weights/reps/RIR, body weight, macros, sleep, check-ins, calendar or tasks, optionally with a date. I only use Zenox records.';
  const latest=!asksTrainingPlan && (/\b(gan nhat|lan cuoi|hien tai|bay gio|latest|last session|current)\b/.test(q)||Boolean(exercise&&!/\b(lich su|history|tuan|ngay|days|weeks|pr|ky luc)\b/.test(q))||(topics.length===1&&topics[0]==='weight'&&!/\b(tuan|ngay|days|weeks|tang|giam|trend)\b/.test(q)));
  const explicitTime = /\b(hom nay|hom qua|ngay mai|tuan|thang|today|yesterday|tomorrow|week|month|days)\b|\d{1,4}[/-]\d{1,2}/.test(q);
  const range = asksNextAction && !explicitTime
    ? { start: today, end: today, latest: false }
    : dateRange(question,today,days,latest && !topics.includes('calendar'));
  if (!range) return vi?'Ngày bạn nhập không hợp lệ. Hãy nhập ngày theo dạng DD/MM hoặc YYYY-MM-DD.':'The entered date is invalid. Use DD/MM or YYYY-MM-DD.';
  const inRange=(d:string)=>d>=range.start&&d<=range.end;
  const period=range.latest?(vi?'Bản ghi gần nhất':'Latest records'):`${dateLabel(range.start)}${range.end===range.start?'':` – ${dateLabel(range.end)}`}`;
  const missing=vi?'Chưa có bản ghi phù hợp; không thể kết luận từ dữ liệu trống.':'No matching record; missing data is not evidence of an activity being skipped.';
  const sections:string[]=[];
  for(const topic of topics){
    if(topic==='workout'){
      const sessions=data.workouts.filter(w=>inRange(w.date)&&(!exercise||w.sets?.some(s=>s.exerciseId===exercise.id))).sort((a,b)=>b.date.localeCompare(a.date)||b.startedAt-a.startedAt);
      const rows=range.latest?sessions.slice(0,1):sessions;
      const detail=rows.filter(w=>!isLegacyQuickWorkoutLog(w));
      const valid=detail.flatMap(w=>(w.sets??[]).filter(s=>!exercise||s.exerciseId===exercise.id)).filter(isValidWorkoutSet).filter(s=>s.setType!=='warmup');
      const lines=rows.slice(0,8).map(w=>{
        const sets=(w.sets??[]).filter(s=>!exercise||s.exerciseId===exercise.id).filter(isValidWorkoutSet);
        if(isLegacyQuickWorkoutLog(w)||!sets.length)return `${dateLabel(w.date)} · ${w.title}: ${vi?'chưa có chi tiết hiệp':'no detailed sets'}`;
        return `${dateLabel(w.date)} · ${w.title}\n`+sets.slice(0,exercise?15:8).map(s=>`  ${exercises.find(e=>e.id===s.exerciseId)?.name??s.exerciseId} · ${vi?'hiệp':'set'} ${s.setIndex+1}: ${fmt(s.weightKg)} kg × ${s.reps} reps · RIR ${workoutSetRir(s)??'—'}${s.rir == null && workoutSetRir(s) != null ? (vi ? ' (ước tính từ RPE)' : ' (estimated from RPE)') : ''}${s.setType==='warmup'?(vi?' (khởi động)':' (warm-up)'):''}`).join('\n')+(sets.length>(exercise?15:8)?`\n  … +${sets.length-(exercise?15:8)} ${vi?'hiệp':'sets'}`:'');
      });
      const max=valid.reduce<number|undefined>((best,s)=>best===undefined||s.weightKg>best?s.weightKg:best,undefined);
      const record=exercise&&/\b(pr|ky luc|nang nhat|max)\b/.test(q)&&max!==undefined?`\n${vi?'Tạ cao nhất trong khoảng này':'Highest logged weight in this period'}: ${fmt(max)} kg.`:'';
      sections.push(`${vi?'Tập luyện':'Training'}${exercise?` — ${exercise.name}`:''}\n${rows.length?`${rows.length} ${vi?'buổi có bản ghi':'logged sessions'}, ${valid.length} ${vi?'hiệp làm việc hợp lệ':'valid working sets'}, ${valid.filter(s=>workoutSetRir(s)===undefined).length} ${vi?'hiệp thiếu RIR/RPE':'sets missing RIR/RPE'}.\n${lines.join('\n')}${rows.length>8?'\n…':''}${record}`:missing}`);
    } else if(topic==='weight'){
      const byDate=new Map<string,{value:number;source:string;timestamp:number}>();
      for(const l of data.logs)if(inRange(l.date)&&finite(l.weightKg)&&l.weightKg>0){const t=l.updatedAt??0;if(t>=(byDate.get(l.date)?.timestamp??-1))byDate.set(l.date,{value:l.weightKg,source:vi?'Nhật ký sức khỏe':'Health log',timestamp:t});}
      for(const b of data.bodyPoints)if(inRange(b.date)&&finite(b.weightKg)&&b.weightKg>0){const t=b.updatedAt??b.createdAt,prior=byDate.get(b.date);if(!prior||t>=prior.timestamp)byDate.set(b.date,{value:b.weightKg,source:'Body Check',timestamp:t});}
      const rows=[...byDate].sort(([a],[b])=>b.localeCompare(a));const shown=range.latest?rows.slice(0,1):rows.slice(0,10);
      sections.push(`${vi?'Cân nặng đã ghi':'Recorded weight'}\n${shown.length?shown.map(([d,v])=>`${dateLabel(d)}: ${fmt(v.value)} kg (${v.source})`).join('\n'):missing}${!range.latest&&rows.length>1?`\n${vi?'Thay đổi giữa hai lần đo đầu/cuối':'Change between first and last measurements'}: ${fmt(rows[0][1].value-rows.at(-1)![1].value)} kg (${rows.length} ${vi?'ngày có đo':'recorded days'}).`:''}`);
    } else if(topic==='sleep'){
      const rows=data.logs.filter(l=>inRange(l.date)&&finite(l.sleepHours)&&l.sleepHours>0&&l.sleepHours<=24).sort((a,b)=>b.date.localeCompare(a.date));const shown=range.latest?rows.slice(0,1):rows.slice(0,10);
      sections.push(`${vi?'Giấc ngủ có bản ghi':'Recorded sleep'}\n${shown.length?shown.map(l=>`${dateLabel(l.date)}: ${fmt(l.sleepHours!)} ${vi?'giờ':'h'}`).join('\n')+(!range.latest?`\n${vi?'Trung bình các ngày có ghi':'Average on recorded days'}: ${fmt(rows.reduce((n,l)=>n+l.sleepHours!,0)/rows.length)} ${vi?'giờ':'h'} (${rows.length} ${vi?'ngày':'days'}).`:''):missing}`);
    } else if(topic==='nutrition'){
      const targets = data.nutritionSettings?.targetSnapshots ?? {};
      const dates=[...new Set([...data.meals.map(m=>m.date),...data.logs.map(l=>l.date),...Object.keys(targets)])].filter(inRange).sort().reverse();
      const rows = dates.flatMap(date => {
        const log = data.logs.filter(l => l.date === date).sort((a,b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0];
        const intake = dailyMacroIntake(data.meals, date, log);
        const saved = targets[date];
        const target = saved && isUsableDailyTarget(saved) ? saved : undefined;
        const hasIntake = [intake.kcal, intake.protein, intake.carbs, intake.fat].some(finite);
        return hasIntake || target ? [{date, intake, target, hasIntake, complete: log?.nutritionComplete === true}] : [];
      });
      const shown = rows.slice(0, range.latest ? 1 : dailyReview ? 3 : 10);
      const macros = (x: {kcal?: number; protein?: number; carbs?: number; fat?: number}) => {
        const value = (amount: number | undefined, unit: string) => finite(amount) ? fmt(amount) + ' ' + unit : '—';
        return value(x.kcal, 'kcal') + ' · P ' + value(x.protein, 'g') + ' · C ' + value(x.carbs, 'g') + ' · F ' + value(x.fat, 'g');
      };
      const lines = shown.map(({date, intake, target, hasIntake, complete}) => {
        const parts = [];
        if (hasIntake) parts.push((vi ? 'Đã ghi ' : 'Logged ') + macros(intake) + (complete ? '' : vi ? ' (chưa xác nhận đủ ngày)' : ' (day not marked complete)'));
        if (target) parts.push((vi ? 'Mục tiêu đã lưu ' : 'Saved target ') + macros(target));
        return dateLabel(date) + ': ' + parts.join(' · ');
      });
      sections.push((vi ? 'Dinh dưỡng (calo / đạm / carb / béo)' : 'Nutrition (calories / protein / carbs / fat)') + '\n' + (lines.join('\n') || missing));
    } else if(topic==='tasks'){
      const overdue = /\b(qua han|overdue)\b/.test(q);
      const completed = /\b(da xong|da lam|hoan thanh|completed|finished|done)\b/.test(q) && !/\b(chua|not)\b/.test(q);
      const rows = data.tasks.flatMap(task => {
        const date = completed ? (task.completedAt ? formatDateString(new Date(task.completedAt)) : undefined) : task.dueDate;
        if (!date || (task.status === 'completed') !== completed || !(overdue ? date < today : inRange(date))) return [];
        return [{ date, title: task.title, priority: task.priority }];
      }).sort((a,b) => a.date.localeCompare(b.date));
      sections.push(`${vi?(overdue?'Nhiệm vụ quá hạn':completed?'Nhiệm vụ đã hoàn thành':'Nhiệm vụ chưa hoàn thành'):(overdue?'Overdue tasks':completed?'Completed tasks':'Open tasks')}: ${rows.length}\n${rows.slice(0,12).map(t=>`${dateLabel(t.date)} · ${t.title}${asksNextAction ? ' [' + t.priority + ']' : ''}`).join('\n')|| (vi?'Không có mục phù hợp.':'No matching entries.')}${rows.length>12?'\n…':''}`);
    } else if(topic==='calendar'){
      const dates = [];
      for (let date = range.latest ? today : range.start; date <= range.end; date = addDays(date, 1)) dates.push(date);
      const rows = dates.flatMap(date => data.events.filter(event => doesEventOccurOnDate(event, date))
        .map(event => ({ ...event, occurrenceDate: date })))
        .sort((a,b) => a.occurrenceDate.localeCompare(b.occurrenceDate) || a.startTime.localeCompare(b.startTime));
      const overlap: string[]=[];
      if (/\b(trung|overlap|conflict)\b/.test(q)) {const timed=rows.filter(e=>!e.allDay&&!e.isCompleted&&e.type!=='reminder'&&e.startDate===e.endDate&&e.startTime<e.endTime);for(let i=0;i<timed.length;i++)for(let j=i+1;j<timed.length;j++){const a=timed[i],b=timed[j];if(a.id!==b.id&&a.occurrenceDate===b.occurrenceDate&&a.startTime<b.endTime&&b.startTime<a.endTime)overlap.push(`${dateLabel(a.occurrenceDate)} · ${a.title} / ${b.title}`);}}
      const conflict=/\b(trung|overlap|conflict)\b/.test(q)?`\n${vi?'Cặp sự kiện cùng ngày có giờ trùng':'Same-day timed overlaps'}: ${overlap.length}${overlap.length?'\n'+overlap.slice(0,8).join('\n'):''}`:'';
      sections.push(`${vi?'Sự kiện đã ghi trong Lịch':'Recorded calendar events'}: ${rows.length}\n${rows.slice(0,12).map(e=>`${dateLabel(e.occurrenceDate)} · ${e.allDay?(vi?'Cả ngày':'All day'):`${e.startTime}–${e.endTime}`} · ${e.title}`).join('\n')||missing}${rows.length>12?'\n…':''}${conflict}`);
    } else if (topic === 'activity') {
      const water = /\b(nuoc|water)\b/.test(q);
      const steps = /\b(buoc|steps)\b/.test(q);
      const rows = data.logs.filter(log => inRange(log.date)).sort((a,b) => b.date.localeCompare(a.date));
      const lines = rows.flatMap(log => {
        const values = [];
        if ((steps || !water) && finite(log.steps)) values.push(fmt(log.steps) + (vi ? ' bước' : ' steps'));
        if ((water || !steps) && finite(log.waterMl)) values.push(fmt(log.waterMl) + ' ml' + (vi ? ' nước' : ' water'));
        return values.length ? [dateLabel(log.date) + ': ' + values.join(' · ')] : [];
      });
      sections.push((vi ? 'Vận động và nước uống' : 'Activity and water') + '\n'
        + (lines.slice(0, range.latest ? 1 : dailyReview ? 3 : 10).join('\n') || missing));
    } else if (topic === 'habits') {
      const rows = (data.habits ?? []).slice(0, 12).map(habit => {
        const done = [...new Set(habit.completedDates)].filter(inRange).sort().reverse();
        return habit.title + ': ' + done.length + (vi ? ' ngày đã đánh dấu' : ' days marked done')
          + (done.length ? ' (' + done.slice(0, 7).map(dateLabel).join(', ') + ')' : '');
      });
      sections.push((vi ? 'Thói quen' : 'Habits') + '\n' + (rows.join('\n') || missing));
    } else if (topic === 'plans') {
      const phase = data.roadmap?.phases.find(p => p.id === data.roadmap?.activePhaseId);
      const roadmap = data.roadmap && [data.roadmap.title, phase &&
        phase.name + ' (' + phase.startDate + ' – ' + phase.endDate + ')'].filter(Boolean).join(' · ');
      const goals = (data.goals ?? []).slice(0, 8).map(goal => {
        const progress = data.goalProgress?.find(p => p.goalId === goal.id);
        return goal.title + (goal.targetDate ? ' · ' + dateLabel(goal.targetDate) : '')
          + (progress ? ' · ' + progress.completedTasks + '/' + progress.totalTasks + (vi ? ' nhiệm vụ' : ' tasks') : '');
      });
      const plans = data.plannedSessions ?? [];
      const weeks = [];
      for (let week = startOfWeek(range.latest ? today : range.start); week <= range.end; week = addDays(week, 7)) weeks.push(week);
      const dated = asksTrainingPlan ? weeks.flatMap(week => plannedWorkoutDates(plans, week, addDays))
        .filter(item => inRange(item.date)).sort((a,b) => a.date.localeCompare(b.date))
        : plans.map(session => ({ session, date: '' }));
      const programs = dated.slice(0, 8).map(({ session: plan, date }) => (date ? dateLabel(date) + ' · ' : '') + plan.title + ': '
        + plan.prescriptions.slice(0, 8).map(p => (exercises.find(ex => ex.id === p.exerciseId)?.name ?? p.exerciseId)
          + ' ' + p.sets + ' × ' + p.reps).join(', '));
      sections.push((vi ? 'Mục tiêu và kế hoạch đã lưu' : 'Saved goals and plans') + '\n'
        + ((asksTrainingPlan ? programs : [roadmap, ...goals, ...programs]).filter(Boolean).join('\n') || missing));
    } else {
      const rows=data.checkins.filter(c=>inRange(c.weekEnd)).sort((a,b)=>b.weekEnd.localeCompare(a.weekEnd));const shown=range.latest?rows.slice(0,1):rows.slice(0,8);
      sections.push(`Check-in\n${shown.length?shown.map(c=>`${dateLabel(c.weekStart)} – ${dateLabel(c.weekEnd)} · ${vi?'buổi tập':'workouts'} ${c.completedWorkoutsCount}/${c.plannedWorkoutsCount} · Macro ${fmt(c.macroAdherencePct)}% · ${vi?'cân nặng TB':'avg weight'} ${finite(c.avgWeightKg)?`${fmt(c.avgWeightKg)} kg`:'—'}`).join('\n'):missing}`);
    }
  }
  return `${period} · ${vi?'Nguồn: nhật ký Zenox':'Source: Zenox diary'}\n\n${sections.join('\n\n')}`;
}
