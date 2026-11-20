import json
import shutil
import subprocess
from pathlib import Path
from typing import Optional, List, Dict, Any, Union
from src.backend.services.har_filter_service import HarFilterService

# Ordner-Suffix der extrahierten Requests/Responses: <stem>.entries/
ENTRIES_DIR_SUFFIX = ".entries"


def split_har_entries(har_content: Union[str, Dict[str, Any]], target_dir: Path, stem: str) -> int:
    """Zerlegt ein HAR-Archiv in je Request (Entry) eine eigene JSON-Datei.

    Die Dateien landen unter ``<target_dir>/<stem>.entries/<index>.json`` und
    enthalten den jeweiligen HAR-Eintrag unverändert (also ``request`` und
    ``response`` inklusive Bodies). So wird nur der gerade benötigte Aufruf
    geladen, statt das komplette HAR-JSON zu übertragen.
    Die Funktion ist idempotent, entfernt veraltete Einträge und gibt die Anzahl
    geschriebener Dateien zurück (0 bei leerem oder ungültigem HAR).
    """
    try:
        data = json.loads(har_content) if isinstance(har_content, str) else har_content
    except Exception:
        return 0
    entries = ((data or {}).get("log") or {}).get("entries") or []
    if not entries:
        return 0

    entries_dir = Path(target_dir) / f"{stem}{ENTRIES_DIR_SUFFIX}"
    entries_dir.mkdir(parents=True, exist_ok=True)

    written = 0
    for index, entry in enumerate(entries):
        try:
            (entries_dir / f"{index}.json").write_text(
                json.dumps(entry, indent=2, ensure_ascii=False), encoding="utf-8"
            )
            written += 1
        except Exception:
            continue

    # Reste einer früheren, längeren Aufnahme entfernen
    for stale in entries_dir.glob("*.json"):
        if stale.stem.isdigit() and int(stale.stem) >= len(entries):
            try:
                stale.unlink()
            except Exception:
                pass

    return written


def compact_recipe_entry_map(recipe: Dict[str, Any]) -> Dict[str, Any]:
    """Entfernt implizite Standard-Zuordnungen aus ``entry_transaction_map``.

    Requests, die der ersten Transaktion (Standard-Transaktion) zugeordnet sind,
    werden nicht einzeln persistiert: Beim Laden fallen sie implizit wieder
    dorthin zurück. So bleibt das gespeicherte Kochrezept (und der Workspace-
    Index) schlank. Die Funktion ist idempotent und mutiert die Eingabe nicht.
    """
    if not isinstance(recipe, dict):
        return recipe
    entry_map = recipe.get("entry_transaction_map")
    transactions = recipe.get("transactions")
    if not isinstance(entry_map, dict) or not isinstance(transactions, list) or not transactions:
        return recipe
    first_tx = transactions[0]
    default_tx_id = first_tx.get("id") if isinstance(first_tx, dict) else None
    if not default_tx_id:
        return recipe
    compacted = {
        str(entry_id): tx_id
        for entry_id, tx_id in entry_map.items()
        if tx_id and tx_id != default_tx_id
    }
    if len(compacted) == len(entry_map):
        return recipe
    result = dict(recipe)
    result["entry_transaction_map"] = compacted
    return result


class HarConverterService:
    @classmethod
    def convert_har_to_k6(
        cls,
        har_content: str,
        script_name: str = "imported_scenario.js",
        filter_assets: bool = False,
        selected_entry_ids: Optional[List[int]] = None,
        excluded_domains: Optional[List[str]] = None,
        groups: Optional[List[Dict[str, Any]]] = None,
        correlations: Optional[List[Dict[str, Any]]] = None,
        notes: Optional[List[Dict[str, Any]]] = None
    ) -> str:
        """
        Konvertiert ein HAR-Archiv unter Verwendung des offiziellen Tools 'har-to-k6'
        aus dem Docker-Container 'luprunner-har-to-k6:latest' mit Filterung und Korrelation.
        """
        # 1. Validiere HAR-JSON
        try:
            har_data = json.loads(har_content) if isinstance(har_content, str) else har_content
        except Exception as e:
            raise ValueError(f"Ungültiges HAR-Format (kein valides JSON): {str(e)}")

        entries = har_data.get("log", {}).get("entries", [])
        if not entries:
            raise ValueError("Das HAR-Archiv enthält keine HTTP-Aufrufe (log.entries ist leer).")

        # Notizen aus HAR-Einträgen sammeln falls nicht explizit übergeben
        extracted_notes = list(notes or [])
        for entry in entries:
            n_text = entry.get("comment") or entry.get("note")
            if n_text:
                extracted_notes.append({
                    "note": n_text,
                    "transaction": entry.get("pageref", "")
                })

        # 2. HAR vorfiltern und mit Gruppen/Pages anreichern
        if selected_entry_ids is not None or excluded_domains or filter_assets or groups:
            har_data = HarFilterService.filter_har(
                raw_har=har_data,
                selected_entry_ids=selected_entry_ids,
                excluded_domains=excluded_domains,
                filter_assets=filter_assets,
                groups=groups
            )
            entries = har_data.get("log", {}).get("entries", [])
            if not entries:
                raise ValueError("Nach Anwendung der Filter sind keine HTTP-Aufrufe übrig geblieben.")

        raw_har_str = json.dumps(har_data)

        # 3. Ausführen über har-to-k6 in Docker
        converted_script = cls._run_har_to_k6_docker(raw_har_str)

        # 4. Korrelationen, Notizen und Gruppen injizieren
        converted_script = HarFilterService.inject_correlations_and_groups(
            converted_script,
            groups=groups,
            correlations=correlations,
            notes=extracted_notes
        )

        # 5. Falls setup() oder teardown() noch nicht vorhanden sind, Lifecycle-Blöcke ergänzen
        if "export function setup" not in converted_script:
            lifecycle_setup = """
// =====================================================================
// SETUP: Wird EINMALIG vor dem Teststart ausgeführt (Init / Vorbereitung)
// =====================================================================
export function setup() {
  console.log('🚀 [SETUP] Initialisierung des Testlaufs gestartet...');
  return {
    testStartedAt: new Date().toISOString(),
  };
}
"""
            if "export const options" in converted_script:
                idx = converted_script.find("export const options")
                end_options = converted_script.find("\n", idx)
                converted_script = converted_script[:end_options + 1] + lifecycle_setup + converted_script[end_options + 1:]
            else:
                converted_script = lifecycle_setup + "\n" + converted_script

        if "export function teardown" not in converted_script:
            lifecycle_teardown = """
// =====================================================================
// TEARDOWN: Wird EINMALIG nach Abschluss des Testlaufs ausgeführt
// =====================================================================
export function teardown(data) {
  console.log(`🏁 [TEARDOWN] Testlauf beendet. Gestartet um: ${data?.testStartedAt || 'unbekannt'}`);
}
"""
            converted_script = converted_script.rstrip() + "\n" + lifecycle_teardown

        return converted_script

    @classmethod
    def _run_har_to_k6_docker(cls, har_content: str) -> str:
        """
        Führt das Node.js-Tool har-to-k6 im Docker-Container aus.
        """
        # Bevorzugte Docker-Images (lokales Image oder offizielles grafana/har-to-k6)
        docker_images = ["luprunner-har-to-k6:latest", "grafana/har-to-k6:latest"]
        
        # Prüfe zuerst, ob ein lokales har-to-k6 CLI im System existiert
        local_bin = shutil.which("har-to-k6")
        if local_bin:
            try:
                proc = subprocess.run(
                    [local_bin, "/dev/stdin", "--stdout"],
                    input=har_content,
                    text=True,
                    capture_output=True,
                    timeout=30
                )
                if proc.returncode == 0 and proc.stdout:
                    return cls._clean_har_to_k6_output(proc.stdout)
            except Exception:
                pass

        # Ausführung über Docker
        last_err = ""
        for image in docker_images:
            try:
                cmd = ["docker", "run", "--rm", "-i", image, "/dev/stdin", "--stdout"]
                proc = subprocess.run(
                    cmd,
                    input=har_content,
                    text=True,
                    capture_output=True,
                    timeout=45
                )
                if proc.returncode == 0 and proc.stdout:
                    return cls._clean_har_to_k6_output(proc.stdout)
                else:
                    last_err = proc.stderr or proc.stdout
            except Exception as e:
                last_err = str(e)

        raise RuntimeError(f"har-to-k6 Konvertierung via Docker fehlgeschlagen: {last_err}")

    @classmethod
    def convert_har_to_jmeter(
        cls,
        har_content: str,
        script_name: str = "imported_scenario.jmx",
        filter_assets: bool = False,
        selected_entry_ids: Optional[List[int]] = None,
        excluded_domains: Optional[List[str]] = None,
        groups: Optional[List[Dict[str, Any]]] = None,
        correlations: Optional[List[Dict[str, Any]]] = None
    ) -> str:
        """
        Konvertiert ein gefiltertes HAR-Archiv in einen standardkonformen Apache JMeter 5.6 Testplan (.jmx).
        """
        from src.backend.services.recorder_service.jmeter_generator import JMeterGenerator

        har_data = json.loads(har_content) if isinstance(har_content, str) else har_content
        if selected_entry_ids is not None or excluded_domains or filter_assets or groups:
            har_data = HarFilterService.filter_har(
                raw_har=har_data,
                selected_entry_ids=selected_entry_ids,
                excluded_domains=excluded_domains,
                filter_assets=filter_assets,
                groups=groups
            )

        return JMeterGenerator.generate_jmx(
            har_data=har_data,
            script_name=script_name,
            groups=groups,
            correlations=correlations
        )

    @classmethod
    def convert_events_to_k6_browser(
        cls,
        events_json: str,
        script_name: str = "user_flow.browser.js",
        target_url: str = ""
    ) -> str:
        """
        Wandelt erfasste DOM- und Navigations-Events in ein k6 Browser Testskript (k6/browser) um.
        """
        from src.backend.services.recorder_service.browser_script_generator import BrowserScriptGenerator

        events = json.loads(events_json) if isinstance(events_json, str) else (events_json or [])
        return BrowserScriptGenerator.generate_script(
            events=events,
            script_name=script_name,
            target_url=target_url
        )

    @staticmethod
    def _clean_har_to_k6_output(raw_output: str) -> str:
        """Filtert Warnungen wie 'warn: Converting ...' aus der Ausgabe von har-to-k6."""
        lines = []
        for line in raw_output.splitlines():
            if line.startswith("warn:") or line.startswith("error:"):
                continue
            lines.append(line)
        return "\n".join(lines).strip()

