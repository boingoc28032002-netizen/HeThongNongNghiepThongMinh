// Sidebar: mo rong (ghim) <-> thanh icon. Re chuot vao thanh icon thi mo tam (de len noi dung, khong day noi dung).
// Chi doi class tren <html>; DOM menu khong bi dong vao nen menu con va trang dang chon duoc giu nguyen.
const KEY="sidebarPinned";
const root=document.documentElement;
const $=id=>document.getElementById(id);

export function initSidebar(){
  const nav=$("appNav"),tog=$("navToggle"),content=document.querySelector(".content");
  if(!nav||!tog)return;
  const touch=window.matchMedia("(hover:none)");
  let pinned=true,open=false,timer=null;
  try{pinned=localStorage.getItem(KEY)!=="0";}catch(e){}

  // tooltip ten muc khi Sidebar o dang thanh icon
  nav.querySelectorAll(".nav-i").forEach(a=>{const t=a.querySelector(".nav-t");if(t)a.title=t.textContent.trim();});

  function apply(){
    root.classList.toggle("nav-collapsed",!pinned);
    root.classList.toggle("nav-open",!pinned&&open);
    const lbl=pinned?"Thu gọn Sidebar":"Mở rộng và ghim Sidebar";
    tog.title=lbl;tog.setAttribute("aria-label",lbl);tog.setAttribute("aria-expanded",String(pinned));
  }
  const save=()=>{try{localStorage.setItem(KEY,pinned?"1":"0");}catch(e){}};
  const cancel=()=>{clearTimeout(timer);timer=null;};
  const openNav=()=>{cancel();if(pinned||open)return;open=true;apply();};
  const closeNav=()=>{cancel();if(pinned||!open)return;open=false;apply();};

  // hover vao thanh icon -> mo tam sau mot nhip ngan (tranh bat nham khi lia chuot qua)
  nav.addEventListener("mouseenter",()=>{
    if(pinned||touch.matches)return;
    cancel();timer=setTimeout(openNav,120);
  });
  nav.addEventListener("mouseleave",()=>{
    if(pinned||touch.matches)return;
    cancel();timer=setTimeout(closeNav,250);
  });

  tog.addEventListener("click",()=>{pinned=!pinned;open=false;save();apply();});

  // cham/bam vao nhom menu khi dang la thanh icon -> mo tam de thay menu con
  nav.addEventListener("click",e=>{
    if(!pinned&&!open&&e.target.closest(".nav-p"))openNav();
    if(touch.matches&&e.target.closest("a[data-view]"))closeNav();
  });
  document.addEventListener("pointerdown",e=>{if(open&&!pinned&&!nav.contains(e.target))closeNav();});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&open){closeNav();}});

  // bieu do tinh lai kich thuoc mot lan khi noi dung dich xong (khong bat resize moi khung hinh)
  if(content)content.addEventListener("transitionend",e=>{
    if(e.target===content&&e.propertyName==="margin-left")window.dispatchEvent(new Event("resize"));
  });

  apply();
}
