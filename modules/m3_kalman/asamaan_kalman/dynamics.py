"""Modèles de mouvement orbital, propagés par Runge-Kutta 4.

Deux niveaux de fidélité, volontairement différents :
- « vérité » : 2 corps + J2 + traînée atmosphérique (module 1 de substitution) ;
- « filtre » : 2 corps + J2 seulement. La traînée, non modélisée, est absorbée
  par le bruit de processus Q, comme dans un vrai système de suivi.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .constants import J2, MU, OMEGA_E, RE


def accel_j2(r: np.ndarray) -> np.ndarray:
    """Accélération 2 corps + J2 en repère inertiel (m/s^2)."""
    x, y, z = r
    r2 = x * x + y * y + z * z
    rn = np.sqrt(r2)
    k = 1.5 * J2 * MU * RE * RE / (rn ** 5)
    zz = 5.0 * z * z / r2
    return -MU * r / rn ** 3 + k * np.array([x * (zz - 1.0), y * (zz - 1.0), z * (zz - 3.0)])


# Atmosphère exponentielle par tranches (Vallado, table 8-4) : altitude de base (km), densité (kg/m^3), hauteur d'échelle (km)
_ATMO = np.array([
    [150, 2.070e-9, 22.523], [180, 5.464e-10, 29.740], [200, 2.789e-10, 37.105], [250, 7.248e-11, 45.546],
    [300, 2.418e-11, 53.628], [350, 9.518e-12, 53.298], [400, 3.725e-12, 58.515], [450, 1.585e-12, 60.828],
    [500, 6.967e-13, 63.822], [600, 1.454e-13, 71.835], [700, 3.614e-14, 88.667], [800, 1.170e-14, 124.64],
    [900, 5.245e-15, 181.05], [1000, 3.019e-15, 268.00],
])


def density(alt_m: float) -> float:
    h = alt_m / 1000.0
    if h < 150:
        h = 150.0
    i = int(np.searchsorted(_ATMO[:, 0], h, side="right") - 1)
    i = max(0, min(i, len(_ATMO) - 1))
    h0, rho0, scale = _ATMO[i]
    return float(rho0 * np.exp(-(h - h0) / scale))


@dataclass(frozen=True)
class DragModel:
    """Coefficient balistique : Cd · A / m (m^2/kg)."""
    cd_area_over_mass: float = 2.2 * 0.012


def accel_truth(r: np.ndarray, v: np.ndarray, drag: DragModel | None) -> np.ndarray:
    a = accel_j2(r)
    if drag is not None:
        v_rel = v - np.cross([0.0, 0.0, OMEGA_E], r)          # vitesse par rapport à l'atmosphère tournante
        rho = density(np.linalg.norm(r) - RE)
        a = a - 0.5 * drag.cd_area_over_mass * rho * np.linalg.norm(v_rel) * v_rel
    return a


def rk4_step(state: np.ndarray, dt: float, accel) -> np.ndarray:
    """Un pas RK4 sur l'état [x, y, z, vx, vy, vz]."""
    def f(s):
        return np.concatenate([s[3:], accel(s[:3], s[3:])])
    k1 = f(state)
    k2 = f(state + 0.5 * dt * k1)
    k3 = f(state + 0.5 * dt * k2)
    k4 = f(state + dt * k3)
    return state + dt / 6.0 * (k1 + 2 * k2 + 2 * k3 + k4)


def propagate(state: np.ndarray, dt: float, accel, max_step: float = 10.0) -> np.ndarray:
    """Propage sur dt (positif ou négatif) par sous-pas d'au plus max_step secondes."""
    if dt == 0:
        return state.copy()
    n = int(np.ceil(abs(dt) / max_step))
    h = dt / n
    s = state.copy()
    for _ in range(n):
        s = rk4_step(s, h, accel)
    return s


def filter_model(state: np.ndarray, dt: float) -> np.ndarray:
    """Fonction de transition fx du filtre : 2 corps + J2, sans traînée."""
    return propagate(state, dt, lambda r, v: accel_j2(r))


def process_noise(dt: float, q: float) -> np.ndarray:
    """Bruit de processus « accélération blanche » (densité spectrale q, en m^2/s^3) pour l'état 6D."""
    i3 = np.eye(3)
    return q * np.block([[dt ** 3 / 3 * i3, dt ** 2 / 2 * i3], [dt ** 2 / 2 * i3, dt * i3]])


def elements_to_state(alt_m: float, inc_deg: float, raan_deg: float, arg_lat_deg: float) -> np.ndarray:
    """Orbite circulaire (altitude, inclinaison, RAAN, argument de latitude) vers l'état cartésien inertiel."""
    a = RE + alt_m
    v = np.sqrt(MU / a)
    i, raan, u = np.radians([inc_deg, raan_deg, arg_lat_deg])
    r_pf = np.array([a * np.cos(u), a * np.sin(u), 0.0])
    v_pf = np.array([-v * np.sin(u), v * np.cos(u), 0.0])
    cr, sr, ci, si = np.cos(raan), np.sin(raan), np.cos(i), np.sin(i)
    rot = np.array([[cr, -sr * ci, sr * si], [sr, cr * ci, -cr * si], [0.0, si, ci]])
    return np.concatenate([rot @ r_pf, rot @ v_pf])
