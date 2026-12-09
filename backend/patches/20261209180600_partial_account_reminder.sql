-- Exit before warming a forecast or computing a delivery token.
DO $migration$
DECLARE
 target regprocedure := 'public.lts_account_reminder_snapshot_v387()'::regprocedure;
 anchor text := ' PERFORM public.lts_warm_flow_cache_v245();';
 definition text := pg_get_functiondef(target);
 guard text := $guard$ IF public.lts_c6_completeness_state_v269(u)->>'complete' IS DISTINCT FROM 'true' THEN
  RETURN jsonb_build_object('report',jsonb_build_object('status','incomplete','complete',false),
   'decision',jsonb_build_object('send',false,'reason','incomplete_projection'),'delivery_token',NULL);
 END IF;
$guard$;
BEGIN
 IF strpos(definition,guard)=0 THEN
  IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'Account reminder reader changed'; END IF;
  EXECUTE replace(definition,anchor,guard||anchor);
 END IF;
END $migration$;
