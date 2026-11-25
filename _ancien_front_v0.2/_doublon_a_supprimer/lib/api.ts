import type { Alert, Conjunction, EventMessage, ManeuverRequest, ManeuverResult, MissionData, Overview, SpaceObject } from '../types';
import { DEMO } from './demo';

const base = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/,'') ?? '';
export const wsUrl = import.meta.env.VITE_WS_URL ?? `${location.protocol==='https:'?'wss:':'ws:'}//${location.host}/ws/events`;

export async function request<T>(path:string,init?:RequestInit):Promise<T>{
  const res=await fetch(`${base}${path}`,{...init,headers:{'Content-Type':'application/json',...init?.headers},signal:init?.signal??AbortSignal.timeout(4500)});
  if(!res.ok)throw new Error(`HTTP ${res.status} : ${path}`);
  return res.json() as Promise<T>;
}

export async function loadMission(signal?:AbortSignal):Promise<MissionData>{
  try{
    const [overview,satellites,conjunctions,alerts,maneuvers]=await Promise.all([
      request<Overview>('/api/overview',{signal}),request<SpaceObject[]>('/api/satellites',{signal}),
      request<Conjunction[]>('/api/conjunctions',{signal}),request<Alert[]>('/api/alerts',{signal}),
      request<ManeuverResult[]>('/api/maneuvers',{signal})
    ]);
    return {overview,satellites,conjunctions,alerts,maneuvers,source:'api'};
  }catch(error){if(signal?.aborted)throw error;return {...DEMO,overview:{...DEMO.overview}}}
}
export async function simulate(req:ManeuverRequest):Promise<ManeuverResult>{
  return request<ManeuverResult>('/api/maneuvers/simulate',{method:'POST',body:JSON.stringify(req)});
}
export async function acknowledge(id:string):Promise<Alert>{return request<Alert>(`/api/alerts/${encodeURIComponent(id)}/acknowledge`,{method:'POST'})}
export function parseEvent(payload:string):EventMessage|null{
  try{const value:unknown=JSON.parse(payload);if(value&&typeof value==='object'&&'type'in value&&typeof value.type==='string')return value as EventMessage}catch{return null}return null;
}
