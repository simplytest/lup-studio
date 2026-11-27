import os
import shutil
import json
import hashlib
import subprocess
import tempfile
import uuid
from pathlib import Path
from typing import Tuple, Dict, Any, Optional, List

from src.backend.services.workspace_manifest_service import normalize_manifest, update_git_state
from src.backend.services.har_service import ENTRIES_DIR_SUFFIX, split_har_entries

TRASH_DIR_NAME = ".trash"
TRASH_ENTRIES_DIR_NAME = ".entries"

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
.trash/
"""

README_TEMPLATE = """# {project_name}

luprunner Lasttest-Workspace.

- Engine: {engine_type}
- Struktur: `recordings/`, `recipes/`, `flows/`, `scripts/`, `requests/`, `testdata_local/`, `runs_local/`, `runs/`
- Zentraler Index: `workspace.json` (Schema 4.0) – technische Felder + Anzeigename, keine Rohdaten.
- Git ist die Quelle der Wahrheit fuer alle Workspace-Dateien.
- Geloeschte Artefakte liegen reversibel unter `.trash/` (nicht versioniert).

{description}
"""

STANDARD_WORKSPACE_FOLDERS = (
    "recordings",
    "recipes",
    "flows",
    "scripts",
    "requests",
    "requirements",
    "testdata_local",
    "runs_local",
    "runs",
)

PRIMARY_STANDARD_FOLDERS = {
    "recordings",
    "recipes",
    "flows",
    "scripts",
    "requests",
}

class GitWorkspaceService:
    @staticmethod
    def sanitize_folder_name(name: str) -> str:
        clean = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in name.strip())
        return clean or "project"

    @staticmethod
    def run_git(
        repo_path: str,
        args: List[str],
        check: bool = True,
        timeout: Optional[float] = None,
    ) -> subprocess.CompletedProcess:
        """
        Fuehrt einen Git-Befehl im Repository aus. Zentraler Helfer aller Services.

        `timeout` (Sekunden) begrenzt netznahe Aufrufe (z. B. `ls-remote`), damit
        der Offline-Fall schnell und ohne Blockieren erkannt wird.
        """
        cmd = ["git", "-C", str(repo_path)] + list(args)
        try:
            result = subprocess.run(cmd, capture_output=True, text=True, errors="replace", timeout=timeout)
        except subprocess.TimeoutExpired:
            if check:
                raise RuntimeError(f"Git Timeout nach {timeout}s: {' '.join(args)}")
            return subprocess.CompletedProcess(cmd, 124, "", "timeout")
        if check and result.returncode != 0:
            err = result.stderr.strip() or result.stdout.strip() or f"Exit Code {result.returncode}"
            raise RuntimeError(f"Git Fehler: {err}")
        return result

    @classmethod
    def get_standard_workspace_folders(cls) -> Tuple[str, ...]:
        return STANDARD_WORKSPACE_FOLDERS

    @staticmethod
    def sha256_of_bytes(data: bytes) -> str:
        """Liefert den SHA-256-Inhalts-Hash als Hex-String."""
        return hashlib.sha256(data).hexdigest()

    @classmethod
    def sha256_of_file(cls, file_path: Path) -> Optional[str]:
        """SHA-256 einer physischen Datei; None, wenn nicht lesbar."""
        try:
            return cls.sha256_of_bytes(file_path.read_bytes())
        except Exception:
            return None

    @classmethod
    def find_artifact_path(cls, workspace_path: Path, file_name: str) -> Optional[Path]:
        """Findet eine physische Artefakt-Datei im Workspace (ohne `.git`/`.trash`)."""
        if not file_name:
            return None
        for candidate in workspace_path.rglob(file_name):
            parts = candidate.parts
            if any(part in (".git", TRASH_DIR_NAME) for part in parts):
                continue
            if candidate.is_file():
                return candidate
        return None

    @classmethod
    def trash_dir(cls, workspace_path: Path) -> Path:
        """Liefert das (noch nicht notwendigerweise existierende) `.trash/`-Verzeichnis."""
        return workspace_path / TRASH_DIR_NAME

    @classmethod
    def move_to_trash(
        cls,
        workspace_path: Path,
        target: Path,
        entry_kind: Optional[str] = None,
    ) -> Optional[Path]:
        """
        Verschiebt eine Datei oder einen Ordner reversibel nach `.trash/`.
        Der relative Pfad bleibt im Trash als Unterstruktur erhalten; bei
        Namenskollision wird ein Zeitstempel-Suffix ergaenzt.
        """
        if not target.exists():
            return None
        trash_root = cls.trash_dir(workspace_path)
        trash_root.mkdir(parents=True, exist_ok=True)
        try:
            rel = target.resolve().relative_to(workspace_path.resolve())
        except ValueError:
            rel = Path(target.name)
        destination = trash_root / rel
        destination.parent.mkdir(parents=True, exist_ok=True)
        if destination.exists():
            stamp = subprocess.run(
                ["date", "+%Y%m%d-%H%M%S"], capture_output=True, text=True
            ).stdout.strip() or "dup"
            destination = destination.with_name(f"{destination.name}.{stamp}")

        metadata_path = None
        if entry_kind == "directory" and target.is_dir():
            metadata_root = trash_root / TRASH_ENTRIES_DIR_NAME
            metadata_root.mkdir(parents=True, exist_ok=True)
            metadata_path = metadata_root / f"{uuid.uuid4()}.json"
            metadata = {
                "kind": "directory",
                "trash_path": destination.relative_to(trash_root).as_posix(),
                "original_path": rel.as_posix(),
            }
            metadata_path.write_text(
                json.dumps(metadata, ensure_ascii=True),
                encoding="utf-8",
            )

        try:
            shutil.move(str(target), str(destination))
        except OSError:
            if metadata_path:
                metadata_path.unlink(missing_ok=True)
            raise
        return destination

    @classmethod
    def list_trash_entries(cls, workspace_path: Path) -> List[Dict[str, Any]]:
        """Listet gelöschte Artefakte gruppiert mit ihren bekannten Sidecars."""
        workspace = Path(workspace_path).expanduser().resolve()
        trash_root = cls.trash_dir(workspace)
        if not trash_root.is_dir():
            return []

        metadata_root = trash_root / TRASH_ENTRIES_DIR_NAME
        registered_directories = []
        entries: List[Dict[str, Any]] = []
        if metadata_root.is_dir():
            for metadata_path in sorted(metadata_root.glob("*.json")):
                try:
                    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
                    trash_relative = Path(metadata["trash_path"])
                    original_relative = Path(metadata["original_path"])
                    source = (trash_root / trash_relative).resolve()
                    destination = (workspace / original_relative).resolve()
                    source.relative_to(trash_root)
                    destination.relative_to(workspace)
                    if metadata.get("kind") != "directory" or not source.is_dir():
                        continue
                except (KeyError, OSError, TypeError, ValueError, json.JSONDecodeError):
                    continue

                registered_directories.append(source)
                entries.append({
                    "id": f"directory:{metadata_path.stem}",
                    "name": original_relative.name or str(original_relative),
                    "original_path": original_relative.as_posix(),
                    "kind": "directory",
                    "related_paths": [trash_relative.as_posix()],
                    "restore_paths": [original_relative.as_posix()],
                    "metadata_path": metadata_path,
                    "modified_at": source.stat().st_mtime,
                })

        def belongs_to_registered_directory(path: Path) -> bool:
            return any(path == directory or directory in path.parents for directory in registered_directories)

        files = sorted(
            path for path in trash_root.rglob("*")
            if path.is_file()
            and metadata_root not in path.parents
            and not belongs_to_registered_directory(path)
        )
        file_set = set(files)
        paired_har = {
            path for path in files
            if path.suffix.lower() == ".har"
            and any((path.with_suffix(ext)) in file_set for ext in (".js", ".jmx", ".py", ".ts"))
        }
        companion_suffixes = (
            ".meta.json",
            ".original.har",
            ".events.json",
            ".har.manifest.json",
            ".har.recipe.json",
        )
        companions = {
            path for path in files
            if path.name.endswith(companion_suffixes) or path in paired_har
        }

        consumed = set()
        for path in files:
            if path in companions or path in consumed:
                continue

            stem = path.stem
            related = [path]
            for suffix in (*companion_suffixes, ".har"):
                candidate = path.parent / f"{stem}{suffix}"
                if candidate in file_set and candidate not in consumed and candidate not in related:
                    related.append(candidate)
            entries_dir = path.parent / f"{stem}{ENTRIES_DIR_SUFFIX}"
            if entries_dir.is_dir():
                related.append(entries_dir)

            consumed.update(item for item in related if item.is_file())
            consumed.update(item for item in related if item.is_dir())
            meta_file = path.parent / f"{stem}.meta.json"
            display_name = path.name
            if meta_file.is_file():
                try:
                    metadata = json.loads(meta_file.read_text(encoding="utf-8"))
                    if isinstance(metadata, dict):
                        display_name = metadata.get("display_name") or display_name
                except (OSError, json.JSONDecodeError):
                    pass

            entries.append({
                "id": path.relative_to(trash_root).as_posix(),
                "name": display_name,
                "original_path": path.relative_to(trash_root).as_posix(),
                "kind": "file",
                "related_paths": [
                    item.relative_to(trash_root).as_posix() for item in related
                ],
                "restore_paths": [
                    item.relative_to(trash_root).as_posix() for item in related
                ],
                "modified_at": path.stat().st_mtime,
            })

        # Orphaned sidecars are still recoverable, even if their primary file
        # was removed before this trash implementation existed.
        for path in files:
            if path in consumed:
                continue
            entries.append({
                "id": path.relative_to(trash_root).as_posix(),
                "name": path.name,
                "original_path": path.relative_to(trash_root).as_posix(),
                "kind": "file",
                "related_paths": [path.relative_to(trash_root).as_posix()],
                "restore_paths": [path.relative_to(trash_root).as_posix()],
                "modified_at": path.stat().st_mtime,
            })

        return sorted(entries, key=lambda item: item["modified_at"], reverse=True)

    @classmethod
    def restore_trash_entry(cls, workspace_path: Path, entry_id: str) -> Dict[str, Any]:
        """Stellt einen Eintrag samt Sidecars konfliktfrei an seinem Originalpfad wieder her."""
        workspace = Path(workspace_path).expanduser().resolve()
        trash_root = cls.trash_dir(workspace).resolve()
        entry = next(
            (item for item in cls.list_trash_entries(workspace) if item["id"] == entry_id),
            None,
        )
        if not entry:
            raise FileNotFoundError("Papierkorb-Eintrag wurde nicht gefunden.")

        sources = []
        destinations = []
        restore_paths = entry.get("restore_paths", entry["related_paths"])
        for relative, restore_relative in zip(entry["related_paths"], restore_paths):
            source = (trash_root / relative).resolve()
            destination = (workspace / restore_relative).resolve()
            try:
                source.relative_to(trash_root)
                destination.relative_to(workspace)
            except ValueError as exc:
                raise ValueError("Ungültiger Papierkorb-Pfad.") from exc
            if not source.exists():
                continue
            if destination.exists():
                raise FileExistsError(
                    f"Am ursprünglichen Ort existiert bereits '{restore_relative}'."
                )
            sources.append(source)
            destinations.append(destination)

        if not sources:
            raise FileNotFoundError("Papierkorb-Eintrag ist nicht mehr vorhanden.")

        moved = []
        try:
            for source, destination in zip(sources, destinations):
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.move(str(source), str(destination))
                moved.append((source, destination))
        except OSError:
            for source, destination in reversed(moved):
                source.parent.mkdir(parents=True, exist_ok=True)
                shutil.move(str(destination), str(source))
            raise

        metadata_path = entry.get("metadata_path")
        if metadata_path:
            try:
                metadata_path.unlink(missing_ok=True)
            except OSError:
                pass

        for directory in sorted(trash_root.rglob("*"), key=lambda item: len(item.parts), reverse=True):
            if directory.is_dir():
                try:
                    directory.rmdir()
                except OSError:
                    pass

        if (workspace / ".git").exists():
            try:
                cls.run_git(str(workspace), ["add", "-A"], check=False)
                cls.run_git(str(workspace), ["commit", "-m", f"Restore workspace artifact {entry['name']}"], check=False)
            except Exception:
                pass

        return {
            "name": entry["name"],
            "original_path": entry["original_path"],
            "restored_count": len(moved),
        }

    @classmethod
    def purge_trash_entry(cls, workspace_path: Path, entry_id: str) -> Dict[str, Any]:
        """Loescht einen Papierkorb-Eintrag samt Sidecars endgueltig und unwiderruflich."""
        workspace = Path(workspace_path).expanduser().resolve()
        trash_root = cls.trash_dir(workspace).resolve()
        entry = next(
            (item for item in cls.list_trash_entries(workspace) if item["id"] == entry_id),
            None,
        )
        if not entry:
            raise FileNotFoundError("Papierkorb-Eintrag wurde nicht gefunden.")

        removed = 0
        for relative in entry.get("related_paths", []):
            target = (trash_root / relative).resolve()
            try:
                target.relative_to(trash_root)
            except ValueError as exc:
                raise ValueError("Ungültiger Papierkorb-Pfad.") from exc
            if not target.exists():
                continue
            if target.is_dir():
                shutil.rmtree(target, ignore_errors=True)
            else:
                target.unlink(missing_ok=True)
            removed += 1

        metadata_path = entry.get("metadata_path")
        if metadata_path:
            try:
                Path(metadata_path).unlink(missing_ok=True)
            except OSError:
                pass

        # Leere .trash-Unterordner entfernen (Wurzel bleibt bestehen).
        for directory in sorted(trash_root.rglob("*"), key=lambda item: len(item.parts), reverse=True):
            if directory.is_dir():
                try:
                    directory.rmdir()
                except OSError:
                    pass

        if (workspace / ".git").exists():
            try:
                cls.run_git(str(workspace), ["add", "-A"], check=False)
                cls.run_git(str(workspace), ["commit", "-m", f"Purge workspace artifact {entry['name']}"], check=False)
            except Exception:
                pass

        return {
            "name": entry["name"],
            "original_path": entry["original_path"],
            "removed_count": removed,
        }

    @classmethod
    def current_git_state(cls, workspace_path: Path) -> Tuple[Optional[str], Optional[str]]:
        """Liest (branch, commit_sha) des Workspace-Repos; (None, None) ohne Git."""
        if not (workspace_path / ".git").exists():
            return None, None
        try:
            branch = cls.run_git(str(workspace_path), ["rev-parse", "--abbrev-ref", "HEAD"], check=False).stdout.strip() or None
            head = cls.run_git(str(workspace_path), ["rev-parse", "HEAD"], check=False).stdout.strip() or None
            return branch, head
        except Exception:
            return None, None

    @classmethod
    def classify_storage_bucket(
        cls,
        file_name: str,
        script_options: Optional[Dict[str, Any]] = None,
        has_raw_har: bool = False
    ) -> str:
        lower_name = (file_name or "").lower()
        opts = script_options or {}

        if lower_name.endswith(".har") or has_raw_har:
            return "recordings"
        if opts.get("file_type") == "flow" or opts.get("entity_type") == "flow":
            return "flows"
        if lower_name.endswith(".requests.json") or opts.get("file_type") == "request_collection":
            return "requests"
        if lower_name.endswith((".js", ".ts", ".jmx", ".py")):
            return "scripts"
        return "scripts"

    @classmethod
    def ensure_workspace_structure(cls, local_disk_path: str) -> bool:
        if not local_disk_path:
            return False
        p = Path(os.path.expanduser(local_disk_path)).resolve()
        p.mkdir(parents=True, exist_ok=True)
        for folder_name in cls.get_standard_workspace_folders():
            folder_path = p / folder_name
            folder_path.mkdir(parents=True, exist_ok=True)
            gitkeep = folder_path / ".gitkeep"
            if not gitkeep.exists() and not any(folder_path.iterdir()):
                gitkeep.touch()
        return True

    @classmethod
    def build_workspace_manifest(
        cls,
        project_name: str,
        default_engine: str,
        workspace_id: Optional[str] = None,
        folders: Optional[List[Dict[str, Any]]] = None,
        files: Optional[List[Dict[str, Any]]] = None,
        existing_manifest: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        manifest = normalize_manifest(
            existing_manifest or {},
            workspace_id=workspace_id,
            workspace_name=project_name,
            default_engine=default_engine,
        )
        manifest["folders"] = folders if folders is not None else manifest.get("folders") or []
        manifest["files"] = files if files is not None else manifest.get("files") or []
        return manifest

    @classmethod
    def ensure_standard_folders_in_db(cls, db: Any, project_id: Any) -> Dict[str, Any]:
        from src.backend.db.repositories.script_repo import ScriptRepository

        s_repo = ScriptRepository(db)
        existing_folders = s_repo.list_folders(project_id)
        root_folders = {
            folder.name: folder
            for folder in existing_folders
            if getattr(folder, "parent_id", None) is None and folder.name in cls.get_standard_workspace_folders()
        }
        for folder_name in cls.get_standard_workspace_folders():
            if folder_name not in root_folders:
                root_folders[folder_name] = s_repo.create_folder(project_id, folder_name, None)
        return root_folders

    @classmethod
    def resolve_target_folder_id(
        cls,
        db: Any,
        project_id: Any,
        file_name: str,
        requested_folder_id: Any = None,
        script_options: Optional[Dict[str, Any]] = None,
        has_raw_har: bool = False
    ) -> Any:
        if requested_folder_id is not None:
            return requested_folder_id
        folder_map = cls.ensure_standard_folders_in_db(db, project_id)
        target_bucket = cls.classify_storage_bucket(file_name, script_options=script_options, has_raw_har=has_raw_har)
        target_folder = folder_map.get(target_bucket)
        return getattr(target_folder, "id", None)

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

        # 2b. README (Standard-Einstiegspunkt)
        (project_dir / "README.md").write_text(
            README_TEMPLATE.format(
                project_name=project_name,
                engine_type=engine_type,
                description=description or "",
            ),
            encoding="utf-8",
        )

        # 3. Standardstruktur anlegen
        cls.ensure_workspace_structure(str(project_dir))

        # 4. Starter-Skript im Standardordner anlegen
        if engine_type == "jmeter":
            script_name = "test_plan.jmx"
            script_content = JMETER_STARTER_TEMPLATE
        else:
            script_name = "main.js"
            script_content = K6_STARTER_TEMPLATE

        (project_dir / "scripts" / script_name).write_text(script_content, encoding="utf-8")

        # Initiales Workspace-Manifest schreiben (Schema 4.0: technischer Index, keine Properties inline)
        initial_folders = [
            {"id": None, "name": folder_name, "parent_id": None}
            for folder_name in cls.get_standard_workspace_folders()
        ]
        initial_files = [
            {
                "id": None,
                "name": script_name,
                "folder_id": None,
                "display_name": script_name,
                "type": "script",
                "script_type": engine_type,
                "content_hash": cls.sha256_of_bytes(script_content.encode("utf-8")),
            }
        ]
        initial_manifest = cls.build_workspace_manifest(
            project_name=project_name,
            default_engine=engine_type,
            folders=initial_folders,
            files=initial_files,
        )
        (project_dir / "workspace.json").write_text(json.dumps(initial_manifest, indent=2, ensure_ascii=False), encoding="utf-8")

        # 5. Initialer Git Commit
        try:
            subprocess.run(["git", "add", "."], cwd=str(project_dir), check=True, capture_output=True)
            subprocess.run(["git", "commit", "-m", f"Initial commit: luprunner Project '{project_name}'"], cwd=str(project_dir), check=True, capture_output=True)
        except Exception as e:
            print(f"[GitWorkspaceService] Warnung: Initialer Git Commit fehlgeschlagen: {e}")

        # Git-Stand in den Index schreiben
        branch, head = cls.current_git_state(project_dir)
        update_git_state(initial_manifest, branch=branch, commit_sha=head)
        (project_dir / "workspace.json").write_text(json.dumps(initial_manifest, indent=2, ensure_ascii=False), encoding="utf-8")

        return project_dir, script_name, script_content

    @classmethod
    def save_script_file(
        cls,
        local_disk_path: str,
        script_name: str,
        content: str,
        subfolder: str = None,
        commit_msg: str = None,
        auto_commit: bool = False
    ) -> bool:
        """
        Speichert ein Skript im physischen Projektordner (oder Unterordner).
        Erzeugt NUR dann einen Git-Commit, wenn auto_commit=True explizit übergeben wird.
        Im normalen Editor-Betrieb bleibt die Änderung uncommitted im Workspace,
        damit der Entwickler sie in der Git-Sidebar (Source Control) sehen, stagen und committen kann.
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
        if auto_commit:
            try:
                subprocess.run(["git", "add", "-A"], cwd=str(p), check=True, capture_output=True)
                msg = commit_msg or f"Update script {script_name}"
                subprocess.run(["git", "commit", "-m", msg], cwd=str(p), check=True, capture_output=True)
            except Exception as e:
                print(f"[GitWorkspaceService] Git commit notice: {e}")
        return True

    @classmethod
    def save_har_entry_files(
        cls,
        local_disk_path: str,
        har_content: str,
        stem: str,
        subfolder: str = None,
        commit_msg: str = None,
        auto_commit: bool = False
    ) -> int:
        """
        Zerlegt ein HAR in je Request eine eigene JSON unter `<stem>.entries/`.
        Dadurch muss im HAR Studio nicht das komplette HAR-JSON geladen werden,
        sondern nur der jeweils benötigte Aufruf.
        Gibt die Anzahl geschriebener Einträge zurück.
        """
        if not local_disk_path or not har_content:
            return 0
        p = Path(os.path.expanduser(local_disk_path)).resolve()
        target_dir = (p / subfolder) if subfolder else p
        target_dir.mkdir(parents=True, exist_ok=True)
        written = split_har_entries(har_content, target_dir, stem)
        if written and auto_commit:
            try:
                subprocess.run(["git", "add", "-A"], cwd=str(p), check=True, capture_output=True)
                msg = commit_msg or f"Extract HAR entries: {stem}{ENTRIES_DIR_SUFFIX}"
                subprocess.run(["git", "commit", "-m", msg], cwd=str(p), check=True, capture_output=True)
            except Exception as e:
                print(f"[GitWorkspaceService] Git commit notice: {e}")
        return written

    @classmethod
    def save_workspace_manifest(
        cls,
        local_disk_path: str,
        project,
        scripts: list,
        folders: list,
        commit_msg: str = None,
        auto_commit: bool = False
    ) -> bool:
        """
        Sichert den gesamten Workspace-Zustand (Ordner, Skripte, Metadaten, Rezepte)
        in einer hierarchischen, top-down gegliederten workspace.json im Projekt-Root
        (workspace -> folders -> scripts -> properties).
        Committet NUR in Git, wenn auto_commit=True explizit gesetzt ist.
        """
        if not local_disk_path:
            return False
        p = Path(os.path.expanduser(local_disk_path)).resolve()
        if not p.exists():
            p.mkdir(parents=True, exist_ok=True)
        cls.ensure_workspace_structure(local_disk_path)

        # 1. Ordnerliste (flach mit Referenz auf parent_id)
        folder_list = []
        for f in (folders or []):
            f_id = getattr(f, "id", None) or (f.get("id") if isinstance(f, dict) else None)
            f_name = getattr(f, "name", None) or (f.get("name") if isinstance(f, dict) else None)
            f_parent = getattr(f, "parent_id", None) or (f.get("parent_id") if isinstance(f, dict) else None)
            folder_list.append({
                "id": str(f_id) if f_id else None,
                "name": f_name,
                "parent_id": str(f_parent) if f_parent else None
            })

        default_eng = getattr(project, "engine_type", "k6") if hasattr(project, "engine_type") else str(project.get("engine_type", "k6") if isinstance(project, dict) else "k6")

        # 2. Dateiliste (files statt scripts) mit expliziten Typen & Multi-Protokoll Unterstützung
        file_list = []
        for s in (scripts or []):
            s_id = getattr(s, "id", None) or (s.get("id") if isinstance(s, dict) else None)
            s_name = getattr(s, "name", None) or (s.get("name") if isinstance(s, dict) else None)
            s_folder_id = getattr(s, "folder_id", None) or (s.get("folder_id") if isinstance(s, dict) else None)
            s_opts = getattr(s, "script_options_json", None) or (s.get("script_options_json") if isinstance(s, dict) else {})
            opts = dict(s_opts or {})

            display_name = opts.get("display_name") or s_name

            # Dateityp (type) und Skripttyp (script_type) bestimmen
            is_har = s_name.lower().endswith(".har")
            if is_har:
                file_type = "recording-har"
                script_type = None
            elif s_name.lower().endswith(".events.json"):
                file_type = "recording-event"
                script_type = None
            elif s_name.lower().endswith(".recipe.json"):
                file_type = "recipe"
                script_type = None
            elif s_name.lower().endswith(".requests.json") or opts.get("file_type") == "request_collection":
                file_type = "request_collection"
                script_type = None
            else:
                file_type = "script"
                target_eng = opts.get("target_engine") or (opts.get("har_recipe", {}).get("target_engine") if isinstance(opts.get("har_recipe"), dict) else None)
                if target_eng == "jmeter" or s_name.lower().endswith(".jmx"):
                    script_type = "jmeter"
                elif target_eng in ("k6_browser", "playwright"):
                    script_type = "k6_browser"
                elif target_eng == "k6_http" or s_name.lower().endswith((".js", ".ts")):
                    script_type = "k6"
                elif s_name.lower().endswith(".py"):
                    script_type = "python"
                else:
                    script_type = default_eng

            rec_info = opts.get("har_recipe") if isinstance(opts.get("har_recipe"), dict) else {}
            source_rec_id = rec_info.get("source_har_id") or opts.get("source_har_id") or (opts.get("source_reference", {}).get("source_har_id") if isinstance(opts.get("source_reference"), dict) else None)
            source_rec_file = rec_info.get("source_har_file") or opts.get("source_har_file") or (opts.get("source_reference", {}).get("source_har_file") if isinstance(opts.get("source_reference"), dict) else None)

            file_entry = {
                "id": str(s_id) if s_id else None,
                "name": s_name,
                "folder_id": str(s_folder_id) if s_folder_id else None,
                "display_name": display_name,
                "type": file_type
            }

            if script_type:
                file_entry["script_type"] = script_type

            if source_rec_id or source_rec_file:
                file_entry["source_recording_id"] = str(source_rec_id) if source_rec_id else None
                file_entry["source_recording_file"] = source_rec_file

            # Begleitdateien für HAR-Dateien erfassen
            if is_har:
                stem = Path(s_name).stem
                companions = {}
                events_disk = (p / "recordings" / f"{stem}.events.json") if (p / "recordings" / f"{stem}.events.json").exists() else (p / f"{stem}.events.json")
                if events_disk.exists() or opts.get("raw_events_json"):
                    companions["events"] = f"{stem}.events.json"
                orig_disk = (p / "recordings" / f"{stem}.original.har") if (p / "recordings" / f"{stem}.original.har").exists() else (p / f"{stem}.original.har")
                if orig_disk.exists():
                    companions["original"] = f"{stem}.original.har"
                if companions:
                    file_entry["companions"] = companions

            # Technischer Inhalts-Hash (SHA-256) je Artefakt – keine fachlichen Properties inline.
            content_hash = None
            disk_candidate = cls.find_artifact_path(p, s_name)
            if disk_candidate:
                content_hash = cls.sha256_of_file(disk_candidate)
            if not content_hash:
                raw_content = getattr(s, "content", None) if not isinstance(s, dict) else s.get("content")
                if raw_content:
                    content_hash = cls.sha256_of_bytes(str(raw_content).encode("utf-8"))
            if content_hash:
                file_entry["content_hash"] = content_hash

            file_list.append(file_entry)

            # Falls es eine HAR-Aufnahme ist und ein separates events.json auf Disk existiert:
            # Als recording-event Eintrag in die Dateiliste aufnehmen
            if is_har:
                stem = Path(s_name).stem
                events_disk = (p / "recordings" / f"{stem}.events.json") if (p / "recordings" / f"{stem}.events.json").exists() else (p / f"{stem}.events.json")
                if events_disk.exists():
                    file_list.append({
                        "id": f"{s_id}-events" if s_id else None,
                        "name": f"{stem}.events.json",
                        "folder_id": str(s_folder_id) if s_folder_id else None,
                        "display_name": f"{display_name} (Events)",
                        "type": "recording-event",
                        "source_recording_id": str(s_id) if s_id else None,
                    })

        proj_id = str(project.id) if hasattr(project, "id") else str(project.get("id") if isinstance(project, dict) else "")
        proj_name = project.name if hasattr(project, "name") else str(project.get("name") if isinstance(project, dict) else "")

        existing_manifest = cls.read_workspace_manifest(local_disk_path) or {}
        manifest = cls.build_workspace_manifest(
            project_name=proj_name,
            default_engine=default_eng,
            workspace_id=proj_id,
            folders=folder_list,
            files=file_list,
            existing_manifest=existing_manifest,
        )

        # Git-Stand (branch, commit_sha) in den Index schreiben
        branch, head = cls.current_git_state(p)
        update_git_state(manifest, branch=branch, commit_sha=head)

        manifest_file = p / "workspace.json"
        manifest_file.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")

        if auto_commit:
            try:
                subprocess.run(["git", "add", "-A"], cwd=str(p), check=True, capture_output=True)
                msg = commit_msg or f"Update workspace manifest: {proj_name}"
                subprocess.run(["git", "commit", "-m", msg], cwd=str(p), check=True, capture_output=True)
            except Exception as e:
                print(f"[GitWorkspaceService] Git commit notice: {e}")
            # Nach dem Commit den frischen Stand nachtragen
            branch, head = cls.current_git_state(p)
            update_git_state(manifest, branch=branch, commit_sha=head)
            manifest_file.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
        return True

    @classmethod
    def ensure_workspace_manifest_writable(cls, local_disk_path: str) -> None:
        """Prüft Manifest- bzw. Verzeichniszugriff, bevor eine Operation Dateien löscht."""
        workspace_path = Path(os.path.expanduser(local_disk_path)).resolve()
        manifest_path = workspace_path / "workspace.json"
        try:
            if manifest_path.exists():
                with manifest_path.open("r+", encoding="utf-8"):
                    pass
            else:
                with tempfile.NamedTemporaryFile(
                    dir=workspace_path,
                    prefix=".workspace-write-check-",
                    delete=True,
                ):
                    pass
        except OSError as exc:
            raise PermissionError(
                f"Workspace-Manifest ist nicht beschreibbar: {manifest_path}. "
                "Prüfe den Zugriff des luprunner-Prozesses auf den Workspace."
            ) from exc

    @classmethod
    def extract_manifest_entities(cls, manifest: Optional[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        """
        Extrahiert Skripte und Ordner aus dem zentralen workspace.json,
        unterstützt 'files' (mit type/script_type) sowie ältere 'scripts' Schemata.
        Gibt (all_scripts, all_folders) zurück.
        """
        if not manifest or not isinstance(manifest, dict):
            return [], []

        all_scripts = []
        all_folders = []

        raw_files = manifest.get("files") or manifest.get("scripts") or []
        for s in raw_files:
            s_type = s.get("type")
            # Begleit-Events und reine Deskriptor-Dateien werden nicht als eigenständige Skript-Zeilen in die DB geladen
            if s_type in ("recording-event", "recipe"):
                continue

            props = dict(s.get("properties") or s.get("options") or {})
            disp = s.get("display_name") or props.get("display_name") or s.get("name")
            props.setdefault("display_name", disp)
            for k in ("description", "tags", "references", "har_recipe"):
                if k in s and k not in props:
                    props[k] = s[k]
            if s.get("script_type"):
                props["script_type"] = s["script_type"]
            if s.get("source_recording_id"):
                props["source_recording_id"] = s["source_recording_id"]
            if s.get("source_recording_file"):
                props["source_recording_file"] = s["source_recording_file"]

            all_scripts.append({
                "id": s.get("id"),
                "name": s.get("name"),
                "folder_id": s.get("folder_id"),
                "display_name": disp,
                "type": s_type or ("recording-har" if (s.get("name") or "").endswith(".har") else "script"),
                "script_type": s.get("script_type"),
                "properties": props,
                "options": props
            })

        for f_node in manifest.get("folders", []):
            all_folders.append({
                "id": f_node.get("id"),
                "name": f_node.get("name"),
                "parent_id": f_node.get("parent_id")
            })

        return all_scripts, all_folders

    @classmethod
    def read_workspace_manifest(cls, local_disk_path: str) -> Optional[Dict[str, Any]]:
        """
        Liest das zentrale workspace.json Manifest, falls vorhanden.
        """
        if not local_disk_path:
            return None
        p = Path(os.path.expanduser(local_disk_path)).resolve()
        manifest_file = p / "workspace.json"
        if not manifest_file.exists():
            return None
        try:
            return json.loads(manifest_file.read_text(encoding="utf-8"))
        except Exception as e:
            print(f"[GitWorkspaceService] Fehler beim Lesen von workspace.json: {e}")
            return None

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

        # 2. Begleitende Companion-Dateien (.meta.json, .original.har, .events.json, .har.manifest.json, .har.recipe.json, .har) umbenennen
        old_stem = Path(old_name).stem
        new_stem = Path(new_name).stem
        
        companion_suffixes = [".meta.json", ".original.har", ".events.json", ".har.manifest.json", ".har.recipe.json", ".har"]
        for suff in companion_suffixes:
            old_comp = (target_dir / f"{old_stem}{suff}") if (target_dir / f"{old_stem}{suff}").exists() else (p / f"{old_stem}{suff}")
            new_comp = target_dir / f"{new_stem}{suff}"
            if old_comp.exists() and old_comp != new_comp and old_comp != old_script_path:
                try:
                    old_comp.rename(new_comp)
                    renamed_any = True
                except Exception as e:
                    print(f"[GitWorkspaceService] Fehler beim Umbenennen der Begleitdatei {old_comp.name}: {e}")

        # 2b. Ordner der extrahierten Requests/Responses (<stem>.entries/) mitziehen
        old_entries = (target_dir / f"{old_stem}{ENTRIES_DIR_SUFFIX}") if (target_dir / f"{old_stem}{ENTRIES_DIR_SUFFIX}").exists() else (p / f"{old_stem}{ENTRIES_DIR_SUFFIX}")
        new_entries = target_dir / f"{new_stem}{ENTRIES_DIR_SUFFIX}"
        if old_entries.exists() and old_entries != new_entries:
            try:
                if new_entries.exists():
                    shutil.rmtree(new_entries)
                old_entries.rename(new_entries)
                renamed_any = True
            except Exception as e:
                print(f"[GitWorkspaceService] Fehler beim Umbenennen der Eintrags-Extraktion {old_entries.name}: {e}")

        # 3. Falls .meta.json existiert: Referenzen im Deskriptor aktualisieren
        meta_file = target_dir / f"{new_stem}.meta.json"
        if not meta_file.exists():
            meta_file = p / f"{new_stem}.meta.json"
        if meta_file.exists():
            try:
                import json
                with open(meta_file, "r", encoding="utf-8") as mf:
                    meta_data = json.load(mf)
                modified = False
                src_ref = meta_data.get("source_reference")
                if src_ref and isinstance(src_ref, dict):
                    if src_ref.get("source_har_file") == old_name:
                        src_ref["source_har_file"] = new_name
                        modified = True
                if meta_data.get("target_script_name") == old_name:
                    meta_data["target_script_name"] = new_name
                    modified = True
                if modified:
                    with open(meta_file, "w", encoding="utf-8") as mf:
                        json.dump(meta_data, mf, indent=2, ensure_ascii=False)
            except Exception as e:
                print(f"[GitWorkspaceService] Fehler beim Aktualisieren der .meta.json: {e}")

        # 4. Falls .har.recipe.json existiert: Referenz im Legacy-Rezept aktualisieren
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

        # 5. Git add & commit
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
        for suffix in [".har", ".original.har", ".events.json", ".har.manifest.json", ".har.recipe.json", ".meta.json"]:
            old_companion = (old_dir / f"{stem}{suffix}") if (old_dir / f"{stem}{suffix}").exists() else (p / f"{stem}{suffix}")
            if old_companion.exists():
                try:
                    target_companion = new_dir / f"{stem}{suffix}"
                    old_companion.rename(target_companion)
                    moved_any = True
                except Exception as e:
                    print(f"[GitWorkspaceService] Fehler beim Verschieben der Begleitdatei {old_companion.name}: {e}")

        # Ordner der extrahierten Requests/Responses mitverschieben
        old_entries_dir = (old_dir / f"{stem}{ENTRIES_DIR_SUFFIX}") if (old_dir / f"{stem}{ENTRIES_DIR_SUFFIX}").exists() else (p / f"{stem}{ENTRIES_DIR_SUFFIX}")
        if old_entries_dir.exists():
            try:
                new_entries_dir = new_dir / f"{stem}{ENTRIES_DIR_SUFFIX}"
                if new_entries_dir.exists():
                    shutil.rmtree(new_entries_dir)
                old_entries_dir.rename(new_entries_dir)
                moved_any = True
            except Exception as e:
                print(f"[GitWorkspaceService] Fehler beim Verschieben der Eintrags-Extraktion {old_entries_dir.name}: {e}")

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
        Verschiebt ein Skript und alle Begleitdateien (.har, .original.har, .events.json,
        .har.manifest.json) reversibel nach `.trash/` und committet in Git.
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
                cls.move_to_trash(p, script_path)
                deleted_any = True
            except Exception as e:
                print(f"[GitWorkspaceService] Fehler beim Verschieben von {script_name} nach .trash: {e}")

        stem = Path(script_name).stem
        for comp_name in [
            f"{stem}.meta.json",
            f"{stem}.har",
            f"{stem}.original.har",
            f"{stem}.events.json",
            f"{stem}.har.manifest.json",
            f"{stem}.har.recipe.json",
            f"{stem}{ENTRIES_DIR_SUFFIX}"
        ]:
            comp_path = (target_dir / comp_name) if (target_dir / comp_name).exists() else (p / comp_name)
            if comp_path.exists():
                try:
                    cls.move_to_trash(p, comp_path)
                    deleted_any = True
                except Exception as e:
                    print(f"[GitWorkspaceService] Fehler beim Verschieben von {comp_path.name} nach .trash: {e}")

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
        Verschiebt mehrere Skripte und all ihre Begleitdateien reversibel nach `.trash/`
        in einem Durchlauf mit einem einzigen Git-Commit.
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
                    cls.move_to_trash(p, script_path)
                    deleted_any = True
                    names_deleted.append(script_name)
                except Exception as e:
                    print(f"[GitWorkspaceService] Fehler beim Verschieben von {script_name} nach .trash: {e}")

            stem = Path(script_name).stem
            for comp_name in [
                f"{stem}.meta.json",
                f"{stem}.har",
                f"{stem}.original.har",
                f"{stem}.events.json",
                f"{stem}.har.manifest.json",
                f"{stem}.har.recipe.json",
                f"{stem}{ENTRIES_DIR_SUFFIX}"
            ]:
                comp_path = (target_dir / comp_name) if (target_dir / comp_name).exists() else (p / comp_name)
                if comp_path.exists():
                    try:
                        cls.move_to_trash(p, comp_path)
                        deleted_any = True
                    except Exception as e:
                        print(f"[GitWorkspaceService] Fehler beim Verschieben von {comp_path.name} nach .trash: {e}")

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
        cls.ensure_workspace_structure(local_disk_path)

        from src.backend.db.models import ProjectFolder, ProjectScript
        from src.backend.db.repositories.script_repo import ScriptRepository
        s_repo = ScriptRepository(db)

        standard_folder_map = cls.ensure_standard_folders_in_db(db, project.id)

        # Vorhandene DB-Skripte ohne Standard-Topologie in passende Bucket-Ordner einsortieren.
        existing_db_scripts = db.query(ProjectScript).filter(ProjectScript.project_id == project.id).all()
        for script in existing_db_scripts:
            current_folder_path = s_repo.get_folder_disk_path(script.folder_id, project.id) if script.folder_id else ""
            top_level = current_folder_path.split("/", 1)[0] if current_folder_path else ""
            if top_level in PRIMARY_STANDARD_FOLDERS or current_folder_path:
                continue
            target_bucket = cls.classify_storage_bucket(
                script.name,
                script_options=script.script_options_json,
                has_raw_har=bool(script.raw_har_content)
            )
            target_folder = standard_folder_map.get(target_bucket)
            if not target_folder or getattr(target_folder, "id", None) == script.folder_id:
                continue
            cls.move_script_file(
                local_disk_path=local_disk_path,
                script_name=script.name,
                old_subfolder=None,
                new_subfolder=target_bucket
            )
            s_repo.update_script(
                script_id=script.id,
                project_id=project.id,
                folder_id=target_folder.id
            )

        # 1. Bestehende DB-Ordner nach relativem Pfad mappen
        db_folders = db.query(ProjectFolder).filter(ProjectFolder.project_id == project.id).all()
        folder_path_to_db = {}
        for f in db_folders:
            path_str = s_repo.get_folder_disk_path(f.id, project.id)
            folder_path_to_db[path_str] = f

        # 2. Physische Ordner auf Festplatte scannen & in DB anlegen falls neu
        ignored_dir_names = {".git", "node_modules", "testruns", "tmp", ".venv", "__pycache__", TRASH_DIR_NAME}

        for folder_name, folder_obj in standard_folder_map.items():
            folder_path_to_db.setdefault(folder_name, folder_obj)

        for root, dirs, files in os.walk(str(p)):
            dirs[:] = [d for d in dirs if d not in ignored_dir_names and not d.startswith(".") and not d.endswith(ENTRIES_DIR_SUFFIX)]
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
        # Strukturelle Projektdateien (Flows/Requests) werden vom Explorer rein
        # über den Dateinamen erkannt, müssen aber genauso in der DB registriert
        # werden – z. B. nach einer Papierkorb-Wiederherstellung.
        structural_script_suffixes = (".flow.json", ".requests.json", ".flow")
        companion_suffixes = {".meta.json", ".original.har", ".events.json", ".har.manifest.json", ".har.recipe.json"}

        # Zentrales workspace.json einlesen (falls bereits vorhanden)
        manifest = cls.read_workspace_manifest(local_disk_path)
        manifest_scripts, _ = cls.extract_manifest_entities(manifest)
        manifest_by_name = {}
        manifest_by_file = {}
        for ms in manifest_scripts:
            ms_name = (ms.get("name") or "").lower()
            ms_fid = str(ms.get("folder_id")) if ms.get("folder_id") else None
            manifest_by_name[(ms_fid, ms_name)] = ms
            manifest_by_file[ms_name] = ms

        disk_scripts_found = set()
        active_stems = set()

        for root, dirs, files in os.walk(str(p)):
            dirs[:] = [d for d in dirs if d not in ignored_dir_names and not d.startswith(".") and not d.endswith(ENTRIES_DIR_SUFFIX)]
            rel_dir = os.path.relpath(root, str(p))
            rel_dir_clean = "" if rel_dir == "." else rel_dir.replace("\\", "/")
            current_folder = folder_path_to_db.get(rel_dir_clean) if rel_dir_clean else None
            curr_folder_id = current_folder.id if current_folder else None

            for file_name in files:
                if file_name.startswith(".") or file_name in (".gitkeep", "workspace.json"):
                    continue

                file_path = Path(root) / file_name
                stem = Path(file_name).stem

                # Begleitdateien prüfen
                is_companion = any(file_name.endswith(suff) for suff in companion_suffixes)
                # Standalone HAR im recordings-Ordner oder ohne Hauptskript ist eine vollwertige Projektdatei
                if file_name.endswith(".har") and not file_name.endswith(".original.har"):
                    is_standalone_har = (rel_dir_clean == "recordings") or not any((Path(root) / f"{stem}{ext}").exists() for ext in [".js", ".jmx"])
                    is_companion = not is_standalone_har

                # Bestandsaufnahme: fehlende Request/Response-Extraktion aus vorhandenem HAR nachziehen
                entries_dir = Path(root) / f"{stem}{ENTRIES_DIR_SUFFIX}"
                if (
                    file_name.endswith(".har")
                    and not file_name.endswith(".original.har")
                    and not entries_dir.exists()
                ):
                    try:
                        split_har_entries(file_path.read_text(encoding="utf-8", errors="replace"), Path(root), stem)
                    except Exception:
                        pass

                # Hauptskript-Datei (.js, .jmx, .har, .flow.json, .requests.json, etc.)
                is_script_file = (
                    any(file_name.endswith(ext) for ext in script_extensions)
                    or file_name.lower().endswith(structural_script_suffixes)
                )
                if is_script_file and not is_companion:
                    key = (curr_folder_id, file_name.lower())
                    disk_scripts_found.add(key)
                    active_stems.add(stem.lower())

                    # Metadaten primär aus workspace.json beziehen
                    manifest_entry = (
                        manifest_by_name.get((str(curr_folder_id) if curr_folder_id else None, file_name.lower()))
                        or manifest_by_file.get(file_name.lower())
                    )
                    meta_data = None
                    if manifest_entry:
                        meta_data = dict(manifest_entry.get("properties") or manifest_entry.get("options") or {})
                        for opt_key in ("display_name", "description", "tags", "references", "har_recipe"):
                            if opt_key in manifest_entry and not meta_data.get(opt_key):
                                meta_data[opt_key] = manifest_entry[opt_key]

                    # Disk-Fallback für Legacy-Workspaces (.meta.json / .har.recipe.json)
                    if not meta_data:
                        meta_file = Path(root) / f"{stem}.meta.json"
                        if meta_file.exists():
                            try:
                                meta_data = json.loads(meta_file.read_text(encoding="utf-8"))
                            except Exception:
                                pass

                    recipe_data = meta_data.get("har_recipe") if meta_data else None
                    if not recipe_data:
                        recipe_file = Path(root) / f"{stem}.har.recipe.json"
                        if recipe_file.exists():
                            try:
                                recipe_data = json.loads(recipe_file.read_text(encoding="utf-8"))
                            except Exception:
                                pass
                        elif meta_data and meta_data.get("recipe"):
                            recipe_data = meta_data.get("recipe")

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

                        opts = dict(meta_data) if meta_data else {}
                        if recipe_data and "har_recipe" not in opts:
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
                        if meta_data:
                            merged = {**(s_obj.script_options_json or {}), **meta_data}
                            if merged != s_obj.script_options_json:
                                s_obj.script_options_json = merged
                                updated_opts = True
                        if recipe_data and s_obj.script_options_json.get("har_recipe") != recipe_data:
                            s_obj.script_options_json = {**(s_obj.script_options_json or {}), "har_recipe": recipe_data}
                            updated_opts = True
                        if events_str and s_obj.script_options_json.get("raw_events_json") != events_str:
                            s_obj.script_options_json = {**(s_obj.script_options_json or {}), "raw_events_json": events_str}
                            updated_opts = True

                        if file_name.endswith(".har"):
                            # Blobs bleiben auf Server-Festplatte; DB speichert nur SHA-256 Hash und Metadaten
                            opts = dict(s_obj.script_options_json or {})
                            if not opts.get("sha256_hash"):
                                try:
                                    har_cand = Path(root) / file_name
                                    if har_cand.exists():
                                        data = har_cand.read_bytes()
                                        opts["sha256_hash"] = hashlib.sha256(data).hexdigest()
                                        opts["file_size_bytes"] = len(data)
                                        s_obj.script_options_json = opts
                                        s_obj.content = ""
                                        s_obj.raw_har_content = None
                                        updated_opts = True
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

                s_stem = Path(s_obj.name).stem
                if s_obj.raw_har_content:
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
                    if not (target_d / f"{s_stem}{ENTRIES_DIR_SUFFIX}").exists():
                        try:
                            split_har_entries(s_obj.raw_har_content, target_d, s_stem)
                        except Exception:
                            pass
                active_stems.add(Path(s_obj.name).stem.lower())

        # 6. Verwaiste Companion-Dateien (.original.har, .events.json, .meta.json, etc.) löschen wenn Hauptskript nicht existiert
        for root, dirs, files in os.walk(str(p)):
            # Ordner mit extrahierten Requests/Responses gelten als Companion des Hauptskripts
            entries_dirs = [d for d in dirs if d.endswith(ENTRIES_DIR_SUFFIX)]
            dirs[:] = [d for d in dirs if d not in ignored_dir_names and not d.startswith(".") and not d.endswith(ENTRIES_DIR_SUFFIX)]
            for dir_name in entries_dirs:
                if dir_name[:-len(ENTRIES_DIR_SUFFIX)].lower() not in active_stems:
                    try:
                        shutil.rmtree(Path(root) / dir_name)
                    except Exception:
                        pass
            for file_name in files:
                if any(file_name.endswith(suff) for suff in companion_suffixes) or file_name.endswith(".har"):
                    f_stem = file_name
                    for suff in [".meta.json", ".original.har", ".events.json", ".har.manifest.json", ".har.recipe.json", ".har"]:
                        if f_stem.endswith(suff):
                            f_stem = f_stem[:-len(suff)]
                            break
                    if f_stem.lower() not in active_stems:
                        try:
                            (Path(root) / file_name).unlink()
                        except Exception:
                            pass

        # 7. Zentrales workspace.json schreiben & Git-Status committen
        all_final_scripts = db.query(ProjectScript).filter(ProjectScript.project_id == project.id).all()
        all_final_folders = db.query(ProjectFolder).filter(ProjectFolder.project_id == project.id).all()
        cls.save_workspace_manifest(
            local_disk_path=local_disk_path,
            project=project,
            scripts=all_final_scripts,
            folders=all_final_folders,
            commit_msg="Sync workspace with database"
        )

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

        # Workspace-Manifest im Projektordner aktualisieren
        manifest_file = new_dir / "workspace.json"
        if manifest_file.exists():
            try:
                manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
                workspace_meta = dict(manifest.get("workspace") or {})
                workspace_meta["name"] = new_project_name
                manifest["workspace"] = workspace_meta
                manifest_file.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
            except Exception as e:
                print(f"[GitWorkspaceService] Fehler beim Aktualisieren von workspace.json: {e}")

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
        Verschiebt einen physischen Unterordner reversibel nach `.trash/` und committet in Git.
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
            cls.move_to_trash(p, folder_dir, entry_kind="directory")
            subprocess.run(["git", "add", "-A"], cwd=str(p), check=True, capture_output=True)
            subprocess.run(["git", "commit", "-m", f"Delete folder {folder_name}"], cwd=str(p), check=True, capture_output=True)
            return True
        except Exception as e:
            print(f"[GitWorkspaceService] Fehler beim Verschieben von Ordner {folder_name} nach .trash: {e}")
            return False
