-- Versioned memo. No posting, business decision, classification or balance is written here.
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.lts_browser_expense_executive_v3(date,date)'::regprocedure)) <> 'b47e13964330951b008c85571a9eba42'
 OR md5(pg_get_functiondef('public.lts_browser_expense_month_detail_v2(date,text)'::regprocedure)) <> 'c52e5af85011b62d87a21fe237f8f8d8'
 THEN RAISE EXCEPTION 'Expense RPC definitions have changed'; END IF;
END $pre$;

CREATE FUNCTION lts_product_refresh_private_v415.expense_snapshot_v560(u uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER
SET search_path TO '' SET "TimeZone" TO 'America/Sao_Paulo' AS $snap$
DECLARE
  last_day date := current_date;
  epoch_before bigint;
  owner_revision text;
  snapshot_key text;
  memo jsonb;
  result jsonb;
BEGIN
 IF u IS NULL THEN RAISE EXCEPTION 'Missing expense owner'; END IF;
 SELECT epoch INTO STRICT epoch_before FROM public.lts_read_cache_epoch_v242 WHERE singleton;
 owner_revision := public.lts_c6_completeness_state_v269(u)->>'source_revision';
 IF owner_revision IS NULL THEN RAISE EXCEPTION 'Missing card revision'; END IF;
 snapshot_key:='expenses-v560:'||epoch_before||':'||last_day||':'||owner_revision;
 SELECT c.payload INTO memo FROM public.lts_v229_read_cache c
 WHERE c.user_id=u AND c.kind='expense_snapshot_v560' AND c.as_of=last_day
 AND c.from_date=last_day AND c.to_date=last_day AND c.source_fingerprint=snapshot_key
 AND c.refreshed_at>clock_timestamp()-interval '30 minutes' AND jsonb_typeof(c.payload)='array';
 IF memo IS NULL THEN
  result := coalesce((
WITH base AS MATERIALIZED (
  SELECT x.row_key, x.event_date, x.transaction_date, x.competence_month, x.amount, x.category,
         x.beneficiary, x.description, x.account_source, x.source_table, x.source_ref,
         x.coverage_mode, x.identity_status, x.management_group, x.property_code, x.property_component
  FROM public.lts_v229_expense_rows(u, date '2013-10-10', last_day) x
  WHERE x.event_date BETWEEN date '2013-10-10' AND last_day
), types AS MATERIALIZED (
  SELECT t.*, public.lts_expense_person_taxonomy_v506(t.category,t.property_component,t.management_group,t.beneficiary) tax
  FROM (SELECT DISTINCT category,property_component,management_group,beneficiary FROM base) t
)
SELECT jsonb_agg(jsonb_build_object(
  'day',b.event_date,'txn',b.transaction_date,'mon',b.competence_month,'amt',b.amount,
  'cat',t.tax->>'category','person',b.beneficiary,'merchant',b.description,'account',b.account_source,
  'tbl',b.source_table,'ref',b.source_ref,'mode',b.coverage_mode,'identity',b.identity_status,
  'fin',t.tax->>'macrogroup' IN ('Patrimônio e financiamentos','Compromissos financeiros'),
  'prop',b.property_code IS NOT NULL,'key',b.row_key
) ORDER BY b.event_date,b.row_key) FROM base b JOIN types t
  ON coalesce(b.category,'')=coalesce(t.category,'')
 AND coalesce(b.property_component,'')=coalesce(t.property_component,'')
 AND coalesce(b.management_group,'')=coalesce(t.management_group,'')
 AND coalesce(b.beneficiary,'')=coalesce(t.beneficiary,'')
 AND (b.category,b.property_component,b.management_group,b.beneficiary)
     IS NOT DISTINCT FROM (t.category,t.property_component,t.management_group,t.beneficiary)
 ), '[]'::jsonb);
 IF (SELECT count(DISTINCT r.key) FROM jsonb_to_recordset(result) AS r(key text)) <> jsonb_array_length(result)
 THEN RAISE EXCEPTION 'Non-unique expense keys'; END IF;
 END IF;
 IF epoch_before IS DISTINCT FROM (SELECT epoch FROM public.lts_read_cache_epoch_v242 WHERE singleton)
    OR owner_revision IS DISTINCT FROM (public.lts_c6_completeness_state_v269(u)->>'source_revision')
 THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Os dados mudaram. Atualize a tela.'; END IF;
 IF memo IS NOT NULL THEN RETURN memo; END IF;
 PERFORM lts_product_refresh_private_v415.try_store_report_v508(u,'expense_snapshot_v560',last_day,last_day,snapshot_key,result);
 RETURN result;
END $snap$;
REVOKE ALL ON FUNCTION lts_product_refresh_private_v415.expense_snapshot_v560(uuid) FROM PUBLIC,anon,authenticated;


-- The original owner-checking web entry is retained with its original EXECUTE grants.
CREATE OR REPLACE FUNCTION public.lts_browser_expense_executive_v3(p_from date DEFAULT '2023-01-01'::date, p_to date DEFAULT CURRENT_DATE)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO '' SET "TimeZone" TO 'America/Sao_Paulo' AS $body$
DECLARE
 u uuid:=public.lts_browser_assert_user_v1();
 first_day date:=p_from; cutoff date:=p_to;
 loaded jsonb; result jsonb;
BEGIN
 IF first_day IS NULL OR cutoff IS NULL OR first_day < date '2013-10-10' OR cutoff>current_date OR first_day>cutoff
 THEN RAISE EXCEPTION 'Período inválido'; END IF;
 loaded:=lts_product_refresh_private_v415.expense_snapshot_v560(u);
 result:=(
WITH rows_v560 AS MATERIALIZED (
 SELECT r.*, (r.tbl LIKE '%card%' OR r.mode LIKE 'card_%') AS is_card,
        (r.mode='card_invoice_aggregate_fallback') AS aggregated,
        (r.mode IN ('card_category_allocated_history','card_category_allocated_workbook_v176','card_workbook_signed_adjustment_v235')) AS allocated,
        (r.mode='card_observed_pending') AS provisional,
        (r.identity='pending' OR coalesce(btrim(r.cat),'') IN ('','A classificar','Categoria não informada','—')) AS pending
 FROM jsonb_to_recordset(coalesce(loaded,'[]'::jsonb)) AS r(
  day date,txn date,mon date,amt numeric,cat text,person text,merchant text,account text,
  tbl text,ref text,mode text,identity text,fin boolean,prop boolean,key text)
 WHERE r.day <= cutoff
)
, cal AS (
 SELECT date_trunc('month',cutoff)::date AS last_month,
        date_trunc('year',cutoff)::date AS last_year,
        (date_trunc('month',cutoff)+interval '1 month')::date-1 AS end_month,
        (date_trunc('year',cutoff)+interval '1 year')::date-1 AS end_year
), ranges(kind,tag,lo,hi) AS MATERIALIZED (
 SELECT 'selected','selected',first_day,cutoff
 UNION ALL SELECT 'rolling',n||'m',(last_month-make_interval(months=>n-1))::date,cutoff FROM cal CROSS JOIN (VALUES (3),(6),(12)) n(n)
 UNION ALL SELECT 'month',d::date::text,d::date,least(cutoff,(d+interval '1 month')::date-1)
   FROM cal CROSS JOIN LATERAL generate_series(timestamp '2013-10-01',last_month::timestamp,interval '1 month') d
 UNION ALL SELECT 'year',extract(year FROM d)::integer::text,d::date,least(cutoff,(d+interval '1 year')::date-1)
   FROM cal CROSS JOIN LATERAL generate_series(timestamp '2013-01-01',last_year::timestamp,interval '1 year') d
), slice AS MATERIALIZED (
 SELECT k.kind,k.tag,r.amt,r.cat,r.is_card,r.fin,r.prop,r.aggregated,r.allocated,r.pending,r.provisional,r.person,r.mode='card_workbook_signed_adjustment_v235' AS mode_is_adjustment
 FROM ranges k JOIN rows_v560 r ON r.day BETWEEN k.lo AND k.hi
), sums AS MATERIALIZED (
 SELECT kind,tag,count(*) AS rows,round(sum(amt),2) total,
    round(coalesce(sum(amt) FILTER(WHERE is_card),0),2) card_total,
    round(coalesce(sum(amt) FILTER(WHERE fin),0),2) financing_total,
    round(coalesce(sum(amt) FILTER(WHERE prop),0),2) property_total,
    count(*) FILTER(WHERE pending) pending_identification,
    count(*) FILTER(WHERE provisional) provisional_rows,
    count(*) FILTER(WHERE aggregated) aggregate_rows,
    count(*) FILTER(WHERE allocated) category_only_rows,
    count(*) FILTER(WHERE mode_is_adjustment) adjustment_rows,
    round(coalesce(sum(amt) FILTER(WHERE provisional),0),2) provisional_total,
    round(coalesce(sum(amt) FILTER(WHERE aggregated OR pending),0),2) category_unallocated_total,
    round(coalesce(sum(amt) FILTER(WHERE allocated AND NOT pending),0),2) category_allocated_history_total,
    round(coalesce(sum(amt) FILTER(WHERE aggregated),0),2) aggregate_total,
    round(coalesce(sum(amt) FILTER(WHERE pending),0),2) pending_total,
    round(100*sum(abs(amt)) FILTER(WHERE NOT (aggregated OR pending))/nullif(sum(abs(amt)),0),1) known_pct,
    round(100*sum(abs(amt)) FILTER(WHERE NOT (aggregated OR allocated))/nullif(sum(abs(amt)),0),1) individual_pct
 FROM slice GROUP BY 1,2
), categories AS MATERIALIZED (
 SELECT kind,tag,cat name,round(sum(amt),2) total,count(*) rows FROM slice
 WHERE NOT (aggregated OR pending) GROUP BY 1,2,3
), cats AS (
 SELECT kind,tag,jsonb_agg(jsonb_build_object('name',name,'total',total,'rows',rows) ORDER BY total DESC,name) top_categories
 FROM categories GROUP BY 1,2
), persons AS (
 SELECT kind,tag,jsonb_agg(jsonb_build_object('name',person,'total',total,'rows',rows) ORDER BY total DESC,person) people
 FROM (SELECT kind,tag,person,round(sum(amt),2) total,count(*) rows FROM slice WHERE kind IN ('selected','rolling') GROUP BY 1,2,3) p
 GROUP BY 1,2
), activity AS (
 SELECT k.kind,k.tag,count(DISTINCT m.tag) AS months_with_activity
 FROM ranges k LEFT JOIN ranges m ON m.kind='month' AND m.lo<=k.hi AND m.hi>=k.lo
 JOIN sums s ON s.kind='month' AND s.tag=m.tag
 GROUP BY 1,2
), periods AS MATERIALIZED (
 SELECT k.kind,k.tag,k.lo,k.hi,
        (extract(year FROM k.hi)::int-extract(year FROM greatest(k.lo,date '2013-10-10'))::int)*12
        +extract(month FROM k.hi)::int-extract(month FROM greatest(k.lo,date '2013-10-10'))::int+1 AS months,
        coalesce(a.months_with_activity,0) months_with_activity,
        coalesce(s.rows,0) AS rows, s.total,
        (coalesce(to_jsonb(s),'{}'::jsonb)-'kind'-'tag'-'known_pct'-'individual_pct')||jsonb_build_object(
          'rows',coalesce(s.rows,0),'total',s.total,
          'account_total',s.total-s.card_total,'known_category_total',s.total-s.category_unallocated_total,
          'category_known_total',s.total-s.category_unallocated_total,
          'transaction_detailed_total',s.total-s.aggregate_total-s.category_allocated_history_total,
          'category_detail_pct',CASE WHEN s.rows>0 THEN coalesce(s.known_pct,0) END,
          'transaction_detail_pct',CASE WHEN s.rows>0 THEN coalesce(s.individual_pct,0) END,
          'top_categories',coalesce(c.top_categories,'[]'::jsonb),'people',coalesce(p.people,'[]'::jsonb)
        ) obj
 FROM ranges k LEFT JOIN sums s USING(kind,tag) LEFT JOIN cats c USING(kind,tag)
 LEFT JOIN persons p USING(kind,tag) LEFT JOIN activity a USING(kind,tag)
), reports AS MATERIALIZED (
 SELECT q.*,q.obj||jsonb_build_object(
   'from',greatest(q.lo,date '2013-10-10'),'to',q.hi,'months',q.months,'months_with_activity',q.months_with_activity,
   'missing_months',q.months-q.months_with_activity,
   'monthly_average',CASE WHEN q.months=q.months_with_activity THEN round(q.total/nullif(q.months,0),2) END
 ) report FROM periods q
), mon AS MATERIALIZED (
 SELECT q.lo,q.total,q.rows,q.report||jsonb_build_object(
   'month',q.lo,'is_partial',(q.lo=c.last_month AND cutoff<c.end_month),
   'mom_comparison_pct',CASE WHEN q.lo<c.last_month OR cutoff=c.end_month THEN round(100*(q.total/nullif(prev.total,0)-1),1) END,
   'yoy_comparison_pct',CASE WHEN q.lo<c.last_month OR cutoff=c.end_month THEN round(100*(q.total/nullif(prevyear.total,0)-1),1) END
 ) report FROM reports q CROSS JOIN cal c
 LEFT JOIN reports prev ON prev.kind='month' AND prev.lo=(q.lo-interval '1 month')::date
 LEFT JOIN reports prevyear ON prevyear.kind='month' AND prevyear.lo=(q.lo-interval '1 year')::date
 WHERE q.kind='month'
), yr AS (
 SELECT q.lo,q.total,q.rows,q.report||jsonb_build_object(
   'year',q.tag::int,'is_partial_year',(q.lo=c.last_year AND cutoff<c.end_year),
   'comparison_pct',CASE WHEN q.lo<c.last_year OR cutoff=c.end_year THEN round(100*(q.total/nullif(prev.total,0)-1),1) END
 ) report FROM reports q CROSS JOIN cal c
 LEFT JOIN reports prev ON prev.kind='year' AND prev.lo=(q.lo-interval '1 year')::date
 WHERE q.kind='year'
), trends AS (
 SELECT best.name,best.total,jsonb_agg(jsonb_build_object('month',m.lo,'total',CASE WHEN m.rows>0 THEN coalesce(mc.total,0) END) ORDER BY m.lo) series
 FROM (SELECT * FROM categories WHERE kind='rolling' AND tag='12m' ORDER BY total DESC,name LIMIT 8) best
 CROSS JOIN mon m CROSS JOIN cal c
 LEFT JOIN categories mc ON mc.kind='month' AND mc.tag=m.lo::text AND mc.name=best.name
 WHERE m.lo>=c.last_month-interval '11 months'
 GROUP BY best.name,best.total
), hist AS (
 SELECT max(day) last_available,round(sum(amt),2) total, count(*) rows,
    count(*) FILTER (WHERE aggregated) aggregate_rows, round(sum(amt) FILTER (WHERE aggregated),2) aggregate_total,
    count(*) FILTER (WHERE allocated) category_only_rows,round(sum(amt) FILTER(WHERE allocated),2) category_only_total,
    count(*) FILTER (WHERE pending) pending_identification
 FROM rows_v560
)
SELECT jsonb_build_object(
 'version','expense-executive-v560-canonical','as_of',current_date,
 'period',jsonb_build_object('from',first_day,'to',cutoff,'last_available',h.last_available,'months_in_selection',q.months),
 'summary',q.report||jsonb_build_object('selected_total',q.total,'history_total',h.total,'history_rows',h.rows,
       'last_12m',(SELECT total FROM reports WHERE kind='rolling' AND tag='12m')),
 'rolling_windows',(SELECT jsonb_object_agg(tag,report) FROM reports WHERE kind='rolling'),
 'monthly_detail',coalesce((SELECT jsonb_agg(report ORDER BY lo) FROM mon WHERE lo>=date_trunc('month',first_day)::date),'[]'::jsonb),
 'yearly_detail',coalesce((SELECT jsonb_agg(report ORDER BY lo) FROM yr),'[]'::jsonb),
 'history_monthly',(SELECT jsonb_agg(jsonb_build_object('month',lo,'total',total,'rows',rows) ORDER BY lo) FROM mon),
 'history_yearly',(SELECT jsonb_agg(jsonb_build_object('year',extract(year FROM lo),'total',total,'rows',rows) ORDER BY lo) FROM yr),
 'category_trends_12m',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY total DESC,name) FROM trends t),'[]'::jsonb),
 'data_quality',jsonb_build_object(
   'selected_category_unallocated_total',q.report->'category_unallocated_total',
   'selected_category_allocated_history_total',q.report->'category_allocated_history_total',
   'selected_category_detail_pct',q.report->'category_detail_pct',
   'selected_transaction_detail_pct',q.report->'transaction_detail_pct',
   'historical_card_without_detail',h.aggregate_total,'historical_card_aggregate_rows',h.aggregate_rows,
   'historical_category_only_rows',h.category_only_rows,'historical_category_only_total',h.category_only_total,
   'historical_pending_identification',h.pending_identification,'historical_rows',h.rows,
   'coverage_basis','absolute_amount','source','lts_v229_expense_rows')
) FROM reports q CROSS JOIN hist h WHERE q.kind='selected'
 );
 RETURN result;
END $body$;

-- The original owner-checking web entry is retained with its original EXECUTE grants.
CREATE OR REPLACE FUNCTION public.lts_browser_expense_month_detail_v2(p_month date, p_category text DEFAULT NULL::text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO '' SET "TimeZone" TO 'America/Sao_Paulo' AS $body$
DECLARE
 u uuid:=public.lts_browser_assert_user_v1();
 first_day date:=date_trunc('month',p_month)::date;
 cutoff date:=least(current_date,(first_day+interval '1 month')::date-1);
 loaded jsonb; result jsonb;
BEGIN
 IF first_day IS NULL OR cutoff IS NULL OR first_day < date '2013-10-01' OR cutoff>current_date OR first_day>cutoff
 THEN RAISE EXCEPTION 'Período inválido'; END IF;
 loaded:=lts_product_refresh_private_v415.expense_snapshot_v560(u);
 result:=(
WITH rows_v560 AS MATERIALIZED (
 SELECT r.*, (r.tbl LIKE '%card%' OR r.mode LIKE 'card_%') AS is_card,
        (r.mode='card_invoice_aggregate_fallback') AS aggregated,
        (r.mode IN ('card_category_allocated_history','card_category_allocated_workbook_v176','card_workbook_signed_adjustment_v235')) AS allocated,
        (r.mode='card_observed_pending') AS provisional,
        (r.identity='pending' OR coalesce(btrim(r.cat),'') IN ('','A classificar','Categoria não informada','—')) AS pending
 FROM jsonb_to_recordset(coalesce(loaded,'[]'::jsonb)) AS r(
  day date,txn date,mon date,amt numeric,cat text,person text,merchant text,account text,
  tbl text,ref text,mode text,identity text,fin boolean,prop boolean,key text)
 WHERE r.day <= cutoff
)
, erows AS MATERIALIZED (
 SELECT * FROM rows_v560
 WHERE mon=first_day AND (cat=p_category OR p_category IS NULL)
), cats AS (
 SELECT cat AS name,round(sum(amt),2) AS total,count(*) AS rows
 FROM rows_v560 WHERE mon=first_day AND NOT (aggregated OR pending) GROUP BY cat
), totals AS (
 SELECT round(sum(amt),2) total,count(*) AS rows,
        count(*) FILTER(WHERE provisional) provisional_rows,
        round(coalesce(sum(amt) FILTER(WHERE provisional),0),2) provisional_total,
        count(*) FILTER(WHERE pending) pending_identification,
        count(*) FILTER(WHERE aggregated) aggregate_rows,
        count(*) FILTER(WHERE allocated) category_only_rows
 FROM erows
)
SELECT to_jsonb(t)||jsonb_build_object(
 'version','expense-month-v560-canonical','month',first_day,'through',cutoff,
 'is_partial',cutoff<(first_day+interval '1 month')::date-1,
 'category_filter',p_category,
 'categories',coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.total DESC,c.name) FROM cats c),'[]'::jsonb),
 'items',coalesce((SELECT jsonb_agg(jsonb_build_object(
   'event_date',day,'transaction_date',txn,'amount',amt,'category',cat,'beneficiary',person,
   'counterparty',merchant,'origin_type',CASE WHEN is_card THEN 'cartão' ELSE 'conta' END,'origin_name',account,
   'coverage_mode',mode,'source_table',tbl,'source_ref',ref,'provisional',provisional,
   'identity_status',identity,'detail_level',CASE WHEN allocated THEN 'category_only' WHEN aggregated THEN 'total_only' ELSE 'transaction' END
 ) ORDER BY txn DESC,day DESC,abs(amt) DESC,key) FROM erows),'[]'::jsonb)
) FROM totals t
 );
 RETURN public.lts_expense_display_precision_v1(result);
END $body$;

DO $check$
DECLARE
 rpc regprocedure;
BEGIN
 FOREACH rpc IN ARRAY ARRAY['public.lts_browser_expense_executive_v3(date,date)'::regprocedure,
                             'public.lts_browser_expense_month_detail_v2(date,text)'::regprocedure]
 LOOP
   IF has_function_privilege('anon',rpc,'EXECUTE') OR NOT has_function_privilege('authenticated',rpc,'EXECUTE')
   THEN RAISE EXCEPTION 'Unexpected RPC grants'; END IF;
 END LOOP;
 IF has_function_privilege('authenticated','lts_product_refresh_private_v415.expense_snapshot_v560(uuid)','EXECUTE')
 OR has_function_privilege('anon','lts_product_refresh_private_v415.expense_snapshot_v560(uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Expense memo must be private'; END IF;
END $check$;
