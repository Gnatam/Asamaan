"""Vérité terrain et mesures radar simulées.

La vérité tient lieu de module 1 tant que les éphémérides GMAT/Orekit ne sont pas
disponibles. Format d'échange (CSV), identique dans les deux cas :

    t_s, utc, x_m, y_m, z_m, vx_mps, vy_mps, vz_mps      (repère inertiel, mètres, m/s)

Pour brancher le vrai module 1 : exporter ses éphémérides dans ce format, puis
lancer run_m3.py --truth-csv fichier.csv.
"""

from __future__ import annotations

import csv
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import numpy as np

from .dynamics import DragModel, accel_truth, elements_to_state, propagate
from .radar import RadarStation, gmst

# Objets du scénario ASAMAAN (mêmes valeurs que backend/demo_data.py) :
# altitude (km), inclinaison (°), RAAN (°), position sur l'orbite (°), A/m effectif (m^2/kg)
OBJECTS = {
    "SAT-001": (548.2, 53.1, 40.0, 10.0, 0.012),
    "SAT-014": (612.0, 97.4, 120.0, 200.0, 0.010),
    "SAT-023": (476.8, 51.6, 250.0, 95.0, 0.015),
    "SAT-056": (701.5, 98.0, 310.0, 300.0, 0.010),
    "DEB-042": (548.6, 53.3, 42.0, 14.0, 0.040),
    "DEB-116": (613.3, 97.1, 118.0, 207.0, 0.040),
    "SAT-081": (478.1, 51.7, 252.0, 101.0, 0.020),
    "DEB-019": (699.8, 97.9, 312.0, 290.0, 0.040),
}

DEFAULT_EPOCH = datetime(2026, 11, 20, 0, 0, 0, tzinfo=timezone.utc)


@dataclass
class Truth:
    object_id: str
    epoch: datetime
    t: np.ndarray        # secondes depuis l'époque, shape (N,)
    x: np.ndarray        # états vrais, shape (N, 6)

    def utc(self, k: int) -> datetime:
        return self.epoch + timedelta(seconds=float(self.t[k]))


def generate_truth(object_id: str, hours: float, step_s: float = 10.0, epoch: datetime = DEFAULT_EPOCH) -> Truth:
    alt_km, inc, raan, u, area_mass = OBJECTS[object_id]
    drag = DragModel(cd_area_over_mass=2.2 * area_mass)
    state = elements_to_state(alt_km * 1000.0, inc, raan, u)
    n = int(hours * 3600 / step_s) + 1
    xs = np.empty((n, 6))
    xs[0] = state
    for k in range(1, n):
        state = propagate(state, step_s, lambda r, v: accel_truth(r, v, drag), max_step=5.0)
        xs[k] = state
    return Truth(object_id, epoch, np.arange(n) * step_s, xs)


def save_truth_csv(truth: Truth, path: str) -> None:
    with open(path, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["t_s", "utc", "x_m", "y_m", "z_m", "vx_mps", "vy_mps", "vz_mps"])
        for k in range(len(truth.t)):
            w.writerow([f"{truth.t[k]:.3f}", truth.utc(k).isoformat().replace("+00:00", "Z"), *[f"{v:.6f}" for v in truth.x[k]]])


def load_truth_csv(path: str, object_id: str = "MODULE1") -> Truth:
    """Charge des éphémérides au format d'échange (par exemple exportées du module 1)."""
    with open(path, newline="", encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    if not rows:
        raise ValueError(f"Fichier vide : {path}")
    epoch = datetime.fromisoformat(rows[0]["utc"].replace("Z", "+00:00"))
    t = np.array([float(r["t_s"]) for r in rows])
    x = np.array([[float(r[c]) for c in ("x_m", "y_m", "z_m", "vx_mps", "vy_mps", "vz_mps")] for r in rows])
    return Truth(object_id, epoch, t - t[0], x)


@dataclass
class Measurement:
    k: int                    # index de l'instant dans la vérité
    station: RadarStation
    z: np.ndarray             # mesure bruitée
    z_true: np.ndarray


def simulate_measurements(truth: Truth, stations: list[RadarStation], rng: np.random.Generator) -> list[Measurement]:
    """Une mesure par station visible à chaque instant (cadence = pas de la vérité)."""
    out: list[Measurement] = []
    for k in range(len(truth.t)):
        theta = gmst(truth.utc(k))
        for st in stations:
            z_true = st.measure(truth.x[k], theta)
            if z_true[2] < np.radians(st.min_elevation_deg):
                continue
            noise = rng.multivariate_normal(np.zeros(4), st.R)
            z = z_true + noise
            z[1] %= 2 * np.pi
            out.append(Measurement(k, st, z, z_true))
    return out
