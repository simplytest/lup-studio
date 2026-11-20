import os
import re
import subprocess
import uuid
from pathlib import Path
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.backend.db.connection import get_db
from src.backend.db.models import Project
from src.backend.api.auth_router import get_current_user
from src.backend.models.auth_dto import UserResponse

router = APIRouter(prefix="/api/v1/projects/{project_id}/git", tags=["Git Version Control"])


# ==============================================================================
# DTO MODELS
# ==============================================================================

class GitFileStatus(BaseModel):
    path: str
    file_name: str
    folder_path: str
    status: str          # 'modified', 'added', 'deleted', 'untracked', 'renamed'
    status_code: str     # 'M', 'A', 'D', '?', 'R'
    is_staged: bool = False


class GitStashItem(BaseModel):
    index: int
    name: str
    message: str
    date: str


class GitBranchItem(BaseModel):
    name: str
    is_current: bool
    is_remote: bool
    commit_hash: str
    commit_msg: str


class GitCommitItem(BaseModel):
    hash: str
    short_hash: str
    author_name: str
    author_email: str
    date: str
    relative_date: str
    message: str
    refs: str
    files_changed: Optional[int] = 0
    insertions: Optional[int] = 0
    deletions: Optional[int] = 0


class GitStatusResponse(BaseModel):
    branch: str
    tracking: Optional[str] = None
    is_clean: bool
    staged: List[GitFileStatus]
    unstaged: List[GitFileStatus]
    stashes: List[GitStashItem]
    branches: List[GitBranchItem]
    last_commit: Optional[Dict[str, Any]] = None
    workspace_path: str


class GitStageRequest(BaseModel):
    paths: List[str] = ["*"]


class GitUnstageRequest(BaseModel):
    paths: List[str] = ["*"]


class GitDiscardRequest(BaseModel):
    paths: List[str]


class GitCommitRequest(BaseModel):
    message: str
    amend: bool = False
    stage_all: bool = False


class GitBranchCreateRequest(BaseModel):
    name: str
    checkout: bool = True


class GitBranchCheckoutRequest(BaseModel):
    name: str


class GitStashRequest(BaseModel):
    action: str = "create"  # 'create', 'pop', 'apply', 'drop'
    message: Optional[str] = None
    index: Optional[int] = 0


class GitDiffResponse(BaseModel):
    path: str
    staged: bool
    diff: str
    old_content: str
    new_content: str


# ==============================================================================
# HELPER FUNCTIONS
# ==============================================================================

def get_project_workspace_path(project_id: uuid.UUID, db: Session, user: UserResponse) -> Path:
    """Ermittelt das physische Git-Workspace-Verzeichnis eines Projekts."""
    project = db.query(Project).filter(
        Project.id == project_id,
        Project.owner_id == user.id,
        Project.deleted_at.is_(None)
    ).first()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    cfg = project.config_json or {}
    candidate = cfg.get("local_disk_path") or cfg.get("local_path")
    if candidate:
        p = Path(candidate).resolve()
        if p.exists() and p.is_dir() and (p / ".git").exists():
            return p

    # Fallback auf Standardverzeichnis
    default_base = Path(user.local_workspace_path or Path.home() / ".luprunner" / "workspaces").resolve()
    safe_name = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in project.name.strip())
    p = default_base / safe_name
    if p.exists() and (p / ".git").exists():
        return p

    # Workspace initialisieren falls Verzeichnis existiert aber kein Git Repo
    if p.exists():
        subprocess.run(["git", "init"], cwd=str(p), capture_output=True)
        return p

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f"Kein lokales Git-Repository für Projekt '{project.name}' gefunden ({p})."
    )


def run_git_cmd(repo_path: Path, args: List[str], check: bool = True) -> subprocess.CompletedProcess:
    """Führt einen Git-Befehl sicher im Repository aus."""
    cmd = ["git", "-C", str(repo_path)] + args
    res = subprocess.run(cmd, capture_output=True, text=True, errors="replace")
    if check and res.returncode != 0:
        err = res.stderr.strip() or res.stdout.strip() or f"Exit Code {res.returncode}"
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Git Fehler: {err}")
    return res


# ==============================================================================
# API ENDPOINTS
# ==============================================================================

@router.get("/status", response_model=GitStatusResponse)
def get_git_status(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Liest den aktuellen Git-Status (Branch, Staged, Unstaged, Stashes, Branches)."""
    repo_path = get_project_workspace_path(project_id, db, current_user)

    # 1. Branch ermitteln
    b_res = run_git_cmd(repo_path, ["branch", "--show-current"], check=False)
    branch = b_res.stdout.strip() or "HEAD (detached)"

    # 2. Tracking Upstream prüfen
    t_res = run_git_cmd(repo_path, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"], check=False)
    tracking = t_res.stdout.strip() if t_res.returncode == 0 else None

    # 3. Status --porcelain parsen
    st_res = run_git_cmd(repo_path, ["status", "--porcelain=v1", "-uall"], check=False)
    staged: List[GitFileStatus] = []
    unstaged: List[GitFileStatus] = []

    for raw_line in st_res.stdout.splitlines():
        if len(raw_line) < 4:
            continue
        index_status = raw_line[0]
        work_status = raw_line[1]
        file_path = raw_line[3:].strip()
        if " -> " in file_path:
            file_path = file_path.split(" -> ")[1].strip()
        if (file_path.startswith('"') and file_path.endswith('"')) or (file_path.startswith("'") and file_path.endswith("'")):
            file_path = file_path[1:-1]

        file_name = Path(file_path).name
        parent_dir = str(Path(file_path).parent).replace("\\", "/")
        folder_path = "/" if parent_dir == "." else f"/{parent_dir}"

        # Staged Änderungen (Index Status)
        if index_status not in (" ", "?"):
            status_desc = {
                "M": "modified",
                "A": "added",
                "D": "deleted",
                "R": "renamed",
                "C": "copied"
            }.get(index_status, "modified")
            staged.append(GitFileStatus(
                path=file_path,
                file_name=file_name,
                folder_path=folder_path,
                status=status_desc,
                status_code=index_status,
                is_staged=True
            ))

        # Unstaged Änderungen (Working Tree Status)
        if work_status != " " or index_status == "?":
            status_desc = "untracked" if (index_status == "?" or work_status == "?") else {
                "M": "modified",
                "D": "deleted"
            }.get(work_status, "modified")
            code = "?" if (index_status == "?" or work_status == "?") else work_status
            unstaged.append(GitFileStatus(
                path=file_path,
                file_name=file_name,
                folder_path=folder_path,
                status=status_desc,
                status_code=code,
                is_staged=False
            ))

    # 4. Stashes parsen
    stash_res = run_git_cmd(repo_path, ["stash", "list", "--pretty=format:%gd\x1f%h\x1f%cr\x1f%gs"], check=False)
    stashes: List[GitStashItem] = []
    if stash_res.returncode == 0 and stash_res.stdout.strip():
        for line in stash_res.stdout.strip().splitlines():
            parts = line.split("\x1f")
            if len(parts) >= 4:
                idx_match = re.search(r"\{(\d+)\}", parts[0])
                idx = int(idx_match.group(1)) if idx_match else len(stashes)
                stashes.append(GitStashItem(
                    index=idx,
                    name=parts[0],
                    date=parts[2],
                    message=parts[3]
                ))

    # 5. Branches parsen
    br_res = run_git_cmd(repo_path, ["branch", "-a", "--format=%(refname:short)\x1f%(HEAD)\x1f%(objectname:short)\x1f%(subject)"], check=False)
    branches: List[GitBranchItem] = []
    if br_res.returncode == 0 and br_res.stdout.strip():
        for line in br_res.stdout.strip().splitlines():
            parts = line.split("\x1f")
            if len(parts) >= 4:
                b_name = parts[0]
                is_cur = parts[1].strip() == "*"
                branches.append(GitBranchItem(
                    name=b_name,
                    is_current=is_cur,
                    is_remote=b_name.startswith("origin/") or "/" in b_name,
                    commit_hash=parts[2],
                    commit_msg=parts[3]
                ))

    # 6. Letzter Commit
    last_res = run_git_cmd(repo_path, ["log", "-1", "--pretty=format:%H\x1f%h\x1f%an\x1f%ar\x1f%s"], check=False)
    last_commit = None
    if last_res.returncode == 0 and last_res.stdout.strip():
        l_parts = last_res.stdout.strip().split("\x1f")
        if len(l_parts) >= 5:
            last_commit = {
                "hash": l_parts[0],
                "short_hash": l_parts[1],
                "author": l_parts[2],
                "date": l_parts[3],
                "message": l_parts[4]
            }

    return GitStatusResponse(
        branch=branch,
        tracking=tracking,
        is_clean=(len(staged) == 0 and len(unstaged) == 0),
        staged=staged,
        unstaged=unstaged,
        stashes=stashes,
        branches=branches,
        last_commit=last_commit,
        workspace_path=str(repo_path)
    )


@router.post("/stage")
def stage_files(
    project_id: uuid.UUID,
    req: GitStageRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Bereitet Dateien für den Commit vor (git add)."""
    repo_path = get_project_workspace_path(project_id, db, current_user)
    if not req.paths or "*" in req.paths:
        run_git_cmd(repo_path, ["add", "-A"])
    else:
        run_git_cmd(repo_path, ["add", "--"] + req.paths)
    return {"status": "ok", "staged_count": len(req.paths)}


@router.post("/unstage")
def unstage_files(
    project_id: uuid.UUID,
    req: GitUnstageRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Nimmt bereitgestellte Dateien aus dem Index zurück (git restore --staged)."""
    repo_path = get_project_workspace_path(project_id, db, current_user)
    if not req.paths or "*" in req.paths:
        run_git_cmd(repo_path, ["restore", "--staged", "."], check=False)
    else:
        run_git_cmd(repo_path, ["restore", "--staged", "--"] + req.paths, check=False)
    return {"status": "ok"}


@router.post("/discard")
def discard_changes(
    project_id: uuid.UUID,
    req: GitDiscardRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Verwirft Änderungen im Arbeitsverzeichnis (git checkout / git clean)."""
    repo_path = get_project_workspace_path(project_id, db, current_user)
    if not req.paths:
        return {"status": "ok"}

    for p in req.paths:
        # Falls es eine ungetrackte Datei ist, löschen
        full_p = repo_path / p
        if full_p.exists():
            # Prüfen ob getrackt
            ls_res = run_git_cmd(repo_path, ["ls-files", p], check=False)
            if ls_res.stdout.strip():
                run_git_cmd(repo_path, ["checkout", "HEAD", "--", p], check=False)
            else:
                if full_p.is_dir():
                    import shutil
                    shutil.rmtree(full_p, ignore_errors=True)
                else:
                    full_p.unlink(missing_ok=True)
        else:
            # Gelöschte Datei wiederherstellen
            run_git_cmd(repo_path, ["checkout", "HEAD", "--", p], check=False)

    return {"status": "ok"}


@router.post("/commit")
def commit_changes(
    project_id: uuid.UUID,
    req: GitCommitRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Führt einen Git-Commit durch."""
    repo_path = get_project_workspace_path(project_id, db, current_user)
    msg = req.message.strip()
    if not msg:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Commit-Nachricht darf nicht leer sein.")

    if req.stage_all:
        run_git_cmd(repo_path, ["add", "-A"])

    cmd = ["commit", "-m", msg]
    if req.amend:
        cmd.append("--amend")

    run_git_cmd(repo_path, cmd)

    # Neuen Hash ermitteln
    hash_res = run_git_cmd(repo_path, ["rev-parse", "HEAD"])
    return {
        "status": "ok",
        "commit_hash": hash_res.stdout.strip(),
        "message": msg
    }


@router.get("/diff", response_model=GitDiffResponse)
def get_diff(
    project_id: uuid.UUID,
    path: str = Query(..., description="Relativer Dateipfad"),
    staged: bool = Query(False, description="Staged Diff (HEAD vs Index)"),
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Liefert das Diff sowie Original- und Neu-Inhalt einer Datei."""
    repo_path = get_project_workspace_path(project_id, db, current_user)
    full_path = repo_path / path

    diff_args = ["diff", "--no-color"]
    if staged:
        diff_args.append("--staged")
    diff_args.extend(["--", path])

    diff_res = run_git_cmd(repo_path, diff_args, check=False)
    diff_text = diff_res.stdout

    # Originalinhalt (aus HEAD)
    head_res = run_git_cmd(repo_path, ["show", f"HEAD:{path}"], check=False)
    old_content = head_res.stdout if head_res.returncode == 0 else ""

    # Neuer Inhalt
    if staged:
        stage_res = run_git_cmd(repo_path, ["show", f":{path}"], check=False)
        new_content = stage_res.stdout if stage_res.returncode == 0 else ""
    else:
        if full_path.exists() and full_path.is_file():
            try:
                new_content = full_path.read_text(encoding="utf-8", errors="replace")
            except Exception:
                new_content = ""
        else:
            new_content = ""

    return GitDiffResponse(
        path=path,
        staged=staged,
        diff=diff_text,
        old_content=old_content,
        new_content=new_content
    )


@router.get("/log", response_model=List[GitCommitItem])
def get_git_log(
    project_id: uuid.UUID,
    limit: int = Query(50, ge=1, le=200),
    skip: int = Query(0, ge=0),
    search: Optional[str] = Query(None),
    branch: Optional[str] = Query(None),
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Liefert die Commit-Historie (Git Log) für das Git-Log Fenster unten."""
    repo_path = get_project_workspace_path(project_id, db, current_user)

    cmd = [
        "log",
        f"-n{limit}",
        f"--skip={skip}",
        "--pretty=format:%H\x1f%h\x1f%an\x1f%ae\x1f%ad\x1f%ar\x1f%s\x1f%D",
        "--date=iso",
        "--shortstat"
    ]
    if search:
        cmd.extend([f"--grep={search}", "-i"])
    if branch:
        cmd.append(branch)

    log_res = run_git_cmd(repo_path, cmd, check=False)
    commits: List[GitCommitItem] = []

    if log_res.returncode != 0 or not log_res.stdout.strip():
        return commits

    # Parsen des Outputs: Jeder Commit besteht aus einer Zeile Metadaten gefolgt optional von shortstat
    raw_blocks = log_res.stdout.strip().split("\n\n")
    for block in raw_blocks:
        lines = block.strip().splitlines()
        if not lines:
            continue
        meta_line = lines[0]
        parts = meta_line.split("\x1f")
        if len(parts) < 7:
            continue

        c_hash = parts[0]
        short_h = parts[1]
        author = parts[2]
        email = parts[3]
        date_str = parts[4]
        rel_date = parts[5]
        msg = parts[6]
        refs = parts[7] if len(parts) > 7 else ""

        files_c = 0
        ins = 0
        dels = 0
        if len(lines) > 1:
            stat_line = lines[1]
            m_fc = re.search(r"(\d+)\s+file", stat_line)
            m_ins = re.search(r"(\d+)\s+insertion", stat_line)
            m_del = re.search(r"(\d+)\s+deletion", stat_line)
            if m_fc: files_c = int(m_fc.group(1))
            if m_ins: ins = int(m_ins.group(1))
            if m_del: dels = int(m_del.group(1))

        commits.append(GitCommitItem(
            hash=c_hash,
            short_hash=short_h,
            author_name=author,
            author_email=email,
            date=date_str,
            relative_date=rel_date,
            message=msg,
            refs=refs,
            files_changed=files_c,
            insertions=ins,
            deletions=dels
        ))

    return commits


@router.post("/branches")
def create_branch(
    project_id: uuid.UUID,
    req: GitBranchCreateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Erstellt einen neuen Branch."""
    repo_path = get_project_workspace_path(project_id, db, current_user)
    name = req.name.strip().replace(" ", "-")
    if not name:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Branch-Name darf nicht leer sein.")

    args = ["checkout", "-b", name] if req.checkout else ["branch", name]
    run_git_cmd(repo_path, args)
    return {"status": "ok", "branch": name}


@router.post("/branches/checkout")
def checkout_branch(
    project_id: uuid.UUID,
    req: GitBranchCheckoutRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Wechselt den Branch (git checkout)."""
    repo_path = get_project_workspace_path(project_id, db, current_user)
    name = req.name.strip()
    if not name:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Branch-Name erforderlich.")

    run_git_cmd(repo_path, ["checkout", name])
    return {"status": "ok", "branch": name}


@router.post("/stash")
def handle_stash(
    project_id: uuid.UUID,
    req: GitStashRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Verwaltet Stashes (create/push, pop, apply, drop)."""
    repo_path = get_project_workspace_path(project_id, db, current_user)
    action = req.action.lower()

    if action in ("create", "push"):
        cmd = ["stash", "push", "-u"]
        if req.message:
            cmd.extend(["-m", req.message.strip()])
        run_git_cmd(repo_path, cmd)
    elif action == "pop":
        target = f"stash@{{{req.index or 0}}}"
        run_git_cmd(repo_path, ["stash", "pop", target])
    elif action == "apply":
        target = f"stash@{{{req.index or 0}}}"
        run_git_cmd(repo_path, ["stash", "apply", target])
    elif action == "drop":
        target = f"stash@{{{req.index or 0}}}"
        run_git_cmd(repo_path, ["stash", "drop", target])
    elif action == "clear":
        run_git_cmd(repo_path, ["stash", "clear"])
    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Unbekannte Stash-Aktion '{action}'.")

    return {"status": "ok", "action": action}


@router.delete("/branches/{branch_name:path}")
def delete_branch(
    project_id: uuid.UUID,
    branch_name: str,
    force: bool = Query(True, description="Erzwingt Löschen (-D)"),
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Löscht einen lokalen Branch."""
    repo_path = get_project_workspace_path(project_id, db, current_user)
    # Nicht den aktuellen Branch löschen
    cur_res = run_git_cmd(repo_path, ["branch", "--show-current"], check=False)
    if cur_res.stdout.strip() == branch_name:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Der aktive Branch kann nicht gelöscht werden.")

    flag = "-D" if force else "-d"
    run_git_cmd(repo_path, ["branch", flag, branch_name])
    return {"status": "ok", "deleted": branch_name}


class GitBranchMergeRequest(BaseModel):
    branch: str


@router.post("/branches/merge")
def merge_branch(
    project_id: uuid.UUID,
    req: GitBranchMergeRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Führt einen Branch in den aktuellen Branch zusammen (git merge)."""
    repo_path = get_project_workspace_path(project_id, db, current_user)
    run_git_cmd(repo_path, ["merge", req.branch.strip()])
    return {"status": "ok", "merged": req.branch}


@router.get("/stash/{index}")
def get_stash_details(
    project_id: uuid.UUID,
    index: int,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Liefert die Diff-Details und geänderten Dateien eines Stashes."""
    repo_path = get_project_workspace_path(project_id, db, current_user)
    target = f"stash@{{{index}}}"
    diff_res = run_git_cmd(repo_path, ["stash", "show", "-p", target], check=False)
    stat_res = run_git_cmd(repo_path, ["stash", "show", "--name-status", target], check=False)
    files = []
    for line in stat_res.stdout.splitlines():
        if "\t" in line:
            st, p = line.split("\t", 1)
            files.append({"status": st.strip(), "path": p.strip()})
    return {
        "index": index,
        "target": target,
        "diff": diff_res.stdout,
        "files": files
    }
