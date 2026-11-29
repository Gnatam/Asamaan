"""Scénario de la mission.

Les objets, la conjonction et les métriques des modules M1 à M4 viennent de
`module_data` quand l'instantané des modules est présent. Le reste est un scénario
de démonstration fictif et reproductible (source "demo").
"""

from datetime import datetime, timedelta, timezone

from .models import Alert, Conjunction, OrbitalState, PipelineModule, RiskLevel, SpaceObject
from .module_data import module_conjunctions, module_objects, module_overrides


def now():
    return datetime.now(timezone.utc)


def covariance():
    """Covariance de démonstration : incertitude dominante le long de la trace (σ ≈ 400 m)."""
    diagonal = [2_500.0, 160_000.0, 6_400.0, 0.01, 0.04, 0.01]
    return [[diagonal[i] if i == j else 0.0 for j in range(6)] for i in range(6)]


# id, nom, type, altitude km, inclinaison °, RAAN °, phase °, vitesse km/s, statut
OBJECT_ROWS = [
    ("SAT-001", "ASAMAAN-Observer A", "satellite", 548.2, 53.1, 40.0, 10.0, 7.59, "surveillance"),
    ("SAT-014", "LEO-Relay B", "satellite", 612.0, 97.4, 120.0, 200.0, 7.54, "surveillance"),
    ("SAT-023", "EarthScan-07", "satellite", 476.8, 51.6, 250.0, 95.0, 7.63, "surveillance"),
    ("SAT-056", "Orbital Mapper", "satellite", 701.5, 98.0, 310.0, 300.0, 7.47, "nominal"),
    ("DEB-042", "Fragment-042", "debris", 548.6, 53.3, 42.0, 14.0, 7.61, "non-maneuverable"),
    ("DEB-116", "Fragment-116", "debris", 613.3, 97.1, 118.0, 207.0, 7.55, "non-maneuverable"),
    ("SAT-081", "CubeSat-A1", "satellite", 478.1, 51.7, 252.0, 101.0, 7.61, "surveillance"),
    ("DEB-019", "Fragment-019", "debris", 699.8, 97.9, 312.0, 290.0, 7.48, "non-maneuverable"),
]


def make_objects():
    result = module_objects()
    for idx, (ident, name, kind, alt, inc, raan, phase, v, status) in enumerate(OBJECT_ROWS):
        state = OrbitalState(
            timestamp=now(),
            position_m=(6_900_000 + idx * 900, 1_200_000 + idx * 700, 500_000 + idx * 400),
            velocity_mps=(-100.0 - idx, v * 1000, 16.0 + idx),
            covariance_6x6=covariance(),
        )
        result.append(SpaceObject(id=ident, name=name, kind=kind, altitude_km=alt, inclination_deg=inc,
                                  raan_deg=raan, phase_deg=phase, velocity_kms=v, status=status, state=state))
    return result


def make_conjunctions():
    rows = [
        ("CNJ-2026-001", "SAT-001", "DEB-042", 2.23, 115, 2.4e-3, RiskLevel.CRITICAL),
        ("CNJ-2026-002", "SAT-014", "DEB-116", 5.7, 286, 8.1e-5, RiskLevel.HIGH),
        ("CNJ-2026-003", "SAT-023", "SAT-081", 11.15, 418, 3.2e-5, RiskLevel.HIGH),
        ("CNJ-2026-004", "SAT-056", "DEB-019", 22.58, 2100, 1.5e-7, RiskLevel.LOW),
    ]
    demo = [Conjunction(id=ident, primary_id=a, secondary_id=b, tca=now() + timedelta(hours=h),
                        miss_distance_m=dist, pc=pc, risk_level=risk,
                        status="new" if risk == RiskLevel.CRITICAL else "monitoring")
            for ident, a, b, h, dist, pc, risk in rows]
    return demo + module_conjunctions()


def make_alerts(conjunctions):
    return [Alert(id=f"ALT-{index + 1:03d}", conjunction_id=c.id, severity=c.risk_level, created_at=now())
            for index, c in enumerate(conjunctions) if c.risk_level != RiskLevel.LOW]


_BASE_PIPELINE = [
    PipelineModule(id=1, name="Génération de données orbitales", tools="Orekit", status="pending",
                   summary="Éphémérides de référence et scénarios de rapprochement."),
    PipelineModule(id=2, name="Images optiques synthétiques", tools="Blender", status="pending",
                   summary="Rendus horodatés des objets pour l'entraînement de la détection."),
    PipelineModule(id=3, name="Filtrage de Kalman", tools="filterpy", status="pending",
                   summary="État 6D et covariance 6×6 à partir des mesures radar bruitées."),
    PipelineModule(id=4, name="Détection optique", tools="YOLOv8", status="pending",
                   summary="Repérage des objets dans les flux optiques."),
    PipelineModule(id=5, name="Encodeur LSTM des CDM", tools="PyTorch", status="pending",
                   summary="Branche radar : résumé temporel des séries de messages de conjonction."),
    PipelineModule(id=6, name="Encodeur d'images ResNet-50", tools="PyTorch, ResNet-50", status="pending",
                   summary="Branche optique : caractéristiques spatiales des objets détectés."),
    PipelineModule(id=7, name="Fusion par attention croisée", tools="PyTorch", status="pending",
                   summary="Représentation commune radar + optique."),
    PipelineModule(id=8, name="Prédiction de la Pc", tools="PyTorch MLP, Focal Loss", status="pending",
                   summary="Probabilité de collision, à calibrer avant usage."),
    PipelineModule(id=9, name="Agent de décision PPO", tools="Stable-Baselines3, ColAvGym, Orekit", status="demo",
                   summary="Manœuvres d'évitement. Remplacé ici par un résultat scénarisé."),
    PipelineModule(id=10, name="Interface VR immersive", tools="Unreal Engine 5.4, Cesium, OpenXR", status="pending",
                   summary="Visualisation immersive pour les opérateurs (Meta Quest 3)."),
    PipelineModule(id=11, name="Pont WebSocket", tools="asyncio, websockets", status="demo",
                   summary="Flux d'événements temps réel. Ébauche active dans cette API."),
]


def make_pipeline() -> list[PipelineModule]:
    """Modules de la chaîne : état et métriques réels pour ceux qui sont raccordés."""
    overrides = module_overrides()
    result = []
    for module in _BASE_PIPELINE:
        extra = overrides.get(module.id)
        if extra:
            module = module.model_copy(update={"status": extra["status"], "summary": extra["summary"],
                                               "metrics": [tuple(m) for m in extra["metrics"]],
                                               "connected": True})
        result.append(module)
    return result


PIPELINE = make_pipeline()
