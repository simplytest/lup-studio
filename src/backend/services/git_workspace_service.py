import os
import subprocess
from pathlib import Path
from typing import Tuple, Dict, Any

K6_STARTER_TEMPLATE = """import http from 'k6/http';
import { check, sleep } from 'k6';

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

export default function () {
  const res = http.get('https://test.k6.io');
  check(res, {
    'status is 200': (r) => r.status === 200,
  });
  sleep(1);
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
    def save_script_file(cls, local_disk_path: str, script_name: str, content: str, commit_msg: str = None) -> bool:
        """
        Speichert ein Skript im physischen Projektordner und erzeugt einen Git-Commit.
        """
        if not local_disk_path:
            return False
        p = Path(os.path.expanduser(local_disk_path)).resolve()
        if not p.exists():
            p.mkdir(parents=True, exist_ok=True)
        file_path = p / script_name
        file_path.write_text(content, encoding="utf-8")
        try:
            subprocess.run(["git", "add", script_name], cwd=str(p), check=True, capture_output=True)
            msg = commit_msg or f"Update script {script_name}"
            subprocess.run(["git", "commit", "-m", msg], cwd=str(p), check=True, capture_output=True)
            return True
        except Exception as e:
            print(f"[GitWorkspaceService] Git commit notice: {e}")
            return True
