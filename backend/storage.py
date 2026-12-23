"""Read-only Gold access. A configured but unavailable database never masquerades as live data."""
import os
import logging

logger = logging.getLogger("planning.storage")
from datetime import date
from .model import load_snapshot, validate_snapshot, Scenario, simulate

STATIC = load_snapshot()


class DatabaseUnavailable(Exception):
    pass


def database_enabled():
    return bool(os.environ.get("PLANNING_DATABASE_URL"))


def query(sql, parameters=()):
    try:
        import psycopg
        with psycopg.connect(os.environ["PLANNING_DATABASE_URL"], connect_timeout=8) as conn:
            with conn.cursor() as cur:
                cur.execute("SET TRANSACTION READ ONLY")
                cur.execute("SET LOCAL statement_timeout = '10s'")
                cur.execute(sql, parameters)
                return cur.fetchall()
    except Exception as exc:
        # Never expose connection strings or underlying driver messages to clients.
        logger.warning("Gold query failed: %s SQLSTATE=%s", type(exc).__name__, getattr(exc,"sqlstate",None))
        raise DatabaseUnavailable("Banco de dados indisponível") from exc


def snapshot(day: date | None = None):
    if not database_enabled():
        return STATIC if day is None or day.isoformat() == STATIC["scenario_date"] else None
    if day is None:
        rows = query("SELECT snapshot FROM planning_gold.snapshots ORDER BY scenario_date DESC LIMIT 1")
    else:
        rows = query("SELECT snapshot FROM planning_gold.snapshots WHERE scenario_date=%s", (day,))
    return validate_snapshot(rows[0][0]) if rows else None


def history():
    if not database_enabled():
        r = simulate(STATIC, Scenario(growth=0, efficiency=STATIC["efficiency"],
                                      people=[s["people"] for s in STATIC["stages"]]))
        return [dict(scenario_date=STATIC["scenario_date"], generated_at=STATIC["generated_at"],
                     demand=r["total"], capacity=r["capacity"]*8, shipped=r["shipped"],
                     backlog=r["backlog"], coverage=r["coverage"], source="synthetic")]
    rows = query("SELECT scenario_date, generated_at, demand, capacity, shipped, backlog, coverage, source "
                 "FROM planning_gold.daily_history ORDER BY scenario_date DESC LIMIT 90")
    fields = ("scenario_date", "generated_at", "demand", "capacity", "shipped", "backlog", "coverage", "source")
    return [dict(zip(fields, row)) for row in rows]
