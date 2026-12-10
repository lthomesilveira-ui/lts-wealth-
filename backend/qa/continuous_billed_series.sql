-- Verify that two adjacent issuer clock representations denote one continuing plan.
\set ON_ERROR_STOP on
BEGIN;
\ir ../../supabase/migrations/20261210021000_preserve_continuous_billed_installment_series.sql
CREATE TEMP TABLE clock_fixture AS
 SELECT jsonb_build_object('source_id',n,'provider_status','POSTED','bill_id','issued-'||n,
  'purchase_date','2025-04-04','cycle_offset',100,'installment_number',n,'amount',20,
  'contract_key',jsonb_build_array('bank','account','1234','2025-04-04T'||
   CASE WHEN n<=3 THEN '12:00:00Z' ELSE '15:00:00Z' END,'store',10)::text) r
 FROM generate_series(1,7) n;
DO $test$
DECLARE keys integer;
BEGIN
 SELECT count(DISTINCT v->>'contract_key') INTO keys
 FROM jsonb_array_elements(public.lts_c6_contract_clock_rows_v349((SELECT jsonb_agg(r) FROM clock_fixture))) v;
 IF keys<>1 THEN RAISE EXCEPTION 'Continuous issued series duplicated'; END IF;
 -- An overlapping sequence can denote two genuine purchases.
 INSERT INTO clock_fixture SELECT r||'{"installment_number":3}'::jsonb FROM clock_fixture WHERE r->>'source_id'='4';
 SELECT count(DISTINCT v->>'contract_key') INTO keys
 FROM jsonb_array_elements(public.lts_c6_contract_clock_rows_v349((SELECT jsonb_agg(r) FROM clock_fixture))) v;
 IF keys<>2 THEN RAISE EXCEPTION 'Overlapping purchases merged'; END IF;
 DELETE FROM clock_fixture WHERE r->>'source_id'='4';
 SELECT count(DISTINCT v->>'contract_key') INTO keys
 FROM jsonb_array_elements(public.lts_c6_contract_clock_rows_v349((SELECT jsonb_agg(r) FROM clock_fixture))) v;
 IF keys<>2 THEN RAISE EXCEPTION 'Missing installment treated as proof'; END IF;
END
$test$;
ROLLBACK;
