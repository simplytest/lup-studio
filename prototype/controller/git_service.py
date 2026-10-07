import os
import subprocess
import json
from pathlib import Path
from typing import Dict, Any, List, Optional

WORKSPACE_ROOT = Path(__file__).parent.parent / "projects_workspace"

def get_project_dir(project_id: str) -> Path:
    WORKSPACE_ROOT.mkdir(parents=True, exist_ok=True)
    proj_dir = WORKSPACE_ROOT / project_id
    proj_dir.mkdir(parents=True, exist_ok=True)
    return proj_dir

def run_git_command(project_id: str, args: List[str]) -> Dict[str, Any]:
    cwd = get_project_dir(project_id)
    try:
        git_env = os.environ.copy()
        git_env["GIT_CONFIG_GLOBAL"] = "/dev/null"
        res = subprocess.run(
            ["git", "-c", "core.excludesFile="] + args,
            cwd=str(cwd),
            capture_output=True,
            text=True,
            timeout=10,
            env=git_env
        )
        return {
            "success": res.returncode == 0,
            "stdout": res.stdout.strip(),
            "stderr": res.stderr.strip(),
            "returncode": res.returncode
        }
    except Exception as e:
        return {
            "success": False,
            "stdout": "",
            "stderr": str(e),
            "returncode": -1
        }

def init_project_git_repo(project_id: str, project_name: str, description: str = "", global_config: Optional[dict] = None) -> Dict[str, Any]:
    proj_dir = get_project_dir(project_id)
    
    # 1. Boilerplate directories
    (proj_dir / "scripts").mkdir(parents=True, exist_ok=True)
    (proj_dir / "data").mkdir(parents=True, exist_ok=True)
    (proj_dir / "scenarios").mkdir(parents=True, exist_ok=True)
    (proj_dir / "reports").mkdir(parents=True, exist_ok=True)
    
    # 2. Boilerplate .gitignore
    gitignore_content = """# ==============================================================================
# luprunner Project .gitignore
# ==============================================================================

# Environment and sensitive keys
.env
*.env.local
*.secret

# Logs & temp files
*.log
temp/
*.tmp
.cache/

# Test execution reports & dumps
reports/
*.har.tmp

# OS generated files
.DS_Store
Thumbs.db
"""
    (proj_dir / ".gitignore").write_text(gitignore_content, encoding="utf-8")
    
    # 3. Boilerplate README.md
    readme_content = f"""# {project_name}

{description if description else 'Lasttest-Projekt in luprunner (Enterprise k6 Cluster).'}

---

## Verzeichnisstruktur
- `scripts/`: k6 Lasttest-Skripte (nach Themen/Ordnern gruppiert)
- `data/`: Testdaten-Pools (CSV, JSON, Tokens)
- `scenarios/`: Workload-Profile & Lastverteilung
- `reports/`: Lokale Auswertungsberichte

## Lokale Ausführung (1-VU Sanity Check)
```bash
k6 run scripts/<ordner>/<skript>.js
```

## Freigabe-Workflow
1. Lokal auf Disk im Git-Repository entwickeln & testen
2. Lokalen Commit durchführen (`git commit -m "..."`)
3. Über das luprunner Studio **"In DB freigeben (Release)"** wählen
4. Der Controller verteilt für verteilte 50.000 VU Lasttests ausschließlich freigegebene Stände aus der PostgreSQL-DB.
"""
    (proj_dir / "README.md").write_text(readme_content, encoding="utf-8")
    
    # 4. Boilerplate config.json
    cfg = global_config or {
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
    (proj_dir / "config.json").write_text(json.dumps(cfg, indent=2), encoding="utf-8")
    
    # 5. Git Init
    if not (proj_dir / ".git").exists():
        run_git_command(project_id, ["init", "-b", "main"])
        # Configure user locally if not set
        run_git_command(project_id, ["config", "user.name", "luprunner"])
        run_git_command(project_id, ["config", "user.email", "developer@luprunner.local"])
        # Initial commit
        run_git_command(project_id, ["add", "."])
        run_git_command(project_id, ["commit", "-m", "chore: initial project boilerplate and repository setup"])
        
    return {"status": "initialized", "path": str(proj_dir)}

def save_script_file(project_id: str, script_name: str, folder: str, content_js: str, raw_har: Optional[str] = None):
    proj_dir = get_project_dir(project_id)
    target_dir = proj_dir / "scripts"
    if folder and folder.strip():
        target_dir = target_dir / folder.strip()
    target_dir.mkdir(parents=True, exist_ok=True)
    
    # Save .js file
    js_file = target_dir / script_name
    js_file.write_text(content_js, encoding="utf-8")
    
    # Save .har file if present
    if raw_har:
        base_name = script_name.rsplit(".", 1)[0]
        har_file = target_dir / f"{base_name}.har"
        har_file.write_text(raw_har, encoding="utf-8")

def create_folder_on_disk(project_id: str, folder_name: str):
    proj_dir = get_project_dir(project_id)
    folder_path = proj_dir / "scripts" / folder_name.strip()
    folder_path.mkdir(parents=True, exist_ok=True)
    # create a .gitkeep so git tracks empty folders
    gitkeep = folder_path / ".gitkeep"
    if not gitkeep.exists():
        gitkeep.write_text("", encoding="utf-8")

def get_git_status(project_id: str) -> Dict[str, Any]:
    proj_dir = get_project_dir(project_id)
    if not (proj_dir / ".git").exists():
        return {
            "initialized": False,
            "branch": "none",
            "is_clean": True,
            "modified": [],
            "untracked": []
        }
    
    branch_res = run_git_command(project_id, ["branch", "--show-current"])
    branch = branch_res["stdout"] if branch_res["success"] and branch_res["stdout"] else "main"
    
    status_res = run_git_command(project_id, ["status", "--porcelain"])
    lines = status_res["stdout"].splitlines() if status_res["stdout"] else []
    
    modified = []
    untracked = []
    for line in lines:
        if line.startswith("??"):
            untracked.append(line[3:].strip())
        else:
            modified.append(line.strip())
            
    return {
        "initialized": True,
        "branch": branch,
        "is_clean": len(lines) == 0,
        "modified": modified,
        "untracked": untracked,
        "total_changes": len(lines)
    }

def git_commit(project_id: str, message: str) -> Dict[str, Any]:
    if not message or not message.strip():
        message = "update: automated commit from luprunner studio"
    
    # Stage all changes
    add_res = run_git_command(project_id, ["add", "-A"])
    if not add_res["success"]:
        return {"success": False, "error": add_res["stderr"]}
        
    commit_res = run_git_command(project_id, ["commit", "-m", message.strip()])
    if not commit_res["success"] and "nothing to commit" not in commit_res["stdout"]:
        return {"success": False, "error": commit_res["stderr"] or commit_res["stdout"]}
        
    # Get latest commit hash
    log_res = run_git_command(project_id, ["log", "-1", "--format=%h"])
    commit_hash = log_res["stdout"] if log_res["success"] else "unknown"
    
    return {
        "success": True,
        "commit_hash": commit_hash,
        "message": message,
        "output": commit_res["stdout"]
    }

def git_log(project_id: str, limit: int = 15) -> List[Dict[str, str]]:
    res = run_git_command(project_id, ["log", f"-{limit}", "--pretty=format:%h|%an|%ad|%s", "--date=short"])
    if not res["success"] or not res["stdout"]:
        return []
    
    commits = []
    for line in res["stdout"].splitlines():
        parts = line.split("|", 3)
        if len(parts) == 4:
            commits.append({
                "hash": parts[0],
                "author": parts[1],
                "date": parts[2],
                "message": parts[3]
            })
    return commits

def delete_script_from_disk(project_id: str, script_name: str, folder: str = ""):
    proj_dir = get_project_dir(project_id)
    target_dir = proj_dir / "scripts"
    if folder and folder.strip():
        target_dir = target_dir / folder.strip()
    js_file = target_dir / script_name
    if js_file.exists():
        js_file.unlink()
    base_name = script_name.rsplit(".", 1)[0]
    har_file = target_dir / f"{base_name}.har"
    if har_file.exists():
        har_file.unlink()

def rename_folder_on_disk(project_id: str, old_folder: str, new_folder: str):
    proj_dir = get_project_dir(project_id)
    old_dir = proj_dir / "scripts" / old_folder.strip()
    new_dir = proj_dir / "scripts" / new_folder.strip()
    if old_dir.exists():
        new_dir.parent.mkdir(parents=True, exist_ok=True)
        old_dir.rename(new_dir)

def delete_folder_on_disk(project_id: str, folder_name: str):
    import shutil
    proj_dir = get_project_dir(project_id)
    target_dir = proj_dir / "scripts" / folder_name.strip()
    root_dir = proj_dir / "scripts"
    if target_dir.exists():
        for item in target_dir.iterdir():
            if item.is_file() and item.name != ".gitkeep":
                dest = root_dir / item.name
                if dest.exists():
                    dest.unlink()
                item.rename(dest)
        shutil.rmtree(target_dir, ignore_errors=True)

def git_diff(project_id: str) -> str:
    # Stage intent for untracked files so new files appear in the diff
    run_git_command(project_id, ["add", "-N", "."])
    res = run_git_command(project_id, ["diff", "HEAD"])
    if res["success"] and res["stdout"]:
        return res["stdout"]
    res2 = run_git_command(project_id, ["diff"])
    if res2["success"] and res2["stdout"]:
        return res2["stdout"]
    if res["success"]:
        return "// Keine uncommitteten Änderungen (Working Tree sauber)."
    return res["stderr"] or "// Keine Änderungen vorhanden."

def git_branches(project_id: str) -> Dict[str, Any]:
    res = run_git_command(project_id, ["branch", "--list"])
    curr_res = run_git_command(project_id, ["branch", "--show-current"])
    current = curr_res["stdout"] if curr_res["success"] else "main"
    
    branches = []
    if res["success"] and res["stdout"]:
        for line in res["stdout"].splitlines():
            b_name = line.replace("*", "").strip()
            if b_name:
                branches.append(b_name)
    if not branches:
        branches = ["main"]
        
    return {
        "current": current,
        "branches": branches
    }

def git_checkout_or_create_branch(project_id: str, branch_name: str, create: bool = False) -> Dict[str, Any]:
    branch_name = branch_name.strip()
    args = ["checkout", "-b", branch_name] if create else ["checkout", branch_name]
    res = run_git_command(project_id, args)
    return {
        "success": res["success"],
        "branch": branch_name,
        "message": res["stdout"] or res["stderr"]
    }
