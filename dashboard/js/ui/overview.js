// Trang Tong quan va Tong quan khu vuc: chi DOC trang thai (S, UI, P), khong ghi va khong gui lenh.
import {$} from "../utils/dom.js";
import {S, UI} from "../state/store.js";
import {zoneSt, zoneThr} from "../state/selectors.js";
import {P, getPlant} from "../state/plants.js";
import {f1} from "../utils/format.js";
import {evRow} from "./events.js";

const setT=(id,t)=>{const e=$(id);if(e)e.textContent=t;};
const setC=(id,c)=>{const e=$(id);if(e)e.className=c;};
const n1=v=>+(+v).toFixed(1);
const plantName=(i,short)=>{const p=getPlant(P.zones[i]);return p?p.name:(P.loaded?(short?"Chưa chọn cây":"Chưa chọn (ngưỡng chung)"):"-");};
const waterLow=r=>!!r&&(r.water===null||r.water<20||S.waterBlock===true);

// Tinh trang tung vung (cung quy tac voi the vung chi tiet), dung chung cho Tong quan va Tong quan khu vuc
function zoneInfo(i,r){
  const T=zoneThr(i),v=r?r.soil[i]:null,has=v!==null&&v!==undefined;
  let chip="Chưa có dữ liệu",cls="chip",pl="na",note="";
  if(r){
    const zs=zoneSt(i);
    if(!has){note="Cảm biến lỗi, vùng này bị dừng";pl="na";}
    else if(v<T[0]){note="Khô, cần tưới";pl="dry";}
    else if(v>=T[1]){note="Đủ ẩm";pl="ok";}
    else{note="Trong khoảng "+n1(T[0])+"-"+n1(T[1])+", giữ nguyên trạng thái";pl="mid";}
    if(zs==="RUNNING"){chip="Đang tưới";cls="chip on";}
    else if(zs==="OPENING"){chip=(r.mode==="manual"&&!r.pump)?"Van mở · chờ bơm":"Đang mở van";cls="chip wait";}
    else if(zs==="CLOSING"){chip="Đang đóng van";cls="chip wait";}
    else chip=r.valves[i]?"Van mở":"Nghỉ";
    if(zs==="IDLE"&&!r.valves[i]&&r.defer&&r.defer[i]){chip="Hoãn tưới";cls="chip wait";note="Hoãn vì nắng gắt (đất chưa nguy cấp)";}
    if(zs==="IDLE"&&!r.valves[i]&&has&&v<T[0]&&waterLow(r)){chip="Cảnh báo";cls="chip alarm";note="Đất khô nhưng bể nước thấp, hệ thống chặn tưới";}
    if(!has){chip="Cảnh báo";cls="chip alarm";}
  }
  return {T,v,has,chip,cls,pl,note};
}

function buildAlerts(r){
  const a=[];
  if(UI.broker!=="online")a.push({lv:"bad",t:UI.broker==="refused"?"Broker từ chối kết nối":"Mất kết nối broker, đang nối lại"});
  else if(UI.device!==null&&UI.device!=="online")a.push({lv:"bad",t:"Thiết bị đang offline, số liệu là bản tin cuối cùng"});
  if(r&&UI.broker==="online"&&UI.device==="online"){   // chi canh bao cam bien khi so lieu con moi
    if(waterLow(r))a.push({lv:"bad",t:r.water===null?"Cảm biến mực nước không có số liệu":(r.water>=20?"Mực nước đang chờ phục hồi (cần từ 25%), vẫn chặn tưới":"Mực nước bể thấp ("+f1(r.water)+"%), chặn tưới")});
    for(let i=0;i<3;i++)if(r.soil[i]===null||r.soil[i]===undefined)a.push({lv:"warn",t:"Cảm biến độ ẩm Vùng "+(i+1)+" lỗi, vùng bị dừng"});
    if(r.temp===null||r.temp===undefined)a.push({lv:"warn",t:"Cảm biến nhiệt độ chưa nối hoặc lỗi, dùng ngưỡng mặc định"});
    else if(r.temp>=40)a.push({lv:"bad",t:"Quá nóng: "+f1(r.temp)+" °C"});
    else if(r.temp<10)a.push({lv:"warn",t:"Quá lạnh: "+f1(r.temp)+" °C"});
    if(r.harsh)a.push({lv:"warn",t:"Nắng gắt: hoãn tưới các vùng chưa nguy cấp"});
    if(r.mode==="manual")a.push({lv:"info",t:"Đang ở chế độ Thủ công, hệ thống không tự tưới"});
  }
  return a;
}

export function renderOverview(r){
  const bOk=UI.broker==="online",dOn=UI.device==="online";
  setT("ovBrokerV",bOk?"Đã kết nối":(UI.broker==="refused"?"Broker từ chối":"Đang nối lại"));
  setC("ovBrokerTri","tri "+(bOk?"up":(UI.broker==="connecting"?"mid":"down")));
  setT("ovDevV",UI.device===null?"Chưa rõ":(dOn?"Đang hoạt động":"Ngoại tuyến"));
  setC("ovDevTri","tri "+(UI.device===null?"mid":(dOn?"up":"down")));
  setT("ovPumpV",r?(r.pump?"ON":"OFF"):"-");
  setC("ovPumpTri","tri "+(r&&r.pump?"up":"mid"));

  for(let i=0;i<3;i++){
    const z=zoneInfo(i,r);
    setT("ovzPl"+i,plantName(i,true));setT("ovzV"+i,z.has?f1(z.v):"-");
    setT("ovzC"+i,z.chip);setC("ovzC"+i,z.cls);setC("ovzIc"+i,"plant "+z.pl);
    const row=$("ovz"+i);if(row)row.className="ovz"+(r&&zoneSt(i)!=="IDLE"?" active":"");
  }
  setT("ovZonesHint",!r?"Chưa có dữ liệu từ thiết bị.":(r.pump?"Bơm đang chạy":"Bơm đang tắt")+" · "+(r.mode==="manual"?"chế độ Thủ công":"chế độ Tự động"));

  const al=buildAlerts(r),box=$("ovAlerts");
  if(box)box.innerHTML=al.length?al.map(x=>'<li class="al '+x.lv+'"><i></i><span>'+x.t+'</span></li>').join(""):
    (r&&dOn&&bOk?'<li class="al ok"><i></i><span>Không có cảnh báo. Hệ thống hoạt động bình thường.</span></li>':'<li class="al info"><i></i><span>Chưa có dữ liệu từ thiết bị.</span></li>');

  const ev=S.events.slice(-5).reverse(),tb=$("ovEvBody");
  if(tb)tb.innerHTML=ev.length?ev.map(evRow).join(""):'<tr><td colspan="3" class="hint">Chưa có sự kiện nào trong lần chạy này.</td></tr>';
}

export function renderZoneOverview(r){
  for(let i=0;i<3;i++){
    const z=zoneInfo(i,r);
    setT("zoChip"+i,z.chip);setC("zoChip"+i,z.cls);setC("zoIc"+i,"plant "+z.pl);
    setT("zoPlant"+i,plantName(i));
    setT("zoSoil"+i,z.has?f1(z.v)+" %":"-");
    setT("zoThr"+i,"Bắt đầu < "+n1(z.T[0])+" · Dừng ≥ "+n1(z.T[1]));
    setT("zoValve"+i,r?(r.valves[i]?"Mở":"Đóng"):"-");
    setT("zoPump"+i,!r?"-":(r.pump?"Bật":"Tắt"));
    setT("zoNote"+i,z.note);
    const c=$("zo"+i);if(c)c.className="card zone"+((r&&zoneSt(i)!=="IDLE")?" active":"");
  }
}
