-- The reconciliation reads only outgoing source components and applicable municipal payees.
DO $patch$
DECLARE definition text; previous text := $old$where r.user_id=p_user_id and coalesce(r.superseded_or_suppressed_legacy,false)=false$old$; replacement text := $new$where r.user_id=p_user_id and coalesce(r.superseded_or_suppressed_legacy,false)=false
    and r.direction='saida'
    and (r.description_raw in (select s.source_description from src s
          where s.reconciliation_method in ('raw_exact_description','raw_exact_description_formula_snapshot_unresolved'))
      or (r.event_date<=date '2026-06-30' and exists (
        select 1 from public.lts_semantic_rule sr
        where sr.active and (sr.user_id is null or sr.user_id=p_user_id) and sr.counterparty='Prefeitura'
          and case sr.match_type
          when 'exact' then lower(trim(coalesce(r.description_raw,'')))=lower(trim(sr.match_value))
          when 'prefix' then lower(trim(coalesce(r.description_raw,''))) like lower(trim(sr.match_value))||'%'
          when 'contains' then lower(trim(coalesce(r.description_raw,''))) like '%'||lower(trim(sr.match_value))||'%'
          else false end)))$new$;
BEGIN
 definition := pg_get_functiondef('public.lts_cipo_reconciliation_v2(uuid)'::regprocedure);
 IF strpos(definition,replacement)=0 THEN
  IF strpos(definition,previous)=0 THEN RAISE EXCEPTION 'Unexpected reconciliation reader definition'; END IF;
  EXECUTE replace(definition,previous,replacement);
 END IF;
END $patch$;

-- Give this read-only RPC room for a cold start during concurrent bank refreshes.
ALTER FUNCTION public.lts_browser_wealth_detail_v242() SET statement_timeout TO '24s';
NOTIFY pgrst, 'reload schema';
