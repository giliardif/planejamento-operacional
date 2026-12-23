CREATE TABLE IF NOT EXISTS planning_control.scheduler_log (
  invocation_id text PRIMARY KEY,
  scheduled_date date NOT NULL,
  completed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  days_inserted integer NOT NULL CHECK(days_inserted BETWEEN 0 AND 7)
);
-- migrate:next
CREATE OR REPLACE FUNCTION planning_control.run_daily(p_date date, p_invocation text)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE
  v_date date; v_count integer:=0; v_prev integer;
BEGIN
  IF p_date IS NULL OR p_date > (CURRENT_TIMESTAMP AT TIME ZONE 'America/Recife')::date
    OR p_date < (CURRENT_TIMESTAMP AT TIME ZONE 'America/Recife')::date-7
    OR p_invocation IS NULL OR length(p_invocation) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Invalid scheduled invocation';
  END IF;
  PERFORM pg_advisory_xact_lock(71424,0);
  SELECT days_inserted INTO v_prev FROM planning_control.scheduler_log WHERE invocation_id=p_invocation;
  IF FOUND THEN RETURN v_prev; END IF;
  FOR v_date IN SELECT d::date FROM generate_series(p_date-6,p_date,interval '1 day') d LOOP
    IF planning_control.refresh_day(v_date) THEN v_count:=v_count+1; END IF;
  END LOOP;
  INSERT INTO planning_control.scheduler_log(invocation_id,scheduled_date,days_inserted) VALUES(p_invocation,p_date,v_count);
  RETURN v_count;
END;
$$;
-- migrate:next
REVOKE EXECUTE ON FUNCTION planning_control.run_daily(date,text) FROM PUBLIC;
