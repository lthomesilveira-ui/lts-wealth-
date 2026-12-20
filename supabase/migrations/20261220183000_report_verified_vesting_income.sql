-- The documented release, not a sale, tax provision or remittance, earns income.
-- The dated position must match the grant and original disclosure exactly.
CREATE OR REPLACE FUNCTION lts_income_private.release_income_v538(
  p_owner uuid, p_from date, p_to date)
RETURNS TABLE(event_id text,event_date date,amount_brl numeric,label text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' SET timezone='America/Sao_Paulo'
AS $body$
 SELECT b.id::text,b.as_of_date,round(b.vested_shares_available_brl,2),'RSUs Organon'::text
 FROM public.app_settings s
 CROSS JOIN LATERAL jsonb_each(CASE WHEN jsonb_typeof(s.settings->'morgan_release_reserve_v1')='object'
  THEN s.settings->'morgan_release_reserve_v1' ELSE '{}'::jsonb END) r
 JOIN public.lts_brokerage_position_snapshots b ON b.user_id=p_owner
   AND b.id::text=r.value->>'snapshot_id'
   AND b.metadata->>'release_id'=r.key
   AND to_char(b.as_of_date,'YYYY-MM-DD')=r.value->>'release_date'
 WHERE s.user_id=p_owner AND b.institution='Morgan Stanley'
   AND r.value->>'kind'='vesting' AND r.value->>'issuer'='Organon'
   AND b.as_of_date BETWEEN p_from AND least(p_to,current_date)
   AND b.vested_shares_available_brl>0
   AND b.metadata->>'documentary_current_position'='true'
   AND b.metadata->>'cash_event_created'='false'
   AND to_jsonb(b.vested_shares_available_brl)=r.value->'base_brl'
 ORDER BY b.as_of_date,b.id;
$body$;
REVOKE ALL ON FUNCTION lts_income_private.release_income_v538(uuid,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION lts_income_private.release_income_v538(uuid,date,date) TO service_role;

CREATE OR REPLACE FUNCTION lts_income_private.overview_v538(p_owner uuid, report jsonb)
RETURNS jsonb LANGUAGE sql STABLE STRICT SECURITY INVOKER SET search_path=''
AS $body$
 SELECT report || jsonb_build_object('vesting_income',coalesce((
   SELECT jsonb_agg(to_jsonb(r) ORDER BY r.event_date,r.event_id)
   FROM lts_income_private.release_income_v538(p_owner,(report->>'from')::date,(report->>'to')::date) r
 ),'[]'::jsonb));
$body$;
REVOKE ALL ON FUNCTION lts_income_private.overview_v538(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION lts_income_private.overview_v538(uuid,jsonb) TO service_role;

-- Reuse both live and prepared paths. Preserve freshness guards, authorization,
-- period selection, and the original bank entries, periods and cash subtotals.
DO $apply$
DECLARE body text; patched text;
BEGIN
 body:=pg_get_functiondef('public.lts_browser_month_overview_v393(date,date)'::regprocedure);
 IF strpos(body,'overview_v538(')=0 THEN
   patched:=replace(body,'RETURN public.lts_card_read_finish_v269(u,revision,j);',
    'RETURN public.lts_card_read_finish_v269(u,revision,lts_income_private.overview_v538(u,j));');
   IF regexp_count(patched,'overview_v538')<>2 THEN RAISE EXCEPTION 'Overview paths changed'; END IF;
   EXECUTE patched;
 END IF;
 body:=pg_get_functiondef('public.lts_browser_prepared_month_v509()'::regprocedure);
 IF strpos(body,'overview_v538(')=0 THEN
   patched:=replace(body,'RETURN public.lts_card_read_finish_v269(owner_id,revision,report);',
    'RETURN public.lts_card_read_finish_v269(owner_id,revision,lts_income_private.overview_v538(owner_id,report));');
   IF body=patched THEN RAISE EXCEPTION 'Opening month path changed'; END IF;
   EXECUTE patched;
 END IF;
 body:=pg_get_functiondef('lts_income_private.monthly_base_v296(uuid,date,date)'::regprocedure);
 IF strpos(body,'release_income_v538(')=0 THEN
   patched:=replace(body,$old$  where income_kind<>'excluded'
), income_agg as ($old$,$new$  where income_kind<>'excluded'
  union all
  select date_trunc('month',event_date)::date,'extraordinary',label,amount_brl,event_id
  from lts_income_private.release_income_v538(p_user_id,p_from,p_to)
), income_agg as ($new$);
   IF body=patched THEN RAISE EXCEPTION 'Balance classification changed'; END IF;
   EXECUTE patched;
 END IF;
 body:=pg_get_functiondef('lts_budget_private_v441.build(uuid,integer,date)'::regprocedure);
 IF strpos(body,'release_income_v538(')=0 THEN
   patched:=replace(body,$old$  FROM lts_income_private.rows_v296(p_user,read_from,read_to)x$old$,
   $new$  FROM lts_income_private.rows_v296(p_user,read_from,read_to)x
  UNION ALL
  SELECT jsonb_build_object('category',label),event_date,amount_brl,false,false,false
  FROM lts_income_private.release_income_v538(p_user,read_from,read_to)$new$);
   IF body=patched THEN RAISE EXCEPTION 'Budget classification changed'; END IF;
   EXECUTE patched;
 END IF;
END;
$apply$;
