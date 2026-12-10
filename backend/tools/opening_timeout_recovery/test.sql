\set ON_ERROR_STOP on
BEGIN;
-- Install the authenticated reader shape in a rollback-only fixture database.
CREATE OR REPLACE FUNCTION public.lts_browser_product_v1() RETURNS jsonb
LANGUAGE plpgsql AS $$
BEGIN
  CASE current_setting('fixture.mode')
    WHEN 'slow' THEN PERFORM pg_sleep(3);
    WHEN 'timeout' THEN RAISE EXCEPTION USING ERRCODE='57014';
    WHEN 'unauthorized' THEN RAISE EXCEPTION USING ERRCODE='42501';
    ELSE NULL;
  END CASE;
  RETURN '{"mvp":{"dashboard":{"ready":true},"financial_audit":[]}}'::jsonb;
END $$;
CREATE OR REPLACE FUNCTION public.lts_browser_product_refresh_status_v415() RETURNS jsonb
LANGUAGE sql AS $$ SELECT jsonb_build_object('ok',true,'refresh',current_setting('fixture.refresh')::jsonb) $$;
CREATE OR REPLACE FUNCTION public.lts_browser_product_v1(p_mobile_version integer)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO '' AS $function$
declare
  response jsonb;
begin
  if p_mobile_version is distinct from 483 then
    raise exception 'Unsupported mobile product version' using errcode = '22023';
  end if;
  perform set_config('lts.mobile_opening_cards','on',true);
  response := public.lts_browser_product_v1();
  perform set_config('lts.mobile_opening_cards','',true);
  if jsonb_typeof(response->'mvp') = 'object' then
    response := jsonb_set(response, '{mvp}', (response->'mvp') - array[
      'projection_build_v438', 'financial_audit', 'recurring_audit_v442', 'projection_summary_v418'
    ]);
  end if;
  return response;
end;
$function$;
\ir install.sql
\ir install.sql
SET LOCAL fixture.mode='slow';
SET LOCAL fixture.refresh='{"state":"running","required":true,"request_version":"22","completed_version":"21"}';
SET LOCAL statement_timeout='100ms';
DO $$ DECLARE r jsonb:=public.lts_browser_product_v1(483); BEGIN
  ASSERT r->'mvp'='null' AND r->'refresh'=current_setting('fixture.refresh')::jsonb AND r->'ok'='true';
  ASSERT current_setting('lts.mobile_opening_cards')='';
END $$;
SET LOCAL statement_timeout=0;
SET LOCAL fixture.mode='timeout';
DO $$ DECLARE phase text; r jsonb; BEGIN
  FOREACH phase IN ARRAY ARRAY['ready','failed','pending'] LOOP
    PERFORM set_config('fixture.refresh',jsonb_build_object('state',phase,'request_version','22','completed_version','22')::text,true);
    BEGIN PERFORM public.lts_browser_product_v1(483); RAISE EXCEPTION 'Expected timeout'; EXCEPTION WHEN query_canceled THEN NULL; END;
  END LOOP;
  PERFORM set_config('fixture.refresh','{"state":"pending","request_version":"22","completed_version":"21"}',true);
  PERFORM set_config('fixture.mode','unauthorized',true);
  BEGIN PERFORM public.lts_browser_product_v1(483); RAISE EXCEPTION 'Expected access failure'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('fixture.mode','ready',true);
  r:=public.lts_browser_product_v1(483);
  ASSERT r='{"mvp":{"dashboard":{"ready":true}}}'::jsonb;
  BEGIN PERFORM public.lts_browser_product_v1(0); RAISE EXCEPTION 'Expected invalid version'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
ROLLBACK;
