// Ket noi MQTT qua WebSockets: tu dong noi lai, subscribe irrigation/#, publish lenh
import {enc, mqStr, concat, packet, connectPacket, subscribePacket, parsePackets, decodePublish} from "./codec.js";
import {TOPICS} from "../config.js";

// Ma client co dinh trong tab + phien khong xoa (clean session = 0): khi mat mang roi noi lai, broker gui bu
// cac ban tin QoS 1 da bo lo trong luc offline (can thiet bi publish QoS 1 va broker bat persistence).
function clientId(){
  try{let id=sessionStorage.getItem("irrigation_mqtt_cid");if(!id){id="dash_"+Math.random().toString(16).slice(2,10);sessionStorage.setItem("irrigation_mqtt_cid",id);}return id;}
  catch(e){return "dash_"+Math.random().toString(16).slice(2,10);}
}
export let WS=null;   // WebSocket dang dung, de gui lenh dieu khien
export function startMqtt(url,onState,onMessage){
  let ws=null,buf=new Uint8Array(0),ping=null;
  function connect(){
    onState("connecting");
    try{ws=new WebSocket(url,"mqtt");}catch(e){setTimeout(connect,3000);return;}
    ws.binaryType="arraybuffer";WS=ws;
    ws.onopen=()=>{ws.send(connectPacket(clientId(),true));};
    ws.onmessage=(ev)=>{
      try{
        buf=concat(buf,new Uint8Array(ev.data));
        const r=parsePackets(buf);buf=r.rest;
        for(const p of r.packets){
          if(p.type===2){
            if(p.body[1]===0){ws.send(subscribePacket(1,TOPICS.all,1));onState("online");
              clearInterval(ping);ping=setInterval(()=>{try{ws.send(Uint8Array.of(0xC0,0));}catch(e){}},20000);}
            else onState("refused");
          }else if(p.type===3){const m=decodePublish(p);if(m.qos===1)ws.send(Uint8Array.of(0x40,2,m.pid>>8,m.pid&255));onMessage(m.topic,m.payload,m.retain);}
        }
      }catch(e){console.error(e);}
    };
    ws.onclose=()=>{clearInterval(ping);buf=new Uint8Array(0);onState("offline");setTimeout(connect,3000);};
    ws.onerror=()=>{try{ws.close();}catch(e){}};
  }
  connect();
}

export function isOpen(){return !!WS&&WS.readyState===1;}
export function publish(topic,payload){WS.send(packet(0x30,concat(mqStr(topic),enc.encode(payload))));}
