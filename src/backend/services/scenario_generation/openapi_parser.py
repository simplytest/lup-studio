"""OpenAPI / Swagger document extraction, schema examples, and token-path discovery."""

import json
import re
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

try:
    import yaml as _yaml
except ImportError:
    _yaml = None

from src.backend.db.models import RequirementDocument
from src.backend.services.requirements_ingest_service import RequirementsIngestService

# HTTP methods imported from an OpenAPI specification into flow steps.
_HTTP_METHODS = ("get", "post", "put", "patch", "delete", "head", "options")

_LOOPBACK_HOSTS = {"localhost", "127.0.0.1", "0.0.0.0", "::1"}

_TOKEN_FIELDS = {
    "token",
    "accesstoken",
    "authtoken",
    "bearertoken",
    "jwt",
    "idtoken",
    "refreshtoken",
}


class OpenApiParserMixin:
    """Mixin extracting base URLs, operations, examples, and auth tokens from OpenAPI specs."""

    @staticmethod
    def _is_openapi_doc(doc: RequirementDocument) -> bool:
        """Return True if the requirement document looks like an OpenAPI/Swagger spec."""
        kind = (doc.kind or "").lower()
        filename = (doc.filename or "").lower()
        return kind == "openapi" or "swagger" in filename or "openapi" in filename

    @staticmethod
    def _parse_openapi_spec(spec_text: str) -> Optional[Dict[str, Any]]:
        """Parse an OpenAPI spec from JSON or YAML and verify it defines paths."""
        spec = None
        try:
            spec = json.loads(spec_text)
        except Exception:
            if _yaml is not None:
                try:
                    spec = _yaml.safe_load(spec_text)
                except Exception:
                    spec = None
        if not isinstance(spec, dict) or not isinstance(spec.get("paths"), dict):
            return None
        return spec

    @classmethod
    def _extract_openapi_base_url(cls, spec: Dict[str, Any]) -> Optional[str]:
        """Determine the preferred base URL from OpenAPI 3 servers or Swagger 2 host."""
        servers = spec.get("servers")
        if isinstance(servers, list) and servers:
            server_urls = [
                server.get("url")
                for server in servers
                if isinstance(server, dict)
                and isinstance(server.get("url"), str)
                and server["url"].strip()
            ]
            return cls._preferred_openapi_server(server_urls)

        if spec.get("host"):
            scheme = (spec.get("schemes") or ["https"])[0]
            return f"{scheme}://{spec['host']}{spec.get('basePath') or ''}"
        return None

    @staticmethod
    def _extract_operation_parameters(
        path_parameters: Any, operation_parameters: Any
    ) -> List[Dict[str, Any]]:
        """Merge path-level and operation-level parameter definitions with example values."""
        combined: List[Any] = []
        if isinstance(path_parameters, list):
            combined.extend(path_parameters)
        if isinstance(operation_parameters, list):
            combined.extend(operation_parameters)

        parameters: List[Dict[str, Any]] = []
        for parameter in combined:
            if not isinstance(parameter, dict):
                continue
            schema = parameter.get("schema") or {}
            example = parameter.get(
                "example",
                schema.get("example", schema.get("default")),
            )
            if example is None and schema.get("enum"):
                example = schema["enum"][0]
            parameters.append({
                "name": parameter.get("name"),
                "in": parameter.get("in"),
                "example": example,
                "required": bool(parameter.get("required")),
            })
        return parameters

    @classmethod
    def _collect_spec_operations(
        cls, spec: Dict[str, Any], global_security: Any
    ) -> List[Dict[str, Any]]:
        """Flatten all HTTP path operations from a parsed OpenAPI document."""
        operations: List[Dict[str, Any]] = []
        for path, methods in spec["paths"].items():
            if not isinstance(methods, dict):
                continue
            path_parameters = methods.get("parameters")
            for method, raw_op in methods.items():
                if method.lower() not in _HTTP_METHODS:
                    continue
                op = raw_op if isinstance(raw_op, dict) else {}
                parameters = cls._extract_operation_parameters(
                    path_parameters, op.get("parameters")
                )
                request_body = cls._openapi_request_body_example(
                    op.get("requestBody"), spec
                )
                operations.append({
                    "method": method.upper(),
                    "path": path,
                    "summary": op.get("summary") or op.get("operationId") or f"{method.upper()} {path}",
                    "operation_id": op.get("operationId") or "",
                    "description": op.get("description") or "",
                    "tags": op.get("tags") or [],
                    "parameters": parameters,
                    "request_body": request_body,
                    "security": op.get("security", global_security) or [],
                    "response_token_path": cls._openapi_response_token_path(
                        op.get("responses") or {},
                        spec,
                    ),
                })
        return operations

    @classmethod
    def _collect_openapi(cls, db, project) -> Dict[str, Any]:
        """Read the first valid OpenAPI/Swagger document for a project."""
        docs = (
            db.query(RequirementDocument)
            .filter(RequirementDocument.project_id == project.id)
            .order_by(RequirementDocument.created_at.asc())
            .all()
        )
        for doc in docs:
            if not cls._is_openapi_doc(doc):
                continue
            spec_text = RequirementsIngestService.extract_text(db, doc)
            spec = cls._parse_openapi_spec(spec_text)
            if not spec:
                continue

            components = spec.get("components") or {}
            security_schemes = (
                components.get("securitySchemes")
                or spec.get("securityDefinitions")
                or {}
            )
            global_security = spec.get("security") or []
            return {
                "base_url": cls._extract_openapi_base_url(spec),
                "operations": cls._collect_spec_operations(spec, global_security),
                "security_schemes": security_schemes,
            }
        return {"base_url": None, "operations": []}

    @staticmethod
    def _extract_media_example(media: Dict[str, Any]) -> Any:
        """Return `media.example` or the first `value` inside `media.examples`."""
        example = media.get("example")
        if example is not None:
            return example
        examples = media.get("examples") or {}
        if not isinstance(examples, dict):
            return None
        return next(
            (
                entry["value"]
                for entry in examples.values()
                if isinstance(entry, dict) and "value" in entry
            ),
            None,
        )

    @classmethod
    def _openapi_request_body_example(
        cls, request_body: Any, spec: Optional[Dict[str, Any]] = None
    ) -> Optional[Dict[str, Any]]:
        """Return a JSON request-body example suitable for a generated HTTP node."""
        if not isinstance(request_body, dict):
            return None
        if isinstance(request_body.get("$ref"), str):
            request_body = cls._resolve_openapi_ref(request_body["$ref"], spec)
            if not isinstance(request_body, dict):
                return None

        content = request_body.get("content") or {}
        if not isinstance(content, dict):
            return None

        for content_type, media in content.items():
            if "json" not in str(content_type).lower() or not isinstance(media, dict):
                continue
            example = cls._extract_media_example(media)
            if example is not None:
                return {"type": "json", "content": json.dumps(example, ensure_ascii=False)}

            schema = media.get("schema") or {}
            if isinstance(schema, dict) and isinstance(schema.get("$ref"), str):
                schema = cls._resolve_openapi_ref(schema["$ref"], spec) or {}
            if not isinstance(schema, dict):
                continue

            schema_example = schema.get("example", schema.get("default"))
            if schema_example is not None:
                return {"type": "json", "content": json.dumps(schema_example, ensure_ascii=False)}

            required_body = cls._required_schema_example(schema, spec)
            if required_body is not None:
                return {"type": "json", "content": json.dumps(required_body, ensure_ascii=False)}
        return None

    @classmethod
    def _required_schema_example(
        cls,
        schema: Any,
        spec: Optional[Dict[str, Any]],
        seen_refs: Optional[set] = None,
    ) -> Any:
        """Build editable defaults for required body fields when no full example exists."""
        if not isinstance(schema, dict):
            return None
        seen_refs = seen_refs or set()
        ref = schema.get("$ref")
        if isinstance(ref, str) and ref not in seen_refs:
            resolved = cls._resolve_openapi_ref(ref, spec)
            if isinstance(resolved, dict):
                return cls._required_schema_example(resolved, spec, seen_refs | {ref})

        for key in ("example", "default"):
            if key in schema:
                return schema[key]
        enum_values = schema.get("enum")
        if isinstance(enum_values, list) and enum_values:
            return enum_values[0]

        properties = schema.get("properties")
        if not isinstance(properties, dict):
            return None

        required = schema.get("required") or []
        if not isinstance(required, list):
            required = []
        values = {}
        for key in required:
            property_schema = properties.get(key)
            if not isinstance(property_schema, dict):
                continue
            value = cls._required_schema_example(property_schema, spec, seen_refs)
            if value is None:
                value = cls._empty_value_for_schema(property_schema)
            values[key] = value
        return values if values else None

    @staticmethod
    def _empty_value_for_schema(schema: Dict[str, Any]) -> Any:
        """Return an empty placeholder value matching a JSON Schema primitive/container type."""
        schema_type = (schema.get("type") or "string").lower()
        if schema_type in {"integer", "number"}:
            return 0
        if schema_type == "boolean":
            return False
        if schema_type == "array":
            return []
        if schema_type == "object":
            return {}
        return ""

    @classmethod
    def _openapi_response_token_path(
        cls, responses: Dict[str, Any], spec: Optional[Dict[str, Any]] = None
    ) -> Optional[str]:
        """Find a token-like JSON property path in a 2xx response schema or example."""
        sorted_responses = sorted(
            responses.items(),
            key=lambda item: (not str(item[0]).startswith("2"), str(item[0])),
        )
        for status, response in sorted_responses:
            if not str(status).startswith("2") or not isinstance(response, dict):
                continue
            content = response.get("content") or {}
            if isinstance(content, dict):
                for media in content.values():
                    if not isinstance(media, dict):
                        continue
                    schema_path = cls._find_token_path_in_schema(
                        media.get("schema") or {}, _TOKEN_FIELDS, spec=spec
                    )
                    if schema_path:
                        return schema_path
                    example = cls._extract_media_example(media)
                    example_path = cls._find_token_path_in_value(example, _TOKEN_FIELDS)
                    if example_path:
                        return example_path

            # Swagger 2.0 stores the response schema directly on the response object.
            schema_path = cls._find_token_path_in_schema(
                response.get("schema") or {}, _TOKEN_FIELDS, spec=spec
            )
            if schema_path:
                return schema_path
        return None

    @classmethod
    def _find_token_path_in_schema(
        cls,
        schema: Any,
        token_fields: set,
        path: str = "$",
        spec: Optional[Dict[str, Any]] = None,
        seen_refs: Optional[set] = None,
    ) -> Optional[str]:
        """Recursively locate a token-like property inside a JSON Schema tree."""
        if not isinstance(schema, dict):
            return None
        seen_refs = seen_refs or set()
        ref = schema.get("$ref")
        if isinstance(ref, str) and ref not in seen_refs:
            resolved = cls._resolve_openapi_ref(ref, spec)
            if resolved is not None:
                return cls._find_token_path_in_schema(
                    resolved, token_fields, path, spec, seen_refs | {ref}
                )

        properties = schema.get("properties") or {}
        if isinstance(properties, dict):
            for key in properties:
                if re.sub(r"[^a-z]", "", str(key).lower()) in token_fields:
                    return f"{path}.{key}"
            for key, value in properties.items():
                nested = cls._find_token_path_in_schema(
                    value, token_fields, f"{path}.{key}", spec, seen_refs
                )
                if nested:
                    return nested

        for composition_key in ("allOf", "oneOf", "anyOf"):
            members = schema.get(composition_key) or []
            if not isinstance(members, list):
                continue
            for member in members:
                nested = cls._find_token_path_in_schema(
                    member, token_fields, path, spec, seen_refs
                )
                if nested:
                    return nested

        items = schema.get("items")
        if isinstance(items, dict):
            return cls._find_token_path_in_schema(
                items, token_fields, f"{path}.0", spec, seen_refs
            )
        return None

    @staticmethod
    def _resolve_openapi_ref(ref: str, spec: Optional[Dict[str, Any]]) -> Any:
        """Resolve a local JSON Pointer reference; external references remain unsupported."""
        if not isinstance(spec, dict) or not ref.startswith("#/"):
            return None
        value: Any = spec
        for raw_part in ref[2:].split("/"):
            part = raw_part.replace("~1", "/").replace("~0", "~")
            if not isinstance(value, dict) or part not in value:
                return None
            value = value[part]
        return value

    @classmethod
    def _find_token_path_in_value(
        cls, value: Any, token_fields: set, path: str = "$"
    ) -> Optional[str]:
        """Recursively locate a token-like key inside a concrete JSON example payload."""
        if isinstance(value, dict):
            for key in value:
                if re.sub(r"[^a-z]", "", str(key).lower()) in token_fields:
                    return f"{path}.{key}"
            for key, child in value.items():
                nested = cls._find_token_path_in_value(child, token_fields, f"{path}.{key}")
                if nested:
                    return nested
        elif isinstance(value, list):
            for index, child in enumerate(value):
                nested = cls._find_token_path_in_value(child, token_fields, f"{path}.{index}")
                if nested:
                    return nested
        return None

    @staticmethod
    def _preferred_openapi_server(server_urls: List[str]) -> Optional[str]:
        """Use the first server unless it is loopback and a remote alternative exists."""
        if not server_urls:
            return None
        first = server_urls[0]
        first_host = (urlparse(first).hostname or "").lower()
        if first_host in _LOOPBACK_HOSTS:
            for candidate in server_urls[1:]:
                candidate_host = (urlparse(candidate).hostname or "").lower()
                if candidate_host and candidate_host not in _LOOPBACK_HOSTS:
                    return candidate
        return first
