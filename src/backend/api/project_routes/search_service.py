"""Cross-domain project search service covering scripts, test data, scenarios, and SLAs/backlog."""

import fnmatch
import json
import logging
import os
import re
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import List, Optional, Pattern, Sequence, Tuple

from fastapi import HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.backend.db.models import (
    DataPool,
    DatabaseConnection,
    LoadtestScenario,
    Project,
    SlaClass,
    TestCriterion,
)
from src.backend.db.repositories.script_repo import ScriptRepository
from src.backend.services.har_service import ENTRIES_DIR_SUFFIX
from src.backend.services.testdata_service import _mask_connection_url

logger = logging.getLogger("lup.project_router")

_DEFAULT_EXCLUDES = ["*.pyc", ".git*", "node_modules*", "__pycache__*", ".venv*", "*.sqlite*", ".ds_store"]
_SCOPE_KEYWORDS = {
    "skripte", "skript", "scripts", "script",
    "testdaten", "testdata", "datapools", "pools",
    "lasttest", "lasttests", "scenarios", "szenarien", "scenario",
    "sla", "slas", "backlog", "anforderungen",
}
_SKIP_DISK_DIRS = ("node_modules", ".git", "__pycache__", ".venv")
_MAX_DISK_FILE_BYTES = 2 * 1024 * 1024
_MAX_REGEX_QUERY_LEN = 256
_URL_METADATA_KEYS = frozenset({"connection_url", "db_connection_url"})


class SearchMatchItem(BaseModel):
    line_number: int
    column: int
    match_length: int
    line_content: str
    match_start: int
    match_end: int
    field_name: Optional[str] = "code"


class SearchFileResult(BaseModel):
    script_id: Optional[str] = None
    entity_id: Optional[str] = None
    entity_type: str = "script"  # 'script', 'testdata', 'scenario', 'sla', 'backlog'
    file_name: str
    folder_path: str
    relative_path: str
    match_count: int
    matches: List[SearchMatchItem]


class ProjectSearchRequest(BaseModel):
    query: str
    is_regex: bool = False
    case_sensitive: bool = False
    whole_word: bool = False
    include_pattern: Optional[str] = None
    exclude_pattern: Optional[str] = None
    scope_scripts: bool = True
    scope_testdata: bool = True
    scope_scenarios: bool = True
    scope_sla: bool = True
    max_results: int = 1000


class ProjectSearchResponse(BaseModel):
    query: str
    total_matches: int
    file_count: int
    duration_ms: float
    results: List[SearchFileResult]


@dataclass
class _SearchFilters:
    scope_scripts: bool
    scope_testdata: bool
    scope_scenarios: bool
    scope_sla: bool
    file_include_patterns: List[str]
    file_exclude_patterns: List[str]


@dataclass
class _SearchState:
    max_results: int
    total_matches: int = 0
    results: List[SearchFileResult] = field(default_factory=list)

    @property
    def remaining(self) -> int:
        return max(0, self.max_results - self.total_matches)


def _compile_search_regex(req: ProjectSearchRequest, query: str) -> Pattern[str]:
    """Compile the user query into a regex respecting whole-word, length, and case guards."""
    if req.is_regex and len(query) > _MAX_REGEX_QUERY_LEN:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Regulärer Ausdruck überschreitet die maximale Länge von {_MAX_REGEX_QUERY_LEN} Zeichen.",
        )
    try:
        if req.is_regex:
            raw_pattern = rf"\b(?:{query})\b" if req.whole_word else query
        else:
            escaped = re.escape(query)
            raw_pattern = rf"\b{escaped}\b" if req.whole_word else escaped
        flags = 0 if req.case_sensitive else re.IGNORECASE
        return re.compile(raw_pattern, flags)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Ungültiger regulärer Ausdruck: {str(exc)}",
        )


def _resolve_search_filters(req: ProjectSearchRequest) -> _SearchFilters:
    """Parse include/exclude glob patterns and scope override keywords."""
    include_patterns = [p.strip().lower() for p in (req.include_pattern or "").split(",") if p.strip()]
    exclude_patterns = [p.strip().lower() for p in (req.exclude_pattern or "").split(",") if p.strip()]
    exclude_patterns.extend(_DEFAULT_EXCLUDES)

    scope_scripts = req.scope_scripts and not any(k in exclude_patterns for k in ("skripte", "skript", "scripts", "script"))
    scope_testdata = req.scope_testdata and not any(k in exclude_patterns for k in ("testdaten", "testdata", "datapools", "pools"))
    scope_scenarios = req.scope_scenarios and not any(k in exclude_patterns for k in ("lasttest", "lasttests", "scenarios", "szenarien", "scenario"))
    scope_sla = req.scope_sla and not any(k in exclude_patterns for k in ("sla", "slas", "backlog", "anforderungen"))

    scope_include_keys = ("skripte", "scripts", "testdaten", "testdata", "lasttest", "scenarios", "sla", "backlog")
    if any(k in include_patterns for k in scope_include_keys):
        if not any(k in include_patterns for k in ("skripte", "scripts")):
            scope_scripts = False
        if not any(k in include_patterns for k in ("testdaten", "testdata")):
            scope_testdata = False
        if not any(k in include_patterns for k in ("lasttest", "scenarios", "szenarien")):
            scope_scenarios = False
        if not any(k in include_patterns for k in ("sla", "backlog")):
            scope_sla = False

    return _SearchFilters(
        scope_scripts=scope_scripts,
        scope_testdata=scope_testdata,
        scope_scenarios=scope_scenarios,
        scope_sla=scope_sla,
        file_include_patterns=[p for p in include_patterns if p not in _SCOPE_KEYWORDS],
        file_exclude_patterns=[p for p in exclude_patterns if p not in _SCOPE_KEYWORDS],
    )


def _matches_glob(path_str: str, globs: Sequence[str]) -> bool:
    """Return True if a normalized path or basename matches any glob pattern."""
    norm = path_str.replace("\\", "/").lower()
    name = os.path.basename(norm).lower()
    return any(
        fnmatch.fnmatch(norm, g) or fnmatch.fnmatch(name, g) or fnmatch.fnmatch(f"*/{name}", g)
        for g in globs
    )


def _is_file_eligible(filename: str, rel_path: str, filters: _SearchFilters) -> bool:
    """Return True if a file passes exclude and optional include glob filters."""
    if _matches_glob(rel_path, filters.file_exclude_patterns) or _matches_glob(filename, filters.file_exclude_patterns):
        return False
    if filters.file_include_patterns:
        return _matches_glob(rel_path, filters.file_include_patterns) or _matches_glob(filename, filters.file_include_patterns)
    return True


def _collect_code_matches(content: str, compiled_re: Pattern[str], state: _SearchState) -> List[SearchMatchItem]:
    """Scan multi-line script/file content and collect matches up to the remaining budget."""
    matches: List[SearchMatchItem] = []
    for line_idx, line in enumerate(content.splitlines(), start=1):
        if state.remaining <= 0:
            break
        for match in compiled_re.finditer(line):
            matches.append(SearchMatchItem(
                line_number=line_idx, column=match.start() + 1, match_length=match.end() - match.start(),
                line_content=line[:250], match_start=match.start(), match_end=match.end(), field_name="code",
            ))
            state.total_matches += 1
            if state.remaining <= 0:
                break
    return matches


def _collect_field_matches(
    fields: Sequence[Tuple[str, str]],
    compiled_re: Pattern[str],
    state: _SearchState,
) -> List[SearchMatchItem]:
    """Scan labeled entity fields and return formatted matches up to the remaining budget."""
    matches: List[SearchMatchItem] = []
    for field_title, val_str in fields:
        if not val_str or state.remaining <= 0:
            continue
        prefix_offset = len(field_title) + 3
        for line_idx, line in enumerate(val_str.splitlines(), start=1):
            for match in compiled_re.finditer(line):
                matches.append(SearchMatchItem(
                    line_number=line_idx, column=match.start() + 1, match_length=match.end() - match.start(),
                    line_content=f"[{field_title}] {line[:220]}",
                    match_start=match.start() + prefix_offset, match_end=match.end() + prefix_offset,
                    field_name=field_title,
                ))
                state.total_matches += 1
                if state.remaining <= 0:
                    break
            if state.remaining <= 0:
                break
    return matches


def _append_entity_result(
    state: _SearchState,
    matches: List[SearchMatchItem],
    entity_id: Optional[str],
    entity_type: str,
    file_name: str,
    folder_path: str,
    relative_path: str,
    script_id: Optional[str] = None,
) -> None:
    """Append a SearchFileResult when matches are non-empty."""
    if not matches:
        return
    state.results.append(SearchFileResult(
        script_id=script_id, entity_id=entity_id, entity_type=entity_type,
        file_name=file_name, folder_path=folder_path, relative_path=relative_path,
        match_count=len(matches), matches=matches,
    ))


def _search_scripts_scope(
    db: Session,
    project,
    project_id: uuid.UUID,
    compiled_re: Pattern[str],
    filters: _SearchFilters,
    state: _SearchState,
) -> None:
    """Scope 1: search database scripts and unindexed local workspace files."""
    scanned_filenames = set()
    for script in ScriptRepository(db).list_scripts(project_id):
        folder_name = script.folder.name if getattr(script, "folder", None) else ""
        rel_path = f"{folder_name}/{script.name}" if folder_name else script.name
        if not _is_file_eligible(script.name, rel_path, filters):
            continue
        scanned_filenames.add(rel_path.lower())
        matches = _collect_code_matches(script.content or "", compiled_re, state)
        _append_entity_result(
            state=state,
            matches=matches,
            script_id=str(script.id),
            entity_id=str(script.id),
            entity_type="script",
            file_name=script.name,
            folder_path=f"/{folder_name}" if folder_name else "/",
            relative_path=rel_path,
        )

    local_path = (project.config_json or {}).get("local_path") if project else None
    if not local_path or state.remaining <= 0:
        return

    disk_path = Path(local_path).resolve()
    if not (disk_path.exists() and disk_path.is_dir()):
        return

    try:
        for root, dirs, files in os.walk(disk_path):
            dirs[:] = [
                d for d in dirs
                if not d.startswith(".") and d not in _SKIP_DISK_DIRS and not d.endswith(ENTRIES_DIR_SUFFIX)
            ]
            for fname in files:
                if state.remaining <= 0:
                    break
                full_f = Path(root) / fname
                try:
                    rel_p = str(full_f.relative_to(disk_path)).replace("\\", "/")
                except Exception:
                    rel_p = fname

                if rel_p.lower() in scanned_filenames or not _is_file_eligible(fname, rel_p, filters):
                    continue
                try:
                    if full_f.stat().st_size > _MAX_DISK_FILE_BYTES:
                        continue
                    file_text = full_f.read_text(encoding="utf-8", errors="ignore")
                except Exception:
                    continue

                disk_matches = _collect_code_matches(file_text, compiled_re, state)
                sub_dir = str(Path(rel_p).parent).replace("\\", "/")
                _append_entity_result(
                    state=state,
                    matches=disk_matches,
                    entity_id=None,
                    entity_type="script",
                    file_name=fname,
                    folder_path="/" if sub_dir == "." else f"/{sub_dir}",
                    relative_path=rel_p,
                )
    except Exception as exc:
        logger.warning("Fehler bei Festplatten-Suche: %s", exc)


def _mask_testdata_value(key: str, raw_value) -> str:
    """Mask embedded credentials on URL-like metadata values before search indexing."""
    if raw_value is None:
        return ""
    text = str(raw_value)
    return _mask_connection_url(text) if key in _URL_METADATA_KEYS else text


def _search_testdata_scope(
    db: Session,
    project_id: uuid.UUID,
    compiled_re: Pattern[str],
    state: _SearchState,
) -> None:
    """Scope 2: search DataPools (columns, sanitized SQL/Redis metadata) and masked DB connections."""
    pools = db.query(DataPool).filter((DataPool.project_id == project_id) | (DataPool.project_id == None)).all()
    for pool in pools:
        if state.remaining <= 0:
            return
        fields = [
            ("Name", pool.name or ""),
            ("Beschreibung", pool.description or ""),
            ("Ziel-Skript", pool.target_script_name or ""),
            ("Format", pool.format or ""),
        ]
        for col in (pool.columns or []):
            fields.append((f"Spalte: {col.column_name}", f"{col.column_name} ({col.data_type}, Generator: {col.generator_type})"))
        if isinstance(pool.metadata_json, dict):
            for key, label in (
                ("query", "SQL Query"),
                ("connection_url", "DB Connection"),
                ("db_connection_url", "DB Connection"),
                ("redis_key", "Redis Key"),
            ):
                if key in pool.metadata_json:
                    fields.append((label, _mask_testdata_value(key, pool.metadata_json[key])))

        matches = _collect_field_matches(fields, compiled_re, state)
        _append_entity_result(
            state, matches, str(pool.id), "testdata",
            f"Pool: {pool.name}", "/Testdaten-Pools (Redis)", f"datapools/{pool.name}",
        )

    for conn in db.query(DatabaseConnection).all():
        if state.remaining <= 0:
            return
        fields = [
            ("DB-Name", conn.name or ""),
            ("Connect-String", _mask_connection_url(conn.connection_url)),
            ("DB-Typ", conn.db_type or ""),
            ("Beschreibung", conn.description or ""),
        ]
        matches = _collect_field_matches(fields, compiled_re, state)
        _append_entity_result(
            state, matches, str(conn.id), "testdata",
            f"Connect: {conn.name}", "/Testdaten (DB-Verbindungen)", f"datapools/connections/{conn.name}",
        )


def _search_scenarios_scope(
    db: Session,
    project_id: uuid.UUID,
    compiled_re: Pattern[str],
    state: _SearchState,
) -> None:
    """Scope 3: search load-test scenarios, workload targets, script weights, and stages."""
    scenarios = db.query(LoadtestScenario).filter(LoadtestScenario.project_id == project_id).all()
    for scen in scenarios:
        if state.remaining <= 0:
            return
        fields = [
            ("Szenario-Name", scen.name or ""),
            ("Beschreibung", scen.description or ""),
            ("Test-Typ", scen.test_type or ""),
            ("Workload", f"{scen.workload_type} (Ziel: {scen.target_vus} VUs / {scen.target_tps or 0} TPS, Dauer: {scen.duration_minutes}m)"),
        ]
        for s_dist in (scen.scripts_distribution_json or []):
            s_name = s_dist.get("script_name") or s_dist.get("script_id") or ""
            fields.append((f"Skript: {s_name}", f"{s_name} ({s_dist.get('engine', 'k6')}, {s_dist.get('weight', 0)}%)"))
        for idx, stage in enumerate(scen.stages_json or [], start=1):
            fields.append((f"Stage {idx}", f"Dauer: {stage.get('duration')}, Ziel: {stage.get('target')} VUs"))

        matches = _collect_field_matches(fields, compiled_re, state)
        _append_entity_result(
            state, matches, str(scen.id), "scenario",
            f"Szenario: {scen.name}", "/Lasttest-Controller (Szenarien)", f"scenarios/{scen.name}",
        )


def _search_sla_and_backlog_scope(
    db: Session,
    project,
    project_id: uuid.UUID,
    compiled_re: Pattern[str],
    state: _SearchState,
) -> None:
    """Scope 4: search SLA classes, global/project test criteria, and Kanban backlog tasks."""
    slas = db.query(SlaClass).filter((SlaClass.project_id == project_id) | (SlaClass.is_global == True)).all()
    for sla in slas:
        if state.remaining <= 0:
            return
        fields = [
            ("SLA-Name", sla.name or ""),
            ("Beschreibung", sla.description or ""),
            ("Metriken", json.dumps(sla.metrics_json or {})),
            ("Toleranz", json.dumps(sla.tolerance_json or {})),
        ]
        matches = _collect_field_matches(fields, compiled_re, state)
        _append_entity_result(
            state, matches, str(sla.id), "sla",
            f"SLA: {sla.name}", "/Backlog & SLAs (Qualitätsziele)", f"sla/{sla.name}",
        )

    criteria = db.query(TestCriterion).filter((TestCriterion.project_id == project_id) | (TestCriterion.is_global == True)).all()
    for crit in criteria:
        if state.remaining <= 0:
            return
        c_title = crit.name or "Kriterium"
        c_payload = crit.payload_json or {}
        c_zielwert = f"{c_payload.get('target_vus', '')} VUs / {c_payload.get('target_rps', '')} RPS, {c_payload.get('duration', '')}"
        fields = [("Testziel", c_title), ("Beschreibung", crit.description or ""), ("Zielwert", c_zielwert)]
        matches = _collect_field_matches(fields, compiled_re, state)
        _append_entity_result(
            state, matches, str(crit.id), "backlog",
            f"Ziel: {c_title}", "/Backlog (Testziele)", f"backlog/criteria/{c_title}",
        )

    if not (project and project.config_json):
        return
    for task in (project.config_json.get("tasks") or []):
        if state.remaining <= 0:
            return
        t_title = task.get("title") or "Aufgabe"
        fields = [("Task", t_title), ("Beschreibung", task.get("description") or ""), ("Status", task.get("status") or "")]
        matches = _collect_field_matches(fields, compiled_re, state)
        _append_entity_result(
            state, matches, str(task.get("id") or ""), "backlog",
            f"Task: {t_title}", "/Backlog (Kanban)", f"backlog/tasks/{t_title}",
        )


def execute_project_search(
    db: Session,
    project_id: uuid.UUID,
    req: ProjectSearchRequest,
    project: Optional[Project] = None,
) -> ProjectSearchResponse:
    """Execute a scoped VS Code-style search across scripts, test data, scenarios, and SLAs."""
    start_t = time.perf_counter()
    query = (req.query or "").strip()
    if not query:
        return ProjectSearchResponse(query="", total_matches=0, file_count=0, duration_ms=0.0, results=[])

    compiled_re = _compile_search_regex(req, query)
    filters = _resolve_search_filters(req)
    state = _SearchState(max_results=req.max_results)

    if project is None:
        project = db.query(Project).filter(Project.id == project_id, Project.deleted_at.is_(None)).first()

    if filters.scope_scripts:
        _search_scripts_scope(db, project, project_id, compiled_re, filters, state)
    if filters.scope_testdata and state.remaining > 0:
        _search_testdata_scope(db, project_id, compiled_re, state)
    if filters.scope_scenarios and state.remaining > 0:
        _search_scenarios_scope(db, project_id, compiled_re, state)
    if filters.scope_sla and state.remaining > 0:
        _search_sla_and_backlog_scope(db, project, project_id, compiled_re, state)

    elapsed_ms = round((time.perf_counter() - start_t) * 1000, 2)
    return ProjectSearchResponse(
        query=query,
        total_matches=state.total_matches,
        file_count=len(state.results),
        duration_ms=elapsed_ms,
        results=state.results,
    )
