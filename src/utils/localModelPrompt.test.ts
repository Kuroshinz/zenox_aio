import assert from 'node:assert/strict';
import test from 'node:test';
import { buildLocalModelInput, fitLocalModelPrompt } from './localModelPrompt';
import { chatContext, parseChatHistory, type ChatMessage } from './assistantChat';
import type { DiaryQueryData } from './diaryQuery';
const data:DiaryQueryData={events:[],tasks:[],logs:[{date:'2026-12-12',sleepHours:7,protein:135}],meals:[],bodyPoints:[{id:'p',date:'2026-12-12',weightKg:65.5,bodyFatPct:15,createdAt:1}],checkins:[],workouts:[{id:'w',title:'Upper',date:'2026-12-12',startedAt:1,sets:[{id:'s',exerciseId:'bench-press',setIndex:0,weightKg:60,reps:8,rir:2}]}]};
const history:ChatMessage[]=[{id:'q',role:'user',text:'Bench Press hôm nay?',createdAt:1,status:'local'},{id:'a',role:'local-model',text:'60 kg × 8 reps',createdAt:2},{id:'p',role:'user',text:'secret remote prompt',createdAt:3,status:'sent'},{id:'h',role:'hybrid',text:'old cloud output',createdAt:4}];
test('local model gets the actual question, bounded local history and dated evidence',()=>{const input=buildLocalModelInput(data,'Còn hôm nay?', '2026-12-12',14,'vi',history);assert.equal(input.question,'Còn hôm nay?');assert.match(input.evidence,/60 kg × 8 reps · RIR 2/);assert.doesNotMatch(input.evidence,/65\.5 kg|Dinh dưỡng/);assert.doesNotMatch(JSON.stringify(input),/secret remote prompt|old cloud output/);assert.equal(input.history.length,2);});
test('token budget drops history and context first and never silently discards question',async()=>{const input={...buildLocalModelInput(data,'Cân nặng hiện tại?', '2026-12-12',14,'vi',history),evidence:Array(15).fill('y'.repeat(500)).join('\n')};const count=async(s:string)=>Math.ceil(s.length/3);const messages=await fitLocalModelPrompt(input,count,600);assert.ok(await count(messages[0].content)+await count(messages[1].content)<=600);assert.equal(JSON.parse(messages[1].content).question,input.question);await assert.rejects(fitLocalModelPrompt(input,count,20),/context_too_long/);});
test('new local model replies and evidence survive old history parser without entering remote context',()=>{const m:ChatMessage={id:'a',role:'local-model',text:'local inference',evidence:'raw private diary',createdAt:1};const parsed=parseChatHistory(JSON.stringify([{id:'t',title:'chat',updatedAt:1,messages:[m]}]));assert.equal(parsed[0].messages[0].evidence,m.evidence);assert.deepEqual(chatContext(parsed[0].messages),[]);});

test('a greeting adds no private diary records to the prompt', () => {
  const input = buildLocalModelInput(data, 'hi', '2026-12-12', 30, 'vi', []);
  assert.equal(input.evidence, '');
  assert.doesNotMatch(input.lookup, /65\.5 kg|135 g/);
});
test('a calendar question does not pull workout or nutrition data into the prompt', () => {
  const input = buildLocalModelInput(data, 'Lịch hôm nay có gì?', '2026-12-12', 30, 'vi', history);
  assert.match(input.evidence, /Sự kiện đã ghi/);
  assert.doesNotMatch(input.evidence, /Bench Press|Dinh dưỡng|Cân nặng/);
});
