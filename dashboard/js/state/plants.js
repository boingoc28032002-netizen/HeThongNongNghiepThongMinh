// Bang loai cay (ngưỡng + thoi gian tuoi) va loai cay cua tung vung.
// Nguon su that: may chu (GET/POST /api/plants -> data/plants.json), dung chung moi trinh duyet.
// Mat may chu thi dung ban luu dem trong localStorage. Thiet bi chi nhan SO (lenh zcfg), khong luu ten cay.
import {PLANTS_KEY} from "../config.js";
import {apiCall} from "../auth.js";

export const MAX_RUN_MIN_DEFAULT=120;   // tran an toan; phai khop zone_run_cap_s / 60 trong firmware (may chu cung bao lai qua maxRunMin)
export const P={plants:[],zones:[null,null,null],loaded:false,source:"none",maxRun:MAX_RUN_MIN_DEFAULT};
const DEFAULT={plants:[{id:"bap",name:"Bắp",start:35,stop:50,min:5}],zones:[null,null,null]};

export const getPlant=id=>P.plants.find(p=>p.id===id)||null;
export function expectedCfg(z){const p=getPlant(P.zones[z]);return p?[p.start,p.stop,p.min]:null;}   // null = dung nguong chung
export const zonesUsing=id=>[0,1,2].filter(z=>P.zones[z]===id);
export const newId=()=>"p"+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
export const plantsSig=()=>JSON.stringify([P.plants,P.zones]);

// Tra ve chuoi loi (tieng Viet) hoac "" neu hop le. Phai khop validate_plants() trong server/server.py.
export function validatePlants(list,maxRun){
  if(list.length>30)return "Tối đa 30 loại cây.";
  const names=new Set();
  for(let i=0;i<list.length;i++){
    const p=list[i],name=String(p.name||"").replace(/\s+/g," ").trim(),row="Dòng "+(i+1)+(name?" ("+name+")":"")+": ";
    if(!name)return row+"chưa nhập tên loại cây.";
    if(name.length>40)return row+"tên tối đa 40 ký tự.";
    if(names.has(name.toLowerCase()))return row+"tên bị trùng.";
    names.add(name.toLowerCase());
    if(![p.start,p.stop,p.min].every(v=>typeof v==="number"&&isFinite(v)))return row+"ngưỡng và thời gian phải là số.";
    if(!(p.start>=0&&p.stop<=100&&p.start<p.stop&&p.stop-p.start>=10))return row+"cần 0 ≤ bắt đầu < dừng ≤ 100 và cách nhau ít nhất 10.";
    if(!(p.min>=0.5&&p.min<=maxRun))return row+"thời gian tưới từ 0,5 đến "+maxRun+" phút.";
  }
  return "";
}

function apply(d,source){
  P.plants=d.plants.map(p=>({id:p.id,name:p.name,start:+p.start,stop:+p.stop,min:+p.min}));
  P.zones=[0,1,2].map(z=>(d.zones&&d.zones[z]&&P.plants.some(p=>p.id===d.zones[z]))?d.zones[z]:null);
  P.loaded=true;P.source=source;
}
function cache(){try{localStorage.setItem(PLANTS_KEY,JSON.stringify({plants:P.plants,zones:P.zones}));}catch(e){}}
function cached(){try{const d=JSON.parse(localStorage.getItem(PLANTS_KEY)||"null");if(d&&Array.isArray(d.plants)&&Array.isArray(d.zones))return d;}catch(e){}return null;}

export async function loadPlants(){
  const r=await apiCall("GET","/api/plants");
  if(r.ok&&Array.isArray(r.plants)){
    if(typeof r.maxRunMin==="number")P.maxRun=r.maxRunMin;
    apply(r,"server");cache();return true;
  }
  if(!P.loaded){const c=cached();apply(c||DEFAULT,"local");}   // may chu loi: dung ban luu dem (hoac mac dinh)
  return false;
}

// Luu len may chu; may chu khong co (status 0) thi chi luu o trinh duyet. Tra ve {ok, error?, local?}
export async function savePlants(plants,zones){
  const err=validatePlants(plants,P.maxRun);if(err)return {ok:false,error:err};
  const r=await apiCall("POST","/api/plants",{plants:plants,zones:zones});
  if(r.ok){apply(r,"server");cache();return {ok:true};}
  if(r.status===0||r.status===404||r.status===500){apply({plants:plants,zones:zones},"local");cache();return {ok:true,local:true,error:r.error};}
  return {ok:false,error:r.error||"Lưu bảng thất bại."};
}
