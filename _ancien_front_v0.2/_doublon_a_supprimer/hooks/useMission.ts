import { useCallback, useEffect, useRef, useState } from 'react';
import type { EventMessage, MissionData } from '../types';
import { DEMO } from '../lib/demo';
import { loadMission, parseEvent, wsUrl } from '../lib/api';

export function useMission(){
  const [data,setData]=useState<MissionData>(DEMO);
  const [connected,setConnected]=useState(false);
  const [loading,setLoading]=useState(true);
  const [lastEvent,setLastEvent]=useState<EventMessage|null>(null);
  const active=useRef(true);
  const refresh=useCallback(async(signal?:AbortSignal)=>{
    try{const result=await loadMission(signal);if(active.current)setData(result)}catch{/* handled by fallback */}
    finally{if(active.current)setLoading(false)}
  },[]);

  useEffect(()=>{active.current=true;const controller=new AbortController();void refresh(controller.signal);return()=>{active.current=false;controller.abort()}},[refresh]);
  useEffect(()=>{
    if(data.source!=='api')return;
    let timer:ReturnType<typeof setTimeout>|undefined;
    let socket:WebSocket|undefined;
    let stopped=false;
    let retries=0;
    const connect=()=>{
      if(stopped)return;
      socket=new WebSocket(wsUrl);
      socket.onopen=()=>{retries=0;setConnected(true)};
      socket.onmessage=(ev)=>{const event=parseEvent(String(ev.data));if(event){setLastEvent(event);if(event.type==='alert.updated'||event.type==='maneuver.evaluated')void refresh()}};
      socket.onclose=()=>{setConnected(false);if(!stopped)timer=setTimeout(connect,Math.min(1000*2**Math.min(retries++,5),30000))};
      socket.onerror=()=>socket?.close();
    };
    connect();
    return()=>{stopped=true;clearTimeout(timer);socket?.close();setConnected(false)};
  },[data.source,refresh]);
  return {data,connected,loading,lastEvent,refresh};
}
