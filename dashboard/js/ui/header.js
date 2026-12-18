// Thanh tieu de: trang thai broker / thiet bi / lan chay va banner canh bao
import {$} from "../utils/dom.js";
import {S, UI} from "../state/store.js";

export function renderHeader(){
  const bOk=UI.broker==="online",dOn=UI.device==="online";
  $("pBroker").className="pill "+(bOk?"good":"bad");
  $("tBroker").textContent=bOk?"Đã nối broker":(UI.broker==="refused"?"Broker từ chối":"Đang nối lại broker");
  $("pDev").className="pill "+(UI.device===null?"":(dOn?"good":"bad"));
  $("tDev").textContent=UI.device===null?"Thiết bị: chưa rõ":(dOn?"Thiết bị: online":"Thiết bị: offline");
  $("tRun").textContent=S.run===null?"Chưa có lần chạy":("Lần chạy "+S.run+(S.r?" · t = "+S.r.t+" s":""));
  document.body.classList.toggle("stale",!bOk||!dOn);
  if(!bOk)$("banner").textContent="Chưa nối được broker. Kiểm tra Mosquitto đang chạy và đã mở cổng WebSockets 9001.";
  if(!bOk && UI.httpReading){
    const p=UI.httpReading;
    $("tRun").textContent="Lịch sử HTTP · Lần chạy "+p.run+" · t = "+Math.floor(p.sim_t)+" s";
    $("banner").textContent="Mất MQTT. "+(UI.httpHistoryError?"HTTP lỗi, giữ lịch sử cuối.":"Nhật ký và biểu đồ lấy dữ liệu đã đồng bộ qua HTTP.")+" Điều khiển và số liệu trực tiếp MQTT không khả dụng.";
  }
  else if(bOk&&!dOn)$("banner").textContent=S.r?("Thiết bị đang offline. Số liệu hiển thị là bản tin cuối cùng (lần chạy "+S.r.run+", t = "+S.r.t+" s)."):"Thiết bị đang offline và chưa có số liệu.";
}
