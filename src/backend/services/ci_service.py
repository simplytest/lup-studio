"""
ci_service.py
Service für die CI/CD-Orchestrierung (Jenkins, GitLab CI, GitHub Actions).
Führt luprun-Konfigurationen aus, wertet SLAs aus und erzeugt JUnit-XML Berichte.
"""

import os
import json
import uuid
import time
import asyncio
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Any, List, Optional, Tuple
from sqlalchemy.orm import Session

from src.backend.models.run_config_dto import LuprunConfig, SlaRuleDto, SlaResultDto, CiRunStatusResponse
from src.backend.db.repositories.project_repo import ProjectRepository
from src.backend.db.repositories.script_repo import ScriptRepository
from src.backend.services.k6_service import K6Service
from src.backend.services.jmeter_service import JMeterService


class CiService:
    # In-Memory Cache für aktive & kürzlich beendete CI Runs
    active_runs: Dict[str, Dict[str, Any]] = {}

    @classmethod
    def resolve_project_and_script(cls, config: LuprunConfig, db: Session) -> Tuple[Any, Any]:
        """Löst Projekt und Skript anhand von Name oder UUID auf."""
        proj_repo = ProjectRepository(db)
        script_repo = ScriptRepository(db)

        # 1. Projekt finden (UUID oder Name)
        project = None
        try:
            p_uuid = uuid.UUID(config.project)
            project = proj_repo.get_by_id(p_uuid)
        except ValueError:
            # Suche nach Name
            all_projects = proj_repo.list_projects()
            for p in all_projects:
                if p.name.strip().lower() == config.project.strip().lower():
                    project = p
                    break

        if not project:
            raise ValueError(f"Projekt '{config.project}' wurde in luprunner nicht gefunden.")

        # 2. Skript finden (UUID, Dateiname oder Pfad)
        script = None
        script_target = Path(config.script).name
        try:
            s_uuid = uuid.UUID(config.script)
            script = script_repo.get_script(s_uuid, project.id)
        except ValueError:
            # Suche nach Name im Projekt
            all_scripts = script_repo.list_scripts(project.id)
            for s in all_scripts:
                if s.name == script_target or s.name == config.script:
                    script = s
                    break

        if not script:
            raise ValueError(f"Skript '{config.script}' im Projekt '{project.name}' nicht gefunden.")

        return project, script

    @classmethod
    def evaluate_slas(cls, metrics: Dict[str, Any], slas: Optional[List[SlaRuleDto]]) -> Tuple[bool, List[SlaResultDto]]:
        """Prüft Schwellenwerte gegen die aggregierten Metriken."""
        if not slas:
            return True, []

        all_passed = True
        results: List[SlaResultDto] = []

        # Hilfsmapping zur Normalisierung von k6 und JMeter Metriken
        metric_aliases = {
            "p95": ["http_req_duration_p95", "p95", "response_time_p95", "p(95)"],
            "p90": ["http_req_duration_p90", "p90", "response_time_p90", "p(90)"],
            "p99": ["http_req_duration_p99", "p99", "response_time_p99", "p(99)"],
            "avg": ["http_req_duration_avg", "avg", "response_time_avg"],
            "error_rate": ["error_rate", "http_req_failed", "failure_rate"],
            "requests": ["http_reqs", "total_requests", "requests_count"]
        }

        for rule in slas:
            target_metric = rule.metric.lower().strip()
            actual_value = None

            # Metrik im Dictionary suchen
            for key, val in metrics.items():
                k_lower = key.lower()
                if k_lower == target_metric:
                    actual_value = float(val) if val is not None else None
                    break
                # Alias-Suche
                for std_name, aliases in metric_aliases.items():
                    if target_metric in aliases and k_lower in aliases:
                        actual_value = float(val) if val is not None else None
                        break
                if actual_value is not None:
                    break

            if actual_value is None:
                results.append(SlaResultDto(
                    metric=rule.metric,
                    operator=rule.operator,
                    threshold=rule.threshold,
                    actual_value=None,
                    passed=False,
                    message=f"Metrik '{rule.metric}' wurde in den Testergebnissen nicht gefunden."
                ))
                all_passed = False
                continue

            passed = False
            op = rule.operator.strip()
            if op == "<":
                passed = actual_value < rule.threshold
            elif op == "<=":
                passed = actual_value <= rule.threshold
            elif op == ">":
                passed = actual_value > rule.threshold
            elif op == ">=":
                passed = actual_value >= rule.threshold
            elif op in ("==", "="):
                passed = abs(actual_value - rule.threshold) < 1e-6

            if not passed:
                all_passed = False

            unit_str = f" {rule.unit}" if rule.unit else ""
            msg = f"Ist: {actual_value:.2f}{unit_str} | Schwellenwert: {op} {rule.threshold}{unit_str}"
            results.append(SlaResultDto(
                metric=rule.metric,
                operator=rule.operator,
                threshold=rule.threshold,
                actual_value=actual_value,
                passed=passed,
                message=msg
            ))

        return all_passed, results

    @classmethod
    def generate_junit_xml(
        cls,
        run_id: str,
        config: LuprunConfig,
        sla_results: List[SlaResultDto],
        duration_seconds: float,
        error_msg: Optional[str] = None
    ) -> str:
        """Erzeugt Standard-JUnit-XML für den Jenkins Test Report Publisher."""
        total_tests = max(1, len(sla_results))
        failures = sum(1 for r in sla_results if not r.passed)
        errors = 1 if error_msg else 0

        timestamp = datetime.now(timezone.utc).isoformat()

        xml_lines = [
            '<?xml version="1.0" encoding="UTF-8"?>',
            f'<testsuite name="luprunner.{config.name.replace(" ", "_")}" tests="{total_tests}" failures="{failures}" errors="{errors}" time="{duration_seconds:.2f}" timestamp="{timestamp}">'
        ]

        if error_msg:
            xml_lines.append(f'  <testcase classname="luprunner.execution" name="Test Execution" time="{duration_seconds:.2f}">')
            xml_lines.append(f'    <error message="{error_msg}"><![CDATA[{error_msg}]]></error>')
            xml_lines.append('  </testcase>')
        elif not sla_results:
            xml_lines.append(f'  <testcase classname="luprunner.execution" name="Execution Success" time="{duration_seconds:.2f}"/>')
        else:
            for sla in sla_results:
                tc_name = f"SLA: {sla.metric} {sla.operator} {sla.threshold}"
                xml_lines.append(f'  <testcase classname="luprunner.sla" name="{tc_name}" time="0.0">')
                if not sla.passed:
                    xml_lines.append(f'    <failure message="{sla.message}"><![CDATA[SLA Violation: {sla.message}]]></failure>')
                xml_lines.append('  </testcase>')

        xml_lines.append('</testsuite>')
        return "\n".join(xml_lines)

    @classmethod
    async def run_ci_test(cls, run_id: str, config: LuprunConfig, project: Any, script: Any) -> CiRunStatusResponse:
        """Führt einen Testlauf gemäß der luprun-Konfiguration aus."""
        start_time = datetime.now(timezone.utc)
        proj_disk_path = project.config_json.get("local_disk_path") if project.config_json else None
        if not proj_disk_path or not os.path.exists(proj_disk_path):
            raise ValueError(f"Projekt-Verzeichnis '{proj_disk_path}' existiert nicht auf dem Server.")

        engine = config.engine
        if not engine:
            engine = "jmeter" if script.name.lower().endswith(".jmx") else "k6"

        cls.active_runs[run_id] = {
            "run_id": run_id,
            "status": "running",
            "start_time": start_time.isoformat(),
            "engine": engine,
            "script_name": script.name,
            "config": config.dict()
        }

        # Ausführungs-Ordner einrichten
        run_dir = Path(proj_disk_path) / "testruns" / f"ci_{run_id}"
        run_dir.mkdir(parents=True, exist_ok=True)
        summary_path = run_dir / "summary.json"

        # Parameter
        vus = config.load_profile.vus
        duration = config.load_profile.duration
        env_vars = {**os.environ, **(config.env or {})}

        cmd = []
        if engine == "k6":
            k6_bin = K6Service.get_k6_binary_path()
            cmd = [
                k6_bin,
                "run",
                "--vus", str(vus),
                "--duration", str(duration),
                f"--summary-export={summary_path}",
                str(Path(proj_disk_path) / script.name)
            ]
        else:
            jmeter_bin = JMeterService.get_jmeter_binary_path()
            cmd = [
                jmeter_bin,
                "-n",
                "-t", str(Path(proj_disk_path) / script.name),
                "-l", str(run_dir / "results.jtl"),
                "-j", str(run_dir / "jmeter.log"),
                f"-Jthreads={vus}"
            ]

        logs: List[str] = []
        process = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            cwd=proj_disk_path,
            env=env_vars
        )

        stdout_data, stderr_data = await process.communicate()
        if stdout_data:
            logs.extend(stdout_data.decode("utf-8", errors="replace").splitlines())
        if stderr_data:
            logs.extend(stderr_data.decode("utf-8", errors="replace").splitlines())

        end_time = datetime.now(timezone.utc)
        duration_sec = (end_time - start_time).total_seconds()

        # Metriken auswerten
        metrics_summary = {}
        if summary_path.exists():
            try:
                with open(summary_path, "r", encoding="utf-8") as f:
                    metrics_summary = json.load(f)
            except Exception as e:
                logs.append(f"[Warnung] summary.json konnte nicht geladen werden: {e}")

        # Flache Metriken für SLA-Prüfung extrahieren
        flattened_metrics = cls._extract_flat_metrics(metrics_summary, engine)

        # SLAs bewerten
        sla_passed, sla_results = cls.evaluate_slas(flattened_metrics, config.slas)

        # JUnit XML erstellen und speichern
        junit_xml = cls.generate_junit_xml(run_id, config, sla_results, duration_sec)
        junit_file = run_dir / "junit_report.xml"
        with open(junit_file, "w", encoding="utf-8") as f:
            f.write(junit_xml)

        status = "completed" if (process.returncode == 0 and sla_passed) else "failed"

        result = CiRunStatusResponse(
            run_id=run_id,
            status=status,
            start_time=start_time.isoformat(),
            end_time=end_time.isoformat(),
            duration_seconds=duration_sec,
            engine=engine,
            script_name=script.name,
            metrics_summary=flattened_metrics,
            sla_passed=sla_passed,
            sla_results=sla_results,
            junit_xml_available=True,
            console_logs=logs[-100:] # letzte 100 Zeilen
        )

        cls.active_runs[run_id] = result.dict()
        cls.active_runs[run_id]["junit_xml"] = junit_xml
        return result

    @classmethod
    def _extract_flat_metrics(cls, summary: Dict[str, Any], engine: str) -> Dict[str, Any]:
        """Extrahiert aus k6 oder JMeter JSON-Strukturen ein flaches Metriken-Dict."""
        flat: Dict[str, Any] = {}
        if not summary:
            return flat

        # k6 Standard-Struktur
        metrics_obj = summary.get("metrics", summary)
        if isinstance(metrics_obj, dict):
            for k, v in metrics_obj.items():
                if isinstance(v, dict):
                    # z.B. {"values": {"avg": 12.3, "p(95)": 45.6}}
                    vals = v.get("values", v)
                    if isinstance(vals, dict):
                        for sub_k, sub_v in vals.items():
                            flat[f"{k}_{sub_k}"] = sub_v
                            if sub_k == "p(95)":
                                flat["p95"] = sub_v
                                flat["http_req_duration_p95"] = sub_v
                            elif sub_k == "avg":
                                flat["avg"] = sub_v
                            elif sub_k == "rate":
                                flat["error_rate"] = sub_v * 100.0 # in %
                    elif isinstance(vals, (int, float)):
                        flat[k] = vals
                elif isinstance(v, (int, float)):
                    flat[k] = v

        return flat
