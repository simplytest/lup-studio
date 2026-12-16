"""CSV/TSV import, CSV export, and full JSON backup transfer services for TDM."""

import csv
import io
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from src.backend.db.models import DataPool, DataPoolColumn
from src.backend.models.testdata_dto import CreateDataPoolRequest

_UNIQUE_HEADER_HINTS = ("id", "code", "token", "iban", "card", "uuid")


def _detect_delimiter(csv_content: str) -> str:
    """Detect delimiter from the first line of CSV/TSV content."""
    first_line = csv_content.strip().split("\n")[0]
    for candidate in ("\t", ";", "|"):
        if candidate in first_line:
            return candidate
    return ","


class CsvTransferMixin:
    """Mixin handling CSV/TSV imports, CSV exports, and full TDM backups."""

    @classmethod
    def import_csv(
        cls,
        db: Session,
        pool_id: Optional[uuid.UUID],
        csv_content: str,
        delimiter: Optional[str] = None,
        mode: str = "append",
        has_header: bool = True,
        new_pool_name: Optional[str] = None,
        scope: str = "shared",
        target_script_name: Optional[str] = None,
        column_types: Optional[Dict[str, str]] = None,
        source_file: Optional[str] = None,
        record_step: bool = True,
    ) -> Dict[str, Any]:
        """Import CSV/TSV data into an existing or newly created pool in Master Redis."""
        if new_pool_name and new_pool_name.strip():
            pool_req = CreateDataPoolRequest(
                name=new_pool_name.strip(),
                scope=scope or "shared",
                target_script_name=target_script_name,
            )
            pool = cls.create_pool(db, pool_req)
            pool_id = pool.id
        else:
            pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
            if not pool:
                raise ValueError("Ziel-Tabelle nicht gefunden.")

        column_types = column_types or {}
        resolved_delimiter = delimiter or _detect_delimiter(csv_content)

        reader = csv.reader(io.StringIO(csv_content), delimiter=resolved_delimiter)
        try:
            raw_first_row = next(reader)
        except StopIteration:
            raise ValueError("CSV-Inhalt ist leer.")

        if has_header:
            headers = [h.strip().replace('"', "").replace("'", "") for h in raw_first_row]
            headers = [h if h else f"column_{i + 1:03d}" for i, h in enumerate(headers)]
            data_rows = list(reader)
        else:
            headers = [f"column_{i + 1:03d}" for i in range(len(raw_first_row))]
            data_rows = [raw_first_row] + list(reader)

        # Collect non-empty column values (empty strings are never pushed to Redis).
        columns_data: Dict[str, List[str]] = {h: [] for h in headers}
        for row in data_rows:
            for idx, header in enumerate(headers):
                if idx < len(row):
                    val = row[idx].strip()
                    if val != "":
                        columns_data[header].append(val)

        r_master, _ = cls.get_redis_clients(db, pool.instance_id)
        imported_stats: Dict[str, Dict[str, Any]] = {}

        for header in headers:
            items = columns_data[header]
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
                    is_unique = any(hint in header.lower() for hint in _UNIQUE_HEADER_HINTS)
                    dtype = "unique" if is_unique else "reusable"
                col = DataPoolColumn(
                    pool_id=pool.id,
                    column_name=header,
                    data_type=dtype,
                    generator_type="none",
                    generator_config_json={},
                    total_items=0,
                )
                db.add(col)
                db.flush()

            key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
            if mode == "drop":
                r_master.delete(key)
                col.total_items = 0

            if items:
                pipe = r_master.pipeline()
                batch_size = 5000
                for start in range(0, len(items), batch_size):
                    pipe.rpush(key, *items[start:start + batch_size])
                pipe.execute()

            col.total_items = r_master.llen(key)
            imported_stats[header] = {
                "added": len(items),
                "total": col.total_items,
                "type": col.data_type,
            }

        meta = dict(pool.metadata_json or {})
        now_iso = datetime.now(timezone.utc).isoformat()
        if source_file:
            meta["source_type"] = "file"
            meta["source_file"] = source_file
            meta["last_file_sync"] = now_iso
            meta["imported_rows"] = len(data_rows)

        if record_step:
            recipe_steps = list(meta.get("recipe_steps") or [])
            suffix = "..." if len(headers) > 4 else ""
            recipe_steps.append({
                "id": f"step_csv_{uuid.uuid4().hex[:8]}",
                "type": "csv_import",
                "title": f"Datei: {source_file or 'CSV/TSV Import'} ({len(data_rows)} Zeilen)",
                "description": f"{len(headers)} Spalten: {', '.join(headers[:4])}{suffix}",
                "timestamp": now_iso,
                "params": {
                    "source_file": source_file,
                    "delimiter": resolved_delimiter,
                    "has_header": has_header,
                    "headers": headers,
                    "mode": mode,
                    "rows_count": len(data_rows),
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
            "mode": mode,
            "has_header": has_header,
            "delimiter": resolved_delimiter,
            "imported_columns": headers,
            "stats": imported_stats,
        }

    @classmethod
    def export_csv(cls, db: Session, pool_id: uuid.UUID) -> str:
        """Export an entire Master-Redis pool table as a comma-delimited CSV string."""
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            raise ValueError("Pool nicht gefunden.")

        r_master, _ = cls.get_redis_clients(db, pool.instance_id)
        cols = sorted(pool.columns, key=lambda c: c.column_name)
        headers = [c.column_name for c in cols]

        col_data: Dict[str, List[str]] = {}
        max_rows = 0
        for col in cols:
            if col.data_type == "virtual":
                col_data[col.column_name] = [col.generator_type]
            else:
                key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
                items = r_master.lrange(key, 0, -1)
                col_data[col.column_name] = items
                if len(items) > max_rows:
                    max_rows = len(items)

        output = io.StringIO()
        writer = csv.writer(output, delimiter=",")
        writer.writerow(headers)

        for idx in range(max_rows):
            row = [
                col_data[col.column_name][idx]
                if idx < len(col_data[col.column_name])
                else ""
                for col in cols
            ]
            writer.writerow(row)

        return output.getvalue()

    @classmethod
    def export_full_backup(cls, db: Session) -> Dict[str, Any]:
        """Export a complete JSON backup of all pools, columns, and Master Redis values."""
        pools = db.query(DataPool).all()
        backup: Dict[str, Any] = {
            "exported_at": datetime.now(timezone.utc).isoformat(),
            "pools": [],
        }

        for pool in pools:
            r_master, _ = cls.get_redis_clients(db, pool.instance_id)
            pool_dict: Dict[str, Any] = {
                "name": pool.name,
                "scope": pool.scope,
                "target_script_name": pool.target_script_name,
                "description": pool.description,
                "columns": [],
            }
            for col in pool.columns:
                col_dict: Dict[str, Any] = {
                    "column_name": col.column_name,
                    "data_type": col.data_type,
                    "generator_type": col.generator_type,
                    "generator_config": col.generator_config_json or {},
                    "values": [],
                }
                if col.data_type != "virtual":
                    key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
                    col_dict["values"] = r_master.lrange(key, 0, -1)
                pool_dict["columns"].append(col_dict)
            backup["pools"].append(pool_dict)

        return backup
