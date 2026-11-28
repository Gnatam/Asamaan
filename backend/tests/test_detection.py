"""Détection optique en direct : YOLOv8n (M4) sur les images du module 2."""

import base64

import pytest
from fastapi.testclient import TestClient

from backend import detection
from backend.main import app
from backend.tests.test_api import login

pytestmark = pytest.mark.skipif(not detection.status()["available"],
                                reason="Modèle ONNX ou ONNX Runtime absent")


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def test_detection_on_module2_test_images(client):
    headers = login(client, "analyste@asamaan.space")
    assert client.get("/api/detection/status", headers=headers).json()["available"] is True
    images = client.get("/api/detection/images?split=test", headers=headers).json()
    assert len(images) == 45
    with_sat = [im for im in images if im["has_satellite"]][:5]
    for im in with_sat:
        r = client.post("/api/detection/run", headers=headers, json={"split": "test", "name": im["name"]}).json()
        assert r["verdict"] == "found", im["name"]
        assert r["best_iou"] > 0.5
        assert r["shot"]["distance_m"] == im["shot"]["distance_m"]
    empty = [im for im in images if im["has_satellite"] is False]
    if empty:
        r = client.post("/api/detection/run", headers=headers, json={"split": "test", "name": empty[0]["name"]}).json()
        assert r["verdict"] in ("correct_empty", "false_alarm")


def test_detection_rejects_bad_input(client):
    headers = login(client, "operateur@asamaan.space")
    assert client.post("/api/detection/run", json={"split": "test", "name": "x"}).status_code == 401
    assert client.post("/api/detection/run", headers=headers, json={"split": "test", "name": "../../main"}).status_code == 422
    assert client.post("/api/detection/run", headers=headers, json={}).status_code == 422
    bad = base64.b64encode(b"pas une image").decode()
    assert client.post("/api/detection/run", headers=headers, json={"image_base64": bad}).status_code == 422
    assert client.get("/api/detection/images?split=autre", headers=headers).status_code == 404


def test_detection_on_imported_image(client):
    headers = login(client, "ingenieur@asamaan.space")
    images = client.get("/api/detection/images?split=val", headers=headers).json()
    name = next(im["name"] for im in images if im["has_satellite"])
    raw = (detection.DATASET / "images" / "val" / f"{name}.jpg").read_bytes()
    payload = "data:image/jpeg;base64," + base64.b64encode(raw).decode()
    r = client.post("/api/detection/run", headers=headers, json={"image_base64": payload}).json()
    assert r["source"] == "import" and r["verdict"] is None
    assert len(r["detections"]) >= 1
