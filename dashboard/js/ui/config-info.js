// Thong tin hien thi (chi doc) o trang Cau hinh tuoi va Cau hinh ket noi
import {$} from "../utils/dom.js";
import {S, UI} from "../state/store.js";
import {P} from "../state/plants.js";
import {TOPICS} from "../config.js";

const setT=(id,t)=>{const e=$(id);if(e)e.textContent=t;};
export function renderConfigInfo(r){
  setT("cfgMode",!r||r.mode===undefined?"Chưa rõ":(r.mode==="manual"?"Thủ công":"Tự động"));
  setT("cfgMaxRun",String(P.maxRun));
  setT("cfgBroker",UI.broker==="online"?"Đã kết nối":(UI.broker==="refused"?"Broker từ chối":"Đang nối lại"));
  setT("cfgSub",TOPICS.all);setT("cfgCmd",TOPICS.cmd);
  setT("cfgDev",UI.device===null?"Chưa rõ":(UI.device==="online"?"Đang hoạt động":"Ngoại tuyến"));
  setT("cfgRun",S.run===null?"Chưa có lần chạy":("Lần chạy "+S.run+(S.r?" · t = "+S.r.t+" s":"")));
  setT("cfgMsgs",String(S.msgs));
  setT("cfgPlantSrc",P.source==="server"?"Máy chủ (dùng chung mọi máy)":(P.source==="local"?"Trình duyệt này (dự phòng, chưa đọc được máy chủ)":"Chưa tải"));
}
