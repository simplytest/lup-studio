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

        # 5. Starter-Skript anlegen
        if engine_type == "jmeter":
            script_name = "test_plan.jmx"
            script_content = JMETER_STARTER_TEMPLATE
        else:
            script_name = "main.js"
            script_content = K6_STARTER_TEMPLATE

        (project_dir / script_name).write_text(script_content, encoding="utf-8")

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

        # 2. Begleitende HAR-Datei umbenennen
        old_stem = Path(old_name).stem
        new_stem = Path(new_name).stem
        old_har_path = (target_dir / f"{old_stem}.har") if (target_dir / f"{old_stem}.har").exists() else (p / f"{old_stem}.har")
        new_har_path = target_dir / f"{new_stem}.har"

        if old_har_path.exists() and old_har_path != new_har_path:
            try:
                old_har_path.rename(new_har_path)
                renamed_any = True
            except Exception as e:
                print(f"[GitWorkspaceService] Fehler beim Umbenennen der Begleit-HAR {old_har_path.name}: {e}")

        # 3. Git add & commit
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
        Löscht ein Skript und eine dazugehörige Begleit-HAR-Datei von der Festplatte und committet.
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
        har_path = (target_dir / f"{stem}.har") if (target_dir / f"{stem}.har").exists() else (p / f"{stem}.har")
        if har_path.exists():
            try:
                har_path.unlink()
                deleted_any = True
            except Exception as e:
                print(f"[GitWorkspaceService] Fehler beim Löschen von {har_path.name}: {e}")

        if deleted_any:
            try:
                subprocess.run(["git", "add", "-A"], cwd=str(p), check=True, capture_output=True)
                subprocess.run(["git", "commit", "-m", f"Delete script {script_name}"], cwd=str(p), check=True, capture_output=True)
            except Exception as e:
                print(f"[GitWorkspaceService] Git commit notice: {e}")

        return deleted_any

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


