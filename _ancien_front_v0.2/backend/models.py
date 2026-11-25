"""Contrats d'échange entre SORA Mission Control et les services scientifiques."""

from datetime import datetime
from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field


class RiskLevel(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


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
    status: str
    source: Literal["demo", "orekit", "fusion"] = "demo"


class Alert(BaseModel):
    id: str
    conjunction_id: str
    status: Literal["new", "acknowledged", "closed"] = "new"
    severity: RiskLevel
    created_at: datetime


class ManeuverRequest(BaseModel):
    conjunction_id: str
    satellite_id: str
    delay_minutes: int = Field(ge=1, le=120)
    max_delta_v_mps: float = Field(gt=0, le=5)


class ManeuverResult(BaseModel):
    id: str
    status: Literal["completed", "failed"] = "completed"
    simulated: bool = True
    algorithm: str = "demo-placeholder"
    conjunction_id: str
    before_pc: float
    after_pc: float
    before_miss_distance_m: float
    after_miss_distance_m: float
    delta_v_mps: float
    generated_at: datetime
    warning: str = "Démonstration uniquement : aucune exécution réelle de PPO ou d'Orekit."


class Overview(BaseModel):
    objects_tracked: int
    conjunction_count: int
    critical_alerts: int
    evaluated_maneuvers: int
    mode: Literal["demo", "live"] = "demo"
    updated_at: datetime


class EventMessage(BaseModel):
    type: str
    timestamp: datetime
    payload: dict
