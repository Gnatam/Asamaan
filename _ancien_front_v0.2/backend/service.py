"""Service en mémoire ; actions de démonstration sans commande physique."""

from datetime import datetime, timezone
from threading import Lock
from uuid import uuid4

from fastapi import HTTPException

from .demo_data import make_alerts, make_conjunctions, make_objects
from .models import ManeuverRequest, ManeuverResult, Overview


class MissionService:
    def __init__(self):
        self.lock = Lock()
        self.objects = make_objects()
        self.conjunctions = make_conjunctions()
        self.alerts = make_alerts(self.conjunctions)
        self.results: list[ManeuverResult] = []

    def overview(self):
        return Overview(objects_tracked=len(self.objects),
                        conjunction_count=len(self.conjunctions),
                        critical_alerts=sum(a.status != "closed" and a.severity.value == "critical" for a in self.alerts),
                        evaluated_maneuvers=len(self.results), updated_at=datetime.now(timezone.utc))

    def get_object(self, ident):
        return next((o for o in self.objects if o.id == ident), None)

    def get_conjunction(self, ident):
        return next((c for c in self.conjunctions if c.id == ident), None)

    def acknowledge(self, ident):
        with self.lock:
            alert = next((a for a in self.alerts if a.id == ident), None)
            if alert is None:
                raise HTTPException(status_code=404, detail="Alerte inconnue")
            if alert.status == "new":
                alert.status = "acknowledged"
            return alert

    def simulate(self, request: ManeuverRequest):
        c = self.get_conjunction(request.conjunction_id)
        if c is None:
            raise HTTPException(status_code=404, detail="Conjonction inconnue")
        s = self.get_object(request.satellite_id)
        if s is None or s.kind != "satellite":
            raise HTTPException(status_code=422, detail="Satellite manœuvrable requis")
        if request.satellite_id not in (c.primary_id, c.secondary_id):
            raise HTTPException(status_code=422, detail="Satellite absent de cette conjonction")
        # IMPORTANT : ces nombres sont purement scénarisés, pas du PPO/Orekit.
        result = ManeuverResult(id=str(uuid4()), conjunction_id=c.id,
                                before_pc=c.pc, after_pc=min(c.pc * .00005, 1e-7),
                                before_miss_distance_m=c.miss_distance_m,
                                after_miss_distance_m=max(c.miss_distance_m, 2800),
                                delta_v_mps=min(request.max_delta_v_mps, .18),
                                generated_at=datetime.now(timezone.utc))
        with self.lock:
            self.results.append(result)
        return result


mission = MissionService()
