// Ham doc/tinh nhanh tu trang thai S
import {S} from "./store.js";

export function zoneSt(i){   // trang thai rieng cua tung vung (tu su kien STATE), du phong theo van + bom
  const r=S.r;if(!r)return "IDLE";
  const st=S.zst&&S.zst[i];
  if(st&&(st!=="IDLE"||!r.valves[i]))return st;
  return r.valves[i]?(r.pump?"RUNNING":"OPENING"):"IDLE";
}
export function curDur(z){const o=S.opens&&S.opens[z];return S.zoneDur[z]+((o&&S.r)?Math.max(0,S.r.t-o.start):0);}
export function totalDur(){return curDur(0)+curDur(1)+curDur(2);}   // tong thoi gian tuoi cua cac vung (cong don, cac vung chay cung luc se bi cong nhieu lan)
// Thoi gian bom thuc te: bom chay chung cho nhieu van, nen lay HOP cac khoang thoi gian tuoi cua 3 vung (khong cong don)
export function pumpDur(){
  const iv=(S.sessions||[]).map(s=>[s.start,s.end]);
  const o=S.opens||{};
  Object.keys(o).forEach(k=>{if(o[k]&&S.r)iv.push([o[k].start,Math.max(o[k].start,S.r.t)]);});
  iv.sort((a,b)=>a[0]-b[0]);
  let tot=0,cs=null,ce=null;
  for(const x of iv){
    if(cs===null){cs=x[0];ce=x[1];}
    else if(x[0]<=ce){if(x[1]>ce)ce=x[1];}
    else{tot+=ce-cs;cs=x[0];ce=x[1];}
  }
  if(cs!==null)tot+=ce-cs;
  return tot;
}
export function curThr(){const r=S.r;return (r&&r.thr&&r.thr[0]!==null&&r.thr[1]!==null&&r.thr[0]!==undefined)?[+r.thr[0],+r.thr[1]]:[40,60];}
export function zoneThr(i){   // nguong hieu luc cua tung vung (thiet bi bao qua zthr), du phong theo nguong chung
  const r=S.r,z=r&&r.zthr&&r.zthr[i];
  return (z&&z[0]!==null&&z[0]!==undefined&&z[1]!==null&&z[1]!==undefined)?[+z[0],+z[1]]:curThr();
}
