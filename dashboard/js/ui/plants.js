// Bang loai cay (trang Cau hinh), danh sach chon loai cay tren the vung, va dong bo cau hinh xuong thiet bi.
// Quy tac: thiet bi (readings.zcfg) phai khop bang loai cay + loai cay da chon cho vung; lech thi tu gui lenh zcfg.
import {$} from "../utils/dom.js";
import {esc} from "../utils/format.js";
import {S, UI} from "../state/store.js";
import {P, getPlant, expectedCfg, zonesUsing, newId, plantsSig, validatePlants, loadPlants, savePlants} from "../state/plants.js";
import {isOpen, publish} from "../mqtt/client.js";
import {TOPICS} from "../config.js";
import {toast} from "./controls.js";
import {curThr} from "../state/selectors.js";

const SYNC_MAX=4, SYNC_MIN_MS=2500, POLL_MS=20000;
const sync=[0,1,2].map(()=>({key:"",n:0,sentRun:null,sentT:-1,at:0}));
let D=[],dirty=false,saving=false,tblSig="",selSig="";

const num=v=>(v===null||v===undefined)?"-":(+(+v).toFixed(2)).toString().replace(".",",");
const same=(a,b)=>(a===null&&b===null)||(!!a&&!!b&&a.length===3&&b.length===3&&[0,1,2].every(i=>Math.abs(a[i]-b[i])<0.06));

/* ---------- bang nhap lieu (trang Cau hinh) ---------- */
function msg(t,bad){const n=$("plantMsg");n.textContent=t;n.style.color=bad?"var(--red)":"var(--muted)";}
function setDirty(v){dirty=v;$("plantDirty").hidden=!v;$("btnPlantSave").disabled=!v||saving;$("btnPlantReset").disabled=!v||saving;}
function rowHtml(p,i){
  const used=zonesUsing(p.id).map(z=>"Vùng "+(z+1)).join(", ");
  return '<tr data-i="'+i+'"><td><input class="pn" type="text" maxlength="40" value="'+esc(p.name).replace(/"/g,"&quot;")+'" placeholder="Tên loại cây" aria-label="Loại cây"></td>'+
    '<td><input class="ps" type="number" min="0" max="100" step="1" value="'+(isFinite(p.start)?p.start:"")+'" aria-label="Bắt đầu tưới (%)"></td>'+
    '<td><input class="pe" type="number" min="0" max="100" step="1" value="'+(isFinite(p.stop)?p.stop:"")+'" aria-label="Dừng khi đất (%)"></td>'+
    '<td><input class="pm" type="number" min="0.5" max="'+P.maxRun+'" step="0.5" value="'+(isFinite(p.min)?p.min:"")+'" aria-label="Thời gian tưới (phút)"></td>'+
    '<td class="pu">'+(used?esc(used):'<span class="hint">chưa dùng</span>')+'</td>'+
    '<td><button class="btn xs pdel" type="button" aria-label="Xóa loại cây">Xóa</button></td></tr>';
}
function buildTable(){
  $("plantBody").innerHTML=D.length?D.map(rowHtml).join(""):'<tr><td colspan="6" class="hint">Chưa có loại cây nào. Bấm “Thêm loại cây”.</td></tr>';
  tblSig=plantsSig();
}
function resetDraft(){D=P.plants.map(p=>({...p}));setDirty(false);buildTable();}

async function onSave(){
  const list=D.map(p=>({id:p.id,name:String(p.name).replace(/\s+/g," ").trim(),start:p.start,stop:p.stop,min:p.min}));
  const ids=new Set(list.map(p=>p.id)),zones=P.zones.map(z=>(z&&ids.has(z))?z:null);
  const err=validatePlants(list,P.maxRun);if(err){msg(err,true);return;}
  saving=true;setDirty(true);msg("Đang lưu…");
  const r=await savePlants(list,zones);saving=false;
  if(!r.ok){setDirty(true);msg(r.error,true);return;}
  resetDraft();refreshSelects(true);syncZones();
  msg(r.local?"Máy chủ không lưu được, bảng chỉ lưu trong trình duyệt này.":"Đã lưu bảng. Vùng nào đang dùng loại cây vừa sửa sẽ được gửi lại xuống thiết bị.",!!r.local);
  if(r.local)toast("Chưa lưu lên máy chủ","Bảng loại cây chỉ lưu trong trình duyệt này. Hãy chạy bằng server/server.py để dùng chung giữa các máy.");
}

/* ---------- danh sach chon loai cay tren the vung ---------- */
export function refreshSelects(force){
  const sig=plantsSig();
  for(let z=0;z<3;z++){
    const sel=$("zp"+z);if(!sel)continue;
    if(force||sig!==selSig){
      sel.innerHTML='<option value="">Chưa chọn (ngưỡng chung)</option>'+P.plants.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join("");
    }
    if(document.activeElement!==sel)sel.value=P.zones[z]||"";
  }
  selSig=sig;
}
async function onPick(z,id){
  const prev=P.zones[z];P.zones[z]=id||null;
  const r=await savePlants(P.plants,P.zones);
  if(!r.ok){P.zones[z]=prev;refreshSelects(true);toast("Không lưu được lựa chọn",r.error);return;}
  if(tblSig!==plantsSig()&&!dirty)resetDraft();else if(dirty)buildTable();
  refreshSelects(true);syncZones();renderPlants();
}

/* ---------- dong bo xuong thiet bi ---------- */
function send(z,exp){
  const o=exp?{cmd:"zcfg",z:z,start:exp[0],stop:exp[1],run:exp[2]}:{cmd:"zcfg",z:z,default:1};
  publish(TOPICS.cmd,JSON.stringify(o));
}
export function syncZones(){
  const r=S.r;
  if(!P.loaded||!r||!Array.isArray(r.zcfg))return;
  if(UI.broker!=="online"||UI.device!=="online"||!isOpen())return;
  for(let z=0;z<3;z++){
    const exp=expectedCfg(z),st=sync[z],key=JSON.stringify(exp);
    if(same(exp,r.zcfg[z]||null)){st.n=0;st.key=key;st.sentT=-1;continue;}
    if(st.key!==key){st.key=key;st.n=0;st.sentT=-1;st.at=0;}
    const newer=r.run!==st.sentRun||r.t>st.sentT;   // lan chay moi (thiet bi khoi dong lai, t quay ve 0) cung tinh la ban tin moi
    if(st.n>=SYNC_MAX||!newer||Date.now()-st.at<SYNC_MIN_MS)continue;   // cho ban tin MOI hon roi moi gui lai
    try{
      if(st.n===0)UI.lastSent=Date.now();   // lan dau sau khi doi: neu thiet bi tu choi thi bao
      send(z,exp);st.n++;st.sentRun=r.run;st.sentT=r.t;st.at=Date.now();
    }catch(e){console.error("Gui zcfg loi",e);}
  }
}

function zoneLine(z){
  const r=S.r,exp=expectedCfg(z),st=sync[z],TH=curThr();
  if(!P.loaded)return {t:"",c:""};
  if(!exp){
    return {t:"Dùng ngưỡng chung "+TH[0]+" / "+TH[1]+" (chưa chọn loại cây)",c:""};
  }
  const plan="bắt đầu < "+num(exp[0])+", dừng ≥ "+num(exp[1])+", tưới tối đa "+num(exp[2])+" phút";
  if(!r||!Array.isArray(r.zcfg))return {t:"Bảng: "+plan+(r?". Thiết bị chưa hỗ trợ cấu hình theo loại cây (cần main.py mới).":". Chưa có số liệu từ thiết bị."),c:"warn"};
  if(same(exp,r.zcfg[z]||null)){
    const th=r.zthr&&r.zthr[z],diff=th&&(Math.abs(th[0]-exp[0])>0.05||Math.abs(th[1]-exp[1])>0.05);
    return {t:"✓ Bắt đầu < "+num(exp[0])+" · Dừng ≥ "+num(exp[1])+(diff?" (hiệu lực "+num(th[0])+" / "+num(th[1])+")":""),c:"ok"};
  }
  if(UI.broker!=="online"||UI.device!=="online")return {t:"Bảng: "+plan+". Thiết bị đang offline, sẽ gửi khi online.",c:"warn"};
  if(st.n>=SYNC_MAX)return {t:"Thiết bị chưa nhận cấu hình sau "+SYNC_MAX+" lần gửi. Xem nhật ký hoạt động hoặc chọn lại loại cây.",c:"bad"};
  return {t:"Đang gửi cấu hình xuống thiết bị: "+plan+"…",c:"warn"};
}
export function renderPlants(){
  refreshSelects(false);
  for(let z=0;z<3;z++){const n=$("zs"+z);if(!n)continue;const l=zoneLine(z);n.textContent=l.t;n.className="zsync "+l.c;}
}

export async function initPlants(){
  $("btnPlantAdd").addEventListener("click",()=>{
    if(D.length>=30){msg("Tối đa 30 loại cây.",true);return;}
    D.push({id:newId(),name:"",start:40,stop:60,min:Math.min(5,P.maxRun)});setDirty(true);buildTable();msg("");
    const rows=$("plantBody").querySelectorAll("tr");const last=rows[rows.length-1];if(last)last.querySelector(".pn").focus();
  });
  $("btnPlantSave").addEventListener("click",onSave);
  $("btnPlantReset").addEventListener("click",()=>{resetDraft();msg("Đã bỏ các thay đổi chưa lưu.");});
  $("plantBody").addEventListener("input",e=>{
    const tr=e.target.closest("tr[data-i]");if(!tr)return;const p=D[+tr.dataset.i];if(!p)return;
    const c=e.target.className;
    if(c==="pn")p.name=e.target.value;
    else{const v=e.target.value.trim()===""?NaN:+e.target.value;if(c==="ps")p.start=v;else if(c==="pe")p.stop=v;else if(c==="pm")p.min=v;}
    setDirty(true);
  });
  $("plantBody").addEventListener("click",e=>{
    const b=e.target.closest(".pdel");if(!b)return;
    const i=+b.closest("tr").dataset.i,p=D[i];if(!p)return;
    const used=zonesUsing(p.id);
    if(used.length&&!confirm("“"+(p.name||"loại cây này")+"” đang được gán cho "+used.map(z=>"Vùng "+(z+1)).join(", ")+". Xóa rồi lưu bảng thì các vùng đó quay về ngưỡng chung. Tiếp tục?"))return;
    D.splice(i,1);setDirty(true);buildTable();
  });
  for(let z=0;z<3;z++){const sel=$("zp"+z);if(sel)sel.addEventListener("change",e=>onPick(z,e.target.value));}
  await loadPlants();
  resetDraft();refreshSelects(true);renderPlants();
  if(P.source==="local")msg("Chưa đọc được bảng từ máy chủ; đang dùng bản lưu trong trình duyệt.",true);
  // may khac sua bang thi cap nhat (khong ghi de khi dang go do)
  setInterval(async()=>{
    if(dirty||saving||document.hidden)return;
    const before=plantsSig();await loadPlants();
    if(plantsSig()!==before){resetDraft();refreshSelects(true);renderPlants();}
  },POLL_MS);
}
