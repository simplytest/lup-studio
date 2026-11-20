import os
import platform
import shutil
import subprocess
import tempfile
import uuid
from pathlib import Path
from typing import List, Dict, Any


class BrowserService:
    @classmethod
    def get_available_browsers(cls) -> List[Dict[str, Any]]:
        """
        Ermittelt alle auf dem Betriebssystem installierten und verfügbaren Browser.
        """
        system = platform.system().lower()
        browsers: List[Dict[str, Any]] = []

        if system == "darwin":  # macOS
            definitions = [
                {
                    "id": "chrome",
                    "name": "Google Chrome",
                    "app_path": "/Applications/Google Chrome.app",
                    "bin_path": "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
                    "icon": "chrome",
                    "supports_devtools_auto_open": True
                },
                {
                    "id": "safari",
                    "name": "Apple Safari",
                    "app_path": "/Applications/Safari.app",
                    "bin_path": "/Applications/Safari.app/Contents/MacOS/Safari",
                    "icon": "compass",
                    "supports_devtools_auto_open": False
                },
                {
                    "id": "firefox",
                    "name": "Mozilla Firefox",
                    "app_path": "/Applications/Firefox.app",
                    "bin_path": "/Applications/Firefox.app/Contents/MacOS/firefox",
                    "icon": "globe",
                    "supports_devtools_auto_open": False
                },
                {
                    "id": "edge",
                    "name": "Microsoft Edge",
                    "app_path": "/Applications/Microsoft Edge.app",
                    "bin_path": "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
                    "icon": "globe",
                    "supports_devtools_auto_open": True
                },
                {
                    "id": "brave",
                    "name": "Brave Browser",
                    "app_path": "/Applications/Brave Browser.app",
                    "bin_path": "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
                    "icon": "shield",
                    "supports_devtools_auto_open": True
                },
                {
                    "id": "vivaldi",
                    "name": "Vivaldi",
                    "app_path": "/Applications/Vivaldi.app",
                    "bin_path": "/Applications/Vivaldi.app/Contents/MacOS/Vivaldi",
                    "icon": "compass",
                    "supports_devtools_auto_open": True
                },
                {
                    "id": "chromium",
                    "name": "Chromium",
                    "app_path": "/Applications/Chromium.app",
                    "bin_path": "/Applications/Chromium.app/Contents/MacOS/Chromium",
                    "icon": "chrome",
                    "supports_devtools_auto_open": True
                }
            ]

            for d in definitions:
                configured_app_path = Path(d["app_path"])
                app_path = next(
                    (
                        candidate for candidate in (
                            configured_app_path,
                            Path.home() / "Applications" / configured_app_path.name,
                        )
                        if candidate.exists()
                    ),
                    None,
                )
                installed = app_path is not None
                relative_binary_path = Path(d["bin_path"]).relative_to(configured_app_path)
                is_chromium = d["id"] in {"chrome", "vivaldi", "brave", "edge", "chromium"}
                browsers.append({
                    "id": d["id"],
                    "name": d["name"],
                    "installed": installed,
                    "path": str(app_path / relative_binary_path) if installed else None,
                    "icon": d["icon"],
                    "supports_devtools_auto_open": d["supports_devtools_auto_open"],
                    "is_chromium": is_chromium
                })

        else:  # Linux / Standard
            candidates = [
                ("chrome", "Google Chrome", ["google-chrome", "google-chrome-stable"], True),
                ("vivaldi", "Vivaldi", ["vivaldi", "vivaldi-stable"], True),
                ("brave", "Brave Browser", ["brave-browser", "brave"], True),
                ("chromium", "Chromium", ["chromium", "chromium-browser"], True),
                ("firefox", "Mozilla Firefox", ["firefox"], False),
                ("edge", "Microsoft Edge", ["microsoft-edge", "microsoft-edge-stable"], True)
            ]
            for bid, name, bins, auto_dev in candidates:
                found_bin = None
                for b in bins:
                    which_res = shutil.which(b)
                    if which_res:
                        found_bin = which_res
                        break
                browsers.append({
                    "id": bid,
                    "name": name,
                    "installed": found_bin is not None,
                    "path": found_bin,
                    "icon": "globe",
                    "supports_devtools_auto_open": auto_dev,
                    "is_chromium": bid in {"chrome", "vivaldi", "brave", "edge", "chromium"}
                })

        return browsers

    @classmethod
    def launch_browser_for_recording(cls, browser_id: str, url: str) -> Dict[str, Any]:
        """
        Startet den gewählten Browser auf dem Host-System mit der Ziel-URL.
        Bei Chrome/Edge/Chromium wird ein isoliertes Profil mit DevTools gestartet.
        """
        if not url.startswith("http://") and not url.startswith("https://"):
            url = f"https://{url}"

        browsers = {b["id"]: b for b in cls.get_available_browsers()}
        target = browsers.get(browser_id)
        if not target or not target["installed"]:
            return {
                "success": False,
                "error": f"Browser '{browser_id}' ist auf diesem Host-System nicht installiert.",
                "browser": browser_id
            }

        bin_path = target["path"]
        system = platform.system().lower()

        try:
            # 1. macOS native launch (nutzt GPU-Beschleunigung und reaktionsschnelles Browserfenster)
            if system == "darwin":
                app_name = target["name"]
                subprocess.Popen(["open", "-a", app_name, url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                return {
                    "success": True,
                    "browser": target["name"],
                    "url": url,
                    "mode": "native_fast",
                    "message": f"{target['name']} wurde geöffnet. Drücke Cmd+Option+I (oder F12) &rarr; Tab 'Netzwerk'."
                }

            # 2. Linux / generic
            if bin_path:
                subprocess.Popen([bin_path, url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                return {
                    "success": True,
                    "browser": target["name"],
                    "url": url,
                    "mode": "native_fast",
                    "message": f"{target['name']} wurde geöffnet. Drücke F12 &rarr; Tab 'Netzwerk'."
                }

            return {
                "success": False,
                "error": "Kein gültiger Startpfad für diesen Browser gefunden.",
                "browser": browser_id
            }

        except Exception as e:
            return {
                "success": False,
                "error": f"Fehler beim Starten von {target['name']}: {str(e)}",
                "browser": browser_id
            }
