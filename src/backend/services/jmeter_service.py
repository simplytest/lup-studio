import os
import shutil
import subprocess
from pathlib import Path
from typing import Dict, Any, Optional


class JMeterService:
    @staticmethod
    def find_jmeter_binary() -> Optional[str]:
        # 1. App-eigenes Unterverzeichnis bin/jmeter (Priority 1: Standalone im App-Runtime-Ordner)
        app_bin = Path(__file__).resolve().parents[3] / "bin" / "jmeter"
        if app_bin.exists() and os.access(app_bin, os.X_OK):
            return str(app_bin)

        # 1b. Direktes Binary in bin/apache-jmeter*/bin/jmeter
        try:
            for dist_dir in (Path(__file__).resolve().parents[3] / "bin").glob("apache-jmeter*/bin/jmeter"):
                if os.access(dist_dir, os.X_OK):
                    return str(dist_dir)
        except Exception:
            pass

        # 2. Aus spezifischer Umgebungsvariable
        env_bin = os.getenv("JMETER_BIN_PATH")
        if env_bin and Path(env_bin).exists() and os.access(env_bin, os.X_OK):
            return env_bin

        # 3. Aus JMETER_HOME
        jmeter_home = os.getenv("JMETER_HOME")
        if jmeter_home:
            home_bin = Path(jmeter_home) / "bin" / "jmeter"
            if home_bin.exists() and os.access(home_bin, os.X_OK):
                return str(home_bin)

        # 4. Im System-PATH suchen
        found = shutil.which("jmeter")
        if found:
            return found

        # 4. Typische Standardpfade auf macOS & Linux prüfen
        candidates = [
            "/opt/homebrew/bin/jmeter",
            "/usr/local/bin/jmeter",
            "/usr/bin/jmeter",
            str(Path.home() / ".local/bin/jmeter"),
            os.path.expanduser("~/apache-jmeter/bin/jmeter"),
            os.path.expanduser("~/Downloads/apache-jmeter/bin/jmeter"),
        ]
        for c in candidates:
            if Path(c).exists() and os.access(c, os.X_OK):
                return c

        # 5. Suche in /Applications und Home-Verzeichnis
        try:
            for app_path in Path("/Applications").glob("*jmeter*/bin/jmeter"):
                if os.access(app_path, os.X_OK):
                    return str(app_path)
            for home_path in Path.home().glob("apache-jmeter*/bin/jmeter"):
                if os.access(home_path, os.X_OK):
                    return str(home_path)
            for dl_path in (Path.home() / "Downloads").glob("apache-jmeter*/bin/jmeter"):
                if os.access(dl_path, os.X_OK):
                    return str(dl_path)
        except Exception:
            pass

        return None

    @classmethod
    def get_status(cls) -> Dict[str, Any]:
        jmeter_path = cls.find_jmeter_binary()
        if not jmeter_path:
            return {
                "installed": False,
                "version": None,
                "path": None,
                "install_instructions": {
                    "macos": "brew install jmeter",
                    "debian_ubuntu": "sudo apt-get install jmeter",
                    "manual": "https://jmeter.apache.org/download_jmeter.cgi herunterladen und entpacken"
                }
            }

        try:
            res = subprocess.run([jmeter_path, "-v"], capture_output=True, text=True, timeout=15)
            version_str = res.stdout.strip() or res.stderr.strip()
            
            # Suche nach Versionsnummer im Output
            version_display = "Apache JMeter"
            import re
            m = re.search(r"Apache JMeter.*?([0-9]+\.[0-9]+(?:\.[0-9]+)?)", version_str, re.IGNORECASE)
            if not m:
                m = re.search(r"\\_\s+([0-9]+\.[0-9]+(?:\.[0-9]+)?)", version_str)
            if not m:
                m = re.search(r"\b([0-9]+\.[0-9]+(?:\.[0-9]+)?)\b", version_str)
            
            if m:
                version_display = f"Apache JMeter {m.group(1)}"
            elif version_str:
                for line in version_str.splitlines():
                    if "Apache Software Foundation" in line or "JMeter" in line:
                        version_display = line.strip()
                        break

            return {
                "installed": True,
                "version": version_display,
                "path": jmeter_path,
                "install_instructions": None
            }
        except Exception as e:
            return {
                "installed": True,
                "version": "unknown",
                "path": jmeter_path,
                "error": str(e)
            }
