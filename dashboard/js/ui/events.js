import {historyRun} from "../state/offline-history.js";
// Bang nhat ky su kien
import {$} from "../utils/dom.js";
import {S, UI} from "../state/store.js";
import {esc} from "../utils/format.js";
import {fetchLog,mergeEvents} from "../state/history-log.js";
import {STNAME, WARN_REASON} from "../constants.js";

// Dien giai ngan gon, de hieu: nguoi moi doc trong ~3 giay phai nam duoc chuyen gi vua xay ra
const WHY={target_reached:"đất đã đủ ẩm",water_low:"bể nước thấp",max_run:"tưới quá lâu, dừng để an toàn",run_time:"đã tưới đủ thời gian",
  sensor_fault:"cảm biến đất lỗi",need_gone:"đất đã đủ ẩm",manual_off:"bạn đóng van thủ công",pump_off:"bơm đã tắt"};
function stateText(p){
  const n=p.note||"",m=/^need soil=([\d.]+)/.exec(n),why=WHY[n]||"";
  if(p.to==="OPENING")return m?"Đất khô ("+(+m[1])+"%): mở van để tưới":"Bắt đầu mở van để tưới";
  if(p.to==="RUNNING")return "Van đã mở, đang tưới";
  if(p.to==="CLOSING")return "Dừng tưới"+(why?" ("+why+")":"")+", đang đóng van";
  if(p.to==="IDLE"&&p.from==="CLOSING")return "Đã đóng van, kết thúc lượt tưới";
  if(p.to==="IDLE")return "Ngừng tưới"+(why?" ("+why+")":"");
  return (STNAME[p.from]||p.from)+" → "+(STNAME[p.to]||p.to);
}
function fmtT(t){const s=Math.max(0,Math.floor(+t||0));return Math.floor(s/60)+":"+String(s%60).padStart(2,"0");}
export function evRow(p){
  const zone=p.zone===null?"Chung":"Vùng "+(p.zone+1);
  let txt="",tag="";
  if(p.kind==="state"){
    txt=stateText(p);
    if(WARN_REASON[p.note]&&p.to!=="IDLE")tag='<span class="tag warn">Cảnh báo</span>';
  }else if(p.kind==="water"){
    txt=p.level==="low"?"Bể nước sắp cạn ("+(+p.val)+"%): tạm chặn tưới":"Bể nước đã đầy lại ("+(+p.val)+"%): được tưới trở lại";
    tag=p.level==="low"?'<span class="tag warn">Cảnh báo</span>':'<span class="tag ok">Phục hồi</span>';
  }else if(p.kind==="env"){
    txt=p.text;tag=p.tag==="warn"?'<span class="tag warn">Cảnh báo</span>':(p.tag==="ok"?'<span class="tag ok">Phục hồi</span>':"");
  }else txt=p.note;
  return '<tr><td class="n" title="t = '+p.t+' s">'+fmtT(p.t)+'</td><td>'+zone+'</td><td>'+esc(txt)+tag+'</td></tr>';
}
const F={zone:"all",limit:60};   // bo loc hien thi (chi anh huong cach hien, khong dong vao du lieu luu)
let cache={run:null,events:[],controls:[],status:"",truncated:false};
let busy=false;
async function refreshHistory(){
  if(busy||$("sec-log").hidden||historyRun()===null)return;
  const run=historyRun();busy=true;
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),15000);
  try{
    const [events,controls]=await Promise.all([fetchLog("events",run,controller.signal),fetchLog("controls",run,controller.signal)]);
    if(historyRun()===run)cache={run,events:events.items,controls:controls.items,status:"Đã tải lịch sử từ máy chủ",truncated:events.truncated||controls.truncated};
  }catch(e){if(historyRun()===run){if(cache.run!==run)cache={run,events:[],controls:[],truncated:false};cache.status="Chưa tải được lịch sử; giữ dữ liệu đã nhận. Đang thử lại.";}}
  finally{clearTimeout(timeout);controller.abort();busy=false;renderEvents();}
}
function controlRow(item){
  const p=item.payload||{}, zone=Number.isInteger(p.zone_id)?"Vùng "+(p.zone_id+1):"Chung";
  const time=Number.isFinite(p.ts)?new Date(p.ts*1000).toLocaleString("vi-VN"):"—";
  const result={accepted:"Đã chấp nhận",rejected:"Bị từ chối",state_changed:"Đổi trạng thái"}[p.result]||p.result||"";
  return '<tr><td class="n">'+esc(time)+'</td><td>'+esc(zone)+'</td><td>'+esc([p.source,p.action,result,p.message].filter(Boolean).join(" · "))+'</td></tr>';
}
export function initEventFilters(){
  setInterval(refreshHistory,5000);
  refreshHistory();
  const z=$("evZone"),l=$("evLimit");
  if(z)z.addEventListener("change",e=>{F.zone=e.target.value;renderEvents();});
  if(l)l.addEventListener("change",e=>{F.limit=+e.target.value||60;renderEvents();});
}
export function renderEvents(){
  const current=cache.run===historyRun();
  const status=$("historyLogStatus");
  if(status)status.textContent=(current?cache.status:"Đang chờ tải lịch sử lần chạy hiện tại")+(current&&cache.truncated?" · Giới hạn 2.000 bản ghi mỗi loại":"");
  if(UI.ev==="control"){
    let rows=current?cache.controls.slice():[];
    if(F.zone!=="all")rows=rows.filter(x=>x.payload.zone_id===+F.zone);
    $("evBody").innerHTML=rows.slice(0,F.limit).map(controlRow).join("")||'<tr><td colspan="3" class="hint">Chưa có nhật ký điều khiển phù hợp.</td></tr>';
    return;
  }
  let list=mergeEvents(S.run===historyRun()?S.events:[],current?cache.events:[]);
  if(UI.ev==="cycle")list=list.filter(p=>p.kind==="state");
  else if(UI.ev==="env")list=list.filter(p=>p.kind==="env");
  else if(UI.ev==="warn")list=list.filter(p=>(p.kind==="water"&&p.level==="low")||(p.kind==="state"&&WARN_REASON[p.note])||(p.kind==="env"&&p.tag==="warn"));
  if(F.zone!=="all")list=list.filter(p=>p.zone===+F.zone);
  list=list.slice(0,F.limit);
  $("evBody").innerHTML=list.length?list.map(evRow).join(""):'<tr><td colspan="3" class="hint">Chưa có sự kiện nào phù hợp bộ lọc trong lần chạy này.</td></tr>';
}
