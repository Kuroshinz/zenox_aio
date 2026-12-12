import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuditHandler } from '../../api/personal-audit';
import { buildPersonalAudit } from './personalAudit';

const snapshot = buildPersonalAudit({events:[],tasks:[],logs:[],workouts:[],meals:[],bodyPoints:[],checkins:[]}, '2026-12-12', 7);
const env = { GEMINI_API_KEY:'synthetic-secret', ZENOX_AI_PROVIDER:'gemini', ZENOX_AI_GEMINI_MODE:'paid', ZENOX_AI_MODEL:'gemini-test', ZENOX_AI_FIREBASE_API_KEY:'fake', ZENOX_AI_ALLOWED_UIDS:'adult-fixture', ZENOX_AI_GEMINI_PAID_CONFIRMED:'true', ZENOX_AI_GEMINI_ADULT_ONLY:'true' };
const req = (body:unknown) => new Request('https://zenox.example/api/personal-audit', { method:'POST', headers:{authorization:'Bearer fixture-token','Content-Type':'application/json'}, body:JSON.stringify(body) });
const payload = { snapshot, lang:'vi', consent:true, provider:'gemini', chat:{question:'Nhật ký có thiếu gì?', history:[]} };
test('Gemini status is non-sensitive, fails closed without paid adult-only attestation, and rejects stale provider consent',async()=>{
  let requests=0;
  const stub=(async()=>{requests++;throw Error('Unexpected upstream request');}) as typeof fetch;
  const noPaid=createAuditHandler({...env,ZENOX_AI_GEMINI_PAID_CONFIRMED:'false'},stub);
  assert.deepEqual(await (await noPaid(new Request('https://zenox.example/api/personal-audit'))).json(),{provider:'gemini',configured:false});
  assert.equal((await noPaid(req(payload))).status,503);
  const noAdult=createAuditHandler({...env,ZENOX_AI_GEMINI_ADULT_ONLY:'false'},stub);
  assert.equal((await noAdult(req(payload))).status,503);
  const handler=createAuditHandler(env,stub);
  assert.deepEqual(await (await handler(new Request('https://zenox.example/api/personal-audit'))).json(),{provider:'gemini',configured:true});
  assert.equal((await handler(req({...payload,provider:'openai'}))).status,409);
  assert.equal((await handler(req({...payload,provider:undefined}))).status,409);
  assert.equal((await handler(req({...payload,consent:false}))).status,400);
  assert.equal(requests,0);
});
test('Gemini uses header key, structured outputs and only consented allowlisted input, no search or Firebase token',async()=>{
  let calls=0;let modelBody:any;
  const handler=createAuditHandler(env,(async(url:any,opts?:RequestInit)=>{
    calls++;
    if(String(url).includes('identitytoolkit'))return Response.json({users:[{localId:'adult-fixture'}]});
    assert.equal(String(url),'https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent');
    assert.equal(new Headers(opts?.headers).get('x-goog-api-key'),'synthetic-secret');
    assert.equal(new Headers(opts?.headers).get('authorization'),null);
    modelBody=JSON.parse(String(opts?.body));
    return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{thought:true,text:'private thought'},{text:JSON.stringify({summary:'Có ngày chưa ghi dữ liệu.',priorities:['sleepCoverage']})}]}}]});
  }) as typeof fetch);
  const response=await handler(req({...payload,snapshot:{...snapshot,note:'private-record'}}));
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{summary:'Có ngày chưa ghi dữ liệu.',priorities:['sleepCoverage']});
  assert.equal(calls,2);
  assert.equal(modelBody.tools,undefined);
  assert.equal(modelBody.generationConfig.responseMimeType,'application/json');
  assert.ok(!JSON.stringify(modelBody).includes('private-record'));
  assert.ok(!JSON.stringify(modelBody).includes('fixture-token'));
  assert.ok(!JSON.stringify(modelBody).includes('synthetic-secret'));
});
test('Gemini blocked output and unknown finding IDs do not become valid replies', async()=>{
  for(const candidate of [{finishReason:'SAFETY'}, {finishReason:'STOP',content:{parts:[{text:JSON.stringify({summary:'Test',priorities:['invalidSets']})}]}}]){
    const handler=createAuditHandler(env,(async(url:any)=>String(url).includes('identitytoolkit')?Response.json({users:[{localId:'adult-fixture'}]}):Response.json({candidates:[candidate]})) as typeof fetch);
    assert.equal((await handler(req(payload))).status,502);
  }
});

test('Gemini Free mode only forwards a static public prompt, refuses any diary or chat fields', async()=>{
  const freeEnv={...env,ZENOX_AI_MODEL:'gemini-3.6-flash',ZENOX_AI_GEMINI_MODE:'free',ZENOX_AI_GEMINI_FREE_CONFIRMED:'true',ZENOX_AI_GEMINI_PAID_CONFIRMED:'false'};
  const body={provider:'gemini',mode:'free',lang:'vi',consent:true};
  let calls=0;let upstream:any;
  const mock=(async(url:any,opts?:RequestInit)=>{
    calls++;
    if(String(url).includes('identitytoolkit'))return Response.json({users:[{localId:'adult-fixture'}]});
    assert.equal(String(url),'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent');
    upstream=JSON.parse(String(opts?.body));
    return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({summary:'Bản ghi trống chưa phải bỏ tập.',priorities:[]})}]}}]});
  }) as typeof fetch;
  const handler=createAuditHandler(freeEnv,mock);
  assert.deepEqual(await (await handler(new Request('https://zenox.example/api/personal-audit'))).json(),{provider:'gemini',configured:true,mode:'free'});
  assert.equal((await handler(req({...body,chat:{question:'sensitive',history:[]}}))).status,400);
  assert.equal((await handler(req({...body,snapshot}))).status,400);
  assert.equal((await handler(req({...body,extra:'sensitive'}))).status,400);
  assert.equal((await handler(req({...body,mode:undefined}))).status,409);
  assert.equal((await handler(req({...body,consent:false}))).status,400);
  assert.equal(calls,0);
  assert.equal((await handler(req(body))).status,200);
  assert.equal(calls,2);
  assert.deepEqual(JSON.parse(upstream.contents[0].parts[0].text),{language:'vi',request:'Explain how to read diary record completeness in general.'});
  assert.equal(upstream.tools,undefined);
  assert.ok(!JSON.stringify(upstream).includes('adult-fixture'));
  assert.equal((await createAuditHandler({...freeEnv,ZENOX_AI_GEMINI_FREE_CONFIRMED:'false'},mock)(req(body))).status,503);
  assert.equal((await createAuditHandler({...freeEnv,ZENOX_AI_MODEL:'gemini-3.8-flash'},mock)(req(body))).status,503);
});
