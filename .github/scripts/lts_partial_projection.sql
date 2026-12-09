-- Compare the optimized guard to the prior release, including the masked event on the second pass.
DO $test$
DECLARE
 payload jsonb; flags jsonb; expected jsonb; actual jsonb;
BEGIN
 SELECT jsonb_build_object('flow',jsonb_build_object('current_future',jsonb_build_object(
   'days',jsonb_agg(jsonb_build_object('date',d,'C6',jsonb_build_object('balance',15),
    'Itaú',jsonb_build_object('balance',111),'Bradesco',jsonb_build_object('balance',12),
    'fix86_columns',jsonb_build_object('liq_d30',43,'saldo_final',138)) ORDER BY d),
   'events',jsonb_build_array(jsonb_build_object('event_date',current_date,'source','card_invoice','account','C6','signed_amount',-20),
    jsonb_build_object('event_date',current_date,'source','bank','account','Itaú','signed_amount',-7))))) INTO payload
 FROM generate_series(-1,40) AS i CROSS JOIN LATERAL (SELECT current_date+i AS d) day;
 FOR flags IN SELECT jsonb_build_object('complete',c,'incomplete_families',jsonb_build_array('c6')) FROM (VALUES(true),(false)) v(c)
 LOOP
  expected:=pg_temp.previous_guard(payload,flags);
  actual:=public.lts_flow_card_completeness_v269(payload,flags);
  IF actual IS DISTINCT FROM expected OR public.lts_flow_card_completeness_v269(actual,flags) IS DISTINCT FROM actual
   THEN RAISE EXCEPTION 'Projection changed values, order, or completeness'; END IF;
  IF flags->>'complete'='false' AND (actual#>>'{flow,current_future,days,2,Itaú,balance}' IS DISTINCT FROM '111'
   OR actual#>'{flow,current_future,days,2,C6,balance}' IS DISTINCT FROM 'null'::jsonb
   OR actual#>>'{flow,current_future,events,0,observed_unreconciled_signed_amount}' IS DISTINCT FROM '-20')
   THEN RAISE EXCEPTION 'Unresolved card affected independent banks or lost the observed amount'; END IF;
 END LOOP;
END $test$;
