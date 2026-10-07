import uuid
import json
from pathlib import Path
from typing import List, Optional
from datetime import datetime
from fastapi import FastAPI, HTTPException
from fastapi.responses import HTMLResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from controller.db import get_db, init_db
from controller.recorder import record_url_to_k6
from controller.runner import run_single_vu_sandbox
from controller.git_service import (
    init_project_git_repo,
    save_script_file,
    delete_script_from_disk,
    create_folder_on_disk,
    rename_folder_on_disk,
    delete_folder_on_disk,
    get_git_status,
    git_commit,
    git_log,
    git_diff,
    git_branches,
    git_checkout_or_create_branch
)

app = FastAPI(title="luprunner Controller & Web Studio")

# Pydantic Schemas
class ProjectCreate(BaseModel):
    name: str
    description: Optional[str] = ""

class FolderCreate(BaseModel):
    name: str

class FolderRename(BaseModel):
    new_name: str

class ScriptMove(BaseModel):
    folder: str

class GitCommitRequest(BaseModel):
    message: str

class GitBranchRequest(BaseModel):
    branch_name: str
    create: bool = False

class ReleaseCreate(BaseModel):
    version: str
    release_notes: Optional[str] = ""
    created_by: Optional[str] = "Tester"

class ScriptUpdate(BaseModel):
    content_js: str

class RecorderRequest(BaseModel):
    url: str
    filter_assets: bool = True

class RunCreate(BaseModel):
    project_id: str
    scenario_name: str
    target_vus: int = 50000
    duration_seconds: int = 600

@app.on_event("startup")
def startup_event():
    init_db()
    # Initialize workspace & Git repositories for existing projects
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM projects")
        projects = cursor.fetchall()
        for p in projects:
            cfg = json.loads(p["global_config"]) if p["global_config"] else {}
            init_project_git_repo(p["project_id"], p["name"], p["description"] or "", cfg)
            
            # Export existing scripts to disk
            cursor.execute("SELECT * FROM project_scripts WHERE project_id = ?", (p["project_id"],))
            for s in cursor.fetchall():
                folder = s["folder"] if "folder" in s.keys() and s["folder"] else ""
                save_script_file(p["project_id"], s["name"], folder, s["content_js"], s["raw_har_content"])

# ==========================================
# 1. Frontend Web-Studio Route
# ==========================================
@app.get("/", response_class=HTMLResponse)
async def serve_index():
    template_path = Path(__file__).parent / "templates" / "index.html"
    return HTMLResponse(content=template_path.read_text(encoding="utf-8"))

# ==========================================
# 2. REST API: Projekte & Skripte
# ==========================================
@app.get("/api/v1/projects")
def list_projects():
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM projects ORDER BY created_at DESC")
        rows = cursor.fetchall()
        return [dict(row) for row in rows]

@app.post("/api/v1/projects")
def create_project(payload: ProjectCreate):
    project_id = str(uuid.uuid4())
    default_config = {
        "baseUrl": "https://httpbin.org",
        "defaultHeaders": {
            "User-Agent": "luprunner-k6-agent/1.0",
            "Accept": "application/json"
        },
        "env": {
            "ENVIRONMENT": "staging",
            "LOG_LEVEL": "debug"
        }
    }
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO projects (project_id, name, description, global_config)
            VALUES (?, ?, ?, ?)
        """, (project_id, payload.name, payload.description, json.dumps(default_config)))
        conn.commit()

    # Automatically create local workspace repo, .gitignore, README.md and git init
    init_project_git_repo(project_id, payload.name, payload.description or "", default_config)

    return {"status": "created", "project_id": project_id, "name": payload.name}

class HarConvertRequest(BaseModel):
    project_id: str
    script_name: str
    folder: Optional[str] = ""
    har_content: str

@app.post("/api/v1/recorder/convert-har")
def convert_har(payload: HarConvertRequest):
    entries = []
    try:
        har_data = json.loads(payload.har_content)
        entries = har_data.get("log", {}).get("entries", [])
    except Exception:
        pass

    script_lines = [
        "// =====================================================================",
        f"// Aus HAR-Datei generiertes k6-Skript: {payload.script_name}",
        f"// Gefundene Anfragen: {len(entries)}",
        "// =====================================================================",
        "import http from 'k6/http';",
        "import { check, group, sleep } from 'k6';",
        "",
        "export const options = {",
        "  vus: 1,",
        "  duration: '10s',",
        "};",
        "",
        "export default function () {"
    ]

    if not entries:
        script_lines.extend([
            "  group('Importierter HAR Step', function () {",
            "    const res = http.get('https://httpbin.org/get?source=har_file');",
            "    check(res, { 'status is 200': (r) => r.status === 200 });",
            "    sleep(1);",
            "  });",
        ])
    else:
        for idx, entry in enumerate(entries[:15], 1):
            req = entry.get("request", {})
            method = req.get("method", "GET").upper()
            url = req.get("url", "")
            # Filter statische Assets
            if any(url.endswith(ext) for ext in [".png", ".jpg", ".jpeg", ".gif", ".svg", ".css", ".woff", ".woff2", ".ico"]):
                continue
            script_lines.extend([
                f"  group('Step {idx:02d} - {method} {url[:45]}...', function () {{",
                f"    const res = http.{method.lower()}('{url}');",
                f"    check(res, {{ 'Step {idx:02d} OK': (r) => r.status >= 200 && r.status < 400 }});",
                f"    sleep(1);",
                f"  }});"
            ])

    script_lines.extend(["}", ""])
    code = "\n".join(script_lines)

    folder = (payload.folder or "").strip()
    script_id = str(uuid.uuid4())
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO project_scripts (script_id, project_id, name, folder, content_js, script_options, raw_har_content)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (script_id, payload.project_id, payload.script_name, folder, code, "{}", payload.har_content))
        conn.commit()

    save_script_file(payload.project_id, payload.script_name, folder, code, payload.har_content)

    return {"status": "created", "script_id": script_id, "name": payload.script_name, "folder": folder, "content_js": code, "has_har": True}

@app.post("/api/v1/scripts/{script_id}/regenerate-har")
def regenerate_har(script_id: str):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM project_scripts WHERE script_id = ?", (script_id,))
        row = cursor.fetchone()
        if not row or not row["raw_har_content"]:
            raise HTTPException(status_code=400, detail="Keine HAR-Datei für dieses Skript vorhanden.")
        
        # Konvertiere HAR erneut
        har_data = json.loads(row["raw_har_content"])
        entries = har_data.get("log", {}).get("entries", [])
        
        script_lines = [
            "// =====================================================================",
            f"// Regeneriert aus hinterlegter HAR-Datei für: {row['name']}",
            f"// Gefundene Anfragen: {len(entries)}",
            "// =====================================================================",
            "import http from 'k6/http';",
            "import { check, group, sleep } from 'k6';",
            "",
            "export const options = {",
            "  vus: 1,",
            "  duration: '10s',",
            "};",
            "",
            "export default function () {"
        ]
        for idx, entry in enumerate(entries[:15], 1):
            req = entry.get("request", {})
            method = req.get("method", "GET").upper()
            url = req.get("url", "")
            if any(url.endswith(ext) for ext in [".png", ".jpg", ".jpeg", ".gif", ".svg", ".css", ".woff", ".woff2", ".ico"]):
                continue
            script_lines.extend([
                f"  group('Step {idx:02d} - {method} {url[:45]}...', function () {{",
                f"    const res = http.{method.lower()}('{url}');",
                f"    check(res, {{ 'Step {idx:02d} OK': (r) => r.status >= 200 && r.status < 400 }});",
                f"    sleep(1);",
                f"  }});"
            ])
        script_lines.extend(["}", ""])
        code = "\n".join(script_lines)

        cursor.execute("UPDATE project_scripts SET content_js = ?, version = version + 1 WHERE script_id = ?", (code, script_id))
        conn.commit()

        folder = row["folder"] if "folder" in row.keys() and row["folder"] else ""
        save_script_file(row["project_id"], row["name"], folder, code, row["raw_har_content"])
    return {"status": "regenerated", "script_id": script_id, "content_js": code}

@app.delete("/api/v1/projects/{project_id}")
def delete_project(project_id: str):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM projects WHERE project_id = ?", (project_id,))
        conn.commit()
    return {"status": "deleted", "project_id": project_id}

@app.get("/api/v1/projects/{project_id}/scripts")
def list_project_scripts(project_id: str):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM project_scripts WHERE project_id = ? ORDER BY folder ASC, name ASC", (project_id,))
        rows = cursor.fetchall()
        return [dict(row) for row in rows]

class ScriptCreate(BaseModel):
    project_id: str
    name: str
    folder: Optional[str] = ""
    content_js: Optional[str] = None
    script_options: Optional[dict] = {}

class BacklogItemCreate(BaseModel):
    title: str
    description: Optional[str] = ""
    category: Optional[str] = "REQUIREMENT"
    priority: Optional[str] = "MEDIUM"

class ProjectRename(BaseModel):
    name: str

@app.get("/api/v1/projects/{project_id}/data-pools")
def list_project_data_pools(project_id: str):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM data_pools WHERE project_id = ? ORDER BY name ASC", (project_id,))
        rows = cursor.fetchall()
        result = []
        for r in rows:
            d = dict(r)
            d["sample_data"] = json.loads(d["sample_data"]) if d.get("sample_data") else []
            result.append(d)
        return result

# --- Project Clone & Lifecycle ---
@app.post("/api/v1/projects/{project_id}/clone")
def clone_project(project_id: str):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM projects WHERE project_id = ?", (project_id,))
        proj = cursor.fetchone()
        if not proj:
            raise HTTPException(status_code=404, detail="Project not found")

        new_project_id = str(uuid.uuid4())
        new_name = f"{proj['name']} (Kopie)"
        cursor.execute("""
            INSERT INTO projects (project_id, name, description, global_config)
            VALUES (?, ?, ?, ?)
        """, (new_project_id, new_name, proj['description'], proj['global_config']))

        # Deep Copy: Folders
        cursor.execute("SELECT * FROM project_folders WHERE project_id = ?", (project_id,))
        for f in cursor.fetchall():
            cursor.execute("""
                INSERT INTO project_folders (folder_id, project_id, name)
                VALUES (?, ?, ?)
            """, (str(uuid.uuid4()), new_project_id, f['name']))

        # Deep Copy: Scripts
        cursor.execute("SELECT * FROM project_scripts WHERE project_id = ?", (project_id,))
        for s in cursor.fetchall():
            s_folder = s['folder'] if 'folder' in s.keys() and s['folder'] else ''
            raw_har = s['raw_har_content'] if 'raw_har_content' in s.keys() else None
            cursor.execute("""
                INSERT INTO project_scripts (script_id, project_id, name, folder, content_js, script_options, raw_har_content, version)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, (str(uuid.uuid4()), new_project_id, s['name'], s_folder, s['content_js'], s['script_options'], raw_har, 1))

        # Deep Copy: Data Pools
        cursor.execute("SELECT * FROM data_pools WHERE project_id = ?", (project_id,))
        for p in cursor.fetchall():
            cursor.execute("""
                INSERT INTO data_pools (pool_id, project_id, name, pool_type, total_records, sample_data)
                VALUES (?, ?, ?, ?, ?, ?)
            """, (str(uuid.uuid4()), new_project_id, p['name'], p['pool_type'], p['total_records'], p['sample_data']))

        # Deep Copy: Backlog
        cursor.execute("SELECT * FROM project_backlog WHERE project_id = ?", (project_id,))
        for b in cursor.fetchall():
            cursor.execute("""
                INSERT INTO project_backlog (item_id, project_id, title, description, status, category, priority)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (str(uuid.uuid4()), new_project_id, b['title'], b['description'], b['status'], b['category'], b['priority']))

        conn.commit()

        # Initialize local disk & Git repo for the clone
        init_project_git_repo(new_project_id, new_name, proj['description'] or "", json.loads(proj['global_config']))
        cursor.execute("SELECT * FROM project_scripts WHERE project_id = ?", (new_project_id,))
        for s in cursor.fetchall():
            s_folder = s['folder'] if 'folder' in s.keys() and s['folder'] else ''
            raw_har = s['raw_har_content'] if 'raw_har_content' in s.keys() else None
            save_script_file(new_project_id, s['name'], s_folder, s['content_js'], raw_har)

    return {"status": "cloned", "new_project_id": new_project_id, "name": new_name}

@app.put("/api/v1/projects/{project_id}/rename")
def rename_project(project_id: str, payload: ProjectRename):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("UPDATE projects SET name = ? WHERE project_id = ?", (payload.name, project_id))
        conn.commit()
    return {"status": "renamed", "project_id": project_id, "name": payload.name}

# --- Project Backlog ---
@app.get("/api/v1/projects/{project_id}/backlog")
def list_backlog(project_id: str):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM project_backlog WHERE project_id = ? ORDER BY created_at DESC", (project_id,))
        rows = cursor.fetchall()
        return [dict(r) for r in rows]

@app.post("/api/v1/projects/{project_id}/backlog")
def create_backlog_item(project_id: str, payload: BacklogItemCreate):
    item_id = str(uuid.uuid4())
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO project_backlog (item_id, project_id, title, description, category, priority)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (item_id, project_id, payload.title, payload.description, payload.category, payload.priority))
        conn.commit()
    return {"status": "created", "item_id": item_id}

# --- Ordner-Verwaltung für Skripte ---
@app.get("/api/v1/projects/{project_id}/folders")
def list_folders(project_id: str):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT DISTINCT name FROM project_folders WHERE project_id = ? ORDER BY name ASC", (project_id,))
        folder_list = [r["name"] for r in cursor.fetchall()]
        cursor.execute("SELECT DISTINCT folder FROM project_scripts WHERE project_id = ? AND folder != ''", (project_id,))
        for r in cursor.fetchall():
            if r["folder"] and r["folder"] not in folder_list:
                folder_list.append(r["folder"])
        return sorted(folder_list)

@app.post("/api/v1/projects/{project_id}/folders")
def create_folder(project_id: str, payload: FolderCreate):
    folder_name = payload.name.strip().strip("/")
    if not folder_name:
        raise HTTPException(status_code=400, detail="Ordnername darf nicht leer sein.")
    folder_id = str(uuid.uuid4())
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            INSERT OR IGNORE INTO project_folders (folder_id, project_id, name)
            VALUES (?, ?, ?)
        """, (folder_id, project_id, folder_name))
        conn.commit()
    create_folder_on_disk(project_id, folder_name)
    return {"status": "created", "folder": folder_name}

@app.delete("/api/v1/projects/{project_id}/folders/{folder_name}")
def delete_folder(project_id: str, folder_name: str):
    folder_name = folder_name.strip()
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM project_folders WHERE project_id = ? AND name = ?", (project_id, folder_name))
        # Move any remaining scripts from this folder to root so nothing is accidentally lost
        cursor.execute("UPDATE project_scripts SET folder = '' WHERE project_id = ? AND folder = ?", (project_id, folder_name))
        conn.commit()
    delete_folder_on_disk(project_id, folder_name)
    return {"status": "deleted", "folder": folder_name}

@app.put("/api/v1/projects/{project_id}/folders/{folder_name}")
def rename_folder(project_id: str, folder_name: str, payload: FolderRename):
    old_folder = folder_name.strip()
    new_folder = payload.new_name.strip()
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("UPDATE project_folders SET name = ? WHERE project_id = ? AND name = ?", (new_folder, project_id, old_folder))
        cursor.execute("UPDATE project_scripts SET folder = ? WHERE project_id = ? AND folder = ?", (new_folder, project_id, old_folder))
        conn.commit()
    rename_folder_on_disk(project_id, old_folder, new_folder)
    return {"status": "renamed", "old_folder": old_folder, "new_folder": new_folder}

# --- Script Creation & Management ---
@app.post("/api/v1/scripts")
def create_script(payload: ScriptCreate):
    script_id = str(uuid.uuid4())
    default_boilerplate = """import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 1,
  duration: '10s',
};

export default function () {
  const res = http.get('https://httpbin.org/get');
  check(res, {
    'status is 200': (r) => r.status === 200,
  });
  sleep(1);
}
"""
    content = payload.content_js if payload.content_js else default_boilerplate
    folder = (payload.folder or "").strip()
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO project_scripts (script_id, project_id, name, folder, content_js, script_options)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (script_id, payload.project_id, payload.name, folder, content, json.dumps(payload.script_options or {})))
        conn.commit()
    save_script_file(payload.project_id, payload.name, folder, content)
    return {"status": "created", "script_id": script_id, "name": payload.name, "folder": folder}

@app.put("/api/v1/scripts/{script_id}")
def update_script(script_id: str, payload: ScriptUpdate):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM project_scripts WHERE script_id = ?", (script_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Script not found")
        cursor.execute("UPDATE project_scripts SET content_js = ?, version = version + 1 WHERE script_id = ?", (payload.content_js, script_id))
        conn.commit()
        folder = row["folder"] if "folder" in row.keys() and row["folder"] else ""
        save_script_file(row["project_id"], row["name"], folder, payload.content_js, row["raw_har_content"])
    return {"status": "updated", "script_id": script_id}

@app.put("/api/v1/scripts/{script_id}/move")
def move_script(script_id: str, payload: ScriptMove):
    new_folder = payload.folder.strip()
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM project_scripts WHERE script_id = ?", (script_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Script not found")
        old_folder = row["folder"] or ""
        cursor.execute("UPDATE project_scripts SET folder = ? WHERE script_id = ?", (new_folder, script_id))
        conn.commit()
        delete_script_from_disk(row["project_id"], row["name"], old_folder)
        save_script_file(row["project_id"], row["name"], new_folder, row["content_js"], row["raw_har_content"])
    return {"status": "moved", "script_id": script_id, "folder": new_folder}

@app.delete("/api/v1/scripts/{script_id}")
def delete_script(script_id: str):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM project_scripts WHERE script_id = ?", (script_id,))
        row = cursor.fetchone()
        if row:
            cursor.execute("DELETE FROM project_scripts WHERE script_id = ?", (script_id,))
            conn.commit()
            folder = row["folder"] if "folder" in row.keys() and row["folder"] else ""
            delete_script_from_disk(row["project_id"], row["name"], folder)
    return {"status": "deleted", "script_id": script_id}

# --- Lokale Git-Steuerung & Kontext-Aktionen ---
@app.get("/api/v1/projects/{project_id}/git/status")
def git_status_endpoint(project_id: str):
    return get_git_status(project_id)

@app.post("/api/v1/projects/{project_id}/git/commit")
def git_commit_endpoint(project_id: str, payload: GitCommitRequest):
    return git_commit(project_id, payload.message)

@app.get("/api/v1/projects/{project_id}/git/branches")
def git_branches_endpoint(project_id: str):
    return git_branches(project_id)

@app.post("/api/v1/projects/{project_id}/git/branch")
def git_branch_action(project_id: str, payload: GitBranchRequest):
    return git_checkout_or_create_branch(project_id, payload.branch_name, payload.create)

@app.get("/api/v1/projects/{project_id}/git/log")
def git_log_endpoint(project_id: str):
    return git_log(project_id)

@app.get("/api/v1/projects/{project_id}/git/diff")
def git_diff_endpoint(project_id: str):
    return {"diff": git_diff(project_id)}

# --- Freigabe / Release in die DB (Single Point of Truth für Controller) ---
@app.post("/api/v1/projects/{project_id}/release")
def create_release_endpoint(project_id: str, payload: ReleaseCreate):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM projects WHERE project_id = ?", (project_id,))
        proj = cursor.fetchone()
        if not proj:
            raise HTTPException(status_code=404, detail="Project not found")
        
        cursor.execute("SELECT script_id, name, folder, content_js, script_options, version FROM project_scripts WHERE project_id = ?", (project_id,))
        scripts = [dict(r) for r in cursor.fetchall()]

        cursor.execute("SELECT name FROM project_folders WHERE project_id = ?", (project_id,))
        folders = [r["name"] for r in cursor.fetchall()]

        log = git_log(project_id, limit=1)
        commit_hash = log[0]["hash"] if log else "initial"

        snapshot = {
            "project_name": proj["name"],
            "global_config": json.loads(proj["global_config"]),
            "scripts": scripts,
            "folders": folders,
            "released_at": str(datetime.utcnow())
        }

        release_id = str(uuid.uuid4())
        cursor.execute("""
            INSERT INTO project_releases (release_id, project_id, version, git_commit_hash, release_notes, snapshot_data, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (release_id, project_id, payload.version, commit_hash, payload.release_notes, json.dumps(snapshot), payload.created_by))
        conn.commit()

    return {
        "status": "released",
        "release_id": release_id,
        "version": payload.version,
        "git_commit_hash": commit_hash,
        "script_count": len(scripts)
    }

@app.get("/api/v1/projects/{project_id}/releases")
def list_releases_endpoint(project_id: str):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT release_id, project_id, version, git_commit_hash, release_notes, created_by, created_at FROM project_releases WHERE project_id = ? ORDER BY created_at DESC", (project_id,))
        rows = cursor.fetchall()
        return [dict(r) for r in rows]

# ==========================================
# 3. VuGen Browser-Recorder (HAR -> k6)
# ==========================================
@app.post("/api/v1/recorder/generate")
async def generate_from_url(payload: RecorderRequest):
    code = await record_url_to_k6(payload.url, payload.filter_assets)
    return {
        "status": "success",
        "url": payload.url,
        "k6_script": code
    }

# ==========================================
# 4. Interaktive 1-VU Sandbox
# ==========================================
@app.post("/api/v1/sandbox/run-1vu")
async def run_single_vu(payload: ScriptUpdate):
    return StreamingResponse(
        run_single_vu_sandbox(payload.content_js),
        media_type="text/event-stream"
    )

# ==========================================
# 5. Lasttest-Controller & Testläufe
# ==========================================
@app.get("/api/v1/runs")
def list_runs():
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM test_runs ORDER BY created_at DESC LIMIT 10")
        rows = cursor.fetchall()
        return [dict(row) for row in rows]

@app.post("/api/v1/runs/start")
def start_run(payload: RunCreate):
    run_id = str(uuid.uuid4())
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO test_runs (run_id, project_id, scenario_name, status, target_vus, duration_seconds, agent_count, total_requests, total_errors, avg_latency_ms)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (run_id, payload.project_id, payload.scenario_name, "RUNNING", payload.target_vus, payload.duration_seconds, 4, 1845000, 32, 68.4))
        conn.commit()
    return {
        "status": "started",
        "run_id": run_id,
        "target_vus": payload.target_vus,
        "agents_assigned": 4
    }
