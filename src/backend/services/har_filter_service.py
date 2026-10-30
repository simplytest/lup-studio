import json
import re
from typing import List, Dict, Any, Optional, Set
from urllib.parse import urlparse
from src.backend.services.har_analyzer_service import HarAnalyzerService


class HarFilterService:
    """
    Filtert und transformiert ein HAR-Archiv anhand von Benutzer-Kriterien:
    - Schließt unerwünschte Domains & Tracker aus
    - Filtert wahlweise Assets (Bilder, Schriften) aus
    - Behält nur explizit gewählte Requests bei
    - Bereitet die Daten für die k6-Konvertierung inklusive k6 group() vor
    """

    @classmethod
    def filter_har(
        cls,
        raw_har: str | dict,
        selected_entry_ids: Optional[List[int]] = None,
        excluded_domains: Optional[List[str]] = None,
        filter_assets: bool = False,
        groups: Optional[List[Dict[str, Any]]] = None
    ) -> Dict[str, Any]:
        data = json.loads(raw_har) if isinstance(raw_har, str) else json.loads(json.dumps(raw_har))
        entries = data.get("log", {}).get("entries", [])
        if not entries:
            return data

        selected_set = set(selected_entry_ids) if selected_entry_ids is not None else None
        excluded_domains_set = {d.lower() for d in (excluded_domains or [])}

        # Mapping von Original Entry-Index auf Group-ID vorbereiten
        entry_to_group = {}
        if groups:
            pages = []
            for grp in groups:
                gid = grp.get("id")
                if not gid:
                    continue
                gname = grp.get("name") or gid
                pages.append({
                    "id": gid,
                    "title": gname,
                    "startedDateTime": "2026-01-01T00:00:00.000Z",
                    "pageTimings": {}
                })
                for eid in grp.get("entry_ids", []):
                    entry_to_group[eid] = gid
            data.setdefault("log", {})["pages"] = pages

        filtered_entries = []

        for idx, entry in enumerate(entries):
            # 1. Wenn explizite Entry-IDs übergeben wurden
            if selected_set is not None and idx not in selected_set:
                continue

            req = entry.get("request", {})
            res = entry.get("response", {})
            url = req.get("url", "")
            parsed_url = urlparse(url)
            domain = parsed_url.netloc.split(":")[0].lower() if parsed_url.netloc else ""

            # 2. Excluded Domains
            if domain in excluded_domains_set:
                continue

            # 3. Filter Assets
            if filter_assets:
                content_obj = res.get("content") or {}
                mime = (content_obj.get("mimeType") or "").lower()
                path = parsed_url.path.lower()
                category = HarAnalyzerService._categorize_mime(mime, path)
                if category in ["image", "font", "stylesheet"]:
                    continue

            # 4. Pageref zuweisen für k6 group() Generierung
            if idx in entry_to_group:
                entry["pageref"] = entry_to_group[idx]

            filtered_entries.append(entry)

        data["log"]["entries"] = filtered_entries
        return data

    @classmethod
    def inject_correlations_and_groups(
        cls,
        k6_script: str,
        groups: Optional[List[Dict[str, Any]]] = None,
        correlations: Optional[List[Dict[str, Any]]] = None,
        notes: Optional[List[Dict[str, Any]]] = None
    ) -> str:
        """
        Reichert das aus har-to-k6 generierte k6-Skript an:
        - Säubert Gruppen-Titel (entfernt 'group_1 - ' Prefix)
        - Fügt Notizen als Kommentare ein (// 💬 Notiz: ...)
        - Ersetzt statisches sleep(1) durch dynamische getSleepTime-Funktion
        - Ersetzt statische Token-Werte durch dynamische JS-Variablen
        - Fügt Extraktionslogik in die Quell-Requests ein
        - Deklariert dynamische Variablen
        - Ersetzt Domains durch Umgebungsvariablen
        """
        script = k6_script

        # 1. Gruppen-Namen säubern: 'group_1 - Schritt Name' -> 'Schritt Name'
        # Regex mit Backreference für Quotes
        script = re.sub(
            r"group\((['\"])[a-zA-Z0-9_-]+\s*-\s*(.+?)\1,\s*function",
            r"group(\1\2\1, function",
            script
        )

        # Sicherstellen, dass group und sleep importiert sind wenn verwendet
        if ("group(" in script or "sleep(" in script) and "from 'k6'" in script:
            import_line_match = re.search(r"import\s*\{([^}]+)\}\s*from\s*'k6'", script)
            if import_line_match:
                imports_part = import_line_match.group(1)
                needed = []
                if "group(" in script and "group" not in imports_part:
                    needed.append("group")
                if "sleep(" in script and "sleep" not in imports_part:
                    needed.append("sleep")
                if needed:
                    new_imports = imports_part.strip() + ", " + ", ".join(needed)
                    script = re.sub(
                        r"import\s*\{([^}]+)\}\s*from\s*'k6'",
                        f"import {{ {new_imports} }} from 'k6'",
                        script,
                        count=1
                    )

        # 2. Notizen als Kommentare einfügen
        if notes:
            for n in notes:
                n_text = (n.get("note") or "").strip()
                n_tx = (n.get("transaction") or "").strip()
                if not n_text:
                    continue
                clean_note = " ".join(n_text.split()).replace("\n", " ").strip()
                comment_line = f"    // 💬 Notiz: {clean_note}\n"
                if comment_line in script:
                    continue
                if n_tx and f"group('{n_tx}'" in script:
                    script = script.replace(f"group('{n_tx}', function () {{\n", f"group('{n_tx}', function () {{\n{comment_line}", 1)
                elif n_tx and f'group("{n_tx}"' in script:
                    script = script.replace(f'group("{n_tx}", function () {{\n', f'group("{n_tx}", function () {{\n{comment_line}', 1)

        # 3. SLEEP_CONFIG und getSleepTime definieren & sleep(1) ersetzen
        if "sleep(" in script:
            script = re.sub(r"sleep\(\s*(\d+(?:\.\d+)?)\s*\)", r"sleep(getSleepTime(\1))", script)
            if "getSleepTime" not in script:
                sleep_def = """// =====================================================================
// DENKZEIT-STRATEGIE (THINK TIME)
// Modi:
//   - 'fixed'     : Feste Schlafdauer (z. B. fixedDuration: 1.0s)
//   - 'recorded'  : Bei der Aufzeichnung gemessene Zeitspanne
//   - 'random'    : Zufällige Denkzeit zwischen randomMin und randomMax
// =====================================================================
export const SLEEP_CONFIG = {
  mode: 'fixed', // 'fixed' | 'recorded' | 'random'
  fixedDuration: 1.0,
  randomMin: 0.5,
  randomMax: 3.0,
  maxRecordedLimit: 15.0, // Schutz vor zu langen Pausen während der Aufzeichnung
};

export function getSleepTime(recordedSeconds = 1.0) {
  switch (SLEEP_CONFIG.mode) {
    case 'recorded':
      return Math.min(Math.max(recordedSeconds || SLEEP_CONFIG.fixedDuration, 0.1), SLEEP_CONFIG.maxRecordedLimit);
    case 'random':
      return Number((SLEEP_CONFIG.randomMin + Math.random() * (SLEEP_CONFIG.randomMax - SLEEP_CONFIG.randomMin)).toFixed(2));
    case 'fixed':
    default:
      return SLEEP_CONFIG.fixedDuration;
  }
}
"""
                if "export default function" in script:
                    script = script.replace("export default function", f"{sleep_def}\nexport default function", 1)

        # 4. Korrelationen verarbeiten
        if correlations:
            declared_vars = set()

            for corr in correlations:
                if not corr.get("auto_apply", True):
                    continue

                var_name = corr.get("var_name", "token")
                val_sample = corr.get("exact_value") or corr.get("value_sample", "")
                extractor_type = corr.get("extractor_type", "json_body")
                extract_path = corr.get("extract_path") or corr.get("token_name", "")
                left_boundary = corr.get("left_boundary", "")
                right_boundary = corr.get("right_boundary", "")
                source_url = corr.get("source_url", "")

                # Extraktions-Code generieren und nach Quell-Request injizieren
                if source_url and (extract_path or left_boundary):
                    ext_code = cls._build_extraction_code(var_name, extractor_type, extract_path, left_boundary, right_boundary)
                    script = cls._inject_code_after_request(script, source_url, ext_code)

                # Wenn der Token-Wert im Skript auftaucht, ersetze ihn durch die Variable
                if val_sample and val_sample in script:
                    # Bearer Header
                    if f"'Bearer {val_sample}'" in script:
                        script = script.replace(f"'Bearer {val_sample}'", f"`Bearer ${{{var_name}}}`")
                    elif f'"Bearer {val_sample}"' in script:
                        script = script.replace(f'"Bearer {val_sample}"', f"`Bearer ${{{var_name}}}`")
                    # Exakter String
                    elif f"'{val_sample}'" in script:
                        script = script.replace(f"'{val_sample}'", var_name)
                    elif f'"{val_sample}"' in script:
                        script = script.replace(f'"{val_sample}"', var_name)
                    # Substring
                    else:
                        script = script.replace(val_sample, f"${{{var_name}}}")

                declared_vars.add(var_name)

            # Variablen-Deklaration im Skript ergänzen
            if declared_vars:
                declarations = "\n".join(f"  let {v} = '';" for v in sorted(declared_vars))
                decl_block = f"\n  // Dynamische Korrelations-Variablen (HAR Studio)\n{declarations}\n"

                # Vorzugsweise direkt nach 'let response' im export default function
                if "let response\n" in script:
                    script = script.replace("let response\n", f"let response\n{decl_block}", 1)
                elif "let response;\n" in script:
                    script = script.replace("let response;\n", f"let response;\n{decl_block}", 1)
                elif "export default function" in script:
                    script = re.sub(
                        r"(export default function[^{]*\{)",
                        rf"\1\n{decl_block}",
                        script,
                        count=1
                    )

        # 5. Domains durch Variablen ersetzen
        script = cls.replace_domains_with_variables(script)

        return script

    @classmethod
    def replace_domains_with_variables(cls, script: str) -> str:
        """
        Ersetzt alle statischen HTTP(S)-Domains im Skript durch dynamische k6-Variablen:
        const BASE_URL_SIMPLYTEST_DE = __ENV.BASE_URL_SIMPLYTEST_DE || 'https://simplytest.de';
        und http.get(`${BASE_URL_SIMPLYTEST_DE}/...`)
        """
        # Bereits ersetzt?
        if "BASE_URL_" in script:
            return script

        # Alle http(s) URLs finden
        urls = re.findall(r"https?://[a-zA-Z0-9.-]+(?::[0-9]+)?", script)
        if not urls:
            return script

        unique_origins = sorted(list(set(urls)), key=lambda x: -len(x))
        if not unique_origins:
            return script

        domain_var_map = {}
        var_definitions = []

        for origin in unique_origins:
            parsed = urlparse(origin)
            host = parsed.netloc or parsed.path
            clean_host = re.sub(r"[^a-zA-Z0-9]", "_", host).upper().strip("_")
            var_name = f"BASE_URL_{clean_host}" if clean_host else "BASE_URL"
            domain_var_map[origin] = var_name
            var_definitions.append(
                f"const {var_name} = __ENV.{var_name} || '{origin}';"
            )

        # Im Code ersetzen
        for origin, var_name in domain_var_map.items():
            script = re.sub(
                rf"`{re.escape(origin)}(/?[^`]*)`",
                rf"`${{{var_name}}}\1`",
                script
            )
            script = re.sub(
                rf"'{re.escape(origin)}(/?[^']*)'",
                rf"`${{{var_name}}}\1`",
                script
            )
            script = re.sub(
                rf'"{re.escape(origin)}(/?[^"]*)"',
                rf"`${{{var_name}}}\1`",
                script
            )

        var_block = (
            "// =====================================================================\n"
            "// DOMAIN VARIABLEN (Dynamisch via CLI / Umgebungsvariablen anpassbar)\n"
            "// =====================================================================\n"
            + "\n".join(var_definitions)
            + "\n\n"
        )

        last_import = -1
        for m in re.finditer(r"import\s+[^;]+;?\n", script):
            last_import = max(last_import, m.end())

        if last_import != -1:
            script = script[:last_import] + "\n" + var_block + script[last_import:]
        else:
            script = var_block + script

        return script

    @classmethod
    def _build_extraction_code(
        cls,
        var_name: str,
        extractor_type: str,
        extract_path: str,
        left_boundary: str = "",
        right_boundary: str = ""
    ) -> str:
        """Erzeugt sauberen JavaScript Extraktions-Code für k6."""
        indent = "    "
        if extractor_type == "boundary":
            lb = (left_boundary or extract_path).replace("\\", "\\\\").replace("'", "\\'")
            rb = (right_boundary or '"').replace("\\", "\\\\").replace("'", "\\'")
            return (
                f"{indent}// Extrahierter Wert via Boundary (LB/RB): {var_name}\n"
                f"{indent}{{\n"
                f"{indent}  const _body = response.body || '';\n"
                f"{indent}  const _s = _body.indexOf('{lb}');\n"
                f"{indent}  if (_s !== -1) {{\n"
                f"{indent}    const _vs = _s + '{lb}'.length;\n"
                f"{indent}    const _e = _body.indexOf('{rb}', _vs);\n"
                f"{indent}    if (_e !== -1) {var_name} = _body.substring(_vs, _e);\n"
                f"{indent}  }}\n"
                f"{indent}}}"
            )
        elif extractor_type in ["json_body", "json"]:
            parts = extract_path.split(".")
            access = "_j." + ".".join(parts) if parts else f"_j['{extract_path}']"
            return (
                f"{indent}// Extrahierter Token: {var_name} aus JSON-Body\n"
                f"{indent}try {{\n"
                f"{indent}  const _j = response.json();\n"
                f"{indent}  if (_j && {access}) {{\n"
                f"{indent}    {var_name} = {access};\n"
                f"{indent}  }}\n"
                f"{indent}}} catch (_e) {{}}"
            )
        elif extractor_type == "cookie":
            return (
                f"{indent}// Extrahierter Cookie: {var_name} ('{extract_path}')\n"
                f"{indent}if (response.cookies && response.cookies['{extract_path}'] && response.cookies['{extract_path}'].length > 0) {{\n"
                f"{indent}  {var_name} = response.cookies['{extract_path}'][0].value;\n"
                f"{indent}}}"
            )
        elif extractor_type == "header":
            return (
                f"{indent}// Extrahierter Header: {var_name} ('{extract_path}')\n"
                f"{indent}if (response.headers && response.headers['{extract_path}']) {{\n"
                f"{indent}  {var_name} = response.headers['{extract_path}'];\n"
                f"{indent}}}"
            )
        elif extractor_type in ["regex", "regular_expression"]:
            return (
                f"{indent}// Extrahierter Wert via Regex: {var_name}\n"
                f"{indent}const _m_{var_name} = (response.body || '').match(/{extract_path}/);\n"
                f"{indent}if (_m_{var_name} && _m_{var_name}[1]) {{\n"
                f"{indent}  {var_name} = _m_{var_name}[1];\n"
                f"{indent}}}"
            )
        elif extractor_type == "html_input":
            return (
                f"{indent}// Extrahierter HTML Input / CSRF: {var_name}\n"
                f"{indent}const _csrf_{var_name} = (response.body || '').match(/name=[\"']{extract_path}[\"'][^>]+value=[\"']([^\"']+)[\"']/i);\n"
                f"{indent}if (_csrf_{var_name} && _csrf_{var_name}[1]) {{\n"
                f"{indent}  {var_name} = _csrf_{var_name}[1];\n"
                f"{indent}}}"
            )
        return ""

    @classmethod
    def _inject_code_after_request(cls, script: str, target_url: str, code_to_inject: str) -> str:
        """Findet den HTTP-Aufruf mit target_url und fügt den Extraktions-Code direkt danach ein."""
        if not code_to_inject:
            return script

        # Suche nach der URL (vollständig oder als Pfad)
        pos = script.find(target_url)
        if pos == -1:
            parsed = urlparse(target_url)
            if parsed.path and parsed.path != "/":
                pos = script.find(parsed.path)
        if pos == -1:
            return script

        # Suche rückwärts nach dem Start des http-Calls
        http_idx = script.rfind("http.", 0, pos)
        if http_idx == -1:
            return script

        open_paren = script.find("(", http_idx)
        if open_paren == -1:
            return script

        # Klammern balancieren bis zum Ende des Funktionsaufrufs
        depth = 0
        close_idx = -1
        in_string = False
        quote_char = ""
        i = open_paren
        n = len(script)

        while i < n:
            ch = script[i]
            if in_string:
                if ch == "\\":
                    i += 1
                elif ch == quote_char:
                    in_string = False
            else:
                if ch in ('"', "'", "`"):
                    in_string = True
                    quote_char = ch
                elif ch == "(":
                    depth += 1
                elif ch == ")":
                    depth -= 1
                    if depth == 0:
                        close_idx = i
                        break
            i += 1

        if close_idx != -1:
            return script[:close_idx + 1] + "\n\n" + code_to_inject + script[close_idx + 1:]

        return script
