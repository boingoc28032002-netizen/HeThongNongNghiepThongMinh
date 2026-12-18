// Trang Thiet bi va cam bien (dang the / card grid): chi doc tu ban tin readings, khong gui lenh nao.
// Thiet bi khong co kenh bao ket noi rieng: trang thai duoc suy ra tu UI.broker + UI.device (co che online/offline hien co)
// va tu viec gia tri co hay khong. Khong mac dinh "online": dang offline thi chi hien gia tri cuoi kem the Offline.
import {$} from "../utils/dom.js";
import {S, UI} from "../state/store.js";
import {zoneSt} from "../state/selectors.js";
import {f1} from "../utils/format.js";
import {STNAME} from "../constants.js";

const has=v=>v!==null&&v!==undefined;
const ic=n=>'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-'+n+'"/></svg>';
const clampPct=(v,min,max)=>has(v)?Math.max(0,Math.min(100,(v-min)/(max-min)*100)):0;
const badge=(k,t)=>'<span class="dv-b dv-b-'+k+'">'+t+'</span>';

// Tinh trang thai 1 thiet bi: nodata (chua co ban tin) / down (offline hoac mat tin hieu) / warn (con tin hieu nhung canh bao) / ok
function sensorState(r,online,val,okTxt,warnTxt,badTxt){
  if(!r)return {k:"nodata",b:badge("off","Chưa có dữ liệu")};
  if(!online)return {k:"down",b:badge("bad","Offline")};
  if(!has(val))return {k:"down",b:badge("bad",badTxt)};
  if(warnTxt)return {k:"warn",b:badge("warn",warnTxt)};
  return {k:"ok",b:badge("ok",okTxt)};
}

export function renderDevices(r){
  const sBox=$("devSensors"),aBox=$("devActs"),sum=$("devSummary");
  if(!sBox||!aBox||!sum)return;
  const online=UI.broker==="online"&&UI.device==="online";
  const list=[];   // moi phan tu: {name,k} de tong hop o duoi

  // ---------- Cam bien ----------
  const sensors=[];
  for(let i=0;i<3;i++)sensors.push({tone:"soil",icon:"plant",name:"Cảm biến độ ẩm đất - Vùng "+(i+1),val:r&&r.soil[i],unit:"%",min:0,max:100,range:"0% – 100%",
    st:sensorState(r,online,r&&r.soil[i],"Hoạt động",null,"Lỗi cảm biến")});
  sensors.push({tone:"temp",icon:"therm",name:"Cảm biến nhiệt độ",val:r&&r.temp,unit:"°C",min:0,max:50,range:"0°C – 50°C",
    st:sensorState(r,online,r&&r.temp,"Hoạt động",null,"Chưa nối hoặc lỗi")});
  sensors.push({tone:"light",icon:"sun",name:"Cảm biến ánh sáng",val:r&&r.light,unit:"%",min:0,max:100,range:"0% – 100%",
    note:r&&online&&has(r.light)?(r.harsh?"Nắng gắt":(r.night?"Ban đêm":"")):"",
    st:sensorState(r,online,r&&r.light,"Hoạt động",null,"Lỗi cảm biến")});
  const low=!!r&&(r.water===null||r.water<20||S.waterBlock===true);   // dieu kien nuoc thap giu nguyen nhu ban cu
  sensors.push({tone:"water",icon:"waves",name:"Cảm biến mực nước bể chứa",val:r&&r.water,unit:"%",min:0,max:100,range:"0% – 100%",
    st:sensorState(r,online,r&&r.water,"Đủ nước",low&&has(r&&r.water)?"Nước thấp, chặn tưới":null,"Lỗi cảm biến")});

  sBox.innerHTML=sensors.map(s=>{
    const k=s.st.k,show=r&&has(s.val);
    list.push({name:s.name,k:k});
    return '<article class="dv-card dv-t-'+s.tone+' dv-s-'+k+'">'
      +'<div class="dv-top"><span class="dv-ico">'+ic(s.icon)+'</span><h3 class="dv-name">'+s.name+'</h3></div>'
      +'<div class="dv-val"><span class="dv-num">'+(show?f1(s.val):"-")+'</span><span class="dv-unit">'+(show?s.unit:"")+'</span></div>'
      +'<div class="dv-line">'+s.st.b+(s.note?'<span class="dv-note">'+s.note+'</span>':'')+(k==="down"&&show?'<span class="dv-note">Giá trị cuối</span>':'')+'</div>'
      +'<div class="dv-bar"><div class="dv-track"><div class="dv-fill" style="width:'+clampPct(s.val,s.min,s.max).toFixed(1)+'%"></div></div><span class="dv-rng">'+s.range+'</span></div>'
      +'</article>';
  }).join("");

  // ---------- May bom va van ----------
  const acts=[{icon:"pump",name:"Máy bơm chính",on:r?!!r.pump:null,onTxt:"ON",offTxt:"OFF",sub:r?(r.pump?"Đang chạy":"Đang tắt"):""}];
  for(let i=0;i<3;i++)acts.push({icon:"valve",name:"Van tưới - Vùng "+(i+1),on:r?!!r.valves[i]:null,onTxt:"Mở",offTxt:"Đóng",sub:r?(STNAME[zoneSt(i)]||zoneSt(i)):""});
  aBox.innerHTML=acts.map(a=>{
    let k,b,sub=a.sub;
    if(a.on===null){k="nodata";b=badge("off","Chưa có dữ liệu");sub="";}
    else if(!online){k="down";b=badge("bad","Offline");sub="Trạng thái cuối: "+(a.on?a.onTxt:a.offTxt);}
    else{k=a.on?"ok":"idle";b=badge(a.on?"ok":"off",a.on?a.onTxt:a.offTxt);}
    list.push({name:a.name,k:k==="idle"?"ok":k});
    return '<div class="dv-act dv-s-'+k+'"><span class="dv-ico dv-ico-act">'+ic(a.icon)+'</span><b class="dv-aname">'+a.name+'</b>'+b+'<small class="dv-asub">'+sub+'</small></div>';
  }).join("");

  // ---------- Tong quan (tinh tu du lieu that o tren) ----------
  const nOn=list.filter(x=>x.k==="ok"||x.k==="warn").length;
  const nOff=list.filter(x=>x.k==="down").length;
  const warns=list.filter(x=>x.k==="warn").map(x=>x.name);
  const lost=list.filter(x=>x.k==="down").map(x=>x.name);
  let tone,icon,title,text;
  if(!r){tone="off";icon="clock";title="Chưa có dữ liệu";text="Đang chờ bản tin từ thiết bị.";}
  else if(!online){tone="bad";icon="refresh";title="Mất kết nối";
    text=(UI.broker!=="online"?"Chưa nối được broker":"Thiết bị đang offline")+". "+nOff+" thiết bị không có tín hiệu, số liệu hiển thị là bản tin cuối cùng.";}
  else if(lost.length){tone="bad";icon="refresh";title="Có thiết bị mất tín hiệu";text=lost.join("; ")+".";}
  else if(warns.length){tone="warn";icon="drop";title="Cảnh báo";text=warns.join("; ")+": nước thấp, hệ thống chặn tưới.";}
  else{tone="ok";icon="check";title="Trạng thái hệ thống";text="Tất cả thiết bị đang hoạt động bình thường.";}
  const tick='<path d="M5 12.5l4.5 4.5L19 7.5"/>';
  const glyph=icon==="check"?'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">'+tick+'</svg>':ic(icon);
  sum.className="dv-sum dv-sum-"+tone;
  sum.innerHTML='<span class="dv-sum-ico">'+glyph+'</span>'
    +'<div class="dv-sum-t"><b>'+title+'</b><span>'+text+'</span></div>'
    +'<div class="dv-chips"><span class="dv-chip dv-chip-ok"><b>'+(r?nOn:"-")+'</b>Online</span><span class="dv-chip dv-chip-bad"><b>'+(r?nOff:"-")+'</b>Offline</span><span class="dv-chip dv-chip-all"><b>'+list.length+'</b>Tổng</span></div>';
}
