// Dieu huong theo menu: 5 menu chinh, menu con mo rong/thu gon, trang thai active.
// Moi route hien cac khoi co data-pages chua ten route do.
import {$} from "../utils/dom.js";

const ROUTES={
  "overview":{t:"Tổng quan hệ thống"},
  "zones-overview":{t:"Tổng quan khu vực",g:"zones"},
  "zones-detail":{t:"Giám sát từng vùng",g:"zones"},
  "zones-devices":{t:"Thiết bị và cảm biến",g:"zones"},
  "charts-sensors":{t:"Biểu đồ cảm biến",g:"charts"},
  "charts-stats":{t:"Thống kê vận hành",g:"charts"},
  "log":{t:"Nhật ký hoạt động"},
  "config-irrigation":{t:"Cấu hình tưới",g:"config"},
  "config-connection":{t:"Cấu hình kết nối",g:"config"}
};
const ALIAS={zones:"zones-overview",charts:"charts-sensors",config:"config-irrigation"};   // duong dan cu van dung duoc

function setGroup(g,open){
  const grp=document.querySelector('.nav-g[data-group="'+g+'"]');if(!grp)return;
  const b=grp.querySelector(".nav-p"),sub=grp.querySelector(".nav-sub");
  b.setAttribute("aria-expanded",String(open));sub.hidden=!open;
}

function show(raw){
  let v=ALIAS[raw]||raw;
  if(!ROUTES[v])v="overview";
  const R=ROUTES[v];
  document.querySelectorAll("[data-pages]").forEach(e=>{e.hidden=!e.dataset.pages.split(" ").includes(v);});
  document.querySelectorAll(".nav-i[data-view],.nav-s[data-view]").forEach(a=>{
    const on=a.dataset.view===v;
    a.classList.toggle("active",on);
    if(on)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");
  });
  document.querySelectorAll(".nav-g").forEach(grp=>{
    const has=grp.dataset.group===R.g;
    grp.querySelector(".nav-p").classList.toggle("has-active",has);
    if(has)setGroup(grp.dataset.group,true);   // vao trang con thi tu mo nhom cha; nhom khac giu nguyen de nguoi dung tu dong/mo
  });
  $("pageTitle").textContent=R.t;
  if(raw!==v&&raw)history.replaceState(null,"","#"+v);
  const m=document.querySelector(".main");if(m)m.scrollTop=0;
}

export function initPages(){
  document.querySelectorAll(".nav-i[data-view],.nav-s[data-view]").forEach(a=>a.addEventListener("click",e=>{
    e.preventDefault();
    history.replaceState(null,"","#"+a.dataset.view);
    show(a.dataset.view);
  }));
  document.querySelectorAll(".nav-p").forEach(b=>b.addEventListener("click",()=>{
    setGroup(b.closest(".nav-g").dataset.group,b.getAttribute("aria-expanded")!=="true");
  }));
  window.addEventListener("hashchange",()=>show(location.hash.slice(1)));
  show(location.hash.slice(1));
}
