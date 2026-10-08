from fastapi import APIRouter
from typing import Dict, Any

from src.backend.services.k6_service import K6Service

router = APIRouter(prefix="/api/v1/system", tags=["System"])

@router.get("/k6-status")
def get_k6_status() -> Dict[str, Any]:
    """
    Gibt den Installationsstatus von Grafana k6 zurück.
    Prüft PATH und Standardpfade sowie Installationsbefehle falls nicht vorhanden.
    """
    return K6Service.get_status()
