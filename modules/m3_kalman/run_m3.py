"""ASAMAAN, module 3 : chaîne complète vérité -> mesures radar -> UKF -> validation -> export.

Exemples :
    python run_m3.py                                  # SAT-001, 12 h
    python run_m3.py --object DEB-042 --hours 24
    python run_m3.py --all --hours 12                 # les 8 objets du scénario
    python run_m3.py --truth-csv module1.csv          # éphémérides du module 1
"""

from __future__ import annotations

import argparse
import os
import time

import numpy as np

from asamaan_kalman.dynamics import density
from asamaan_kalman.export import orbital_states, write_json
from asamaan_kalman.filter import initial_guess, run_ukf
from asamaan_kalman.metrics import convergence_index, summarize
from asamaan_kalman.plots import plot_nees, plot_raw_vs_filtered, plot_rsw
from asamaan_kalman.radar import DEFAULT_STATIONS
from asamaan_kalman.simulate import OBJECTS, generate_truth, load_truth_csv, save_truth_csv, simulate_measurements


def default_q(object_id: str) -> float:
    """Bruit de processus réglé par le NEES.

    Il couvre l'accélération que le filtre ne modélise pas (la traînée) :
    q = K · a_traînée², avec a_traînée = ½ · Cd · A/m · ρ(altitude) · v², K = 3 200 s
    (valeur calée sur les huit objets du scénario), plancher 3e-11 m²/s³.
    """
    if object_id not in OBJECTS:
        return 1e-9                       # éphémérides externes : valeur prudente
    alt_km, _, _, _, area_mass = OBJECTS[object_id]
    a_drag = 0.5 * 2.2 * area_mass * density(alt_km * 1000.0) * 7600.0 ** 2
    return max(3200.0 * a_drag ** 2, 3e-11)


def run_one(object_id: str, args, truth=None) -> dict:
    t0 = time.perf_counter()
    rng = np.random.default_rng(args.seed)
    if truth is None:
        truth = generate_truth(object_id, args.hours, step_s=args.step)
    out = os.path.join(args.out, truth.object_id)
    os.makedirs(out, exist_ok=True)
    save_truth_csv(truth, os.path.join(out, "verite.csv"))

    measurements = simulate_measurements(truth, DEFAULT_STATIONS, rng)
    x0, P0 = initial_guess(truth, rng)
    q = args.q if args.q is not None else default_q(truth.object_id)
    res = run_ukf(truth, measurements, x0, P0, q=q)
    summary = summarize(truth, res, measurements)
    summary["runtime_s"] = round(time.perf_counter() - t0, 1)

    write_json(os.path.join(out, "etats_estimes.json"), orbital_states(truth, res))
    write_json(os.path.join(out, "metriques.json"), summary)
    if not args.no_plots:
        plot_rsw(truth, res, os.path.join(out, "erreurs_rsw.png"))
        plot_rsw(truth, res, os.path.join(out, "erreurs_rsw_apres_convergence.png"),
                 from_index=convergence_index(res.updated, truth.t) + 1)
        plot_nees(truth, res, os.path.join(out, "nees.png"))
        plot_raw_vs_filtered(truth, res, measurements, os.path.join(out, "mesures_vs_filtre.png"))
    return summary


def main():
    p = argparse.ArgumentParser(description="ASAMAAN module 3 : filtre de Kalman (UKF) sur mesures radar simulées")
    p.add_argument("--object", default="SAT-001", choices=sorted(OBJECTS))
    p.add_argument("--all", action="store_true", help="traiter les 8 objets du scénario")
    p.add_argument("--hours", type=float, default=12.0)
    p.add_argument("--step", type=float, default=10.0, help="cadence des mesures radar (s)")
    p.add_argument("--q", type=float, default=None,
                   help="bruit de processus (m^2/s^3). Par défaut : réglé selon le rapport surface/masse de l'objet")
    p.add_argument("--seed", type=int, default=2026)
    p.add_argument("--truth-csv", help="éphémérides du module 1 au format d'échange")
    p.add_argument("--out", default="resultats")
    p.add_argument("--no-plots", action="store_true")
    args = p.parse_args()

    if args.truth_csv:
        summaries = [run_one("MODULE1", args, truth=load_truth_csv(args.truth_csv))]
    else:
        ids = sorted(OBJECTS) if args.all else [args.object]
        summaries = [run_one(i, args) for i in ids]

    print("\nErreurs de position (RMSE) après convergence, c'est-à-dire après le 2e passage radar")
    print(f"{'Objet':<9} {'Passages':>8} {'Radar seul':>11} {'Filtré':>8} {'Toute la durée':>15} {'NEES méd.':>10} {'NEES ok':>8} {'NIS moy.':>9}")
    for s in summaries:
        print(f"{s['object']:<9} {s['passes']:>8} {s['rmse_raw_measurement_position_m']:>9.0f} m"
              f" {s['rmse_filtered_position_at_measurements_m']:>6.0f} m {s['rmse_position_all_m']:>13.0f} m"
              f" {s['nees_median']:>10.1f} {100 * s['nees_within_95pct_bounds']:>7.0f} % {s['nis_mean']:>9.1f}")
    write_json(os.path.join(args.out, "synthese.json"), summaries)
    print(f"\nRésultats : {os.path.abspath(args.out)}")


if __name__ == "__main__":
    main()
