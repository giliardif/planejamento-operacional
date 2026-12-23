"""Bounded manual trigger for this synthetic portfolio dataset only."""
import os
from datetime import datetime
from zoneinfo import ZoneInfo
from fastapi import HTTPException
from .storage import DatabaseUnavailable


def enabled():
    return os.getenv("PLANNING_MANUAL_PIPELINE") == "public-synthetic" and bool(os.getenv("PLANNING_ETL_URL"))


def run():
    if not enabled():
        raise HTTPException(503, "Execução manual não configurada neste ambiente")
    day = datetime.now(ZoneInfo("America/Recife")).date()
    invocation = "manual:" + day.isoformat()
    try:
        import psycopg
        with psycopg.connect(os.environ["PLANNING_ETL_URL"], connect_timeout=8) as conn:
            with conn.cursor() as cur:
                cur.execute("SET LOCAL statement_timeout = '50s'")
                cur.execute("SELECT pg_try_advisory_xact_lock(71424, 0)")
                if not cur.fetchone()[0]:
                    raise HTTPException(409, "O pipeline já está em execução. Aguarde e atualize os dados.")
                cur.execute("SELECT EXISTS(SELECT 1 FROM planning_control.scheduler_log WHERE invocation_id=%s)", (invocation,))
                already_ran = cur.fetchone()[0]
                count = 0
                if not already_ran:
                    cur.execute("SELECT planning_control.run_daily(%s::date,%s::text)", (day, invocation))
                    count = cur.fetchone()[0]
                if not isinstance(count, int) or not 0 <= count <= 7:
                    raise ValueError("Invalid pipeline result")
        return {"status": "completed", "source": "synthetic", "scenario_date": day.isoformat(),
                "days_inserted": count, "already_ran": already_ran,
                "completed_at": datetime.now(ZoneInfo("America/Recife")).isoformat()}
    except HTTPException:
        raise
    except Exception as exc:
        # No connection strings or database error details in public responses/logs.
        raise DatabaseUnavailable("Pipeline indisponível") from exc
