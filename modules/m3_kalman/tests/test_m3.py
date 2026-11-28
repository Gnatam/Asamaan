"""Tests du module 3 : python -m pytest tests -q"""
import numpy as np
import pytest

from asamaan_kalman.constants import MU
from asamaan_kalman.dynamics import elements_to_state, propagate, accel_j2
from asamaan_kalman.filter import initial_guess, run_ukf
from asamaan_kalman.metrics import raw_position, summarize
from asamaan_kalman.radar import DEFAULT_STATIONS, gmst, residual_z
from asamaan_kalman.simulate import Truth, generate_truth, simulate_measurements


def energy(s):
    return 0.5 * s[3:] @ s[3:] - MU / np.linalg.norm(s[:3])


def test_two_body_energy_conserved():
    s0 = elements_to_state(550e3, 53.0, 40.0, 10.0)
    two_body = lambda r, v: -MU * r / np.linalg.norm(r) ** 3  # noqa: E731
    s1 = propagate(s0, 5400.0, two_body, max_step=10.0)
    assert abs(energy(s1) - energy(s0)) / abs(energy(s0)) < 1e-9


def test_j2_precesses_the_node():
    # J2 fait reculer le nœud ascendant d'une orbite prograde
    s0 = elements_to_state(550e3, 53.0, 0.0, 0.0)
    s1 = propagate(s0, 86400.0, lambda r, v: accel_j2(r), max_step=20.0)
    h0, h1 = np.cross(s0[:3], s0[3:]), np.cross(s1[:3], s1[3:])
    node0, node1 = np.arctan2(h0[0], -h0[1]), np.arctan2(h1[0], -h1[1])
    assert -6.0 < np.degrees(node1 - node0) < -3.0      # environ -4,6 °/jour à 550 km et 53°


def test_measurement_inversion_without_noise():
    truth = generate_truth("SAT-001", 3)
    ms = simulate_measurements(truth, DEFAULT_STATIONS, np.random.default_rng(0))
    m = ms[len(ms) // 2]
    m.z = m.z_true.copy()
    assert np.linalg.norm(raw_position(m, gmst(truth.utc(m.k))) - truth.x[m.k, :3]) < 1e-3


def test_azimuth_residual_wraps():
    d = residual_z(np.array([0, 0.01, 0, 0.0]), np.array([0, 2 * np.pi - 0.01, 0, 0.0]))
    assert d[1] == pytest.approx(0.02)


def test_filter_beats_raw_measurements_and_is_consistent():
    truth = generate_truth("SAT-001", 8)
    rng = np.random.default_rng(1)
    ms = simulate_measurements(truth, DEFAULT_STATIONS, rng)
    x0, P0 = initial_guess(truth, rng)
    res = run_ukf(truth, ms, x0, P0, q=1e-10)
    s = summarize(truth, res, ms)
    assert s["rmse_filtered_position_at_measurements_m"] < 0.2 * s["rmse_raw_measurement_position_m"]
    assert 2.0 < s["nis_mean"] < 6.0                       # 4 mesures : moyenne attendue 4
    assert s["nees_within_95pct_bounds"] > 0.8
    assert s["covariance_positive_definite"]
