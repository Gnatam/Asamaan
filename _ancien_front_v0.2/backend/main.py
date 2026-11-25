"""SORA FastAPI : REST + WebSocket diffusant des télémétries factices."""

import asyncio
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from .models import Alert, Conjunction, EventMessage, ManeuverRequest, ManeuverResult, Overview, SpaceObject
from .service import mission


class ConnectionManager:
    def __init__(self):
        self.connections: set[WebSocket] = set()

    async def connect(self, ws: WebSocket):
        await ws.accept()
        self.connections.add(ws)

    def disconnect(self, ws: WebSocket):
        self.connections.discard(ws)

    async def publish(self, event: EventMessage):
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
        await manager.publish(EventMessage(type="simulation.tick", timestamp=datetime.now(timezone.utc),
                                           payload={"mode": "demo", "objects_tracked": len(mission.objects)}))


@asynccontextmanager
async def lifespan(_app: FastAPI):
    task = asyncio.create_task(ticker())
    yield
    task.cancel()
    with suppress(asyncio.CancelledError):
        await task


app = FastAPI(title="SORA Mission API", version="0.2.0", lifespan=lifespan,
              description="API entièrement simulée, destinée à être remplacée par les modules scientifiques.")
app.add_middleware(CORSMiddleware,
                   allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
                   allow_credentials=False, allow_methods=["GET", "POST"], allow_headers=["Content-Type"])


@app.get("/api/health")
def health():
    return {"status": "ok", "mode": "demo", "modules_connected": False}


@app.get("/api/overview", response_model=Overview)
def overview():
    return mission.overview()


@app.get("/api/satellites", response_model=list[SpaceObject])
def satellites():
    return mission.objects


@app.get("/api/satellites/{ident}", response_model=SpaceObject)
def satellite(ident: str):
    obj = mission.get_object(ident)
    if obj is None:
        raise HTTPException(status_code=404, detail="Objet spatial inconnu")
    return obj


@app.get("/api/conjunctions", response_model=list[Conjunction])
def conjunctions():
    return mission.conjunctions


@app.get("/api/conjunctions/{ident}", response_model=Conjunction)
def conjunction(ident: str):
    result = mission.get_conjunction(ident)
    if result is None:
        raise HTTPException(status_code=404, detail="Conjonction inconnue")
    return result


@app.get("/api/alerts", response_model=list[Alert])
def alerts():
    return mission.alerts


@app.post("/api/alerts/{ident}/acknowledge", response_model=Alert)
async def acknowledge(ident: str):
    alert = mission.acknowledge(ident)
    await manager.publish(EventMessage(type="alert.updated", timestamp=datetime.now(timezone.utc),
                                       payload={"id": alert.id, "status": alert.status}))
    return alert


@app.get("/api/maneuvers", response_model=list[ManeuverResult])
def maneuvers():
    return mission.results


@app.post("/api/maneuvers/simulate", response_model=ManeuverResult)
async def simulate(request: ManeuverRequest):
    result = mission.simulate(request)
    await manager.publish(EventMessage(type="maneuver.evaluated", timestamp=datetime.now(timezone.utc),
                                       payload={"id": result.id, "conjunction_id": result.conjunction_id,
                                                "simulated": True}))
    return result


@app.websocket("/ws/events")
async def websocket_events(ws: WebSocket):
    await manager.connect(ws)
    try:
        await ws.send_json(EventMessage(type="connection.ready", timestamp=datetime.now(timezone.utc),
                                        payload={"mode": "demo"}).model_dump(mode="json"))
        while True:
            # Keep connection alive and consume optional client ping messages.
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        manager.disconnect(ws)
