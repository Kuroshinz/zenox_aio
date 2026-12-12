import { useEffect, useRef, useState } from 'react';
import type { WebWorkerMLCEngine } from '@mlc-ai/web-llm';
import { fitLocalModelPrompt, type LocalModelInput } from '../utils/localModelPrompt';

export type LocalModelState = 'idle'|'loading'|'ready'|'unsupported'|'error';
export function useLocalDiaryModel() {
  const [state,setState]=useState<LocalModelState>('idle');
  const [progress,setProgress]=useState(0);
  const worker=useRef<Worker|null>(null);
  const engine=useRef<WebWorkerMLCEngine|null>(null);
  const attempt=useRef(0);
  const mounted=useRef(true);
  const rejectActive=useRef<((error:Error)=>void)|null>(null);
  const dispose=()=>{++attempt.current;rejectActive.current?.(Error('cancelled'));rejectActive.current=null;worker.current?.terminate();worker.current=null;engine.current=null;};
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;dispose();};},[]);
  const stop=()=>{dispose();if(mounted.current){setState('idle');setProgress(0);}};
  const load=async()=>{
    if(worker.current||state==='loading'||state==='ready')return;
    const id=++attempt.current;setProgress(0);setState('loading');
    const current=()=>mounted.current&&attempt.current===id;
    try{
      const gpu=(navigator as Navigator & {gpu?:{requestAdapter:()=>Promise<{features:{has:(name:string)=>boolean}}|null>}}).gpu;
      const adapter=await gpu?.requestAdapter();
      if(!current())return;
      if(!adapter){setState('unsupported');return;}
      const {CreateWebWorkerMLCEngine}=await import('@mlc-ai/web-llm');
      if(!current())return;
      const w=new Worker(new URL('../utils/localModel.worker.ts',import.meta.url),{type:'module'});worker.current=w;
      const failure=new Promise<never>((_,reject)=>{rejectActive.current=reject;w.onerror=()=>reject(Error('worker_failed'));w.onmessageerror=()=>reject(Error('worker_failed'));});
      const model=adapter.features.has('shader-f16')?'Qwen2.5-0.5B-Instruct-q4f16_1-MLC':'Qwen2.5-0.5B-Instruct-q4f32_1-MLC';
      const loaded=await Promise.race([failure,CreateWebWorkerMLCEngine(w,model,{logLevel:'ERROR',initProgressCallback:report=>{if(current())setProgress(Math.min(1,Math.max(0,report.progress)));}})]);
      if(!current())return;
      engine.current=loaded;rejectActive.current=null;setProgress(1);setState('ready');
      // A crash outside a generation still changes the visible state and frees GPU resources.
      w.onerror=()=>{if(current()){dispose();setState('error');}};
      w.onmessageerror=()=>{if(current()){dispose();setState('error');}};
    }catch{if(current()){dispose();setState('error');}}
  };
  const generate=async(input:LocalModelInput,onText:(text:string)=>void)=>{
    const selected=engine.current,w=worker.current,id=attempt.current;
    if(!selected||!w)throw Error('not_ready');
    const current=()=>mounted.current&&attempt.current===id;
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{
      const failure=new Promise<never>((_,reject)=>{rejectActive.current=reject;w.onerror=()=>reject(Error('worker_failed'));w.onmessageerror=()=>reject(Error('worker_failed'));timer=setTimeout(()=>reject(Error('generation_timeout')),120000);});
      return await Promise.race([failure,(async()=>{
        const messages=await fitLocalModelPrompt(input,async s=>(await selected.tokenize(s)).length);
        if(!current())throw Error('cancelled');
        const stream=await selected.chat.completions.create({messages,stream:true,max_tokens:400,temperature:0.3});
        let result='';for await(const c of stream){if(!current())throw Error('cancelled');result+=c.choices[0]?.delta?.content??'';onText(result);}
        if(!result.trim())throw Error('empty_response');return result.trim();
      })()]);
    }catch(e){if(current()){dispose();setState('error');}throw e;}
    finally{if(timer)clearTimeout(timer);if(current()){rejectActive.current=null;w.onerror=()=>{if(current()){dispose();setState('error');}};w.onmessageerror=()=>{if(current()){dispose();setState('error');}};}}
  };
  return {state,progress,load,stop,generate};
}
