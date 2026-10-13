import uuid
from typing import List, Optional, Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import or_
from src.backend.db.models import SlaClass


DEFAULT_SLA_PRESETS = [
    {
        "name": "Gold (Kritische Kern-APIs)",
        "description": "Zahlung, Checkout, Authentifizierung (P95: 500ms)",
        "color": "#10b981",
        "is_global": True,
        "metrics_json": {
            "p90_ms": 300,
            "p95_ms": 500,
            "p99_ms": 800,
            "avg_ms": 250,
            "max_ms": 1500
        },
        "tolerance_json": {
            "consecutive_breaches": 3,
            "warmup_grace_seconds": 15,
            "error_rate_percent": 1.0,
            "abort_on_breach": False
        }
    },
    {
        "name": "Silver (Standard Web & Katalog)",
        "description": "Suchfunktion, Produktdetailseiten, Landingpages (P95: 1200ms)",
        "color": "#6366f1",
        "is_global": True,
        "metrics_json": {
            "p90_ms": 800,
            "p95_ms": 1200,
            "p99_ms": 2000,
            "avg_ms": 600,
            "max_ms": 4000
        },
        "tolerance_json": {
            "consecutive_breaches": 3,
            "warmup_grace_seconds": 15,
            "error_rate_percent": 2.0,
            "abort_on_breach": False
        }
    },
    {
        "name": "Bronze (Reporting & Batch)",
        "description": "Export, PDF-Generierung, Hintergrundjobs (P95: 4000ms)",
        "color": "#ec4899",
        "is_global": True,
        "metrics_json": {
            "p90_ms": 2500,
            "p95_ms": 4000,
            "p99_ms": 6000,
            "avg_ms": 2000,
            "max_ms": 10000
        },
        "tolerance_json": {
            "consecutive_breaches": 5,
            "warmup_grace_seconds": 20,
            "error_rate_percent": 5.0,
            "abort_on_breach": False
        }
    },
    {
        "name": "E2E Iteration (Gesamtdurchlauf)",
        "description": "Gesamte Durchlaufzeit einer VU-Iteration inkl. Pausen",
        "color": "#f59e0b",
        "is_global": True,
        "metrics_json": {
            "p90_ms": 5000,
            "p95_ms": 8000,
            "p99_ms": 12000,
            "avg_ms": 4000,
            "max_ms": 20000
        },
        "tolerance_json": {
            "consecutive_breaches": 2,
            "warmup_grace_seconds": 30,
            "error_rate_percent": 0.0,
            "abort_on_breach": False
        }
    }
]


class SlaRepository:
    def __init__(self, db: Session):
        self.db = db

    def seed_default_presets_if_empty(self, owner_id: uuid.UUID) -> List[SlaClass]:
        """Initialisiert Standard-SLA-Klassen für einen Benutzer, falls noch keine vorhanden sind."""
        existing = self.db.query(SlaClass).filter(SlaClass.owner_id == owner_id).count()
        if existing == 0:
            created = []
            for preset in DEFAULT_SLA_PRESETS:
                sla = SlaClass(
                    owner_id=owner_id,
                    project_id=None,
                    name=preset["name"],
                    description=preset["description"],
                    color=preset["color"],
                    is_global=preset["is_global"],
                    metrics_json=preset["metrics_json"],
                    tolerance_json=preset["tolerance_json"]
                )
                self.db.add(sla)
                created.append(sla)
            self.db.commit()
            for s in created:
                self.db.refresh(s)
            return created
        return []

    def get_all_for_user(self, owner_id: uuid.UUID) -> List[SlaClass]:
        """Liefert alle projektübergreifenden SLA-Klassen des Benutzers."""
        self.seed_default_presets_if_empty(owner_id)
        return (
            self.db.query(SlaClass)
            .filter(SlaClass.owner_id == owner_id, SlaClass.is_global == True)
            .order_by(SlaClass.created_at.asc())
            .all()
        )

    def get_for_project(self, owner_id: uuid.UUID, project_id: Optional[uuid.UUID] = None) -> List[SlaClass]:
        """
        Liefert alle für ein Projekt relevanten SLA-Klassen:
        - Globale Klassen des Benutzers (project_id IS NULL oder is_global=True)
        - Spezifisch diesem Projekt zugewiesene Klassen
        """
        self.seed_default_presets_if_empty(owner_id)
        query = self.db.query(SlaClass).filter(SlaClass.owner_id == owner_id)
        if project_id:
            query = query.filter(
                or_(
                    SlaClass.is_global == True,
                    SlaClass.project_id == project_id,
                    SlaClass.project_id == None
                )
            )
        else:
            query = query.filter(or_(SlaClass.is_global == True, SlaClass.project_id == None))

        return query.order_by(SlaClass.created_at.asc()).all()

    def get_by_id(self, sla_id: uuid.UUID, owner_id: uuid.UUID) -> Optional[SlaClass]:
        return (
            self.db.query(SlaClass)
            .filter(SlaClass.id == sla_id, SlaClass.owner_id == owner_id)
            .first()
        )

    def create(
        self,
        owner_id: uuid.UUID,
        name: str,
        description: Optional[str] = None,
        color: str = "#10b981",
        is_global: bool = True,
        project_id: Optional[uuid.UUID] = None,
        metrics: Optional[Dict[str, Any]] = None,
        tolerance: Optional[Dict[str, Any]] = None
    ) -> SlaClass:
        sla = SlaClass(
            owner_id=owner_id,
            project_id=project_id if not is_global else None,
            name=name,
            description=description,
            color=color,
            is_global=is_global,
            metrics_json=metrics or {},
            tolerance_json=tolerance or {}
        )
        self.db.add(sla)
        self.db.commit()
        self.db.refresh(sla)
        return sla

    def update(
        self,
        sla_id: uuid.UUID,
        owner_id: uuid.UUID,
        name: Optional[str] = None,
        description: Optional[str] = None,
        color: Optional[str] = None,
        is_global: Optional[bool] = None,
        project_id: Optional[uuid.UUID] = None,
        metrics: Optional[Dict[str, Any]] = None,
        tolerance: Optional[Dict[str, Any]] = None
    ) -> Optional[SlaClass]:
        sla = self.get_by_id(sla_id, owner_id)
        if not sla:
            return None

        if name is not None:
            sla.name = name
        if description is not None:
            sla.description = description
        if color is not None:
            sla.color = color
        if is_global is not None:
            sla.is_global = is_global
            if is_global:
                sla.project_id = None
        if project_id is not None and not sla.is_global:
            sla.project_id = project_id
        if metrics is not None:
            sla.metrics_json = metrics
        if tolerance is not None:
            sla.tolerance_json = tolerance

        self.db.commit()
        self.db.refresh(sla)
        return sla

    def delete(self, sla_id: uuid.UUID, owner_id: uuid.UUID) -> bool:
        sla = self.get_by_id(sla_id, owner_id)
        if not sla:
            return False
        self.db.delete(sla)
        self.db.commit()
        return True
