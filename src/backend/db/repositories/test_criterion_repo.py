import uuid
from typing import List, Optional, Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import or_
from src.backend.db.models import TestCriterion


DEFAULT_TEST_CRITERIA_PRESETS = [
    {
        "name": "Standard Lasttest",
        "description": "Repräsentative Maximallast unter Normalbetrieb.",
        "payload_json": {
            "type": "load",
            "target_vus": 500,
            "ramp_up": "2m",
            "duration": "15m",
            "target_rps": 1200,
            "max_error_pct": 0.5,
            "p95_limit_ms": 800
        }
    },
    {
        "name": "Stresstest (Peak)",
        "description": "Ermittlung des Brechpunkts und Systemverhaltens bei Überlast.",
        "payload_json": {
            "type": "stress",
            "target_vus": 2500,
            "ramp_up": "5m",
            "duration": "30m",
            "target_rps": 3500,
            "max_error_pct": 2.0,
            "p95_limit_ms": None
        }
    },
    {
        "name": "Spike Test (Burst)",
        "description": "Plötzlicher extremer Lastanstieg (z. B. Push-Notification).",
        "payload_json": {
            "type": "spike",
            "target_vus": 5000,
            "ramp_up": "15s",
            "duration": "3m",
            "target_rps": 6000,
            "max_error_pct": 5.0,
            "p95_limit_ms": None
        }
    },
    {
        "name": "Dauertest (Soak)",
        "description": "Langzeit-Stabilität, Memory-Leaks und Connection-Pools.",
        "payload_json": {
            "type": "soak",
            "target_vus": 200,
            "ramp_up": "1m",
            "duration": "4h",
            "target_rps": 400,
            "max_error_pct": 0.1,
            "p95_limit_ms": None
        }
    },
    {
        "name": "Skalierbarkeit (Step)",
        "description": "Stufenweiser Lastaufbau zur Validierung von Auto-Scaling.",
        "payload_json": {
            "type": "scalability",
            "target_vus": 3000,
            "ramp_up": "Stufen",
            "duration": "45m",
            "target_rps": 4000,
            "max_error_pct": 1.0,
            "p95_limit_ms": None
        }
    }
]


class TestCriterionRepository:
    def __init__(self, db: Session):
        self.db = db

    def seed_default_presets_if_empty(self, owner_id: uuid.UUID) -> List[TestCriterion]:
        """Initialisiert Standard-Testziele für einen Benutzer, falls noch keine vorhanden sind."""
        existing = self.db.query(TestCriterion).filter(TestCriterion.owner_id == owner_id).count()
        if existing == 0:
            created = []
            for preset in DEFAULT_TEST_CRITERIA_PRESETS:
                crit = TestCriterion(
                    owner_id=owner_id,
                    project_id=None,
                    name=preset["name"],
                    description=preset["description"],
                    is_global=True,
                    payload_json=preset["payload_json"]
                )
                self.db.add(crit)
                created.append(crit)
            self.db.commit()
            for c in created:
                self.db.refresh(c)
            return created
        return []

    def get_all_for_user(self, owner_id: uuid.UUID) -> List[TestCriterion]:
        """Liefert alle projektübergreifenden Testziele des Benutzers."""
        self.seed_default_presets_if_empty(owner_id)
        return (
            self.db.query(TestCriterion)
            .filter(TestCriterion.owner_id == owner_id, TestCriterion.is_global == True)
            .order_by(TestCriterion.created_at.asc())
            .all()
        )

    def get_for_project(self, owner_id: uuid.UUID, project_id: Optional[uuid.UUID] = None) -> List[TestCriterion]:
        """Liefert alle für ein Projekt verfügbaren Testziele (globale + projektspezifische)."""
        self.seed_default_presets_if_empty(owner_id)
        query = self.db.query(TestCriterion).filter(TestCriterion.owner_id == owner_id)
        if project_id:
            query = query.filter(
                or_(
                    TestCriterion.is_global == True,
                    TestCriterion.project_id == project_id,
                    TestCriterion.project_id == None
                )
            )
        else:
            query = query.filter(or_(TestCriterion.is_global == True, TestCriterion.project_id == None))

        return query.order_by(TestCriterion.created_at.asc()).all()

    def get_by_id(self, criterion_id: uuid.UUID, owner_id: uuid.UUID) -> Optional[TestCriterion]:
        return (
            self.db.query(TestCriterion)
            .filter(TestCriterion.id == criterion_id, TestCriterion.owner_id == owner_id)
            .first()
        )

    def create(
        self,
        owner_id: uuid.UUID,
        name: str,
        description: Optional[str] = None,
        is_global: bool = True,
        project_id: Optional[uuid.UUID] = None,
        payload: Optional[Dict[str, Any]] = None
    ) -> TestCriterion:
        crit = TestCriterion(
            owner_id=owner_id,
            project_id=project_id if not is_global else None,
            name=name,
            description=description,
            is_global=is_global,
            payload_json=payload or {}
        )
        self.db.add(crit)
        self.db.commit()
        self.db.refresh(crit)
        return crit

    def update(
        self,
        criterion_id: uuid.UUID,
        owner_id: uuid.UUID,
        name: Optional[str] = None,
        description: Optional[str] = None,
        is_global: Optional[bool] = None,
        project_id: Optional[uuid.UUID] = None,
        payload: Optional[Dict[str, Any]] = None
    ) -> Optional[TestCriterion]:
        crit = self.get_by_id(criterion_id, owner_id)
        if not crit:
            return None

        if name is not None:
            crit.name = name
        if description is not None:
            crit.description = description
        if is_global is not None:
            crit.is_global = is_global
            if is_global:
                crit.project_id = None
        if project_id is not None and not crit.is_global:
            crit.project_id = project_id
        if payload is not None:
            crit.payload_json = payload

        self.db.commit()
        self.db.refresh(crit)
        return crit

    def delete(self, criterion_id: uuid.UUID, owner_id: uuid.UUID) -> bool:
        crit = self.get_by_id(criterion_id, owner_id)
        if not crit:
            return False
        self.db.delete(crit)
        self.db.commit()
        return True
