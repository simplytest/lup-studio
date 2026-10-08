import os
import shutil
import subprocess
from pathlib import Path
from typing import Dict, Any, Optional


class K6Service:
    @staticmethod
    def find_k6_binary() -> Optional[str]:
        # 1. App-eigenes Unterverzeichnis bin/k6 (Priority 1: Standalone im App-Runtime-Ordner)
        app_bin = Path(__file__).resolve().parents[3] / "bin" / "k6"
        if app_bin.exists() and os.access(app_bin, os.X_OK):
            return str(app_bin)

        # 2. Aus Umgebungsvariable
        env_path = os.getenv("K6_BIN_PATH")
        if env_path and Path(env_path).exists() and os.access(env_path, os.X_OK):
            return env_path

        # 3. Im System-PATH suchen
        found = shutil.which("k6")
        if found:
            return found

        # 4. Typische Standardpfade auf macOS & Linux prüfen
        candidates = [
            "/usr/local/bin/k6",
            "/opt/homebrew/bin/k6",
            "/usr/bin/k6",
            str(Path.home() / ".local/bin/k6")
        ]
        for c in candidates:
            if Path(c).exists() and os.access(c, os.X_OK):
                return c
        return None

    @classmethod
    def get_status(cls) -> Dict[str, Any]:
        k6_path = cls.find_k6_binary()
        if not k6_path:
            return {
                "installed": False,
                "version": None,
                "path": None,
                "install_instructions": {
                    "macos": "brew install k6",
                    "debian_ubuntu": "sudo gpg -k && sudo apt-get install k6 (siehe INSTALL.md)",
                    "docker": "docker run --rm -i grafana/k6 run -"
                }
            }

        try:
            res = subprocess.run([k6_path, "version"], capture_output=True, text=True, timeout=5)
            version_str = res.stdout.strip() or res.stderr.strip()
            return {
                "installed": True,
                "version": version_str,
                "path": k6_path,
                "install_instructions": None
            }
        except Exception as e:
            return {
                "installed": True,
                "version": "unknown",
                "path": k6_path,
                "error": str(e)
            }
