"""FastAPI entrypoint for the SQL playground."""
import datetime
import decimal
import os
import time
import uuid
from contextlib import asynccontextmanager
from typing import Any

import asyncpg
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from security import (
    SQLValidationError,
    build_explain,
    ensure_limit,
    validate_sql,
)

DATABASE_URL = os.environ.get("DATABASE_URL")
ALLOWED_ORIGIN = os.environ.get("ALLOWED_ORIGIN", "http://localhost:5173")
STATEMENT_TIMEOUT = os.environ.get("STATEMENT_TIMEOUT", "5s")
MAX_ROWS = int(os.environ.get("MAX_ROWS", "1000"))
RATE_LIMIT = os.environ.get("RATE_LIMIT", "30/minute")

if not DATABASE_URL:
    raise RuntimeError("DATABASE_URL no está definido.")

limiter = Limiter(key_func=get_remote_address)


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.pool = await asyncpg.create_pool(
        dsn=DATABASE_URL,
        min_size=1,
        max_size=5,
        command_timeout=15,
        ssl="require" if "neon.tech" in DATABASE_URL else None,
    )
    try:
        yield
    finally:
        await app.state.pool.close()


app = FastAPI(title="SQL Playground API", version="1.0.0", lifespan=lifespan)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# CORS abierto para la demo local expuesta con cloudflared.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class QueryIn(BaseModel):
    sql: str = Field(..., min_length=1, max_length=10_000)


class QueryOut(BaseModel):
    columns: list[str]
    rows: list[list[Any]]
    row_count: int
    elapsed_ms: float
    truncated: bool


class ExplainOut(BaseModel):
    plan: str
    elapsed_ms: float


def _jsonify(value: Any) -> Any:
    """Coerce asyncpg values to JSON-safe primitives."""
    if value is None:
        return None
    if isinstance(value, (datetime.datetime, datetime.date, datetime.time)):
        return value.isoformat()
    if isinstance(value, datetime.timedelta):
        return str(value)
    if isinstance(value, decimal.Decimal):
        return str(value)
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, (bytes, bytearray, memoryview)):
        return bytes(value).hex()
    if isinstance(value, (list, tuple)):
        return [_jsonify(v) for v in value]
    if isinstance(value, dict):
        return {k: _jsonify(v) for k, v in value.items()}
    return value


async def _exec_readonly(pool: asyncpg.Pool, sql: str) -> list[asyncpg.Record]:
    """Run SQL inside a transaction with a per-request statement_timeout."""
    async with pool.acquire() as conn:
        async with conn.transaction(readonly=True):
            await conn.execute(f"SET LOCAL statement_timeout = '{STATEMENT_TIMEOUT}'")
            return await conn.fetch(sql)


def _pg_error_message(exc: asyncpg.PostgresError) -> str:
    raw = getattr(exc, "message", None) or str(exc)
    if isinstance(exc, asyncpg.QueryCanceledError):
        return f"La consulta excedió el límite de {STATEMENT_TIMEOUT} y fue cancelada."
    return f"Error de PostgreSQL: {raw}"


@app.get("/api/health")
async def health():
    return {"ok": True}


@app.post("/api/query", response_model=QueryOut)
@limiter.limit(RATE_LIMIT)
async def run_query(request: Request, payload: QueryIn):
    try:
        cleaned = validate_sql(payload.sql)
    except SQLValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    final_sql, was_wrapped = ensure_limit(cleaned, MAX_ROWS)

    t0 = time.perf_counter()
    try:
        records = await _exec_readonly(request.app.state.pool, final_sql)
    except asyncpg.PostgresError as exc:
        raise HTTPException(status_code=400, detail=_pg_error_message(exc))
    elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)

    columns = list(records[0].keys()) if records else []
    rows = [[_jsonify(v) for v in r.values()] for r in records]

    return QueryOut(
        columns=columns,
        rows=rows,
        row_count=len(rows),
        elapsed_ms=elapsed_ms,
        truncated=was_wrapped and len(rows) >= MAX_ROWS,
    )


@app.post("/api/explain", response_model=ExplainOut)
@limiter.limit(RATE_LIMIT)
async def run_explain(request: Request, payload: QueryIn):
    try:
        cleaned = validate_sql(payload.sql, for_explain=True)
    except SQLValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    explain_sql = build_explain(cleaned)

    t0 = time.perf_counter()
    try:
        records = await _exec_readonly(request.app.state.pool, explain_sql)
    except asyncpg.PostgresError as exc:
        raise HTTPException(status_code=400, detail=_pg_error_message(exc))
    elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)

    plan = "\n".join(r[0] for r in records)
    return ExplainOut(plan=plan, elapsed_ms=elapsed_ms)


# Servir el build de Vite. Va al final, después de todas las rutas /api/*,
# para no capturar esas rutas. html=True habilita SPA fallback a index.html.
app.mount("/", StaticFiles(directory="../frontend/dist", html=True), name="static")
