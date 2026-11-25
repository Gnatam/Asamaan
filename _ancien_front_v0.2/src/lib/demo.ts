import type { Alert, Conjunction, MissionData, OrbitalState, SpaceObject } from '../types';

const now = new Date();
const later = (hours:number) => new Date(now.getTime()+hours*3600_000).toISOString();
const matrix = () => Array.from({length:6},(_,i)=>Array.from({length:6},(_,j)=>i===j?(i<3?10_000:1):0));
const objectRows: [string,string,'satellite'|'debris',number,number,number][] = [
  ['SAT-001','SORA-Observer A','satellite',548.2,53.1,7.59],
  ['SAT-014','LEO-Relay B','satellite',612,97.4,7.54],
  ['SAT-023','EarthScan-07','satellite',476.8,51.6,7.63],
  ['SAT-056','Orbital Mapper','satellite',701.5,98,7.47],
  ['DEB-042','Fragment-042','debris',548.6,53.3,7.61],
  ['DEB-116','Fragment-116','debris',613.3,97.1,7.55],
  ['SAT-081','CubeSat-A1','satellite',478.1,51.7,7.61],
  ['DEB-019','Fragment-019','debris',699.8,97.9,7.48]
];
export const satellites:SpaceObject[]=objectRows.map(([id,name,kind,altitude_km,inclination_deg,velocity_kms],index)=>{
  const state:OrbitalState={timestamp:now.toISOString(),frame:'EME2000',position_m:[6_900_000+index*900,1_200_000+index*700,500_000+index*400],velocity_mps:[-100-index,velocity_kms*1000,16+index],covariance_6x6:matrix()};
  return {id,name,kind,altitude_km,inclination_deg,velocity_kms,status:kind==='debris'?'non-maneuverable':'surveillance',state};
});
const conjunctionRows:[string,string,string,number,number,number,'critical'|'high'|'low'][]=[
  ['CNJ-2026-001','SAT-001','DEB-042',2.23,115,2.4e-3,'critical'],
  ['CNJ-2026-002','SAT-014','DEB-116',5.7,286,8.1e-5,'high'],
  ['CNJ-2026-003','SAT-023','SAT-081',11.15,418,3.2e-5,'high'],
  ['CNJ-2026-004','SAT-056','DEB-019',22.58,2100,1.5e-7,'low'],
];
export const conjunctions:Conjunction[]=conjunctionRows.map(([id,primary_id,secondary_id,hours,miss_distance_m,pc,risk_level])=>({id,primary_id,secondary_id,tca:later(hours),miss_distance_m,pc,risk_level,status:'monitoring',source:'demo'}));
export const alerts:Alert[]=conjunctions.filter(c=>c.risk_level!=='low').map((c,i)=>({id:`ALT-${String(i+1).padStart(3,'0')}`,conjunction_id:c.id,status:'new',severity:c.risk_level,created_at:now.toISOString()}));
export const DEMO:MissionData={overview:{objects_tracked:satellites.length,conjunction_count:conjunctions.length,critical_alerts:1,evaluated_maneuvers:0,mode:'demo',updated_at:now.toISOString()},satellites,conjunctions,alerts,maneuvers:[],source:'demo'};
