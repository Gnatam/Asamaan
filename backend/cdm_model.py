"""Encodeur LSTM du module 5, exécuté par l'API sur les séries de CDM.

Le notebook `modules/m5_lstm_cdm/module5_lstm.ipynb` entraîne le modèle et l'exporte
au format ONNX, avec ses statistiques de normalisation et son seuil de décision.
L'API l'exécute avec ONNX Runtime, sans PyTorch.

La sortie est un score de danger, pas une probabilité de collision : il n'est pas
calibré (ce sera le rôle du module 8).
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from threading import Lock

ROOT = Path(__file__).resolve().parent.parent
RESULTS = ROOT / "modules" / "m5_lstm_cdm" / "resultats"
MODEL_PATH = RESULTS / "encodeur_lstm.onnx"
NORM_PATH = RESULTS / "normalisation.json"
METRICS_PATH = RESULTS / "metriques_test.json"

# Champs bruts d'un CDM nécessaires au calcul des 8 caractéristiques.
RAW_FIELDS = ("time_to_tca_days", "miss_distance_m", "relative_velocity_ms", "sigma_r_obj1_m",
              "sigma_t_obj1_m", "sigma_r_obj2_m", "sigma_t_obj2_m", "collision_probability")

_lock = Lock()
_state: dict | None = None


class ModelUnavailable(RuntimeError):
    pass


def _load() -> dict:
    global _state
    with _lock:
        if _state is None:
            try:
                import onnxruntime as ort
            except ImportError as exc:
                raise ModelUnavailable("ONNX Runtime n'est pas installé") from exc
            if not (MODEL_PATH.exists() and NORM_PATH.exists() and METRICS_PATH.exists()):
                raise ModelUnavailable("Modèle du module 5 absent : exécuter modules/m5_lstm_cdm/module5_lstm.ipynb")
            norm = json.loads(NORM_PATH.read_text(encoding="utf-8"))
            metrics = json.loads(METRICS_PATH.read_text(encoding="utf-8"))
            options = ort.SessionOptions()
            options.log_severity_level = 3
            _state = {"session": ort.InferenceSession(str(MODEL_PATH), options, providers=["CPUExecutionProvider"]),
                      "norm": norm, "threshold": float(metrics["seuil"]), "n_cdm": int(norm["n_cdm"])}
        return _state


def available() -> bool:
    try:
        _load()
        return True
    except ModelUnavailable:
        return False


def features(cdm: dict) -> list[float]:
    """Les 8 caractéristiques du module 5, dans l'ordre de normalisation.json."""
    log = lambda v, low: math.log10(max(float(v), low))
    return [
        float(cdm["time_to_tca_days"]),
        log(cdm["miss_distance_m"], 1.0),
        float(cdm["relative_velocity_ms"]),
        log(cdm["sigma_r_obj1_m"], 1.0),
        log(cdm["sigma_t_obj1_m"], 1.0),
        log(cdm["sigma_r_obj2_m"], 1.0),
        log(cdm["sigma_t_obj2_m"], 1.0),
        log(cdm["collision_probability"], 1e-20),
    ]


def assess(series: list[dict]) -> dict:
    """Score de danger et vecteur d'encodage d'une série de CDM (du plus ancien au plus récent)."""
    import numpy as np

    state = _load()
    if len(series) != state["n_cdm"]:
        raise ValueError(f"Le modèle attend {state['n_cdm']} CDM, {len(series)} reçus")
    ordered = sorted(series, key=lambda c: -float(c["time_to_tca_days"]))
    x = np.array([features(c) for c in ordered], dtype=np.float32)
    mean = np.array(state["norm"]["moyenne"], dtype=np.float32)
    std = np.array(state["norm"]["ecart_type"], dtype=np.float32)
    x = ((x - mean) / std)[None]
    score, encoding = state["session"].run(None, {"cdm": x})
    score = float(score[0])
    return {"score": round(score, 4), "threshold": round(state["threshold"], 4),
            "flagged": score >= state["threshold"], "encoding_size": int(encoding.shape[1]),
            "model": "LSTM 2 × 64 (module 5), ONNX Runtime"}
