// HTTP history is read-only; never replay it as MQTT or enable controls.
import {S,UI} from './store.js';
export function historyRun(){return UI.broker!=='online' && UI.httpReading ? UI.httpReading.run : S.run;}
export function initOfflineHistory(render){
  async function poll(){
    const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),4000);
    try{
      if(UI.broker==='online'){UI.httpReading=null;UI.httpHistoryError=false;return;}
      const res=await fetch('/api/history/readings?device=smart-irrigation-rpi&limit=1',{credentials:'same-origin',cache:'no-store',signal:controller.signal});
      if(!res.ok)throw new Error('HTTP '+res.status);
      const d=await res.json();
      if(!d.ok||!Array.isArray(d.items))throw new Error('Invalid history');
      if(UI.broker==='online')return;
      const p=d.items[0]?.payload;
      UI.httpReading=p&&Number.isInteger(p.run)&&Number.isFinite(p.sim_t)?p:null;
      UI.httpHistoryError=false;
    }catch(e){UI.httpHistoryError=true;}
    finally{clearTimeout(timer);if(UI.broker!=='online')render();setTimeout(poll,3000);}
  }
  poll();
}
