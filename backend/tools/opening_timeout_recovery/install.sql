-- A verified bank refresh can outlast the gateway's budget for opening the
-- product. Return the actual refresh envelope so the existing client observes
-- the job and reads the complete product once it is ready.
DO $migration$
DECLARE
  target regprocedure := 'public.lts_browser_product_v1(integer)'::regprocedure;
  original text;
  anchor text := '  response := public.lts_browser_product_v1();';
  replacement text := $replacement$  begin
    response := public.lts_browser_product_v1();
  exception when query_canceled then
    response := public.lts_browser_product_refresh_status_v415();
    if response#>>'{refresh,state}' in ('pending','running')
       and (response#>>'{refresh,request_version}')::bigint > (response#>>'{refresh,completed_version}')::bigint then
      perform set_config('lts.mobile_opening_cards','',true);
      return response || jsonb_build_object('mvp',null);
    end if;
    raise;
  end;$replacement$;
BEGIN
  PERFORM set_config('search_path','',true);
  original := pg_get_functiondef(target);
  IF strpos(original,replacement)>0 THEN RETURN; END IF;
  IF md5(original) IS DISTINCT FROM '8838eb109531a09f4cc0e380fd67edcb'
     OR array_length(string_to_array(original,anchor),1) IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'Unexpected mobile product reader definition';
  END IF;
  EXECUTE replace(original,anchor,replacement);
END $migration$;
