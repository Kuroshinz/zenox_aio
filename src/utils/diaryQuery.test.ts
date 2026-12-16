import assert from 'node:assert/strict';
import test from 'node:test';
import { answerDiaryQuestion, type DiaryQueryData } from './diaryQuery';
const today='2026-12-12';
const data: DiaryQueryData={events:[],tasks:[],logs:[{date:'2026-12-12',weightKg:66,sleepHours:7.5,protein:135,caloriesIn:2500},{date:'2026-12-11',sleepHours:6.5,protein:120},{date:'2026-12-10',weightKg:65}],meals:[],bodyPoints:[{id:'p',date:'2026-12-12',weightKg:65.5,bodyFatPct:15,createdAt:1}],checkins:[],workouts:[
{id:'w1',title:'Upper A',date:'2026-12-11',startedAt:1,sets:[{id:'s1',exerciseId:'bench-press',setIndex:0,weightKg:60,reps:8,rir:2},{id:'s2',exerciseId:'lat-pulldown',setIndex:1,weightKg:40,reps:10,rir:1}]},
{id:'w2',title:'Upper B',date:'2026-12-08',startedAt:1,sets:[{id:'s3',exerciseId:'bench-press',setIndex:0,weightKg:55,reps:8,rpe:8}]},
{id:'w3',title:'Future',date:'2026-12-13',startedAt:1,sets:[{id:'s4',exerciseId:'bench-press',setIndex:0,weightKg:99,reps:8,rir:0}]}]};
const answer=(q:string,history:string[]=[])=>(answerDiaryQuestion(data,q,today,14,'vi',history));
test('exact exercise sets and latest session, no unrelated or future records',()=>{const a=answer('Bench Press lần gần nhất bao nhiêu kg?');assert.match(a,/60 kg × 8 reps · RIR 2/);assert.doesNotMatch(a,/40 kg|55 kg|99 kg|Cân nặng đã ghi/);assert.match(a,/11\/12\/2026/);});
test('explicit date and followup preserve exercise context',()=>{const a=answer('còn hôm qua?', ['Bench Press lần gần nhất bao nhiêu kg?']);assert.match(a,/60 kg/);assert.doesNotMatch(a,/Lat Pulldown/);assert.match(answer('Bench Press ngày 8/12'),/55 kg × 8 reps · RIR 2/);assert.match(answer('Bench Press hôm nay'),/Chưa có bản ghi/);});
test('weight prefers Body Check, sleep and macro answer own metric',()=>{assert.match(answer('Cân nặng hiện tại'),/65.5 kg \(Body Check\)/);assert.doesNotMatch(answer('Cân nặng hiện tại'),/66 kg/);assert.match(answer('Ngủ hôm qua bao lâu'),/6.5 giờ/);const a=answer('Macro hôm nay');assert.match(a,/2500 kcal · P 135 g · C — · F —/);assert.doesNotMatch(a,/120 g/);});
test('unsupported question declines rather than emitting irrelevant summary',()=>{assert.match(answer('Ai là tổng thống?'),/chưa xác định/);});

test('recurring events use the requested occurrence and omit the nutrition and workout sections', () => {
  const events: DiaryQueryData['events'] = [{
    id:'weekly', title:'Ôn tiếng Anh', startDate:'2026-12-06', endDate:'2026-12-06',
    startTime:'17:00', endTime:'18:00', allDay:false, calendarId:'study', color:'#000',
    type:'event', recurrence:'weekly', createdAt:1,
  }];
  const result = answerDiaryQuestion({...data, events}, 'Lịch ngày mai', today, 14, 'vi');
  assert.match(result, /13\/12\/2026 · 17:00–18:00 · Ôn tiếng Anh/);
  assert.doesNotMatch(result, /Dinh dưỡng|Bench Press/);
});

test('saved macro targets are dated and distinct from intake', () => {
  const result = answerDiaryQuestion({
    ...data,
    nutritionSettings: {overrides:{},tdeeOffset:0,targetSnapshots:{
      [today]:{date:today,kcal:2700,protein:145,carbs:350,fat:70,goal:'maintain'},
    }},
  }, 'Mục tiêu dinh dưỡng hôm nay', today, 14, 'vi');
  assert.match(result, /Đã ghi 2500 kcal · P 135 g/);
  assert.match(result, /Mục tiêu đã lưu 2700 kcal · P 145 g/);
  assert.doesNotMatch(result, /Tập luyện|Bench Press|Upper/);
});

test('a later same-day health log is visible to the assistant', () => {
  const result = answerDiaryQuestion({
    ...data,
    logs: [{date:today,weightKg:65.7,updatedAt:100}],
  }, 'Cân nặng hôm nay', today, 14, 'vi');
  assert.match(result, /65.7 kg \(Nhật ký sức khỏe\)/);
});

test('next-action questions use today rather than old unrelated records', () => {
  const task = {id:'today', title:'Nộp bài', categoryId:'school', status:'todo', priority:'high', dueDate:today, subtasks:[], createdAt:1} as const;
  const result = answerDiaryQuestion({
    ...data, tasks:[{...task, subtasks:[]}, {...task,id:'old',title:'Việc cũ',dueDate:'2026-12-10',subtasks:[]}],
  }, 'Tôi nên làm gì trước?', today, 14, 'vi');
  assert.match(result, /Nộp bài \[high\]/);
  assert.doesNotMatch(result, /Việc cũ|Dinh dưỡng/);
});
