"""ASAMAAN : pont entre les modules scientifiques (M1 à M5) et l'application web.

Ce script fait tourner la chaîne réelle puis écrit un instantané que le backend charge :

    M1  éphémérides Orekit du satellite et du débris (module1_data/ephemerides_*.csv)
     -> M3  filtre de Kalman UKF sur des mesures radar simulées (état + covariance 6x6)
     -> Pc  probabilité de collision de référence (Foster), à partir des états et des
            covariances du filtre au moment du rapprochement
    M1  résumé du dataset de CDM
    M2  inventaire du jeu d'images
    M4  métriques de test de YOLOv8n
    M5  métriques de test du LSTM et série de CDM de la conjonction de référence

Sortie : backend/data/modules_snapshot.json

Lancer depuis la racine du dépôt, avec l'environnement du module 1 (numpy, scipy, filterpy) :

    modules\\m1_cdm_orekit\\.venv\\Scripts\\python.exe modules\\export_application.py
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from scipy.interpolate import CubicHermiteSpline
from scipy.optimize import minimize_scalar

ROOT = Path(__file__).resolve().parent.parent
M1 = ROOT / "modules" / "m1_cdm_orekit"
M3 = ROOT / "modules" / "m3_kalman"
M4 = ROOT / "modules" / "m4_detection_yolov8"
M5 = ROOT / "modules" / "m5_lstm_cdm"
sys.path.insert(0, str(M3))

from asamaan_kalman.filter import initial_guess, run_ukf          # noqa: E402
from asamaan_kalman.metrics import summarize                       # noqa: E402
from asamaan_kalman.radar import DEFAULT_STATIONS                  # noqa: E402
from asamaan_kalman.simulate import load_truth_csv, simulate_measurements  # noqa: E402

RE_KM = 6378.137
R_HB_M = 10.0            # rayon combiné des deux objets (valeur de référence du projet)
Q_OREKIT = 1e-5          # bruit de processus adapté aux trajectoires Orekit (gravité 20x20 non modélisée par le filtre)
LEAD_S = 3 * 3600        # l'application montre la situation 3 h avant le rapprochement


def fr(value: float, digits: int = 0) -> str:
    """Nombre au format français (virgule décimale, espace des milliers)."""
    text = f"{value:,.{digits}f}"
    return text.replace(",", " ").replace(".", ",")


def sci(value: float) -> str:
    """Notation scientifique lisible : 2,4 × 10⁻³."""
    if value <= 0:
        return "0"
    exp = math.floor(math.log10(value))
    mant = value / 10 ** exp
    sup = str(exp).translate(str.maketrans("-0123456789", "⁻⁰¹²³⁴⁵⁶⁷⁸⁹"))
    return f"{fr(mant, 1)} × 10{sup}"


# --------------------------------------------------------------------------- M3
def run_filter(csv_path: Path, object_id: str, seed: int):
    truth = load_truth_csv(str(csv_path), object_id=object_id)
    rng = np.random.default_rng(seed)
    measurements = simulate_measurements(truth, DEFAULT_STATIONS, rng)
    x0, P0 = initial_guess(truth, rng)
    res = run_ukf(truth, measurements, x0, P0, q=Q_OREKIT)
    return truth, res, summarize(truth, res, measurements)


# --------------------------------------------------------------------------- rapprochement
def closest_approach(t, x1, x2):
    """TCA, distance de passage et vitesse relative, par interpolation d'Hermite."""
    rel = CubicHermiteSpline(t, x1[:, :3] - x2[:, :3], x1[:, 3:] - x2[:, 3:], axis=0)
    dist = np.linalg.norm(x1[:, :3] - x2[:, :3], axis=1)
    k = int(np.argmin(dist))
    lo, hi = t[max(k - 1, 0)], t[min(k + 1, len(t) - 1)]
    res = minimize_scalar(lambda s: float(np.linalg.norm(rel(s))), bounds=(lo, hi),
                          method="bounded", options={"xatol": 1e-6})
    return float(res.x), float(res.fun), float(np.linalg.norm(rel(res.x, 1))), k


def encounter(rel_pos, rel_vel, cov_pos):
    """Ramène l'état relatif au rapprochement (mouvement rectiligne) et projette la
    covariance de position dans le plan de conjonction (perpendiculaire à la vitesse relative)."""
    t_star = -float(rel_pos @ rel_vel) / float(rel_vel @ rel_vel)
    miss = rel_pos + rel_vel * t_star
    d = float(np.linalg.norm(miss))
    u1 = miss / d
    u2 = np.cross(rel_vel / np.linalg.norm(rel_vel), u1)
    B = np.vstack([u1, u2])
    return d, B @ cov_pos @ B.T, t_star


def pc_foster(miss_m: float, cov2: np.ndarray, r_hb: float = R_HB_M, n: int = 401) -> float:
    """Intègre la densité gaussienne 2D (covariance pleine) sur le disque de rayon r_hb
    centré sur le vecteur de passage (miss_m, 0)."""
    inv, det = np.linalg.inv(cov2), float(np.linalg.det(cov2))
    xs = np.linspace(-r_hb, r_hb, n)
    X, Y = np.meshgrid(xs, xs)
    inside = X ** 2 + Y ** 2 <= r_hb ** 2
    px, py = X + miss_m, Y
    expo = -0.5 * (inv[0, 0] * px ** 2 + 2 * inv[0, 1] * px * py + inv[1, 1] * py ** 2)
    dens = np.exp(expo) / (2 * math.pi * math.sqrt(det))
    cell = (xs[1] - xs[0]) ** 2
    return float(min(1.0, (dens * inside).sum() * cell))


# --------------------------------------------------------------------------- éléments orbitaux
def orbit_summary(state: np.ndarray) -> dict:
    r, v = state[:3], state[3:]
    h = np.cross(r, v)
    inc = math.degrees(math.acos(h[2] / np.linalg.norm(h)))
    node = np.cross([0.0, 0.0, 1.0], h)
    raan = math.degrees(math.atan2(node[1], node[0])) % 360.0
    n_hat = node / np.linalg.norm(node)
    m_hat = np.cross(h / np.linalg.norm(h), n_hat)
    phase = math.degrees(math.atan2(float(r @ m_hat), float(r @ n_hat))) % 360.0
    return {
        "altitude_km": round(float(np.linalg.norm(r)) / 1000.0 - RE_KM, 2),
        "inclination_deg": round(inc, 3),
        "raan_deg": round(raan, 3),
        "phase_deg": round(phase, 3),
        "velocity_kms": round(float(np.linalg.norm(v)) / 1000.0, 4),
    }


def object_entry(ident, name, kind, status, truth, res, k):
    return {
        "id": ident, "name": name, "kind": kind, "status": status,
        **orbit_summary(res.x[k]),
        "position_m": [round(float(a), 3) for a in res.x[k, :3]],
        "velocity_mps": [round(float(a), 6) for a in res.x[k, 3:]],
        "covariance_6x6": [[float(f"{a:.6e}") for a in row] for row in res.P[k]],
        "position_error_m": round(float(np.linalg.norm(res.x[k, :3] - truth.x[k, :3])), 1),
    }


# --------------------------------------------------------------------------- M1, M2, M4
def cdm_dataset_summary() -> dict | None:
    path = M1 / "module1_data" / "synthetic_cdm_dataset.csv"
    if not path.exists():
        return None
    events, positives, rows = set(), set(), 0
    with open(path, newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            rows += 1
            events.add(row["event_id"])
            if row["final_risk_label"] == "1":
                positives.add(row["event_id"])
    return {"rows": rows, "events": len(events), "positive_events": len(positives)}


def image_dataset_summary() -> dict | None:
    base = M4 / "donnees" / "ASAMAAN_dataset"
    if not base.exists():
        return None
    counts = {s: len(list((base / "images" / s).glob("*.jpg"))) for s in ("train", "val", "test")}
    empty = sum(1 for f in (base / "labels").rglob("*.txt") if not f.read_text(encoding="utf-8").strip())
    return {"total": sum(counts.values()), **counts, "empty_labels": empty}


def lstm_summary() -> tuple[dict | None, dict | None]:
    """Métriques de test du module 5 et série de CDM de la conjonction de référence."""
    base = M5 / "resultats"
    if not (base / "metriques_test.json").exists():
        return None, None
    metrics = json.loads((base / "metriques_test.json").read_text(encoding="utf-8"))
    ref_path = base / "conjonction_reference.json"
    ref = json.loads(ref_path.read_text(encoding="utf-8")) if ref_path.exists() else None
    return metrics, ref


def yolo_summary() -> dict | None:
    path = M4 / "resultats" / "metriques_test.json"
    if not path.exists():
        return None
    metrics = json.loads(path.read_text(encoding="utf-8"))
    results = M4 / "resultats" / "yolov8n" / "results.csv"
    epochs = sum(1 for _ in open(results, encoding="utf-8")) - 1 if results.exists() else None
    return {**metrics, "epochs": epochs}


# --------------------------------------------------------------------------- assemblage
def main():
    parser = argparse.ArgumentParser(description="Exporte les sorties des modules M1 à M5 vers l'application")
    parser.add_argument("--out", default=str(ROOT / "backend" / "data" / "modules_snapshot.json"))
    parser.add_argument("--seed", type=int, default=2026)
    args = parser.parse_args()

    sat_csv = M1 / "module1_data" / "ephemerides_sat1.csv"
    deb_csv = M1 / "module1_data" / "ephemerides_debris.csv"
    for f in (sat_csv, deb_csv):
        if not f.exists():
            sys.exit(f"Fichier absent : {f}\nExécutez d'abord le notebook du module 1 (cellule 14).")

    print("M3 : filtrage du satellite...")
    truth1, res1, met1 = run_filter(sat_csv, "SAT-100", args.seed)
    print("M3 : filtrage du débris...")
    truth2, res2, met2 = run_filter(deb_csv, "DEB-100", args.seed + 1)
    assert np.allclose(truth1.t, truth2.t), "Les deux éphémérides doivent partager la même grille de temps"
    t = truth1.t

    # Rapprochement réel (vérité Orekit) et rapprochement vu par le filtre
    tca_s, miss_true, vrel, k = closest_approach(t, truth1.x, truth2.x)
    rel_pos = res1.x[k, :3] - res2.x[k, :3]
    rel_vel = res1.x[k, 3:] - res2.x[k, 3:]
    cov_pos = res1.P[k, :3, :3] + res2.P[k, :3, :3]
    miss_est, cov2, _ = encounter(rel_pos, rel_vel, cov_pos)
    pc = pc_foster(miss_est, cov2)
    sig = np.sqrt(np.linalg.eigvalsh(cov2))

    step = float(t[1] - t[0])
    k_state = max(0, k - int(round(LEAD_S / step)))
    lead_s = float(tca_s - t[k_state])

    cdm, img, yolo = cdm_dataset_summary(), image_dataset_summary(), yolo_summary()
    lstm, lstm_ref = lstm_summary()

    def kalman_metrics(m):
        return f"{fr(m['rmse_raw_measurement_position_m'])} m → {fr(m['rmse_filtered_position_at_measurements_m'])} m"

    modules = {
        "1": {
            "status": "validated",
            "summary": "Trajectoires Orekit du satellite et du débris, conjonction planifiée et séries de CDM synthétiques.",
            "metrics": [
                ["Propagateur", "Orekit numérique (gravité 20 × 20, traînée, pression solaire)"],
                ["Rapprochement propagé", f"{fr(miss_true)} m à {fr(vrel / 1000, 2)} km/s"],
                ["Dataset de CDM", f"{fr(cdm['events'])} événements, {fr(cdm['rows'])} CDM" if cdm else "Non généré"],
                ["Événements à risque", f"{fr(cdm['positive_events'])} ({fr(100 * cdm['positive_events'] / cdm['events'], 1)} %)" if cdm else "Non généré"],
            ],
        },
        "2": {
            "status": "validated",
            "summary": "Images de synthèse d'un satellite, annotées automatiquement. L'application les soumet au module 4.",
            "metrics": [
                ["Rendu", "Blender, moteur Cycles"],
                ["Images annotées", f"{fr(img['total'])} ({img['train']} entraînement, {img['val']} validation, {img['test']} test)" if img else "Non généré"],
                ["Images sans satellite", f"{img['empty_labels']}" if img else "Non généré"],
                ["Limite", "Un seul modèle de satellite, pas de débris"],
            ],
        },
        "3": {
            "status": "validated",
            "summary": "Filtre UKF appliqué aux trajectoires du module 1 : état 6D et covariance 6×6 des deux objets.",
            "metrics": [
                ["Filtre", "UKF (filterpy), modèle 2 corps + J2"],
                ["Erreur radar seul → filtrée, satellite", kalman_metrics(met1)],
                ["Erreur radar seul → filtrée, débris", kalman_metrics(met2)],
                ["NEES dans les bornes à 95 %", f"{fr(100 * met1['nees_within_95pct_bounds'])} % et {fr(100 * met2['nees_within_95pct_bounds'])} %"],
                ["NIS moyen (théorie : 4)", f"{fr(met1['nis_mean'], 1)} et {fr(met2['nis_mean'], 1)}"],
                ["Covariance", "Symétrique, définie positive" if met1["covariance_positive_definite"] and met2["covariance_positive_definite"] else "À vérifier"],
            ],
        },
        "4": {
            "status": "validated" if yolo else "pending",
            "summary": "YOLOv8n entraîné sur les images du module 2, exécuté en direct par l'API (ONNX Runtime).",
            "metrics": [
                ["Modèle", f"YOLOv8n, {yolo['epochs']} époques" if yolo and yolo.get("epochs") else "YOLOv8n"],
                ["mAP@0,5 (test)", fr(yolo["mAP50"], 3) if yolo else "En attente"],
                ["mAP@0,5:0,95 (test)", fr(yolo["mAP50_95"], 3) if yolo else "En attente"],
                ["Précision et rappel (test)", f"{fr(yolo['precision'], 3)} et {fr(yolo['rappel'], 3)}" if yolo else "En attente"],
                ["Exécution dans l'application",
                 "En direct, ONNX Runtime sur processeur" if (M4 / "resultats" / "yolov8n" / "weights" / "best.onnx").exists()
                 else "Modèle ONNX à exporter (export_onnx.py)"],
            ],
        },
    }
    if lstm:
        res, best = lstm["lstm"], max(lstm["references"].items(), key=lambda kv: kv[1]["f1"])
        modules["5"] = {
            "status": "validated",
            "summary": "Encodeur LSTM des séries de 7 CDM du module 1, exécuté en direct par l'API (ONNX Runtime).",
            "metrics": [
                ["Modèle", f"LSTM 2 × 64, {fr(lstm['parametres'])} paramètres, perte focale"],
                ["Jeu de test", f"{fr(lstm['jeu_test']['evenements'])} rencontres, dont {lstm['jeu_test']['dangereux']} dangereuses"],
                ["AUC-ROC et AUC-PR (test)", f"{fr(res['auc_roc'], 3)} et {fr(res['auc_pr'], 3)}"],
                ["Précision et rappel (test)", f"{fr(res['precision'], 3)} et {fr(res['rappel'], 3)}, {res['faux_negatifs']} manquée(s)"],
                ["Meilleure règle simple (F1)", f"{best[0]} : {fr(best[1]['f1'], 3)}, contre {fr(res['f1'], 3)} pour le LSTM"],
                ["Sortie", "Score non calibré et vecteur de 64 valeurs pour la fusion (M7)"],
            ],
        }
        kelvins_path = M5 / "resultats" / "kelvins" / "metriques_kelvins.json"
        if kelvins_path.exists():
            kel = json.loads(kelvins_path.read_text(encoding="utf-8"))
            res_k = kel["resultats"][f"{kel['variante_retenue']} (retenu)"]
            ref_k = next(v for k, v in kel["resultats"].items() if "référence du challenge" in k)
            modules["5"]["metrics"] += [
                ["CDM réels de l'ESA (Kelvins), test officiel",
                 f"{fr(kel['test']['evenements'])} rencontres, dont {kel['test']['risque_eleve']} à risque élevé"],
                ["Kelvins : AUC-PR, LSTM résiduel et référence", f"{fr(res_k['auc_pr'], 3)} contre {fr(ref_k['auc_pr'], 3)}"],
                ["Kelvins : F2, LSTM résiduel et référence", f"{fr(res_k['f2'], 3)} contre {fr(ref_k['f2'], 3)} (seuil trop prudent)"],
            ]

    snapshot = {
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "scenario_epoch": truth1.utc(k_state).isoformat().replace("+00:00", "Z"),
        "lead_s": round(lead_s, 3),
        "objects": [
            object_entry("SAT-100", "ASAMAAN-SSO 700", "satellite", "surveillance", truth1, res1, k_state),
            object_entry("DEB-100", "Débris SSO croisé", "debris", "non-maneuverable", truth2, res2, k_state),
        ],
        "conjunction": {
            "id": "CNJ-2026-100",
            "primary_id": "SAT-100",
            "secondary_id": "DEB-100",
            "miss_distance_m": round(miss_est, 1),
            "true_miss_distance_m": round(miss_true, 1),
            "relative_velocity_mps": round(vrel, 1),
            "pc": pc,
            "pc_method": "Foster, disque de rayon 10 m, covariances du filtre au rapprochement",
            "sigma_encounter_m": [round(float(sig[0]), 1), round(float(sig[1]), 1)],
            # Les 7 CDM synthétiques du module 1 pour cette conjonction (le backend les passe au LSTM du module 5)
            "cdm_series": lstm_ref["cdm"] if lstm_ref else [],
        },
        "modules": modules,
    }

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(snapshot, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    print(f"\nRapprochement : vrai {fr(miss_true)} m, estimé par le filtre {fr(miss_est)} m, {fr(vrel / 1000, 2)} km/s")
    print(f"Incertitude dans le plan de conjonction : {fr(sig[0])} m et {fr(sig[1])} m")
    print(f"Pc de référence : {sci(pc)}")
    print(f"Filtre, satellite : {kalman_metrics(met1)}  |  débris : {kalman_metrics(met2)}")
    print(f"Instantané écrit : {out}")


if __name__ == "__main__":
    main()
