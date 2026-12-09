-- A cache warmer has no presentation client. Leave uncertifiable forecasts to the
-- guarded interactive reader, without failing the scheduled job or extending cache life.
DO $migration$
DECLARE
 target regprocedure := 'lts_product_refresh_private_v415.warm_flow_window_v493(boolean)'::regprocedure;
 definition text := pg_get_functiondef(target);
 anchor text := '  SELECT email INTO STRICT mail FROM auth.users WHERE id=uid;';
 guard text := $guard$  IF public.lts_c6_completeness_state_v269(uid)->>'complete' IS DISTINCT FROM 'true' THEN
    RETURN jsonb_build_object('ok',true,'complete',false,'status','awaiting_card_cycle',
      'from',from_day,'to',to_day,'cache_refreshed',false);
  END IF;
$guard$;
BEGIN
 IF strpos(definition,guard)=0 THEN
   IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'Flow warmer changed'; END IF;
   EXECUTE replace(definition,anchor,guard||anchor);
 END IF;
END $migration$;
