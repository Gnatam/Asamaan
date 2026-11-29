"""Encodeur LSTM du module 5 exécuté par l'API (ONNX Runtime)."""

import json

import pytest

from backend import cdm_model

pytestmark = pytest.mark.skipif(not cdm_model.available(), reason="Modèle du module 5 absent")


def test_score_matches_notebook():
    """L'API retrouve le score calculé par PyTorch dans le notebook du module 5."""
    ref = json.loads((cdm_model.RESULTS / "conjonction_reference.json").read_text(encoding="utf-8"))
    result = cdm_model.assess(ref["cdm"])
    assert abs(result["score"] - ref["score"]) < 1e-3
    assert result["flagged"] is ref["dangereuse"] and result["encoding_size"] == 64
    # L'ordre d'arrivée des CDM ne change rien : ils sont triés du plus ancien au plus récent
    assert cdm_model.assess(list(reversed(ref["cdm"])))["score"] == result["score"]


def test_rejects_incomplete_series():
    ref = json.loads((cdm_model.RESULTS / "conjonction_reference.json").read_text(encoding="utf-8"))
    with pytest.raises(ValueError):
        cdm_model.assess(ref["cdm"][:5])
