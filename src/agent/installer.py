import os
import shutil
import subprocess
import urllib.request
import tarfile
import logging
from typing import Dict, Any

logger = logging.getLogger("luprunner.agent.installer")


class AgentInstaller:
    JMETER_DOWNLOAD_URL = "https://archive.apache.org/dist/jmeter/binaries/apache-jmeter-5.6.3.tgz"
    K6_LINUX_AMD64_URL = "https://github.com/grafana/k6/releases/download/v0.50.0/k6-v0.50.0-linux-amd64.tar.gz"
    K6_LINUX_ARM64_URL = "https://github.com/grafana/k6/releases/download/v0.50.0/k6-v0.50.0-linux-arm64.tar.gz"

    @classmethod
    def install_k6(cls) -> Dict[str, Any]:
        """Installiert das k6 Standalone-Binary auf dem Agenten."""
        if shutil.which("k6"):
            return {"success": True, "message": "k6 ist bereits installiert."}

        logger.info("Starte automatische Installation von k6...")
        arch = os.uname().machine.lower()
        url = cls.K6_LINUX_ARM64_URL if ("arm" in arch or "aarch64" in arch) else cls.K6_LINUX_AMD64_URL

        dest_archive = "/tmp/k6.tar.gz"
        try:
            logger.info(f"Lade k6 herunter von {url}...")
            urllib.request.urlretrieve(url, dest_archive)

            # Entpacken
            with tarfile.open(dest_archive, "r:gz") as tar:
                for member in tar.getmembers():
                    if member.name.endswith("/k6") or member.name == "k6":
                        f = tar.extractfile(member)
                        target_path = "/usr/local/bin/k6" if os.access("/usr/local/bin", os.W_OK) else os.path.expanduser("~/.local/bin/k6")
                        os.makedirs(os.path.dirname(target_path), exist_ok=True)
                        with open(target_path, "wb") as out:
                            out.write(f.read())
                        os.chmod(target_path, 0o755)
                        logger.info(f"k6 erfolgreich nach {target_path} installiert.")
                        return {"success": True, "message": f"k6 erfolgreich installiert ({target_path})"}

            return {"success": False, "error": "k6 Binary nicht im Archiv gefunden."}
        except Exception as e:
            logger.error(f"Fehler bei k6 Installation: {e}")
            return {"success": False, "error": str(e)}

    @classmethod
    def install_jmeter(cls) -> Dict[str, Any]:
        """Installiert Java (falls nötig) und Apache JMeter auf dem Agenten."""
        if shutil.which("jmeter"):
            return {"success": True, "message": "JMeter ist bereits installiert."}

        logger.info("Starte automatische Installation von Apache JMeter...")

        # 1. Java prüfen und ggf. installieren
        if not shutil.which("java"):
            logger.info("Java nicht gefunden. Versuche apt-get install default-jre-headless...")
            try:
                subprocess.run(["apt-get", "update"], check=True, timeout=60)
                subprocess.run(["apt-get", "install", "-y", "default-jre-headless"], check=True, timeout=180)
            except Exception as e:
                logger.warning(f"Konnte Java nicht via apt installieren: {e}")

        dest_archive = "/tmp/apache-jmeter.tgz"
        try:
            logger.info(f"Lade Apache JMeter herunter von {cls.JMETER_DOWNLOAD_URL}...")
            urllib.request.urlretrieve(cls.JMETER_DOWNLOAD_URL, dest_archive)

            target_base = "/opt" if os.access("/opt", os.W_OK) else os.path.expanduser("~/.local/opt")
            os.makedirs(target_base, exist_ok=True)

            logger.info(f"Entpacke JMeter nach {target_base}...")
            with tarfile.open(dest_archive, "r:gz") as tar:
                tar.extractall(path=target_base)

            jmeter_home = os.path.join(target_base, "apache-jmeter-5.6.3")
            jmeter_bin = os.path.join(jmeter_home, "bin", "jmeter")

            if os.path.exists(jmeter_bin):
                os.chmod(jmeter_bin, 0o755)
                symlink_target = "/usr/local/bin/jmeter" if os.access("/usr/local/bin", os.W_OK) else os.path.expanduser("~/.local/bin/jmeter")
                os.makedirs(os.path.dirname(symlink_target), exist_ok=True)
                if os.path.exists(symlink_target):
                    os.remove(symlink_target)
                os.symlink(jmeter_bin, symlink_target)
                logger.info(f"JMeter erfolgreich verlinkt unter {symlink_target}.")
                return {"success": True, "message": f"Apache JMeter 5.6.3 erfolgreich installiert ({symlink_target})"}

            return {"success": False, "error": "jmeter Binary nach Entpacken nicht gefunden."}
        except Exception as e:
            logger.error(f"Fehler bei JMeter Installation: {e}")
            return {"success": False, "error": str(e)}

    @classmethod
    def install_engine(cls, engine: str) -> Dict[str, Any]:
        """Universeller Einstiegspunkt für die Installation."""
        engine = engine.lower().strip()
        if engine == "k6":
            return cls.install_k6()
        elif engine == "jmeter":
            return cls.install_jmeter()
        else:
            return {"success": False, "error": f"Unbekannte Engine '{engine}'"}
