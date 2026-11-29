// Données de démonstration : identiques à backend/demo_data.py (mode hors ligne).
// En mode « live » (?api=...), elles sont remplacées par celles de l'API ASAMAAN.
export const DEMO_OBJECTS = [
  { id: "SAT-001", name: "ASAMAAN-Observer A", kind: "satellite", altitude_km: 548.2, inclination_deg: 53.1, raan_deg: 40.0, phase_deg: 10.0 },
  { id: "SAT-014", name: "LEO-Relay B", kind: "satellite", altitude_km: 612.0, inclination_deg: 97.4, raan_deg: 120.0, phase_deg: 200.0 },
  { id: "SAT-023", name: "EarthScan-07", kind: "satellite", altitude_km: 476.8, inclination_deg: 51.6, raan_deg: 250.0, phase_deg: 95.0 },
  { id: "SAT-056", name: "Orbital Mapper", kind: "satellite", altitude_km: 701.5, inclination_deg: 98.0, raan_deg: 310.0, phase_deg: 300.0 },
  { id: "DEB-042", name: "Fragment-042", kind: "debris", altitude_km: 548.6, inclination_deg: 53.3, raan_deg: 42.0, phase_deg: 14.0 },
  { id: "DEB-116", name: "Fragment-116", kind: "debris", altitude_km: 613.3, inclination_deg: 97.1, raan_deg: 118.0, phase_deg: 207.0 },
  { id: "SAT-081", name: "CubeSat-A1", kind: "satellite", altitude_km: 478.1, inclination_deg: 51.7, raan_deg: 252.0, phase_deg: 101.0 },
  { id: "DEB-019", name: "Fragment-019", kind: "debris", altitude_km: 699.8, inclination_deg: 97.9, raan_deg: 312.0, phase_deg: 290.0 },
];

export const DEMO_CONJUNCTIONS = [
  { id: "CNJ-2026-001", primary_id: "SAT-001", secondary_id: "DEB-042", tca_hours: 2.23, miss_distance_m: 115, pc: 2.4e-3, risk_level: "critical" },
  { id: "CNJ-2026-002", primary_id: "SAT-014", secondary_id: "DEB-116", tca_hours: 5.7, miss_distance_m: 286, pc: 8.1e-5, risk_level: "high" },
  { id: "CNJ-2026-003", primary_id: "SAT-023", secondary_id: "SAT-081", tca_hours: 11.15, miss_distance_m: 418, pc: 3.2e-5, risk_level: "high" },
  { id: "CNJ-2026-004", primary_id: "SAT-056", secondary_id: "DEB-019", tca_hours: 22.58, miss_distance_m: 2100, pc: 1.5e-7, risk_level: "low" },
];

export const RISK = {
  critical: { label: "CRITIQUE", color: "#FF5A5F" },
  high: { label: "ÉLEVÉ", color: "#FFB27A" },
  medium: { label: "MOYEN", color: "#F2D16B" },
  low: { label: "FAIBLE", color: "#7FD6FF" },
};
