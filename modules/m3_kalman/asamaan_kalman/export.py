"""Export au contrat OrbitalState de l'API ASAMAAN (backend/models.py)."""

from __future__ import annotations

import json

from .filter import FilterResult
from .simulate import Truth


def orbital_states(truth: Truth, res: FilterResult, every_s: float = 60.0) -> list[dict]:
    """États estimés + covariance 6x6, une entrée toutes les every_s secondes."""
    step = max(1, int(round(every_s / float(truth.t[1] - truth.t[0]))))
    out = []
    for k in range(0, len(truth.t), step):
        out.append({
            "timestamp": truth.utc(k).isoformat().replace("+00:00", "Z"),
            "frame": "EME2000",
            "position_m": [round(float(v), 3) for v in res.x[k, :3]],
            "velocity_mps": [round(float(v), 6) for v in res.x[k, 3:]],
            "covariance_6x6": [[float(f"{v:.6e}") for v in row] for row in res.P[k]],
        })
    return out


def write_json(path: str, payload) -> None:
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=1)
