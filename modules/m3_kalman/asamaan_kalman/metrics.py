"""Validation du filtre : précision (RMSE) et cohérence statistique (NEES, NIS)."""

from __future__ import annotations

import numpy as np
from scipy.stats import chi2

from .filter import FilterResult
from .radar import gmst, rot_z
from .simulate import Measurement, Truth


def rsw_matrix(state: np.ndarray) -> np.ndarray:
    """Lignes : axes radial, le long de la trace, normal (repère RSW de l'orbite)."""
    r, v = state[:3], state[3:]
    rh = r / np.linalg.norm(r)
    w = np.cross(r, v)
    wh = w / np.linalg.norm(w)
    return np.array([rh, np.cross(wh, rh), wh])


def rsw_errors(truth: Truth, res: FilterResult) -> tuple[np.ndarray, np.ndarray]:
    """Erreurs de position et écarts-types 1σ du filtre, projetés en RSW (N, 3)."""
    err = np.empty((len(truth.t), 3))
    sig = np.empty((len(truth.t), 3))
    for k in range(len(truth.t)):
        T = rsw_matrix(truth.x[k])
        err[k] = T @ (res.x[k, :3] - truth.x[k, :3])
        sig[k] = np.sqrt(np.clip(np.diag(T @ res.P[k, :3, :3] @ T.T), 0, None))
    return err, sig


def nees(truth: Truth, res: FilterResult) -> np.ndarray:
    e = res.x - truth.x
    return np.array([e[k] @ np.linalg.solve(res.P[k], e[k]) for k in range(len(e))])


def raw_position(m: Measurement, theta: float) -> np.ndarray:
    """Position inertielle déduite d'une seule mesure (distance + angles), sans filtre."""
    rng, az, el, _ = m.z
    enu = rng * np.array([np.cos(el) * np.sin(az), np.cos(el) * np.cos(az), np.sin(el)])
    r_ecef = m.station.ecef + m.station.enu.T @ enu
    return rot_z(theta).T @ r_ecef


def passes(updated: np.ndarray, t: np.ndarray, gap_s: float = 300.0) -> list[tuple[int, int]]:
    """Passages radar : suites d'instants mesurés séparées de plus de gap_s secondes."""
    ks = np.flatnonzero(updated)
    if not len(ks):
        return []
    out, start = [], ks[0]
    for a, b in zip(ks[:-1], ks[1:]):
        if t[b] - t[a] > gap_s:
            out.append((start, a))
            start = b
    out.append((start, ks[-1]))
    return out


def convergence_index(updated: np.ndarray, t: np.ndarray) -> int:
    """Fin du deuxième passage : une détermination d'orbite fiable demande au moins deux passages."""
    ps = passes(updated, t)
    if not ps:
        return len(t) - 1
    return ps[min(1, len(ps) - 1)][1]


def summarize(truth: Truth, res: FilterResult, measurements: list[Measurement]) -> dict:
    pos_err = np.linalg.norm(res.x[:, :3] - truth.x[:, :3], axis=1)
    vel_err = np.linalg.norm(res.x[:, 3:] - truth.x[:, 3:], axis=1)
    tracked = res.updated
    k_conv = convergence_index(tracked, truth.t)
    settle = np.arange(len(truth.t)) > k_conv
    late = [m for m in measurements if m.k > k_conv]
    raw = np.array([np.linalg.norm(raw_position(m, gmst(truth.utc(m.k))) - truth.x[m.k, :3]) for m in late])
    filt_at_meas = np.array([pos_err[m.k] for m in late])
    n_nees = nees(truth, res)[settle]
    lo6, hi6 = chi2.ppf([0.025, 0.975], 6)
    lo4, hi4 = chi2.ppf([0.025, 0.975], 4)
    nis = np.array(res.nis)
    eig_min = min(float(np.linalg.eigvalsh(P).min()) for P in res.P)
    rmse = lambda a: float(np.sqrt(np.mean(a ** 2))) if len(a) else float("nan")  # noqa: E731
    return {
        "object": truth.object_id,
        "duration_h": float(truth.t[-1] / 3600),
        "measurements": len(measurements),
        "passes": len(passes(tracked, truth.t)),
        "convergence_h": float(truth.t[k_conv] / 3600),
        "rmse_raw_measurement_position_m": rmse(raw),
        "rmse_filtered_position_at_measurements_m": rmse(filt_at_meas),
        "rmse_velocity_tracked_mps": rmse(vel_err[tracked & settle]),
        "rmse_position_all_m": rmse(pos_err[settle]),
        "max_position_error_m": float(pos_err[settle].max()) if settle.any() else float("nan"),
        "final_position_error_m": float(pos_err[-1]),
        "nees_mean": float(n_nees.mean()) if len(n_nees) else float("nan"),
        "nees_median": float(np.median(n_nees)) if len(n_nees) else float("nan"),
        "nees_within_95pct_bounds": float(np.mean((n_nees >= lo6) & (n_nees <= hi6))) if len(n_nees) else float("nan"),
        "nees_bounds": [float(lo6), float(hi6)],
        "nis_mean": float(nis.mean()) if len(nis) else float("nan"),
        "nis_within_95pct_bounds": float(np.mean((nis >= lo4) & (nis <= hi4))) if len(nis) else float("nan"),
        "covariance_min_eigenvalue": eig_min,
        "covariance_positive_definite": eig_min > 0,
        "process_noise_q": res.q,
    }
