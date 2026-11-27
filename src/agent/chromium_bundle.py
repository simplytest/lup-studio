"""Bereitstellung des mitgelieferten Chromium (Chrome for Testing).

Der Recorder startet immer diesen Browser, damit die Aufzeichnung nicht von
zufällig installierten System-Browsern (z. B. Vivaldi mit abweichendem
CDP-Verhalten) abhängt.

Bezug: offizielle, versionierte Chrome-for-Testing-Builds. Die Version ist im
Manifest `config/chromium.manifest.json` festgeschrieben; die Pakete werden bei
Bedarf nach `bin/chromium/<version>/<plattform>/` geladen und dort entpackt.
"""

import hashlib
import json
import logging
import os
import platform as platform_module
import shutil
import stat
import subprocess
import threading
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

import httpx

logger = logging.getLogger("luprunner.agent.chromium")

BUNDLED_BROWSER_ID = "luprunner-chromium"
BUNDLED_BROWSER_NAME = "LuP Chromium (mitgeliefert)"

DOWNLOAD_TIMEOUT_SECONDS = 600.0
_PROVISION_LOCK = threading.Lock()

# Suchmuster für das Binary, falls der Manifest-Pfad einmal abweicht.
_BINARY_HINTS = {
    "darwin": ("Google Chrome for Testing",),
    "win32": ("chrome.exe",),
    "linux": ("chrome",),
}


class ChromiumBundleError(RuntimeError):
    """Fehler bei Beschaffung oder Bereitstellung des mitgelieferten Chromium."""


def repo_root() -> Path:
    return Path(__file__).resolve().parents[2]


def manifest_path() -> Path:
    return repo_root() / "config" / "chromium.manifest.json"


def bundle_root() -> Path:
    return repo_root() / "bin" / "chromium"


def _macos_hardware_is_arm64() -> bool:
    """Erkennt die echte Hardware-Architektur, auch wenn der Python-Prozess
    unter Rosetta (x86_64) läuft. Für den zu startenden Browser zählt die
    Hardware, nicht die Architektur des aufrufenden Prozesses."""
    try:
        result = subprocess.run(
            ["sysctl", "-n", "hw.optional.arm64"],
            capture_output=True, text=True, timeout=3,
        )
        return result.returncode == 0 and result.stdout.strip() == "1"
    except (OSError, subprocess.SubprocessError):
        return False


def current_platform_key() -> str:
    system = platform_module.system().lower()
    machine = platform_module.machine().lower()
    if system == "darwin":
        if machine in {"arm64", "aarch64"} or _macos_hardware_is_arm64():
            return "mac-arm64"
        return "mac-x64"
    if system == "windows":
        return "win64" if machine in {"amd64", "x86_64", "arm64", "aarch64"} else "win32"
    return "linux-arm64" if machine in {"arm64", "aarch64"} else "linux64"


def load_manifest() -> Dict[str, Any]:
    path = manifest_path()
    if not path.is_file():
        raise ChromiumBundleError(f"Chromium-Manifest fehlt: {path}")
    try:
        with path.open("r", encoding="utf-8") as handle:
            return json.load(handle)
    except (OSError, ValueError) as exc:
        raise ChromiumBundleError(f"Chromium-Manifest ist unlesbar: {exc}") from exc


def _platform_entry(manifest: Dict[str, Any]) -> Dict[str, Any]:
    key = current_platform_key()
    entry = (manifest.get("platforms") or {}).get(key)
    if not entry or not entry.get("artifact"):
        raise ChromiumBundleError(f"Chrome for Testing ist für Plattform '{key}' nicht hinterlegt.")
    return entry


def version() -> str:
    override = os.getenv("LUP_CHROMIUM_VERSION")
    if override:
        return override
    return str(load_manifest().get("version") or "")


def install_dir() -> Path:
    return bundle_root() / version() / current_platform_key()


def _binary_in_root(root: Path) -> Optional[Path]:
    """Findet das Chrome-for-Testing-Binary unterhalb des Extraktionsordners."""
    for candidate in _BINARY_HINTS.get(platform_module.system().lower(), ()) + ("chrome",):
        match = next((p for p in root.rglob(candidate) if p.is_file()), None)
        if match:
            return match
    return None


def browser_binary_path() -> Optional[Path]:
    """Pfad zum bereitgestellten Binary, falls bereits vorhanden."""
    try:
        entry = _platform_entry(load_manifest())
        root = install_dir()
    except ChromiumBundleError:
        return None
    hinted = root / str(entry.get("executable") or "")
    if entry.get("executable") and hinted.is_file():
        return hinted
    if root.is_dir():
        return _binary_in_root(root)
    return None


def is_provisioned() -> bool:
    return browser_binary_path() is not None


def _expected_sha256(manifest: Dict[str, Any], platform_key: str) -> Optional[str]:
    entry = (manifest.get("platforms") or {}).get(platform_key) or {}
    value = entry.get("sha256")
    return value.lower() if isinstance(value, str) and value else None


def _download(url: str, target: Path, progress) -> str:
    digest = hashlib.sha256()
    with httpx.stream("GET", url, timeout=DOWNLOAD_TIMEOUT_SECONDS, follow_redirects=True,
                      trust_env=False) as response:
        response.raise_for_status()
        total = int(response.headers.get("content-length") or 0)
        done = 0
        with target.open("wb") as handle:
            for chunk in response.iter_bytes(chunk_size=1 << 20):
                handle.write(chunk)
                digest.update(chunk)
                done += len(chunk)
                if progress:
                    progress(done, total)
    return digest.hexdigest()


def _is_unsafe_member(name: str) -> bool:
    path = Path(name)
    return path.is_absolute() or ".." in path.parts


def _apply_stored_mode(target: Path, mode: int) -> None:
    if platform_module.system().lower() == "windows":
        return
    if mode & 0o7777:
        target.chmod(mode & 0o7777)


def _extract_safely(archive: Path, destination: Path) -> None:
    """Entpackt das Archiv und stellt plattformspezifische Metadaten sicher.

    Unter macOS wird zwingend ``ditto`` verwendet: Pythons ``zipfile`` verwirft
    erweiterte Attribute und Resource Forks, wodurch die von Google signierte
    Codesignatur von Chrome for Testing ungültig wird. Der Kernel beendet den
    Prozess dann beim Start mit ``EXC_BREAKPOINT`` (SIGTRAP). ``ditto`` erhält
    diese Metadaten, sodass die Signatur intakt bleibt.

    Auf anderen Plattformen wird die manuelle Extraktion genutzt, die
    Unix-Modi und Symlinks wiederherstellt.
    """
    destination.mkdir(parents=True, exist_ok=True)

    if platform_module.system().lower() == "darwin":
        result = subprocess.run(
            ["ditto", "-x", "-k", str(archive), str(destination)],
            capture_output=True, text=True, timeout=300,
        )
        if result.returncode != 0:
            raise ChromiumBundleError(
                f"ditto-Entpackung fehlgeschlagen: {result.stderr.strip()}"
            )
        # Quarantäne-Attribut entfernen, das Gatekeeper sonst am Start hindert.
        subprocess.run(
            ["xattr", "-dr", "com.apple.quarantine", str(destination)],
            capture_output=True, timeout=60,
        )
        return

    with zipfile.ZipFile(archive) as bundle:
        members = bundle.infolist()
        for member in members:
            if _is_unsafe_member(member.filename):
                raise ChromiumBundleError("Archiv enthält einen unzulässigen Pfad.")

        for member in sorted(members, key=lambda item: item.filename):
            target = destination / member.filename
            mode = member.external_attr >> 16

            if member.is_dir():
                target.mkdir(parents=True, exist_ok=True)
                _apply_stored_mode(target, mode)
                continue

            target.parent.mkdir(parents=True, exist_ok=True)

            if (mode & 0o170000) == 0o120000:  # Symlink (z. B. Framework/Helpers)
                link_target = bundle.read(member).decode("utf-8")
                if target.is_symlink() or target.exists():
                    target.unlink()
                os.symlink(link_target, target)
                continue

            with bundle.open(member) as source, target.open("wb") as out:
                shutil.copyfileobj(source, out)
            _apply_stored_mode(target, mode)


def _ensure_executable(binary: Path) -> None:
    if platform_module.system().lower() == "windows":
        return
    mode = binary.stat().st_mode
    binary.chmod(mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)


def ensure_browser_binary(progress=None) -> Path:
    """Liefert das Binary des mitgelieferten Chromium und lädt es bei Bedarf nach."""
    existing = browser_binary_path()
    if existing:
        return existing

    with _PROVISION_LOCK:
        existing = browser_binary_path()
        if existing:
            return existing

        manifest = load_manifest()
        platform_key = current_platform_key()
        entry = _platform_entry(manifest)
        url = f"{str(manifest.get('base_url', '')).rstrip('/')}/{version()}/{platform_key}/{entry['artifact']}"

        target_dir = install_dir()
        staging = target_dir.parent / f".staging-{platform_key}"
        shutil.rmtree(staging, ignore_errors=True)
        staging.mkdir(parents=True, exist_ok=True)
        archive = staging / entry["artifact"]

        logger.info("Lade mitgeliefertes Chromium %s (%s) von %s", version(), platform_key, url)
        try:
            checksum = _download(url, archive, progress)
        except httpx.HTTPError as exc:
            shutil.rmtree(staging, ignore_errors=True)
            raise ChromiumBundleError(f"Chromium-Download fehlgeschlagen: {exc}") from exc
        except OSError as exc:
            shutil.rmtree(staging, ignore_errors=True)
            raise ChromiumBundleError(f"Chromium-Download fehlgeschlagen: {exc}") from exc

        expected = _expected_sha256(manifest, platform_key)
        if expected and expected != checksum:
            shutil.rmtree(staging, ignore_errors=True)
            raise ChromiumBundleError("Prüfsumme des Chromium-Pakets stimmt nicht mit dem Manifest überein.")

        try:
            _extract_safely(archive, staging)
        except (zipfile.BadZipFile, OSError, ChromiumBundleError) as exc:
            shutil.rmtree(staging, ignore_errors=True)
            raise ChromiumBundleError(f"Chromium-Paket konnte nicht entpackt werden: {exc}") from exc

        hinted = staging / str(entry.get("executable") or "")
        binary = hinted if entry.get("executable") and hinted.is_file() else _binary_in_root(staging)
        if not binary:
            shutil.rmtree(staging, ignore_errors=True)
            raise ChromiumBundleError("Chrome-for-Testing-Binary wurde im Paket nicht gefunden.")
        _ensure_executable(binary)

        shutil.rmtree(target_dir, ignore_errors=True)
        target_dir.parent.mkdir(parents=True, exist_ok=True)
        staging.rename(target_dir)

        provenance = {
            "version": version(),
            "platform": platform_key,
            "source": url,
            "sha256": checksum,
            "installed_at": datetime.now(timezone.utc).isoformat(),
        }
        try:
            (target_dir / ".provenance.json").write_text(
                json.dumps(provenance, indent=2), encoding="utf-8"
            )
        except OSError as exc:
            logger.warning("Provenienz-Datei konnte nicht geschrieben werden: %s", exc)

        resolved = browser_binary_path()
        if not resolved:
            raise ChromiumBundleError("Chromium wurde bereitgestellt, das Binary ist aber nicht auffindbar.")
        logger.info("Mitgeliefertes Chromium bereit: %s", resolved)
        return resolved
