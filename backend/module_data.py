"""Sorties réelles des modules scientifiques M1 à M4.

L'instantané `backend/data/modules_snapshot.json` est produit par
`modules/export_application.py` : trajectoires Orekit (M1), états et covariances du
filtre de Kalman (M3), probabilité de collision de référence, série de CDM de la
conjonction (M1), métriques de M2, M4 et M5. Le score du LSTM (M5) est recalculé ici
avec le modèle ONNX.

S'il est absent, l'API fonctionne avec le seul scénario de démonstration.
"""

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

from . import cdm_model
from .models import CdmPoint, Conjunction, LstmAssessment, OrbitalState, RiskLevel, SpaceObject

SNAPSHOT_PATH = Path(__file__).resolve().parent / "data" / "modules_snapshot.json"


def load_snapshot(path: Path = SNAPSHOT_PATH) -> dict | None:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


SNAPSHOT = load_snapshot()


def connected() -> bool:
    return SNAPSHOT is not None


def risk_from_pc(pc: float) -> RiskLevel:
    """Seuils de référence du projet : 10⁻⁵ surveillance, 10⁻⁴ validation opérateur, 10⁻³ automatique."""
    if pc >= 1e-3:
        return RiskLevel.CRITICAL
    if pc >= 1e-4:
        return RiskLevel.HIGH
    if pc >= 1e-5:
        return RiskLevel.MEDIUM
    return RiskLevel.LOW


def module_objects(now: datetime | None = None) -> list[SpaceObject]:
    """Objets issus de M1 (trajectoire) et M3 (état estimé et covariance)."""
    if SNAPSHOT is None:
        return []
    now = now or datetime.now(timezone.utc)
    result = []
    for o in SNAPSHOT["objects"]:
        state = OrbitalState(timestamp=now, frame="EME2000", position_m=tuple(o["position_m"]),
                             velocity_mps=tuple(o["velocity_mps"]), covariance_6x6=o["covariance_6x6"])
        result.append(SpaceObject(id=o["id"], name=o["name"], kind=o["kind"], altitude_km=o["altitude_km"],
                                  inclination_deg=o["inclination_deg"], raan_deg=o["raan_deg"],
                                  phase_deg=o["phase_deg"], velocity_kms=o["velocity_kms"], status=o["status"],
                                  state=state, source="modules"))
    return result


def module_conjunctions(now: datetime | None = None) -> list[Conjunction]:
    """Rapprochement propagé par Orekit, vu à travers le filtre de Kalman.

    Le scénario est recalé sur l'heure courante : l'état affiché est celui du filtre
    `lead_s` secondes avant le rapprochement.
    """
    if SNAPSHOT is None:
        return []
    now = now or datetime.now(timezone.utc)
    c = SNAPSHOT["conjunction"]
    pc = float(c["pc"])
    risk = risk_from_pc(pc)
    series = c.get("cdm_series") or []
    history = [CdmPoint(days_to_tca=s["time_to_tca_days"], miss_distance_m=s["miss_distance_m"],
                        pc=s["collision_probability"]) for s in series] or None
    lstm = None
    if series:
        try:
            lstm = LstmAssessment(**cdm_model.assess(series))   # exécuté ici, par ONNX Runtime
        except (cdm_model.ModelUnavailable, ValueError):
            lstm = None
    return [Conjunction(id=c["id"], primary_id=c["primary_id"], secondary_id=c["secondary_id"],
                        tca=now + timedelta(seconds=float(SNAPSHOT["lead_s"])),
                        miss_distance_m=c["miss_distance_m"], pc=pc, risk_level=risk,
                        status="new" if risk == RiskLevel.CRITICAL else "monitoring", source="orekit",
                        relative_velocity_mps=c["relative_velocity_mps"], pc_method=c["pc_method"],
                        true_miss_distance_m=c["true_miss_distance_m"],
                        sigma_encounter_m=tuple(c["sigma_encounter_m"]),
                        cdm_history=history, lstm=lstm)]


def module_overrides() -> dict[int, dict]:
    """État, résumé et métriques mesurées des modules raccordés, par numéro de module."""
    if SNAPSHOT is None:
        return {}
    return {int(k): v for k, v in SNAPSHOT["modules"].items()}
