import hmac
import os
import re
import uuid
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, Header, HTTPException, status, Query
from sqlalchemy.orm import Session

from src.backend.api.auth_router import get_current_user
from src.backend.db.connection import get_db
from src.backend.db.models import DataPool
from src.backend.services.testdata_service import TestdataService, _mask_connection_url
from src.backend.models.testdata_dto import (
    RedisInstanceDTO,
    CreateRedisInstanceRequest,
    DataPoolDTO,
    CreateDataPoolRequest,
    UpdateDataPoolRequest,
    CreateColumnRequest,
    UpdateColumnRequest,
    ImportCsvRequest,
    ImportSqlQueryRequest,
    ReplicatePoolRequest,
    ReplicatePoolResponse,
    FeedBatchRequest,
    FeedBatchResponse,
    GridDataResponse,
    InsertValueRequest,
    InsertAdjacentColumnRequest,
    RenameColumnRequest,
    DatabaseConnectionDTO,
    CreateDatabaseConnectionRequest,
    TestDatabaseConnectionRequest,
    TestDatabaseConnectionResponse,
    PreviewSqlQueryRequest,
    PreviewSqlQueryResponse,
    LuaScriptFunctionDTO,
    CreateLuaScriptRequest,
    UpdateLuaScriptRequest,
    TestLuaScriptRequest,
    TestLuaScriptResponse,
    UpdateColumnGeneratorRequest,
    RegisterDateFormatRequest,
    DateFormatDTO
)

def _extract_feed_token(
    x_tdm_token: Optional[str],
    authorization: Optional[str],
) -> str:
    """Return candidate TDM feed token from X-TDM-Token or Bearer Authorization header."""
    if x_tdm_token and x_tdm_token.strip():
        return x_tdm_token.strip()
    if authorization:
        scheme, _, token = authorization.strip().partition(" ")
        if scheme.lower() == "bearer" and token.strip():
            return token.strip()
    return ""


def _verify_tdm_feed_access(
    x_tdm_token: Optional[str] = Header(default=None, alias="X-TDM-Token"),
    authorization: Optional[str] = Header(default=None),
) -> None:
    """Enforce optional LUP_TDM_FEED_TOKEN protection on runtime k6/JMeter feed endpoints."""
    expected = (os.getenv("LUP_TDM_FEED_TOKEN") or "").strip()
    if not expected:
        return
    candidate = _extract_feed_token(x_tdm_token, authorization)
    if not candidate or not hmac.compare_digest(
        candidate.encode("utf-8"),
        expected.encode("utf-8"),
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing TDM feed token.",
            headers={"WWW-Authenticate": "Bearer"},
        )


router = APIRouter(prefix="/api/v1/tdm", tags=["Test Data Management"])
studio_router = APIRouter(dependencies=[Depends(get_current_user)])
feed_router = APIRouter(dependencies=[Depends(_verify_tdm_feed_access)])


# ==========================================
# 1. INSTANZEN
# ==========================================

@studio_router.get("/instances", response_model=List[RedisInstanceDTO])
def list_instances(db: Session = Depends(get_db)):
    return TestdataService.list_instances(db)


@studio_router.post("/instances", response_model=RedisInstanceDTO)
def create_instance(req: CreateRedisInstanceRequest, db: Session = Depends(get_db)):
    try:
        inst = TestdataService.create_instance(
            db,
            name=req.name,
            master_url=req.master_url,
            prod_url=req.prod_url,
            docker_prod_url=req.docker_prod_url,
            is_default=req.is_default or False
        )
        return RedisInstanceDTO.model_validate(inst)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


# ==========================================
# 2. POOLS / TABELLEN
# ==========================================

@studio_router.get("/pools", response_model=List[DataPoolDTO])
def list_pools(project_id: Optional[uuid.UUID] = Query(None), db: Session = Depends(get_db)):
    return TestdataService.list_pools(db, project_id=project_id)


@studio_router.get("/pools/{pool_id}", response_model=DataPoolDTO)
def get_pool(pool_id: uuid.UUID, db: Session = Depends(get_db)):
    try:
        return TestdataService.get_pool(db, pool_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@studio_router.post("/pools", response_model=DataPoolDTO)
def create_pool(req: CreateDataPoolRequest, db: Session = Depends(get_db)):
    try:
        pool = TestdataService.create_pool(db, req)
        return TestdataService.get_pool(db, pool.id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@studio_router.get("/pools/{pool_id}/grid", response_model=GridDataResponse)
def get_grid_data(
    pool_id: uuid.UUID,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db)
):
    """Liefert die tabellarischen Daten im kompakten Data Grid Format mit Paging."""
    try:
        return TestdataService.get_grid_data(db, pool_id, page=page, page_size=page_size)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@studio_router.put("/pools/{pool_id}", response_model=DataPoolDTO)
def update_pool(pool_id: uuid.UUID, req: UpdateDataPoolRequest, db: Session = Depends(get_db)):
    try:
        return TestdataService.update_pool(db, pool_id, req)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@studio_router.delete("/pools/{pool_id}")
def delete_pool(
    pool_id: uuid.UUID,
    permanent: bool = Query(False),
    db: Session = Depends(get_db)
):
    success = TestdataService.delete_pool(db, pool_id, permanent=permanent)
    if not success:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pool nicht gefunden.")
    return {"status": "ok", "message": "Pool gelöscht (Bauplan archiviert)." if not permanent else "Pool endgültig gelöscht."}


# ==========================================
# 2.1 REZEPTE & HISTORIE (REBUILD)
# ==========================================

@studio_router.get("/recipes", response_model=List[DataPoolDTO])
def list_recipes(project_id: Optional[uuid.UUID] = Query(None), db: Session = Depends(get_db)):
    """Liefert alle archivierten / gelöschten Tabellen-Rezepte für Historie und Rebuild."""
    return TestdataService.list_recipes(db, project_id=project_id)


@studio_router.post("/pools/{pool_id}/rebuild")
def rebuild_pool(pool_id: uuid.UUID, db: Session = Depends(get_db)):
    """Baut eine gelöschte oder bestehende Tabelle anhand ihres Bauplans sequentiell in Redis wieder auf."""
    try:
        return TestdataService.rebuild_pool(db, pool_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=_mask_connection_url(str(e)))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=_mask_connection_url(str(e)))


@studio_router.post("/pools/{pool_id}/steps/{step_id}/run")
def run_recipe_step(pool_id: uuid.UUID, step_id: str, db: Session = Depends(get_db)):
    """Führt einen einzelnen Rezeptschritt gezielt erneut aus."""
    try:
        return TestdataService.run_recipe_step(db, pool_id, step_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=_mask_connection_url(str(e)))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=_mask_connection_url(str(e)))


@studio_router.delete("/recipes")
def clear_recipe_history(project_id: Optional[uuid.UUID] = Query(None), db: Session = Depends(get_db)):
    """Löscht alle archivierten Rezepte endgültig aus der Datenbank."""
    count = TestdataService.clear_recipe_history(db, project_id=project_id)
    return {"status": "ok", "deleted_count": count}


@studio_router.delete("/recipes/{pool_id}")
def delete_recipe_permanent(pool_id: uuid.UUID, db: Session = Depends(get_db)):
    """Löscht einen einzelnen archivierten Bauplan endgültig."""
    success = TestdataService.delete_recipe_permanent(db, pool_id)
    if not success:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rezept nicht gefunden.")
    return {"status": "ok"}


# ==========================================
# 3. SPALTEN CRUD & DATEN-ABFRAGE
# ==========================================

@studio_router.post("/pools/{pool_id}/columns")
def add_column(pool_id: uuid.UUID, req: CreateColumnRequest, db: Session = Depends(get_db)):
    try:
        col = TestdataService.add_column(db, pool_id, req)
        return {"status": "ok", "column_name": col.column_name, "data_type": col.data_type}
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@studio_router.put("/pools/{pool_id}/columns/{column_name}/rename")
def rename_column(
    pool_id: uuid.UUID,
    column_name: str,
    req: RenameColumnRequest,
    db: Session = Depends(get_db)
):
    try:
        col = TestdataService.rename_column(db, pool_id, column_name, req.new_column_name)
        return {"status": "ok", "old_name": column_name, "new_name": col.column_name}
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@studio_router.put("/pools/{pool_id}/columns/{column_name}/generator")
def update_column_generator(
    pool_id: uuid.UUID,
    column_name: str,
    req: UpdateColumnGeneratorRequest,
    db: Session = Depends(get_db)
):
    try:
        col = TestdataService.update_column_generator(
            db, pool_id, column_name, req.generator_type or "custom_lua", req.generator_config or {}
        )
        return {"status": "ok", "column_name": col.column_name, "generator_type": col.generator_type}
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@studio_router.delete("/pools/{pool_id}/columns/{column_name}")
def delete_column(pool_id: uuid.UUID, column_name: str, db: Session = Depends(get_db)):
    success = TestdataService.delete_column(db, pool_id, column_name)
    if not success:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Spalte nicht gefunden.")
    return {"status": "ok"}


@studio_router.get("/pools/{pool_id}/columns/{column_name}/data")
def get_column_data(
    pool_id: uuid.UUID,
    column_name: str,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=1000),
    db: Session = Depends(get_db)
):
    try:
        return TestdataService.get_column_data(db, pool_id, column_name, offset=offset, limit=limit)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@studio_router.post("/pools/{pool_id}/columns/{column_name}/value")
def append_column_value(
    pool_id: uuid.UUID,
    column_name: str,
    req: Dict[str, str],
    db: Session = Depends(get_db)
):
    val = req.get("value", "")
    try:
        new_len = TestdataService.append_column_value(db, pool_id, column_name, val)
        return {"status": "ok", "total_items": new_len}
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@studio_router.post("/pools/{pool_id}/columns/{column_name}/insert")
def insert_column_value(
    pool_id: uuid.UUID,
    column_name: str,
    req: InsertValueRequest,
    db: Session = Depends(get_db)
):
    """Fügt einen Wert oben (index=0), unten (index=-1) oder dazwischen ein; untere Werte rücken nach unten."""
    try:
        new_len = TestdataService.insert_column_value(db, pool_id, column_name, req.index, req.value)
        return {"status": "ok", "total_items": new_len}
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@studio_router.put("/pools/{pool_id}/columns/{column_name}/value/{index}")
def update_column_value(
    pool_id: uuid.UUID,
    column_name: str,
    index: int,
    req: Dict[str, str],
    db: Session = Depends(get_db)
):
    val = req.get("value", "")
    try:
        TestdataService.update_column_value(db, pool_id, column_name, index, val)
        return {"status": "ok"}
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@studio_router.delete("/pools/{pool_id}/columns/{column_name}/value/{index}")
def delete_column_value(
    pool_id: uuid.UUID,
    column_name: str,
    index: int,
    db: Session = Depends(get_db)
):
    """Löscht einen Wert an Index; darunterliegende rücken automatisch nach oben."""
    success = TestdataService.delete_column_value(db, pool_id, column_name, index)
    if not success:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Löschen fehlgeschlagen.")
    return {"status": "ok"}


# ==========================================
# 4. IMPORT- & EXPORT-AKTIONEN
# ==========================================

@studio_router.post("/pools/{pool_id}/import/csv")
def import_csv(pool_id: uuid.UUID, req: ImportCsvRequest, db: Session = Depends(get_db)):
    try:
        effective_mode = req.import_mode or req.mode or "append"
        res = TestdataService.import_csv(
            db,
            pool_id=pool_id,
            csv_content=req.csv_content,
            delimiter=req.delimiter,
            mode=effective_mode,
            has_header=req.has_header if req.has_header is not None else True,
            new_pool_name=req.new_pool_name,
            scope=req.scope or "shared",
            target_script_name=req.target_script_name,
            column_types=req.column_types,
            source_file=req.source_file
        )
        return res
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@studio_router.post("/import/csv")
def import_csv_new_pool(req: ImportCsvRequest, db: Session = Depends(get_db)):
    """Direkter Import in eine neu zu erstellende Tabelle."""
    try:
        if not req.new_pool_name:
            raise ValueError("Name der neuen Tabelle erforderlich.")
        effective_mode = req.import_mode or req.mode or "append"
        res = TestdataService.import_csv(
            db,
            pool_id=None,
            csv_content=req.csv_content,
            delimiter=req.delimiter,
            mode=effective_mode,
            has_header=req.has_header if req.has_header is not None else True,
            new_pool_name=req.new_pool_name,
            scope=req.scope or "shared",
            target_script_name=req.target_script_name,
            column_types=req.column_types,
            source_file=req.source_file
        )
        return res
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@studio_router.get("/pools/{pool_id}/export/csv")
def export_pool_csv(pool_id: uuid.UUID, db: Session = Depends(get_db)):
    from fastapi.responses import Response
    try:
        pool = TestdataService.get_pool(db, pool_id)
        csv_data = TestdataService.export_csv(db, pool_id)
        safe_stem = re.sub(r"[^A-Za-z0-9_.-]+", "_", pool.name or "").strip("._") or "pool"
        filename = f"{safe_stem}.csv"
        return Response(
            content=csv_data,
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'}
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@studio_router.get("/backup/full")
def export_full_backup(db: Session = Depends(get_db)):
    """Liefert ein komplettes JSON-Backup aller Testdaten-Tabellen."""
    return TestdataService.export_full_backup(db)


# ==========================================
# 4.1 DB-VERBINDUNGEN & SQL ENGINE
# ==========================================

@studio_router.get("/connections", response_model=List[DatabaseConnectionDTO])
def list_db_connections(db: Session = Depends(get_db)):
    """Liefert alle gespeicherten Datenbank-Verbindungen."""
    return TestdataService.list_db_connections(db)


@studio_router.post("/connections", response_model=DatabaseConnectionDTO)
def create_db_connection(req: CreateDatabaseConnectionRequest, db: Session = Depends(get_db)):
    """Legt eine neue DB-Verbindung (Connect String) an."""
    try:
        return TestdataService.create_db_connection(db, req)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@studio_router.delete("/connections/{connection_id}")
def delete_db_connection(connection_id: uuid.UUID, db: Session = Depends(get_db)):
    """Löscht ein gespeichertes DB-Verbindungsprofil."""
    success = TestdataService.delete_db_connection(db, connection_id)
    if not success:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="DB-Verbindung nicht gefunden.")
    return {"status": "ok", "message": "DB-Verbindung gelöscht."}


@studio_router.post("/connections/test", response_model=TestDatabaseConnectionResponse)
def test_db_connection(req: TestDatabaseConnectionRequest, db: Session = Depends(get_db)):
    """Test a database connection string or saved connection profile."""
    return TestdataService.test_db_connection(
        connection_url=req.connection_url,
        db=db,
        connection_id=req.connection_id,
    )


@studio_router.post("/connections/schema")
def get_connection_schema(req: Dict[str, Any], db: Session = Depends(get_db)):
    """Gibt Tabellen und Views einer DB-Verbindung für den Schema-Baum zurück."""
    conn_url = req.get("connection_url")
    conn_id_raw = req.get("connection_id")
    conn_id = uuid.UUID(conn_id_raw) if conn_id_raw else None
    try:
        return TestdataService.get_connection_schema(db, connection_url=conn_url, connection_id=conn_id)
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=_mask_connection_url(str(e)))



@studio_router.post("/sql/preview", response_model=PreviewSqlQueryResponse)
def preview_sql_query(req: PreviewSqlQueryRequest, db: Session = Depends(get_db)):
    """Führt eine SQL-Vorschau aus (begrenzt auf limit Zeilen) und liefert Spalten und Beispieldaten."""
    try:
        return TestdataService.preview_sql_query(
            db,
            sql_query=req.sql_query,
            connection_url=req.connection_url,
            connection_id=req.connection_id,
            limit=req.limit or 20
        )
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=_mask_connection_url(str(e)))


@studio_router.post("/sql/import")
def import_sql_generalized(req: ImportSqlQueryRequest, db: Session = Depends(get_db)):
    """Importiert Daten aus einer SQL-Abfrage in eine bestehende oder neue Tabelle und sichert die Query in den Metadaten."""
    try:
        return TestdataService.import_sql_query(
            db,
            sql_query=req.sql_query,
            pool_id=req.pool_id,
            new_pool_name=req.new_pool_name,
            db_connection_url=req.db_connection_url,
            connection_id=req.connection_id,
            connection_name=req.connection_name,
            mode=req.mode or "append",
            column_types=req.column_types,
            max_rows=req.max_rows or 50000
        )
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=_mask_connection_url(str(e)))


@studio_router.post("/pools/{pool_id}/import/sql")
def import_sql(pool_id: uuid.UUID, req: ImportSqlQueryRequest, db: Session = Depends(get_db)):
    try:
        res = TestdataService.import_sql_query(
            db,
            pool_id=pool_id,
            db_connection_url=req.db_connection_url,
            connection_id=req.connection_id,
            connection_name=req.connection_name,
            sql_query=req.sql_query,
            mode=req.mode or "append",
            column_types=req.column_types,
            max_rows=req.max_rows or 50000
        )
        return res
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=_mask_connection_url(str(e)))


# ==========================================
# 5. REPLIKATION & PROD-MANAGEMENT
# ==========================================

@studio_router.post("/pools/{pool_id}/replicate-prod", response_model=ReplicatePoolResponse)
def replicate_pool_to_prod(
    pool_id: uuid.UUID,
    req: Optional[ReplicatePoolRequest] = None,
    db: Session = Depends(get_db)
):
    purge = req.purge_prod_first if req else True
    try:
        return TestdataService.replicate_pool_to_prod(db, pool_id=pool_id, purge_prod_first=purge)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@studio_router.post("/pools/{pool_id}/purge-prod")
def purge_prod_pool(pool_id: uuid.UUID, db: Session = Depends(get_db)):
    try:
        success = TestdataService.purge_prod_pool(db, pool_id)
        return {"status": "ok" if success else "error"}
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


# ==========================================
# 6. CENTRAL FEED API (FÜR k6 AGENTEN & STUDIO TEST)
# ==========================================

@feed_router.post("/feed/{pool_name}/batch", response_model=FeedBatchResponse)
def feed_batch(
    pool_name: str,
    req: FeedBatchRequest,
    db: Session = Depends(get_db)
):
    """
    High-Performance Batch-Feed für Lasttest-VUs (k6).
    Holt z. B. 10 bis 50 Zeilen atomar.
    Unique Spalten werden per LPOP konsumiert.
    Falls Unique-Pool leer: Liefert exhausted=True (k6 bricht Testlauf ab).
    """
    try:
        count = max(1, min(req.count or 10, 500))
        res = TestdataService.fetch_logical_rows(
            db,
            pool_name=pool_name,
            requested_columns=req.columns,
            count=count
        )
        return res
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@studio_router.post("/pools/{pool_id}/feed", response_model=FeedBatchResponse)
def pool_test_feed(
    pool_id: uuid.UUID,
    req: Dict[str, Any],
    db: Session = Depends(get_db)
):
    """
    Test-Feed für das Frontend (Studio Test) und k6.
    Unterstützt sowohl columns als auch requested_columns.
    """
    pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
    if not pool:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pool nicht gefunden")

    cols = req.get("requested_columns") or req.get("columns") or [c.column_name for c in pool.columns]
    count = max(1, min(int(req.get("count", 1)), 500))
    try:
        return TestdataService.fetch_logical_rows(db, pool_name=pool.name, requested_columns=cols, count=count)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))



@feed_router.get("/feed/{pool_name}/row")
def feed_single_row(
    pool_name: str,
    cols: str = Query(..., description="Kommagetrennte Liste von Spaltennamen"),
    db: Session = Depends(get_db)
):
    """Holt eine einzelne logische Zeile (z. B. für interaktiven Studio-Test)."""
    columns = [c.strip() for c in cols.split(",") if c.strip()]
    if not columns:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Mindestens eine Spalte erforderlich.")
    try:
        res = TestdataService.fetch_logical_rows(db, pool_name=pool_name, requested_columns=columns, count=1)
        if res.exhausted and not res.rows:
            raise HTTPException(
                status_code=status.HTTP_410_GONE,
                detail=f"Testdaten-Pool erschöpft! Spalte '{res.exhausted_column}' hat keine weiteren Werte."
            )
        return res.rows[0] if res.rows else {}
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@studio_router.post("/pools/{pool_id}/columns/{column_name}/next")
def get_next_virtual_value(
    pool_id: uuid.UUID,
    column_name: str,
    db: Session = Depends(get_db)
):
    """Führt den virtuellen Generator live aus und liefert den nächsten Wert zurück."""
    try:
        return TestdataService.get_next_virtual_value(db, pool_id, column_name)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


# ==========================================
# 7. LUA SCRIPT BIBLIOTHEK
# ==========================================

@studio_router.get("/lua-scripts", response_model=List[LuaScriptFunctionDTO])
def list_lua_scripts(
    category: Optional[str] = Query(None, description="Filter nach Kategorie"),
    db: Session = Depends(get_db)
):
    """Gibt alle verfügbaren Lua-Skripte für virtuelle Spalten zurück."""
    return TestdataService.list_lua_scripts(db, category=category)


@studio_router.get("/lua-scripts/{script_id}", response_model=LuaScriptFunctionDTO)
def get_lua_script(script_id: uuid.UUID, db: Session = Depends(get_db)):
    """Gibt Details zu einem spezifischen Lua-Skript zurück."""
    try:
        return TestdataService.get_lua_script(db, script_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@studio_router.post("/lua-scripts", response_model=LuaScriptFunctionDTO, status_code=status.HTTP_201_CREATED)
def create_lua_script(req: CreateLuaScriptRequest, db: Session = Depends(get_db)):
    """Erstellt eine neue Lua-Funktion in der Bibliothek."""
    try:
        return TestdataService.create_lua_script(db, req)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@studio_router.put("/lua-scripts/{script_id}", response_model=LuaScriptFunctionDTO)
def update_lua_script(script_id: uuid.UUID, req: UpdateLuaScriptRequest, db: Session = Depends(get_db)):
    """Aktualisiert ein bestehendes Lua-Skript."""
    try:
        return TestdataService.update_lua_script(db, script_id, req)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@studio_router.delete("/lua-scripts/{script_id}")
def delete_lua_script(script_id: uuid.UUID, db: Session = Depends(get_db)):
    """Löscht ein benutzerdefiniertes Lua-Skript."""
    try:
        TestdataService.delete_lua_script(db, script_id)
        return {"status": "success", "message": "Lua-Skript erfolgreich gelöscht."}
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@studio_router.post("/lua-scripts/test", response_model=TestLuaScriptResponse)
def test_lua_script(req: TestLuaScriptRequest, db: Session = Depends(get_db)):
    """Testet die Ausführung eines Lua-Skripts interaktiv direkt auf dem Redis Master."""
    return TestdataService.test_lua_script(db, req)


@studio_router.get("/date-formats", response_model=List[DateFormatDTO])
def list_date_formats(db: Session = Depends(get_db)):
    """Listet die im Master-Redis hinterlegten, nicht-standardisierten Datumsformate."""
    return TestdataService.list_registered_date_formats(db)


@studio_router.post("/date-formats/register", response_model=DateFormatDTO, status_code=status.HTTP_201_CREATED)
def register_date_format(req: RegisterDateFormatRequest, db: Session = Depends(get_db)):
    """Hängt ein im Wizard verwendetes eigenes Datumsformat an den Master-Redis (Work-Excerpt) an."""
    try:
        return TestdataService.register_date_format(db, req)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


router.include_router(studio_router)
router.include_router(feed_router)


