"""Orchestration for scenario generation, planning task application, and workspace I/O."""

import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from src.backend.db.models import (
    LoadtestScenario,
    PlanningAssessment,
    PlanningTask,
    Project,
    ProjectScript,
    RequirementDocument,
)
from src.backend.db.repositories.script_repo import ScriptRepository
from src.backend.models.planning_dto import (
    AppliedResultDTO,
    AppliedScenarioDTO,
    AppliedTaskDTO,
    ApplyResultDTO,
    GenerationResultDTO,
)
from src.backend.services.git_workspace_service import GitWorkspaceService
from src.backend.services.llm_gateway import LlmGateway
from src.backend.services.requirements_ingest_service import RequirementsIngestService
from src.backend.services.scenario_generation.prompt_parser import _JSON_SCHEMA

# Character caps keeping LLM prompts bounded even for large requirement sets.
_MAX_DOC_CHARS = 4000
_MAX_TOTAL_CHARS = 12000


class ScenarioOrchestratorMixin:
    """Mixin orchestrating LLM generation, task persistence, and flow file creation."""

    @staticmethod
    def _resolve_answers(db: Session, project_id, request_answers) -> Dict[str, Any]:
        """Return request answers or fall back to the saved PlanningAssessment answers."""
        answers = dict(request_answers or {})
        if answers:
            return answers
        saved = (
            db.query(PlanningAssessment)
            .filter(PlanningAssessment.project_id == project_id)
            .first()
        )
        if saved and saved.answers:
            return dict(saved.answers or {})
        return {}

    @staticmethod
    def _collect_document_material(
        db: Session, docs: List[RequirementDocument]
    ) -> str:
        """Extract and truncate requirement document excerpts into one prompt payload."""
        excerpts: List[str] = []
        for doc in docs:
            try:
                text = RequirementsIngestService.extract_text(db, doc)
            except Exception as exc:
                text = f"[Text nicht extrahierbar: {exc}]"
            text = (text or "").strip()
            if len(text) > _MAX_DOC_CHARS:
                text = text[:_MAX_DOC_CHARS] + " …[gekürzt]"
            excerpts.append(f"### Dokument: {doc.filename} (Typ: {doc.kind})\n{text}")

        combined = "\n\n".join(excerpts)
        if len(combined) > _MAX_TOTAL_CHARS:
            combined = combined[:_MAX_TOTAL_CHARS] + "\n…[Gesamtmaterial gekürzt]"
        return combined

    @classmethod
    def generate(cls, db: Session, project: Project, user_id, req) -> GenerationResultDTO:
        """Generate load-test scenario and task proposals via the configured LLM."""
        mode = (req.mode or "standard").strip()
        docs: List[RequirementDocument] = (
            db.query(RequirementDocument)
            .filter(RequirementDocument.project_id == project.id)
            .order_by(RequirementDocument.created_at.asc())
            .all()
        )
        if not docs:
            raise ValueError(
                "Es sind keine Anforderungsdokumente vorhanden. Bitte zuerst Dokumente hinterlegen."
            )

        answers = cls._resolve_answers(db, project.id, req.answers)
        combined = cls._collect_document_material(db, docs)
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
        notes = [str(note) for note in (data.get("notes") or [])]

        # Derive default implementation/test-data tasks if the LLM returned scenarios only.
        if not tasks and scenarios:
            tasks = cls._derive_tasks_from_scenarios(scenarios)

        return GenerationResultDTO(mode=mode, scenarios=scenarios, tasks=tasks, notes=notes)

    @staticmethod
    def _build_backlog_entry(task: PlanningTask) -> Dict[str, Any]:
        """Serialize a newly created PlanningTask into a project backlog config entry."""
        return {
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
        }

    @classmethod
    def apply(cls, db: Session, project: Project, user_id, req) -> ApplyResultDTO:
        """Persist accepted proposals as `.flow.json` files and validated backlog tasks."""
        created_tasks = 0
        created_files = 0
        created_flow_names: List[str] = []
        created_backlog_tasks: List[Dict[str, Any]] = []

        folder_map = GitWorkspaceService.ensure_standard_folders_in_db(db, project.id)
        openapi = cls._collect_openapi(db, project)
        used_slugs: set = set()

        for index, gen in enumerate(req.scenarios or []):
            name = (gen.name or "Flow").strip()
            description = (gen.description or "").strip()
            if gen.criteria:
                description = (
                    description + "\n\nKriterien:\n- " + "\n- ".join(gen.criteria)
                ).strip()

            slug = cls._unique_slug(name, used_slugs)
            flow_row = cls._create_scenario_flow(
                db, project, folder_map, slug, name, description, openapi
            )
            if flow_row:
                created_files += 1
                created_flow_names.append(flow_row.name)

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
            created_backlog_tasks.append(cls._build_backlog_entry(planning_task))
            created_tasks += 1

        for index, gen in enumerate(req.tasks or []):
            task = PlanningTask(
                project_id=project.id,
                title=(gen.title or "Task").strip(),
                description=gen.description,
                type=gen.type or "task",
                priority=gen.priority or "medium",
                status="validated",
                source_ref=gen.source_ref,
                order_index=index,
            )
            db.add(task)
            db.flush()
            created_backlog_tasks.append(cls._build_backlog_entry(task))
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
        """Return all previously applied scenarios and planning tasks for a project."""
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

    @classmethod
    def _get_owned_task(cls, db: Session, project_id, task_id) -> Optional[PlanningTask]:
        """Look up a PlanningTask scoped to a specific project."""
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
        """Delete a single planning task without touching its generated flow file."""
        task = cls._get_owned_task(db, project_id, task_id)
        if not task:
            return False
        db.delete(task)
        db.commit()
        return True

    @classmethod
    def delete_all_tasks(cls, db: Session, project_id) -> int:
        """Delete all applied planning tasks belonging to a project."""
        count = (
            db.query(PlanningTask)
            .filter(PlanningTask.project_id == project_id)
            .delete(synchronize_session=False)
        )
        db.commit()
        return count

    @classmethod
    def update_task(
        cls, db: Session, project_id, task_id, data: Dict[str, Any]
    ) -> Optional[AppliedTaskDTO]:
        """Update editable metadata fields on an existing planning task."""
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

    @classmethod
    def _create_scenario_flow(
        cls, db, project, folder_map, slug, name, description, openapi
    ):
        """Create or overwrite a scenario flow file (`flows/<slug>.flow.json`)."""
        flow_content = json.dumps(
            cls._build_flow_ir(
                name,
                description,
                openapi.get("base_url"),
                openapi.get("operations") or [],
                openapi.get("security_schemes") or {},
            ),
            indent=2,
            ensure_ascii=False,
        )
        return cls._write_workspace_file(
            db,
            project,
            folder_map.get("flows"),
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

    @staticmethod
    def _sync_script_to_disk(
        project: Project, file_name: str, content: str, subfolder: str
    ) -> None:
        """Write a workspace script file to the project's local disk path if configured."""
        local_path = (project.config_json or {}).get("local_disk_path")
        if not local_path:
            return
        try:
            GitWorkspaceService.save_script_file(
                local_disk_path=local_path,
                script_name=file_name,
                content=content,
                subfolder=subfolder,
                auto_commit=False,
            )
        except Exception as exc:
            print(
                f"[ScenarioGenerationService] Datei '{file_name}' "
                f"konnte nicht auf Platte geschrieben werden: {exc}"
            )

    @classmethod
    def _write_workspace_file(
        cls,
        db,
        project,
        folder,
        file_name,
        content,
        subfolder,
        script_options,
        overwrite=False,
    ):
        """Persist a ProjectScript row in DB and mirror its content to local disk."""
        folder_id = getattr(folder, "id", None)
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
            try:
                existing.content = content
                if script_options:
                    opts = existing.script_options_json or {}
                    opts.update(script_options)
                    existing.script_options_json = opts
                db.commit()
                db.refresh(existing)
            except Exception as exc:
                print(
                    f"[ScenarioGenerationService] Datei '{file_name}' "
                    f"konnte nicht aktualisiert werden: {exc}"
                )
                return existing
            script = existing
        else:
            try:
                script = ScriptRepository(db).create_script(
                    project_id=project.id,
                    name=file_name,
                    content=content,
                    folder_id=folder_id,
                    script_options_json=script_options,
                )
            except Exception as exc:
                print(
                    f"[ScenarioGenerationService] Datei '{file_name}' "
                    f"konnte nicht angelegt werden: {exc}"
                )
                return None

        cls._sync_script_to_disk(project, file_name, content, subfolder)
        return script
