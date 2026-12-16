-- One transaction. No work queue, cache or financial record is written here.
SET LOCAL lock_timeout = '750ms';
SET LOCAL statement_timeout = '6s';
SET LOCAL search_path = pg_catalog;
DO $month531$
DECLARE step record; digest text; definition text;
BEGIN
 IF NOT pg_try_advisory_xact_lock(hashtextextended('wealth-month-warm',508)) THEN
  RAISE EXCEPTION 'Monthly preparation is in progress. Retry after it finishes.';
 END IF;
 FOR step IN SELECT * FROM (VALUES
  ('lts_month_private_v393.build(jsonb,jsonb,date,date,date)'::regprocedure, '7e85a1641379c370b212aa4970465241', '6d07afdfd99a9b99801b9da191cc7465',
   $before$ ||coalesce(p_flow#>'{flow,observed_bank_movements,pending_projections}','[]');$before$,
   $after$ ||coalesce((
  -- Keep the operational copy if the same overdue item is carried into this range.
  -- A range ending before the carry still sees the original pending event.
  WITH carried AS MATERIALIZED (
   SELECT c FROM jsonb_array_elements(p_flow#>'{flow,current_future,events}') c
   WHERE c->>'estimated_carried'='true' AND c->>'unposted_current_projection'='true'
     AND c->>'bank_confirmed'='false' AND c->>'realization_confirmed' IS DISTINCT FROM 'true'
     AND (c->>'event_date')::date BETWEEN p_from AND p_to
     AND (c->>'event_date')::date=p_as_of AND (c->>'signed_amount')::numeric<0
  )
  SELECT jsonb_agg(p) FROM jsonb_array_elements(p_flow#>'{flow,observed_bank_movements,pending_projections}') p
  WHERE NOT EXISTS (
   SELECT 1 FROM carried
   WHERE c->>'source'=p->>'source' AND c->>'source_ref'=nullif(p->>'source_ref','')
     AND c->>'account'=p->>'account' AND c->>'contractual_due_date'=p->>'event_date'
     AND p->>'event_date'<c->>'event_date'
     AND (c->>'signed_amount')::numeric=(p->>'signed_amount')::numeric
     AND p->>'bank_confirmed' IS DISTINCT FROM 'true' AND p->>'realization_confirmed' IS DISTINCT FROM 'true'
     AND coalesce(p->>'confidence','') NOT IN ('bank_posted','bank_confirmed','documented_paid')
  )
 ),'[]');$after$),
  ('lts_product_refresh_private_v415.month_key_v508(uuid,text)'::regprocedure, '1d56911c1e934a18d02cb59577f0253a', '3597d7bf2c90a3a09b1e16126848f249',
   $before$'invoice-debits-v2'$before$,
   $after$'invoice-debits-v2:unique-carried-v531'$after$),
  ('public.lts_browser_prepared_month_v509()'::regprocedure, '4c0baeab5f21cd944362586ac564e784', '412776aaaaac09a9fd2bd94c2f5fdc03',
   $before$lts_product_refresh_private_v415.month_key_v508(owner_id,revision)$before$,
   $after$('partial-families-v1:'||lts_product_refresh_private_v415.month_key_v508(owner_id,revision))$after$)
 ) changes(target,old_hash,new_hash,old_text,new_text) LOOP
  SELECT md5(prosrc),pg_get_functiondef(oid) INTO STRICT digest,definition
  FROM pg_proc WHERE oid=step.target;
  IF digest=step.new_hash THEN CONTINUE; END IF;
  IF digest<>step.old_hash THEN RAISE EXCEPTION 'Unexpected definition of %',step.target; END IF;
  EXECUTE replace(definition,step.old_text,step.new_text);
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=step.target) IS DISTINCT FROM step.new_hash THEN
   RAISE EXCEPTION 'Unexpected result for %',step.target;
  END IF;
 END LOOP;
END
$month531$;
-- Synthetic checks. No user context, report generation or persisted test data.
DO $checks531$
DECLARE
 lo date:=date '2031-04-01'; hi date:=date '2031-04-30'; d date:=date '2031-04-09';
 original jsonb:=jsonb_build_object('source','test','source_ref','test-a','account','C6',
  'event_date',date '2031-04-04','signed_amount',-7.34,'confidence','confirmed_recurring_overdue');
 carry jsonb:=original||jsonb_build_object('event_date',d,'contractual_due_date',original->'event_date',
  'bank_confirmed',false,'estimated_carried',true,'unposted_current_projection',true);
 f jsonb:=jsonb_build_object('flow',jsonb_build_object('from',lo,'to',hi,
  'historical',jsonb_build_object('events','[]'::jsonb),
  'current_future',jsonb_build_object('events',jsonb_build_array(carry)),
  'observed_bank_movements',jsonb_build_object('pending_projections',jsonb_build_array(original))));
 alt jsonb; report jsonb; candidate jsonb;
BEGIN
 report:=lts_month_private_v393.build(f,'[]',lo,hi,d);
 IF report#>>'{cash,unconfirmed,count}' IS DISTINCT FROM '1'
  OR report#>>'{cash,items,0,event_date}' IS DISTINCT FROM d::text
  OR report#>>'{cash,items,0,contractual_due_date}' IS DISTINCT FROM original->>'event_date'
  OR (report#>>'{cash,unconfirmed,payments}')::numeric IS DISTINCT FROM 7.34
  OR (report#>>'{cash,total,result}')::numeric IS DISTINCT FROM -7.34
  OR (report#>>'{months,0,cash,payments}')::numeric IS DISTINCT FROM 7.34
  OR report#>>'{cash,realized,count}' IS DISTINCT FROM '0'
  OR (report#>>'{competence,total}')::numeric IS DISTINCT FROM 0 THEN
  RAISE EXCEPTION 'One overdue item must produce one unconfirmed payment';
 END IF;
 alt:=jsonb_set(f,'{flow,to}',to_jsonb(d-1));
 report:=lts_month_private_v393.build(alt,'[]',lo,d-1,d);
 IF report#>>'{cash,items,0,event_date}' IS DISTINCT FROM original->>'event_date'
  OR report#>>'{cash,total,count}' IS DISTINCT FROM '1' THEN
  RAISE EXCEPTION 'Original occurrence lost for historical range';
 END IF;
 alt:=jsonb_set(f,'{flow,from}',to_jsonb(d));
 report:=lts_month_private_v393.build(alt,'[]',d,hi,d);
 IF report#>>'{cash,total,count}' IS DISTINCT FROM '1' THEN
  RAISE EXCEPTION 'Single-day carry missing';
 END IF;
 FOREACH candidate IN ARRAY ARRAY['{"source_ref":"test-b"}'::jsonb,'{"account":"Bradesco"}'::jsonb,
  '{"source":"test-other"}'::jsonb,'{"event_date":"2031-04-03"}'::jsonb,
  '{"signed_amount":-2.18}'::jsonb,'{"bank_confirmed":true}'::jsonb] LOOP
  alt:=jsonb_set(f,'{flow,observed_bank_movements,pending_projections}',jsonb_build_array(original||candidate));
  report:=lts_month_private_v393.build(alt,'[]',lo,hi,d);
  IF report#>>'{cash,total,count}' IS DISTINCT FROM '2' THEN
   RAISE EXCEPTION 'Unrelated, changed or confirmed event was suppressed';
  END IF;
 END LOOP;
 alt:=jsonb_set(f,'{flow,current_future,events}','[]');
 report:=lts_month_private_v393.build(alt,'[]',lo,hi,d);
 IF report#>>'{cash,total,count}' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'Ordinary pending row lost'; END IF;
END
$checks531$;
