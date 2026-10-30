import json
import re
from typing import List, Dict, Any, Optional, Set
from urllib.parse import urlparse

# Bekannte Third-Party Tracker & Werbedienste, die für Lasttests meist irrelevant sind
KNOWN_TRACKER_DOMAINS = {
    "google-analytics.com",
    "googletagmanager.com",
    "analytics.google.com",
    "doubleclick.net",
    "facebook.net",
    "facebook.com",
    "connect.facebook.net",
    "hotjar.com",
    "clarity.ms",
    "sentry.io",
    "datadoghq.com",
    "newrelic.com",
    "segment.io",
    "mixpanel.com",
    "optimizely.com",
    "intercom.io",
    "hubspot.com",
    "bing.com",
    "bat.bing.com",
    "criteo.com",
    "adroll.com"
}

# Typische Token-Schlüssel in JSON oder Form-Data (inkl. LoadRunner Microsoft, Oracle, SAP, Java, SAML/OAuth)
TOKEN_KEY_PATTERNS = [
    re.compile(r"^(?:_?csrf|csrf[-_]?token|authenticity[-_]?token|xsrf[-_]?token|csrfmiddlewaretoken|__requestverificationtoken|__requestdigest)$", re.IGNORECASE),
    re.compile(r"^(?:access[-_]?token|id[-_]?token|auth[-_]?token|bearer[-_]?token|refresh[-_]?token|flowtoken|sft|canary|ctx)$", re.IGNORECASE),
    re.compile(r"^(?:session[-_]?id|sessid|phpsessid|jsessionid|asp\.net_sessionid|aspsessionid\w*|mysapsso2|sap_sessionid\w*|ltpatoken2?|token)$", re.IGNORECASE),
    re.compile(r"^(?:state|code|nonce|ticket|samlrequest|samlresponse|relaystate)$", re.IGNORECASE),
    re.compile(r"^(?:__viewstate|__viewstategenerator|__eventvalidation|__previouspage)$", re.IGNORECASE),
    re.compile(r"^(?:javax\.faces\.viewstate|jakarta\.faces\.viewstate|_adf\.ctrl-state|_afrloop|icsid|icstatenum|swets|swec|srn|_sn|p_instance|p_page_submission_id)$", re.IGNORECASE),
    re.compile(r"^(?:x-csrf-token|sap-contextid|sap-wd-secure-id|sap-ext-sid|_wpnonce|_token|execution)$", re.IGNORECASE),
]

# LoadRunner-inspirierte Boundary-/Regex-Regeln für Enterprise-Systeme (Microsoft, Oracle, SAP, Java)
ENTERPRISE_RESPONSE_RULES = [
    # Microsoft (.NET / Entra ID)
    {"name": "ASP.NET __VIEWSTATE", "var_name": "ms_viewstate", "source": "html_input", "pattern": re.compile(r'name=["\']__VIEWSTATE["\'][^>]*value=["\']([^"\']{8,})["\']', re.IGNORECASE)},
    {"name": "ASP.NET __EVENTVALIDATION", "var_name": "ms_eventvalidation", "source": "html_input", "pattern": re.compile(r'name=["\']__EVENTVALIDATION["\'][^>]*value=["\']([^"\']{8,})["\']', re.IGNORECASE)},
    {"name": "ASP.NET __RequestVerificationToken", "var_name": "ms_verification_token", "source": "html_input", "pattern": re.compile(r'name=["\']__RequestVerificationToken["\'][^>]*value=["\']([^"\']{8,})["\']', re.IGNORECASE)},
    {"name": "Microsoft Entra flowToken (sFT)", "var_name": "ms_flow_token", "source": "regex", "extract_path": r'(?:"sFT"\s*:\s*"|name="flowToken"[^>]*value=")([^"]+)"', "pattern": re.compile(r'(?:"sFT"\s*:\s*"|name="flowToken"[^>]*value=")([^"]{12,})"', re.IGNORECASE)},
    # Oracle (ADF, Siebel, PeopleSoft, APEX)
    {"name": "Oracle ADF ViewState", "var_name": "ora_adf_viewstate", "source": "regex", "extract_path": r'(?:name="(?:javax|jakarta)\.faces\.ViewState"[^>]*value="|ViewState[^"]*"[^>]*><!\[CDATA\[)([^"\]]+)', "pattern": re.compile(r'(?:name=["\'](?:javax|jakarta)\.faces\.ViewState["\'][^>]*value=["\']|ViewState[^"]*["\'][^>]*><!\[CDATA\[)([^"\'\]]{4,})', re.IGNORECASE)},
    {"name": "Oracle ADF _adf.ctrl-state", "var_name": "ora_adf_ctrl_state", "source": "regex", "extract_path": r'_adf\.ctrl-state=([A-Za-z0-9_!-]+)', "pattern": re.compile(r'_adf\.ctrl-state=([A-Za-z0-9_!-]{6,})')},
    {"name": "Oracle Siebel SWETS", "var_name": "siebel_swets", "source": "regex", "extract_path": r'SWETS=([0-9]{6,})', "pattern": re.compile(r'SWETS=([0-9]{6,})')},
    {"name": "Oracle Siebel SRN", "var_name": "siebel_srn", "source": "regex", "extract_path": r'SRN=([A-Za-z0-9_-]{6,})', "pattern": re.compile(r'SRN=([A-Za-z0-9_-]{6,})')},
    {"name": "Oracle PeopleSoft ICSID", "var_name": "ps_icsid", "source": "html_input", "pattern": re.compile(r'name=["\']ICSID["\'][^>]*value=["\']([^"\']{4,})["\']', re.IGNORECASE)},
    {"name": "Oracle APEX p_page_submission_id", "var_name": "apex_submission_id", "source": "html_input", "pattern": re.compile(r'name=["\']p_page_submission_id["\'][^>]*value=["\']([^"\']{4,})["\']', re.IGNORECASE)},
    # SAP (Gateway, Web Dynpro, NetWeaver)
    {"name": "SAP Web Dynpro sap-wd-secure-id", "var_name": "sap_wd_secure_id", "source": "regex", "extract_path": r'sap-wd-secure-id=([A-Za-z0-9_%-]+)', "pattern": re.compile(r'sap-wd-secure-id=([A-Za-z0-9_%-]{6,})')},
    {"name": "SAP NetWeaver sap-ext-sid", "var_name": "sap_ext_sid", "source": "regex", "extract_path": r'sap-ext-sid=([A-Za-z0-9_%*-]+)', "pattern": re.compile(r'sap-ext-sid=([A-Za-z0-9_%*-]{6,})')},
]


class HarAnalyzerService:
    """
    Analysiert HAR-Archive:
    - Extrahiert Domains, Asset-Typen, Status-Codes und Timings
    - Identifiziert Third-Party Tracker
    - Erkennt logische Transaktionsgruppen
    - Erkennt dynamische Korrelationskandidaten (CSRF, JWT, Session-Tokens)
    """

    @classmethod
    def analyze_har(cls, har_content: str | dict) -> Dict[str, Any]:
        data = json.loads(har_content) if isinstance(har_content, str) else har_content
        log_obj = data.get("log") or {}
        entries = log_obj.get("entries") or []
        if not entries:
            return {
                "total_requests": 0,
                "domains": [],
                "entries": [],
                "groups": [],
                "correlations": [],
                "stats": {}
            }

        parsed_entries: List[Dict[str, Any]] = []
        domain_stats: Dict[str, Dict[str, Any]] = {}
        type_counts: Dict[str, int] = {}
        status_counts: Dict[str, int] = {}
        total_bytes = 0
        total_time_ms = 0.0

        for idx, entry in enumerate(entries):
            if not entry:
                continue
            req = entry.get("request") or {}
            res = entry.get("response") or {}
            url = req.get("url") or ""
            method = req.get("method") or "GET"
            status_code = res.get("status") or 0
            time_ms = round(entry.get("time") or 0.0, 1)
            total_time_ms += time_ms

            # Domain ermitteln
            parsed_url = urlparse(url)
            domain = parsed_url.netloc.split(":")[0].lower() if parsed_url.netloc else "unbekannt"

            # MIME Type & Asset Kategorie
            content_obj = res.get("content") or {}
            mime_type = (content_obj.get("mimeType") or "").split(";")[0].strip().lower()
            resp_size = content_obj.get("size") or res.get("bodySize") or 0
            if resp_size < 0:
                resp_size = 0
            total_bytes += resp_size

            category = cls._categorize_mime(mime_type, parsed_url.path)

            # Prüfen ob Tracker
            is_tracker = any(domain == tracker or domain.endswith("." + tracker) for tracker in KNOWN_TRACKER_DOMAINS)

            # Headers & Cookies extrahieren für Detail-Inspektor
            req_headers = req.get("headers") or []
            res_headers = res.get("headers") or []
            req_cookies = req.get("cookies") or []
            res_cookies = res.get("cookies") or []
            query_params = req.get("queryString") or []
            post_obj = req.get("postData") or {}
            post_data = post_obj.get("text") or ""
            post_mime = post_obj.get("mimeType") or ""
            res_text = content_obj.get("text") or ""
            res_preview = res_text[:4000] if res_text else ""
            timings = entry.get("timings") or {}

            parsed_entry = {
                "id": idx,
                "method": method,
                "url": url,
                "path": parsed_url.path or "/",
                "domain": domain,
                "status": status_code,
                "status_text": res.get("statusText", ""),
                "http_version": req.get("httpVersion", "HTTP/1.1"),
                "mime_type": mime_type,
                "category": category,
                "size_bytes": resp_size,
                "time_ms": time_ms,
                "started_date_time": entry.get("startedDateTime", ""),
                "is_tracker": is_tracker,
                "default_selected": not is_tracker and category in ["document", "api", "xhr"],
                "request_headers": req_headers,
                "response_headers": res_headers,
                "request_cookies": req_cookies,
                "response_cookies": res_cookies,
                "query_params": query_params,
                "post_data": post_data,
                "post_mime": post_mime,
                "response_body": res_text,
                "response_body_preview": res_preview,
                "group_name": entry.get("pageref") or "",
                "transaction": entry.get("pageref") or "",
                "note": entry.get("comment") or entry.get("note") or "",
                "timings": timings
            }
            parsed_entries.append(parsed_entry)

            # Domain Aggregation
            if domain not in domain_stats:
                domain_stats[domain] = {
                    "domain": domain,
                    "count": 0,
                    "total_bytes": 0,
                    "is_tracker": is_tracker,
                    "is_primary": False
                }
            domain_stats[domain]["count"] += 1
            domain_stats[domain]["total_bytes"] += resp_size

            type_counts[category] = type_counts.get(category, 0) + 1
            status_group = f"{status_code // 100}xx" if status_code >= 100 else "other"
            status_counts[status_group] = status_counts.get(status_group, 0) + 1

        # Primäre Domain bestimmen (Domain mit den meisten Dokumenten/HTML)
        doc_domains = [e["domain"] for e in parsed_entries if e["category"] == "document"]
        primary_domain = max(set(doc_domains), key=doc_domains.count) if doc_domains else (
            max(domain_stats.keys(), key=lambda d: domain_stats[d]["count"]) if domain_stats else ""
        )
        if primary_domain and primary_domain in domain_stats:
            domain_stats[primary_domain]["is_primary"] = True

        # Sortiere Domains: Primäre zuerst, dann nach Request-Anzahl
        sorted_domains = sorted(
            domain_stats.values(),
            key=lambda d: (not d["is_primary"], d["is_tracker"], -d["count"])
        )

        # Gruppenkandidaten erkennen
        groups = cls._detect_groups(parsed_entries)

        # Korrelationskandidaten erkennen
        correlations = cls._detect_correlations(entries, parsed_entries)

        return {
            "total_requests": len(parsed_entries),
            "primary_domain": primary_domain,
            "domains": sorted_domains,
            "entries": parsed_entries,
            "groups": groups,
            "correlations": correlations,
            "stats": {
                "total_bytes": total_bytes,
                "total_time_ms": round(total_time_ms, 1),
                "type_counts": type_counts,
                "status_counts": status_counts
            }
        }

    @staticmethod
    def _categorize_mime(mime: str, path: str) -> str:
        path_lower = path.lower()
        if "html" in mime:
            return "document"
        if "json" in mime or "/api/" in path_lower or "/v1/" in path_lower or "/graphql" in path_lower:
            return "api"
        if "javascript" in mime or path_lower.endswith(".js"):
            return "script"
        if "css" in mime or path_lower.endswith(".css"):
            return "stylesheet"
        if "image" in mime or any(path_lower.endswith(ext) for ext in [".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".ico"]):
            return "image"
        if "font" in mime or any(path_lower.endswith(ext) for ext in [".woff", ".woff2", ".ttf", ".eot"]):
            return "font"
        return "other"

    @classmethod
    def _detect_groups(cls, entries: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """
        Teilt Requests in logische Gruppen ein (z. B. Step 01: Startseite, Step 02: Login).
        """
        groups: List[Dict[str, Any]] = []
        current_group: Optional[Dict[str, Any]] = None
        group_idx = 1

        has_pagerefs = any(bool(e.get("group_name")) for e in entries)
        if has_pagerefs:
            seen_groups: Dict[str, Dict[str, Any]] = {}
            for e in entries:
                g_name = e.get("group_name") or "01_Startseite"
                if g_name not in seen_groups:
                    group_obj = {
                        "id": f"group_{len(seen_groups) + 1}",
                        "name": g_name,
                        "entry_ids": [e["id"]],
                        "main_url": e["url"]
                    }
                    seen_groups[g_name] = group_obj
                    groups.append(group_obj)
                else:
                    seen_groups[g_name]["entry_ids"].append(e["id"])
            return groups

        for e in entries:
            is_new_page = e["category"] == "document" or (
                e["category"] == "api" and e["method"] in ["POST", "PUT", "DELETE"]
            )

            if is_new_page or current_group is None:
                # Name aus Pfad herleiten
                path = e["path"]
                clean_name = path.strip("/").replace("/", " > ") or "Startseite"
                if len(clean_name) > 35:
                    clean_name = clean_name[:32] + "..."

                group_name = f"Schritt {group_idx:02d}: {e['method']} {clean_name}"
                current_group = {
                    "id": f"group_{group_idx}",
                    "name": group_name,
                    "entry_ids": [e["id"]],
                    "main_url": e["url"]
                }
                groups.append(current_group)
                group_idx += 1
            else:
                current_group["entry_ids"].append(e["id"])

        return groups

    @classmethod
    def _detect_correlations(cls, raw_entries: List[Dict[str, Any]], parsed_entries: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """
        Sucht nach Tokens / dynamischen Werten, die in Response A erzeugt und in Request B (B > A) wiederverwendet werden.
        """
        correlations: List[Dict[str, Any]] = []
        extracted_tokens: List[Dict[str, Any]] = []

        # 1. Responses durchsuchen nach Tokens
        for idx, entry in enumerate(raw_entries):
            if not entry:
                continue
            res = entry.get("response") or {}
            headers = {h.get("name", "").lower(): h.get("value", "") for h in (res.get("headers") or [])}
            body_text = (res.get("content") or {}).get("text", "") or ""

            # Check Set-Cookie & bekannte Enterprise Response-Header (z.B. SAP x-csrf-token, sap-contextid)
            for h in (res.get("headers") or []):
                h_name_lower = h.get("name", "").lower()
                if h_name_lower == "set-cookie":
                    cookie_val = h.get("value", "")
                    cookie_parts = cookie_val.split(";")[0].split("=")
                    if len(cookie_parts) == 2:
                        c_name = cookie_parts[0].strip()
                        c_val = cookie_parts[1].strip()
                        if len(c_val) >= 8 and cls._is_token_name(c_name):
                            extracted_tokens.append({
                                "entry_id": idx,
                                "name": c_name,
                                "value": c_val,
                                "source": "cookie",
                                "var_name": cls._to_var_name(c_name)
                            })
                elif h_name_lower in ("x-csrf-token", "sap-contextid", "x-xsrf-token", "x-auth-token"):
                    h_val = h.get("value", "").strip()
                    if len(h_val) >= 6 and h_val.lower() != "fetch":
                        extracted_tokens.append({
                            "entry_id": idx,
                            "name": h.get("name", h_name_lower),
                            "value": h_val,
                            "source": "header",
                            "var_name": cls._to_var_name(h_name_lower)
                        })

            # Check Enterprise LoadRunner Rules (Microsoft, Oracle, SAP)
            if body_text:
                for erule in ENTERPRISE_RESPONSE_RULES:
                    m = erule["pattern"].search(body_text)
                    if m and m.group(1):
                        extracted_tokens.append({
                            "entry_id": idx,
                            "name": erule["name"],
                            "extract_path": erule.get("extract_path") or erule["name"],
                            "value": m.group(1),
                            "source": erule["source"],
                            "var_name": erule["var_name"]
                        })

            # Check JSON Body
            if "{" in body_text and "}" in body_text:
                try:
                    body_json = json.loads(body_text)
                    if isinstance(body_json, dict):
                        cls._extract_tokens_from_dict(body_json, idx, extracted_tokens)
                except Exception:
                    pass

            # Check HTML Forms for CSRF / hidden inputs
            if "<input" in body_text:
                csrf_matches = re.findall(r'<input[^>]+name=["\']([^"\']+)["\'][^>]+value=["\']([^"\']+)["\']', body_text, re.IGNORECASE)
                for name, val in csrf_matches:
                    if len(val) >= 8 and cls._is_token_name(name):
                        extracted_tokens.append({
                            "entry_id": idx,
                            "name": name,
                            "value": val,
                            "source": "html_input",
                            "var_name": cls._to_var_name(name)
                        })

        # 2. Prüfen, wo diese Tokens in NACHFOLGENDEN Requests verwendet werden
        seen_pairs: Set[str] = set()

        for token in extracted_tokens:
            t_val = token["value"]
            t_entry_id = token["entry_id"]

            for req_idx in range(t_entry_id + 1, len(raw_entries)):
                raw_req = raw_entries[req_idx]
                if not raw_req:
                    continue
                req = raw_req.get("request") or {}
                req_headers = {h.get("name", ""): h.get("value", "") for h in (req.get("headers") or [])}
                post_obj = req.get("postData") or {}
                req_post_data = post_obj.get("text", "") or ""
                req_url = req.get("url") or ""

                found_locations = []

                # In Headers (z. B. Authorization, X-CSRF-Token, Cookie)
                for h_name, h_val in req_headers.items():
                    if t_val in h_val:
                        found_locations.append(f"header:{h_name}")

                # In POST Body
                if t_val in req_post_data:
                    found_locations.append("post_body")

                # In URL Query Params
                if t_val in req_url:
                    found_locations.append("url_query")

                if found_locations:
                    pair_key = f"{token['name']}::{t_entry_id}::{req_idx}"
                    if pair_key not in seen_pairs:
                        seen_pairs.add(pair_key)
                        correlations.append({
                            "id": f"corr_{len(correlations) + 1}",
                            "token_name": token["name"],
                            "var_name": token["var_name"],
                            "extractor_type": token.get("source", "json_body"),
                            "extract_path": token.get("name", ""),
                            "exact_value": t_val,
                            "value_sample": t_val if len(t_val) <= 24 else (t_val[:10] + "..." + t_val[-8:]),
                            "source_entry_id": t_entry_id,
                            "target_entry_id": req_idx,
                            "target_url": parsed_entries[req_idx]["path"],
                            "source_url": parsed_entries[t_entry_id]["path"],
                            "locations": found_locations,
                            "auto_apply": True
                        })

        return correlations

    @classmethod
    def _is_token_name(cls, name: str) -> bool:
        return any(pat.match(name) for pat in TOKEN_KEY_PATTERNS)

    @classmethod
    def _to_var_name(cls, name: str) -> str:
        clean = re.sub(r"[^a-zA-Z0-9_]", "_", name).lower()
        if not clean.endswith("token") and not clean.endswith("id"):
            clean += "_token"
        return clean

    @classmethod
    def _extract_tokens_from_dict(cls, data: dict, entry_id: int, result: list, depth: int = 0):
        if depth > 4:
            return
        for k, v in data.items():
            if isinstance(v, str) and len(v) >= 8:
                if cls._is_token_name(k):
                    result.append({
                        "entry_id": entry_id,
                        "name": k,
                        "value": v,
                        "source": "json_body",
                        "var_name": cls._to_var_name(k)
                    })
            elif isinstance(v, dict):
                cls._extract_tokens_from_dict(v, entry_id, result, depth + 1)
