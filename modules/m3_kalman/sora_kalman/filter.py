"""Filtre de Kalman non parfumé (UKF) pour l'orbitographie radar.

Pourquoi un UKF : la mesure (distance, angles, vitesse radiale) est fortement non
linéaire vis-à-vis de l'état cartésien. L'UKF évite de dériver les jacobiens et
reste stable sur les longues coupures entre deux passages radar.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from filterpy.kalman import MerweScaledSigmaPoints, UnscentedKalmanFilter

from .dynamics import filter_model, process_noise
from .radar import RadarStation, gmst, mean_z, residual_z
from .simulate import Measurement, Truth


@dataclass
class FilterResult:
    x: np.ndarray            # états estimés (N, 6)
    P: np.ndarray            # covariances (N, 6, 6)
    updated: np.ndarray      # vrai si au moins une mesure a été intégrée à cet instant (N,)
    nis: list[float]         # NIS de chaque mesure intégrée
    q: float


def _hx(x: np.ndarray, station: RadarStation, theta: float) -> np.ndarray:
    return station.measure(x, theta)


def run_ukf(truth: Truth, measurements: list[Measurement], x0: np.ndarray, P0: np.ndarray,
            q: float = 1e-9, alpha: float = 0.1, beta: float = 2.0, kappa: float = 0.0) -> FilterResult:
    """Filtre la séquence de mesures sur la grille temporelle de la vérité."""
    n = len(truth.t)
    points = MerweScaledSigmaPoints(6, alpha=alpha, beta=beta, kappa=kappa)
    ukf = UnscentedKalmanFilter(dim_x=6, dim_z=4, dt=float(truth.t[1] - truth.t[0]),
                                hx=_hx, fx=filter_model, points=points,
                                z_mean_fn=mean_z, residual_z=residual_z)
    ukf.x = x0.copy()
    ukf.P = P0.copy()

    by_k: dict[int, list[Measurement]] = {}
    for m in measurements:
        by_k.setdefault(m.k, []).append(m)

    xs, Ps = np.empty((n, 6)), np.empty((n, 6, 6))
    updated = np.zeros(n, dtype=bool)
    nis: list[float] = []
    for k in range(n):
        fresh = False                             # vrai si les points sigma correspondent à l'état courant
        if k > 0:
            dt = float(truth.t[k] - truth.t[k - 1])
            ukf.Q = process_noise(dt, q)
            ukf.predict(dt=dt)
            fresh = True
        theta = gmst(truth.utc(k))
        for m in by_k.get(k, []):
            if not fresh:
                # filterpy réutilise les points sigma du dernier predict : on les régénère
                # (premier instant, ou deuxième station qui mesure au même instant)
                ukf.Q = np.zeros((6, 6))
                ukf.predict(dt=0.0)
            ukf.update(m.z, R=m.station.R, hx=_hx, station=m.station, theta=theta)
            fresh = False
            nis.append(float(ukf.y @ np.linalg.solve(ukf.S, ukf.y)))
            updated[k] = True
        ukf.P = 0.5 * (ukf.P + ukf.P.T)          # symétrie numérique
        xs[k], Ps[k] = ukf.x, ukf.P
    return FilterResult(xs, Ps, updated, nis, q)


def initial_guess(truth: Truth, rng: np.random.Generator, sigma_pos_m: float = 1000.0,
                  sigma_vel_mps: float = 1.0) -> tuple[np.ndarray, np.ndarray]:
    """État initial approché, comme après une détermination d'orbite initiale :
    vérité + erreur tirée selon P0 (1 km et 1 m/s par axe par défaut)."""
    P0 = np.diag([sigma_pos_m ** 2] * 3 + [sigma_vel_mps ** 2] * 3)
    x0 = truth.x[0] + rng.multivariate_normal(np.zeros(6), P0)
    return x0, P0
