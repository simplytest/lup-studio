import base64
import hashlib
import os
import uuid
from pathlib import Path
from typing import List

from sqlalchemy.orm import Session

from src.backend.db.models import RequirementDocument, Project
from src.backend.models.planning_dto import RequirementDocumentDTO
from src.backend.services.git_workspace_service import GitWorkspaceService

# Dokumenttypen: text/openapi/har sind Klartext, pdf/docx binaer (base64).
_TEXT_KINDS = ("text", "openapi", "har")
_BINARY_KINDS = ("pdf", "docx")

try:
    from pypdf import PdfReader
except ImportError:  # pragma: no cover - optionale Abhaengigkeit
    PdfReader = None

try:
    import docx as _docx
except ImportError:  # pragma: no cover - optionale Abhaengigkeit
    _docx = None


class RequirementsIngestService:
    """Nimmt Anforderungsdokumente entgegen, legt sie im Workspace ab und
    extrahiert bei Bedarf den Textinhalt fuer die Planung."""

    @classmethod
    def list_documents(cls, db: Session, project_id: uuid.UUID) -> List[RequirementDocumentDTO]:
        docs = (
            db.query(RequirementDocument)
            .filter(RequirementDocument.project_id == project_id)
            .order_by(RequirementDocument.created_at.asc())
            .all()
        )
        return [cls._to_dto(d) for d in docs]

    @classmethod
    def add_document(cls, db: Session, project: Project, req) -> RequirementDocumentDTO:
        """Dekodiert den Inhalt, schreibt die Datei in den Workspace und legt die DB-Zeile an."""
        local_disk_path = (project.config_json or {}).get("local_disk_path")
        if not local_disk_path:
            raise ValueError("Projekt besitzt keinen lokalen Workspace-Pfad (config_json['local_disk_path']).")

        kind = (req.kind or "").strip().lower()
        if kind in _BINARY_KINDS:
            if not req.content_base64:
                raise ValueError(f"Für '{kind}'-Dokumente ist das Feld 'content_base64' erforderlich.")
            try:
                raw_bytes = base64.b64decode(req.content_base64)
            except Exception as exc:
                raise ValueError("Der base64-kodierte Inhalt konnte nicht dekodiert werden.") from exc
        elif kind in _TEXT_KINDS:
            raw_bytes = (req.text or "").encode("utf-8")
            if not raw_bytes:
                raise ValueError("Für Textdokumente ist das Feld 'text' erforderlich.")
        else:
            raise ValueError(f"Unbekannter Dokumenttyp '{req.kind}'. Erlaubt: text, pdf, docx, openapi, har.")

        filename = Path(req.filename).name or f"document-{uuid.uuid4()}"
        rel_path = f"requirements/{filename}"
        sha256 = hashlib.sha256(raw_bytes).hexdigest()

        cls._write_file(local_disk_path, filename, raw_bytes, kind)

        doc = RequirementDocument(
            project_id=project.id,
            filename=filename,
            kind=kind,
            rel_path=rel_path,
            sha256=sha256,
            size=len(raw_bytes),
            version=1,
        )
        db.add(doc)
        db.commit()
        db.refresh(doc)
        return cls._to_dto(doc)

    @classmethod
    def extract_text(cls, db: Session, doc: RequirementDocument) -> str:
        """Liefert den extrahierten Klartext eines Dokuments."""
        file_path = cls._resolve_file_path(db, doc)
        kind = (doc.kind or "").lower()

        if kind == "pdf":
            return cls._extract_pdf(file_path)
        if kind == "docx":
            return cls._extract_docx(file_path)
        return file_path.read_text(encoding="utf-8", errors="replace")

    @classmethod
    def delete_document(cls, db: Session, project: Project, doc_id: uuid.UUID) -> bool:
        """Entfernt DB-Zeile und zugehoerige Datei."""
        doc = (
            db.query(RequirementDocument)
            .filter(
                RequirementDocument.id == doc_id,
                RequirementDocument.project_id == project.id,
            )
            .first()
        )
        if not doc:
            return False

        try:
            local_disk_path = (project.config_json or {}).get("local_disk_path")
            if local_disk_path:
                file_path = cls._resolve_file_path(db, doc)
                if file_path.exists():
                    file_path.unlink()
        except Exception as e:
            print("[RequirementsIngestService] Datei konnte nicht entfernt werden:", e)

        db.delete(doc)
        db.commit()
        return True

    # --- Interne Helfer ---------------------------------------------------

    @classmethod
    def _write_file(cls, local_disk_path: str, filename: str, raw_bytes: bytes, kind: str) -> None:
        """Schreibt Klartext bevorzugt ueber den GitWorkspaceService, Binaerdaten direkt."""
        if kind in _TEXT_KINDS:
            GitWorkspaceService.save_script_file(
                local_disk_path=local_disk_path,
                script_name=filename,
                content=raw_bytes.decode("utf-8", errors="replace"),
                subfolder="requirements",
                auto_commit=False,
            )
            return

        target_dir = Path(os.path.expanduser(local_disk_path)).resolve() / "requirements"
        target_dir.mkdir(parents=True, exist_ok=True)
        (target_dir / filename).write_bytes(raw_bytes)

    @classmethod
    def _resolve_file_path(cls, db: Session, doc: RequirementDocument) -> Path:
        project = db.query(Project).filter(Project.id == doc.project_id).first()
        local_disk_path = (project.config_json or {}).get("local_disk_path") if project else None
        if not local_disk_path:
            raise ValueError("Lokaler Workspace-Pfad für das Anforderungsdokument nicht gefunden.")
        file_path = Path(os.path.expanduser(local_disk_path)).resolve() / doc.rel_path
        if not file_path.exists():
            raise ValueError(f"Anforderungsdokument '{doc.filename}' wurde auf der Festplatte nicht gefunden.")
        return file_path

    @classmethod
    def _extract_pdf(cls, file_path: Path) -> str:
        if PdfReader is None:
            raise ValueError("Für PDF-Dokumente wird das Paket 'pypdf' benötigt.")
        try:
            reader = PdfReader(str(file_path))
            return "\n".join((page.extract_text() or "") for page in reader.pages)
        except ValueError:
            raise
        except Exception as exc:
            raise ValueError(f"PDF-Text konnte nicht extrahiert werden: {exc}") from exc

    @classmethod
    def _extract_docx(cls, file_path: Path) -> str:
        if _docx is None:
            raise ValueError("Für DOCX-Dokumente wird das Paket 'python-docx' benötigt.")
        try:
            document = _docx.Document(str(file_path))
            return "\n".join(p.text for p in document.paragraphs)
        except Exception as exc:
            raise ValueError(f"DOCX-Text konnte nicht extrahiert werden: {exc}") from exc

    @classmethod
    def _to_dto(cls, doc: RequirementDocument) -> RequirementDocumentDTO:
        return RequirementDocumentDTO(
            id=doc.id,
            filename=doc.filename,
            kind=doc.kind,
            rel_path=doc.rel_path,
            sha256=doc.sha256,
            size=doc.size or 0,
            version=doc.version or 1,
            created_at=doc.created_at,
            updated_at=doc.updated_at,
        )
