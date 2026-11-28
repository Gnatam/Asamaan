"""ASAMAAN FastAPI : authentification, REST par rôle et WebSocket d'événements."""

import asyncio
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timezone

from fastapi import Depends, FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from .auth import (ACCOUNTS, authenticate, create_token, current_user, decide_request, pending_requests, register,
                   require, verify_token)
from . import detection
from .demo_data import PIPELINE
from .module_data import connected as modules_connected
from .models import (AccessRequest, Alert, ApproveRequest, AuditEntry, RegisterRequest, Conjunction, DecisionRequest, EventMessage, LoginRequest,
                     DetectionImage, DetectionRequest, DetectionResult, DetectionStatus,
                     LoginResponse, ManeuverRequest, ManeuverResult, Overview, PipelineModule,
                     SpaceObject, User)
from .service import mission


class ConnectionManager:
    def __init__(self):
        self.connections: set[WebSocket] = set()

    async def connect(self, ws: WebSocket):
        await ws.accept()
        self.connections.add(ws)

    def disconnect(self, ws: WebSocket):
        self.connections.discard(ws)

    async def publish(self, event_type: str, payload: dict):
        event = EventMessage(type=event_type, timestamp=datetime.now(timezone.utc), payload=payload)
        dead = []
        for ws in tuple(self.connections):
            try:
                await ws.send_json(event.model_dump(mode="json"))
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)


manager = ConnectionManager()


async def ticker():
    while True:
        await asyncio.sleep(5)
        await manager.publish("simulation.tick", {"mode": "demo", "objects_tracked": len(mission.objects)})


@asynccontextmanager
async def lifespan(_app: FastAPI):
    task = asyncio.create_task(ticker())
    yield
    task.cancel()
    with suppress(asyncio.CancelledError):
        await task


app = FastAPI(title="ASAMAAN Mission API", version="0.3.0", lifespan=lifespan,
              description="API de supervision avec authentification par rôle. Les modules M1 à M4 y sont raccordés ; "
                          "le reste du scénario est simulé.")
app.add_middleware(CORSMiddleware,
                   allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
                   allow_credentials=False, allow_methods=["GET", "POST"],
                   allow_headers=["Content-Type", "Authorization"])

ANY = current_user


# --------------------------------------------------------------------------- auth
@app.get("/api/health")
def health():
    return {"status": "ok", "mode": "demo", "modules_connected": modules_connected(),
            "connected_modules": [m.id for m in PIPELINE if m.connected]}


@app.post("/api/auth/login", response_model=LoginResponse)
def login(body: LoginRequest):
    user = authenticate(body.email, body.password)
    token, expires = create_token(user)
    mission.log(user, "Connexion", user.email)
    return LoginResponse(token=token, expires_at=expires, user=user)


@app.post("/api/auth/register", response_model=AccessRequest, status_code=201)
def signup(body: RegisterRequest):
    request = register(body)
    mission.log_event(request.name, request.requested_role, "Demande d’accès envoyée", request.email)
    return request


@app.get("/api/auth/me", response_model=User)
def me(user: User = Depends(ANY)):
    return user


# --------------------------------------------------------------------------- lecture (tous rôles)
@app.get("/api/overview", response_model=Overview)
def overview(_: User = Depends(ANY)):
    return mission.overview()


@app.get("/api/satellites", response_model=list[SpaceObject])
def satellites(_: User = Depends(ANY)):
    return mission.objects


@app.get("/api/satellites/{ident}", response_model=SpaceObject)
def satellite(ident: str, _: User = Depends(ANY)):
    obj = mission.get_object(ident)
    if obj is None:
        raise HTTPException(status_code=404, detail="Objet spatial inconnu")
    return obj


@app.get("/api/conjunctions", response_model=list[Conjunction])
def conjunctions(_: User = Depends(ANY)):
    return mission.conjunctions


@app.get("/api/conjunctions/{ident}", response_model=Conjunction)
def conjunction(ident: str, _: User = Depends(ANY)):
    result = mission.get_conjunction(ident)
    if result is None:
        raise HTTPException(status_code=404, detail="Conjonction inconnue")
    return result


@app.get("/api/alerts", response_model=list[Alert])
def alerts(_: User = Depends(ANY)):
    return mission.alerts


@app.get("/api/maneuvers", response_model=list[ManeuverResult])
def maneuvers(_: User = Depends(ANY)):
    return mission.results


@app.get("/api/modules", response_model=list[PipelineModule])
def modules(_: User = Depends(ANY)):
    return PIPELINE


# --------------------------------------------------------------------------- détection optique (M2 + M4)
@app.get("/api/detection/status", response_model=DetectionStatus)
def detection_status(_: User = Depends(ANY)):
    return detection.status()


@app.get("/api/detection/images", response_model=list[DetectionImage])
def detection_images(split: str = "test", _: User = Depends(ANY)):
    try:
        return detection.list_images(split)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/detection/run", response_model=DetectionResult)
def detection_run(body: DetectionRequest, user: User = Depends(ANY)):
    """YOLOv8n du module 4 sur une image du module 2 ou sur une image importée."""
    try:
        result = detection.detect(split=body.split, name=body.name, image_base64=body.image_base64, conf=body.conf)
    except detection.DetectionUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if result["source"] == "import":
        mission.log(user, "Détection optique sur une image importée", "M4")
    return result


# --------------------------------------------------------------------------- actions par rôle
@app.post("/api/alerts/{ident}/acknowledge", response_model=Alert)
async def acknowledge(ident: str, user: User = Depends(require("operator", "analyst"))):
    alert = mission.acknowledge(ident, user)
    await manager.publish("alert.updated", {"id": alert.id, "status": alert.status})
    return alert


@app.post("/api/conjunctions/{ident}/escalate", response_model=Conjunction)
async def escalate(ident: str, user: User = Depends(require("analyst"))):
    result = mission.escalate(ident, user)
    await manager.publish("conjunction.updated", {"id": result.id, "status": result.status})
    return result


@app.post("/api/maneuvers/simulate", response_model=ManeuverResult)
async def simulate(request: ManeuverRequest, user: User = Depends(require("engineer"))):
    result = mission.simulate(request, user)
    await manager.publish("maneuver.evaluated", {"id": result.id, "conjunction_id": result.conjunction_id,
                                                 "workflow": result.workflow, "simulated": True})
    return result


@app.post("/api/maneuvers/{ident}/submit", response_model=ManeuverResult)
async def submit(ident: str, user: User = Depends(require("engineer"))):
    result = mission.submit(ident, user)
    await manager.publish("maneuver.updated", {"id": result.id, "workflow": result.workflow})
    return result


@app.post("/api/maneuvers/{ident}/decision", response_model=ManeuverResult)
async def decide(ident: str, body: DecisionRequest, user: User = Depends(require("director"))):
    result = mission.decide(ident, body.approve, body.comment, user)
    await manager.publish("maneuver.updated", {"id": result.id, "workflow": result.workflow})
    return result


@app.post("/api/maneuvers/{ident}/execute", response_model=ManeuverResult)
async def execute(ident: str, user: User = Depends(require("operator"))):
    result = mission.execute(ident, user)
    await manager.publish("maneuver.updated", {"id": result.id, "workflow": result.workflow})
    return result


# --------------------------------------------------------------------------- administration
@app.get("/api/users", response_model=list[User])
def users(_: User = Depends(require("admin"))):
    return [a.user for a in ACCOUNTS.values()]


@app.get("/api/access-requests", response_model=list[AccessRequest])
def access_requests(_: User = Depends(require("admin"))):
    return pending_requests()


@app.post("/api/access-requests/{email}/approve", response_model=User)
def approve_request(email: str, body: ApproveRequest, user: User = Depends(require("admin"))):
    approved = decide_request(email, True, body.role)
    mission.log(user, f"Accès accordé ({approved.role})", approved.email)
    return approved


@app.post("/api/access-requests/{email}/reject", response_model=User)
def reject_request(email: str, user: User = Depends(require("admin"))):
    rejected = decide_request(email, False)
    mission.log(user, "Demande d’accès refusée", rejected.email)
    return rejected


@app.get("/api/audit", response_model=list[AuditEntry])
def audit(_: User = Depends(require("admin", "director"))):
    return mission.audit[:200]


# --------------------------------------------------------------------------- temps réel
@app.websocket("/ws/events")
async def websocket_events(ws: WebSocket):
    # Les navigateurs ne peuvent pas envoyer d'en-tête Authorization en WebSocket : jeton en paramètre.
    if verify_token(ws.query_params.get("token", "")) is None:
        await ws.close(code=4401)
        return
    await manager.connect(ws)
    try:
        await ws.send_json(EventMessage(type="connection.ready", timestamp=datetime.now(timezone.utc),
                                        payload={"mode": "demo"}).model_dump(mode="json"))
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        manager.disconnect(ws)
