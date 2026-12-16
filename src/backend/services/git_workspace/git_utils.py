"""Shared constants, starter templates, and low-level Git/hashing utilities."""

import hashlib
import os
import subprocess
from pathlib import Path
from typing import List, Optional, Tuple

TRASH_DIR_NAME = ".trash"
TRASH_ENTRIES_DIR_NAME = ".entries"

COMPANION_SIDECAR_SUFFIXES: Tuple[str, ...] = (
    ".meta.json",
    ".original.har",
    ".events.json",
    ".har.manifest.json",
    ".har.recipe.json",
)
COMPANION_ALL_SUFFIXES: Tuple[str, ...] = (*COMPANION_SIDECAR_SUFFIXES, ".har")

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

STANDARD_WORKSPACE_FOLDERS: Tuple[str, ...] = (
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


def resolve_workspace_path(local_disk_path: str) -> Path:
    """Expand and resolve a workspace path string to an absolute Path."""
    return Path(os.path.expanduser(local_disk_path)).resolve()


def validate_safe_segment(segment: str, label: str = "path segment") -> str:
    """Validate a single path segment against traversal, separators, `.git`, and flag injection."""
    if not isinstance(segment, str) or not segment or not segment.strip():
        raise ValueError(f"Invalid {label}: must be a non-empty string.")
    if "\x00" in segment:
        raise ValueError(f"Invalid {label}: NUL bytes are not allowed.")
    if "/" in segment or "\\" in segment:
        raise ValueError(f"Invalid {label}: path separators are not allowed.")
    stripped = segment.strip()
    if stripped in (".", ".."):
        raise ValueError(f"Invalid {label}: relative traversal segments are not allowed.")
    if stripped.lower() == ".git":
        raise ValueError(f"Invalid {label}: '.git' directory access is not allowed.")
    if segment.startswith("-") or stripped.startswith("-"):
        raise ValueError(f"Invalid {label}: leading '-' is not allowed.")
    return segment


def resolve_contained_path(workspace_dir: Path, *parts: str) -> Path:
    """Resolve one or more relative path parts safely inside `workspace_dir`."""
    resolved_root = Path(workspace_dir).resolve()
    validated_segments: List[str] = []

    for part in parts:
        if not isinstance(part, str) or not part or not part.strip():
            raise ValueError("Invalid workspace path: path part must be a non-empty string.")
        if "\x00" in part:
            raise ValueError("Invalid workspace path: NUL bytes are not allowed.")
        if "\\" in part:
            raise ValueError("Invalid workspace path: backslashes are not allowed.")
        if part.startswith("/") or Path(part).is_absolute():
            raise ValueError("Invalid workspace path: absolute paths are not allowed.")
        for segment in part.split("/"):
            validated_segments.append(validate_safe_segment(segment, label="path segment"))

    if not validated_segments:
        return resolved_root

    candidate = resolved_root.joinpath(*validated_segments)
    resolved_candidate = candidate.resolve()
    try:
        rel = resolved_candidate.relative_to(resolved_root)
    except ValueError as exc:
        raise ValueError(f"Path escapes workspace directory: {candidate}") from exc
    if any(seg.lower() == ".git" for seg in rel.parts):
        raise ValueError(f"Path targets protected .git directory: {candidate}")
    return resolved_candidate


def init_git_repo(workspace_dir: Path, log_errors: bool = True) -> None:
    """Initialize a Git repository on branch `main` with default luprunner author."""
    try:
        subprocess.run(["git", "init", "-b", "main"], cwd=str(workspace_dir), check=True, capture_output=True)
        subprocess.run(["git", "config", "user.name", "luprunner"], cwd=str(workspace_dir), check=True, capture_output=True)
        subprocess.run(
            ["git", "config", "user.email", "studio@luprunner.internal"],
            cwd=str(workspace_dir),
            check=True,
            capture_output=True,
        )
    except Exception as exc:
        if log_errors:
            print(f"[GitWorkspaceService] Warnung: Git init fehlgeschlagen: {exc}")


def commit_all_changes(workspace_dir: Path, message: str) -> None:
    """Stage all changes and commit in the given repository, logging on failure."""
    try:
        subprocess.run(["git", "add", "-A"], cwd=str(workspace_dir), check=True, capture_output=True)
        subprocess.run(["git", "commit", "-m", message], cwd=str(workspace_dir), check=True, capture_output=True)
    except Exception as exc:
        print(f"[GitWorkspaceService] Git commit notice: {exc}")


class WorkspaceGitUtilsMixin:
    """Low-level Git execution, path sanitization, hashing, and artifact lookup helpers."""

    @staticmethod
    def sanitize_folder_name(name: str) -> str:
        """Sanitize an arbitrary project name into a filesystem-safe folder name."""
        clean = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in name.strip())
        return clean or "project"

    @staticmethod
    def run_git(
        repo_path: str,
        args: List[str],
        check: bool = True,
        timeout: Optional[float] = None,
    ) -> subprocess.CompletedProcess:
        """Execute a Git command in `repo_path` with optional timeout enforcement."""
        resolved_repo = Path(repo_path).resolve()
        cmd = ["git", "-C", str(resolved_repo)] + list(args)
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
        """Return the ordered tuple of standard top-level workspace directories."""
        return STANDARD_WORKSPACE_FOLDERS

    @staticmethod
    def sha256_of_bytes(data: bytes) -> str:
        """Compute the lowercase hexadecimal SHA-256 digest of raw bytes."""
        return hashlib.sha256(data).hexdigest()

    @classmethod
    def sha256_of_file(cls, file_path: Path) -> Optional[str]:
        """Compute the SHA-256 digest of a file on disk, or None if unreadable."""
        try:
            return cls.sha256_of_bytes(file_path.read_bytes())
        except Exception:
            return None

    @classmethod
    def find_artifact_path(cls, workspace_path: Path, file_name: str) -> Optional[Path]:
        """Locate a physical artifact file inside the workspace, skipping `.git` and `.trash`."""
        if not file_name:
            return None
        for candidate in workspace_path.rglob(file_name):
            if any(part in (".git", TRASH_DIR_NAME) for part in candidate.parts):
                continue
            if candidate.is_file():
                return candidate
        return None
