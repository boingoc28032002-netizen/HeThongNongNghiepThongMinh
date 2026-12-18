const total = obj => Object.values(obj).reduce((a,b)=>a+b,0);
const fmt = n => n.toLocaleString('vi-VN');
export function initSyncStatus(){
  const set = (id,value) => {const el=document.getElementById(id); if(el) el.textContent=value;};
  async function poll(){
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),4000);
    try{
      const res=await fetch('/api/sync/status',{credentials:'same-origin',cache:'no-store',signal:controller.signal});
      set('syncHttp','Đã kết nối');
      if(!res.ok) throw new Error('HTTP '+res.status);
      const d=await res.json();
      if(!d.ok) throw new Error('Status unavailable');
      set('syncWorker',d.worker_fresh?'Đang phản hồi':'Chưa rõ / mất heartbeat');
      set('syncTotal',fmt(total(d.synced)));
      set('syncPending',d.pending?fmt(total(d.pending)):'—');
      set('syncLast','Lần nhận dữ liệu mới cuối: '+(d.last_received_at?new Date(d.last_received_at*1000).toLocaleString('vi-VN'):'—'));
      set('syncDetail',d.pending?'Chờ ACK theo loại: cảm biến '+fmt(d.pending.readings)+', sự kiện '+fmt(d.pending.events)+', điều khiển '+fmt(d.pending.controls)+'. Số liệu tại heartbeat gần nhất.':'Chưa có số liệu chờ ACK mới; không thể xác nhận đã đồng bộ hết.');
    }catch(e){
      set('syncHttp',e.message.startsWith('HTTP ')?'Có phản hồi ('+e.message+')':'Không truy xuất được trạng thái');
      set('syncWorker','Chưa rõ'); set('syncPending','—'); set('syncTotal','—');
      set('syncLast','Lần nhận dữ liệu cuối: —'); set('syncDetail','Không có số liệu hiện tại. Sẽ tự thử lại.');
    }finally{clearTimeout(timer);setTimeout(poll,5000);}
  }
  poll();
}
