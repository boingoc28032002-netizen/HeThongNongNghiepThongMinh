// Read-only chart data: never mutate MQTT state or replay device messages.
import {fetchLog,HISTORY_CAP} from './history-log.js';
const num=v=>Number.isFinite(v)?v:null;
const states=new Set(['IDLE','OPENING','RUNNING','CLOSING']);
export function mergeReadings(live,items,run){
  const byTime=new Map();
  // MQTT rounds simulation time to one decimal; SQLite stores full precision.
  const key=t=>Math.round(t*10);
  for(const d of live)if(Number.isFinite(d.t))byTime.set(key(d.t),d);
  for(const item of items){
    const p=item.payload;
    if(!p||p.run!==run||!Number.isFinite(p.sim_t)||p.sim_t<0)continue;
    byTime.set(key(p.sim_t),{t:p.sim_t,soil:[num(p.soil1),num(p.soil2),num(p.soil3)],water:num(p.water),light:num(p.light),temp:num(p.temp),pump:p.pump===1,night:p.night===1,harsh:p.harsh===1,state:states.has(p.state)?p.state:'IDLE'});
  }
  return [...byTime.values()].sort((a,b)=>a.t-b.t).slice(-HISTORY_CAP);
}
export async function fetchReadings(run,signal,fetcher=fetch){return fetchLog('readings',run,signal,fetcher);}
// Do not draw a continuous line across a missing interval or null reading.
export function splitSeries(data,get,maxGap=2.5){
  const segments=[];let part=[],prev=null;
  for(const d of data){const v=get(d);if(!Number.isFinite(v)||(prev!==null&&d.t-prev>maxGap)){if(part.length)segments.push(part);part=[];}
    if(Number.isFinite(v))part.push([d.t,v]);prev=d.t;}
  if(part.length)segments.push(part);return segments;
}
