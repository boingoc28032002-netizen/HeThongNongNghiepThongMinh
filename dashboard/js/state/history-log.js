// Read-only history for the log page; never replay historical events into MQTT state.
import {parseEvent} from './parser.js';
export const HISTORY_CAP=2000;
export function eventSignature(p){
  const {t,kind,zone,from,to,note,level,val,text,tag,reject}=p;
  return JSON.stringify([Math.round(Number(t)*100),kind,zone,from,to,note,level,val,text,tag,reject]);
}
export function mergeEvents(live,items){
  const counts=new Map(), out=[];
  for(const item of items){
    const p=item.payload;
    if(!p||!Number.isFinite(p.sim_t)||typeof p.text!=='string')continue;
    const e=parseEvent({t:p.sim_t,text:p.text});
    const key=eventSignature(e);
    counts.set(key,(counts.get(key)||0)+1);
    out.push({...e,recordKey:item.record_key});
  }
  for(const e of live){
    const key=eventSignature(e), n=counts.get(key)||0;
    if(n)counts.set(key,n-1);else out.push(e);
  }
  return out.sort((a,b)=>b.t-a.t);
}
export async function fetchLog(kind,run,signal,fetcher=fetch){
  const items=[], keys=new Set(), cutoff=Date.now()/1000;
  let more=true,offset=0;
  while(more&&offset<HISTORY_CAP){
    const q=new URLSearchParams({run:String(run),device:'smart-irrigation-rpi',limit:'200',offset:String(offset),to_ts:String(cutoff)});
    const res=await fetcher('/api/history/'+kind+'?'+q,{credentials:'same-origin',cache:'no-store',signal});
    if(!res.ok)throw new Error('HTTP '+res.status);
    const data=await res.json();
    if(!data.ok||!Array.isArray(data.items)||data.items.length>200)throw new Error('Invalid history response');
    for(const item of data.items){if(!keys.has(item.record_key)){keys.add(item.record_key);items.push(item);}}
    offset+=data.items.length;more=Boolean(data.has_more);
    if(more&&!data.items.length)throw new Error('Invalid pagination');
  }
  return {items,truncated:more};
}
