"""Données fictives reproductibles. À remplacer par Orekit/Kalman/PPO."""

from datetime import datetime, timedelta, timezone

from .models import Alert, Conjunction, OrbitalState, RiskLevel, SpaceObject


def now():
    return datetime.now(timezone.utc)


def covariance():
    diagonal = [10000.0, 10000.0, 10000.0, 1.0, 1.0, 1.0]
    return [[diagonal[i] if i == j else 0.0 for j in range(6)] for i in range(6)]


OBJECT_ROWS = [
    ("SAT-001", "SORA-Observer A", "satellite", 548.2, 53.1, 7.59, "surveillance"),
    ("SAT-014", "LEO-Relay B", "satellite", 612.0, 97.4, 7.54, "surveillance"),
    ("SAT-023", "EarthScan-07", "satellite", 476.8, 51.6, 7.63, "surveillance"),
    ("SAT-056", "Orbital Mapper", "satellite", 701.5, 98.0, 7.47, "nominal"),
    ("DEB-042", "Fragment-042", "debris", 548.6, 53.3, 7.61, "non-maneuverable"),
    ("DEB-116", "Fragment-116", "debris", 613.3, 97.1, 7.55, "non-maneuverable"),
    ("SAT-081", "CubeSat-A1", "satellite", 478.1, 51.7, 7.61, "surveillance"),
    ("DEB-019", "Fragment-019", "debris", 699.8, 97.9, 7.48, "non-maneuverable"),
]


def make_objects():
    result = []
    for idx, (ident, name, kind, alt, inc, v, status) in enumerate(OBJECT_ROWS):
        state = OrbitalState(
            timestamp=now(),
            position_m=(6_900_000 + idx * 900, 1_200_000 + idx * 700, 500_000 + idx * 400),
            velocity_mps=(-100.0 - idx, v * 1000, 16.0 + idx),
            covariance_6x6=covariance(),
        )
        result.append(SpaceObject(id=ident, name=name, kind=kind, altitude_km=alt,
                                  inclination_deg=inc, velocity_kms=v, status=status, state=state))
    return result


def make_conjunctions():
    rows = [
        ("CNJ-2026-001", "SAT-001", "DEB-042", 2.23, 115, 2.4e-3, RiskLevel.CRITICAL),
        ("CNJ-2026-002", "SAT-014", "DEB-116", 5.7, 286, 8.1e-5, RiskLevel.HIGH),
        ("CNJ-2026-003", "SAT-023", "SAT-081", 11.15, 418, 3.2e-5, RiskLevel.HIGH),
        ("CNJ-2026-004", "SAT-056", "DEB-019", 22.58, 2100, 1.5e-7, RiskLevel.LOW),
    ]
    return [Conjunction(id=ident, primary_id=a, secondary_id=b, tca=now() + timedelta(hours=h),
                        miss_distance_m=dist, pc=pc, risk_level=risk,
                        status="new" if risk == RiskLevel.CRITICAL else "monitoring")
            for ident, a, b, h, dist, pc, risk in rows]


def make_alerts(conjunctions):
    return [Alert(id=f"ALT-{index+1:03d}", conjunction_id=c.id,
                  severity=c.risk_level, created_at=now())
            for index, c in enumerate(conjunctions) if c.risk_level != RiskLevel.LOW]
