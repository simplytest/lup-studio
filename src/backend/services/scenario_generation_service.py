import json
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

from sqlalchemy.orm import Session

try:
    import yaml as _yaml
except ImportError:
    _yaml = None

from src.backend.db.models import (
    RequirementDocument,
    Project,
    PlanningTask,
    PlanningAssessment,
    LoadtestScenario,
    ProjectScript,
)
from src.backend.db.repositories.script_repo import ScriptRepository
from src.backend.models.planning_dto import (
    GenerationResultDTO,
    GeneratedScenarioDTO,
    GeneratedTaskDTO,
    ApplyResultDTO,
    AppliedResultDTO,
    AppliedScenarioDTO,
    AppliedTaskDTO,
)
from src.backend.services.git_workspace_service import GitWorkspaceService
from src.backend.services.llm_gateway import LlmGateway
from src.backend.services.requirements_ingest_service import RequirementsIngestService

# Kappung, damit der Prompt auch bei umfangreichen Dokumenten handhabbar bleibt.
_MAX_DOC_CHARS = 4000
_MAX_TOTAL_CHARS = 12000

# Von Ollama erzwungenes Antwortformat (strukturiertes JSON).
_JSON_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "scenarios": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "description": {"type": "string"},
                    "test_type": {"type": "string"},
                    "workload_type": {"type": "string"},
                    "criteria": {"type": "array", "items": {"type": "string"}},
                    "source_ref": {"type": "string"},
                },
                "required": ["name", "description"],
            },
        },
        "tasks": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "description": {"type": "string"},
                    "type": {"type": "string"},
                    "priority": {"type": "string"},
                    "status": {"type": "string"},
                    "source_ref": {"type": "string"},
                },
                "required": ["title"],
            },
        },
        "notes": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["scenarios", "tasks", "notes"],
}

# HTTP-Methoden, die aus einer OpenAPI-Definition als Flow-/Skript-Schritte übernommen werden.
_HTTP_METHODS = ("get", "post", "put", "patch", "delete", "head", "options")

# Maximal so viele API-Operationen wandern in ein generiertes Gerüst.
_MAX_OPERATIONS = 10

# Wenn keine OpenAPI-Definition vorhanden ist, wird ein mehrstufiges
# Platzhalter-Skelett erzeugt (Anzahl Schritte + Methoden-Muster).
_PLACEHOLDER_STEP_COUNT = 3
_PLACEHOLDER_METHODS = ["GET", "POST", "GET"]

# Keyword-Matching: So viele OpenAPI-Operationen werden pro Flow ausgewaehlt
# (sortiert nach Relevanz fuer den Szenario-Namen/-Beschreibung).
_MAX_OPS_PER_FLOW = 5


class ScenarioGenerationService:
    """Erzeugt Lastszenarien und Tasks aus Anforderungsdokumenten via LLM und uebernimmt sie."""

    @classmethod
    def generate(cls, db: Session, project: Project, user_id, req) -> GenerationResultDTO:
        mode = (req.mode or "standard").strip()

        docs: List[RequirementDocument] = (
            db.query(RequirementDocument)
            .filter(RequirementDocument.project_id == project.id)
            .order_by(RequirementDocument.created_at.asc())
            .all()
        )
        if not docs:
            raise ValueError("Es sind keine Anforderungsdokumente vorhanden. Bitte zuerst Dokumente hinterlegen.")

        # Antworten: aus dem Request, sonst aus der gespeicherten Einschaetzung.
        answers = dict(req.answers or {})
        if not answers:
            saved = (
                db.query(PlanningAssessment)
                .filter(PlanningAssessment.project_id == project.id)
                .first()
            )
            if saved and saved.answers:
                answers = dict(saved.answers or {})

        excerpts: List[str] = []
        for doc in docs:
            try:
                text = RequirementsIngestService.extract_text(db, doc)
            except Exception as e:
                text = f"[Text nicht extrahierbar: {e}]"
            text = (text or "").strip()
            if len(text) > _MAX_DOC_CHARS:
                text = text[:_MAX_DOC_CHARS] + " …[gekürzt]"
            excerpts.append(f"### Dokument: {doc.filename} (Typ: {doc.kind})\n{text}")

        combined = "\n\n".join(excerpts)
        if len(combined) > _MAX_TOTAL_CHARS:
            combined = combined[:_MAX_TOTAL_CHARS] + "\n…[Gesamtmaterial gekürzt]"

        prompt = cls._build_prompt(mode, combined, answers)

        try:
            raw = LlmGateway.complete(db, user_id, prompt, json_schema=_JSON_SCHEMA)
        except ValueError as exc:
            raise ValueError(f"LLM-Generierung fehlgeschlagen: {exc}") from exc

        data = cls._parse_json(raw)

        scenarios = [
            cls._coerce_scenario(index, item)
            for index, item in enumerate(data.get("scenarios") or [], start=1)
        ]
        tasks = [
            cls._coerce_task(index, item)
            for index, item in enumerate(data.get("tasks") or [], start=1)
        ]
        notes = [str(n) for n in (data.get("notes") or [])]

        # Fallback: Wenn das LLM keine Tasks geliefert hat, aber Szenarien,
        # leiten wir Basis-Tasks daraus ab (sonst bleibt der Backlog leer).
        if not tasks and scenarios:
            tasks = cls._derive_tasks_from_scenarios(scenarios)

        return GenerationResultDTO(mode=mode, scenarios=scenarios, tasks=tasks, notes=notes)

    @classmethod
    def apply(cls, db: Session, project: Project, user_id, req) -> ApplyResultDTO:
        # Keine LoadtestScenario-Entitäten mehr: jeder Vorschlag wird zu einem
        # Flow (flows/<slug>.flow.json) und einem Backlog-Task. Der Flow ist der
        # Einstiegspunkt – alles Weitere (Skripte, Runs) leitet der Nutzer daraus ab.
        created_tasks = 0
        created_files = 0
        created_flow_names = []
        created_backlog_tasks = []

        # Standardordner (u. a. flows/, scripts/) sicherstellen und die API-Operationen
        # aus einer hinterlegten OpenAPI/Swagger-Definition ableiten – daraus entstehen
        # die Datei-Skelette, damit die Flows im Explorer sichtbar und ausführbar sind.
        folder_map = GitWorkspaceService.ensure_standard_folders_in_db(db, project.id)
        openapi = cls._collect_openapi(db, project)
        used_slugs: set = set()

        for index, gen in enumerate(req.scenarios or []):
            name = (gen.name or "Flow").strip()
            description = (gen.description or "").strip()
            if gen.criteria:
                description = (description + "\n\nKriterien:\n- " + "\n- ".join(gen.criteria)).strip()

            slug = cls._unique_slug(name, used_slugs)

            # Physisches Gerüst: Flow-IR (flows/).
            flow_row = cls._create_scenario_flow(
                db, project, folder_map, slug, name, description, openapi
            )
            if flow_row:
                created_files += 1
                created_flow_names.append(flow_row.name)

            # Backlog-Eintrag, der auf den erzeugten Flow verweist.
            flow_ref = flow_row.name if flow_row else f"{slug}.flow.json"
            planning_task = PlanningTask(
                project_id=project.id,
                scenario_id=None,
                title=name,
                description=description,
                type="flow",
                priority="medium",
                status="validated",
                source_ref=gen.source_ref or flow_ref,
                order_index=index,
            )
            db.add(planning_task)
            db.flush()
            created_backlog_tasks.append({
                "id": str(planning_task.id),
                "title": planning_task.title,
                "description": planning_task.description,
                "type": planning_task.type,
                "priority": planning_task.priority,
                "status": "backlog",
                "source_ref": planning_task.source_ref,
                "script_ids": [],
                "script_names": [],
                "script_id": None,
                "script_name": None,
                "comments": [],
                "history": [{
                    "action": "Aus dem Planungs-Assistenten übernommen",
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                }],
            })
            created_tasks += 1

        for index, gen in enumerate(req.tasks or []):
            task = PlanningTask(
                project_id=project.id,
                title=(gen.title or "Task").strip(),
                description=gen.description,
                type=gen.type or "task",
                priority=gen.priority or "medium",
                # Übernehmen bedeutet: der Nutzer hat den Vorschlag akzeptiert.
                status="validated",
                source_ref=gen.source_ref,
                order_index=index,
            )
            db.add(task)
            db.flush()
            created_backlog_tasks.append({
                "id": str(task.id),
                "title": task.title,
                "description": task.description,
                "type": task.type,
                "priority": task.priority,
                "status": "backlog",
                "source_ref": task.source_ref,
                "script_ids": [],
                "script_names": [],
                "script_id": None,
                "script_name": None,
                "comments": [],
                "history": [{
                    "action": "Aus dem Planungs-Assistenten übernommen",
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                }],
            })
            created_tasks += 1

        if created_tasks or created_files:
            if created_backlog_tasks:
                config = dict(project.config_json or {})
                config["tasks"] = list(config.get("tasks") or []) + created_backlog_tasks
                project.config_json = config
            db.commit()

        return ApplyResultDTO(
            created_scenarios=0,
            created_tasks=created_tasks,
            created_files=created_files,
            created_flow_names=created_flow_names,
            backlog_tasks=created_backlog_tasks,
        )

    @classmethod
    def list_applied(cls, db: Session, project_id) -> AppliedResultDTO:
        """Liefert die bereits übernommenen Szenarien und Tasks eines Projekts."""
        rows: List[PlanningTask] = (
            db.query(PlanningTask)
            .filter(PlanningTask.project_id == project_id)
            .order_by(PlanningTask.order_index.asc(), PlanningTask.created_at.asc())
            .all()
        )

        scenarios: List[AppliedScenarioDTO] = []
        tasks: List[AppliedTaskDTO] = []

        for row in rows:
            scenario: Optional[LoadtestScenario] = None
            if row.scenario_id:
                scenario = (
                    db.query(LoadtestScenario)
                    .filter(LoadtestScenario.id == row.scenario_id)
                    .first()
                )
            if scenario:
                scenarios.append(AppliedScenarioDTO(
                    id=scenario.id,
                    name=scenario.name,
                    description=scenario.description,
                    test_type=scenario.test_type,
                    workload_type=scenario.workload_type,
                    created_at=scenario.created_at,
                ))
            else:
                tasks.append(AppliedTaskDTO(
                    id=row.id,
                    title=row.title,
                    description=row.description,
                    type=row.type,
                    priority=row.priority,
                    status=row.status,
                    created_at=row.created_at,
                ))

        return AppliedResultDTO(scenarios=scenarios, tasks=tasks)

    # --- Task-Verwaltung (Verwerfen / Bearbeiten / Revalidieren) ---------

    @classmethod
    def _get_owned_task(cls, db: Session, project_id, task_id) -> Optional[PlanningTask]:
        return (
            db.query(PlanningTask)
            .filter(
                PlanningTask.id == task_id,
                PlanningTask.project_id == project_id,
            )
            .first()
        )

    @classmethod
    def delete_task(cls, db: Session, project_id, task_id) -> bool:
        """Verwirft (löscht) einen übernommenen Task.

        Die zugehörige Flow-Datei wird absichtlich nicht gelöscht – der Nutzer
        entscheidet selbst, ob er sie im Flow Studio/Workbench entfernt.
        """
        task = cls._get_owned_task(db, project_id, task_id)
        if not task:
            return False
        db.delete(task)
        db.commit()
        return True

    @classmethod
    def delete_all_tasks(cls, db: Session, project_id) -> int:
        """Verwirft alle übernommenen Tasks eines Projekts."""
        count = (
            db.query(PlanningTask)
            .filter(PlanningTask.project_id == project_id)
            .delete(synchronize_session=False)
        )
        db.commit()
        return count

    @classmethod
    def update_task(cls, db: Session, project_id, task_id, data: Dict[str, Any]) -> Optional[AppliedTaskDTO]:
        """Aktualisiert einen Task (Titel, Beschreibung, Typ, Priorität, Status)."""
        task = cls._get_owned_task(db, project_id, task_id)
        if not task:
            return None

        if "title" in data and data["title"] is not None:
            task.title = str(data["title"]).strip() or task.title
        if "description" in data:
            task.description = data["description"]
        if "type" in data and data["type"]:
            task.type = str(data["type"])
        if "priority" in data and data["priority"]:
            task.priority = str(data["priority"])
        if "status" in data and data["status"]:
            task.status = str(data["status"])

        db.commit()
        db.refresh(task)
        return AppliedTaskDTO(
            id=task.id,
            title=task.title,
            description=task.description,
            type=task.type,
            priority=task.priority,
            status=task.status,
            created_at=task.created_at,
        )

    # --- Datei-Skelette ---------------------------------------------------

    @classmethod
    def _create_scenario_flow(cls, db, project, folder_map, slug, name, description, openapi):
        """Legt je Szenario einen Flow (flows/<slug>.flow.json) als Datei-Gerüst an."""
        base_url = openapi.get("base_url")
        operations = openapi.get("operations") or []

        flow_content = json.dumps(
            cls._build_flow_ir(
                name,
                description,
                base_url,
                operations,
                openapi.get("security_schemes") or {},
            ),
            indent=2, ensure_ascii=False,
        )
        return cls._write_workspace_file(
            db, project, folder_map.get("flows"),
            file_name=f"{slug}.flow.json",
            content=flow_content,
            subfolder="flows",
            script_options={
                "display_name": name,
                "description": description,
                "file_type": "flow",
                "origin": "planning",
            },
            overwrite=True,
        )

    @classmethod
    def _write_workspace_file(cls, db, project, folder, file_name, content, subfolder, script_options, overwrite=False):
        """Legt eine Datei als DB-Entität (ProjectScript) an und schreibt sie auf die Festplatte.

        Der Explorer liest seinen Baum aus der DB, daher genügt die DB-Zeile für die
        Sichtbarkeit; die Datei auf der Platte hält Git als Quelle der Wahrheit synchron.

        Wenn `overwrite=True` ist, wird eine bereits existierende Datei mit gleichem
        Namen aktualisiert (Inhalt + Metadaten). Dies ist bei der Planungs-Generierung
        gewünscht, damit neuere Vorschläge ältere Skelette ersetzen.
        """
        folder_id = getattr(folder, "id", None)
        s_repo = ScriptRepository(db)

        existing = (
            db.query(ProjectScript)
            .filter(
                ProjectScript.project_id == project.id,
                ProjectScript.folder_id == folder_id,
                ProjectScript.name == file_name,
            )
            .first()
        )
        if existing:
            if not overwrite:
                return existing
            # Bestehende Datei aktualisieren (Inhalt + script_options).
            try:
                existing.content = content
                if script_options:
                    opts = existing.script_options_json or {}
                    opts.update(script_options)
                    existing.script_options_json = opts
                db.commit()
                db.refresh(existing)
            except Exception as exc:
                print(f"[ScenarioGenerationService] Datei '{file_name}' konnte nicht aktualisiert werden: {exc}")
                return existing
            script = existing
        else:
            try:
                script = s_repo.create_script(
                    project_id=project.id,
                    name=file_name,
                    content=content,
                    folder_id=folder_id,
                    script_options_json=script_options,
                )
            except Exception as exc:
                print(f"[ScenarioGenerationService] Datei '{file_name}' konnte nicht angelegt werden: {exc}")
                return None

        local_path = (project.config_json or {}).get("local_disk_path")
        if local_path:
            try:
                GitWorkspaceService.save_script_file(
                    local_disk_path=local_path,
                    script_name=file_name,
                    content=content,
                    subfolder=subfolder,
                    auto_commit=False,
                )
            except Exception as exc:
                print(f"[ScenarioGenerationService] Datei '{file_name}' konnte nicht auf Platte geschrieben werden: {exc}")
        return script

    @classmethod
    def _collect_openapi(cls, db, project) -> Dict[str, Any]:
        """Liest die erste OpenAPI/Swagger-Definition: Basis-URL und HTTP-Operationen."""
        docs = (
            db.query(RequirementDocument)
            .filter(RequirementDocument.project_id == project.id)
            .order_by(RequirementDocument.created_at.asc())
            .all()
        )
        for doc in docs:
            kind = (doc.kind or "").lower()
            fname = (doc.filename or "").lower()
            if kind != "openapi" and "swagger" not in fname and "openapi" not in fname:
                continue
            spec_text = RequirementsIngestService.extract_text(db, doc)
            spec = None
            # JSON zuerst, dann YAML (falls PyYAML verfuegbar).
            try:
                spec = json.loads(spec_text)
            except Exception:
                if _yaml is not None:
                    try:
                        spec = _yaml.safe_load(spec_text)
                    except Exception:
                        spec = None
            if not spec:
                continue
            if not isinstance(spec, dict) or not isinstance(spec.get("paths"), dict):
                continue

            base_url = None
            servers = spec.get("servers")
            if isinstance(servers, list) and servers:
                server_urls = [
                    server.get("url")
                    for server in servers
                    if isinstance(server, dict) and isinstance(server.get("url"), str) and server["url"].strip()
                ]
                base_url = cls._preferred_openapi_server(server_urls)
            elif spec.get("host"):
                scheme = (spec.get("schemes") or ["https"])[0]
                base_url = f"{scheme}://{spec['host']}{spec.get('basePath') or ''}"

            components = spec.get("components") or {}
            security_schemes = (
                components.get("securitySchemes")
                or spec.get("securityDefinitions")
                or {}
            )
            global_security = spec.get("security") or []
            operations: List[Dict[str, Any]] = []
            for path, methods in spec["paths"].items():
                if not isinstance(methods, dict):
                    continue
                path_parameters = methods.get("parameters")
                if not isinstance(path_parameters, list):
                    path_parameters = []
                for method, op in methods.items():
                    if method.lower() not in _HTTP_METHODS:
                        continue
                    op = op if isinstance(op, dict) else {}
                    parameters = []
                    operation_parameters = op.get("parameters")
                    if not isinstance(operation_parameters, list):
                        operation_parameters = []
                    for parameter in [*path_parameters, *operation_parameters]:
                        if not isinstance(parameter, dict):
                            continue
                        schema = parameter.get("schema") or {}
                        example = parameter.get(
                            "example",
                            schema.get("example", schema.get("default")),
                        )
                        if example is None and schema.get("enum"):
                            example = schema["enum"][0]
                        parameters.append({
                            "name": parameter.get("name"),
                            "in": parameter.get("in"),
                            "example": example,
                            "required": bool(parameter.get("required")),
                        })
                    request_body = cls._openapi_request_body_example(
                        op.get("requestBody"), spec
                    )
                    operations.append({
                        "method": method.upper(),
                        "path": path,
                        "summary": op.get("summary") or op.get("operationId") or f"{method.upper()} {path}",
                        "operation_id": op.get("operationId") or "",
                        "description": op.get("description") or "",
                        "tags": op.get("tags") or [],
                        "parameters": parameters,
                        "request_body": request_body,
                        "security": op.get("security", global_security) or [],
                        "response_token_path": cls._openapi_response_token_path(
                            op.get("responses") or {},
                            spec,
                        ),
                    })
            return {
                "base_url": base_url,
                "operations": operations,
                "security_schemes": security_schemes,
            }
        return {"base_url": None, "operations": []}

    @classmethod
    def _openapi_request_body_example(
        cls, request_body: Any, spec: Optional[Dict[str, Any]] = None
    ) -> Optional[Dict[str, Any]]:
        """Returns a JSON example suitable for a generated HTTP request node."""
        if not isinstance(request_body, dict):
            return None
        if isinstance(request_body.get("$ref"), str):
            request_body = cls._resolve_openapi_ref(request_body["$ref"], spec)
            if not isinstance(request_body, dict):
                return None
        content = request_body.get("content") or {}
        if not isinstance(content, dict):
            return None
        for content_type, media in content.items():
            if "json" not in str(content_type).lower() or not isinstance(media, dict):
                continue
            example = media.get("example")
            if example is None:
                examples = media.get("examples") or {}
                if isinstance(examples, dict):
                    for example_entry in examples.values():
                        if isinstance(example_entry, dict) and "value" in example_entry:
                            example = example_entry["value"]
                            break
            if example is not None:
                return {
                    "type": "json",
                    "content": json.dumps(example, ensure_ascii=False),
                }
            schema = media.get("schema") or {}
            if isinstance(schema, dict) and isinstance(schema.get("$ref"), str):
                schema = cls._resolve_openapi_ref(schema["$ref"], spec) or {}
            if isinstance(schema, dict):
                example = schema.get("example", schema.get("default"))
                if example is not None:
                    return {
                        "type": "json",
                        "content": json.dumps(example, ensure_ascii=False),
                    }
                required_body = cls._required_schema_example(schema, spec)
                if required_body is not None:
                    return {
                        "type": "json",
                        "content": json.dumps(required_body, ensure_ascii=False),
                    }
        return None

    @classmethod
    def _required_schema_example(
        cls,
        schema: Any,
        spec: Optional[Dict[str, Any]],
        seen_refs: Optional[set] = None,
    ) -> Any:
        """Builds editable defaults for required body fields when Swagger has no full example."""
        if not isinstance(schema, dict):
            return None
        seen_refs = seen_refs or set()
        ref = schema.get("$ref")
        if isinstance(ref, str) and ref not in seen_refs:
            resolved = cls._resolve_openapi_ref(ref, spec)
            if isinstance(resolved, dict):
                return cls._required_schema_example(
                    resolved, spec, seen_refs | {ref}
                )

        for key in ("example", "default"):
            if key in schema:
                return schema[key]
        enum_values = schema.get("enum")
        if isinstance(enum_values, list) and enum_values:
            return enum_values[0]

        properties = schema.get("properties")
        if isinstance(properties, dict):
            required = schema.get("required") or []
            if not isinstance(required, list):
                required = []
            values = {}
            for key in required:
                property_schema = properties.get(key)
                if not isinstance(property_schema, dict):
                    continue
                value = cls._required_schema_example(
                    property_schema, spec, seen_refs
                )
                if value is None:
                    value = cls._empty_value_for_schema(property_schema)
                values[key] = value
            return values if values else None
        return None

    @staticmethod
    def _empty_value_for_schema(schema: Dict[str, Any]) -> Any:
        schema_type = (schema.get("type") or "string").lower()
        if schema_type == "integer" or schema_type == "number":
            return 0
        if schema_type == "boolean":
            return False
        if schema_type == "array":
            return []
        if schema_type == "object":
            return {}
        return ""

    @classmethod
    def _openapi_response_token_path(
        cls, responses: Dict[str, Any], spec: Optional[Dict[str, Any]] = None
    ) -> Optional[str]:
        """Finds a token-like JSON property in a successful response schema/example."""
        token_fields = {
            "token", "accesstoken", "authtoken", "bearertoken", "jwt",
            "idtoken", "refreshtoken",
        }
        for status, response in sorted(
            responses.items(),
            key=lambda item: (not str(item[0]).startswith("2"), str(item[0])),
        ):
            if not str(status).startswith("2") or not isinstance(response, dict):
                continue
            content = response.get("content") or {}
            if not isinstance(content, dict):
                content = {}
            for media in content.values():
                if not isinstance(media, dict):
                    continue
                schema_path = cls._find_token_path_in_schema(
                    media.get("schema") or {}, token_fields, spec=spec
                )
                if schema_path:
                    return schema_path
                example = media.get("example")
                if example is None:
                    examples = media.get("examples") or {}
                    if isinstance(examples, dict):
                        example = next(
                            (
                                entry.get("value")
                                for entry in examples.values()
                                if isinstance(entry, dict) and "value" in entry
                            ),
                            None,
                        )
                example_path = cls._find_token_path_in_value(example, token_fields)
                if example_path:
                    return example_path
            # Swagger 2.0 stores the response schema directly on the response.
            schema_path = cls._find_token_path_in_schema(
                response.get("schema") or {}, token_fields, spec=spec
            )
            if schema_path:
                return schema_path
        return None

    @classmethod
    def _find_token_path_in_schema(
        cls,
        schema: Any,
        token_fields: set,
        path: str = "$",
        spec: Optional[Dict[str, Any]] = None,
        seen_refs: Optional[set] = None,
    ) -> Optional[str]:
        if not isinstance(schema, dict):
            return None
        seen_refs = seen_refs or set()
        ref = schema.get("$ref")
        if isinstance(ref, str) and ref not in seen_refs:
            resolved = cls._resolve_openapi_ref(ref, spec)
            if resolved is not None:
                return cls._find_token_path_in_schema(
                    resolved, token_fields, path, spec, seen_refs | {ref}
                )
        properties = schema.get("properties") or {}
        if isinstance(properties, dict):
            for key, value in properties.items():
                normalized = re.sub(r"[^a-z]", "", str(key).lower())
                if normalized in token_fields:
                    return f"{path}.{key}"
            for key, value in properties.items():
                nested = cls._find_token_path_in_schema(
                    value, token_fields, f"{path}.{key}", spec, seen_refs
                )
                if nested:
                    return nested
        for composition_key in ("allOf", "oneOf", "anyOf"):
            members = schema.get(composition_key) or []
            if isinstance(members, list):
                for member in members:
                    nested = cls._find_token_path_in_schema(
                        member, token_fields, path, spec, seen_refs
                    )
                    if nested:
                        return nested
        items = schema.get("items")
        if isinstance(items, dict):
            return cls._find_token_path_in_schema(
                items, token_fields, f"{path}.0", spec, seen_refs
            )
        return None

    @staticmethod
    def _resolve_openapi_ref(ref: str, spec: Optional[Dict[str, Any]]) -> Any:
        """Resolve a local JSON Pointer reference; external references stay unsupported."""
        if not isinstance(spec, dict) or not ref.startswith("#/"):
            return None
        value: Any = spec
        for raw_part in ref[2:].split("/"):
            part = raw_part.replace("~1", "/").replace("~0", "~")
            if not isinstance(value, dict) or part not in value:
                return None
            value = value[part]
        return value

    @classmethod
    def _find_token_path_in_value(
        cls, value: Any, token_fields: set, path: str = "$"
    ) -> Optional[str]:
        if isinstance(value, dict):
            for key in value:
                normalized = re.sub(r"[^a-z]", "", str(key).lower())
                if normalized in token_fields:
                    return f"{path}.{key}"
            for key, child in value.items():
                nested = cls._find_token_path_in_value(child, token_fields, f"{path}.{key}")
                if nested:
                    return nested
        elif isinstance(value, list):
            for index, child in enumerate(value):
                nested = cls._find_token_path_in_value(child, token_fields, f"{path}.{index}")
                if nested:
                    return nested
        return None

    @staticmethod
    def _preferred_openapi_server(server_urls: List[str]) -> Optional[str]:
        """Use the first server unless it is loopback and Swagger provides a remote alternative."""
        if not server_urls:
            return None
        local_hosts = {"localhost", "127.0.0.1", "0.0.0.0", "::1"}
        first = server_urls[0]
        first_host = (urlparse(first).hostname or "").lower()
        if first_host in local_hosts:
            for candidate in server_urls[1:]:
                candidate_host = (urlparse(candidate).hostname or "").lower()
                if candidate_host and candidate_host not in local_hosts:
                    return candidate
        return first

    @classmethod
    def _select_operations_for_scenario(cls, name, description, operations) -> List[Dict[str, Any]]:
        """Waehlt die fuer ein Szenario relevanten OpenAPI-Operationen per Keyword-Matching aus.

        Extrahiert Keywords aus Szenario-Name + -Beschreibung und vergleicht sie
        mit Pfad + Summary jeder Operation. Gibt die besten Treffer zurueck
        (max. _MAX_OPS_PER_FLOW). Ohne Treffer wird eine leere Liste geliefert,
        sodass der Platzhalter-Fallback greift.
        """
        if not operations:
            return []

        stop_words = {
            "der", "die", "das", "und", "oder", "mit", "von", "zu", "im", "in", "an", "auf",
            "fuer", "bei", "ist", "sind", "nicht", "ein", "eine", "einen", "dem", "den",
            "the", "a", "an", "of", "to", "and", "or", "with", "for", "in", "on", "at",
            "is", "are", "be", "by", "as", "this", "that", "it", "its",
        }

        # Uebersetzung gaengiger Fachbegriffe DE -> EN, damit deutsche
        # Szenario-Namen auch englische API-Endpunkte treffen.
        translations = {
            "bewertung": "rating", "bewertungen": "ratings",
            "nutzer": "user", "benutzer": "user",
            "anmeldung": "login", "login": "login",
            "registrierung": "register", "registrieren": "register",
            "abmeldung": "logout", "logout": "logout",
            "zutat": "ingredient", "zutaten": "ingredients",
            "teig": "dough", "teige": "doughs",
            "werkzeug": "tool", "werkzeuge": "tools",
            "pizza": "pizza",
            "name": "name", "namen": "names",
            "adjektiv": "adjective", "adjektive": "adjectives",
            "zitat": "quote", "zitate": "quotes",
            "konfiguration": "config", "einstellung": "config",
            "status": "status", "gesundheit": "health",
            "metrik": "metrics", "metriken": "metrics",
            "cookie": "cookie", "cookies": "cookies",
            "kopfzeile": "header", "header": "header",
            "authentifizierung": "auth", "anmeldedaten": "auth",
            "verzoegerung": "delay",
            "byte": "bytes",
        }

        def keywords(text):
            words = re.findall(r"[a-zA-Z0-9_]+", (text or "").lower())
            result = set()
            for w in words:
                if len(w) <= 2 or w in stop_words:
                    continue
                result.add(w)
                if w in translations:
                    result.add(translations[w])
            return result

        scenario_kw = keywords(f"{name} {description}")
        if not scenario_kw:
            return []

        scored = []
        for op in operations:
            op_text = f"{op.get('path', '')} {op.get('summary', '')} {op.get('method', '')}".lower()
            op_words = keywords(op_text)
            score = len(scenario_kw & op_words)
            if score > 0:
                scored.append((score, op))

        if not scored:
            return []

        scored.sort(key=lambda x: x[0], reverse=True)
        return [op for _, op in scored[:_MAX_OPS_PER_FLOW]]

    @staticmethod
    def _is_login_operation(operation: Dict[str, Any]) -> bool:
        text = " ".join(
            str(operation.get(key) or "")
            for key in ("path", "summary", "operation_id", "description")
        ).lower()
        if re.search(r"\b(logout|signout|register|signup)\b", text):
            return False
        return bool(re.search(
            r"\b(login|log[\s_-]?in|sign[\s_-]?in|auth(?:enticate|entication)?|oauth|token)\b",
            text,
        ))

    @staticmethod
    def _operation_security_names(operation: Dict[str, Any]) -> List[str]:
        requirements = operation.get("security") or []
        if isinstance(requirements, dict):
            requirements = [requirements]
        names = []
        for requirement in requirements:
            if isinstance(requirement, dict):
                names.extend(str(name) for name in requirement)
        return list(dict.fromkeys(names))

    @staticmethod
    def _security_scheme_binding(scheme: Dict[str, Any]) -> Optional[Dict[str, str]]:
        if not isinstance(scheme, dict):
            return None
        scheme_type = (scheme.get("type") or "").lower()
        if scheme_type == "apikey" and (scheme.get("in") or "").lower() == "header":
            header_name = scheme.get("name")
            if not header_name:
                return None
            description = scheme.get("description") or ""
            prefix_match = re.search(
                r"\b(?:format|prefix)\s*[:=]?\s*[\"'`]?([a-z][a-z0-9_-]*)\s+\{",
                description,
                re.IGNORECASE,
            )
            if not prefix_match:
                prefix_match = re.search(
                    r"\b([a-z][a-z0-9_-]*)\s+\{(?:token|api[_ -]?key)\}",
                    description,
                    re.IGNORECASE,
                )
            prefix = f"{prefix_match.group(1)} " if prefix_match else ""
            return {"header": str(header_name), "prefix": prefix}
        if scheme_type == "http" and (scheme.get("scheme") or "").lower() == "bearer":
            return {"header": "Authorization", "prefix": "Bearer "}
        if scheme_type in {"oauth2", "openidconnect"}:
            return {"header": "Authorization", "prefix": "Bearer "}
        return None

    @classmethod
    def _select_login_operation(
        cls, operations: List[Dict[str, Any]], context: str
    ) -> Optional[Dict[str, Any]]:
        candidates = [
            operation
            for operation in operations
            if cls._is_login_operation(operation)
            and operation.get("response_token_path")
        ]
        if not candidates:
            return None

        wants_admin = bool(re.search(r"\badmin(istrator)?\b", context or "", re.IGNORECASE))

        def score(operation):
            text = " ".join(
                str(operation.get(key) or "")
                for key in ("path", "summary", "operation_id", "tags")
            ).lower()
            value = 0
            if operation.get("method") == "POST":
                value += 3
            if "login" in text or "sign in" in text or "signin" in text:
                value += 5
            if "token" in text:
                value += 2
            if wants_admin:
                value += 10 if "admin" in text else 0
                value -= 8 if "admin" not in text else 0
            else:
                value += 2 if "admin" not in text else -2
            return value

        return max(candidates, key=score)

    @classmethod
    def _build_flow_ir(
        cls, name, description, base_url, operations, security_schemes=None
    ) -> Dict[str, Any]:
        """Erzeugt eine gültige Flow-IR (kind=luprunner.flow), angereichert aus der OpenAPI."""
        now = datetime.now(timezone.utc).isoformat()

        # Nur die fuer dieses Szenario relevanten Operationen verwenden, damit
        # jeder Flow einen passenden Ablauf bekommt (nicht alle Endpunkte).
        relevant_ops = cls._select_operations_for_scenario(name, description, operations)

        security_schemes = security_schemes if isinstance(security_schemes, dict) else {}
        protected_scheme_names = []
        for operation in relevant_ops:
            if not cls._is_login_operation(operation):
                protected_scheme_names.extend(cls._operation_security_names(operation))

        # Wenn das Szenario selbst ein Login beschreibt, die passenden global
        # geschützten Schemes nutzen, damit der Token direkt extrahiert wird.
        if any(cls._is_login_operation(operation) for operation in relevant_ops) and not protected_scheme_names:
            for operation in operations:
                if not cls._is_login_operation(operation):
                    protected_scheme_names.extend(cls._operation_security_names(operation))
        protected_scheme_names = list(dict.fromkeys(protected_scheme_names))

        context = " ".join(
            [name or "", description or ""]
            + [
                " ".join(str(operation.get(key) or "") for key in ("path", "summary", "tags"))
                for operation in relevant_ops
                if not cls._is_login_operation(operation)
            ]
        )
        selected_login_ops = [
            operation
            for operation in relevant_ops
            if cls._is_login_operation(operation)
            and operation.get("response_token_path")
        ]
        login_search_ops = selected_login_ops or operations
        login_bindings: Dict[str, Dict[str, Any]] = {}
        login_operations: List[Dict[str, Any]] = []
        token_variables: Dict[str, Any] = {}
        for scheme_name in protected_scheme_names:
            scheme_binding = cls._security_scheme_binding(
                security_schemes.get(scheme_name) or {}
            )
            if not scheme_binding:
                continue
            login_operation = cls._select_login_operation(login_search_ops, context)
            if not login_operation:
                continue

            variable_name = re.sub(r"[^a-zA-Z0-9_]", "_", scheme_name) or "authToken"
            if variable_name[0].isdigit():
                variable_name = f"auth_{variable_name}"
            operation_key = (
                login_operation.get("method"),
                login_operation.get("path"),
                login_operation.get("operation_id"),
            )
            login_bindings[scheme_name] = {
                **scheme_binding,
                "variable": variable_name,
                "operation_key": operation_key,
                "token_path": login_operation["response_token_path"],
            }
            token_variables.setdefault(variable_name, "")
            if not any(
                (item.get("method"), item.get("path"), item.get("operation_id")) == operation_key
                for item in login_operations
            ):
                login_operations.append(login_operation)

        # Bei einem Login-Szenario ohne ermittelbares Tokenfeld bleibt der
        # explizit passende Login-Request trotzdem im Flow. Sonst wird genau
        # ein Login vorangestellt, statt mehrere ähnliche Login-Endpunkte
        # versehentlich doppelt auszuführen.
        if not login_operations:
            explicit_login = next(
                (
                    operation
                    for operation in relevant_ops
                    if cls._is_login_operation(operation)
                ),
                None,
            )
            if explicit_login:
                login_operations.append(explicit_login)

        login_operation_keys = {
            (operation.get("method"), operation.get("path"), operation.get("operation_id"))
            for operation in login_operations
        }
        flow_operations = login_operations + [
            operation
            for operation in relevant_ops
            if not cls._is_login_operation(operation)
            and (
                operation.get("method"),
                operation.get("path"),
                operation.get("operation_id"),
            ) not in login_operation_keys
        ]

        action: List[Dict[str, Any]] = []
        variables: Dict[str, Any] = {}
        variables.update(token_variables)
        for i, op in enumerate(flow_operations):
            path = op["path"]
            operation_key = (op.get("method"), path, op.get("operation_id"))
            for parameter in op.get("parameters") or []:
                parameter_name = parameter.get("name")
                if parameter_name and parameter.get("example") is not None:
                    if parameter.get("in") == "path":
                        variables.setdefault(parameter_name, parameter["example"])
            query = {
                parameter["name"]: parameter["example"]
                for parameter in op.get("parameters") or []
                if parameter.get("name")
                and parameter.get("in") == "query"
                and parameter.get("example") is not None
            }
            headers = {}
            if operation_key not in login_operation_keys:
                requirements = op.get("security") or []
                if isinstance(requirements, dict):
                    requirements = [requirements]
                selected_scheme_names = []
                for requirement in requirements:
                    if not isinstance(requirement, dict) or not requirement:
                        continue
                    if all(name in login_bindings for name in requirement):
                        selected_scheme_names = list(requirement)
                        break
                for scheme_name in selected_scheme_names:
                    binding = login_bindings.get(scheme_name)
                    if not binding or not binding.get("header"):
                        continue
                    headers[binding["header"]] = (
                        f"{binding.get('prefix', '')}{{{{ vars.{binding['variable']} }}}}"
                    )

            extractors = []
            if operation_key in login_operation_keys:
                for binding in login_bindings.values():
                    if binding["operation_key"] != operation_key:
                        continue
                    extractors.append({
                        "type": "jsonpath",
                        "var": binding["variable"],
                        "path": binding["token_path"],
                        "default": "",
                    })

            body = op.get("request_body") or {"type": "none"}
            config = {
                "method": op["method"],
                "url": f"{{{{ base_url }}}}{path}",
                "headers": headers,
                "cookies": {},
                "body": body,
                "checks": [],
            }
            if query:
                config["query"] = query
            if extractors:
                config["extract"] = extractors

            is_login_step = operation_key in login_operation_keys
            action.append({
                "id": f"n_http_{i}",
                "type": "http.request",
                "name": (
                    f"Authentifizierung: {op.get('summary') or path}"
                    if is_login_step
                    else f"{op['method']} {path}"
                ),
                "config": config,
            })

        # Fallback: Wenn keine OpenAPI-Operationen gefunden wurden, wird ein
        # mehrstufiges Platzhalter-Skelett eingefügt. Ein realistischer
        # User-Journey-Flow braucht mehrere Schritte (z. B. Liste aufrufen,
        # Aktion ausführen, Ergebnis prüfen). Der Nutzer kann die Schritte
        # im Flow Studio durch die echten HTTP-Requests ersetzen.
        if not action:
            step_labels = [
                "Initiale Anfrage (z. B. Seite/Liste laden)",
                "Aktion ausführen (z. B. Formular absenden)",
                "Ergebnis prüfen (z. B. Status lesen)",
            ]
            for i in range(_PLACEHOLDER_STEP_COUNT):
                method = _PLACEHOLDER_METHODS[i % len(_PLACEHOLDER_METHODS)]
                label = step_labels[i] if i < len(step_labels) else f"Schritt {i + 1}"
                action.append({
                    "id": f"n_placeholder_{i}",
                    "type": "http.request",
                    "name": f"Platzhalter {i + 1} – {label}",
                    "config": {
                        "method": method,
                        "url": "{{ base_url }}/",
                        "headers": {},
                        "cookies": {},
                        "body": {"type": "none"},
                        "checks": [{"type": "status", "operator": "equals", "value": 200}],
                    },
                })
        return {
            "kind": "luprunner.flow",
            "ir_version": 1,
            "meta": {
                "name": name,
                "description": description or "",
                "created_at": now,
                "updated_at": now,
            },
            "settings": {
                "base_url": base_url or "",
                "header_profile": "default",
                "cookies": "auto",
                "timeout_ms": 60000,
            },
            "header_profiles": {"default": {}},
            "variables": [
                {"name": name, "value": value}
                for name, value in variables.items()
            ],
            "testdata": [],
            "sections": {
                "setup": [],
                "init": [],
                "action": action,
                "finish": [],
                "teardown": [],
            },
        }

    @classmethod
    def _slugify(cls, name: str) -> str:
        slug = re.sub(r"[^a-z0-9]+", "_", (name or "").lower()).strip("_")
        return slug[:60] or "szenario"

    @classmethod
    def _unique_slug(cls, name: str, used) -> str:
        slug = cls._slugify(name)
        candidate = slug
        counter = 2
        while candidate in used:
            candidate = f"{slug}_{counter}"
            counter += 1
        used.add(candidate)
        return candidate

    # --- Interne Helfer ---------------------------------------------------

    @classmethod
    def _build_prompt(cls, mode: str, material: str, answers: Optional[Dict[str, str]] = None) -> str:
        detail_hint = {
            "grob": "Erstelle einen groben Überblick mit 2-4 klar abgegrenzten Szenarien.",
            "detailliert": "Erstelle eine detaillierte Planung mit 6-10 konkret beschriebenen Szenarien.",
            "standard": "Erstelle eine ausgewogene Planung mit 4-7 sinnvollen Szenarien.",
        }.get(mode, "Erstelle eine ausgewogene Planung mit 4-7 sinnvollen Szenarien.")

        answers = answers or {}
        answered = [(q, a) for q, a in answers.items() if a and str(a).strip()]
        answers_block = ""
        if answered:
            lines = "\n".join(f"- Frage: {q}\n  Antwort: {a}" for q, a in answered)
            answers_block = (
                "\nZusaetzliche Antworten des Nutzers auf offene Fragen "
                "(bei der Szenario- und Task-Ableitung beruecksichtigen):\n"
                f"{lines}\n"
            )

        return (
            "Du bist ein erfahrener Performance-Test-Architekt für die Lasttest-Plattform luprunner.\n"
            "Auf Basis der folgenden Anforderungsdokumente sollst du Lasttest-Szenarien und "
            "Planungs-Tasks ableiten.\n\n"
            f"{detail_hint}\n\n"
            "Antworte AUSSCHLIESSLICH mit einem gültigen JSON-Objekt (kein Fließtext, keine "
            "Erklärungen) mit folgender Struktur:\n"
            "{\n"
            '  "scenarios": [\n'
            "    {\n"
            '      "name": "kurzer Szenario-Name",\n'
            '      "description": "Beschreibung des Ziels und Ablaufs",\n'
            '      "test_type": "smoke|baseline|stress|spike|soak|arrival_rate|custom",\n'
            '      "workload_type": "vus|arrival_rate",\n'
            '      "criteria": ["Erfolgskriterium 1", "..."],\n'
            '      "source_ref": "Bezugsdokument"\n'
            "    }\n"
            "  ],\n"
            '  "tasks": [\n'
            "    {\n"
            '      "title": "Task-Titel",\n'
            '      "description": "Was ist zu tun",\n'
            '      "type": "scenario|setup|data|analysis",\n'
            '      "priority": "low|medium|high",\n'
            '      "status": "draft",\n'
            '      "source_ref": "Bezugsdokument"\n'
            "    }\n"
            "  ],\n"
            '  "notes": ["Hinweis oder offene Frage"]\n'
            "}\n\n"
            "WICHTIG:\n"
            "- Beide Arrays (scenarios UND tasks) duerfen NICHT leer sein.\n"
            "- Leite aus jedem Szenario mindestens einen passenden Task ab (z. B. "
            "Umsetzung, Testdaten-Vorbereitung, Durchfuehrung, Auswertung).\n"
            "- Beschreibe Szenarien und Tasks konkret und handhabbar.\n\n"
            f"{answers_block}"
            "Anforderungsdokumente:\n"
            "----------------------------------------\n"
            f"{material}\n"
            "----------------------------------------\n"
        )

    @classmethod
    def _parse_json(cls, raw: str) -> Dict[str, Any]:
        """Entfernt Code-Fences und parst das JSON robust."""
        text = (raw or "").strip()

        # Mehrzeilige Code-Fences entfernen (```json ... ``` oder ``` ... ```)
        text = re.sub(r"^```[a-zA-Z]*\s*", "", text)
        text = re.sub(r"\s*```$", "", text)

        # Wenn kein JSON-Objekt gefunden wird, versuche das erste vollständige
        # {...}-Konstrukt zu extrahieren (balanciert über Zählung der Klammern).
        if text.find("{") == -1:
            snippet = text[:300].replace("\n", " ")
            raise ValueError(
                f"Die LLM-Antwort enthielt kein gültiges JSON (kein '{{' gefunden). "
                f"Ausschnitt der Antwort: {snippet!r}"
            )

        start = text.find("{")
        depth = 0
        end = -1
        for i in range(start, len(text)):
            if text[i] == "{":
                depth += 1
            elif text[i] == "}":
                depth -= 1
                if depth == 0:
                    end = i
                    break

        if end == -1:
            snippet = text[:300].replace("\n", " ")
            raise ValueError(
                f"Die LLM-Antwort enthielt kein abgeschlossenes JSON-Objekt. "
                f"Ausschnitt der Antwort: {snippet!r}"
            )

        candidate = text[start:end + 1]
        try:
            data = json.loads(candidate)
        except Exception as exc:
            snippet = candidate[:300].replace("\n", " ")
            raise ValueError(
                f"Die LLM-Antwort enthielt kein gültiges JSON: {exc}. "
                f"Ausschnitt: {snippet!r}"
            ) from exc

        if not isinstance(data, dict):
            raise ValueError("Die LLM-Antwort war kein JSON-Objekt.")
        return data

    @classmethod
    def _coerce_scenario(cls, index: int, item: Any) -> GeneratedScenarioDTO:
        if not isinstance(item, dict):
            item = {"name": str(item), "description": ""}

        criteria = item.get("criteria") or []
        if not isinstance(criteria, list):
            criteria = [criteria]

        return GeneratedScenarioDTO(
            ref=f"gen_s{index}",
            name=str(item.get("name") or f"Szenario {index}").strip(),
            description=str(item.get("description") or "").strip(),
            test_type=(str(item.get("test_type")) if item.get("test_type") else None),
            workload_type=(str(item.get("workload_type")) if item.get("workload_type") else None),
            criteria=[str(c) for c in criteria if str(c).strip()],
            source_ref=(str(item.get("source_ref")) if item.get("source_ref") else None),
        )

    @classmethod
    def _coerce_task(cls, index: int, item: Any) -> GeneratedTaskDTO:
        if not isinstance(item, dict):
            item = {"title": str(item)}

        return GeneratedTaskDTO(
            ref=f"gen_t{index}",
            title=str(item.get("title") or f"Task {index}").strip(),
            description=(str(item.get("description")) if item.get("description") else None),
            type=str(item.get("type") or "scenario"),
            priority=str(item.get("priority") or "medium"),
            status=str(item.get("status") or "draft"),
            source_ref=(str(item.get("source_ref")) if item.get("source_ref") else None),
        )

    @classmethod
    def _derive_tasks_from_scenarios(cls, scenarios: List["GeneratedScenarioDTO"]) -> List["GeneratedTaskDTO"]:
        """Erzeugt Basis-Backlog-Tasks aus den Szenarien, falls das LLM keine
        Tasks geliefert hat. Pro Szenario: Umsetzen + Testdaten vorbereiten."""
        derived: List[GeneratedTaskDTO] = []
        idx = 1
        for sc in scenarios:
            derived.append(GeneratedTaskDTO(
                ref=f"der_t{idx}",
                title=f'Flow \u201e{sc.name}\u201c umsetzen',
                description=(
                    f'Den Flow fuer das Szenario \u201e{sc.name}\u201c im Flow Studio vervollstaendigen '
                    f'(HTTP-Schritte, Assertions, Korrelationen). {sc.description or ""}'.strip()
                ),
                type="scenario",
                priority="high",
                status="draft",
                source_ref=sc.source_ref,
            ))
            idx += 1
            derived.append(GeneratedTaskDTO(
                ref=f"der_t{idx}",
                title=f'Testdaten fuer \u201e{sc.name}\u201c vorbereiten',
                description="Notwendige Testdaten (Accounts, IDs, Payloads) fuer das Szenario bereitstellen.",
                type="data",
                priority="medium",
                status="draft",
                source_ref=sc.source_ref,
            ))
            idx += 1
        return derived
