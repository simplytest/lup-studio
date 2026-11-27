import asyncio
import hmac
import logging
import shutil
import socket
import subprocess
import tempfile
import threading
import time
from pathlib import Path
from typing import Any, Dict, Optional
from urllib.parse import urlparse

import httpx
import websockets

from src.backend.services.browser_service import BrowserService
from src.agent import chromium_bundle
from src.agent.config import AgentConfig

logger = logging.getLogger("luprunner.agent.browser")

CDP_START_TIMEOUT_SECONDS = 20.0


class BrowserHostManager:
    _lock = threading.RLock()
    _processes: Dict[int, Dict[str, Any]] = {}

    @classmethod
    def is_authorized(cls, supplied_token: Optional[str]) -> bool:
        expected = AgentConfig.CONTROL_TOKEN
        return bool(expected and supplied_token and hmac.compare_digest(expected, supplied_token))

    @classmethod
    def list_browsers(cls):
        bundled = cls._bundled_browser_entry()
        return [bundled, *BrowserService.get_available_browsers()]

    @staticmethod
    def _bundled_browser_entry() -> Dict[str, Any]:
        binary = chromium_bundle.browser_binary_path()
        return {
            "id": chromium_bundle.BUNDLED_BROWSER_ID,
            "name": chromium_bundle.BUNDLED_BROWSER_NAME,
            "installed": True,
            "provisioned": binary is not None,
            "bundled": True,
            "path": str(binary) if binary else None,
            "icon": "chrome",
            "supports_devtools_auto_open": True,
            "is_chromium": True,
        }

    @classmethod
    def _get_process(cls, process_id: int) -> Optional[Dict[str, Any]]:
        with cls._lock:
            item = cls._processes.get(process_id)
            if item and item["process"].poll() is not None:
                shutil.rmtree(item["profile_dir"], ignore_errors=True)
                cls._processes.pop(process_id, None)
                return None
            return item

    @staticmethod
    def _free_port() -> int:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
            listener.bind(("127.0.0.1", 0))
            return listener.getsockname()[1]

    @classmethod
    def _resolve_browser_binary(cls, browser_id: str):
        """Liefert (Anzeigename, Binary-Pfad) für System- oder mitgeliefertes Chromium."""
        if browser_id == chromium_bundle.BUNDLED_BROWSER_ID:
            return chromium_bundle.BUNDLED_BROWSER_NAME, chromium_bundle.ensure_browser_binary()

        target = next(
            (
                browser for browser in BrowserService.get_available_browsers()
                if browser["id"] == browser_id and browser.get("installed") and browser.get("is_chromium")
            ),
            None,
        )
        if not target or not target.get("path") or not Path(target["path"]).is_file():
            return target["name"] if target else None, None
        return target["name"], Path(target["path"])

    @classmethod
    def start_browser(cls, browser_id: str) -> Dict[str, Any]:
        try:
            browser_name, browser_path = cls._resolve_browser_binary(browser_id)
        except chromium_bundle.ChromiumBundleError as exc:
            logger.error("Mitgeliefertes Chromium nicht verfügbar: %s", exc)
            return {"success": False, "error": str(exc)}

        if not browser_path:
            label = browser_name or browser_id
            return {"success": False, "error": f"Chromium-Browser '{label}' ist auf dem Host nicht verfügbar."}

        profile_dir = tempfile.mkdtemp(prefix="luprunner-cdp-")
        cdp_port = cls._free_port()
        browser_args = [
            str(browser_path),
            f"--remote-debugging-port={cdp_port}",
            "--remote-debugging-address=127.0.0.1",
            "--remote-allow-origins=*",
            f"--user-data-dir={profile_dir}",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-popup-blocking",
            "--test-type",
            "--ignore-certificate-errors",
            "--allow-insecure-localhost",
            "--disable-features=PrivateNetworkAccessPermissionPrompt,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessRespectPreflightResults",
            "about:blank",
        ]

        try:
            process = subprocess.Popen(
                browser_args,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        except Exception as exc:
            shutil.rmtree(profile_dir, ignore_errors=True)
            return {"success": False, "error": f"{browser_name} konnte auf dem Host nicht gestartet werden: {exc}"}

        deadline = time.time() + CDP_START_TIMEOUT_SECONDS
        ready = False
        while time.time() < deadline and process.poll() is None:
            try:
                response = httpx.get(
                    f"http://127.0.0.1:{cdp_port}/json/version",
                    timeout=0.4,
                    trust_env=False,
                )
                if response.is_success:
                    ready = True
                    break
            except httpx.HTTPError:
                pass
            time.sleep(0.1)

        if not ready:
            try:
                process.terminate()
                process.wait(timeout=2)
            except Exception:
                try:
                    process.kill()
                except Exception:
                    pass
            shutil.rmtree(profile_dir, ignore_errors=True)
            return {
                "success": False,
                "error": (
                    f"{browser_name} hat CDP nicht innerhalb von "
                    f"{int(CDP_START_TIMEOUT_SECONDS)} Sekunden gestartet."
                ),
            }

        process_id = process.pid
        with cls._lock:
            cls._processes[process_id] = {
                "process": process,
                "profile_dir": profile_dir,
                "cdp_port": cdp_port,
                "browser": browser_name,
            }
        return {
            "success": True,
            "process_id": process_id,
            "cdp_port": cdp_port,
            "browser": browser_name,
        }

    @classmethod
    def status(cls, process_id: int) -> Dict[str, Any]:
        item = cls._get_process(process_id)
        if not item:
            return {"success": True, "running": False}
        return {"success": True, "running": True, "cdp_port": item["cdp_port"]}

    @classmethod
    def stop_browser(cls, process_id: int, force: bool = False) -> Dict[str, Any]:
        item = cls._get_process(process_id)
        if not item:
            return {"success": True, "stopped": False}

        process = item["process"]
        try:
            process.kill() if force else process.terminate()
            process.wait(timeout=2.0)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=2.0)
        finally:
            shutil.rmtree(item["profile_dir"], ignore_errors=True)
            with cls._lock:
                cls._processes.pop(process_id, None)
        return {"success": True, "stopped": True}

    @classmethod
    def stop_all(cls):
        with cls._lock:
            process_ids = list(cls._processes)
        for process_id in process_ids:
            cls.stop_browser(process_id, force=True)

    @classmethod
    def get_cdp_targets(cls, process_id: int):
        item = cls._get_process(process_id)
        if not item:
            return None
        try:
            response = httpx.get(
                f"http://127.0.0.1:{item['cdp_port']}/json",
                timeout=2.0,
                trust_env=False,
            )
            response.raise_for_status()
            return response.json()
        except (httpx.HTTPError, ValueError):
            return None

    @classmethod
    async def proxy_cdp_websocket(cls, process_id: int, cdp_path: str, client):
        item = cls._get_process(process_id)
        parsed = urlparse(cdp_path)
        if not item or not parsed.path.startswith("/devtools/") or ".." in parsed.path.split("/"):
            await client.close(code=4404)
            return

        await client.accept()
        browser_ws_url = f"ws://127.0.0.1:{item['cdp_port']}{parsed.path}"
        if parsed.query:
            browser_ws_url += f"?{parsed.query}"

        try:
            async with websockets.connect(
                browser_ws_url,
                max_size=100_000_000,
                proxy=None,
            ) as browser_ws:
                async def host_to_browser():
                    while True:
                        message = await client.receive()
                        if message.get("type") == "websocket.disconnect":
                            return
                        if message.get("text") is not None:
                            await browser_ws.send(message["text"])
                        elif message.get("bytes") is not None:
                            await browser_ws.send(message["bytes"])

                async def browser_to_host():
                    async for message in browser_ws:
                        if isinstance(message, bytes):
                            await client.send_bytes(message)
                        else:
                            await client.send_text(message)

                tasks = [
                    asyncio.create_task(host_to_browser()),
                    asyncio.create_task(browser_to_host()),
                ]
                done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
                for task in pending:
                    task.cancel()
                await asyncio.gather(*done, *pending, return_exceptions=True)
        except Exception as exc:
            logger.warning("CDP-Proxy für Prozess %s (%s) abgebrochen: %s", process_id, parsed.path, exc)
            try:
                await client.close(code=1011)
            except Exception:
                pass
