import os
import shutil
import subprocess
import socket
from typing import Dict, Any, List

from src.agent.engine_locator import find_jmeter_binary, find_k6_binary


class AgentDiscovery:
    @staticmethod
    def get_hardware_info() -> Dict[str, Any]:
        """Ermittelt CPU-Kerne und Arbeitsspeicher des Systems/Containers."""
        cpu_cores = os.cpu_count() or 1
        memory_total_mb = 1024

        # RAM unter Linux über /proc/meminfo auslesen
        if os.path.exists("/proc/meminfo"):
            try:
                with open("/proc/meminfo", "r") as f:
                    for line in f:
                        if line.startswith("MemTotal:"):
                            parts = line.split()
                            kb = int(parts[1])
                            memory_total_mb = kb // 1024
                            break
            except Exception:
                pass
        else:
            # Fallback über os.sysconf
            try:
                pages = os.sysconf("SC_PHYS_PAGES")
                page_size = os.sysconf("SC_PAGE_SIZE")
                memory_total_mb = (pages * page_size) // (1024 * 1024)
            except Exception:
                pass

        return {
            "cpu_cores": cpu_cores,
            "memory_total_mb": memory_total_mb,
            "max_vus": cpu_cores * 2500  # Faustregel: ca. 2.500 VUs pro CPU-Kern bei I/O-Bound Last
        }

    @staticmethod
    def detect_engines() -> Dict[str, Any]:
        """Ermittelt installierte Last-Executoren (k6, JMeter, Java, Git)."""
        engines = []
        versions = {}

        # 1. k6
        k6_bin = find_k6_binary()
        if k6_bin:
            engines.append("k6")
            try:
                proc = subprocess.run([k6_bin, "version"], capture_output=True, text=True, timeout=5)
                versions["k6"] = proc.stdout.strip().splitlines()[0] if proc.stdout else "unknown"
            except Exception:
                versions["k6"] = "installed"

        # 2. Apache JMeter
        jmeter_bin = find_jmeter_binary()
        if jmeter_bin:
            engines.append("jmeter")
            try:
                proc = subprocess.run([jmeter_bin, "--version"], capture_output=True, text=True, timeout=5)
                out = proc.stdout or ""
                ver_str = "Apache JMeter"
                for line in out.splitlines():
                    if "5." in line or "Copyright" in line or "Apache Software" in line:
                        ver_str = f"Apache JMeter {line.strip()}" if not line.strip().startswith("Apache") else line.strip()
                        break
                versions["jmeter"] = ver_str
            except Exception:
                versions["jmeter"] = "installed"

        # 3. Java Runtime
        java_bin = shutil.which("java")
        if java_bin:
            try:
                proc = subprocess.run([java_bin, "-version"], capture_output=True, text=True, timeout=5)
                versions["java"] = (proc.stderr or proc.stdout).strip().splitlines()[0]
            except Exception:
                versions["java"] = "installed"

        # 4. Git
        git_bin = shutil.which("git")
        if git_bin:
            versions["git"] = "available"

        return {
            "engines": engines,
            "versions": versions,
            "has_k6": "k6" in engines,
            "has_jmeter": "jmeter" in engines
        }

    @staticmethod
    def get_physical_network_info() -> Dict[str, str]:
        """Ermittelt die physische LAN/Host-IP und den Hostnamen."""
        env_ip = os.getenv("LUP_PHYSICAL_IP")
        env_host = os.getenv("LUP_PHYSICAL_HOSTNAME")

        physical_ip = env_ip or ""
        if not physical_ip:
            try:
                s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
                s.settimeout(0.5)
                # Stößt keine Pakete an, fragt nur den Routing-Stack nach der ausgehenden Schnittstelle
                s.connect(("8.8.8.8", 80))
                physical_ip = s.getsockname()[0]
                s.close()
            except Exception:
                try:
                    physical_ip = socket.gethostbyname(socket.gethostname())
                except Exception:
                    physical_ip = "127.0.0.1"

        physical_hostname = env_host or socket.gethostname()
        return {
            "physical_ip": physical_ip,
            "physical_hostname": physical_hostname,
            "agent_version": os.getenv("LUP_AGENT_VERSION", "1.0.0")
        }

    @classmethod
    def collect_all_capabilities(cls, agent_id: str, agent_ip: str, agent_type: str) -> Dict[str, Any]:
        """Kombiniert Hardware- und Engine-Erkennung für die Registrierung."""
        hw = cls.get_hardware_info()
        eng = cls.detect_engines()
        net = cls.get_physical_network_info()

        return {
            "agent_id": agent_id,
            "hostname": net["physical_hostname"],
            "ip_address": agent_ip,
            "physical_ip": net["physical_ip"],
            "agent_version": net["agent_version"],
            "agent_type": agent_type,
            "cpu_cores": hw["cpu_cores"],
            "memory_total_mb": hw["memory_total_mb"],
            "capabilities": {
                "engines": eng["engines"],
                "versions": eng["versions"],
                "max_vus": hw["max_vus"],
                "physical_ip": net["physical_ip"],
                "physical_hostname": net["physical_hostname"],
                "agent_version": net["agent_version"],
                "network_speed": os.getenv("LUP_NETWORK_SPEED") or "1 Gbit/s LAN",
                "features": ["redis_data_pool", "local_influxdb_storage", "git_branch_pull", "workspace_deploy"]
            }
        }
