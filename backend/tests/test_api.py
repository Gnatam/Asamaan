import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from backend.auth import DEMO_PASSWORD
from backend.main import app
from backend.service import mission


def login(client, email):
    response = client.post("/api/auth/login", json={"email": email, "password": DEMO_PASSWORD})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['token']}"}


@pytest.fixture()
def client():
    mission.reset()
    with TestClient(app) as c:
        yield c


def test_login_and_protection(client):
    assert client.get("/api/health").json()["mode"] == "demo"
    assert client.get("/api/satellites").status_code == 401
    bad = client.post("/api/auth/login", json={"email": "analyste@asamaan.space", "password": "faux"})
    assert bad.status_code == 401
    headers = login(client, "analyste@asamaan.space")
    assert client.get("/api/auth/me", headers=headers).json()["role"] == "analyst"
    objects = client.get("/api/satellites", headers=headers).json()
    assert objects and len(objects[0]["state"]["covariance_6x6"]) == 6
    assert client.get("/api/satellites/unknown", headers=headers).status_code == 404
    assert client.get("/api/satellites", headers={"Authorization": "Bearer abc.def"}).status_code == 401


def test_role_permissions(client):
    ops = login(client, "operateur@asamaan.space")
    adm = login(client, "admin@asamaan.space")
    assert client.get("/api/users", headers=ops).status_code == 403
    assert len(client.get("/api/users", headers=adm).json()) == 5
    req = {"conjunction_id": "CNJ-2026-001", "satellite_id": "SAT-001", "delay_minutes": 35, "max_delta_v_mps": .25}
    assert client.post("/api/maneuvers/simulate", json=req, headers=ops).status_code == 403
    assert client.post("/api/alerts/ALT-001/acknowledge", headers=ops).json()["status"] == "acknowledged"


def test_full_maneuver_workflow_and_ws(client):
    eng, dirc, ops = (login(client, e) for e in ("ingenieur@asamaan.space", "directeur@asamaan.space", "operateur@asamaan.space"))
    token = eng["Authorization"].split()[1]
    with client.websocket_connect(f"/ws/events?token={token}") as ws:
        assert ws.receive_json()["type"] == "connection.ready"
        result = client.post("/api/maneuvers/simulate", headers=eng, json={
            "conjunction_id": "CNJ-2026-001", "satellite_id": "SAT-001", "delay_minutes": 35, "max_delta_v_mps": .25,
        })
        assert result.status_code == 200 and result.json()["workflow"] == "simulated"
        assert ws.receive_json()["type"] == "maneuver.evaluated"
    mid = result.json()["id"]
    assert client.post(f"/api/maneuvers/{mid}/execute", headers=ops).status_code == 409
    assert client.post(f"/api/maneuvers/{mid}/submit", headers=eng).json()["workflow"] == "submitted"
    assert client.get("/api/overview", headers=dirc).json()["pending_decisions"] == 1
    decided = client.post(f"/api/maneuvers/{mid}/decision", headers=dirc, json={"approve": True, "comment": "OK"})
    assert decided.json()["workflow"] == "approved"
    executed = client.post(f"/api/maneuvers/{mid}/execute", headers=ops).json()
    assert executed["workflow"] == "executed" and len(executed["history"]) == 4
    conj = client.get("/api/conjunctions/CNJ-2026-001", headers=ops).json()
    assert conj["status"] == "mitigated"
    assert len(client.get("/api/audit", headers=dirc).json()) >= 4
    invalid = client.post("/api/maneuvers/simulate", headers=eng, json={
        "conjunction_id": "CNJ-2026-001", "satellite_id": "DEB-042", "delay_minutes": 35, "max_delta_v_mps": .25,
    })
    assert invalid.status_code == 422


def test_websocket_requires_token(client):
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/ws/events") as ws:
            ws.receive_json()


def test_signup_needs_admin_approval(client):
    new = {"name": "Awa Test", "email": "awa.test@asamaan.space", "password": "orbite-2026",
           "requested_role": "analyst", "motivation": "Stage SSA"}
    assert client.post("/api/auth/register", json=new).status_code == 201
    assert client.post("/api/auth/register", json=new).status_code == 409
    assert client.post("/api/auth/register", json={**new, "email": "x@asamaan.space", "requested_role": "admin"}).status_code == 422
    assert client.post("/api/auth/register", json={**new, "email": "y@asamaan.space", "password": "court"}).status_code == 422
    pending = client.post("/api/auth/login", json={"email": new["email"], "password": new["password"]})
    assert pending.status_code == 403 and "attend" in pending.json()["detail"]
    adm = login(client, "admin@asamaan.space")
    assert client.get("/api/access-requests", headers=login(client, "analyste@asamaan.space")).status_code == 403
    requests = client.get("/api/access-requests", headers=adm).json()
    assert [r["email"] for r in requests] == [new["email"]]
    approved = client.post(f"/api/access-requests/{new['email']}/approve", headers=adm, json={"role": "engineer"})
    assert approved.json()["status"] == "active" and approved.json()["role"] == "engineer"
    ok = client.post("/api/auth/login", json={"email": new["email"], "password": new["password"]})
    assert ok.status_code == 200 and ok.json()["user"]["role"] == "engineer"
    assert client.get("/api/access-requests", headers=adm).json() == []
