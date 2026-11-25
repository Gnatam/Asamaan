export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';
export interface OrbitalState { timestamp:string; frame:'EME2000'|'GCRF'|'ITRF'; position_m:[number,number,number]; velocity_mps:[number,number,number]; covariance_6x6:number[][] }
export interface SpaceObject { id:string; name:string; kind:'satellite'|'debris'; altitude_km:number; inclination_deg:number; velocity_kms:number; status:string; state:OrbitalState }
export interface Conjunction { id:string; primary_id:string; secondary_id:string; tca:string; miss_distance_m:number; pc:number; risk_level:RiskLevel; status:string; source:'demo'|'orekit'|'fusion' }
export interface Alert { id:string; conjunction_id:string; status:'new'|'acknowledged'|'closed'; severity:RiskLevel; created_at:string }
export interface Overview { objects_tracked:number; conjunction_count:number; critical_alerts:number; evaluated_maneuvers:number; mode:'demo'|'live'; updated_at:string }
export interface ManeuverRequest { conjunction_id:string; satellite_id:string; delay_minutes:number; max_delta_v_mps:number }
export interface ManeuverResult { id:string; status:'completed'|'failed'; simulated:boolean; algorithm:string; conjunction_id:string; before_pc:number; after_pc:number; before_miss_distance_m:number; after_miss_distance_m:number; delta_v_mps:number; generated_at:string; warning:string }
export interface EventMessage { type:string; timestamp:string; payload:Record<string,unknown> }
export interface MissionData { overview:Overview; satellites:SpaceObject[]; conjunctions:Conjunction[]; alerts:Alert[]; maneuvers:ManeuverResult[]; source:'api'|'demo' }
