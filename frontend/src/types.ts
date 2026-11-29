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
  /** modules : trajectoire du module 1 et état estimé par le module 3. */
  source?: 'demo' | 'modules';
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
  relative_velocity_mps?: number | null;
  pc_method?: string | null;
  /** Distance réelle dans la simulation Orekit (vérité terrain). */
  true_miss_distance_m?: number | null;
  /** Écarts-types de la covariance combinée dans le plan de conjonction. */
  sigma_encounter_m?: [number, number] | null;
  /** Série de CDM synthétiques du module 1 pour cette rencontre. */
  cdm_history?: CdmPoint[] | null;
  /** Lecture de la série par l'encodeur LSTM du module 5 (score non calibré). */
  lstm?: LstmAssessment | null;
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
  /** Vrai si les valeurs viennent du module réel. */
  connected?: boolean;
  /** Résultats mesurés : couples libellé, valeur. */
  metrics?: [string, string][];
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

// --------------------------------------------------------------------------- détection optique (M2 + M4)
/** Prise de vue Blender du module 2. */
export interface ShotParameters {
  distance_m: number;
  lens_mm: number;
  azimuth_deg: number;
  elevation_deg: number;
  sun_energy: number;
  exposure: number;
}

export interface DetectionImage {
  name: string;
  split: 'train' | 'val' | 'test';
  has_satellite: boolean | null;
  shot: ShotParameters | null;
}

export interface DetectionStatus {
  available: boolean;
  model: string;
  input_size: number | null;
  reason: string | null;
  dataset: boolean;
}

export interface DetectionRequest {
  split?: DetectionImage['split'];
  name?: string;
  image_base64?: string;
  conf?: number;
}

export type Box = [number, number, number, number];

export interface DetectionResult {
  source: 'module2' | 'import';
  split: string | null;
  name: string | null;
  width: number;
  height: number;
  image_base64: string;
  detections: { box_px: Box; confidence: number; label: string }[];
  ground_truth: Box[];
  best_iou: number | null;
  verdict: 'found' | 'missed' | 'false_alarm' | 'correct_empty' | null;
  shot: ShotParameters | null;
  inference_ms: number;
  conf_threshold: number;
  iou_threshold: number;
  model: string;
}

// --------------------------------------------------------------------------- séries de CDM (M1 + M5)
export interface CdmPoint { days_to_tca: number; miss_distance_m: number; pc: number }

export interface LstmAssessment {
  score: number;
  threshold: number;
  flagged: boolean;
  encoding_size: number;
  model: string;
}
