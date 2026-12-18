// Khu dieu khien: che do, dung khan cap, van, BOM thu cong, doi nguong. Gui lenh qua MQTT.
// Quy trinh thu cong bat buoc: MO VAN -> BAT BOM ... TAT BOM -> DONG VAN. Thao tac sai bi chan va co canh bao.
import {$} from "../utils/dom.js";
import {S, UI} from "../state/store.js";
import {isOpen, publish} from "../mqtt/client.js";
import {TOPICS} from "../config.js";

const PEND_MS=15000, GUIDE_KEY="irrigation_guide_seen";
let ctlTimer=null,toastTimer=null;

function ctlMsg(t,bad){const n=$("ctlMsg");n.textContent=t;n.style.color=bad?"var(--red)":"var(--muted)";clearTimeout(ctlTimer);ctlTimer=setTimeout(()=>{n.textContent="";},7000);}
export function toast(title,text,kind){
  const t=$("toast");$("toastT").textContent=title;$("toastM").textContent=text||"";
  t.className="toast "+(kind||"warn");t.hidden=false;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>{t.hidden=true;},10000);
}
function sendCmd(o,label){
  if(!isOpen()||UI.broker!=="online"){ctlMsg("Chưa nối broker, lệnh không được gửi.",true);return false;}
  try{
    publish(TOPICS.cmd,JSON.stringify(o));
    UI.lastSent=Date.now();
    ctlMsg("Đã gửi: "+label+". Trạng thái cập nhật khi thiết bị phản hồi.");return true;
  }catch(e){ctlMsg("Gửi lệnh lỗi: "+e.message,true);return false;}
}

// Trang thai hieu luc = ban tin moi nhat + lenh vua gui chua duoc thiet bi xac nhan (tranh bam lien tiep theo trang thai cu)
function view(){
  const r=S.r,now=Date.now();
  const can=UI.broker==="online"&&UI.device==="online",sup=!!r&&r.mode!==undefined,mode=sup?r.mode:"auto";
  const valves=[0,1,2].map(i=>!!(r&&r.valves[i])),pump=!!(r&&r.pump);
  const raw={p:pump};[0,1,2].forEach(i=>{raw["z"+i]=valves[i];});
  let ep=pump;const ev=valves.slice();
  Object.keys(UI.pend).forEach(k=>{
    const p=UI.pend[k];
    if(now-p.at>PEND_MS||raw[k]===p.want||mode!=="manual"){delete UI.pend[k];return;}
    if(k==="p")ep=p.want;else ev[+k.slice(1)]=p.want;
  });
  const low=!!r&&(r.water===null||r.water<20||S.waterBlock===true);
  return {r:r,can:can,sup:sup,mode:mode,valves:ev,pump:ep,low:low,pendPump:!!UI.pend.p};
}
const W=(title,text)=>({title:title,text:text});
function baseBlock(v){
  if(!v.sup)return W("Thiết bị chưa sẵn sàng","Thiết bị chưa báo chế độ vận hành nên chưa điều khiển được.");
  if(!v.can)return W("Đang mất kết nối","Thiết bị hoặc broker đang offline nên lệnh không được gửi.");
  if(v.mode!=="manual")return W("Đang ở chế độ Tự động","Van và bơm đang do hệ thống tự điều khiển. Muốn tự thao tác, hãy bấm “Thủ công” ở khung Điều khiển hệ thống.");
  return null;
}
// Tra ve null neu duoc phep, nguoc lai tra ve {title,text} giai thich vi sao bi chan
export function checkValve(v,on){
  const b=baseBlock(v);if(b)return b;
  if(on&&v.low)return W("Bể nước đang thấp","Không mở van khi bể nước dưới 20%. Hãy châm nước; hệ thống cho phép lại khi mực nước từ 25%.");
  if(!on&&v.pump&&v.valves.filter(Boolean).length<=1)return W("Hãy tắt bơm trước khi đóng van","Đóng van khi bơm còn chạy làm nước không có chỗ thoát, áp suất tăng đột ngột và dễ hỏng bơm hoặc vỡ ống. Làm đúng thứ tự: bấm “Tắt bơm” (bước 3), rồi mới đóng van (bước 4).");
  return null;
}
export function checkPump(v,on){
  const b=baseBlock(v);if(b)return b;
  if(on&&!v.valves.some(Boolean))return W("Chưa mở van, chưa thể bật bơm","Bơm chạy khi mọi van đang đóng sẽ chạy khô, tăng áp và có thể hỏng bơm hoặc vỡ ống. Làm đúng thứ tự: mở van vùng cần tưới (bước 1), rồi mới bật bơm (bước 2).");
  if(on&&v.low)return W("Bể nước đang thấp","Không bật bơm khi bể nước dưới 20% vì bơm sẽ chạy khô. Hãy châm nước; hệ thống cho phép lại khi mực nước từ 25%.");
  return null;
}

function stepInfo(v){
  const n=v.valves.filter(Boolean).length;
  if(v.mode!=="manual"||!v.can||!v.sup)return {step:0,hint:"",text:
    !v.sup?"Thiết bị chưa báo chế độ vận hành (cần main.py bản có nhận lệnh).":
    (!v.can?"Không điều khiển được khi mất kết nối.":
    "")};   // che do Tu dong: bo dong huong dan dai (Khung Dieu khien he thong da co ghi chu)
  if(v.pump)return {step:3,hint:"",text:"Đang tưới. Khi đủ nước: bấm “Tắt bơm” (bước 3), sau đó mới đóng van (bước 4)."};
  if(n===0)return {step:1,hint:"open",text:"Bước 1: mở van của vùng cần tưới (nút “Mở van” ở thẻ vùng bên dưới)."};
  if(UI.pumpRan)return {step:4,hint:"close",text:"Bơm đã tắt. Bước 4: đóng van các vùng đang mở (hoặc bật bơm lại nếu cần tưới tiếp)."};
  return {step:2,hint:"",text:"Van đã mở. Bước 2: bấm “Bật bơm” để bắt đầu tưới (hoặc đóng van nếu không cần)."};
}

export function renderCtl(){
  const v=view(),r=v.r,can=v.can,sup=v.sup,mode=v.mode;
  if(v.mode!=="manual"||!v.valves.some(Boolean))UI.pumpRan=false;else if(v.pump)UI.pumpRan=true;
  document.querySelectorAll("#segMode button").forEach(b=>{b.setAttribute("aria-pressed",String(sup&&b.dataset.m===mode));b.disabled=!(can&&sup);});
  $("btnStop").disabled=!(can&&sup);$("btnThr").disabled=!(can&&sup);
  $("ctlNote").textContent=!sup?"Thiết bị chưa báo chế độ vận hành (cần main.py bản có nhận lệnh).":
    (!can?"Không điều khiển được khi mất kết nối.":
    (mode==="manual"?"Thủ công: mở van → bật bơm → tắt bơm → đóng van (xem khung Quy trình bên dưới).":
    "Tự động: hệ thống tự quyết định theo độ ẩm, nhiệt độ, ánh sáng."));

  // van tung vung (khoa mem: van bam duoc de hien canh bao)
  for(let i=0;i<3;i++){
    const b=$("zsw"+i),open=v.valves[i],chk=checkValve(v,!open);
    b.textContent=open?"Đóng van":"Mở van";b.classList.toggle("on",open);
    b.classList.toggle("locked",!!chk);b.setAttribute("aria-disabled",String(!!chk));
    b.title=chk?chk.title:"";
  }

  // khung quy trinh + nut bom
  const si=stepInfo(v),man=$("manual");
  man.classList.toggle("off",si.step===0);
  man.querySelectorAll("#manSteps li").forEach(li=>{const s=+li.dataset.s;li.className=s<si.step?"done":(s===si.step?"cur":"");});
  $("manNext").textContent=si.text;
  $("zones").dataset.hint=si.hint;
  const pb=$("btnPump"),pchk=checkPump(v,!v.pump);
  pb.textContent=v.pump?"Tắt bơm":"Bật bơm";
  pb.classList.toggle("go",!v.pump);pb.classList.toggle("halt",v.pump);
  pb.classList.toggle("locked",!!pchk);pb.setAttribute("aria-disabled",String(!!pchk));pb.title=pchk?pchk.title:"";
  pb.classList.toggle("pulse",si.step===2&&!pchk);
  $("pmState").textContent=v.pendPump?"Đang gửi lệnh…":(v.pump?"Đang chạy":"Đang tắt");

  // lan dau vao che do thu cong: tu mo huong dan
  if(mode==="manual"&&can){
    try{if(!localStorage.getItem(GUIDE_KEY)){localStorage.setItem(GUIDE_KEY,"1");setGuide(true);}}catch(e){}
  }
  if(UI.reject){toast("Thiết bị từ chối lệnh",UI.reject);UI.reject=null;}
}
function setGuide(open){$("manGuide").hidden=!open;$("btnGuide").setAttribute("aria-expanded",String(open));$("btnGuide").textContent=open?"Ẩn hướng dẫn":"Hướng dẫn sử dụng";}

export function initControls(){
  $("segMode").addEventListener("click",e=>{
    const b=e.target.closest("button");if(!b||b.disabled)return;
    UI.pend={};
    if(b.dataset.m==="auto")sendCmd({cmd:"mode",value:"auto"},"chế độ tự động");
    else if(confirm("Chuyển sang thủ công? Bơm sẽ tắt trước, rồi các van đang mở mới đóng. Sau đó bạn tự mở van → bật bơm theo hướng dẫn."))sendCmd({cmd:"mode",value:"manual"},"chế độ thủ công");
  });
  $("btnStop").addEventListener("click",()=>{if(!$("btnStop").disabled){UI.pend={};sendCmd({cmd:"stop"},"DỪNG KHẨN CẤP");}});
  $("zones").addEventListener("click",e=>{
    const b=e.target.closest(".zsw");if(!b)return;
    const v=view(),z=+b.dataset.z,on=!v.valves[z],chk=checkValve(v,on);
    if(chk){toast(chk.title,chk.text);return;}
    if(sendCmd({cmd:"zone",z:z,on:on?1:0},"Vùng "+(z+1)+(on?": mở van":": đóng van")))UI.pend["z"+z]={want:on,at:Date.now()};
    renderCtl();setTimeout(renderCtl,PEND_MS+100);
  });
  $("btnPump").addEventListener("click",()=>{
    const v=view(),on=!v.pump,chk=checkPump(v,on);
    if(chk){toast(chk.title,chk.text);return;}
    if(sendCmd({cmd:"pump",on:on?1:0},on?"bật bơm":"tắt bơm"))UI.pend.p={want:on,at:Date.now()};
    renderCtl();setTimeout(renderCtl,PEND_MS+100);
  });
  $("btnGuide").addEventListener("click",()=>setGuide($("manGuide").hidden));
  $("toastX").addEventListener("click",()=>{$("toast").hidden=true;});
  $("btnThr").addEventListener("click",()=>{
    const a=+$("inStart").value,b=+$("inStop").value;
    if(!(a>=0&&b<=100&&b-a>=10)){ctlMsg("Ngưỡng không hợp lệ: cần 0 ≤ bắt đầu < dừng ≤ 100 và cách nhau ít nhất 10.",true);return;}
    sendCmd({cmd:"thr",start:a,stop:b},"ngưỡng "+a+"/"+b);
  });
}
