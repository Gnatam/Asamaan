"""Contrats d'échange entre ASAMAAN Mission Control et les services scientifiques."""

from datetime import datetime
from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field

Role = Literal["operator", "analyst", "engineer", "director", "admin"]
ManeuverWorkflow = Literal["simulated", "submitted", "approved", "rejected", "executed"]


class RiskLevel(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


# --------------------------------------------------------------------------- #
# Authentification
# --------------------------------------------------------------------------- #
AccountStatus = Literal["active", "pending", "rejected"]


class User(BaseModel):
    """Vue publique d'un compte (jamais de hash de mot de passe)."""

    id: str
    email: str
    name: str
    role: Role
    title: str
    status: AccountStatus = "active"


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: str = Field(min_length=5, max_length=120, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(min_length=8, max_length=200)
    requested_role: Literal["operator", "analyst", "engineer", "director"]
    motivation: str = Field(default="", max_length=500)


class AccessRequest(BaseModel):
    email: str
    name: str
    requested_role: Role
    motivation: str
    requested_at: datetime


class ApproveRequest(BaseModel):
    role: Role


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=120)
    password: str = Field(min_length=1, max_length=200)


class LoginResponse(BaseModel):
    token: str
    expires_at: datetime
    user: User


# --------------------------------------------------------------------------- #
# Domaine orbital
# --------------------------------------------------------------------------- #
class OrbitalState(BaseModel):
    timestamp: datetime
    frame: Literal["EME2000", "GCRF", "ITRF"] = "EME2000"
    position_m: tuple[float, float, float]
    velocity_mps: tuple[float, float, float]
    covariance_6x6: list[list[float]] = Field(min_length=6, max_length=6)


class SpaceObject(BaseModel):
    id: str
    name: str
    kind: Literal["satellite", "debris"]
    altitude_km: float
    inclination_deg: float
    raan_deg: float = Field(description="Ascension droite du nœud ascendant (démo, pour la vue 3D)")
    phase_deg: float = Field(description="Position sur l'orbite à l'instant du scénario (démo)")
    velocity_kms: float
    status: str
    state: OrbitalState
    source: Literal["demo", "modules"] = Field(default="demo", description="modules : trajectoire M1 et état estimé M3")


class Conjunction(BaseModel):
    id: str
    primary_id: str
    secondary_id: str
    tca: datetime
    miss_distance_m: float
    pc: float = Field(ge=0, le=1)
    risk_level: RiskLevel
    status: Literal["new", "monitoring", "escalated", "mitigated"]
    source: Literal["demo", "orekit", "fusion"] = "demo"
    relative_velocity_mps: float | None = None
    pc_method: str | None = None
    true_miss_distance_m: float | None = Field(default=None, description="Distance réelle dans la simulation Orekit")
    sigma_encounter_m: tuple[float, float] | None = Field(default=None, description="Écarts-types dans le plan de conjonction")
    cdm_history: list["CdmPoint"] | None = Field(default=None, description="Série de CDM synthétiques du module 1")
    lstm: "LstmAssessment | None" = Field(default=None, description="Évaluation de la série par l'encodeur du module 5")


class CdmPoint(BaseModel):
    days_to_tca: float
    miss_distance_m: float
    pc: float


class LstmAssessment(BaseModel):
    """Score de danger du module 5 : pas une probabilité calibrée."""
    score: float
    threshold: float
    flagged: bool
    encoding_size: int
    model: str


class Alert(BaseModel):
    id: str
    conjunction_id: str
    status: Literal["new", "acknowledged", "closed"] = "new"
    severity: RiskLevel
    created_at: datetime
    acknowledged_by: str | None = None


# --------------------------------------------------------------------------- #
# Manœuvres et workflow de décision
# --------------------------------------------------------------------------- #
class ManeuverRequest(BaseModel):
    conjunction_id: str
    satellite_id: str
    delay_minutes: int = Field(ge=1, le=120)
    max_delta_v_mps: float = Field(gt=0, le=5)


class DecisionRequest(BaseModel):
    approve: bool
    comment: str = Field(default="", max_length=500)


class WorkflowEvent(BaseModel):
    at: datetime
    actor: str
    role: Role
    action: str
    comment: str = ""


class ManeuverResult(BaseModel):
    id: str
    workflow: ManeuverWorkflow = "simulated"
    simulated: bool = True
    algorithm: str = "demo-placeholder"
    conjunction_id: str
    satellite_id: str
    delay_minutes: int
    before_pc: float
    after_pc: float
    before_miss_distance_m: float
    after_miss_distance_m: float
    delta_v_mps: float
    generated_at: datetime
    created_by: str
    history: list[WorkflowEvent] = []
    warning: str = "Démonstration uniquement : aucune exécution réelle de PPO ou d'Orekit."


# --------------------------------------------------------------------------- #
# Supervision
# --------------------------------------------------------------------------- #
class Overview(BaseModel):
    objects_tracked: int
    conjunction_count: int
    critical_alerts: int
    open_alerts: int
    evaluated_maneuvers: int
    pending_decisions: int
    mode: Literal["demo", "live"] = "demo"
    updated_at: datetime


class AuditEntry(BaseModel):
    id: int
    at: datetime
    actor: str
    role: Role
    action: str
    target: str


class PipelineModule(BaseModel):
    id: int
    name: str
    tools: str
    status: Literal["validated", "demo", "pending"]
    summary: str
    connected: bool = Field(default=False, description="Vrai si les valeurs viennent du module réel")
    metrics: list[tuple[str, str]] = Field(default_factory=list, description="Résultats mesurés (libellé, valeur)")


class EventMessage(BaseModel):
    type: str
    timestamp: datetime
    payload: dict


# --------------------------------------------------------------------------- détection optique (M2 + M4)
class ShotParameters(BaseModel):
    """Prise de vue Blender du module 2."""
    distance_m: float
    lens_mm: float
    azimuth_deg: float
    elevation_deg: float
    sun_energy: float
    exposure: float


class DetectionImage(BaseModel):
    name: str
    split: Literal["train", "val", "test"]
    has_satellite: bool | None = None
    shot: ShotParameters | None = None


class DetectionStatus(BaseModel):
    available: bool
    model: str
    input_size: int | None = None
    reason: str | None = None
    dataset: bool


class DetectionRequest(BaseModel):
    split: Literal["train", "val", "test"] | None = None
    name: str | None = Field(default=None, max_length=64)
    image_base64: str | None = Field(default=None, max_length=12_000_000, description="Image importée (JPEG ou PNG)")
    conf: float = Field(default=0.25, ge=0.01, le=0.99)


class Detection(BaseModel):
    box_px: tuple[float, float, float, float]
    confidence: float
    label: str


class DetectionResult(BaseModel):
    source: Literal["module2", "import"]
    split: str | None = None
    name: str | None = None
    width: int
    height: int
    image_base64: str
    detections: list[Detection]
    ground_truth: list[tuple[float, float, float, float]]
    best_iou: float | None = None
    verdict: Literal["found", "missed", "false_alarm", "correct_empty"] | None = None
    shot: ShotParameters | None = None
    inference_ms: float
    conf_threshold: float
    iou_threshold: float
    model: str


Conjunction.model_rebuild()   # CdmPoint et LstmAssessment sont définis après Conjunction
