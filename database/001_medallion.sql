-- Homologação do Planejamento Operacional. Todos os registros são sintéticos.
-- statements separated by migration marker for the connector and local migration runner.
CREATE SCHEMA IF NOT EXISTS planning_bronze;
-- migrate:next
CREATE SCHEMA IF NOT EXISTS planning_silver;
-- migrate:next
CREATE SCHEMA IF NOT EXISTS planning_gold;
-- migrate:next
CREATE SCHEMA IF NOT EXISTS planning_control;
-- migrate:next
CREATE TABLE IF NOT EXISTS planning_bronze.orders (
  scenario_date date NOT NULL, row_no integer NOT NULL, order_id text,
  available_slot smallint, units smallint, cutoff time,
  PRIMARY KEY (scenario_date,row_no)
);
-- migrate:next
CREATE TABLE IF NOT EXISTS planning_silver.orders (
  scenario_date date NOT NULL, order_id text NOT NULL, available_slot smallint NOT NULL CHECK (available_slot BETWEEN -1 AND 7),
  units smallint NOT NULL CHECK(units=1), cutoff time NOT NULL CHECK(cutoff=time '18:00'),
  PRIMARY KEY(scenario_date,order_id)
);
-- migrate:next
CREATE TABLE IF NOT EXISTS planning_gold.snapshots (
  scenario_date date PRIMARY KEY,
  generated_at timestamptz NOT NULL DEFAULT now(),
  snapshot jsonb NOT NULL CHECK(snapshot->>'source'='synthetic'),
  demand integer NOT NULL CHECK(demand>=0),
  capacity integer NOT NULL CHECK(capacity>=0),
  shipped integer NOT NULL CHECK(shipped>=0),
  backlog integer NOT NULL CHECK(backlog>=0),
  CHECK(demand=shipped+backlog)
);
-- migrate:next
CREATE TABLE IF NOT EXISTS planning_control.runs (
  scenario_date date PRIMARY KEY, completed_at timestamptz NOT NULL,
  bronze_rows int NOT NULL, silver_rows int NOT NULL, rejected_rows int NOT NULL,
  CHECK(bronze_rows=silver_rows+rejected_rows)
);
-- migrate:next
CREATE OR REPLACE VIEW planning_gold.daily_history AS
SELECT scenario_date, generated_at, demand, capacity, shipped, backlog,
       CASE WHEN demand>0 THEN 100.0*shipped/demand ELSE NULL END AS coverage,
       (snapshot->'quality'->>'accepted')::int AS accepted,
       (snapshot->'quality'->>'rejected')::int AS rejected,
       'synthetic'::text AS source
FROM planning_gold.snapshots;
-- migrate:next
CREATE OR REPLACE VIEW planning_gold.hourly_demand AS
SELECT s.scenario_date, a.ordinality::int+9 AS hour,
       a.value::int AS arrivals, (s.snapshot->>'initial_backlog')::int AS initial_backlog,
       'synthetic'::text AS source
FROM planning_gold.snapshots s
CROSS JOIN LATERAL jsonb_array_elements_text(s.snapshot->'arrivals') WITH ORDINALITY AS a(value,ordinality);
-- migrate:next
CREATE OR REPLACE FUNCTION planning_control.refresh_day(p_date date)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
  v_base int[] := ARRAY[240,260,360,480,530,500,390,280,200];
  v_slot int; v_amount int; v_factor int; v_row int := 0;
  v_arrivals int[] := ARRAY[]::int[]; v_open int; v_demand int; v_rejected int;
  v_backlog int; v_shipped int:=0; v_done int; v_capacity int:=306;
  v_time timestamptz := clock_timestamp();
BEGIN
  IF p_date IS NULL OR p_date > (CURRENT_TIMESTAMP AT TIME ZONE 'America/Recife')::date THEN
    RAISE EXCEPTION 'Data de cenário inválida';
  END IF;
  PERFORM pg_advisory_xact_lock(71423, p_date - date '2000-01-01');
  IF EXISTS(SELECT 1 FROM planning_gold.snapshots WHERE scenario_date=p_date) THEN RETURN false; END IF;
  -- Variedade reprodutível por dia e slot, incluindo volumes menores aos fins de semana.
  FOR v_slot IN -1..7 LOOP
    v_factor := CASE WHEN extract(isodow FROM p_date) IN (6,7) THEN 72 ELSE 100 END
      + ((p_date-date '2000-01-01')*17+(v_slot+1)*11)%31-15;
    v_amount := greatest(0,(v_base[v_slot+2]*v_factor+50)/100);
    IF p_date=date '2026-12-22' THEN v_amount:=v_base[v_slot+2]; END IF;
    INSERT INTO planning_bronze.orders
    SELECT p_date, v_row+j, 'OP-'||to_char(p_date,'YYYYMMDD')||'-'||v_slot||'-'||j,
      v_slot,1,time '18:00' FROM generate_series(1,v_amount) j;
    v_row:=v_row+v_amount;
  END LOOP;
  -- Três exemplos de falhas de entrada intencionais, exceto o cenário legado.
  IF p_date<>date '2026-12-22' THEN
    INSERT INTO planning_bronze.orders VALUES
      (p_date,v_row+1,NULL,0,1,time '18:00'),
      (p_date,v_row+2,'INVALID-SLOT',9,1,time '18:00'),
      (p_date,v_row+3,'OP-'||to_char(p_date,'YYYYMMDD')||'-0-1',0,1,time '18:00');
    v_row:=v_row+3;
  END IF;
  INSERT INTO planning_silver.orders
  SELECT DISTINCT ON(order_id) scenario_date, order_id, available_slot, units, cutoff
  FROM planning_bronze.orders WHERE scenario_date=p_date AND order_id IS NOT NULL AND order_id<>''
    AND available_slot BETWEEN -1 AND 7 AND units=1 AND cutoff=time '18:00'
  ORDER BY order_id,row_no;
  SELECT count(*) INTO v_demand FROM planning_silver.orders WHERE scenario_date=p_date;
  SELECT count(*) INTO v_open FROM planning_silver.orders WHERE scenario_date=p_date AND available_slot=-1;
  v_backlog:=v_open;
  FOR v_slot IN 0..7 LOOP
    SELECT count(*) INTO v_amount FROM planning_silver.orders WHERE scenario_date=p_date AND available_slot=v_slot;
    v_arrivals:=array_append(v_arrivals,v_amount);
    v_done:=least(v_backlog+v_amount,v_capacity);
    v_backlog:=v_backlog+v_amount-v_done; v_shipped:=v_shipped+v_done;
  END LOOP;
  v_rejected:=v_row-v_demand;
  INSERT INTO planning_gold.snapshots VALUES (p_date,v_time,
    jsonb_build_object('source','synthetic','scenario_date',p_date,'generated_at',v_time,
      'snapshot','10:00','cutoff','18:00','initial_backlog',v_open,'arrivals',v_arrivals,'efficiency',85,
      'stages','[{"name":"Separação","people":12,"rate":32},{"name":"Conferência","people":6,"rate":65},{"name":"Expedição","people":4,"rate":90}]'::jsonb,
      'quality',jsonb_build_object('accepted',v_demand,'rejected',v_rejected),
      'origin',jsonb_build_object('generator','synthetic_daily_v1','storage','postgresql')),
    v_demand,v_capacity*8,v_shipped,v_backlog);
  INSERT INTO planning_control.runs VALUES(p_date,v_time,v_row,v_demand,v_rejected);
  RETURN true;
END;
$$;
-- migrate:next
REVOKE EXECUTE ON FUNCTION planning_control.refresh_day(date) FROM PUBLIC;
