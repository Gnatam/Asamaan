/**
 * Couche d'accès aux données. Deux implémentations du même contrat :
 *  - HttpBackend  : FastAPI (REST + jeton Bearer)
 *  - LocalBackend : état en mémoire persisté dans le navigateur (mode hors ligne)
 * Les pages ne savent jamais laquelle est utilisée.
 */
import type {
  AccessRequest, AuditEntry, DetectionImage, DetectionRequest, DetectionResult, DetectionStatus,
  LoginResponse, ManeuverRequest, ManeuverResult, MissionData, Overview, RegisterRequest, Role, User,
} from '../types';
import { DEMO_PASSWORD, MODULES, USERS, seedMission } from './seed';

export type BackendMode = 'api' | 'local';

export interface MissionBackend {
  readonly mode: BackendMode;
  load(): Promise<MissionData>;
  acknowledge(alertId: string): Promise<void>;
  escalate(conjunctionId: string): Promise<void>;
  simulate(request: ManeuverRequest): Promise<ManeuverResult>;
  submit(maneuverId: string): Promise<void>;
  decide(maneuverId: string, approve: boolean, comment: string): Promise<void>;
  execute(maneuverId: string): Promise<void>;
  audit(): Promise<AuditEntry[]>;
  users(): Promise<User[]>;
  accessRequests(): Promise<AccessRequest[]>;
  decideRequest(email: string, approve: boolean, role?: Role): Promise<void>;
  /** Détection optique : YOLOv8n (M4) sur les images de M2. Exécutée par l'API uniquement. */
  detectionStatus(): Promise<DetectionStatus>;
  detectionImages(split: DetectionImage['split']): Promise<DetectionImage[]>;
  detect(request: DetectionRequest): Promise<DetectionResult>;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
export const WS_URL = (import.meta.env.VITE_WS_URL as string | undefined)
  ?? `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws/events`;

async function http<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, { ...init, headers, signal: init.signal ?? AbortSignal.timeout(5000) });
  if (!res.ok) {
    let detail = `Erreur ${res.status}`;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === 'string') detail = body.detail;
    } catch { /* corps non JSON */ }
    throw new ApiError(res.status, detail);
  }
  return res.json() as Promise<T>;
}

/** Vrai si l'API répond (sinon on bascule en mode local). */
export async function apiReachable(): Promise<boolean> {
  try {
    const health = await http<{ status: string }>('/api/health', { signal: AbortSignal.timeout(1800) });
    return health.status === 'ok';
  } catch {
    return false;
  }
}

export async function apiLogin(email: string, password: string): Promise<LoginResponse> {
  return http<LoginResponse>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
}

export async function apiRegister(body: RegisterRequest): Promise<AccessRequest> {
  return http<AccessRequest>('/api/auth/register', { method: 'POST', body: JSON.stringify(body) });
}

export class HttpBackend implements MissionBackend {
  readonly mode = 'api' as const;
  constructor(private token: string, private onUnauthorized: () => void) {}

  private async call<T>(path: string, init?: RequestInit): Promise<T> {
    try {
      return await http<T>(path, init, this.token);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) this.onUnauthorized();
      throw error;
    }
  }

  async load(): Promise<MissionData> {
    const [overview, objects, conjunctions, alerts, maneuvers, modules] = await Promise.all([
      this.call<Overview>('/api/overview'),
      this.call<MissionData['objects']>('/api/satellites'),
      this.call<MissionData['conjunctions']>('/api/conjunctions'),
      this.call<MissionData['alerts']>('/api/alerts'),
      this.call<MissionData['maneuvers']>('/api/maneuvers'),
      this.call<MissionData['modules']>('/api/modules'),
    ]);
    return { overview, objects, conjunctions, alerts, maneuvers, modules };
  }

  acknowledge = async (id: string) => { await this.call(`/api/alerts/${encodeURIComponent(id)}/acknowledge`, { method: 'POST' }); };
  escalate = async (id: string) => { await this.call(`/api/conjunctions/${encodeURIComponent(id)}/escalate`, { method: 'POST' }); };
  simulate = (req: ManeuverRequest) => this.call<ManeuverResult>('/api/maneuvers/simulate', { method: 'POST', body: JSON.stringify(req) });
  submit = async (id: string) => { await this.call(`/api/maneuvers/${id}/submit`, { method: 'POST' }); };
  decide = async (id: string, approve: boolean, comment: string) => {
    await this.call(`/api/maneuvers/${id}/decision`, { method: 'POST', body: JSON.stringify({ approve, comment }) });
  };
  execute = async (id: string) => { await this.call(`/api/maneuvers/${id}/execute`, { method: 'POST' }); };
  audit = () => this.call<AuditEntry[]>('/api/audit');
  users = () => this.call<User[]>('/api/users');
  accessRequests = () => this.call<AccessRequest[]>('/api/access-requests');
  decideRequest = async (email: string, approve: boolean, role?: Role) => {
    const path = `/api/access-requests/${encodeURIComponent(email)}/${approve ? 'approve' : 'reject'}`;
    await this.call(path, { method: 'POST', body: approve ? JSON.stringify({ role }) : undefined });
  };
  detectionStatus = () => this.call<DetectionStatus>('/api/detection/status', { signal: AbortSignal.timeout(20_000) });
  detectionImages = (split: DetectionImage['split']) => this.call<DetectionImage[]>(`/api/detection/images?split=${split}`);
  detect = (req: DetectionRequest) => this.call<DetectionResult>('/api/detection/run', {
    method: 'POST', body: JSON.stringify(req), signal: AbortSignal.timeout(30_000),
  });
}

const OFFLINE_DETECTION = 'La détection YOLOv8 tourne dans l’API : lancez le backend pour l’utiliser.';

// --------------------------------------------------------------------------- mode local
const STORE_KEY = 'asamaan-local-scenario-v3';

interface LocalState { data: MissionData; audit: AuditEntry[] }

function readStore(): LocalState {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return JSON.parse(raw) as LocalState;
  } catch { /* stockage indisponible : on repart du scénario */ }
  return { data: seedMission(), audit: [] };
}

export function resetLocalScenario() {
  try { localStorage.removeItem(STORE_KEY); } catch { /* rien à faire */ }
}

// Comptes créés hors ligne : conservés dans le navigateur, mot de passe haché (SHA-256).
const ACCOUNTS_KEY = 'asamaan-local-accounts-v1';
interface LocalAccount { user: User; hash: string; motivation: string; requested_at: string }
const ROLE_TITLES: Record<Role, string> = {
  operator: 'Opérateur de veille', analyst: 'Analyste SSA', engineer: 'Ingénieur dynamique du vol', director: 'Directeur de mission', admin: 'Administrateur',
};

function readAccounts(): LocalAccount[] {
  try { return JSON.parse(localStorage.getItem(ACCOUNTS_KEY) ?? '[]') as LocalAccount[]; } catch { return []; }
}
function writeAccounts(list: LocalAccount[]) {
  try { localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list)); } catch { /* quota */ }
}
async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function localLogin(email: string, password: string): Promise<User> {
  const key = email.trim().toLowerCase();
  const demo = USERS.find((u) => u.email === key);
  if (demo) {
    if (password !== DEMO_PASSWORD) throw new ApiError(401, 'Adresse ou mot de passe incorrect.');
    return demo;
  }
  const account = readAccounts().find((a) => a.user.email === key);
  if (!account || account.hash !== await sha256(password)) throw new ApiError(401, 'Adresse ou mot de passe incorrect.');
  if (account.user.status === 'pending') throw new ApiError(403, 'Votre demande d’accès attend la validation d’un administrateur.');
  if (account.user.status === 'rejected') throw new ApiError(403, 'Votre demande d’accès a été refusée. Contactez l’administrateur.');
  return account.user;
}

export async function localRegister(body: RegisterRequest): Promise<AccessRequest> {
  const key = body.email.trim().toLowerCase();
  const list = readAccounts();
  if (USERS.some((u) => u.email === key) || list.some((a) => a.user.email === key)) throw new ApiError(409, 'Un compte existe déjà avec cette adresse.');
  const requested_at = new Date().toISOString();
  const user: User = { id: `u-${crypto.randomUUID().slice(0, 8)}`, email: key, name: body.name.trim(), role: body.requested_role, title: ROLE_TITLES[body.requested_role], status: 'pending' };
  writeAccounts([...list, { user, hash: await sha256(body.password), motivation: body.motivation.trim(), requested_at }]);
  return { email: key, name: user.name, requested_role: user.role, motivation: body.motivation.trim(), requested_at };
}

/** Réplique fidèle des règles du backend, pour que la démo hors ligne se comporte pareil. */
export class LocalBackend implements MissionBackend {
  readonly mode = 'local' as const;
  constructor(private user: User) {}

  private mutate<T>(fn: (s: LocalState) => T): T {
    const state = readStore();
    const out = fn(state);
    const open = state.data.alerts.filter((a) => a.status !== 'closed');
    state.data.overview = {
      ...state.data.overview,
      critical_alerts: open.filter((a) => a.severity === 'critical').length,
      open_alerts: open.length,
      evaluated_maneuvers: state.data.maneuvers.length,
      pending_decisions: state.data.maneuvers.filter((m) => m.workflow === 'submitted').length,
      updated_at: new Date().toISOString(),
    };
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* quota */ }
    return out;
  }

  private log(state: LocalState, action: string, target: string) {
    state.audit.unshift({ id: state.audit.length + 1, at: new Date().toISOString(), actor: this.user.name, role: this.user.role, action, target });
  }

  private transition(id: string, from: ManeuverResult['workflow'], to: ManeuverResult['workflow'], action: string, comment = '') {
    return this.mutate((s) => {
      const m = s.data.maneuvers.find((x) => x.id === id);
      if (!m) throw new ApiError(404, 'Manœuvre inconnue');
      if (m.workflow !== from) throw new ApiError(409, `Transition impossible depuis l’état « ${m.workflow} »`);
      m.workflow = to;
      m.history.push({ at: new Date().toISOString(), actor: this.user.name, role: this.user.role, action, comment });
      this.log(s, action, m.conjunction_id);
      return m;
    });
  }

  async load() {
    // Passe par mutate() pour recalculer la vue d'ensemble et créer le scénario au premier accès.
    this.mutate(() => undefined);
    return { ...readStore().data, modules: MODULES };
  }

  async acknowledge(id: string) {
    this.mutate((s) => {
      const a = s.data.alerts.find((x) => x.id === id);
      if (!a) throw new ApiError(404, 'Alerte inconnue');
      if (a.status === 'new') { a.status = 'acknowledged'; a.acknowledged_by = this.user.name; this.log(s, 'Alerte prise en charge', id); }
    });
  }

  async escalate(id: string) {
    this.mutate((s) => {
      const c = s.data.conjunctions.find((x) => x.id === id);
      if (!c) throw new ApiError(404, 'Conjonction inconnue');
      if (c.status === 'mitigated') throw new ApiError(409, 'Conjonction déjà traitée');
      c.status = 'escalated';
      this.log(s, 'Conjonction transmise à la dynamique du vol', id);
    });
  }

  async simulate(req: ManeuverRequest) {
    await new Promise((r) => setTimeout(r, 900));
    return this.mutate((s) => {
      const c = s.data.conjunctions.find((x) => x.id === req.conjunction_id);
      if (!c) throw new ApiError(404, 'Conjonction inconnue');
      const sat = s.data.objects.find((o) => o.id === req.satellite_id);
      if (!sat || sat.kind !== 'satellite') throw new ApiError(422, 'Satellite manœuvrable requis');
      if (![c.primary_id, c.secondary_id].includes(sat.id)) throw new ApiError(422, 'Satellite absent de cette conjonction');
      const now = new Date().toISOString();
      const result: ManeuverResult = {
        id: crypto.randomUUID(), workflow: 'simulated', simulated: true, algorithm: 'demo-placeholder',
        conjunction_id: c.id, satellite_id: sat.id, delay_minutes: req.delay_minutes,
        before_pc: c.pc, after_pc: Math.min(c.pc * 5e-5, 1e-7),
        before_miss_distance_m: c.miss_distance_m, after_miss_distance_m: Math.max(c.miss_distance_m, 2800),
        delta_v_mps: Math.min(req.max_delta_v_mps, 0.18), generated_at: now, created_by: this.user.name,
        history: [{ at: now, actor: this.user.name, role: this.user.role, action: 'Scénario simulé', comment: '' }],
        warning: 'Démonstration uniquement : aucune exécution réelle de PPO ou d’Orekit.',
      };
      s.data.maneuvers.unshift(result);
      this.log(s, 'Manœuvre simulée', c.id);
      return result;
    });
  }

  async submit(id: string) { this.transition(id, 'simulated', 'submitted', 'Manœuvre soumise à décision'); }

  async decide(id: string, approve: boolean, comment: string) {
    if (approve) this.transition(id, 'submitted', 'approved', 'Manœuvre approuvée', comment);
    else this.transition(id, 'submitted', 'rejected', 'Manœuvre rejetée', comment);
  }

  async execute(id: string) {
    const m = this.transition(id, 'approved', 'executed', 'Manœuvre exécutée (simulation)');
    this.mutate((s) => {
      const c = s.data.conjunctions.find((x) => x.id === m.conjunction_id);
      if (c) { c.pc = m.after_pc; c.miss_distance_m = m.after_miss_distance_m; c.status = 'mitigated'; }
      s.data.alerts.forEach((a) => { if (a.conjunction_id === m.conjunction_id) a.status = 'closed'; });
    });
  }

  async audit() { return readStore().audit; }
  async users() { return [...USERS, ...readAccounts().map((a) => a.user)]; }

  async accessRequests(): Promise<AccessRequest[]> {
    return readAccounts().filter((a) => a.user.status === 'pending')
      .map((a) => ({ email: a.user.email, name: a.user.name, requested_role: a.user.role, motivation: a.motivation, requested_at: a.requested_at }));
  }

  async decideRequest(email: string, approve: boolean, role?: Role) {
    const list = readAccounts();
    const account = list.find((a) => a.user.email === email && a.user.status === 'pending');
    if (!account) throw new ApiError(404, 'Aucune demande en attente pour cette adresse.');
    const chosen = role ?? account.user.role;
    account.user = approve ? { ...account.user, status: 'active', role: chosen, title: ROLE_TITLES[chosen] } : { ...account.user, status: 'rejected' };
    writeAccounts(list);
    this.mutate((s) => this.log(s, approve ? `Accès accordé (${chosen})` : 'Demande d’accès refusée', email));
  }

  async detectionStatus(): Promise<DetectionStatus> {
    return { available: false, model: 'YOLOv8n (module 4)', input_size: null, reason: OFFLINE_DETECTION, dataset: false };
  }
  async detectionImages(): Promise<DetectionImage[]> { return []; }
  async detect(): Promise<DetectionResult> { throw new ApiError(503, OFFLINE_DETECTION); }
}
