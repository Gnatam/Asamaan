/**
 * Jeu de données local : miroir de backend/demo_data.py.
 * Utilisé quand l'API FastAPI est injoignable (build statique, démo hors ligne).
 */
import type { Alert, Conjunction, MissionData, PipelineModule, RiskLevel, SpaceObject, User } from '../types';

const diag = [2_500, 160_000, 6_400, 0.01, 0.04, 0.01];
const covariance = () => Array.from({ length: 6 }, (_, i) => Array.from({ length: 6 }, (_, j) => (i === j ? diag[i] : 0)));

type Row = [string, string, 'satellite' | 'debris', number, number, number, number, number, string];
const OBJECTS: Row[] = [
  ['SAT-001', 'ASAMAAN-Observer A', 'satellite', 548.2, 53.1, 40, 10, 7.59, 'surveillance'],
  ['SAT-014', 'LEO-Relay B', 'satellite', 612.0, 97.4, 120, 200, 7.54, 'surveillance'],
  ['SAT-023', 'EarthScan-07', 'satellite', 476.8, 51.6, 250, 95, 7.63, 'surveillance'],
  ['SAT-056', 'Orbital Mapper', 'satellite', 701.5, 98.0, 310, 300, 7.47, 'nominal'],
  ['DEB-042', 'Fragment-042', 'debris', 548.6, 53.3, 42, 14, 7.61, 'non-maneuverable'],
  ['DEB-116', 'Fragment-116', 'debris', 613.3, 97.1, 118, 207, 7.55, 'non-maneuverable'],
  ['SAT-081', 'CubeSat-A1', 'satellite', 478.1, 51.7, 252, 101, 7.61, 'surveillance'],
  ['DEB-019', 'Fragment-019', 'debris', 699.8, 97.9, 312, 290, 7.48, 'non-maneuverable'],
];

const CONJ: [string, string, string, number, number, number, RiskLevel][] = [
  ['CNJ-2026-001', 'SAT-001', 'DEB-042', 2.23, 115, 2.4e-3, 'critical'],
  ['CNJ-2026-002', 'SAT-014', 'DEB-116', 5.7, 286, 8.1e-5, 'high'],
  ['CNJ-2026-003', 'SAT-023', 'SAT-081', 11.15, 418, 3.2e-5, 'high'],
  ['CNJ-2026-004', 'SAT-056', 'DEB-019', 22.58, 2100, 1.5e-7, 'low'],
];

export const MODULES: PipelineModule[] = [
  // Hors ligne, les résultats des modules M1 à M4 ne sont pas disponibles : ils sont servis par l’API.
  { id: 1, name: 'Génération de données orbitales', tools: 'Orekit', status: 'pending', summary: 'Trajectoires Orekit et séries de CDM. Résultats visibles quand l’API est lancée.' },
  { id: 2, name: 'Images optiques synthétiques', tools: 'Blender', status: 'pending', summary: 'Images de synthèse annotées. Résultats visibles quand l’API est lancée.' },
  { id: 3, name: 'Filtrage de Kalman', tools: 'filterpy', status: 'pending', summary: 'État 6D et covariance 6×6. Résultats visibles quand l’API est lancée.' },
  { id: 4, name: 'Détection optique', tools: 'YOLOv8', status: 'pending', summary: 'Détection des objets dans les images. Résultats visibles quand l’API est lancée.' },
  { id: 5, name: 'Encodeur LSTM des CDM', tools: 'PyTorch', status: 'pending', summary: 'Branche radar : résumé temporel des séries de messages de conjonction.' },
  { id: 6, name: 'Encodeur d’images ResNet-50', tools: 'PyTorch, ResNet-50', status: 'pending', summary: 'Branche optique : caractéristiques spatiales des objets détectés.' },
  { id: 7, name: 'Fusion par attention croisée', tools: 'PyTorch', status: 'pending', summary: 'Représentation commune radar + optique.' },
  { id: 8, name: 'Prédiction de la Pc', tools: 'PyTorch MLP, Focal Loss', status: 'pending', summary: 'Probabilité de collision, à calibrer avant usage.' },
  { id: 9, name: 'Agent de décision PPO', tools: 'Stable-Baselines3, ColAvGym, Orekit', status: 'demo', summary: 'Manœuvres d’évitement. Remplacé ici par un résultat scénarisé.' },
  { id: 10, name: 'Interface VR immersive', tools: 'Unreal Engine 5.4, Cesium, OpenXR', status: 'pending', summary: 'Visualisation immersive pour les opérateurs (Meta Quest 3).' },
  { id: 11, name: 'Pont WebSocket', tools: 'asyncio, websockets', status: 'demo', summary: 'Flux d’événements temps réel. Ébauche active dans l’API.' },
];

export const USERS: User[] = [
  { id: 'u-ops', email: 'operateur@asamaan.space', name: 'Awa Ndiaye', role: 'operator', title: 'Opératrice de veille orbitale' },
  { id: 'u-ssa', email: 'analyste@asamaan.space', name: 'Moussa Diop', role: 'analyst', title: 'Analyste SSA' },
  { id: 'u-fds', email: 'ingenieur@asamaan.space', name: 'Fatou Sarr', role: 'engineer', title: 'Ingénieure dynamique du vol' },
  { id: 'u-dir', email: 'directeur@asamaan.space', name: 'Ibrahima Fall', role: 'director', title: 'Directeur de mission' },
  { id: 'u-adm', email: 'admin@asamaan.space', name: 'Khady Ba', role: 'admin', title: 'Administratrice système' },
];

export const DEMO_PASSWORD = 'asamaan-demo';

export function seedMission(): MissionData {
  const now = Date.now();
  const iso = (offsetHours = 0) => new Date(now + offsetHours * 3_600_000).toISOString();
  const objects: SpaceObject[] = OBJECTS.map(([id, name, kind, altitude_km, inclination_deg, raan_deg, phase_deg, v, status], i) => ({
    id, name, kind, altitude_km, inclination_deg, raan_deg, phase_deg, velocity_kms: v, status,
    state: {
      timestamp: iso(), frame: 'EME2000',
      position_m: [6_900_000 + i * 900, 1_200_000 + i * 700, 500_000 + i * 400],
      velocity_mps: [-100 - i, v * 1000, 16 + i],
      covariance_6x6: covariance(),
    },
  }));
  const conjunctions: Conjunction[] = CONJ.map(([id, primary_id, secondary_id, h, miss_distance_m, pc, risk_level]) => ({
    id, primary_id, secondary_id, tca: iso(h), miss_distance_m, pc, risk_level,
    status: risk_level === 'critical' ? 'new' : 'monitoring', source: 'demo',
  }));
  const alerts: Alert[] = conjunctions
    .filter((c) => c.risk_level !== 'low')
    .map((c, i) => ({ id: `ALT-${String(i + 1).padStart(3, '0')}`, conjunction_id: c.id, status: 'new', severity: c.risk_level, created_at: iso(), acknowledged_by: null }));
  return {
    overview: { objects_tracked: 8, conjunction_count: 4, critical_alerts: 1, open_alerts: 3, evaluated_maneuvers: 0, pending_decisions: 0, mode: 'demo', updated_at: iso() },
    objects, conjunctions, alerts, maneuvers: [], modules: MODULES,
  };
}
