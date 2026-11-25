"""Stations radar au sol et modèle de mesure.

Mesure = [distance (m), azimut (rad), élévation (rad), vitesse radiale (m/s)].
Repères : inertiel (proche EME2000/GCRF) ; terrestre obtenu par une simple rotation
d'angle GMST autour de Z (précession, nutation et mouvement du pôle négligés :
même convention pour la simulation et le filtre, donc sans biais entre eux).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone

import numpy as np

from .constants import OMEGA_E, RE, WGS84_F


def gmst(t: datetime) -> float:
    """Temps sidéral moyen de Greenwich (rad), formule IAU 1982."""
    t = t.astimezone(timezone.utc)
    jd = t.timestamp() / 86400.0 + 2440587.5
    tu = (jd - 2451545.0) / 36525.0
    sec = 67310.54841 + (876600 * 3600 + 8640184.812866) * tu + 0.093104 * tu ** 2 - 6.2e-6 * tu ** 3
    return float(np.radians((sec % 86400) / 240.0) % (2 * np.pi))


def rot_z(theta: float) -> np.ndarray:
    c, s = np.cos(theta), np.sin(theta)
    return np.array([[c, s, 0.0], [-s, c, 0.0], [0.0, 0.0, 1.0]])


def geodetic_to_ecef(lat_deg: float, lon_deg: float, alt_m: float) -> np.ndarray:
    lat, lon = np.radians([lat_deg, lon_deg])
    e2 = WGS84_F * (2 - WGS84_F)
    n = RE / np.sqrt(1 - e2 * np.sin(lat) ** 2)
    return np.array([(n + alt_m) * np.cos(lat) * np.cos(lon),
                     (n + alt_m) * np.cos(lat) * np.sin(lon),
                     (n * (1 - e2) + alt_m) * np.sin(lat)])


def wrap_pi(a):
    return (a + np.pi) % (2 * np.pi) - np.pi


@dataclass
class RadarStation:
    name: str
    lat_deg: float
    lon_deg: float
    alt_m: float = 0.0
    sigma_range_m: float = 20.0
    sigma_angle_deg: float = 0.015
    sigma_rate_mps: float = 0.2
    min_elevation_deg: float = 10.0
    ecef: np.ndarray = field(init=False)
    enu: np.ndarray = field(init=False)

    def __post_init__(self):
        self.ecef = geodetic_to_ecef(self.lat_deg, self.lon_deg, self.alt_m)
        lat, lon = np.radians([self.lat_deg, self.lon_deg])
        # lignes : vecteurs Est, Nord, Zénith exprimés en terrestre
        self.enu = np.array([[-np.sin(lon), np.cos(lon), 0.0],
                             [-np.sin(lat) * np.cos(lon), -np.sin(lat) * np.sin(lon), np.cos(lat)],
                             [np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)]])

    @property
    def R(self) -> np.ndarray:
        """Matrice de covariance du bruit de mesure."""
        a = np.radians(self.sigma_angle_deg)
        return np.diag([self.sigma_range_m ** 2, a ** 2, a ** 2, self.sigma_rate_mps ** 2])

    def measure(self, state: np.ndarray, theta: float) -> np.ndarray:
        """Fonction de mesure hx : état inertiel -> [distance, azimut, élévation, vitesse radiale]."""
        rot = rot_z(theta)
        r_ecef = rot @ state[:3]
        v_ecef = rot @ (state[3:] - np.cross([0.0, 0.0, OMEGA_E], state[:3]))
        rho = r_ecef - self.ecef
        e, n, u = self.enu @ rho
        rng = np.linalg.norm(rho)
        az = np.arctan2(e, n) % (2 * np.pi)
        el = np.arcsin(u / rng)
        rate = rho @ v_ecef / rng
        return np.array([rng, az, el, rate])

    def visible(self, state: np.ndarray, theta: float) -> bool:
        return self.measure(state, theta)[2] >= np.radians(self.min_elevation_deg)


def residual_z(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """Différence de deux mesures, azimut ramené dans [-pi, pi]."""
    d = a - b
    d[1] = wrap_pi(d[1])
    return d


def mean_z(sigmas: np.ndarray, weights: np.ndarray) -> np.ndarray:
    """Moyenne pondérée des mesures, azimut moyenné sur le cercle."""
    z = weights @ sigmas
    z[1] = np.arctan2(weights @ np.sin(sigmas[:, 1]), weights @ np.cos(sigmas[:, 1])) % (2 * np.pi)
    return z


DEFAULT_STATIONS = [
    RadarStation("Dakar", 14.69, -17.45, 30.0),
    RadarStation("Kourou", 5.24, -52.77, 20.0),
    RadarStation("Toulouse", 43.60, 1.44, 150.0),
    RadarStation("Tromso", 69.65, 18.96, 100.0),
]
