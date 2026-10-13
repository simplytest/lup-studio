import os
import shutil
import json
import subprocess
from pathlib import Path
from typing import Tuple, Dict, Any, Optional

K6_STARTER_TEMPLATE = """import http from 'k6/http';
import { check, group, sleep } from 'k6';

// 1. TEST-KONFIGURATION & SCHWELLENWERTE
export const options = {
  stages: [
    { duration: '30s', target: 20 },
    { duration: '1m', target: 20 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
  },
};

// 2. SETUP (INITIALISIERUNG): Wird EINMALIG vor dem Teststart ausgeführt
export function setup() {
  console.log('🚀 [SETUP] Initialisierung des Testlaufs...');
  return {
    testStartedAt: new Date().toISOString(),
  };
}

// 3. TEST-BODY (HAUPTTEIL): Der eigentliche Test, wird von den VUs wiederholt ausgeführt
export default function (data) {
  group('Step 01 - API Healthcheck', function () {
    const res = http.get('https://test.k6.io');
    check(res, {
      'status is 200': (r) => r.status === 200,
    });
    sleep(1);
  });
}

// 4. TEARDOWN (CLEANUP): Wird EINMALIG nach Abschluss des Testlaufs ausgeführt
export function teardown(data) {
  console.log(`🏁 [TEARDOWN] Testlauf beendet. Start war: ${data.testStartedAt}`);
}
"""

JMETER_STARTER_TEMPLATE = """<?xml version="1.0" encoding="UTF-8"?>
<jmeterTestPlan version="1.2" properties="5.0" jmeter="5.6.3">
  <hashTree>
    <TestPlan guiclass="TestPlanGui" testclass="TestPlan" testname="Test Plan" enabled="true">
      <stringProp name="TestPlan.comments">Erstellt mit luprunner Studio</stringProp>
      <boolProp name="TestPlan.functional_mode">false</boolProp>
      <boolProp name="TestPlan.tearDown_on_shutdown">true</boolProp>
      <boolProp name="TestPlan.serialize_threadgroups">false</boolProp>
    </TestPlan>
    <hashTree/>
  </hashTree>
</jmeterTestPlan>
"""

GITIGNORE_TEMPLATE = """.DS_Store
node_modules/
*.log
tmp/
.env
"""

class GitWorkspaceService:
    @staticmethod
    def sanitize_folder_name(name: str) -> str:
        clean = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in name.strip())
        return clean or "project"

    @classmethod
    def initialize_project_workspace(
        cls,
        base_workspace_path: str,
        project_name: str,
        engine_type: str = "k6",
        description: str = ""
    ) -> Tuple[Path, str, str]:
        """
        Initialisiert ein physisches Projektverzeichnis mit Git Repository auf der Festplatte.
        Gibt (project_path, default_script_name, default_script_content) zurück.
        """
        expanded_base = Path(os.path.expanduser(base_workspace_path)).resolve()
        safe_name = cls.sanitize_folder_name(project_name)
        project_dir = expanded_base / safe_name

        # Falls Ordner schon existiert, Zähler anhängen
        counter = 1
        original_dir = project_dir
        while project_dir.exists():
            project_dir = expanded_base / f"{original_dir.name}_{counter}"
            counter += 1

        project_dir.mkdir(parents=True, exist_ok=True)

        # 1. Git Repository initialisieren
        try:
            subprocess.run(["git", "init", "-b", "main"], cwd=str(project_dir), check=True, capture_output=True)
            subprocess.run(["git", "config", "user.name", "luprunner"], cwd=str(project_dir), check=True, capture_output=True)
            subprocess.run(["git", "config", "user.email", "studio@luprunner.internal"], cwd=str(project_dir), check=True, capture_output=True)
        except Exception as e:
            print(f"[GitWorkspaceService] Warnung: Git init fehlgeschlagen: {e}")

        # 2. .gitignore
        (project_dir / ".gitignore").write_text(GITIGNORE_TEMPLATE, encoding="utf-8")

        # 3. README.md
        readme_content = f"# {project_name}\n\n{description or 'Enterprise Lasttest-Projekt'}\n\n- **Engine:** {engine_type.upper()}\n- **Erstellt mit:** luprunner Studio\n"
        (project_dir / "README.md").write_text(readme_content, encoding="utf-8")

        # 4. config.json
        config_content = f'{{\n  "name": "{project_name}",\n  "engine": "{engine_type}",\n  "target_vus": 1,\n  "duration": "1m"\n}}\n'
        (project_dir / "config.json").write_text(config_content, encoding="utf-8")

        # 5. Starter-Skript & recordings-Ordner anlegen
        if engine_type == "jmeter":
            script_name = "test_plan.jmx"
            script_content = JMETER_STARTER_TEMPLATE
        else:
            script_name = "main.js"
            script_content = K6_STARTER_TEMPLATE

        (project_dir / script_name).write_text(script_content, encoding="utf-8")

        # Standardordner für Aufzeichnungen anlegen
        recordings_dir = project_dir / "recordings"
        recordings_dir.mkdir(parents=True, exist_ok=True)
        (recordings_dir / ".gitkeep").touch()

        # 6. Initialer Git Commit
        try:
            subprocess.run(["git", "add", "."], cwd=str(project_dir), check=True, capture_output=True)
            subprocess.run(["git", "commit", "-m", f"Initial commit: luprunner Project '{project_name}'"], cwd=str(project_dir), check=True, capture_output=True)
        except Exception as e:
            print(f"[GitWorkspaceService] Warnung: Initialer Git Commit fehlgeschlagen: {e}")

        return project_dir, script_name, script_content

    @classmethod
    def save_script_file(
        cls,
        local_disk_path: str,
        script_name: str,
        content: str,
        subfolder: str = None,
        commit_msg: str = None
    ) -> bool:
        """
        Speichert ein Skript im physischen Projektordner (oder Unterordner) und erzeugt einen Git-Commit.
        """
        if not local_disk_path:
            return False
        p = Path(os.path.expanduser(local_disk_path)).resolve()
        if not p.exists():
            p.mkdir(parents=True, exist_ok=True)
        target_dir = (p / subfolder) if subfolder else p
        target_dir.mkdir(parents=True, exist_ok=True)

        file_path = target_dir / script_name
        file_path.write_text(content, encoding="utf-8")
        try:
            subprocess.run(["git", "add", "-A"], cwd=str(p), check=True, capture_output=True)
            msg = commit_msg or f"Update script {script_name}"
            subprocess.run(["git", "commit", "-m", msg], cwd=str(p), check=True, capture_output=True)
            return True
        except Exception as e:
            print(f"[GitWorkspaceService] Git commit notice: {e}")
            return True

    @classmethod
    def rename_script_files(
        cls,
        local_disk_path: str,
        old_name: str,
        new_name: str,
        subfolder: str = None
    ) -> bool:
        """
        Benennt ein Skript und eine ggf. dazugehörige Begleit-HAR-Datei im physischen
        Workspace (oder Unterordner) um und führt einen Git-Commit durch.
        """
        if not local_disk_path or not old_name or not new_name or old_name == new_name:
            return False
        p = Path(os.path.expanduser(local_disk_path)).resolve()
        if not p.exists():
            return False

        target_dir = (p / subfolder) if subfolder else p
        old_script_path = (target_dir / old_name) if (target_dir / old_name).exists() else (p / old_name)
        new_script_path = target_dir / new_name

        renamed_any = False

        # 1. Skript-Datei umbenennen
        if old_script_path.exists():
            try:
                old_script_path.rename(new_script_path)
                renamed_any = True
            except Exception as e:
                print(f"[GitWorkspaceService] Fehler beim Umbenennen des Skripts {old_name}: {e}")

        # 2. Begleitende Companion-Dateien (.original.har, .events.json, .har.manifest.json, .har.recipe.json, .har) umbenennen
        old_stem = Path(old_name).stem
        new_stem = Path(new_name).stem
        
        companion_suffixes = [".original.har", ".events.json", ".har.manifest.json", ".har.recipe.json", ".har"]
        for suff in companion_suffixes:
            old_comp = (target_dir / f"{old_stem}{suff}") if (target_dir / f"{old_stem}{suff}").exists() else (p / f"{old_stem}{suff}")
            new_comp = target_dir / f"{new_stem}{suff}"
            if old_comp.exists() and old_comp != new_comp and old_comp != old_script_path:
                try:
                    old_comp.rename(new_comp)
                    renamed_any = True
                except Exception as e:
                    print(f"[GitWorkspaceService] Fehler beim Umbenennen der Begleitdatei {old_comp.name}: {e}")

        # 3. Falls .har.recipe.json existiert: Referenz im Rezept aktualisieren
        recipe_file = target_dir / f"{new_stem}.har.recipe.json"
        if not recipe_file.exists():
            recipe_file = p / f"{new_stem}.har.recipe.json"
        if recipe_file.exists():
            try:
                import json
                with open(recipe_file, "r", encoding="utf-8") as rf:
                    recipe_data = json.load(rf)
                modified = False
                if recipe_data.get("target_script_name") == old_name:
                    recipe_data["target_script_name"] = new_name
                    modified = True
                if recipe_data.get("source_har_file") == old_name:
                    recipe_data["source_har_file"] = new_name
                    modified = True
                if recipe_data.get("source_har_name") == old_name:
                    recipe_data["source_har_name"] = new_name
                    modified = True
                if modified:
                    with open(recipe_file, "w", encoding="utf-8") as wf:
                        json.dump(recipe_data, wf, indent=2, ensure_ascii=False)
            except Exception as e:
                print(f"[GitWorkspaceService] Fehler beim Aktualisieren des Rezept-JSON: {e}")

        # 4. Git add & commit
        if renamed_any:
            try:
                subprocess.run(["git", "add", "-A"], cwd=str(p), check=True, capture_output=True)
                msg = f"Rename script {old_name} to {new_name}"
                subprocess.run(["git", "commit", "-m", msg], cwd=str(p), check=True, capture_output=True)
            except Exception as e:
                print(f"[GitWorkspaceService] Git commit notice: {e}")

        return renamed_any

    @classmethod
    def move_script_file(
        cls,
        local_disk_path: str,
        script_name: str,
        old_subfolder: str = None,
        new_subfolder: str = None
    ) -> bool:
        """
        Verschiebt ein Skript und dessen Begleit-HAR-Datei ('Schatten') in einen anderen Ordner
        und committet in Git.
        """
        if not local_disk_path or not script_name:
            return False
        p = Path(os.path.expanduser(local_disk_path)).resolve()
        if not p.exists():
            return False

        old_dir = (p / old_subfolder) if old_subfolder else p
        new_dir = (p / new_subfolder) if new_subfolder else p
        new_dir.mkdir(parents=True, exist_ok=True)

        if old_dir == new_dir:
            return False

        moved_any = False
        old_script_path = (old_dir / script_name) if (old_dir / script_name).exists() else (p / script_name)
        if old_script_path.exists():
            try:
                target_script = new_dir / script_name
                old_script_path.rename(target_script)
                moved_any = True
            except Exception as e:
                print(f"[GitWorkspaceService] Fehler beim Verschieben von {script_name}: {e}")

        stem = Path(script_name).stem
        old_har_path = (old_dir / f"{stem}.har") if (old_dir / f"{stem}.har").exists() else (p / f"{stem}.har")
        if old_har_path.exists():
            try:
                target_har = new_dir / f"{stem}.har"
                old_har_path.rename(target_har)
                moved_any = True
            except Exception as e:
                print(f"[GitWorkspaceService] Fehler beim Verschieben der Begleit-HAR {old_har_path.name}: {e}")

        if moved_any:
            try:
                subprocess.run(["git", "add", "-A"], cwd=str(p), check=True, capture_output=True)
                dest_label = new_subfolder or "root"
                subprocess.run(["git", "commit", "-m", f"Move script {script_name} to {dest_label}"], cwd=str(p), check=True, capture_output=True)
            except Exception as e:
                print(f"[GitWorkspaceService] Git commit notice: {e}")

        return moved_any

    @classmethod
    def delete_script_files(
        cls,
        local_disk_path: str,
        script_name: str,
        subfolder: str = None
    ) -> bool:
        """
        Löscht ein Skript und alle Begleitdateien (.har, .original.har, .events.json, .har.manifest.json)
        von der Festplatte und committet in Git.
        """
        if not local_disk_path or not script_name:
            return False
        p = Path(os.path.expanduser(local_disk_path)).resolve()
        if not p.exists():
            return False

        target_dir = (p / subfolder) if subfolder else p
        deleted_any = False

        script_path = (target_dir / script_name) if (target_dir / script_name).exists() else (p / script_name)
        if script_path.exists():
            try:
                script_path.unlink()
                deleted_any = True
            except Exception as e:
                print(f"[GitWorkspaceService] Fehler beim Löschen von {script_name}: {e}")

        stem = Path(script_name).stem
        for comp_name in [
            f"{stem}.har",
            f"{stem}.original.har",
            f"{stem}.events.json",
            f"{stem}.har.manifest.json"
        ]:
            comp_path = (target_dir / comp_name) if (target_dir / comp_name).exists() else (p / comp_name)
            if comp_path.exists():
                try:
                    comp_path.unlink()
                    deleted_any = True
                except Exception as e:
                    print(f"[GitWorkspaceService] Fehler beim Löschen von {comp_path.name}: {e}")

        if deleted_any:
            try:
                subprocess.run(["git", "add", "-A"], cwd=str(p), check=True, capture_output=True)
                subprocess.run(["git", "commit", "-m", f"Delete script {script_name} and companions"], cwd=str(p), check=True, capture_output=True)
            except Exception as e:
                print(f"[GitWorkspaceService] Git commit notice: {e}")

        return deleted_any

    @classmethod
    def delete_multiple_scripts_files(
        cls,
        local_disk_path: str,
        scripts_info: list
    ) -> bool:
        """
        Löscht mehrere Skripte und all ihre Begleitdateien in einem Durchlauf mit einem einzigen Git-Commit.
        scripts_info = [{"name": "script1.js", "subfolder": None}, ...]
        """
        if not local_disk_path or not scripts_info:
            return False
        p = Path(os.path.expanduser(local_disk_path)).resolve()
        if not p.exists():
            return False

        deleted_any = False
        names_deleted = []

        for item in scripts_info:
            script_name = item.get("name")
            subfolder = item.get("subfolder")
            if not script_name:
                continue

            target_dir = (p / subfolder) if subfolder else p
            script_path = (target_dir / script_name) if (target_dir / script_name).exists() else (p / script_name)
            if script_path.exists():
                try:
                    script_path.unlink()
                    deleted_any = True
                    names_deleted.append(script_name)
                except Exception as e:
                    print(f"[GitWorkspaceService] Fehler beim Löschen von {script_name}: {e}")

            stem = Path(script_name).stem
            for comp_name in [
                f"{stem}.har",
                f"{stem}.original.har",
                f"{stem}.events.json",
                f"{stem}.har.manifest.json"
            ]:
                comp_path = (target_dir / comp_name) if (target_dir / comp_name).exists() else (p / comp_name)
                if comp_path.exists():
                    try:
                        comp_path.unlink()
                        deleted_any = True
                    except Exception as e:
                        print(f"[GitWorkspaceService] Fehler beim Löschen von {comp_path.name}: {e}")

        if deleted_any:
            try:
                subprocess.run(["git", "add", "-A"], cwd=str(p), check=True, capture_output=True)
                msg = f"Bulk delete {len(names_deleted)} scripts: {', '.join(names_deleted[:5])}"
                subprocess.run(["git", "commit", "-m", msg], cwd=str(p), check=True, capture_output=True)
            except Exception as e:
                print(f"[GitWorkspaceService] Git commit notice: {e}")

        return deleted_any

    @classmethod
    def synchronize_workspace(
        cls,
        db: Any,
        project: Any
    ) -> Dict[str, Any]:
        """
        Gleicht den physischen Workspace-Ordner auf der Festplatte bidirektional mit der PostgreSQL-Datenbank ab.
        - Registriert neue Ordner & Skripte von der Festplatte in der DB
        - Stellt Skripte aus der DB auf der Festplatte wieder her falls sie fehlen
        - Entfernt verwaiste Begleitdateien ohne Hauptskript
        - Verknüpft Companion-HARs mit Skripten
        """
        local_disk_path = (project.config_json or {}).get("local_disk_path")
        if not local_disk_path:
            return {"status": "no_disk_path", "synced": False}

        p = Path(os.path.expanduser(local_disk_path)).resolve()
        if not p.exists():
            p.mkdir(parents=True, exist_ok=True)
            try:
                subprocess.run(["git", "init", "-b", "main"], cwd=str(p), check=True, capture_output=True)
                subprocess.run(["git", "config", "user.name", "luprunner"], cwd=str(p), check=True, capture_output=True)
                subprocess.run(["git", "config", "user.email", "studio@luprunner.internal"], cwd=str(p), check=True, capture_output=True)
            except Exception:
                pass

        from src.backend.db.models import ProjectFolder, ProjectScript
        from src.backend.db.repositories.script_repo import ScriptRepository
        s_repo = ScriptRepository(db)

        # 1. Bestehende DB-Ordner nach relativem Pfad mappen
        db_folders = db.query(ProjectFolder).filter(ProjectFolder.project_id == project.id).all()
        folder_path_to_db = {}
        for f in db_folders:
            path_str = s_repo.get_folder_disk_path(f.id, project.id)
            folder_path_to_db[path_str] = f

        # 2. Physische Ordner auf Festplatte scannen & in DB anlegen falls neu
        ignored_dir_names = {".git", "node_modules", "testruns", "tmp", ".venv", "__pycache__"}

        # Standard-Ordner 'recordings' auf Festplatte und in DB sicherstellen
        rec_folder_disk = p / "recordings"
        rec_folder_disk.mkdir(parents=True, exist_ok=True)
        if not (rec_folder_disk / ".gitkeep").exists() and not any(rec_folder_disk.iterdir()):
            (rec_folder_disk / ".gitkeep").touch()

        if "recordings" not in folder_path_to_db:
            new_rec_f = s_repo.create_folder(project.id, "recordings", None)
            folder_path_to_db["recordings"] = new_rec_f

        for root, dirs, files in os.walk(str(p)):
            dirs[:] = [d for d in dirs if d not in ignored_dir_names and not d.startswith(".")]
            rel_dir = os.path.relpath(root, str(p))
            if rel_dir != ".":
                parts = rel_dir.replace("\\", "/").split("/")
                current_parent_id = None
                curr_path_accum = []
                for part in parts:
                    curr_path_accum.append(part)
                    accum_str = "/".join(curr_path_accum)
                    if accum_str not in folder_path_to_db:
                        new_f = s_repo.create_folder(project.id, part, current_parent_id)
                        folder_path_to_db[accum_str] = new_f
                        current_parent_id = new_f.id
                    else:
                        current_parent_id = folder_path_to_db[accum_str].id

        # 3. Alle Skripte in der DB laden
        db_scripts = db.query(ProjectScript).filter(ProjectScript.project_id == project.id).all()
        db_script_map = {}
        for s in db_scripts:
            key = (s.folder_id, s.name.lower())
            db_script_map[key] = s

        # 4. Physische Dateien auf Festplatte scannen
        script_extensions = {".js", ".jmx", ".ts", ".py", ".har"}
        companion_suffixes = {".original.har", ".events.json", ".har.manifest.json", ".har.recipe.json"}

        disk_scripts_found = set()
        active_stems = set()

        for root, dirs, files in os.walk(str(p)):
            dirs[:] = [d for d in dirs if d not in ignored_dir_names and not d.startswith(".")]
            rel_dir = os.path.relpath(root, str(p))
            rel_dir_clean = "" if rel_dir == "." else rel_dir.replace("\\", "/")
            current_folder = folder_path_to_db.get(rel_dir_clean) if rel_dir_clean else None
            curr_folder_id = current_folder.id if current_folder else None

            for file_name in files:
                if file_name.startswith(".") or file_name in ("config.json", "README.md", ".gitkeep"):
                    continue

                file_path = Path(root) / file_name
                stem = Path(file_name).stem

                # Begleitdateien prüfen
                is_companion = any(file_name.endswith(suff) for suff in companion_suffixes)
                # Standalone HAR im recordings-Ordner oder ohne Hauptskript ist eine vollwertige Projektdatei
                if file_name.endswith(".har") and not file_name.endswith(".original.har"):
                    is_standalone_har = (rel_dir_clean == "recordings") or not any((Path(root) / f"{stem}{ext}").exists() for ext in [".js", ".jmx"])
                    is_companion = not is_standalone_har

                # Hauptskript-Datei (.js, .jmx, .har, etc.)
                if any(file_name.endswith(ext) for ext in script_extensions) and not is_companion:
                    key = (curr_folder_id, file_name.lower())
                    disk_scripts_found.add(key)
                    active_stems.add(stem.lower())

                    # Zugehöriges Recipe oder Events finden
                    recipe_data = None
                    recipe_file = Path(root) / f"{stem}.har.recipe.json"
                    if recipe_file.exists():
                        try:
                            recipe_data = json.loads(recipe_file.read_text(encoding="utf-8"))
                        except Exception:
                            pass

                    events_str = None
                    events_file = Path(root) / f"{stem}.events.json"
                    if events_file.exists():
                        try:
                            events_str = events_file.read_text(encoding="utf-8")
                        except Exception:
                            pass

                    if key not in db_script_map:
                        try:
                            content = file_path.read_text(encoding="utf-8", errors="replace")
                        except Exception:
                            content = "// LuP imported script"

                        raw_har = content if file_name.endswith(".har") else None
                        if not raw_har:
                            for har_cand in [Path(root) / f"{stem}.original.har", Path(root) / f"{stem}.har"]:
                                if har_cand.exists():
                                    try:
                                        raw_har = har_cand.read_text(encoding="utf-8", errors="replace")
                                        break
                                    except Exception:
                                        pass

                        opts = {}
                        if recipe_data:
                            opts["har_recipe"] = recipe_data
                        if events_str:
                            opts["raw_events_json"] = events_str

                        created_s = s_repo.create_script(
                            project_id=project.id,
                            name=file_name,
                            content=content,
                            folder_id=curr_folder_id,
                            raw_har_content=raw_har,
                            script_options_json=opts
                        )
                        db_script_map[key] = created_s
                    else:
                        s_obj = db_script_map[key]
                        updated_opts = False
                        if recipe_data and s_obj.script_options_json.get("har_recipe") != recipe_data:
                            s_obj.script_options_json = {**(s_obj.script_options_json or {}), "har_recipe": recipe_data}
                            updated_opts = True
                        if events_str and s_obj.script_options_json.get("raw_events_json") != events_str:
                            s_obj.script_options_json = {**(s_obj.script_options_json or {}), "raw_events_json": events_str}
                            updated_opts = True

                        if file_name.endswith(".har") and not s_obj.raw_har_content:
                            s_obj.raw_har_content = s_obj.content
                            updated_opts = True
                        elif not s_obj.raw_har_content:
                            for har_cand in [Path(root) / f"{stem}.original.har", Path(root) / f"{stem}.har"]:
                                if har_cand.exists():
                                    try:
                                        s_obj.raw_har_content = har_cand.read_text(encoding="utf-8", errors="replace")
                                        updated_opts = True
                                        break
                                    except Exception:
                                        pass
                        if updated_opts:
                            db.commit()

        # 5. Skripte aus DB, die physisch auf der Festplatte fehlen, auf Disk wiederherstellen
        for key, s_obj in db_script_map.items():
            if key not in disk_scripts_found:
                folder_sub = s_repo.get_folder_disk_path(s_obj.folder_id, project.id) if s_obj.folder_id else None
                target_d = (p / folder_sub) if folder_sub else p
                target_d.mkdir(parents=True, exist_ok=True)
                s_file = target_d / s_obj.name
                if not s_file.exists():
                    try:
                        s_file.write_text(s_obj.content or "", encoding="utf-8")
                    except Exception as e:
                        print(f"[GitWorkspaceService] Restore error: {e}")

                if s_obj.raw_har_content:
                    s_stem = Path(s_obj.name).stem
                    har_file = target_d / f"{s_stem}.har"
                    orig_file = target_d / f"{s_stem}.original.har"
                    if not har_file.exists():
                        try:
                            har_file.write_text(s_obj.raw_har_content, encoding="utf-8")
                        except Exception:
                            pass
                    if not orig_file.exists():
                        try:
                            orig_file.write_text(s_obj.raw_har_content, encoding="utf-8")
                        except Exception:
                            pass
                active_stems.add(Path(s_obj.name).stem.lower())

        # 6. Verwaiste Companion-Dateien (.original.har, .events.json, etc.) löschen wenn Hauptskript nicht existiert
        for root, dirs, files in os.walk(str(p)):
            dirs[:] = [d for d in dirs if d not in ignored_dir_names and not d.startswith(".")]
            for file_name in files:
                if any(file_name.endswith(suff) for suff in companion_suffixes) or file_name.endswith(".har"):
                    f_stem = file_name
                    for suff in [".original.har", ".events.json", ".har.manifest.json", ".har"]:
                        if f_stem.endswith(suff):
                            f_stem = f_stem[:-len(suff)]
                            break
                    if f_stem.lower() not in active_stems:
                        try:
                            (Path(root) / file_name).unlink()
                        except Exception:
                            pass

        # 7. Git Änderungen committen falls nötig
        try:
            status_proc = subprocess.run(["git", "status", "--porcelain"], cwd=str(p), capture_output=True, text=True)
            if status_proc.stdout and status_proc.stdout.strip():
                subprocess.run(["git", "add", "-A"], cwd=str(p), check=True, capture_output=True)
                subprocess.run(["git", "commit", "-m", "Sync workspace with database"], cwd=str(p), check=True, capture_output=True)
        except Exception as e:
            print(f"[GitWorkspaceService] Git sync notice: {e}")

        return {"status": "ok", "synced": True}


    @classmethod
    def rename_project_workspace(
        cls,
        current_disk_path: str,
        new_project_name: str,
        description: str = ""
    ) -> Optional[Path]:
        """
        Benennt den physischen Projektordner auf der Festplatte um,
        aktualisiert darin config.json und README.md, und committet in Git.
        Gibt den neuen Path zurück.
        """
        if not current_disk_path or not new_project_name:
            return None

        old_dir = Path(os.path.expanduser(current_disk_path)).resolve()
        if not old_dir.exists():
            return None

        parent_dir = old_dir.parent
        new_folder_name = cls.sanitize_folder_name(new_project_name)
        new_dir = parent_dir / new_folder_name

        # Falls der neue Zielordner bereits existiert und nicht der aktuelle ist
        if new_dir.exists() and new_dir != old_dir:
            counter = 1
            while (parent_dir / f"{new_folder_name}_{counter}").exists():
                counter += 1
            new_dir = parent_dir / f"{new_folder_name}_{counter}"

        if new_dir != old_dir:
            try:
                old_dir.rename(new_dir)
            except Exception as e:
                print(f"[GitWorkspaceService] Fehler beim Umbenennen des Projektordners: {e}")
                return old_dir

        # 1. config.json im Projektordner aktualisieren
        cfg_file = new_dir / "config.json"
        if cfg_file.exists():
            try:
                cfg_data = json.loads(cfg_file.read_text(encoding="utf-8"))
                cfg_data["name"] = new_project_name
                cfg_file.write_text(json.dumps(cfg_data, indent=2, ensure_ascii=False), encoding="utf-8")
            except Exception as e:
                print(f"[GitWorkspaceService] Fehler beim Aktualisieren von config.json: {e}")

        # 2. README.md Header aktualisieren
        readme_file = new_dir / "README.md"
        if readme_file.exists():
            try:
                lines = readme_file.read_text(encoding="utf-8").splitlines()
                if lines and lines[0].startswith("# "):
                    lines[0] = f"# {new_project_name}"
                    readme_file.write_text("\n".join(lines) + "\n", encoding="utf-8")
            except Exception as e:
                print(f"[GitWorkspaceService] Fehler beim Aktualisieren von README.md: {e}")

        # 3. Git commit
        try:
            subprocess.run(["git", "add", "-A"], cwd=str(new_dir), check=True, capture_output=True)
            subprocess.run(["git", "commit", "-m", f"Rename project to '{new_project_name}'"], cwd=str(new_dir), check=True, capture_output=True)
        except Exception as e:
            print(f"[GitWorkspaceService] Git commit notice: {e}")

        return new_dir

    @classmethod
    def delete_project_workspace(cls, local_disk_path: str) -> bool:
        """
        Löscht das physische Projektverzeichnis von der Festplatte.
        """
        if not local_disk_path:
            return False
        p = Path(os.path.expanduser(local_disk_path)).resolve()
        if not p.exists() or not p.is_dir():
            return False

        try:
            shutil.rmtree(p)
            return True
        except Exception as e:
            print(f"[GitWorkspaceService] Fehler beim Löschen des Projektverzeichnisses: {e}")
            return False

    @classmethod
    def create_folder(cls, local_disk_path: str, folder_name: str) -> bool:
        """
        Erstellt einen physischen Unterordner im Workspace und sichert ihn in Git.
        """
        if not local_disk_path or not folder_name:
            return False
        p = Path(os.path.expanduser(local_disk_path)).resolve()
        if not p.exists():
            return False

        folder_dir = p / folder_name
        folder_dir.mkdir(parents=True, exist_ok=True)
        gitkeep = folder_dir / ".gitkeep"
        if not gitkeep.exists():
            gitkeep.touch()

        try:
            subprocess.run(["git", "add", folder_name], cwd=str(p), check=True, capture_output=True)
            subprocess.run(["git", "commit", "-m", f"Create folder {folder_name}"], cwd=str(p), check=True, capture_output=True)
            return True
        except Exception as e:
            print(f"[GitWorkspaceService] Git commit notice: {e}")
            return True

    @classmethod
    def rename_folder(cls, local_disk_path: str, old_name: str, new_name: str) -> bool:
        """
        Benennt einen physischen Unterordner im Workspace um und committet in Git.
        """
        if not local_disk_path or not old_name or not new_name or old_name == new_name:
            return False
        p = Path(os.path.expanduser(local_disk_path)).resolve()
        if not p.exists():
            return False

        old_dir = p / old_name
        new_dir = p / new_name
        if not old_dir.exists():
            return False

        try:
            old_dir.rename(new_dir)
            subprocess.run(["git", "add", "-A"], cwd=str(p), check=True, capture_output=True)
            subprocess.run(["git", "commit", "-m", f"Rename folder {old_name} to {new_name}"], cwd=str(p), check=True, capture_output=True)
            return True
        except Exception as e:
            print(f"[GitWorkspaceService] Fehler beim Umbenennen von Ordner {old_name}: {e}")
            return False

    @classmethod
    def delete_folder(cls, local_disk_path: str, folder_name: str) -> bool:
        """
        Löscht einen physischen Unterordner im Workspace und committet in Git.
        """
        if not local_disk_path or not folder_name:
            return False
        p = Path(os.path.expanduser(local_disk_path)).resolve()
        if not p.exists():
            return False

        folder_dir = p / folder_name
        if not folder_dir.exists():
            return False

        try:
            shutil.rmtree(folder_dir)
            subprocess.run(["git", "add", "-A"], cwd=str(p), check=True, capture_output=True)
            subprocess.run(["git", "commit", "-m", f"Delete folder {folder_name}"], cwd=str(p), check=True, capture_output=True)
            return True
        except Exception as e:
            print(f"[GitWorkspaceService] Fehler beim Löschen von Ordner {folder_name}: {e}")
            return False


