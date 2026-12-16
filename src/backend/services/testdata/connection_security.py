"""Security helpers for masking database credentials and sanitizing TDM metadata."""

import copy
import re
from typing import Any, Dict, List, Optional

from sqlalchemy import create_engine as create_sql_engine
from sqlalchemy.engine.url import make_url as parse_sql_url

from src.backend.db.models import DatabaseConnection
from src.backend.models.testdata_dto import DatabaseConnectionDTO

_URL_CREDENTIAL_PATTERN = re.compile(
    r"([a-zA-Z][a-zA-Z0-9+.-]*://[^/\s:@]*:)([^\s/]+)(@)"
)
_DSN_PASSWORD_PATTERN = re.compile(
    r"(?i)(password|pwd)=([^&\s;'\"`]+)"
)


def _mask_connection_url(url: Optional[str]) -> str:
    """Mask embedded passwords in SQLAlchemy connection URLs, DSN params, or error text."""
    if not url:
        return ""
    raw = str(url)
    stripped = raw.strip()
    if "://" in stripped and not any(ch.isspace() for ch in stripped):
        try:
            parsed = parse_sql_url(stripped)
            if parsed.password is not None:
                masked = _URL_CREDENTIAL_PATTERN.sub(
                    r"\1****\3", parsed.render_as_string(hide_password=True)
                )
                return _DSN_PASSWORD_PATTERN.sub(r"\1=****", masked)
            # Check for unencoded '?' in password before authority '@' that make_url may misread as query.
            authority = stripped.split("://", 1)[1].split("/", 1)[0]
            if ":" in authority and "@" in authority:
                masked = _URL_CREDENTIAL_PATTERN.sub(r"\1****\3", raw)
                return _DSN_PASSWORD_PATTERN.sub(r"\1=****", masked)
            return _DSN_PASSWORD_PATTERN.sub(r"\1=****", raw)
        except Exception:
            pass
    masked = _URL_CREDENTIAL_PATTERN.sub(r"\1****\3", raw)
    return _DSN_PASSWORD_PATTERN.sub(r"\1=****", masked)


def _build_sql_engine(url: str, **kwargs):
    """Build a SQLAlchemy engine, normalizing bare postgresql:// URLs to psycopg2."""
    clean_url = url.strip()
    if clean_url.startswith("postgresql://") and not clean_url.startswith("postgresql+"):
        clean_url = "postgresql+psycopg2://" + clean_url[len("postgresql://"):]
    return create_sql_engine(clean_url, **kwargs)


def _sanitize_recipe_steps(steps: Optional[List[Dict[str, Any]]]) -> List[Dict[str, Any]]:
    """Deep-copy recipe steps and mask any connection URL credentials in step params."""
    if not isinstance(steps, list):
        return []
    sanitized = copy.deepcopy(steps)
    for step in sanitized:
        if not isinstance(step, dict):
            continue
        params = step.get("params")
        if not isinstance(params, dict):
            continue
        for key in ("connection_url", "db_connection_url"):
            if isinstance(params.get(key), str):
                params[key] = _mask_connection_url(params[key])
    return sanitized


def _sanitize_pool_metadata(raw_meta: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Return a deep copy of pool metadata with connection URL credentials masked."""
    meta = copy.deepcopy(raw_meta) if isinstance(raw_meta, dict) else {}
    for key in ("connection_url", "db_connection_url"):
        if isinstance(meta.get(key), str):
            meta[key] = _mask_connection_url(meta[key])
    if "recipe_steps" in meta:
        meta["recipe_steps"] = _sanitize_recipe_steps(meta.get("recipe_steps"))
    return meta


def _to_connection_dto(conn: DatabaseConnection) -> DatabaseConnectionDTO:
    """Build a DatabaseConnectionDTO with credentials masked in connection_url."""
    return DatabaseConnectionDTO(
        id=conn.id,
        name=conn.name,
        db_type=conn.db_type,
        connection_url=_mask_connection_url(conn.connection_url),
        description=conn.description,
        created_at=conn.created_at,
        updated_at=conn.updated_at,
    )
