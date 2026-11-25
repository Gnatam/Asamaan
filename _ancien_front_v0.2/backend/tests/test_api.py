from fastapi.testclient import TestClient

from backend.main import app


def test_health_and_catalog():
    with TestClient(app) as client:
        assert client.get("/api/health").json()["mode"] == "demo"
        objects = client.get("/api/satellites").json()
        assert objects and len(objects[0]["state"]["covariance_6x6"]) == 6
        assert client.get("/api/satellites/unknown").status_code == 404


def test_simulation_validation_and_ws():
    with TestClient(app) as client:
        with client.websocket_connect("/ws/events") as ws:
            assert ws.receive_json()["type"] == "connection.ready"
            result = client.post("/api/maneuvers/simulate", json={
                "conjunction_id": "CNJ-2026-001", "satellite_id": "SAT-001",
                "delay_minutes": 35, "max_delta_v_mps": .25,
            })
            assert result.status_code == 200
            assert result.json()["simulated"] is True
            assert ws.receive_json()["type"] == "maneuver.evaluated"
        invalid = client.post("/api/maneuvers/simulate", json={
            "conjunction_id": "CNJ-2026-001", "satellite_id": "DEB-042",
            "delay_minutes": 35, "max_delta_v_mps": .25,
        })
        assert invalid.status_code == 422
