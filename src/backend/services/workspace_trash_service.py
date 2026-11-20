"""ZIP-backed trash operations for complete local workspaces."""

import os
import shutil
import stat
import uuid
import zipfile
from pathlib import Path, PurePosixPath


class WorkspaceTrashService:
    @staticmethod
    def archive_workspace(workspace_path: str, archive_path: str) -> Path:
        requested_source = Path(workspace_path).expanduser()
        if requested_source.is_symlink():
            raise ValueError(f"Symlink als Workspace-Wurzel kann nicht sicher archiviert werden: {requested_source}")
        source = requested_source.resolve()
        archive = Path(archive_path).expanduser().resolve()
        if not source.is_dir():
            raise FileNotFoundError(f"Workspace-Verzeichnis nicht gefunden: {source}")
        if archive.is_relative_to(source):
            raise ValueError("Das Workspace-Archiv darf nicht im Workspace liegen.")

        archive.parent.mkdir(parents=True, exist_ok=True)
        temporary_archive = archive.with_name(f".{archive.name}.{uuid.uuid4().hex}.tmp")
        try:
            with zipfile.ZipFile(temporary_archive, "w", compression=zipfile.ZIP_DEFLATED) as zipped:
                for path in sorted(source.rglob("*")):
                    if path.is_symlink():
                        raise ValueError(f"Symlink im Workspace kann nicht sicher archiviert werden: {path}")
                    relative = path.relative_to(source).as_posix()
                    if path.is_dir():
                        zipped.writestr(f"{relative}/", "")
                    elif path.is_file():
                        zipped.write(path, relative)
            os.replace(temporary_archive, archive)
            return archive
        except Exception:
            temporary_archive.unlink(missing_ok=True)
            raise

    @staticmethod
    def restore_workspace(archive_path: str, workspace_path: str) -> Path:
        archive = Path(archive_path).expanduser().resolve()
        destination = Path(workspace_path).expanduser().resolve()
        if not archive.is_file():
            raise FileNotFoundError(f"Workspace-Archiv nicht gefunden: {archive}")
        if destination.exists() or destination.is_symlink():
            raise FileExistsError(f"Am ursprünglichen Workspace-Pfad existiert bereits ein Ordner: {destination}")

        destination.parent.mkdir(parents=True, exist_ok=True)
        temporary_dir = destination.parent / f".{destination.name}.restore-{uuid.uuid4().hex}"
        temporary_dir.mkdir()
        try:
            with zipfile.ZipFile(archive, "r") as zipped:
                for info in zipped.infolist():
                    relative = PurePosixPath(info.filename)
                    if relative.is_absolute() or not relative.parts or ".." in relative.parts:
                        raise ValueError(f"Ungültiger Pfad im Workspace-Archiv: {info.filename}")
                    mode = info.external_attr >> 16
                    if stat.S_ISLNK(mode):
                        raise ValueError(f"Symlink im Workspace-Archiv wird nicht unterstützt: {info.filename}")
                    target = temporary_dir.joinpath(*relative.parts)
                    if info.is_dir():
                        target.mkdir(parents=True, exist_ok=True)
                    else:
                        target.parent.mkdir(parents=True, exist_ok=True)
                        with zipped.open(info) as source, target.open("wb") as output:
                            shutil.copyfileobj(source, output)
                        if mode:
                            target.chmod(mode & 0o777)
            os.replace(temporary_dir, destination)
            return destination
        except Exception:
            shutil.rmtree(temporary_dir, ignore_errors=True)
            raise

    @staticmethod
    def purge_archive(archive_path: str) -> None:
        archive = Path(archive_path).expanduser().resolve()
        if archive.exists():
            archive.unlink()
