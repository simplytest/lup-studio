"""Flow IR construction, OpenAPI operation matching, auth wiring, and slug helpers."""

import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

# Fallback placeholder skeleton when no OpenAPI operations match a scenario.
_PLACEHOLDER_STEP_COUNT = 3
_PLACEHOLDER_METHODS = ["GET", "POST", "GET"]

# Maximum number of relevance-ranked OpenAPI operations selected per generated flow.
_MAX_OPS_PER_FLOW = 5

_STOP_WORDS = {
    "der", "die", "das", "und", "oder", "mit", "von", "zu", "im", "in", "an", "auf",
    "fuer", "bei", "ist", "sind", "nicht", "ein", "eine", "einen", "dem", "den",
    "the", "a", "an", "of", "to", "and", "or", "with", "for", "in", "on", "at",
    "is", "are", "be", "by", "as", "this", "that", "it", "its",
}

# Common DE -> EN domain terms so German scenario titles match English API endpoints.
_KEYWORD_TRANSLATIONS = {
    "bewertung": "rating", "bewertungen": "ratings", "nutzer": "user", "benutzer": "user",
    "anmeldung": "login", "login": "login", "registrierung": "register", "registrieren": "register",
    "abmeldung": "logout", "logout": "logout", "zutat": "ingredient", "zutaten": "ingredients",
    "teig": "dough", "teige": "doughs", "werkzeug": "tool", "werkzeuge": "tools",
    "pizza": "pizza", "name": "name", "namen": "names", "adjektiv": "adjective",
    "adjektive": "adjectives", "zitat": "quote", "zitate": "quotes",
    "konfiguration": "config", "einstellung": "config", "status": "status",
    "gesundheit": "health", "metrik": "metrics", "metriken": "metrics",
    "cookie": "cookie", "cookies": "cookies", "kopfzeile": "header", "header": "header",
    "authentifizierung": "auth", "anmeldedaten": "auth", "verzoegerung": "delay", "byte": "bytes",
}

_PLACEHOLDER_STEP_LABELS = [
    "Initiale Anfrage (z. B. Seite/Liste laden)",
    "Aktion ausführen (z. B. Formular absenden)",
    "Ergebnis prüfen (z. B. Status lesen)",
]


class FlowIrBuilderMixin:
    """Mixin building Flow IR documents from scenario metadata and OpenAPI operations."""

    @staticmethod
    def _operation_key(operation: Dict[str, Any]) -> Tuple[Any, Any, Any]:
        """Return a stable identity tuple for an extracted OpenAPI operation."""
        return (operation.get("method"), operation.get("path"), operation.get("operation_id"))

    @staticmethod
    def _extract_keywords(text: str) -> set:
        """Tokenize text into normalized keywords, expanding common German domain terms."""
        words = re.findall(r"[a-zA-Z0-9_]+", (text or "").lower())
        result = set()
        for word in words:
            if len(word) <= 2 or word in _STOP_WORDS:
                continue
            result.add(word)
            translated = _KEYWORD_TRANSLATIONS.get(word)
            if translated:
                result.add(translated)
        return result

    @classmethod
    def _select_operations_for_scenario(
        cls, name, description, operations
    ) -> List[Dict[str, Any]]:
        """Select up to `_MAX_OPS_PER_FLOW` OpenAPI operations relevant to a scenario."""
        if not operations:
            return []

        scenario_kw = cls._extract_keywords(f"{name} {description}")
        if not scenario_kw:
            return []

        scored = []
        for op in operations:
            op_text = f"{op.get('path', '')} {op.get('summary', '')} {op.get('method', '')}".lower()
            score = len(scenario_kw & cls._extract_keywords(op_text))
            if score > 0:
                scored.append((score, op))

        if not scored:
            return []

        scored.sort(key=lambda entry: entry[0], reverse=True)
        return [op for _, op in scored[:_MAX_OPS_PER_FLOW]]

    @staticmethod
    def _is_login_operation(operation: Dict[str, Any]) -> bool:
        """Return True if an operation represents a login/token endpoint rather than logout/signup."""
        text = " ".join(
            str(operation.get(key) or "")
            for key in ("path", "summary", "operation_id", "description")
        ).lower()
        if re.search(r"\b(logout|signout|register|signup)\b", text):
            return False
        return bool(re.search(
            r"\b(login|log[\s_-]?in|sign[\s_-]?in|auth(?:enticate|entication)?|oauth|token)\b",
            text,
        ))

    @staticmethod
    def _operation_security_names(operation: Dict[str, Any]) -> List[str]:
        """Extract deduplicated security scheme names referenced by an operation."""
        requirements = operation.get("security") or []
        if isinstance(requirements, dict):
            requirements = [requirements]
        names: List[str] = []
        for requirement in requirements:
            if isinstance(requirement, dict):
                names.extend(str(name) for name in requirement)
        return list(dict.fromkeys(names))

    @staticmethod
    def _security_scheme_binding(scheme: Dict[str, Any]) -> Optional[Dict[str, str]]:
        """Translate an OpenAPI security scheme definition into a header/prefix binding."""
        if not isinstance(scheme, dict):
            return None
        scheme_type = (scheme.get("type") or "").lower()
        if scheme_type == "apikey" and (scheme.get("in") or "").lower() == "header":
            header_name = scheme.get("name")
            if not header_name:
                return None
            description = scheme.get("description") or ""
            prefix_match = re.search(
                r"\b(?:format|prefix)\s*[:=]?\s*[\"'`]?([a-z][a-z0-9_-]*)\s+\{",
                description,
                re.IGNORECASE,
            ) or re.search(
                r"\b([a-z][a-z0-9_-]*)\s+\{(?:token|api[_ -]?key)\}",
                description,
                re.IGNORECASE,
            )
            prefix = f"{prefix_match.group(1)} " if prefix_match else ""
            return {"header": str(header_name), "prefix": prefix}
        if scheme_type == "http" and (scheme.get("scheme") or "").lower() == "bearer":
            return {"header": "Authorization", "prefix": "Bearer "}
        if scheme_type in {"oauth2", "openidconnect"}:
            return {"header": "Authorization", "prefix": "Bearer "}
        return None

    @classmethod
    def _select_login_operation(
        cls, operations: List[Dict[str, Any]], context: str
    ) -> Optional[Dict[str, Any]]:
        """Pick the best token-producing login operation matching the scenario context."""
        candidates = [
            operation
            for operation in operations
            if cls._is_login_operation(operation)
            and operation.get("response_token_path")
        ]
        if not candidates:
            return None

        wants_admin = bool(re.search(r"\badmin(istrator)?\b", context or "", re.IGNORECASE))

        def score(operation: Dict[str, Any]) -> int:
            text = " ".join(
                str(operation.get(key) or "")
                for key in ("path", "summary", "operation_id", "tags")
            ).lower()
            value = 0
            if operation.get("method") == "POST":
                value += 3
            if "login" in text or "sign in" in text or "signin" in text:
                value += 5
            if "token" in text:
                value += 2
            if wants_admin:
                value += 10 if "admin" in text else -8
            else:
                value += 2 if "admin" not in text else -2
            return value

        return max(candidates, key=score)

    @classmethod
    def _collect_protected_scheme_names(
        cls,
        relevant_ops: List[Dict[str, Any]],
        all_operations: List[Dict[str, Any]],
    ) -> List[str]:
        """Collect security scheme names required by protected steps in the scenario."""
        scheme_names: List[str] = []
        for operation in relevant_ops:
            if not cls._is_login_operation(operation):
                scheme_names.extend(cls._operation_security_names(operation))

        # For login-only scenarios, inspect globally protected operations so the token is extracted.
        if not scheme_names and any(cls._is_login_operation(op) for op in relevant_ops):
            for operation in all_operations:
                if not cls._is_login_operation(operation):
                    scheme_names.extend(cls._operation_security_names(operation))

        return list(dict.fromkeys(scheme_names))

    @classmethod
    def _resolve_login_bindings(
        cls,
        name: str,
        description: str,
        relevant_ops: List[Dict[str, Any]],
        all_operations: List[Dict[str, Any]],
        security_schemes: Dict[str, Any],
    ) -> Tuple[Dict[str, Dict[str, Any]], List[Dict[str, Any]], Dict[str, Any]]:
        """Resolve login steps, header bindings, and token variables for protected schemes."""
        protected_scheme_names = cls._collect_protected_scheme_names(
            relevant_ops, all_operations
        )
        context = " ".join(
            [name or "", description or ""]
            + [
                " ".join(str(op.get(key) or "") for key in ("path", "summary", "tags"))
                for op in relevant_ops
                if not cls._is_login_operation(op)
            ]
        )
        selected_login_ops = [
            op
            for op in relevant_ops
            if cls._is_login_operation(op) and op.get("response_token_path")
        ]
        login_search_ops = selected_login_ops or all_operations

        login_bindings: Dict[str, Dict[str, Any]] = {}
        login_operations: List[Dict[str, Any]] = []
        seen_login_keys: set = set()
        token_variables: Dict[str, Any] = {}

        for scheme_name in protected_scheme_names:
            scheme_binding = cls._security_scheme_binding(
                security_schemes.get(scheme_name) or {}
            )
            if not scheme_binding:
                continue
            login_op = cls._select_login_operation(login_search_ops, context)
            if not login_op:
                continue

            variable_name = re.sub(r"[^a-zA-Z0-9_]", "_", scheme_name) or "authToken"
            if variable_name[0].isdigit():
                variable_name = f"auth_{variable_name}"

            op_key = cls._operation_key(login_op)
            login_bindings[scheme_name] = {
                **scheme_binding,
                "variable": variable_name,
                "operation_key": op_key,
                "token_path": login_op["response_token_path"],
            }
            token_variables.setdefault(variable_name, "")
            if op_key not in seen_login_keys:
                seen_login_keys.add(op_key)
                login_operations.append(login_op)

        # Keep an explicit login step in login scenarios even if no token field was discovered.
        if not login_operations:
            explicit_login = next(
                (op for op in relevant_ops if cls._is_login_operation(op)),
                None,
            )
            if explicit_login:
                login_operations.append(explicit_login)

        return login_bindings, login_operations, token_variables

    @staticmethod
    def _build_auth_headers(
        op: Dict[str, Any], login_bindings: Dict[str, Dict[str, Any]]
    ) -> Dict[str, str]:
        """Build auth headers for the first fully-satisfied OR-security requirement."""
        requirements = op.get("security") or []
        if isinstance(requirements, dict):
            requirements = [requirements]

        selected_schemes: List[str] = []
        for requirement in requirements:
            if not isinstance(requirement, dict) or not requirement:
                continue
            if all(scheme_name in login_bindings for scheme_name in requirement):
                selected_schemes = list(requirement)
                break

        headers: Dict[str, str] = {}
        for scheme_name in selected_schemes:
            binding = login_bindings.get(scheme_name)
            if not binding or not binding.get("header"):
                continue
            headers[binding["header"]] = (
                f"{binding.get('prefix', '')}{{{{ vars.{binding['variable']} }}}}"
            )
        return headers

    @staticmethod
    def _build_token_extractors(
        operation_key: Tuple[Any, Any, Any],
        login_bindings: Dict[str, Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        """Build JSONPath extractors for all security bindings fulfilled by a login step."""
        return [
            {
                "type": "jsonpath",
                "var": binding["variable"],
                "path": binding["token_path"],
                "default": "",
            }
            for binding in login_bindings.values()
            if binding["operation_key"] == operation_key
        ]

    @classmethod
    def _build_http_step(
        cls,
        index: int,
        op: Dict[str, Any],
        login_operation_keys: set,
        login_bindings: Dict[str, Dict[str, Any]],
        variables: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Build a single Flow IR `http.request` node and populate path variables."""
        path = op["path"]
        operation_key = cls._operation_key(op)
        is_login_step = operation_key in login_operation_keys

        query: Dict[str, Any] = {}
        for param in op.get("parameters") or []:
            param_name, example = param.get("name"), param.get("example")
            if not param_name or example is None:
                continue
            if param.get("in") == "path":
                variables.setdefault(param_name, example)
            elif param.get("in") == "query":
                query[param_name] = example

        headers = {} if is_login_step else cls._build_auth_headers(op, login_bindings)
        extractors = cls._build_token_extractors(operation_key, login_bindings) if is_login_step else []

        config: Dict[str, Any] = {
            "method": op["method"],
            "url": f"{{{{ base_url }}}}{path}",
            "headers": headers,
            "cookies": {},
            "body": op.get("request_body") or {"type": "none"},
            "checks": [],
        }
        if query:
            config["query"] = query
        if extractors:
            config["extract"] = extractors

        step_name = (
            f"Authentifizierung: {op.get('summary') or path}"
            if is_login_step
            else f"{op['method']} {path}"
        )
        return {"id": f"n_http_{index}", "type": "http.request", "name": step_name, "config": config}

    @staticmethod
    def _build_placeholder_steps() -> List[Dict[str, Any]]:
        """Build the default multi-step placeholder skeleton when no OpenAPI ops match."""
        steps: List[Dict[str, Any]] = []
        for index in range(_PLACEHOLDER_STEP_COUNT):
            method = _PLACEHOLDER_METHODS[index % len(_PLACEHOLDER_METHODS)]
            label = (
                _PLACEHOLDER_STEP_LABELS[index]
                if index < len(_PLACEHOLDER_STEP_LABELS)
                else f"Schritt {index + 1}"
            )
            steps.append({
                "id": f"n_placeholder_{index}",
                "type": "http.request",
                "name": f"Platzhalter {index + 1} – {label}",
                "config": {
                    "method": method,
                    "url": "{{ base_url }}/",
                    "headers": {},
                    "cookies": {},
                    "body": {"type": "none"},
                    "checks": [{"type": "status", "operator": "equals", "value": 200}],
                },
            })
        return steps

    @classmethod
    def _build_flow_ir(
        cls, name, description, base_url, operations, security_schemes=None
    ) -> Dict[str, Any]:
        """Build a valid Flow IR (`kind=luprunner.flow`) enriched with OpenAPI operations."""
        now = datetime.now(timezone.utc).isoformat()
        relevant_ops = cls._select_operations_for_scenario(name, description, operations)
        schemes = security_schemes if isinstance(security_schemes, dict) else {}

        login_bindings, login_operations, token_variables = cls._resolve_login_bindings(
            name, description, relevant_ops, operations, schemes
        )
        login_operation_keys = {cls._operation_key(op) for op in login_operations}
        flow_operations = login_operations + [
            op
            for op in relevant_ops
            if not cls._is_login_operation(op)
            and cls._operation_key(op) not in login_operation_keys
        ]

        variables: Dict[str, Any] = dict(token_variables)
        action = [
            cls._build_http_step(
                index, op, login_operation_keys, login_bindings, variables
            )
            for index, op in enumerate(flow_operations)
        ]
        if not action:
            action = cls._build_placeholder_steps()

        return {
            "kind": "luprunner.flow",
            "ir_version": 1,
            "meta": {"name": name, "description": description or "", "created_at": now, "updated_at": now},
            "settings": {
                "base_url": base_url or "",
                "header_profile": "default",
                "cookies": "auto",
                "timeout_ms": 60000,
            },
            "header_profiles": {"default": {}},
            "variables": [{"name": var_name, "value": var_value} for var_name, var_value in variables.items()],
            "testdata": [],
            "sections": {"setup": [], "init": [], "action": action, "finish": [], "teardown": []},
        }

    @classmethod
    def _slugify(cls, name: str) -> str:
        """Convert a scenario name into a filesystem-safe lowercase slug."""
        slug = re.sub(r"[^a-z0-9]+", "_", (name or "").lower()).strip("_")
        return slug[:60] or "szenario"

    @classmethod
    def _unique_slug(cls, name: str, used) -> str:
        """Generate a unique slug for `name`, tracking collisions in `used`."""
        slug = cls._slugify(name)
        candidate = slug
        counter = 2
        while candidate in used:
            candidate = f"{slug}_{counter}"
            counter += 1
        used.add(candidate)
        return candidate
