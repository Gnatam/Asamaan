export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';
export type Role = 'operator' | 'analyst' | 'engineer' | 'director' | 'admin';
export type ManeuverWorkflow = 'simulated' | 'submitted' | 'approved' | 'rejected' | 'executed';

export type AccountStatus = 'active' | 'pending' | 'rejected';
export interface User { id: string; email: string; name: string; role: Role; title: string; status?: AccountStatus }
export interface RegisterRequest { name: string; email: string; password: string; requested_role: Exclude<Role, 'admin'>; motivation: string }
export interface AccessRequest { email: string; name: string; requested_role: Role; motivation: string; requested_at: string }
export interface LoginResponse { token: string; expires_at: string; user: User }

export interface OrbitalState {
  timestamp: string;
  frame: 'EME2000' | 'GCRF' | 'ITRF';
  position_m: [number, number, number];
  velocity_mps: [number, number, number];
  covariance_6x6: number[][];
}

export interface SpaceObject {
  id: string;
  name: string;
  kind: 'satellite' | 'debris';
  altitude_km: number;
  inclination_deg: number;
  raan_deg: number;
  phase_deg: number;
  velocity_kms: number;
  status: string;
  state: OrbitalState;
}

export interface Conjunction {
  id: string;
  primary_id: string;
  secondary_id: string;
  tca: string;
  miss_distance_m: number;
  pc: number;
  risk_level: RiskLevel;
  status: 'new' | 'monitoring' | 'escalated' | 'mitigated';
  source: 'demo' | 'orekit' | 'fusion';
}

export interface Alert {
  id: string;
  conjunction_id: string;
  status: 'new' | 'acknowledged' | 'closed';
  severity: RiskLevel;
  created_at: string;
  acknowledged_by: string | null;
}

export interface ManeuverRequest { conjunction_id: string; satellite_id: string; delay_minutes: number; max_delta_v_mps: number }

export interface WorkflowEvent { at: string; actor: string; role: Role; action: string; comment: string }

export interface ManeuverResult {
  id: string;
  workflow: ManeuverWorkflow;
  simulated: boolean;
  algorithm: string;
  conjunction_id: string;
  satellite_id: string;
  delay_minutes: number;
  before_pc: number;
  after_pc: number;
  before_miss_distance_m: number;
  after_miss_distance_m: number;
  delta_v_mps: number;
  generated_at: string;
  created_by: string;
  history: WorkflowEvent[];
  warning: string;
}

export interface Overview {
  objects_tracked: number;
  conjunction_count: number;
  critical_alerts: number;
  open_alerts: number;
  evaluated_maneuvers: number;
  pending_decisions: number;
  mode: 'demo' | 'live';
  updated_at: string;
}

export interface AuditEntry { id: number; at: string; actor: string; role: Role; action: string; target: string }

export interface PipelineModule {
  id: number;
  name: string;
  tools: string;
  status: 'validated' | 'demo' | 'pending';
  summary: string;
}

export interface EventMessage { type: string; timestamp: string; payload: Record<string, unknown> }

export interface MissionData {
  overview: Overview;
  objects: SpaceObject[];
  conjunctions: Conjunction[];
  alerts: Alert[];
  maneuvers: ManeuverResult[];
  modules: PipelineModule[];
}
