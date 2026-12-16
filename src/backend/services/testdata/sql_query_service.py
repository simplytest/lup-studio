"""External database connections, schema introspection, SQL previews, and SQL imports."""

import os
import re
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

from src.backend.config import config
from src.backend.db.models import DataPool, DataPoolColumn, DatabaseConnection
from src.backend.models.testdata_dto import (
    CreateDataPoolRequest,
    CreateDatabaseConnectionRequest,
    DatabaseConnectionDTO,
    PreviewSqlQueryResponse,
    TestDatabaseConnectionResponse,
)
from src.backend.services.testdata.connection_security import (
    _build_sql_engine,
    _mask_connection_url,
)

_UNIQUE_COLUMN_HINTS = ("id", "code", "token", "iban", "card", "uuid")
_READ_ONLY_SQL_ERROR = "Only read-only SELECT queries are permitted."
_ALLOWED_LEADING_KEYWORDS = frozenset({"SELECT", "WITH"})
_FORBIDDEN_SQL_KEYWORD_PATTERN = re.compile(
    r"\b(?:INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|COPY|GRANT|REVOKE|"
    r"ATTACH|DETACH|EXEC|EXECUTE|CALL|COMMIT|ROLLBACK|BEGIN|SET|MERGE|DO|"
    r"PRAGMA|INTO|OUTFILE|DUMPFILE|LOAD)\b",
    re.IGNORECASE,
)
_DOLLAR_QUOTE_PATTERN = re.compile(r"\$[A-Za-z_0-9]*\$")


def _resolve_default_tdm_db_url() -> str:
    """Resolve the default local TDM database URL from env or central config."""
    return (
        os.getenv("LUPRUNNER_DEFAULT_TDM_DB_URL")
        or os.getenv("DATABASE_URL")
        or config.database_url
    )


def _skip_block_comment(sql: str, start: int) -> int:
    """Advance past a /* ... */ block comment (supporting nesting) or reject if unclosed."""
    i = start + 2
    n = len(sql)
    depth = 1
    while i < n and depth > 0:
        if sql[i] == "/" and i + 1 < n and sql[i + 1] == "*":
            depth += 1
            i += 2
        elif sql[i] == "*" and i + 1 < n and sql[i + 1] == "/":
            depth -= 1
            i += 2
        else:
            i += 1
    if depth != 0:
        raise ValueError(_READ_ONLY_SQL_ERROR)
    return i


def _skip_quoted_segment(sql: str, start: int, quote_char: str) -> int:
    """Advance past a single- or double-quoted SQL literal/identifier; reject backslash escapes."""
    i = start + 1
    n = len(sql)
    while i < n:
        if sql[i] == "\\":
            raise ValueError(_READ_ONLY_SQL_ERROR)
        if sql[i] == quote_char:
            if i + 1 < n and sql[i + 1] == quote_char:
                i += 2
                continue
            return i + 1
        i += 1
    raise ValueError(_READ_ONLY_SQL_ERROR)


def _scan_sql_for_validation(sql_query: str) -> Tuple[str, Optional[int]]:
    """Strip comments and quoted contents for keyword inspection and locate the first semicolon."""
    out: List[str] = []
    first_semicolon_idx: Optional[int] = None
    i = 0
    n = len(sql_query)

    while i < n:
        ch = sql_query[i]
        nxt = sql_query[i + 1] if i + 1 < n else ""

        if ch == "#":
            # Reject MySQL-style `#` comments to prevent cross-dialect parser desync.
            raise ValueError(_READ_ONLY_SQL_ERROR)
        if ch == "$" and _DOLLAR_QUOTE_PATTERN.match(sql_query, i):
            # Reject PostgreSQL dollar-quoted literals to prevent quote/semicolon desync.
            raise ValueError(_READ_ONLY_SQL_ERROR)
        if ch == "-" and nxt == "-":
            newline_idx = sql_query.find("\n", i + 2)
            i = n if newline_idx == -1 else newline_idx + 1
            out.append(" ")
            continue
        if ch == "/" and nxt == "*":
            i = _skip_block_comment(sql_query, i)
            out.append(" ")
            continue
        if ch in ("'", '"'):
            i = _skip_quoted_segment(sql_query, i, ch)
            out.append(ch + ch)
            continue

        if ch == ";" and first_semicolon_idx is None:
            first_semicolon_idx = i
        out.append(ch)
        i += 1

    return "".join(out), first_semicolon_idx


def _validate_read_only_sql(sql_query: str) -> str:
    """Ensure a SQL query is a single read-only SELECT or WITH statement and strip a trailing semicolon."""
    if not isinstance(sql_query, str):
        raise ValueError(_READ_ONLY_SQL_ERROR)

    stripped = sql_query.strip()
    if not stripped:
        raise ValueError(_READ_ONLY_SQL_ERROR)

    inspected, first_semicolon_idx = _scan_sql_for_validation(stripped)
    if first_semicolon_idx is not None:
        semi_pos = inspected.find(";")
        if inspected[semi_pos + 1:].strip():
            raise ValueError(_READ_ONLY_SQL_ERROR)
        inspected = inspected[:semi_pos]
        cleaned = stripped[:first_semicolon_idx].strip()
    else:
        cleaned = stripped

    inspected_stripped = inspected.strip()
    if not inspected_stripped:
        raise ValueError(_READ_ONLY_SQL_ERROR)

    leading_match = re.match(r"^([A-Za-z_]+)\b", inspected_stripped)
    if not leading_match or leading_match.group(1).upper() not in _ALLOWED_LEADING_KEYWORDS:
        raise ValueError(_READ_ONLY_SQL_ERROR)

    if _FORBIDDEN_SQL_KEYWORD_PATTERN.search(inspected_stripped):
        raise ValueError(_READ_ONLY_SQL_ERROR)

    return cleaned


def _enforce_dialect_read_only(conn: Any, dialect_name: Optional[str]) -> None:
    """Apply connection/transaction read-only guards supported by the SQLAlchemy dialect."""
    if dialect_name == "postgresql":
        conn.execute(text("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY"))
        conn.execute(text("SET TRANSACTION READ ONLY"))
    elif dialect_name in ("mysql", "mariadb", "oracle"):
        conn.execute(text("SET TRANSACTION READ ONLY"))
    elif dialect_name == "sqlite":
        conn.execute(text("PRAGMA query_only = ON"))


def _execute_read_only_query(
    engine: Any,
    safe_query: str,
    max_rows: Optional[int],
) -> Tuple[List[str], List[Any]]:
    """Execute a validated read-only SQL query without committing and roll back on exit."""
    dialect_name = getattr(getattr(engine, "dialect", None), "name", None)
    with engine.connect() as conn:
        try:
            _enforce_dialect_read_only(conn, dialect_name)
            result = conn.execute(text(safe_query))
            headers = list(result.keys())
            rows = result.fetchmany(max_rows) if max_rows is not None else result.fetchall()
            return headers, rows
        finally:
            try:
                conn.rollback()
            except Exception:
                pass


def _resolve_connection_target(
    db: Session,
    connection_id: Optional[uuid.UUID],
    fallback_url: Optional[str],
    fallback_name: Optional[str] = None,
    missing_url_msg: str = "Kein Connection-String angegeben.",
) -> Tuple[str, Optional[str]]:
    """Resolve a target SQLAlchemy URL and display name from a saved connection or ad-hoc URL."""
    target_url = fallback_url
    conn_title = fallback_name
    if connection_id:
        profile = (
            db.query(DatabaseConnection)
            .filter(DatabaseConnection.id == connection_id)
            .first()
        )
        if not profile:
            raise ValueError("DB-Verbindung nicht gefunden.")
        target_url = profile.connection_url
        conn_title = profile.name
    if not target_url:
        raise ValueError(missing_url_msg)
    return target_url, conn_title


class SqlQueryMixin:
    """Mixin managing external DB profiles, connectivity checks, schema trees, and SQL imports."""

    @classmethod
    def list_db_connections(cls, db: Session) -> List[DatabaseConnectionDTO]:
        """List saved DB connections with credentials masked, seeding a local default if empty."""
        conns = db.query(DatabaseConnection).order_by(DatabaseConnection.name).all()
        if not conns:
            def_conn = DatabaseConnection(
                name="Lokale PostgreSQL (Studio)",
                db_type="postgres",
                connection_url=_resolve_default_tdm_db_url(),
                description="Automatisch konfigurierte lokale Entwicklungs- und Testdatenbank",
            )
            db.add(def_conn)
            db.commit()
            db.refresh(def_conn)
            conns = [def_conn]
        return [cls._to_connection_dto(c) for c in conns]

    @classmethod
    def create_db_connection(
        cls, db: Session, req: CreateDatabaseConnectionRequest
    ) -> DatabaseConnectionDTO:
        """Persist a new database connection profile and return it with masked credentials."""
        clean_name = req.name.strip()
        existing = (
            db.query(DatabaseConnection)
            .filter(DatabaseConnection.name == clean_name)
            .first()
        )
        if existing:
            raise ValueError(f"Eine DB-Verbindung mit dem Namen '{req.name}' existiert bereits.")
        conn = DatabaseConnection(
            name=clean_name,
            db_type=req.db_type or "postgres",
            connection_url=req.connection_url.strip(),
            description=req.description,
        )
        db.add(conn)
        db.commit()
        db.refresh(conn)
        return cls._to_connection_dto(conn)

    @classmethod
    def delete_db_connection(cls, db: Session, connection_id: uuid.UUID) -> bool:
        """Delete a saved database connection profile by ID."""
        conn = (
            db.query(DatabaseConnection)
            .filter(DatabaseConnection.id == connection_id)
            .first()
        )
        if not conn:
            return False
        db.delete(conn)
        db.commit()
        return True

    @classmethod
    def test_db_connection(
        cls,
        connection_url: Optional[str] = None,
        db: Optional[Session] = None,
        connection_id: Optional[uuid.UUID] = None,
    ) -> TestDatabaseConnectionResponse:
        """Test database connectivity using a saved connection_id or an ad-hoc connection URL."""
        target_url = connection_url
        if connection_id is not None:
            conn_profile = (
                db.query(DatabaseConnection)
                .filter(DatabaseConnection.id == connection_id)
                .first()
                if db is not None
                else None
            )
            if not conn_profile:
                return TestDatabaseConnectionResponse(
                    status="ERROR",
                    message="Database connection profile not found.",
                )
            target_url = conn_profile.connection_url

        if not target_url or not target_url.strip():
            return TestDatabaseConnectionResponse(
                status="ERROR",
                message="Missing connection URL or connection_id.",
            )

        start = time.perf_counter()
        engine = None
        try:
            engine = _build_sql_engine(target_url, pool_pre_ping=True)
            with engine.connect() as conn:
                try:
                    conn.execute(text("SELECT 1")).scalar()
                except Exception:
                    conn.execute(text("SELECT 1 FROM DUAL")).scalar()
            latency = round((time.perf_counter() - start) * 1000, 2)
            dialect = engine.dialect.name
            return TestDatabaseConnectionResponse(
                status="CONNECTED",
                message=f"Verbindung erfolgreich ({dialect.upper()})",
                latency_ms=latency,
                server_version=str(dialect),
            )
        except Exception as exc:
            return TestDatabaseConnectionResponse(
                status="ERROR",
                message=f"Verbindungsfehler: {_mask_connection_url(str(exc))}",
                latency_ms=round((time.perf_counter() - start) * 1000, 2),
            )
        finally:
            if engine is not None:
                engine.dispose()

    @classmethod
    def preview_sql_query(
        cls,
        db: Session,
        sql_query: str,
        connection_url: Optional[str] = None,
        connection_id: Optional[uuid.UUID] = None,
        limit: int = 20,
    ) -> PreviewSqlQueryResponse:
        """Execute a bounded read-only SQL query preview against an external database."""
        safe_query = _validate_read_only_sql(sql_query)
        target_url, _ = _resolve_connection_target(db, connection_id, connection_url)

        start = time.perf_counter()
        engine = _build_sql_engine(target_url)
        try:
            headers, rows_raw = _execute_read_only_query(engine, safe_query, limit)
        finally:
            engine.dispose()

        duration = round((time.perf_counter() - start) * 1000, 2)
        rows = [
            {
                header: str(row[idx]) if row[idx] is not None else ""
                for idx, header in enumerate(headers)
            }
            for row in rows_raw
        ]

        return PreviewSqlQueryResponse(
            columns=headers,
            rows=rows,
            total_preview_count=len(rows),
            execution_time_ms=duration,
        )

    @classmethod
    def get_connection_schema(
        cls,
        db: Session,
        connection_url: Optional[str] = None,
        connection_id: Optional[uuid.UUID] = None,
    ) -> Dict[str, Any]:
        """Inspect tables, views, and column metadata for an external database schema tree."""
        target_url, _ = _resolve_connection_target(db, connection_id, connection_url)

        engine = _build_sql_engine(target_url, pool_pre_ping=True)
        try:
            insp = inspect(engine)
            dialect_name = engine.dialect.name
            tables: List[str] = []
            views: List[str] = []
            table_columns: Dict[str, List[Dict[str, Any]]] = {}

            try:
                tables = sorted(insp.get_table_names())
                for table_name in tables:
                    try:
                        pk_info = insp.get_pk_constraint(table_name) or {}
                        pk_cols = set(pk_info.get("constrained_columns", []))
                        cols = insp.get_columns(table_name)
                        table_columns[table_name] = [
                            {
                                "name": col["name"],
                                "type": str(col["type"]),
                                "primary_key": col["name"] in pk_cols,
                                "nullable": bool(col.get("nullable", True)),
                            }
                            for col in cols
                        ]
                    except Exception:
                        table_columns[table_name] = []
            except Exception:
                pass

            try:
                views = sorted(insp.get_view_names())
                for view_name in views:
                    try:
                        cols = insp.get_columns(view_name)
                        table_columns[view_name] = [
                            {
                                "name": col["name"],
                                "type": str(col["type"]),
                                "primary_key": False,
                                "nullable": True,
                            }
                            for col in cols
                        ]
                    except Exception:
                        table_columns[view_name] = []
            except Exception:
                pass
        finally:
            engine.dispose()

        return {
            "tables": tables,
            "views": views,
            "table_columns": table_columns,
            "dialect": dialect_name,
        }

    @classmethod
    def import_sql_query(
        cls,
        db: Session,
        sql_query: str,
        pool_id: Optional[uuid.UUID] = None,
        new_pool_name: Optional[str] = None,
        db_connection_url: Optional[str] = None,
        connection_id: Optional[uuid.UUID] = None,
        connection_name: Optional[str] = None,
        mode: str = "append",
        column_types: Optional[Dict[str, str]] = None,
        max_rows: Optional[int] = 50000,
        record_step: bool = True,
    ) -> Dict[str, Any]:
        """Run a read-only external SQL query, import non-empty values to Master Redis, and persist recipe."""
        safe_query = _validate_read_only_sql(sql_query)
        target_url, conn_title = _resolve_connection_target(
            db,
            connection_id,
            db_connection_url,
            fallback_name=connection_name,
            missing_url_msg="Kein DB Connection String angegeben.",
        )

        if new_pool_name and new_pool_name.strip():
            pool_req = CreateDataPoolRequest(name=new_pool_name.strip(), scope="shared")
            pool = cls.create_pool(db, pool_req)
            pool_id = pool.id
        else:
            if not pool_id:
                raise ValueError("Weder Ziel-Tabelle noch neuer Tabellenname angegeben.")
            pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
            if not pool:
                raise ValueError("Tabelle nicht gefunden.")

        column_types = column_types or {}

        engine = _build_sql_engine(target_url)
        try:
            headers, rows = _execute_read_only_query(
                engine,
                safe_query,
                max_rows if max_rows else None,
            )
        finally:
            engine.dispose()

        columns_data: Dict[str, List[str]] = {h: [] for h in headers}
        for row in rows:
            for idx, header in enumerate(headers):
                val = str(row[idx]).strip() if row[idx] is not None else ""
                if val != "":
                    columns_data[header].append(val)

        r_master, _ = cls.get_redis_clients(db, pool.instance_id)
        imported_stats: Dict[str, Dict[str, Any]] = {}

        for header in headers:
            data_items = columns_data[header]
            col = (
                db.query(DataPoolColumn)
                .filter(
                    DataPoolColumn.pool_id == pool.id,
                    DataPoolColumn.column_name == header,
                )
                .first()
            )
            if not col:
                dtype = column_types.get(header)
                if not dtype:
                    is_unique = any(hint in header.lower() for hint in _UNIQUE_COLUMN_HINTS)
                    dtype = "unique" if is_unique else "reusable"
                col = DataPoolColumn(
                    pool_id=pool.id,
                    column_name=header,
                    data_type=dtype,
                    total_items=0,
                )
                db.add(col)
                db.flush()

            key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
            if mode == "drop":
                r_master.delete(key)
                col.total_items = 0

            if data_items:
                pipe = r_master.pipeline()
                batch_size = 5000
                for start in range(0, len(data_items), batch_size):
                    pipe.rpush(key, *data_items[start:start + batch_size])
                pipe.execute()

            col.total_items = r_master.llen(key)
            imported_stats[header] = {
                "added": len(data_items),
                "total": col.total_items,
                "type": col.data_type,
            }

        # Persist SQL query and connection reference in pool metadata without plaintext secrets.
        meta = dict(pool.metadata_json or {})
        if connection_id:
            meta.pop("connection_url", None)
        elif isinstance(meta.get("connection_url"), str):
            meta["connection_url"] = _mask_connection_url(meta["connection_url"])
        now_iso = datetime.now(timezone.utc).isoformat()
        meta.update({
            "source_type": "sql",
            "sql_query": safe_query,
            "connection_name": conn_title or "Benutzerdefiniert",
            "connection_id": str(connection_id) if connection_id else None,
            "last_sql_sync": now_iso,
            "last_imported_rows": len(rows),
        })

        if record_step:
            recipe_steps = list(meta.get("recipe_steps") or [])
            recipe_steps.append({
                "id": f"step_sql_{uuid.uuid4().hex[:8]}",
                "type": "sql_query",
                "title": f"SQL: {conn_title or 'Datenbank'} ({len(rows)} Zeilen)",
                "description": safe_query[:100],
                "timestamp": now_iso,
                "params": {
                    "connection_id": str(connection_id) if connection_id else None,
                    "connection_name": conn_title or "Benutzerdefiniert",
                    "sql_query": safe_query,
                    "mode": mode,
                    "max_rows": max_rows,
                    "headers": headers,
                    "rows_count": len(rows),
                },
            })
            meta["recipe_steps"] = cls._dedup_recipe_steps(recipe_steps)

        pool.metadata_json = meta
        pool.updated_at = datetime.now(timezone.utc)
        db.commit()

        return {
            "status": "ok",
            "pool_id": str(pool.id),
            "pool_name": pool.name,
            "imported_columns": headers,
            "total_rows": len(rows),
            "stats": imported_stats,
        }
