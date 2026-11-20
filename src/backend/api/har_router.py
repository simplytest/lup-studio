import os
import shutil
import subprocess
import uuid
import json
import hashlib
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from src.backend.db.connection import get_db
from src.backend.db.models import ProjectScript
from src.backend.db.repositories.project_repo import ProjectRepository
from src.backend.db.repositories.script_repo import ScriptRepository
from src.backend.api.auth_router import get_current_user
from src.backend.models.auth_dto import UserResponse
from src.backend.models.project_dto import ScriptResponse
from src.backend.services.har_analyzer_service import HarAnalyzerService
from src.backend.services.har_service import HarConverterService, ENTRIES_DIR_SUFFIX, split_har_entries
from src.backend.services.git_workspace_service import GitWorkspaceService


router = APIRouter(prefix="/api/v1/projects/{project_id}/har", tags=["HAR Studio"])


class HarCatalogLinkRequest(BaseModel):
    file_name: str
    sha256_hash: Optional[str] = None
    source_disk_path: Optional[str] = None


class HarAnalyzeRequest(BaseModel):
    script_id: Optional[uuid.UUID] = None
    har_content: Optional[str] = None


class HarGenerateRequest(BaseModel):
    script_id: uuid.UUID
    target_engine: str = Field(default="k6_http")  # 'k6_http', 'jmeter', 'k6_browser'
    output_script_name: Optional[str] = None
    output_folder_id: Optional[uuid.UUID] = None
    overwrite_confirmed: bool = False

    # Filter & Recipe fields
    selected_entry_ids: Optional[List[int]] = None
    excluded_domains: Optional[List[str]] = None
    resource_filters: Optional[Dict[str, bool]] = None
    filter_assets: bool = False
    groups: Optional[List[Dict[str, Any]]] = None
    correlations: Optional[List[Dict[str, Any]]] = None


def _find_har_text_for_script(script: ProjectScript, project, s_repo: ScriptRepository) -> Optional[str]:
    recipe = (script.script_options_json or {}).get("har_recipe")
    source_har_file = recipe.get("source_har_file") if recipe else None

    # 1. Wenn im Recipe ein source_har_id hinterlegt ist
    if recipe and recipe.get("source_har_id"):
        try:
            source_script = s_repo.get_script(uuid.UUID(recipe["source_har_id"]), project.id)
            if source_script and (source_script.content or source_script.raw_har_content):
                return source_script.content or source_script.raw_har_content
        except Exception:
            pass

    # 2. Suche auf Festplatte
    if project.config_json and project.config_json.get("local_disk_path"):
        proj_disk = Path(project.config_json["local_disk_path"])
        stem = Path(script.name).stem
        sub = s_repo.get_folder_disk_path(script.folder_id, project.id) if script.folder_id else None

        search_dirs = [proj_disk / sub] if sub else []
        search_dirs.append(proj_disk / "recordings")
        search_dirs.append(proj_disk)

        candidate_names = []
        if source_har_file:
            candidate_names.append(source_har_file)
        if script.name.endswith(".har"):
            candidate_names.append(script.name)
        candidate_names.extend([f"{stem}.har", f"{stem}.original.har"])

        for d in search_dirs:
            if not d.exists():
                continue
            for name in candidate_names:
                candidate = d / name
                if candidate.exists() and candidate.is_file():
                    return candidate.read_text(encoding="utf-8", errors="replace")

        # Recursive search fallback
        for candidate in proj_disk.rglob("*.har"):
            cand_stem = candidate.stem.lower()
            if cand_stem in [stem.lower(), f"{stem}.original".lower()]:
                return candidate.read_text(encoding="utf-8", errors="replace")
            if source_har_file and candidate.name.lower() == source_har_file.lower():
                return candidate.read_text(encoding="utf-8", errors="replace")

    # 3. Fallback: Falls noch in DB vorhanden
    if script.content and script.name.endswith(".har"):
        return script.content
    if script.raw_har_content:
        return script.raw_har_content

    return None


@router.post("/analyze")
def analyze_har_content(
    project_id: uuid.UUID,
    req: HarAnalyzeRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Analysiert ein HAR-Archiv und liefert Domains, Tracker,
    Kategorien, Transaktionsgruppen und Korrelationskandidaten zurück.
    """
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    har_text = req.har_content

    # Falls script_id angegeben, lade den HAR-Inhalt des Skripts
    if not har_text and req.script_id:
        s_repo = ScriptRepository(db)
        script = s_repo.get_script(req.script_id, project_id)
        if not script:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden.")
        har_text = _find_har_text_for_script(script, project, s_repo)

    if not har_text:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Kein HAR-Inhalt zur Analyse bereitgestellt.")

    try:
        analysis = HarAnalyzerService.analyze_har(har_text)
        # Browser events anhängen, falls companion events existieren
        events = []
        if req.script_id:
            s_repo = ScriptRepository(db)
            script = s_repo.get_script(req.script_id, project_id)
            if script:
                if script.script_options_json and "raw_events_json" in script.script_options_json:
                    raw_ev = script.script_options_json["raw_events_json"]
                    if isinstance(raw_ev, str):
                        try:
                            events = json.loads(raw_ev)
                        except Exception:
                            pass
                    elif isinstance(raw_ev, list):
                        events = raw_ev
                if not events and project and project.config_json and project.config_json.get("local_disk_path"):
                    proj_disk = Path(project.config_json["local_disk_path"])
                    stem = Path(script.name).stem
                    for cand in [proj_disk / f"{stem}.events.json", proj_disk / "recordings" / f"{stem}.events.json"]:
                        if cand.exists():
                            try:
                                events = json.loads(cand.read_text(encoding="utf-8"))
                                break
                            except Exception:
                                pass
        analysis["browser_events"] = events
        return analysis
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Fehler bei der HAR-Analyse: {str(e)}")


@router.get("/scripts/{script_id}/analysis")
def get_script_har_analysis(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Liefert die Analyse des HARs für ein bestimmtes Skript.
    """
    return analyze_har_content(
        project_id=project_id,
        req=HarAnalyzeRequest(script_id=script_id),
        current_user=current_user,
        db=db
    )


@router.get("/scripts/{script_id}/entries/{entry_index}")
def get_script_har_entry(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    entry_index: int,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Liefert genau einen Aufruf (Request + Response) aus der Extraktion
    `<stem>.entries/<index>.json`. Fehlt die Extraktion, wird sie aus dem HAR
    nachgezogen. Dadurch muss nie das komplette HAR-JSON geladen werden.
    """
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    s_repo = ScriptRepository(db)
    script = s_repo.get_script(script_id, project_id)
    if not script:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden.")

    local_path = (project.config_json or {}).get("local_disk_path") if project.config_json else None
    stem = Path(script.name).stem
    entry_file = None
    if local_path:
        base = Path(os.path.expanduser(local_path)).resolve()
        sub = s_repo.get_folder_disk_path(script.folder_id, project_id) if script.folder_id else None
        target_dir = (base / sub) if sub else base
        entry_file = target_dir / f"{stem}{ENTRIES_DIR_SUFFIX}" / f"{entry_index}.json"
        if not entry_file.exists():
            found = next(base.rglob(f"{stem}{ENTRIES_DIR_SUFFIX}/{entry_index}.json"), None)
            entry_file = found or None
        if not entry_file:
            # Bestand ohne Extraktion: aus dem HAR nachziehen (lazy)
            har_text = _find_har_text_for_script(script, project, s_repo)
            if har_text:
                split_har_entries(har_text, target_dir, stem)
                cand = target_dir / f"{stem}{ENTRIES_DIR_SUFFIX}" / f"{entry_index}.json"
                entry_file = cand if cand.exists() else None

    if not entry_file:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Aufruf nicht gefunden.")

    try:
        return json.loads(entry_file.read_text(encoding="utf-8"))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Eintrag konnte nicht gelesen werden: {e}")


@router.get("/scripts/{script_id}/recipe-info")
def get_script_recipe_info(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Prüft, ob ein Skript aus einem HAR generiert wurde, liest das Rezept aus
    und stellt fest, ob das Skript nach der Generierung manuell editiert wurde.
    """
    s_repo = ScriptRepository(db)
    script = s_repo.get_script(script_id, project_id)
    if not script:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden.")

    recipe = (script.script_options_json or {}).get("har_recipe")
    if not recipe:
        p_repo = ProjectRepository(db)
        project = p_repo.get_by_id(project_id, current_user.id)
        if project and project.config_json and project.config_json.get("local_disk_path"):
            proj_disk = Path(project.config_json["local_disk_path"])
            stem = Path(script.name).stem
            for cand in proj_disk.rglob(f"{stem}.har.recipe.json"):
                if cand.exists():
                    try:
                        loaded = json.loads(cand.read_text(encoding="utf-8", errors="replace"))
                        if isinstance(loaded, dict):
                            recipe = loaded
                            script.script_options_json = {**(script.script_options_json or {}), "har_recipe": recipe}
                            db.commit()
                            break
                    except Exception:
                        pass

    if not recipe:
        return {
            "has_recipe": False,
            "has_manual_edits": False,
            "recipe": None,
            "source_har_id": None,
            "source_har_name": None
        }

    stored_hash = recipe.get("generated_content_hash")
    current_hash = hashlib.sha256((script.content or "").encode("utf-8")).hexdigest()
    has_manual_edits = bool(stored_hash and stored_hash != current_hash)

    return {
        "has_recipe": True,
        "has_manual_edits": has_manual_edits,
        "recipe": recipe,
        "source_har_id": recipe.get("source_har_id"),
        "source_har_name": recipe.get("source_har_file")
    }


@router.post("/preview-code")
def preview_script_code(
    project_id: uuid.UUID,
    req: HarGenerateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Erzeugt eine Live-Vorschau des generierten Codes (JMeter JMX oder k6 HTTP)
    ohne die Datei auf der Festplatte oder in der Datenbank zu persistieren.
    """
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    s_repo = ScriptRepository(db)
    input_script = s_repo.get_script(req.script_id, project_id)
    if not input_script:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Eingabe-Datei nicht gefunden.")

    source_har_script = input_script
    recipe = (input_script.script_options_json or {}).get("har_recipe")
    if not input_script.name.endswith(".har") and recipe and recipe.get("source_har_id"):
        try:
            linked_har = s_repo.get_script(uuid.UUID(recipe["source_har_id"]), project_id)
            if linked_har:
                source_har_script = linked_har
        except Exception:
            pass

    raw_har = _find_har_text_for_script(source_har_script, project, s_repo)
    if not raw_har:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Kein HAR-Inhalt für die Vorschau gefunden.")

    stem = Path(source_har_script.name).stem
    ext = ".jmx" if req.target_engine == "jmeter" else ".js"
    target_name = req.output_script_name or f"{stem}{ext}"

    try:
        if req.target_engine == "jmeter":
            code = HarConverterService.convert_har_to_jmeter(
                har_content=raw_har,
                script_name=target_name,
                filter_assets=req.filter_assets,
                selected_entry_ids=req.selected_entry_ids,
                excluded_domains=req.excluded_domains,
                groups=req.groups,
                correlations=req.correlations
            )
        else:
            code = HarConverterService.convert_har_to_k6(
                har_content=raw_har,
                script_name=target_name,
                filter_assets=req.filter_assets,
                selected_entry_ids=req.selected_entry_ids,
                excluded_domains=req.excluded_domains,
                groups=req.groups,
                correlations=req.correlations
            )
        return {
            "success": True,
            "target_engine": req.target_engine,
            "target_script_name": target_name,
            "code": code
        }
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Fehler bei der Vorschau: {str(e)}")


@router.post("/generate-from-studio")
def generate_script_from_studio(
    project_id: uuid.UUID,
    req: HarGenerateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Erzeugt aus den im HAR Studio gewählten Filter- und Korrelationseinstellungen
    ein Testskript (k6 HTTP, JMeter JMX oder k6 Browser), sichert das Rezept
    und behandelt Konflikte bei manuell editierten Dateien.
    """
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    s_repo = ScriptRepository(db)
    input_script = s_repo.get_script(req.script_id, project_id)
    if not input_script:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Eingabe-Datei nicht gefunden.")

    # 1. Ermitteln, was das Original-HAR ist
    source_har_script = input_script
    recipe = (input_script.script_options_json or {}).get("har_recipe")
    if not input_script.name.endswith(".har") and recipe and recipe.get("source_har_id"):
        try:
            linked_har = s_repo.get_script(uuid.UUID(recipe["source_har_id"]), project_id)
            if linked_har:
                source_har_script = linked_har
        except Exception:
            pass

    raw_har = _find_har_text_for_script(source_har_script, project, s_repo)
    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    stem = Path(source_har_script.name).stem

    if not raw_har and req.target_engine != "k6_browser":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Kein Original-HAR für diese Konvertierung gefunden."
        )

    # 2. Ziel-Dateinamen und Ziel-Ordner bestimmen
    ext_map = {
        "k6_http": ".js",
        "jmeter": ".jmx",
        "k6_browser": ".browser.js"
    }
    default_ext = ext_map.get(req.target_engine, ".js")

    if req.output_script_name:
        target_name = req.output_script_name.strip()
        if req.target_engine == "jmeter" and not target_name.endswith(".jmx"):
            target_name = f"{Path(target_name).stem}.jmx"
        elif req.target_engine == "k6_http" and target_name.endswith(".jmx"):
            target_name = f"{Path(target_name).stem}.js"
    elif not input_script.name.endswith(".har"):
        target_stem = Path(input_script.name).stem
        target_name = f"{target_stem}{default_ext}"
    else:
        target_name = f"{stem}{default_ext}"

    # Zielordner: Falls angegeben oder von bestehendem Nicht-HAR Skript geerbt
    target_folder_id = req.output_folder_id
    if target_folder_id is None and not input_script.name.endswith(".har"):
        target_folder_id = input_script.folder_id

    # 3. Konflikt-Prüfung: Existiert bereits ein Zielskript?
    existing_script = db.query(ProjectScript).filter(
        ProjectScript.project_id == project_id,
        ProjectScript.folder_id == target_folder_id,
        ProjectScript.name == target_name
    ).first()

    if existing_script:
        stored_hash = (existing_script.script_options_json or {}).get("har_recipe", {}).get("generated_content_hash")
        current_hash = hashlib.sha256((existing_script.content or "").encode("utf-8")).hexdigest()

        # Fall A: Skript wurde nach Generierung manuell editiert!
        if stored_hash and stored_hash != current_hash and not req.overwrite_confirmed:
            return {
                "conflict": True,
                "conflict_type": "manual_edits",
                "target_script_name": target_name,
                "message": (
                    f"Achtung: Das Skript '{target_name}' wurde nach der letzten Generierung manuell bearbeitet! "
                    "Bei einer Re-Generierung gehen deine manuellen Code-Änderungen verloren."
                )
            }

        # Fall B: Zieldatei existiert bereits (z. B. bei Neuanlage aus HAR) und Überschreiben noch nicht bestätigt
        if input_script.name.endswith(".har") and not req.overwrite_confirmed:
            return {
                "conflict": True,
                "conflict_type": "file_exists",
                "target_script_name": target_name,
                "message": (
                    f"Eine Datei mit dem Namen '{target_name}' existiert bereits. "
                    "Möchtest du sie überschreiben oder einen anderen Namen wählen?"
                )
            }

    # 4. Code-Generierung anhand der Ziel-Engine
    try:
        if req.target_engine == "jmeter":
            generated_code = HarConverterService.convert_har_to_jmeter(
                har_content=raw_har,
                script_name=target_name,
                filter_assets=req.filter_assets,
                selected_entry_ids=req.selected_entry_ids,
                excluded_domains=req.excluded_domains,
                groups=req.groups,
                correlations=req.correlations
            )
        elif req.target_engine == "k6_browser":
            # Events aus Script-Optionen oder Datei laden
            events_json = (source_har_script.script_options_json or {}).get("raw_events_json")
            if not events_json and local_path:
                rec_events_file = Path(local_path) / "recordings" / f"{stem}.events.json"
                if rec_events_file.exists():
                    events_json = rec_events_file.read_text(encoding="utf-8")

            if not events_json:
                raise ValueError("Keine aufgezeichneten Interaktions-Events (events.json) für diese Aufnahme vorhanden.")

            target_url = (source_har_script.script_options_json or {}).get("har_recipe", {}).get("target_url", "")
            generated_code = HarConverterService.convert_events_to_k6_browser(
                events_json=events_json,
                script_name=target_name,
                target_url=target_url
            )
        else:
            # Standard: k6 HTTP
            generated_code = HarConverterService.convert_har_to_k6(
                har_content=raw_har,
                script_name=target_name,
                filter_assets=req.filter_assets,
                selected_entry_ids=req.selected_entry_ids,
                excluded_domains=req.excluded_domains,
                groups=req.groups,
                correlations=req.correlations
            )
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Generierungsfehler: {str(e)}")

    # 5. Checksum berechnen & Transformations-Rezept zusammenstellen
    content_hash = hashlib.sha256(generated_code.encode("utf-8")).hexdigest()
    recipe_data = {
        "version": "2.0",
        "source_har_file": source_har_script.name,
        "source_har_id": str(source_har_script.id),
        "target_engine": req.target_engine,
        "target_script_name": target_name,
        "generated_content_hash": content_hash,
        "resource_filters": req.resource_filters or {
            "documents_html": True,
            "api_xhr": True,
            "images": False,
            "fonts": False,
            "stylesheets": False,
            "media": False
        },
        "excluded_domains": req.excluded_domains or [],
        "selected_entry_ids": req.selected_entry_ids,
        "filter_assets": req.filter_assets,
        "groups": req.groups or [],
        "correlations": req.correlations or [],
        "generated_at": datetime.now(timezone.utc).isoformat()
    }

    # 6. Skript in PostgreSQL anlegen oder aktualisieren
    if existing_script:
        updated_script = s_repo.update_script(
            script_id=existing_script.id,
            project_id=project_id,
            content=generated_code,
            script_options_json={
                **(existing_script.script_options_json or {}),
                "har_recipe": recipe_data
            }
        )
        result_script = updated_script
    else:
        created_script = s_repo.create_script(
            project_id=project_id,
            name=target_name,
            content=generated_code,
            folder_id=target_folder_id,
            script_options_json={"har_recipe": recipe_data}
        )
        result_script = created_script

    # 7. Im Git-Workspace sichern
    if local_path:
        subfolder = s_repo.get_folder_disk_path(target_folder_id, project_id) if target_folder_id else None
        target_stem = Path(target_name).stem

        # a) Rezept auf Platte speichern
        GitWorkspaceService.save_script_file(
            local_disk_path=local_path,
            script_name=f"{target_stem}.har.recipe.json",
            content=json.dumps(recipe_data, indent=2),
            subfolder=subfolder,
            commit_msg=f"Save HAR recipe: {target_stem}.har.recipe.json"
        )

        # b) Generiertes Skript speichern
        GitWorkspaceService.save_script_file(
            local_disk_path=local_path,
            script_name=target_name,
            content=generated_code,
            subfolder=subfolder,
            commit_msg=f"Generate {req.target_engine} script: {target_name}"
        )

    return {
        "conflict": False,
        "script": ScriptResponse.model_validate(result_script).model_dump()
    }


@router.get("/catalog")
def get_har_catalog(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Liefert einen Katalog aller auf dem Server vorhandenen HAR-Aufnahmen
    inklusive Dateigröße, SHA-256 Hash, Referenzzähler und Status im aktuellen Projekt.
    """
    p_repo = ProjectRepository(db)
    current_proj = p_repo.get_by_id(project_id, current_user.id)
    if not current_proj:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    all_projects = p_repo.list_by_owner(current_user.id)
    all_db_scripts = db.query(ProjectScript).all()

    # Aktuelle Skripte/Aufnahmen dieses Projekts
    curr_script_names = {s.name.lower() for s in all_db_scripts if s.project_id == project_id}
    curr_script_hashes = {
        (s.script_options_json or {}).get("sha256_hash")
        for s in all_db_scripts
        if s.project_id == project_id and (s.script_options_json or {}).get("sha256_hash")
    }

    # Reference Counting Map
    ref_count_by_name: Dict[str, int] = {}
    ref_count_by_hash: Dict[str, int] = {}
    for s in all_db_scripts:
        opts = s.script_options_json or {}
        rec = opts.get("har_recipe") if isinstance(opts.get("har_recipe"), dict) else {}
        h = opts.get("sha256_hash")
        if h:
            ref_count_by_hash[h] = ref_count_by_hash.get(h, 0) + 1
        if s.name.lower().endswith(".har"):
            ref_count_by_name[s.name.lower()] = ref_count_by_name.get(s.name.lower(), 0) + 1
        src_file = rec.get("source_har_file")
        if src_file:
            ref_count_by_name[src_file.lower()] = ref_count_by_name.get(src_file.lower(), 0) + 1
        src_hash = rec.get("source_har_hash") or rec.get("generated_content_hash")
        if src_hash:
            ref_count_by_hash[src_hash] = ref_count_by_hash.get(src_hash, 0) + 1

    found_items = []
    seen_hashes = set()
    seen_names = set()

    search_roots = []
    base_ws = Path(os.path.expanduser("~/.luprunner/workspaces"))
    if base_ws.exists():
        search_roots.append(base_ws)
    for p in all_projects:
        cfg = p.config_json or {}
        if cfg.get("local_disk_path"):
            dp = Path(os.path.expanduser(cfg["local_disk_path"]))
            if dp.exists() and dp not in search_roots:
                search_roots.append(dp)

    for root in search_roots:
        for har_file in root.rglob("*.har"):
            if har_file.name.endswith(".original.har"):
                continue
            if not har_file.is_file():
                continue

            stat = har_file.stat()
            size = stat.st_size
            mtime = datetime.fromtimestamp(stat.st_mtime, timezone.utc).isoformat()

            # Hash & Sprechenden Anzeigenamen ermitteln (über DB Cache oder file read)
            file_hash = None
            resolved_display_name = None
            for s in all_db_scripts:
                if s.name.lower() == har_file.name.lower():
                    s_opts = s.script_options_json or {}
                    if not file_hash:
                        file_hash = s_opts.get("sha256_hash")
                    if not resolved_display_name and s_opts.get("display_name"):
                        resolved_display_name = s_opts.get("display_name")
                    if file_hash and resolved_display_name:
                        break
            if not file_hash:
                try:
                    file_hash = hashlib.sha256(har_file.read_bytes()).hexdigest()
                except Exception:
                    file_hash = f"err_{stat.st_size}_{stat.st_mtime}"

            if file_hash in seen_hashes and har_file.name in seen_names:
                continue
            seen_hashes.add(file_hash)
            seen_names.add(har_file.name)

            ref_count = max(
                ref_count_by_hash.get(file_hash, 0),
                ref_count_by_name.get(har_file.name.lower(), 0)
            )

            is_linked = (
                har_file.name.lower() in curr_script_names or
                file_hash in curr_script_hashes
            )

            if size > 1024 * 1024:
                size_str = f"{size / (1024 * 1024):.1f} MB"
            elif size > 1024:
                size_str = f"{size / 1024:.0f} KB"
            else:
                size_str = f"{size} B"

            source_proj = "Server"
            for p in all_projects:
                p_path = (p.config_json or {}).get("local_disk_path")
                if p_path and str(har_file).startswith(p_path):
                    source_proj = p.name
                    break

            found_items.append({
                "file_name": har_file.name,
                "display_name": resolved_display_name or har_file.stem,
                "sha256_hash": file_hash,
                "file_size_bytes": size,
                "size_formatted": size_str,
                "source_disk_path": str(har_file),
                "source_project": source_proj,
                "modified_at": mtime,
                "ref_count": ref_count,
                "is_linked_in_current_project": is_linked
            })

    found_items.sort(key=lambda x: x["modified_at"], reverse=True)
    return found_items


@router.post("/catalog/link", response_model=ScriptResponse, status_code=status.HTTP_201_CREATED)
def link_har_from_catalog(
    project_id: uuid.UUID,
    req: HarCatalogLinkRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Verknüpft eine existierende Server-Aufnahme per Referenz in das aktuelle Projekt,
    ohne Daten redundant im Netzwerk oder in Postgres-Blobs zu übertragen.
    """
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    s_repo = ScriptRepository(db)
    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    if not local_path:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Projekt hat keinen lokalen Festplattenpfad.")

    p_dir = Path(os.path.expanduser(local_path))
    rec_dir = p_dir / "recordings"
    rec_dir.mkdir(parents=True, exist_ok=True)

    # 1. Quell-Datei auf Server finden
    src_path = None
    if req.source_disk_path and Path(req.source_disk_path).exists():
        src_path = Path(req.source_disk_path)
    else:
        base_ws = Path(os.path.expanduser("~/.luprunner/workspaces"))
        for cand in base_ws.rglob(req.file_name):
            if cand.is_file():
                src_path = cand
                break

    if not src_path or not src_path.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Aufnahme '{req.file_name}' auf dem Server nicht gefunden.")

    # 2. In das Zielprojekt verknüpfen / kopieren
    target_har = rec_dir / req.file_name
    if not target_har.exists():
        try:
            try:
                os.link(src_path, target_har)
            except Exception:
                shutil.copy2(src_path, target_har)
        except Exception as e:
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Kopieren fehlgeschlagen: {e}")

    # Begleit-Events mitnehmen, falls vorhanden
    src_events = src_path.parent / f"{src_path.stem}.events.json"
    if src_events.exists():
        target_events = rec_dir / f"{src_path.stem}.events.json"
        if not target_events.exists():
            try:
                shutil.copy2(src_events, target_events)
            except Exception:
                pass

    # 3. Recordings-Ordner in DB finden oder anlegen
    all_folders = s_repo.list_folders(project_id)
    rec_folder = next((f for f in all_folders if f.name.lower() == "recordings"), None)
    if not rec_folder:
        rec_folder = s_repo.create_folder(project_id, "recordings", None)

    # 4. Prüfen ob Script schon in DB existiert
    existing = db.query(ProjectScript).filter(
        ProjectScript.project_id == project_id,
        ProjectScript.name == req.file_name
    ).first()

    stat = target_har.stat()
    file_hash = req.sha256_hash
    if not file_hash:
        try:
            file_hash = hashlib.sha256(target_har.read_bytes()).hexdigest()
        except Exception:
            file_hash = ""

    source_display_name = None
    for s in db.query(ProjectScript).filter(ProjectScript.name == req.file_name).all():
        s_disp = (s.script_options_json or {}).get("display_name")
        if s_disp and s_disp != target_har.stem:
            source_display_name = s_disp
            break

    opts = {
        "display_name": source_display_name or target_har.stem,
        "sha256_hash": file_hash,
        "file_size_bytes": stat.st_size,
        "imported_from": "server_catalog"
    }

    if existing:
        existing.folder_id = rec_folder.id
        existing.content = ""
        existing.raw_har_content = None
        existing.script_options_json = {**(existing.script_options_json or {}), **opts}
        db.commit()
        db.refresh(existing)
        script = existing
    else:
        script = s_repo.create_script(
            project_id=project_id,
            name=req.file_name,
            content="",
            folder_id=rec_folder.id,
            script_options_json=opts,
            raw_har_content=None
        )

    # 5. Git Sync im Projekt
    try:
        subprocess.run(["git", "add", "-A"], cwd=str(p_dir), check=False, capture_output=True)
        subprocess.run(["git", "commit", "-m", f"Link server recording: {req.file_name}"], cwd=str(p_dir), check=False, capture_output=True)
    except Exception:
        pass

    resp = ScriptResponse.model_validate(script)
    resp.companion_files = [{"name": req.file_name, "type": "har", "source": "disk"}]
    return resp

