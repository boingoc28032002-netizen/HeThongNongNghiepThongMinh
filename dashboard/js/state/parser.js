// Phan tich chuoi su kien tu thiet bi thanh doi tuong co cau truc
function rejectText(r){
  if(r.indexOf("can che do thu cong")===0)return "cần chuyển sang chế độ Thủ công";
  if(r.indexOf("water_low")===0)return "mực nước bể đang thấp";
  if(r.indexOf("chua mo van")===0)return "chưa có van nào đang mở, hãy mở van trước khi bật bơm";
  if(r.indexOf("tat bom truoc")===0)return "phải tắt bơm trước khi đóng van cuối cùng";
  if(r.indexOf("bom dang nghi")===0)return "bơm đang nghỉ sau khi chạy quá thời gian tối đa ("+r.replace(/\D+/g," ").trim()+" s nữa mới bật lại được)";
  if(r.indexOf("nguong")===0)return "ngưỡng không hợp lệ";
  if(r.indexOf("thoi gian tuoi")===0)return "thời gian tưới không hợp lệ ("+r.replace("thoi gian tuoi","").trim()+")";
  if(r.indexOf("vung khong")===0)return "vùng không hợp lệ";
  return r;
}
export function parseEvent(e){
  const text=String(e.text);
  let m=/^STATE (\w+) -> (\w+) zone=(\w+) t=[\d.]+ ?(.*)$/.exec(text);
  if(m)return {t:e.t,kind:"state",from:m[1],to:m[2],zone:m[3]==="None"?null:+m[3],note:m[4]||""};
  m=/^WATER (low|ok) ([\d.]+)/.exec(text);
  if(m)return {t:e.t,kind:"water",level:m[1],val:m[2],zone:null,note:""};
  const ev=(zone,txt,tag)=>({t:e.t,kind:"env",zone:zone,tag:tag||"",text:txt});
  m=/^TEMP band (\w+) -> (\w+) (\S+)/.exec(text);
  if(m){const nm={normal:"bình thường",hot:"nóng",cool:"mát"};return ev(null,"Nhiệt độ chuyển sang mức "+(nm[m[2]]||m[2])+" ("+m[3]+"): hệ thống tự chỉnh ngưỡng tưới");}
  m=/^TEMP (hot|cold) alarm (on|off)/.exec(text);
  if(m)return ev(null,(m[2]==="on"?"Cảnh báo: trời ":"Hết cảnh báo: trời ")+(m[1]==="hot"?"quá nóng":"quá lạnh"),m[2]==="on"?"warn":"ok");
  m=/^TEMP (fault|ok)$/.exec(text);
  if(m)return ev(null,m[1]==="fault"?"Cảm biến nhiệt độ hỏng: dùng ngưỡng mặc định":"Cảm biến nhiệt độ đã hoạt động lại",m[1]==="fault"?"warn":"ok");
  m=/^NIGHT (on|off)/.exec(text);
  if(m)return ev(null,m[1]==="on"?"Trời tối: chuyển sang chế độ ban đêm":"Trời sáng: hết chế độ ban đêm");
  m=/^HARSH (on|off)/.exec(text);
  if(m)return ev(null,m[1]==="on"?"Nắng gắt: hoãn tưới các vùng chưa quá khô":"Hết nắng gắt, tưới bình thường");
  m=/^DEFER zone=(\d+) (on harsh|off)/.exec(text);
  if(m)return ev(+m[1],m[2]==="off"?"Hết hoãn, vùng được tưới lại":"Hoãn tưới vì nắng gắt");
  m=/^MODE (\w+)/.exec(text);
  if(m)return ev(null,"Đã chuyển sang chế độ "+(m[1]==="manual"?"Thủ công (bạn tự điều khiển)":"Tự động"));
  m=/^MANUAL pump (on|off)( auto)?/.exec(text);
  if(m)return ev(null,m[2]?"Bơm tự tắt (bể nước thấp, chạy quá lâu hoặc không còn van mở)":"Bạn đã "+(m[1]==="on"?"bật bơm":"tắt bơm"),m[2]?"warn":"");
  m=/^MANUAL zone=(\d+) (on|off)/.exec(text);
  if(m)return ev(+m[1],"Bạn đã "+(m[2]==="on"?"mở van":"đóng van"));
  m=/^STOP all/.exec(text);
  if(m)return ev(null,"DỪNG KHẨN CẤP: đã tắt bơm và đóng mọi van","warn");
  m=/^ZCFG zone=(\d+) default/.exec(text);
  if(m)return ev(+m[1],"Dùng ngưỡng chung (chưa chọn loại cây)");
  m=/^ZCFG zone=(\d+) (\d+) (\d+) ([\d.]+)/.exec(text);
  if(m)return ev(+m[1],"Áp dụng loại cây: tưới khi đất < "+m[2]+"%, dừng khi ≥ "+m[3]+"%, tối đa "+m[4]+" phút");
  m=/^THR (\d+) (\d+)/.exec(text);
  if(m)return ev(null,"Đổi ngưỡng tưới chung: tưới khi đất < "+m[1]+"%, dừng khi ≥ "+m[2]+"%");
  m=/^CMD rejected: (.*)$/.exec(text);
  if(m){const why=rejectText(m[1]);const o=ev(null,"Thiết bị không thực hiện lệnh: "+why,"warn");o.reject=why;return o;}
  return {t:e.t,kind:"other",zone:null,note:text};
}
