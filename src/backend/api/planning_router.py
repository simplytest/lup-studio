import uuid
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from src.backend.db.connection import get_db
from src.backend.db.models import RequirementDocument
from src.backend.db.repositories.project_repo import ProjectRepository
from src.backend.api.auth_router import get_current_user
from src.backend.models.auth_dto import UserResponse
from src.backend.models.planning_dto import (
    RequirementDocumentDTO,
    CreateRequirementDocumentRequest,
    AssessmentDTO,
    AssessmentSaveRequest,
    GenerateRequest,
    GenerationResultDTO,
    ApplyRequest,
    ApplyResultDTO,
    AppliedResultDTO,
    AppliedTaskDTO,
    UpdateTaskRequest,
    TaskDeletedDTO,
    PlanningActivityEventDTO,
)
from src.backend.services.requirements_ingest_service import RequirementsIngestService
from src.backend.services.planning_assessment_service import PlanningAssessmentService
from src.backend.services.scenario_generation_service import ScenarioGenerationService
from src.backend.services.planning_activity_service import PlanningActivityService


router = APIRouter(prefix="/api/v1/planning", tags=["Planning"])


def _get_owned_project(db: Session, project_id: uuid.UUID, current_user: UserResponse):
    """Laedt das Projekt und prueft die Eigentuemerschaft (sonst 404)."""
    project = ProjectRepository(db).get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")
    return project


def _record_activity_failure(
    db: Session,
    project_id,
    actor_id,
    event_type: str,
    summary: str,
    details: dict,
) -> None:
    """Best-effort audit for failed actions without masking the original error."""
    try:
        PlanningActivityService.record(
            db, project_id, actor_id, event_type, summary, details
        )
    except Exception as exc:
        db.rollback()
        print(f"[PlanningActivity] Fehlerereignis konnte nicht gespeichert werden: {exc}")


@router.get("/documents", response_model=List[RequirementDocumentDTO])
def list_documents(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Liefert alle Anforderungsdokumente eines Projekts."""
    _get_owned_project(db, project_id, current_user)
    return RequirementsIngestService.list_documents(db, project_id)


@router.get("/activity", response_model=List[PlanningActivityEventDTO])
def list_activity(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Liefert den dauerhaften Monitoring-Bericht des eigenen Projekts."""
    _get_owned_project(db, project_id, current_user)
    return PlanningActivityService.list_for_project(db, project_id)


@router.post("/documents", response_model=RequirementDocumentDTO, status_code=status.HTTP_201_CREATED)
def add_document(
    req: CreateRequirementDocumentRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Nimmt ein Anforderungsdokument entgegen und speichert es im Workspace."""
    project = _get_owned_project(db, req.project_id, current_user)
    try:
        document = RequirementsIngestService.add_document(db, project, req)
    except ValueError as e:
        _record_activity_failure(
            db,
            project.id,
            current_user.id,
            "document_add_failed",
            f'Datei "{req.filename}" konnte nicht hinzugefügt werden.',
            {"filename": req.filename, "kind": req.kind, "error": str(e)},
        )
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        _record_activity_failure(
            db,
            project.id,
            current_user.id,
            "document_add_failed",
            f'Datei "{req.filename}" konnte nicht hinzugefügt werden.',
            {"filename": req.filename, "kind": req.kind, "error": str(e)},
        )
        raise
    PlanningActivityService.record(
        db,
        project.id,
        current_user.id,
        "document_added",
        f'Datei "{document.filename}" der Planung hinzugefügt.',
        {
            "document_id": str(document.id),
            "filename": document.filename,
            "kind": document.kind,
            "size": document.size,
            "sha256": document.sha256,
        },
    )
    return document


@router.get("/documents/{doc_id}/content")
def get_document_content(
    doc_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Liefert den extrahierten Klartext eines Anforderungsdokuments (für die Vorschau)."""
    doc = db.query(RequirementDocument).filter(RequirementDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dokument nicht gefunden.")
    project = _get_owned_project(db, doc.project_id, current_user)
    try:
        content = RequirementsIngestService.extract_text(db, doc)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    return {
        "id": doc.id,
        "filename": doc.filename,
        "kind": doc.kind,
        "content": content,
    }


@router.delete("/documents/{doc_id}")
def delete_document(
    doc_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Löscht ein Anforderungsdokument (DB-Zeile und Datei)."""
    doc = db.query(RequirementDocument).filter(RequirementDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dokument nicht gefunden.")
    project = _get_owned_project(db, doc.project_id, current_user)
    deleted_document = {
        "document_id": str(doc.id),
        "filename": doc.filename,
        "kind": doc.kind,
        "sha256": doc.sha256,
    }

    success = RequirementsIngestService.delete_document(db, project, doc_id)
    if not success:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dokument nicht gefunden.")
    PlanningActivityService.record(
        db,
        project.id,
        current_user.id,
        "document_deleted",
        f'Datei "{deleted_document["filename"]}" aus der Planung entfernt.',
        deleted_document,
    )
    return {"status": "ok", "message": "Dokument gelöscht"}


@router.post("/assess", response_model=AssessmentDTO)
def assess(
    req: GenerateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Heuristische Einschätzung des Anforderungsmaterials (ohne LLM)."""
    project = _get_owned_project(db, req.project_id, current_user)
    try:
        result = PlanningAssessmentService.assess(db, project, req.project_id)
    except Exception as e:
        _record_activity_failure(
            db,
            project.id,
            current_user.id,
            "analysis_failed",
            "Anforderungsanalyse fehlgeschlagen.",
            {"error": str(e)},
        )
        raise
    documents = RequirementsIngestService.list_documents(db, req.project_id)
    PlanningActivityService.record(
        db,
        project.id,
        current_user.id,
        "analysis_completed",
        (
            f'Anforderungsanalyse abgeschlossen: Modus "{result.mode}", '
            f"{len(result.questions)} offene Frage(n)."
        ),
        {
            "mode": result.mode,
            "document_count": result.document_count,
            "documents": [
                {"filename": item.filename, "kind": item.kind}
                for item in documents
            ],
            "detail_level": result.detail_level,
            "anchor_count": result.anchor_count,
            "questions": result.questions,
        },
    )
    return result


@router.get("/assessment", response_model=AssessmentDTO)
def get_assessment(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Liefert die gespeicherte Einschätzung (Fragen + Antworten) eines Projekts."""
    _get_owned_project(db, project_id, current_user)
    result = PlanningAssessmentService.get_assessment(db, project_id)
    if not result:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Keine gespeicherte Einschätzung vorhanden.")
    return result


@router.post("/assessment", response_model=AssessmentDTO)
def save_assessment(
    req: AssessmentSaveRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Speichert (Upsert) Modus, offene Fragen und Antworten eines Projekts."""
    _get_owned_project(db, req.project_id, current_user)
    result = PlanningAssessmentService.save_assessment(
        db, req.project_id, req.mode, req.questions, req.answers
    )
    PlanningActivityService.record(
        db,
        req.project_id,
        current_user.id,
        "assessment_answers_saved",
        (
            f"Analyseantworten gespeichert: "
            f"{len(req.answers)} Antwort(en) zu {len(req.questions)} Fragen."
        ),
        {
            "mode": result.mode,
            "question_count": len(req.questions),
            "answered_questions": list(req.answers.keys()),
            "answer_count": len(req.answers),
        },
    )
    return result


@router.post("/generate", response_model=GenerationResultDTO)
def generate(
    req: GenerateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Erzeugt Lastszenarien und Tasks aus den Anforderungsdokumenten via LLM."""
    project = _get_owned_project(db, req.project_id, current_user)
    try:
        result = ScenarioGenerationService.generate(db, project, current_user.id, req)
    except ValueError as e:
        _record_activity_failure(
            db,
            project.id,
            current_user.id,
            "generation_failed",
            "Generierung fehlgeschlagen.",
            {"error": str(e)},
        )
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        _record_activity_failure(
            db,
            project.id,
            current_user.id,
            "generation_failed",
            "Generierung fehlgeschlagen.",
            {"error": str(e)},
        )
        raise
    PlanningActivityService.record(
        db,
        project.id,
        current_user.id,
        "generation_completed",
        (
            f"Generierung abgeschlossen: {len(result.scenarios)} Flow-Vorschläge, "
            f"{len(result.tasks)} Tasks."
        ),
        {
            "mode": result.mode,
            "flow_count": len(result.scenarios),
            "flow_names": [
                {"name": item.name, "ref": item.ref}
                for item in result.scenarios
            ],
            "task_count": len(result.tasks),
            "task_titles": [
                {"title": item.title, "ref": item.ref}
                for item in result.tasks
            ],
            "notes": result.notes,
        },
    )
    return result


@router.post("/apply", response_model=ApplyResultDTO)
def apply(
    req: ApplyRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Übernimmt generierte Szenarien (Lasttest-Szenarien) und Tasks (Backlog) in die DB."""
    project = _get_owned_project(db, req.project_id, current_user)
    try:
        result = ScenarioGenerationService.apply(db, project, current_user.id, req)
    except ValueError as e:
        _record_activity_failure(
            db,
            project.id,
            current_user.id,
            "apply_failed",
            "Übernahme der Vorschläge fehlgeschlagen.",
            {"error": str(e)},
        )
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        _record_activity_failure(
            db,
            project.id,
            current_user.id,
            "apply_failed",
            "Übernahme der Vorschläge fehlgeschlagen.",
            {"error": str(e)},
        )
        raise
    PlanningActivityService.record(
        db,
        project.id,
        current_user.id,
        "flows_applied",
        (
            f"Übernahme abgeschlossen: {result.created_files} Flow-Datei(en), "
            f"{result.created_tasks} Task(s) angelegt."
        ),
        {
            "flow_count": result.created_files,
            "flow_files": result.created_flow_names,
            "accepted_flow_names": [item.name for item in req.scenarios],
            "task_count": result.created_tasks,
            "task_titles": [item.title for item in req.tasks],
        },
    )
    return result


@router.get("/applied", response_model=AppliedResultDTO)
def list_applied(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Liefert alle bereits übernommenen Szenarien und Tasks eines Projekts."""
    _get_owned_project(db, project_id, current_user)
    return ScenarioGenerationService.list_applied(db, project_id)


@router.put("/tasks/{task_id}", response_model=AppliedTaskDTO)
def update_task(
    task_id: uuid.UUID,
    req: UpdateTaskRequest,
    project_id: uuid.UUID = None,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Bearbeitet einen übernommenen Task (Titel, Beschreibung, Typ, Priorität, Status)."""
    if not project_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="project_id erforderlich.")
    _get_owned_project(db, project_id, current_user)
    updated = ScenarioGenerationService.update_task(
        db, project_id, task_id, req.model_dump(exclude_unset=True)
    )
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task nicht gefunden.")
    return updated


@router.delete("/tasks/{task_id}", response_model=TaskDeletedDTO)
def delete_task(
    task_id: uuid.UUID,
    project_id: uuid.UUID = None,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Verwirft (löscht) einen übernommenen Task."""
    if not project_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="project_id erforderlich.")
    _get_owned_project(db, project_id, current_user)
    deleted = ScenarioGenerationService.delete_task(db, project_id, task_id)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task nicht gefunden.")
    return TaskDeletedDTO(deleted=1)


@router.delete("/tasks", response_model=TaskDeletedDTO)
def delete_all_tasks(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Verwirft alle übernommenen Tasks eines Projekts."""
    _get_owned_project(db, project_id, current_user)
    count = ScenarioGenerationService.delete_all_tasks(db, project_id)
    return TaskDeletedDTO(deleted=count)
