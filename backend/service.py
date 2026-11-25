"""Service en mémoire : état de la mission, workflow de manœuvre et journal d'audit.

Aucune action ne commande un satellite réel. Seule `simulate()` devra être
remplacée par la logique PPO / ColAvGym / Orekit (module 8).
"""

from datetime import datetime, timezone
from threading import Lock
from uuid import uuid4

from fastapi import HTTPException

from .demo_data import make_alerts, make_conjunctions, make_objects
from .models import AuditEntry, ManeuverRequest, ManeuverResult, Overview, User, WorkflowEvent


def _now():
    return datetime.now(timezone.utc)


class MissionService:
    def __init__(self):
        self.lock = Lock()
        self.reset()

    def reset(self):
        self.objects = make_objects()
        self.conjunctions = make_conjunctions()
        self.alerts = make_alerts(self.conjunctions)
        self.results: list[ManeuverResult] = []
        self.audit: list[AuditEntry] = []

    # ------------------------------------------------------------------ lecture
    def overview(self):
        open_alerts = [a for a in self.alerts if a.status != "closed"]
        return Overview(objects_tracked=len(self.objects),
                        conjunction_count=len(self.conjunctions),
                        critical_alerts=sum(a.severity.value == "critical" for a in open_alerts),
                        open_alerts=len(open_alerts),
                        evaluated_maneuvers=len(self.results),
                        pending_decisions=sum(r.workflow == "submitted" for r in self.results),
                        updated_at=_now())

    def get_object(self, ident):
        return next((o for o in self.objects if o.id == ident), None)

    def get_conjunction(self, ident):
        return next((c for c in self.conjunctions if c.id == ident), None)

    def get_maneuver(self, ident) -> ManeuverResult:
        result = next((r for r in self.results if r.id == ident), None)
        if result is None:
            raise HTTPException(status_code=404, detail="Manœuvre inconnue")
        return result

    # ------------------------------------------------------------------ audit
    def log(self, user: User, action: str, target: str):
        self.log_event(user.name, user.role, action, target)

    def log_event(self, actor: str, role: str, action: str, target: str):
        self.audit.insert(0, AuditEntry(id=len(self.audit) + 1, at=_now(), actor=actor,
                                        role=role, action=action, target=target))

    # ------------------------------------------------------------------ alertes / conjonctions
    def acknowledge(self, ident, user: User):
        with self.lock:
            alert = next((a for a in self.alerts if a.id == ident), None)
            if alert is None:
                raise HTTPException(status_code=404, detail="Alerte inconnue")
            if alert.status == "new":
                alert.status = "acknowledged"
                alert.acknowledged_by = user.name
                self.log(user, "Alerte prise en charge", ident)
            return alert

    def escalate(self, ident, user: User):
        with self.lock:
            c = self.get_conjunction(ident)
            if c is None:
                raise HTTPException(status_code=404, detail="Conjonction inconnue")
            if c.status == "mitigated":
                raise HTTPException(status_code=409, detail="Conjonction déjà traitée")
            c.status = "escalated"
            self.log(user, "Conjonction transmise à la dynamique du vol", ident)
            return c

    # ------------------------------------------------------------------ manœuvres
    def simulate(self, request: ManeuverRequest, user: User):
        c = self.get_conjunction(request.conjunction_id)
        if c is None:
            raise HTTPException(status_code=404, detail="Conjonction inconnue")
        s = self.get_object(request.satellite_id)
        if s is None or s.kind != "satellite":
            raise HTTPException(status_code=422, detail="Satellite manœuvrable requis")
        if request.satellite_id not in (c.primary_id, c.secondary_id):
            raise HTTPException(status_code=422, detail="Satellite absent de cette conjonction")
        # IMPORTANT : nombres scénarisés, pas du PPO/Orekit.
        result = ManeuverResult(id=str(uuid4()), conjunction_id=c.id, satellite_id=s.id,
                                delay_minutes=request.delay_minutes,
                                before_pc=c.pc, after_pc=min(c.pc * 5e-5, 1e-7),
                                before_miss_distance_m=c.miss_distance_m,
                                after_miss_distance_m=max(c.miss_distance_m, 2800),
                                delta_v_mps=min(request.max_delta_v_mps, 0.18),
                                generated_at=_now(), created_by=user.name,
                                history=[WorkflowEvent(at=_now(), actor=user.name, role=user.role,
                                                       action="Scénario simulé")])
        with self.lock:
            self.results.insert(0, result)
            self.log(user, "Manœuvre simulée", c.id)
        return result

    def _transition(self, ident, expected: str, new: str, user: User, action: str, comment: str = ""):
        with self.lock:
            result = self.get_maneuver(ident)
            if result.workflow != expected:
                raise HTTPException(status_code=409,
                                    detail=f"Transition impossible depuis l'état « {result.workflow} »")
            result.workflow = new
            result.history.append(WorkflowEvent(at=_now(), actor=user.name, role=user.role,
                                                action=action, comment=comment))
            self.log(user, action, result.conjunction_id)
            return result

    def submit(self, ident, user: User):
        return self._transition(ident, "simulated", "submitted", user, "Manœuvre soumise à décision")

    def decide(self, ident, approve: bool, comment: str, user: User):
        if approve:
            return self._transition(ident, "submitted", "approved", user, "Manœuvre approuvée", comment)
        return self._transition(ident, "submitted", "rejected", user, "Manœuvre rejetée", comment)

    def execute(self, ident, user: User):
        result = self._transition(ident, "approved", "executed", user, "Manœuvre exécutée (simulation)")
        with self.lock:
            c = self.get_conjunction(result.conjunction_id)
            if c is not None:
                c.pc, c.miss_distance_m, c.status = result.after_pc, result.after_miss_distance_m, "mitigated"
                for alert in self.alerts:
                    if alert.conjunction_id == c.id:
                        alert.status = "closed"
        return result


mission = MissionService()
