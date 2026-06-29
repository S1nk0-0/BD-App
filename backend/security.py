"""SQL validation: whitelist statement types, block stacking, force LIMIT."""
import re
import sqlparse

ALLOWED_STARTERS = {"SELECT", "WITH", "EXPLAIN", "SHOW"}
EXPLAIN_ALLOWED_STARTERS = {"SELECT", "WITH"}
DEFAULT_MAX_ROWS = 1000


class SQLValidationError(ValueError):
    """Raised when the user's SQL fails the security whitelist."""


def _split_statements(sql: str) -> list[str]:
    """Strip comments first (to block ;-- tricks), then split into statements."""
    cleaned = sqlparse.format(sql, strip_comments=True).strip()
    return [
        s.strip().rstrip(";").strip()
        for s in sqlparse.split(cleaned)
        if s.strip() and s.strip() != ";"
    ]


def validate_sql(sql: str, *, for_explain: bool = False) -> str:
    """Validate and return the cleaned, single-statement SQL (no trailing ;)."""
    if not sql or not sql.strip():
        raise SQLValidationError("La consulta está vacía.")

    statements = _split_statements(sql)
    if not statements:
        raise SQLValidationError("La consulta está vacía.")
    if len(statements) > 1:
        raise SQLValidationError(
            "Solo se permite una sentencia por request (anti query-stacking)."
        )

    stmt = statements[0]
    parsed = sqlparse.parse(stmt)
    if not parsed:
        raise SQLValidationError("No se pudo interpretar la consulta.")
    first = parsed[0].token_first(skip_cm=True, skip_ws=True)
    if first is None:
        raise SQLValidationError("No se pudo interpretar la consulta.")

    keyword = first.normalized.upper()
    allowed = EXPLAIN_ALLOWED_STARTERS if for_explain else ALLOWED_STARTERS
    if keyword not in allowed:
        raise SQLValidationError(
            f"Solo se permiten sentencias: {', '.join(sorted(allowed))}."
        )
    return stmt


_LIMIT_RE = re.compile(r"\blimit\b", re.IGNORECASE)


def ensure_limit(sql: str, max_rows: int = DEFAULT_MAX_ROWS) -> tuple[str, bool]:
    """Wrap SELECT/WITH without LIMIT into a bounded subquery.

    Returns (final_sql, was_wrapped).
    EXPLAIN and SHOW are never wrapped.
    """
    first_word = sql.lstrip().split(None, 1)[0].upper()
    if first_word in {"EXPLAIN", "SHOW"}:
        return sql, False
    if _LIMIT_RE.search(sql):
        return sql, False
    wrapped = f"SELECT * FROM (\n{sql}\n) AS sub LIMIT {max_rows}"
    return wrapped, True


def build_explain(sql: str) -> str:
    """Prepend EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)."""
    return f"EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)\n{sql}"
