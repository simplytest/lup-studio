from datetime import datetime, timezone
from types import SimpleNamespace
import uuid

from src.backend.services.planning_activity_service import PlanningActivityService


def test_activity_dto_keeps_project_action_details_and_actor_name():
    happened_at = datetime(2026, 11, 27, 12, 30, tzinfo=timezone.utc)
    event = SimpleNamespace(
        id=uuid.uuid4(),
        event_type="generation_completed",
        summary="Generierung abgeschlossen: 2 Flow-Vorschläge, 1 Task.",
        details={"flow_count": 2, "flow_names": [{"name": "checkout"}]},
        at=happened_at,
        actor=SimpleNamespace(name="Alex"),
    )

    dto = PlanningActivityService._to_dto(event)

    assert dto.event_type == "generation_completed"
    assert dto.summary == event.summary
    assert dto.details == event.details
    assert dto.at == happened_at
    assert dto.actor_name == "Alex"


def test_record_persists_a_new_activity_event():
    class SessionStub:
        def __init__(self):
            self.added = None
            self.committed = False

        def add(self, event):
            self.added = event

        def commit(self):
            self.committed = True

        def refresh(self, event):
            event.id = uuid.uuid4()
            event.at = datetime.now(timezone.utc)
            event.actor = None

        def rollback(self):
            raise AssertionError("rollback must not be called on success")

    db = SessionStub()
    project_id = uuid.uuid4()
    actor_id = uuid.uuid4()

    dto = PlanningActivityService.record(
        db,
        project_id,
        actor_id,
        "generation_completed",
        "Generierung abgeschlossen: 2 Flow-Vorschläge, 1 Task.",
        {"flow_count": 2, "flow_names": [{"name": "checkout"}]},
    )

    assert db.committed is True
    assert db.added.project_id == project_id
    assert db.added.actor_id == actor_id
    assert dto.details["flow_count"] == 2
