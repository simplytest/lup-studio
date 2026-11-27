"""Persistiert und liefert den projektbezogenen Monitoring-Bericht der Planung."""

from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session, joinedload

from src.backend.db.models import PlanningActivityEvent, utc_now
from src.backend.models.planning_dto import PlanningActivityEventDTO


class PlanningActivityService:
    """Schreibt fachliche Planungsschritte als append-only Aktivitaetsevents."""

    @classmethod
    def record(
        cls,
        db: Session,
        project_id,
        actor_id,
        event_type: str,
        summary: str,
        details: Optional[Dict[str, Any]] = None,
    ) -> PlanningActivityEventDTO:
        happened_at = utc_now()
        event = PlanningActivityEvent(
            project_id=project_id,
            actor_id=actor_id,
            created_by=actor_id,
            updated_by=actor_id,
            event_type=event_type,
            summary=summary,
            details=dict(details or {}),
            at=happened_at,
            created_at=happened_at,
            updated_at=happened_at,
        )
        try:
            db.add(event)
            db.commit()
            db.refresh(event)
        except Exception:
            db.rollback()
            raise
        return cls._to_dto(event)

    @classmethod
    def list_for_project(
        cls, db: Session, project_id
    ) -> List[PlanningActivityEventDTO]:
        events = (
            db.query(PlanningActivityEvent)
            .options(joinedload(PlanningActivityEvent.actor))
            .filter(PlanningActivityEvent.project_id == project_id)
            .order_by(PlanningActivityEvent.at.desc(), PlanningActivityEvent.id.desc())
            .all()
        )
        return [cls._to_dto(event) for event in events]

    @staticmethod
    def _to_dto(event: PlanningActivityEvent) -> PlanningActivityEventDTO:
        return PlanningActivityEventDTO(
            id=event.id,
            event_type=event.event_type,
            summary=event.summary,
            details=dict(event.details or {}),
            at=event.at,
            actor_name=event.actor.name if event.actor else None,
        )
