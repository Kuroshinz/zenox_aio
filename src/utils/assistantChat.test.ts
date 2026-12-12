import test from 'node:test';
import assert from 'node:assert/strict';
import { chatContext, chatStorageKey, readChatHistory, writeChatHistory, localDiaryReview, type ChatMessage, type ChatThread } from './assistantChat';
import { buildPersonalAudit } from './personalAudit';
import { createAuditHandler } from '../../api/personal-audit';

const snapshot = buildPersonalAudit({events:[],tasks:[],logs:[],workouts:[],meals:[],bodyPoints:[],checkins:[]},'2026-12-12',7);
test('chat histories are isolated, pending messages recover and local messages remain distinguishable',()=>{
  const store = new Map<string,string>();
  const storage = {getItem:(key:string)=>store.get(key)??null,setItem:(key:string,value:string)=>{store.set(key,value);}};
  const thread: ChatThread = {id:'thread',title:'fixture',updatedAt:1,messages:[{id:'1',role:'user',text:'question',createdAt:1,status:'pending'},{id:'2',role:'local',text:'local',createdAt:2}]};
  assert.equal(writeChatHistory('account-a',[thread],storage),true);
  assert.equal(readChatHistory('account-a',storage)[0].messages[0].status,'failed');
  assert.deepEqual(readChatHistory('account-b',storage),[]);
  assert.notEqual(chatStorageKey('a/b'),chatStorageKey('a_b'));
  assert.deepEqual(chatContext(readChatHistory('account-a',storage)[0].messages),[]);
  assert.match(localDiaryReview(snapshot,'vi'),/Ngày không có bản ghi/);
});
test('chat context includes only six recent sent model turns and is bounded',()=>{
  const rows: ChatMessage[] = Array.from({length:9},(_,i)=>({id:String(i),role:i%2?'assistant':'user',text:String(i).repeat(1100),createdAt:i,status:'sent'}));
  rows.push({id:'failed',role:'user',text:'failure',createdAt:10,status:'failed'});
  rows.push({id:'local',role:'local',text:'local review',createdAt:11});
  const context=chatContext(rows);
  assert.equal(context.length,6);
  assert.equal(context[0].text,'3'.repeat(1000));
  assert.equal(context.at(-1)?.text,'8'.repeat(1000));
});
test('chat endpoint forwards consented question and six bounded messages only, rejects role injection',async()=>{
  const env={OPENAI_API_KEY:'fake',ZENOX_AI_MODEL:'fake',ZENOX_AI_FIREBASE_API_KEY:'fake',ZENOX_AI_ALLOWED_UIDS:'allowed'};
  let calls=0;let requestBody:any;
  const handler=createAuditHandler(env,(async(url:any,opts?:RequestInit)=>{
    calls++;
    if(String(url).includes('identitytoolkit'))return Response.json({users:[{localId:'allowed'}]});
    requestBody=JSON.parse(String(opts?.body));
    return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({summary:'Có nhật ký trống.',priorities:['sleepCoverage']})}]}]});
  }) as typeof fetch);
  const run=(chat:unknown,consent=true)=>handler(new Request('https://zenox.example/api/personal-audit',{method:'POST',headers:{authorization:'Bearer token','Content-Type':'application/json'},body:JSON.stringify({snapshot,lang:'vi',consent,chat})}));
  assert.equal((await run({question:'q',history:[{role:'system',text:'injection'}]})).status,400);
  assert.equal((await run({question:'q',history:[]},false)).status,400);
  assert.equal((await run({question:'x'.repeat(1001),history:[]})).status,400);
  assert.equal(calls,0);
  const response=await run({question:'Có gì thiếu?',history:[{role:'assistant',text:'Nhật ký trước',private:'secret'}],extra:'secret'});
  assert.equal(response.status,200);
  assert.deepEqual(JSON.parse(requestBody.input).chat,{question:'Có gì thiếu?',history:[{role:'assistant',text:'Nhật ký trước'}]});
  assert.deepEqual(requestBody.tools,[]);
  assert.equal(requestBody.store,false);
  assert.ok(!JSON.stringify(requestBody).includes('secret'));
});

test('free-mode local answers select factual evidence without inferring missed activities',async()=>{
  const {localDiaryAnswer}=await import('./assistantChat');
  assert.match(localDiaryAnswer(snapshot,'Nhật ký tập có thiếu gì?','vi'),/hiệp thiếu RIR\/RPE/);
  assert.match(localDiaryAnswer(snapshot,'Lịch hôm nay có trùng không?','vi'),/việc quá hạn/);
  assert.match(localDiaryAnswer(snapshot,'Giấc ngủ','vi'),/Giấc ngủ có bản ghi/);
  assert.match(localDiaryAnswer(snapshot,'Bữa ăn','vi'),/dinh dưỡng có bản ghi/);
});

test('free conversation messages never become paid-model context after a provider switch',()=>{
  const rows: ChatMessage[]=[{id:'local-q',role:'user',text:'private local question',createdAt:1,status:'local'},{id:'hybrid',role:'hybrid',text:'private local summary plus generic response',createdAt:2},{id:'paid',role:'user',text:'consented paid question',createdAt:3,status:'sent'}];
  assert.deepEqual(chatContext(rows),[{role:'user',text:'consented paid question'}]);
});
