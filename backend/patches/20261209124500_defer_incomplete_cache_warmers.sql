-- Only the complete-projection warmers depend on a closed card cycle.
-- Defer these optional tasks before they touch a cache or invoke a browser reader.
-- Independent expense preparation can then run in the same scheduled batch.
DO $migration$
DECLARE
  target record;
  definition text;
BEGIN
  FOR target IN SELECT * FROM (VALUES
    ('lts_product_refresh_private_v415.prepare_flow_opening_v493()'::regprocedure,
     '  SELECT ''v246.1:''||epoch'::text,
     $flow$  IF public.lts_c6_completeness_state_v269(uid)->>'complete' = 'false' THEN
    RETURN jsonb_build_object('deferred',true,'reason','card_cycle_incomplete');
  END IF;
$flow$::text),
    ('lts_product_refresh_private_v415.prepare_month_v508()'::regprocedure,
     ' PERFORM set_config(''request.jwt.claims'','::text,
     $month$ IF public.lts_c6_completeness_state_v269(u)->>'complete' = 'false' THEN
   RETURN;
 END IF;
$month$::text)
  ) AS targets(reader, anchor, guard)
  LOOP
    definition := pg_get_functiondef(target.reader);
    IF strpos(definition,target.guard) = 0 THEN
      IF strpos(definition,target.anchor) = 0 THEN
        RAISE EXCEPTION 'Preparation function changed: %',target.reader;
      END IF;
      -- Insert before the first occurrence; month preparation also restores its context later.
      EXECUTE overlay(definition placing target.guard from strpos(definition,target.anchor) for 0);
    END IF;
  END LOOP;
END
$migration$;