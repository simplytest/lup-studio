"""Lua generator library CRUD/sandbox execution and Master-Redis date format registry."""

import json
import logging
import time
import uuid
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from src.backend.db.models import LuaScriptFunction
from src.backend.models.testdata_dto import (
    CreateLuaScriptRequest,
    DateFormatDTO,
    LuaScriptFunctionDTO,
    RegisterDateFormatRequest,
    TestLuaScriptRequest,
    TestLuaScriptResponse,
    UpdateLuaScriptRequest,
)

logger = logging.getLogger("luprunner.tdm")

_BUILTIN_LUA_SCRIPTS: List[Dict[str, Any]] = [
    {
        "name": "atomic_counter",
        "display_name": "Atomarer Zähler (Redis INCRBY)",
        "category": "Zähler & Sequenzen",
        "description": "Erzeugt fortlaufende Zahlen atomar und threadsicher direkt in Redis mit konfigurierbarem Präfix und Schrittweite.",
        "sample_params_json": {
            "keys": ["tdm:seq:counter"],
            "argv": ["CUST-", "1"],
        },
        "script_code": """-- Atomarer Zähler mit konfigurierbarem Präfix und Schrittweite
-- KEYS[1]: Redis Key für den Zähler (z.B. tdm:seq:user_id)
-- ARGV[1]: Präfix (z.B. "USR-")
-- ARGV[2]: Schrittweite (z.B. 1)

local key = KEYS[1]
if not key or key == "" then
    key = "tdm:lua:default_counter"
end

local prefix = ARGV[1] or ""
local step = tonumber(ARGV[2] or 1)

local next_val = redis.call("INCRBY", key, step)
return prefix .. tostring(next_val)""",
    },
    {
        "name": "luhn_credit_card",
        "display_name": "Kreditkartennummer (Luhn-Algorithmus)",
        "category": "Generatoren",
        "description": "Generiert valide 16-stellige Kreditkartennummern mit mathematisch korrekter Prüfziffer (Luhn-Algorithmus).",
        "sample_params_json": {
            "keys": [],
            "argv": ["4532"],
        },
        "script_code": """-- Generiert eine gültige 16-stellige Kreditkartennummer mit Luhn-Prüfziffer
-- KEYS: keine benötigt
-- ARGV[1]: Kartentyp oder Präfix (z.B. "4" für Visa, "51" für Mastercard, Standard: "4532")

local pfx = ARGV[1] or "4532"
local len = 16

local time = redis.call("TIME")
local seed = tonumber(time[2])
math.randomseed(seed)

local digits = {}
for i = 1, #pfx do
    table.insert(digits, tonumber(string.sub(pfx, i, i)))
end

while #digits < (len - 1) do
    table.insert(digits, math.random(0, 9))
end

-- Luhn Checksumme berechnen
local sum = 0
local alt = true
for i = #digits, 1, -1 do
    local d = digits[i]
    if alt then
        d = d * 2
        if d > 9 then d = d - 9 end
    end
    sum = sum + d
    alt = not alt
end

local check_digit = (10 - (sum % 10)) % 10
table.insert(digits, check_digit)

local res = ""
for i = 1, #digits do
    res = res .. tostring(digits[i])
end
return res""",
    },
    {
        "name": "german_iban",
        "display_name": "Synthetische IBAN (Deutschland MOD 97)",
        "category": "Generatoren",
        "description": "Erzeugt eine gültige deutsche IBAN mit realistischer Bankleitzahl und berechneter MOD 97-10 Prüfziffer.",
        "sample_params_json": {
            "keys": [],
            "argv": ["37050198"],
        },
        "script_code": """-- Generiert eine synthetische deutsche IBAN mit gültiger Prüfziffer (MOD 97)
-- KEYS: keine
-- ARGV[1]: Bankleitzahl (BLZ, 8-stellig, Standard: 37050198)

local blz = ARGV[1] or "37050198"
local time = redis.call("TIME")
math.randomseed(tonumber(time[2]))

-- 10-stellige Kontonummer generieren
local knt = ""
for i = 1, 10 do
    knt = knt .. tostring(math.random(0, 9))
end

-- Prüfzifferberechnung für DE: Länderkennung DE = 1314, gefolgt von 00
local num_str = blz .. knt .. "131400"

local remainder = 0
for i = 1, #num_str do
    local digit = tonumber(string.sub(num_str, i, i))
    remainder = (remainder * 10 + digit) % 97
end

local check = 98 - remainder
local check_str = string.format("%02d", check)

return "DE" .. check_str .. blz .. knt""",
    },
    {
        "name": "token_hasher",
        "display_name": "Sitzungs-Token & Hash (SHA1)",
        "category": "Sicherheit & Hashing",
        "description": "Generiert hochgradig eindeutige Tokens oder Session-IDs aus Redis-Zeitstempel und Entitäts-Schlüssel.",
        "sample_params_json": {
            "keys": ["user_session"],
            "argv": ["tok_"],
        },
        "script_code": """-- Generiert einen sicheren Test-Token / Hash aus Timestamp und Key
-- KEYS[1]: Optionaler Identifier oder Session Key
-- ARGV[1]: Präfix (z.B. "jwt_" oder "tok_")

local id = KEYS[1] or "sess"
local pfx = ARGV[1] or "tok_"
local time = redis.call("TIME")
local seed = tostring(time[1]) .. "_" .. tostring(time[2]) .. "_" .. tostring(math.random(1000, 9999))
local sha = redis.sha1hex(seed .. id)

return pfx .. string.sub(sha, 1, 24)""",
    },
    {
        "name": "weighted_picker",
        "display_name": "Zufallsauswahl aus Werteliste",
        "category": "Transformationen",
        "description": "Wählt bei jedem Aufruf dynamisch ein Element aus einer Komma-separierten Liste aus.",
        "sample_params_json": {
            "keys": [],
            "argv": ["STANDARD,PREMIUM,VIP,ENTERPRISE"],
        },
        "script_code": """-- Wählt einen Wert basierend auf konfigurierbaren Elementen
-- ARGV[1]: Komma-separierte Liste (z.B. "STANDARD,PREMIUM,VIP")

local items_str = ARGV[1] or "STANDARD,PREMIUM,VIP"
local items = {}
for item in string.gmatch(items_str, "([^,]+)") do
    table.insert(items, item)
end

if #items == 0 then return "NONE" end

local time = redis.call("TIME")
math.randomseed(tonumber(time[2]))
local idx = math.random(1, #items)

return items[idx]""",
    },
]


def _to_lua_dto(script: LuaScriptFunction) -> LuaScriptFunctionDTO:
    """Serialize a LuaScriptFunction ORM entity into a LuaScriptFunctionDTO."""
    return LuaScriptFunctionDTO(
        id=script.id,
        name=script.name,
        display_name=script.display_name,
        description=script.description,
        category=script.category,
        script_code=script.script_code,
        sample_params=script.sample_params_json or {"keys": [], "argv": []},
        is_builtin=script.is_builtin,
        created_at=script.created_at,
        updated_at=script.updated_at,
    )


def _decode_redis_result(value: Any) -> Any:
    """Recursively decode bytes returned by Redis EVAL into UTF-8 strings."""
    if isinstance(value, bytes):
        return value.decode("utf-8", errors="replace")
    if isinstance(value, list):
        return [_decode_redis_result(item) for item in value]
    if isinstance(value, dict):
        return {_decode_redis_result(k): _decode_redis_result(v) for k, v in value.items()}
    return value


class LuaDateMixin:
    """Mixin managing the Lua script library and custom Master-Redis date formats."""

    @classmethod
    def seed_builtin_lua_scripts(cls, db: Session) -> None:
        """Seed built-in Lua generator scripts into the database if the table is empty."""
        if db.query(LuaScriptFunction).count() > 0:
            return

        for entry in _BUILTIN_LUA_SCRIPTS:
            db.add(
                LuaScriptFunction(
                    name=entry["name"],
                    display_name=entry["display_name"],
                    category=entry["category"],
                    description=entry["description"],
                    sample_params_json=entry["sample_params_json"],
                    script_code=entry["script_code"],
                    is_builtin=True,
                )
            )
        db.commit()

    @classmethod
    def list_lua_scripts(
        cls, db: Session, category: Optional[str] = None
    ) -> List[LuaScriptFunctionDTO]:
        """List registered Lua scripts, optionally filtered by category."""
        cls.seed_builtin_lua_scripts(db)
        query = db.query(LuaScriptFunction)
        if category:
            query = query.filter(LuaScriptFunction.category == category)
        scripts = query.order_by(
            LuaScriptFunction.category.asc(), LuaScriptFunction.display_name.asc()
        ).all()
        return [_to_lua_dto(script) for script in scripts]

    @classmethod
    def get_lua_script(cls, db: Session, script_id: uuid.UUID) -> LuaScriptFunctionDTO:
        """Fetch a single Lua script by UUID."""
        script = db.query(LuaScriptFunction).filter(LuaScriptFunction.id == script_id).first()
        if not script:
            raise ValueError("Lua-Skript nicht gefunden.")
        return _to_lua_dto(script)

    @classmethod
    def create_lua_script(
        cls, db: Session, req: CreateLuaScriptRequest
    ) -> LuaScriptFunctionDTO:
        """Create and persist a custom Lua script in the library."""
        clean_name = req.name.strip().lower().replace(" ", "_")
        existing = (
            db.query(LuaScriptFunction)
            .filter(LuaScriptFunction.name == clean_name)
            .first()
        )
        if existing:
            raise ValueError(f"Ein Skript mit dem Bezeichner '{clean_name}' existiert bereits.")

        script = LuaScriptFunction(
            name=clean_name,
            display_name=req.display_name.strip() or clean_name,
            category=req.category.strip() if req.category else "Generatoren",
            description=req.description,
            script_code=req.script_code,
            sample_params_json=req.sample_params or {"keys": [], "argv": []},
            is_builtin=False,
        )
        db.add(script)
        db.commit()
        db.refresh(script)
        return _to_lua_dto(script)

    @classmethod
    def update_lua_script(
        cls, db: Session, script_id: uuid.UUID, req: UpdateLuaScriptRequest
    ) -> LuaScriptFunctionDTO:
        """Update an existing Lua script while preserving built-in identifiers."""
        script = db.query(LuaScriptFunction).filter(LuaScriptFunction.id == script_id).first()
        if not script:
            raise ValueError("Lua-Skript nicht gefunden.")

        if req.name is not None and not script.is_builtin:
            clean_name = req.name.strip().lower().replace(" ", "_")
            if clean_name != script.name:
                existing = (
                    db.query(LuaScriptFunction)
                    .filter(LuaScriptFunction.name == clean_name)
                    .first()
                )
                if existing:
                    raise ValueError(
                        f"Ein Skript mit dem Bezeichner '{clean_name}' existiert bereits."
                    )
                script.name = clean_name

        if req.display_name is not None:
            script.display_name = req.display_name.strip()
        if req.description is not None:
            script.description = req.description
        if req.category is not None:
            script.category = req.category.strip()
        if req.script_code is not None:
            script.script_code = req.script_code
        if req.sample_params is not None:
            script.sample_params_json = req.sample_params

        db.commit()
        db.refresh(script)
        return _to_lua_dto(script)

    @classmethod
    def delete_lua_script(cls, db: Session, script_id: uuid.UUID) -> bool:
        """Delete a user-defined Lua script; built-in scripts are protected."""
        script = db.query(LuaScriptFunction).filter(LuaScriptFunction.id == script_id).first()
        if not script:
            raise ValueError("Lua-Skript nicht gefunden.")
        if script.is_builtin:
            raise ValueError("Standard-Bibliotheksskripte können nicht gelöscht werden.")

        db.delete(script)
        db.commit()
        return True

    @classmethod
    def test_lua_script(cls, db: Session, req: TestLuaScriptRequest) -> TestLuaScriptResponse:
        """Execute a Lua script interactively on Master Redis and measure execution latency."""
        script_code = req.script_code
        if not script_code and req.script_id:
            script = (
                db.query(LuaScriptFunction)
                .filter(LuaScriptFunction.id == req.script_id)
                .first()
            )
            if script:
                script_code = script.script_code

        if not script_code or not script_code.strip():
            return TestLuaScriptResponse(
                success=False,
                result=None,
                execution_time_ms=0.0,
                error="Kein Lua-Skriptcode übergeben.",
            )

        keys = [str(k) for k in (req.keys or [])]
        argv = [str(a) for a in (req.argv or [])]
        r_master, _ = cls.get_redis_clients(db, req.instance_id)

        start_t = time.perf_counter()
        try:
            res = r_master.eval(script_code, len(keys), *(keys + argv))
            elapsed_ms = round((time.perf_counter() - start_t) * 1000.0, 3)
            return TestLuaScriptResponse(
                success=True,
                result=_decode_redis_result(res),
                execution_time_ms=elapsed_ms,
                error=None,
            )
        except Exception as exc:
            elapsed_ms = round((time.perf_counter() - start_t) * 1000.0, 3)
            return TestLuaScriptResponse(
                success=False,
                result=None,
                execution_time_ms=elapsed_ms,
                error=str(exc),
            )

    @classmethod
    def list_registered_date_formats(
        cls, db: Session, instance_id: Optional[uuid.UUID] = None
    ) -> List[DateFormatDTO]:
        """Return custom non-standard date formats stored in Master Redis."""
        r_master, _ = cls.get_redis_clients(db, instance_id)
        try:
            raw = r_master.hgetall(cls.DATE_FORMAT_KEY)
        except Exception as exc:
            logger.warning(
                "Datumsformate konnten nicht aus dem Master-Redis gelesen werden: %s", exc
            )
            return []

        result: List[DateFormatDTO] = []
        for fmt_id, payload in (raw or {}).items():
            try:
                data = json.loads(payload)
            except (ValueError, TypeError):
                data = {}
            data.setdefault("id", fmt_id)
            result.append(DateFormatDTO(**data))
        return result

    @classmethod
    def register_date_format(
        cls,
        db: Session,
        req: RegisterDateFormatRequest,
        instance_id: Optional[uuid.UUID] = None,
    ) -> DateFormatDTO:
        """Persist a wizard-defined custom date format entry in Master Redis."""
        fmt_id = (req.format_id or "").strip()
        if not fmt_id:
            raise ValueError("Format-Bezeichner fehlt.")
        if not fmt_id.startswith("custom:"):
            raise ValueError(
                "Nur eigene Formate (custom:<strftime>) werden als Work-Excerpt registriert."
            )

        pattern = req.pattern or fmt_id[len("custom:"):]
        entry = {
            "id": fmt_id,
            "pattern": pattern,
            "label": req.label or f"Eigenes Format ({pattern})",
            "sample_value": req.sample_value,
            "source": "wizard",
        }

        r_master, _ = cls.get_redis_clients(db, instance_id)
        try:
            r_master.hset(cls.DATE_FORMAT_KEY, fmt_id, json.dumps(entry))
        except Exception as exc:
            raise ValueError(
                f"Datumsformat konnte nicht im Master-Redis gespeichert werden: {exc}"
            ) from exc
        return DateFormatDTO(**entry)
