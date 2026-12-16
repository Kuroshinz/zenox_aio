import { useEffect, useRef, useState } from 'react';
import type { WebWorkerMLCEngine } from '@mlc-ai/web-llm';
import { fitLocalModelPrompt, type LocalModelInput } from '../utils/localModelPrompt';

export const diaryModelSizes = ['8B', '4B', '2B'] as const;
export type DiaryModelSize = typeof diaryModelSizes[number];

export const diaryModelLabels: Record<DiaryModelSize, string> = {
  '8B': 'Qwen3 8B',
  '4B': 'Qwen3.5 4B',
  '2B': 'Qwen3.5 2B',
};

export type LocalModelState = 'idle'|'loading'|'ready'|'unsupported'|'error';
export function useLocalDiaryModel() {
  const [state,setState]=useState<LocalModelState>('idle');
  const [progress,setProgress]=useState(0);
  const worker=useRef<Worker|null>(null);
  const engine=useRef<WebWorkerMLCEngine|null>(null);
  const attempt=useRef(0);
  const promptBudget=useRef(2250);
  const mounted=useRef(true);
  const rejectActive=useRef<((error:Error)=>void)|null>(null);
  const dispose=()=>{++attempt.current;rejectActive.current?.(Error('cancelled'));rejectActive.current=null;worker.current?.terminate();worker.current=null;engine.current=null;};
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;dispose();};},[]);
  const stop=()=>{dispose();if(mounted.current){setState('idle');setProgress(0);}};
  const load=async(size: DiaryModelSize)=>{
    if(worker.current||state==='loading'||state==='ready')return;
    const id=++attempt.current;setProgress(0);setState('loading');
    const current=()=>mounted.current&&attempt.current===id;
    try{
      const gpu=(navigator as Navigator & {gpu?:{requestAdapter:(options:{powerPreference:'high-performance'})=>Promise<{features:{has:(name:string)=>boolean}}|null>}}).gpu;
      const adapter=await gpu?.requestAdapter({powerPreference:'high-performance'});
      if(!current())return;
      if(!adapter){setState('unsupported');return;}
      const {CreateWebWorkerMLCEngine, prebuiltAppConfig}=await import('@mlc-ai/web-llm');
      if(!current())return;
      const supportsFloat16 = adapter.features.has('shader-f16');
      // The 8B f32 build exceeds the memory budget of a 6 GB card.
      if (size === '8B' && !supportsFloat16) throw Error('model_requires_f16');
      const quantization = supportsFloat16 ? 'q4f16_1' : 'q4f32_1';
      const contextWindow = size === '8B' ? 3072 : 4096;
      promptBudget.current = size === '8B' ? 2250 : 3000;
      const model = (size === '8B' ? 'Qwen3-' : 'Qwen3.5-') + size + '-' + quantization + '-MLC';
      if (!prebuiltAppConfig.model_list.some(entry => entry.model_id === model)) throw Error('model_unavailable');
      const w=new Worker(new URL('../utils/localModel.worker.ts',import.meta.url),{type:'module'});worker.current=w;
      const failure=new Promise<never>((_,reject)=>{rejectActive.current=reject;w.onerror=()=>reject(Error('worker_failed'));w.onmessageerror=()=>reject(Error('worker_failed'));});
      const loaded=await Promise.race([failure,CreateWebWorkerMLCEngine(w,model,{logLevel:'ERROR',initProgressCallback:report=>{if(current())setProgress(Math.min(1,Math.max(0,report.progress)));}}, {context_window_size:contextWindow})]);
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
        const messages=await fitLocalModelPrompt(input,async s=>(await selected.tokenize(s)).length,promptBudget.current);
        if(!current())throw Error('cancelled');
        const stream=await selected.chat.completions.create({messages,stream:true,max_tokens:600,temperature:0.2,extra_body:{enable_thinking:false}});
        let result='';for await(const c of stream){if(!current())throw Error('cancelled');result+=c.choices[0]?.delta?.content??'';onText(result);}
        if(!result.trim())throw Error('empty_response');return result.trim();
      })()]);
    }catch(e){if(current()){dispose();setState('error');}throw e;}
    finally{if(timer)clearTimeout(timer);if(current()){rejectActive.current=null;w.onerror=()=>{if(current()){dispose();setState('error');}};w.onmessageerror=()=>{if(current()){dispose();setState('error');}};}}
  };
  return {state,progress,load,stop,generate};
}
