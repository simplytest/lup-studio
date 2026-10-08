import os
import subprocess
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.backend.db.connection import get_db
from src.backend.api.auth_router import get_current_user
from src.backend.models.auth_dto import UserResponse
from src.backend.db.repositories.project_repo import ProjectRepository

router = APIRouter(prefix="/api/v1/terminal", tags=["Terminal"])


class TerminalExecRequest(BaseModel):
    command: str
    project_id: Optional[str] = None
    cwd: Optional[str] = None


class TerminalExecResponse(BaseModel):
    stdout: str
    stderr: str
    exit_code: int
    cwd: str


@router.post("/execute", response_model=TerminalExecResponse)
def execute_command(
    req: TerminalExecRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Führt einen Befehl im lokalen Projekt-Workspace auf dem Mac aus."""
    # 1. Zielverzeichnis (CWD) bestimmen
    target_cwd = None
    if req.project_id:
        try:
            import uuid
            proj_repo = ProjectRepository(db)
            project = proj_repo.get_by_id(uuid.UUID(req.project_id))
            if project and project.config_json and "local_disk_path" in project.config_json:
                candidate = project.config_json["local_disk_path"]
                if Path(candidate).exists():
                    target_cwd = candidate
        except Exception:
            pass

    if not target_cwd:
        if req.cwd and Path(req.cwd).exists():
            target_cwd = req.cwd
        elif current_user.local_workspace_path and Path(current_user.local_workspace_path).exists():
            target_cwd = current_user.local_workspace_path
        else:
            target_cwd = str(Path.home())

    cmd = req.command.strip()
    if not cmd:
        return TerminalExecResponse(stdout="", stderr="", exit_code=0, cwd=target_cwd)

    # 2. Spezialfall: 'cd' Befehl
    if cmd.startswith("cd ") or cmd == "cd":
        parts = cmd.split(maxsplit=1)
        dest = parts[1].strip() if len(parts) > 1 else str(Path.home())
        new_path = Path(target_cwd) / Path(dest).expanduser()
        try:
            resolved = new_path.resolve()
            if resolved.exists() and resolved.is_dir():
                return TerminalExecResponse(
                    stdout="",
                    stderr="",
                    exit_code=0,
                    cwd=str(resolved)
                )
            else:
                return TerminalExecResponse(
                    stdout="",
                    stderr=f"cd: Verzeichnis nicht gefunden: {dest}",
                    exit_code=1,
                    cwd=target_cwd
                )
        except Exception as e:
            return TerminalExecResponse(
                stdout="",
                stderr=f"cd: Fehler: {str(e)}",
                exit_code=1,
                cwd=target_cwd
            )

    # 3. Standard-Befehl ausführen (zsh / bash)
    try:
        proc = subprocess.run(
            cmd,
            shell=True,
            cwd=target_cwd,
            capture_output=True,
            text=True,
            timeout=25,
            executable="/bin/zsh" if Path("/bin/zsh").exists() else "/bin/bash",
            env={
                **os.environ,
                "TERM": "xterm-256color",
                "PATH": f"{os.environ.get('PATH', '')}:/usr/local/bin:/opt/homebrew/bin"
            }
        )
        return TerminalExecResponse(
            stdout=proc.stdout or "",
            stderr=proc.stderr or "",
            exit_code=proc.returncode,
            cwd=target_cwd
        )
    except subprocess.TimeoutExpired:
        return TerminalExecResponse(
            stdout="",
            stderr="Befehl hat das Zeitlimit überschritten (Timeout > 25s).",
            exit_code=124,
            cwd=target_cwd
        )
    except Exception as e:
        return TerminalExecResponse(
            stdout="",
            stderr=f"Ausführungsfehler: {str(e)}",
            exit_code=1,
            cwd=target_cwd
        )
