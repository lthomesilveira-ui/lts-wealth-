-- Filter by necessary conditions before the expensive canonical matchers.
-- A non-property rule can still win, so apply the usual matcher to each candidate name.
DO $patch$
DECLARE
 definition text;
 previous text := $old$with base as (
  select r.event_date,
         coalesce(r.category_candidate,r.category_raw,'A classificar') category,
         r.description_raw,
         coalesce(o.documented_signed_amount,r.amount) amount,
         r.source_table,r.source_ref,
         (o.id is not null) documentary_adjusted
  from public.lts_expense_realized r
  left join public.lts_expense_documentary_amount_override o
    on o.user_id=p_user_id and o.source_table=r.source_table and o.source_ref=r.source_ref and o.status='documented'
  where r.user_id=p_user_id and r.direction='saida'
    and (
      lower(coalesce(r.description_raw,'')) like '%sonho%'
      or lower(coalesce(r.description_raw,'')) like '%cipó%'
      or lower(coalesce(r.description_raw,'')) like '%cipo%'
      or coalesce(r.category_candidate,r.category_raw,'') in ('Cipó 396','Obra e Reforma','Financiamento Imobiliário','Impostos do Imóvel')
    )
$old$;
 replacement text := $new$with property_rules as materialized (
  select sr.match_type, lower(trim(sr.match_value)) pattern
  from public.lts_semantic_rule sr
  where sr.active and (sr.user_id is null or sr.user_id=p_user_id)
    and sr.category in ('Cipó 396','Obra e Reforma','Financiamento Imobiliário','Impostos do Imóvel')
), candidates as materialized (
  select t.event_date,t.description_raw,t.category_raw,t.amount,t.source_table,t.source_ref
  from public.lts_analytics_timeline t
  where t.user_id=p_user_id and t.direction='saida' and t.is_future_vs_checkpoint=false
    and (lower(coalesce(t.description_raw,'')) like any (array['%sonho%','%cipó%','%cipo%'])
      or t.category_raw in ('Cipó 396','Obra e Reforma','Financiamento Imobiliário','Impostos do Imóvel')
      or exists (select 1 from property_rules pr where
        case pr.match_type
          when 'exact' then lower(trim(coalesce(t.description_raw,'')))=pr.pattern
          when 'prefix' then lower(trim(coalesce(t.description_raw,''))) like pr.pattern||'%'
          when 'contains' then lower(trim(coalesce(t.description_raw,''))) like '%'||pr.pattern||'%'
          else false end))
), categories as materialized (
  select d.description_raw,m.category
  from (select distinct description_raw from candidates where description_raw is not null) d
  left join lateral public.lts_semantic_match_fast_v1(p_user_id,d.description_raw) m on true
), base as (
  select r.event_date,coalesce(c.category,r.category_raw,'A classificar') category,r.description_raw,
         coalesce(o.documented_signed_amount,r.amount) amount,r.source_table,r.source_ref,
         (o.id is not null) documentary_adjusted
  from candidates r
  left join categories c on c.description_raw=r.description_raw
  left join public.lts_expense_documentary_amount_override o
    on o.user_id=p_user_id and o.source_table=r.source_table and o.source_ref=r.source_ref and o.status='documented'
  where lower(coalesce(r.description_raw,'')) like any (array['%sonho%','%cipó%','%cipo%'])
     or coalesce(c.category,r.category_raw,'') in ('Cipó 396','Obra e Reforma','Financiamento Imobiliário','Impostos do Imóvel')
$new$;
BEGIN
 definition := pg_get_functiondef('public.lts_cipo_396_summary_v2(uuid)'::regprocedure);
 IF strpos(definition,previous) > 0 THEN
  EXECUTE replace(definition,previous,replacement);
 ELSIF strpos(definition,replacement) = 0 THEN
  RAISE EXCEPTION 'Unexpected property summary definition';
 END IF;
END $patch$;

-- Both later joins already require a contract and installment in the bank description.
-- Filter before looking up balance evidence for unrelated bank transactions.
DO $patch$
DECLARE
 definition text;
 previous text := $old$ AND s.raw_hash ~ '^[0-9a-f]{64}$'$old$;
 replacement text := $new$ AND s.description_raw ~* 'CONTR[[:space:]]+[0-9]+'
 AND s.description_raw ~* 'PARC[[:space:]]+[0-9]+/[0-9]+'
 AND s.raw_hash ~ '^[0-9a-f]{64}$'$new$;
BEGIN
 definition := pg_get_functiondef('public.lts_documentary_contract_payments_v310(uuid,date)'::regprocedure);
 IF strpos(definition,replacement) = 0 THEN
  IF strpos(definition,previous) = 0 THEN RAISE EXCEPTION 'Unexpected payment reader definition'; END IF;
  EXECUTE replace(definition,previous,replacement);
 END IF;
END $patch$;
