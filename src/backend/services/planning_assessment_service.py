from typing import List, Optional

from sqlalchemy.orm import Session

from src.backend.db.models import RequirementDocument, Project, PlanningAssessment
from src.backend.models.planning_dto import AssessmentDTO
from src.backend.services.requirements_ingest_service import RequirementsIngestService

# Schwellenwerte fuer den heuristischen Detailgrad (Zeichenanzahl im Gesamttext).
_DETAIL_NIEDRIG = 500
_DETAIL_MITTEL = 1500


class PlanningAssessmentService:
    """Rein heuristische Einschaetzung des Anforderungsmaterials (ohne LLM)."""

    @classmethod
    def assess(cls, db: Session, project: Project, project_id) -> AssessmentDTO:
        docs: List[RequirementDocument] = (
            db.query(RequirementDocument)
            .filter(RequirementDocument.project_id == project_id)
            .order_by(RequirementDocument.created_at.asc())
            .all()
        )
        document_count = len(docs)

        kinds = set()
        total_text_len = 0
        for doc in docs:
            kinds.add((doc.kind or "").lower())
            try:
                text = RequirementsIngestService.extract_text(db, doc)
                total_text_len += len(text or "")
            except Exception as e:
                print(f"[PlanningAssessmentService] Text-Extraktion fehlgeschlagen für '{doc.filename}':", e)

        anchor_count = 0
        if "openapi" in kinds:
            anchor_count += 1
        if "har" in kinds:
            anchor_count += 1

        if total_text_len < _DETAIL_NIEDRIG:
            detail_level = "niedrig"
        elif total_text_len < _DETAIL_MITTEL:
            detail_level = "mittel"
        else:
            detail_level = "hoch"

        if document_count <= 1 and total_text_len < _DETAIL_NIEDRIG:
            mode = "grob"
        elif anchor_count > 0 and detail_level == "hoch":
            mode = "detailliert"
        else:
            mode = "standard"

        questions = cls._build_questions(document_count, kinds, total_text_len)

        # Aktuelle Fragen (ohne Antworten) persistieren, damit der Nutzer sie
        # beantworten und die Antworten separat speichern kann.
        cls._upsert_assessment(db, project_id, mode=mode, questions=questions, answers=None)

        return AssessmentDTO(
            mode=mode,
            document_count=document_count,
            detail_level=detail_level,
            anchor_count=anchor_count,
            questions=questions,
            answers={},
        )

    # --- Persistenz --------------------------------------------------------

    @classmethod
    def get_assessment(cls, db: Session, project_id) -> Optional[AssessmentDTO]:
        """Liefert die gespeicherte Einschaetzung des Projekts oder None."""
        row = (
            db.query(PlanningAssessment)
            .filter(PlanningAssessment.project_id == project_id)
            .first()
        )
        if not row:
            return None
        return AssessmentDTO(
            mode=row.mode or "standard",
            document_count=0,
            detail_level="",
            anchor_count=0,
            questions=list(row.questions or []),
            answers=dict(row.answers or {}),
        )

    @classmethod
    def save_assessment(cls, db: Session, project_id, mode, questions, answers) -> AssessmentDTO:
        """Speichert (Upsert) Modus, Fragen und Antworten des Projekts."""
        cls._upsert_assessment(
            db, project_id,
            mode=mode or "standard",
            questions=list(questions or []),
            answers=dict(answers or {}),
        )
        return AssessmentDTO(
            mode=mode or "standard",
            document_count=0,
            detail_level="",
            anchor_count=0,
            questions=list(questions or []),
            answers=dict(answers or {}),
        )

    @classmethod
    def _upsert_assessment(cls, db: Session, project_id, mode, questions, answers) -> None:
        row = (
            db.query(PlanningAssessment)
            .filter(PlanningAssessment.project_id == project_id)
            .first()
        )
        if not row:
            row = PlanningAssessment(project_id=project_id)
            db.add(row)
        row.mode = mode or "standard"
        row.questions = list(questions or [])
        # answers=None bedeutet: Antworten unveraendert lassen (z. B. beim Assess).
        if answers is not None:
            row.answers = dict(answers or {})
        db.commit()
        db.refresh(row)

    @classmethod
    def _build_questions(cls, document_count: int, kinds: set, total_text_len: int) -> List[str]:
        """Liefert deutsche Rueckfragen fuer noch fehlende Informationen."""
        questions: List[str] = []

        if document_count == 0:
            questions.append(
                "Bitte mindestens ein Anforderungsdokument (Text, PDF, DOCX, OpenAPI oder HAR) hinterlegen."
            )
            return questions

        if "openapi" not in kinds:
            questions.append("Gibt es eine OpenAPI/Swagger-Beschreibung der zu testenden Schnittstellen?")
        if "har" not in kinds:
            questions.append("Können Beispielaufrufe als HAR-Datei bereitgestellt werden?")
        if "pdf" not in kinds and "docx" not in kinds:
            questions.append("Liegen fachliche Anforderungen zusätzlich als PDF oder Word vor?")
        if total_text_len < _DETAIL_MITTEL:
            questions.append("Wie detailliert sollen die Lastszenarien geplant werden (Ziel-VUs, Dauer, Fehlertoleranz)?")

        questions.append("Welche Umgebung (DEV/TEST/STAGING/PROD) und Basis-URL soll getestet werden?")
        questions.append("Welche Erfolgskriterien (Antwortzeit, Durchsatz, Fehlerrate) sind verbindlich?")
        return questions
