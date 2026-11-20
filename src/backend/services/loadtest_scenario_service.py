import uuid
from typing import List, Dict, Any, Optional
from sqlalchemy.orm import Session
from datetime import datetime, timezone

from src.backend.db.models import LoadtestScenario, RegisteredAgent, DataPool, ProjectScript, Project, User, UserSettings
from src.backend.models.loadtest_dto import (
    LoadtestScenarioDTO,
    CreateLoadtestScenarioRequest,
    UpdateLoadtestScenarioRequest,
    ScenarioCapacityPreviewRequest,
    ScenarioCapacityPreviewResponse
)


class LoadtestScenarioService:

    @classmethod
    def list_scenarios(cls, db: Session, project_id: Optional[uuid.UUID] = None) -> List[LoadtestScenarioDTO]:
        query = db.query(LoadtestScenario)
        if project_id:
            query = query.filter(LoadtestScenario.project_id == project_id)
        scenarios = query.order_by(LoadtestScenario.created_at.desc()).all()
        return [cls._to_dto(s) for s in scenarios]

    @classmethod
    def get_scenario(cls, db: Session, scenario_id: uuid.UUID, project_id: Optional[uuid.UUID] = None) -> Optional[LoadtestScenarioDTO]:
        query = db.query(LoadtestScenario).filter(LoadtestScenario.id == scenario_id)
        if project_id:
            query = query.filter(LoadtestScenario.project_id == project_id)
        scenario = query.first()
        if not scenario:
            return None
        return cls._to_dto(scenario)

    @classmethod
    def create_scenario(cls, db: Session, project_id: Optional[uuid.UUID], req: CreateLoadtestScenarioRequest) -> LoadtestScenarioDTO:
        target_project = None
        if project_id:
            target_project = db.query(Project).filter(
                Project.id == project_id,
                Project.deleted_at.is_(None)
            ).first()
        
        if not target_project:
            target_project = db.query(Project).filter(Project.deleted_at.is_(None)).first()
            if not target_project:
                first_u = db.query(User).first()
                if not first_u:
                    first_u = User(
                        email="admin@luprunner.local",
                        password_hash="disabled",
                        name="Administrator",
                        local_workspace_path="/tmp"
                    )
                    db.add(first_u)
                    db.commit()
                    db.refresh(first_u)
                target_project = Project(name="Standard Lasttest-Projekt", owner_id=first_u.id)
                db.add(target_project)
                db.commit()
                db.refresh(target_project)

        cb = req.circuit_breaker or {"max_error_rate_pct": 10, "abort_on_exhausted": True}
        if req.startup_duration:
            cb["startup_duration"] = req.startup_duration
        if req.teardown_duration:
            cb["teardown_duration"] = req.teardown_duration

        scenario = LoadtestScenario(
            project_id=target_project.id,
            name=req.name.strip(),
            description=req.description,
            test_type=req.test_type,
            workload_type=req.workload_type,
            target_vus=req.target_vus,
            target_tps=req.target_tps,
            duration_minutes=req.duration_minutes,
            stages_json=req.stages or cls.get_default_stages(req.test_type, req.target_vus, req.duration_minutes),
            scripts_distribution_json=req.scripts_distribution or [],
            sla_class_ids=req.sla_class_ids or [],
            agent_allocation_mode=req.agent_allocation_mode or "auto",
            circuit_breaker_json=cb
        )
        db.add(scenario)
        db.commit()
        db.refresh(scenario)
        return cls._to_dto(scenario)

    @classmethod
    def update_scenario(cls, db: Session, scenario_id: uuid.UUID, project_id: Optional[uuid.UUID], req: UpdateLoadtestScenarioRequest) -> Optional[LoadtestScenarioDTO]:
        query = db.query(LoadtestScenario).filter(LoadtestScenario.id == scenario_id)
        if project_id:
            query = query.filter(LoadtestScenario.project_id == project_id)
        scenario = query.first()
        if not scenario:
            return None

        if req.name is not None:
            scenario.name = req.name.strip()
        if req.description is not None:
            scenario.description = req.description
        if req.test_type is not None:
            scenario.test_type = req.test_type
        if req.workload_type is not None:
            scenario.workload_type = req.workload_type
        if req.target_vus is not None:
            scenario.target_vus = req.target_vus
        if req.target_tps is not None:
            scenario.target_tps = req.target_tps
        if req.duration_minutes is not None:
            scenario.duration_minutes = req.duration_minutes
        if req.stages is not None:
            scenario.stages_json = req.stages
        if req.scripts_distribution is not None:
            scenario.scripts_distribution_json = req.scripts_distribution
        if req.sla_class_ids is not None:
            scenario.sla_class_ids = req.sla_class_ids
        if req.agent_allocation_mode is not None:
            scenario.agent_allocation_mode = req.agent_allocation_mode
        if req.circuit_breaker is not None:
            scenario.circuit_breaker_json = req.circuit_breaker
        if req.startup_duration is not None or req.teardown_duration is not None:
            current_cb = dict(scenario.circuit_breaker_json or {})
            if req.startup_duration is not None:
                current_cb["startup_duration"] = req.startup_duration
            if req.teardown_duration is not None:
                current_cb["teardown_duration"] = req.teardown_duration
            scenario.circuit_breaker_json = current_cb

        scenario.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(scenario)
        return cls._to_dto(scenario)

    @classmethod
    def delete_scenario(cls, db: Session, scenario_id: uuid.UUID, project_id: Optional[uuid.UUID] = None) -> bool:
        query = db.query(LoadtestScenario).filter(LoadtestScenario.id == scenario_id)
        if project_id:
            query = query.filter(LoadtestScenario.project_id == project_id)
        scenario = query.first()
        if not scenario:
            return False
        db.delete(scenario)
        db.commit()
        return True

    @classmethod
    def get_default_stages(cls, test_type: str, target_vus: int = 100, duration_minutes: int = 15) -> List[Dict[str, Any]]:
        """Liefert praxiserprobte Lastkurven-Stufen für k6 anhand des gewählten Testmusters."""
        if test_type == "smoke":
            return [
                {"duration": "1m", "target": min(target_vus, 5)},
                {"duration": "1m", "target": min(target_vus, 5)},
                {"duration": "30s", "target": 0}
            ]
        elif test_type == "stress":
            # 4 Stufen: 25%, 50%, 100%, 150% des Target-Werts
            step1 = max(1, int(target_vus * 0.25))
            step2 = max(1, int(target_vus * 0.50))
            step3 = target_vus
            step4 = max(1, int(target_vus * 1.50))
            return [
                {"duration": "2m", "target": step1},
                {"duration": "3m", "target": step1},
                {"duration": "2m", "target": step2},
                {"duration": "3m", "target": step2},
                {"duration": "2m", "target": step3},
                {"duration": "5m", "target": step3},
                {"duration": "2m", "target": step4},
                {"duration": "3m", "target": step4},
                {"duration": "2m", "target": 0}
            ]
        elif test_type == "spike":
            base_vus = max(1, int(target_vus * 0.1))
            return [
                {"duration": "1m", "target": base_vus},
                {"duration": "30s", "target": target_vus},
                {"duration": "3m", "target": target_vus},
                {"duration": "30s", "target": base_vus},
                {"duration": "2m", "target": base_vus},
                {"duration": "30s", "target": 0}
            ]
        elif test_type == "soak":
            ramp_time = f"{max(2, duration_minutes // 10)}m"
            hold_time = f"{max(5, duration_minutes - 4)}m"
            return [
                {"duration": ramp_time, "target": target_vus},
                {"duration": hold_time, "target": target_vus},
                {"duration": "2m", "target": 0}
            ]
        else: # baseline / standard
            ramp_up = f"{max(1, duration_minutes // 4)}m"
            hold = f"{max(2, duration_minutes // 2)}m"
            ramp_down = f"{max(1, duration_minutes // 4)}m"
            return [
                {"duration": ramp_up, "target": target_vus},
                {"duration": hold, "target": target_vus},
                {"duration": ramp_down, "target": 0}
            ]

    @classmethod
    def _get_resource_weighting_config(cls, db: Session) -> Dict[str, Any]:
        """Liest die dynamische Ressourcen-Gewichtung aus den gespeicherten Benutzereinstellungen aus."""
        cfg = {}
        try:
            settings_obj = db.query(UserSettings).first()
            if settings_obj and settings_obj.settings_json:
                cfg = settings_obj.settings_json.get("resource_weighting", {})
        except Exception as e:
            print("[LoadtestScenarioService] Konnte Ressourcen-Gewichtung nicht aus DB laden:", e)

        return {
            "k6_ram_per_vu_mb": float(cfg.get("k6_ram_per_vu_mb", 3.0)),
            "k6_base_ram_mb": float(cfg.get("k6_base_ram_mb", 64.0)),
            "k6_cpu_per_vu": float(cfg.get("k6_cpu_per_vu", 0.001)),
            "k6_base_cpu": float(cfg.get("k6_base_cpu", 0.1)),
            "jmeter_ram_per_vu_mb": float(cfg.get("jmeter_ram_per_vu_mb", 25.0)),
            "jmeter_base_ram_mb": float(cfg.get("jmeter_base_ram_mb", 512.0)),
            "jmeter_cpu_per_vu": float(cfg.get("jmeter_cpu_per_vu", 0.005)),
            "jmeter_base_cpu": float(cfg.get("jmeter_base_cpu", 0.5)),
            "tdm_pacing_seconds": float(cfg.get("tdm_pacing_seconds", 5.0)),
            "tdm_pacing_factor": float(cfg.get("tdm_pacing_factor", 0.5)),
            "default_agent_capacity_vus": int(cfg.get("default_agent_capacity_vus", 5000))
        }

    @classmethod
    def calculate_capacity_preview(
        cls, db: Session, project_id: uuid.UUID, req: ScenarioCapacityPreviewRequest
    ) -> ScenarioCapacityPreviewResponse:
        """
        Berechnet den geschätzten Ressourcenbedarf (RAM, CPU) unter Berücksichtigung
        der konfigurierten Executor-Gewichtung (k6 vs JMeter) und gleicht ihn mit den Cluster-Agenten ab.
        Prüft gleichzeitig das Testdaten-Budget (Unique Values).
        """
        rw = cls._get_resource_weighting_config(db)

        scripts = [
            s for s in (req.scripts_distribution or [])
            if not (s.get("script_name") or "").lower().endswith((".har", ".recipe.json", ".events.json", ".manifest.json"))
        ]
        total_vus = req.target_vus
        duration_sec = req.duration_minutes * 60

        jmeter_count = 0
        k6_count = 0
        weighted_ram_mb = 0.0
        weighted_cpu_cores = 0.0

        warnings: List[str] = []

        # 1. Scripts analysieren & Ressourcen gewichten anhand Konfiguration
        total_weight = sum(int(s.get("weight", 100)) for s in scripts) or 100

        for s in scripts:
            weight = int(s.get("weight", 100))
            share = weight / total_weight
            script_vus = int(total_vus * share)
            engine = s.get("engine", "k6").lower()

            if "jmeter" in engine or s.get("script_name", "").endswith(".jmx"):
                jmeter_count += 1
                # JMeter: Konfigurierbare Werte pro Thread und JVM Base
                weighted_ram_mb += script_vus * rw["jmeter_ram_per_vu_mb"] + rw["jmeter_base_ram_mb"]
                weighted_cpu_cores += script_vus * rw["jmeter_cpu_per_vu"] + rw["jmeter_base_cpu"]
            else:
                k6_count += 1
                # k6: Konfigurierbare Werte pro VU und Go Base
                weighted_ram_mb += script_vus * rw["k6_ram_per_vu_mb"] + rw["k6_base_ram_mb"]
                weighted_cpu_cores += script_vus * rw["k6_cpu_per_vu"] + rw["k6_base_cpu"]

        # 2. Verfügbare Agenten laden
        agents = (
            db.query(RegisteredAgent)
            .filter(RegisteredAgent.status.in_(["ONLINE", "ACTIVE"]))
            .all()
        )
        available_count = len(agents)

        allocation_plan = []
        if available_count > 0:
            vus_per_agent = total_vus // available_count
            remainder = total_vus % available_count

            for idx, a in enumerate(agents):
                node_vus = vus_per_agent + (1 if idx < remainder else 0)
                node_ram_needed = int((weighted_ram_mb / total_vus) * node_vus) if total_vus > 0 else 0

                # Check gegen Agent-Kapazität aus Konfiguration
                cap = a.capacity_vus or rw["default_agent_capacity_vus"]
                if node_vus > cap:
                    warnings.append(f"Agent '{a.name or a.id[:8]}' überschreitet mit {node_vus} VUs die Kapazität ({cap} VUs).")

                allocation_plan.append({
                    "agent_id": a.id,
                    "agent_name": a.name or f"Node-{a.id[:6]}",
                    "ip": a.ip_address,
                    "allocated_vus": node_vus,
                    "estimated_ram_mb": node_ram_needed,
                    "capacity_vus": cap
                })
        else:
            warnings.append("Keine aktiven Cluster-Agenten online! Ausführung erfolgt im lokalen Fallback-Modus.")
            allocation_plan.append({
                "agent_id": "local",
                "agent_name": "Lokaler Embedded Runner",
                "ip": "127.0.0.1",
                "allocated_vus": total_vus,
                "estimated_ram_mb": int(weighted_ram_mb),
                "capacity_vus": 1000
            })

        # 3. Testdaten-Budget prüfen (Data Pools)
        data_pools_budget = []
        try:
            pools = db.query(DataPool).all()
            for p in pools:
                unique_cols = [c for c in p.columns if c.data_type == "unique"]
                if unique_cols:
                    for uc in unique_cols:
                        items = uc.total_items or 0
                        # Konfigurierbares Pacing und Faktor
                        est_needed = int(total_vus * (duration_sec / max(0.1, rw["tdm_pacing_seconds"])) * rw["tdm_pacing_factor"])
                        is_sufficient = items >= est_needed
                        data_pools_budget.append({
                            "pool_name": p.name,
                            "column_name": uc.column_name,
                            "available_count": items,
                            "estimated_needed": est_needed,
                            "is_sufficient": is_sufficient
                        })
                        if not is_sufficient:
                            warnings.append(
                                f"Testdaten-Mangel in Pool '{p.name}', Spalte '{uc.column_name}': "
                                f"Vorhanden: {items}, Geschätzt benötigt: ca. {est_needed}!"
                            )
        except Exception as e:
            print("[CapacityPreview] TDM Check Fehler:", e)

        return ScenarioCapacityPreviewResponse(
            total_vus=total_vus,
            estimated_ram_mb=max(64, int(weighted_ram_mb)),
            estimated_cpu_cores=round(max(0.2, weighted_cpu_cores), 2),
            jmeter_scripts_count=jmeter_count,
            k6_scripts_count=k6_count,
            available_agents_count=available_count,
            allocation_plan=allocation_plan,
            data_pools_budget=data_pools_budget,
            warnings=warnings
        )

    @classmethod
    def _to_dto(cls, s: LoadtestScenario) -> LoadtestScenarioDTO:
        clean_dist = [
            item for item in (s.scripts_distribution_json or [])
            if not (item.get("script_name") or "").lower().endswith((".har", ".recipe.json", ".events.json", ".manifest.json"))
        ]
        cb = s.circuit_breaker_json or {}
        return LoadtestScenarioDTO(
            id=s.id,
            project_id=s.project_id,
            name=s.name,
            description=s.description,
            test_type=s.test_type,
            workload_type=s.workload_type,
            target_vus=s.target_vus,
            target_tps=s.target_tps,
            duration_minutes=s.duration_minutes,
            startup_duration=cb.get("startup_duration", "2m") if isinstance(cb, dict) else "2m",
            teardown_duration=cb.get("teardown_duration", "2m") if isinstance(cb, dict) else "2m",
            stages=s.stages_json or [],
            scripts_distribution=clean_dist,
            sla_class_ids=s.sla_class_ids or [],
            agent_allocation_mode=s.agent_allocation_mode or "auto",
            circuit_breaker=cb,
            created_at=s.created_at,
            updated_at=s.updated_at
        )
