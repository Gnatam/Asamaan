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


class EventMessage(BaseModel):
    type: str
    timestamp: datetime
    payload: dict
