import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from src.backend.db.connection import get_db
from src.backend.api.auth_router import get_current_user, security
from src.backend.models.auth_dto import UserResponse
from src.backend.models.loadtest_dto import (
    LoadtestScenarioDTO,
    CreateLoadtestScenarioRequest,
    UpdateLoadtestScenarioRequest,
    ScenarioCapacityPreviewRequest,
    ScenarioCapacityPreviewResponse
)
from src.backend.services.loadtest_scenario_service import LoadtestScenarioService


router = APIRouter(prefix="/api/v1/loadtest", tags=["Loadtest Scenarios & Controller"])


def get_optional_current_user(
    auth=Depends(security),
    db: Session = Depends(get_db)
) -> Optional[UserResponse]:
    if not auth or not auth.credentials:
        return None
    try:
        return get_current_user(auth, db)
    except Exception:
        return None


@router.get("/scenarios", response_model=List[LoadtestScenarioDTO])
def list_all_scenarios(
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """Liefert alle gespeicherten Lasttest-Szenarien."""
    return LoadtestScenarioService.list_scenarios(db, None)


@router.post("/scenarios", response_model=LoadtestScenarioDTO, status_code=status.HTTP_201_CREATED)
def create_global_scenario(
    req: CreateLoadtestScenarioRequest,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """Erstellt ein neues Lasttest-Szenario (nutzt Fallback auf erstes Projekt)."""
    try:
        return LoadtestScenarioService.create_scenario(db, None, req)
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.put("/scenarios/{scenario_id}", response_model=LoadtestScenarioDTO)
def update_global_scenario(
    scenario_id: uuid.UUID,
    req: UpdateLoadtestScenarioRequest,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """Aktualisiert ein bestehendes Lasttest-Szenario."""
    scenario = LoadtestScenarioService.update_scenario(db, scenario_id, None, req)
    if not scenario:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Szenario nicht gefunden")
    return scenario


@router.delete("/scenarios/{scenario_id}")
def delete_global_scenario(
    scenario_id: uuid.UUID,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """Löscht ein Lasttest-Szenario."""
    success = LoadtestScenarioService.delete_scenario(db, scenario_id, None)
    if not success:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Szenario nicht gefunden")
    return {"status": "ok", "message": "Szenario gelöscht"}


@router.get("/projects/{project_id}/scenarios", response_model=List[LoadtestScenarioDTO])
def list_scenarios(
    project_id: uuid.UUID,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """Liefert alle gespeicherten Lasttest-Szenarien eines Projekts."""
    return LoadtestScenarioService.list_scenarios(db, project_id)


@router.get("/projects/{project_id}/scenarios/{scenario_id}", response_model=LoadtestScenarioDTO)
def get_scenario(
    project_id: uuid.UUID,
    scenario_id: uuid.UUID,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """Liefert die Details eines Lasttest-Szenarios."""
    scenario = LoadtestScenarioService.get_scenario(db, scenario_id, project_id)
    if not scenario:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Szenario nicht gefunden")
    return scenario


@router.post("/projects/{project_id}/scenarios", response_model=LoadtestScenarioDTO, status_code=status.HTTP_201_CREATED)
def create_scenario(
    project_id: uuid.UUID,
    req: CreateLoadtestScenarioRequest,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """Erstellt ein neues Lasttest-Szenario."""
    try:
        return LoadtestScenarioService.create_scenario(db, project_id, req)
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.put("/projects/{project_id}/scenarios/{scenario_id}", response_model=LoadtestScenarioDTO)
def update_scenario(
    project_id: uuid.UUID,
    scenario_id: uuid.UUID,
    req: UpdateLoadtestScenarioRequest,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """Aktualisiert ein bestehendes Lasttest-Szenario."""
    scenario = LoadtestScenarioService.update_scenario(db, scenario_id, project_id, req)
    if not scenario:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Szenario nicht gefunden")
    return scenario


@router.delete("/projects/{project_id}/scenarios/{scenario_id}")
def delete_scenario(
    project_id: uuid.UUID,
    scenario_id: uuid.UUID,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """Löscht ein Lasttest-Szenario."""
    success = LoadtestScenarioService.delete_scenario(db, scenario_id, project_id)
    if not success:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Szenario nicht gefunden")
    return {"status": "ok", "message": "Szenario gelöscht"}


@router.post("/projects/{project_id}/capacity-preview", response_model=ScenarioCapacityPreviewResponse)
def capacity_preview(
    project_id: uuid.UUID,
    req: ScenarioCapacityPreviewRequest,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """
    Berechnet den realen RAM- & CPU-Bedarf für k6 & JMeter Executoren
    und prüft die Allokation gegen aktive Agenten und das Testdaten-Budget.
    """
    return LoadtestScenarioService.calculate_capacity_preview(db, project_id, req)


@router.get("/presets/{test_type}")
def get_preset_stages(
    test_type: str,
    target_vus: int = 100,
    duration_minutes: int = 15
):
    """Liefert die Standard-Stufen (Stages) für ein Lasttest-Muster."""
    stages = LoadtestScenarioService.get_default_stages(test_type, target_vus, duration_minutes)
    return {
        "test_type": test_type,
        "target_vus": target_vus,
        "duration_minutes": duration_minutes,
        "stages": stages
    }
