-- An incomplete cockpit has no projected totals. Use the same partial shape as
-- the authenticated product and let the independent bank/month readers fill their panels.
DO $migration$
DECLARE
 target regprocedure := 'public.lts_browser_dashboard_cockpit_v1()'::regprocedure;
 anchor text := '  perform public.lts_apply_current_liquidity_anchor_v1(u);';
 definition text := pg_get_functiondef(target);
 early_return text := $guard$  IF public.lts_c6_completeness_state_v269(u)->>'complete'='false' THEN
    j:=public.lts_product_card_completeness_v269(jsonb_build_object('mvp','{}'::jsonb),
      jsonb_build_object('complete',false,'incomplete_families',jsonb_build_array('c6')) )#>'{mvp,dashboard_cockpit}';
    RETURN public.lts_card_read_finish_v269(u,v269_revision,j||jsonb_build_object('as_of',current_date));
  END IF;
$guard$;
BEGIN
 IF strpos(definition,early_return)=0 THEN
  IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'Dashboard reader changed'; END IF;
  EXECUTE replace(definition,anchor,early_return||anchor);
 END IF;
 target:='public.lts_has_card_presentation_v269()'::regprocedure;
 definition:=pg_get_functiondef(target);
 anchor:='''/rpc/lts_browser_expenses_v229''';
 IF strpos(definition,'''/rpc/lts_browser_dashboard_cockpit_v1''')=0 THEN
  IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'Partial report capability changed'; END IF;
  EXECUTE replace(definition,anchor,anchor||',''/rpc/lts_browser_dashboard_cockpit_v1''');
 END IF;
END $migration$;
