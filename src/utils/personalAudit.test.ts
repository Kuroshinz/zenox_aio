import { test } from 'node:test';
import assert from 'node:assert/strict';
import { auditFindings, auditTotals, buildPersonalAudit, parseAuditResult, parseAuditSnapshot, type AuditData } from './personalAudit';
import { createAuditHandler } from '../../api/personal-audit';

const data = (): AuditData => ({ events: [], tasks: [], logs: [], workouts: [], meals: [], bodyPoints: [], checkins: [] });
const day = '2026-12-12';
test('audit excludes today/future, distinguishes attendance from detailed sets and preserves RIR zero', () => {
  const d = data();
  d.logs = [{ date: '2026-12-11', sleepHours: 8, weightKg: 70, nutritionComplete: true }, { date: day, sleepHours: 8 }];
  d.workouts = [
    { id:'a', date:'2026-12-11', title:'private', startedAt:1, logMode:'attendance', sets:[{id:'a', exerciseId:'a', setIndex:0, weightKg:50, reps:10}] },
    { id:'b', date:'2026-12-11', title:'private', startedAt:1, sets:[
      { id:'a', exerciseId:'a', setIndex:0, weightKg:0, reps:8, rir:0 },
      { id:'b', exerciseId:'a', setIndex:1, weightKg:20, reps:8, rpe:8 },
      { id:'c', exerciseId:'a', setIndex:2, weightKg:20, reps:8 },
      { id:'d', exerciseId:'a', setIndex:3, weightKg:-1, reps:8 },
    ] },
  ];
  const snapshot = buildPersonalAudit(d, day, 7);
  const totals = auditTotals(snapshot);
  assert.deepEqual([totals.workouts, totals.detailed, totals.sets, totals.missingEffort, totals.invalidSets, totals.sleep, totals.meals, totals.weight], [2,1,3,1,1,1,1,1]);
  assert.ok(!JSON.stringify(snapshot).includes('private'));
  assert.ok(auditFindings(snapshot).includes('attendanceOnly'));
});
test('audit detects actual overlapping intervals, ignores adjacent and completed tasks', () => {
  const d = data();
  d.tasks = [{ id:'a', title:'secret', categoryId:'x', status:'todo', priority:'high', dueDate:'2026-12-11', subtasks:[], createdAt:1 }];
  const event = (id:string,startTime:string,endTime:string) => ({ id, title:'secret', startTime,endTime,startDate:day,endDate:day,allDay:false, calendarId:'x', color:'#000', type:'event' as const, createdAt:1 });
  d.events = [event('1','09:00','10:00'),event('2','09:30','10:00'),event('3','10:00','11:00')];
  const snapshot = buildPersonalAudit(d, day, 14);
  assert.equal(snapshot.calendarOverlap,1);
  assert.equal(snapshot.overdueTasks,1);
});
test('server strips extra properties and rejects invalid values or hallucinated codes', () => {
  const snapshot = buildPersonalAudit(data(), day, 7);
  const parsed = parseAuditSnapshot({ ...snapshot, private: 'secret', daily: snapshot.daily.map(row=>({...row, note:'secret'})) });
  assert.deepEqual(parsed, snapshot);
  assert.equal(parseAuditSnapshot({ ...snapshot, days: 30 }), null);
  assert.equal(parseAuditSnapshot({ ...snapshot, overdueTasks:-1 }), null);
  assert.equal(parseAuditResult({ summary:'test', priorities:['invalidSets'] }, auditFindings(snapshot)),null);
});
test('endpoint disabled, validates consent and authenticated allowlist; model receives only numeric snapshot without tools', async () => {
  const snapshot = buildPersonalAudit(data(), day, 7);
  const env = { OPENAI_API_KEY:'fake', ZENOX_AI_MODEL:'fake', ZENOX_AI_FIREBASE_API_KEY:'fake', ZENOX_AI_ALLOWED_UIDS:'allowed' };
  let calls = 0; let modelBody: any;
  const stub = async (url: any, opts?: RequestInit) => {
    calls++;
    if (String(url).includes('identitytoolkit')) return Response.json({ users:[{localId:'allowed'}] });
    modelBody = JSON.parse(String(opts?.body));
    return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({summary:'Kiểm tra dữ liệu còn thiếu.',priorities:['sleepCoverage']})}]}]});
  };
  const run = async (handler: ReturnType<typeof createAuditHandler>, body: unknown, token = 'Bearer test') => {
    const response = await handler(new Request('https://zenox.example/api/personal-audit', {
      method:'POST', headers:{authorization:token, 'Content-Type':'application/json'}, body:JSON.stringify(body),
    }));
    return {status:response.status,value:await response.json()};
  };
  assert.equal((await run(createAuditHandler({},stub as typeof fetch),{})).status,503);
  const handler = createAuditHandler(env,stub as typeof fetch);
  assert.equal((await run(handler,{snapshot,lang:'vi',consent:false})).status,400);
  assert.equal((await run(handler,{snapshot,lang:'vi',consent:true},'')).status,401);
  assert.equal(calls,0);
  const response = await run(handler,{snapshot:{...snapshot,notes:'PRIVATE'},lang:'vi',consent:true});
  assert.equal(response.status,200);
  assert.equal(calls,2);
  assert.equal((await run(handler,{snapshot,lang:'vi',consent:true})).status,429);
  assert.deepEqual(modelBody.tools,[]);
  assert.equal(modelBody.store,false);
  assert.ok(!JSON.stringify(modelBody).includes('PRIVATE'));
  assert.ok(!JSON.stringify(modelBody).includes('Bearer test'));
  const forbidden = createAuditHandler(env, (async()=>Response.json({users:[{localId:'other'}]})) as typeof fetch);
  assert.equal((await run(forbidden,{snapshot,lang:'vi',consent:true})).status,403);
});
