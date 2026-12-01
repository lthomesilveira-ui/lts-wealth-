-- Use complete source cohorts and source-specific links for Cofrinho purchases.
CREATE OR REPLACE FUNCTION public.lts_cofrinho_provider_position_v402(p_user_id uuid, p_date date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
 SET "TimeZone" TO 'America/Sao_Paulo'
AS $function$
WITH mapping AS MATERIALIZED (
 SELECT m.*, c.id AS connection_id, mv.event_date AS application_date,
   m.metadata->>'basis'='verified_cofrinho_application' AS application_mapping
 FROM public.lts_open_finance_resource_map m
 JOIN public.lts_open_finance_connection c
  ON c.user_id=m.user_id AND c.provider=m.provider
  AND c.provider_connection_ref=m.item_id AND c.institution_code='341'
 LEFT JOIN public.lts_liquidity_movement mv ON mv.user_id=m.user_id
  AND mv.id::text=m.metadata->>'movement_id' AND mv.status='active'
  AND mv.movement_type='application' AND mv.metadata->>'investment_id'=m.provider_resource_id
  AND mv.metadata->>'purchase_provider_record_id'=m.metadata->>'purchase_provider_record_id'
 WHERE m.user_id=p_user_id AND m.provider='pluggy' AND m.resource_type='investment'
 AND m.local_target='itau_cofrinhos' AND p_date IS NOT NULL
), expected AS MATERIALIZED (
 SELECT count(*) AS n,count(DISTINCT connection_id) AS connections,
 count(DISTINCT provider_resource_id) AS identities,
 bool_and(CASE WHEN application_mapping THEN reconciliation_status='verified'
  AND application_date IS NOT NULL ELSE true END) AS purchase_links_valid,
 bool_and(reconciliation_status='verified'
  AND jsonb_typeof(metadata->'itau_cofrinhos_total')='number'
  AND jsonb_typeof(metadata->'component_net_valuation')='number') FILTER (WHERE application_mapping IS NOT TRUE) AS reviewed,
 sum(CASE WHEN application_mapping IS NOT TRUE AND jsonb_typeof(metadata->'component_net_valuation')='number'
  THEN (metadata->>'component_net_valuation')::numeric END) AS reviewed_components,
 min(CASE WHEN application_mapping IS NOT TRUE AND jsonb_typeof(metadata->'itau_cofrinhos_total')='number'
  THEN (metadata->>'itau_cofrinhos_total')::numeric END) AS reviewed_total_min,
 max(CASE WHEN application_mapping IS NOT TRUE AND jsonb_typeof(metadata->'itau_cofrinhos_total')='number'
  THEN (metadata->>'itau_cofrinhos_total')::numeric END) AS reviewed_total_max
 FROM mapping
), selected AS (
 SELECT r.id AS run_id,r.started_at,r.finished_at,q.*
 FROM public.lts_open_finance_sync_run r
 CROSS JOIN expected e
 CROSS JOIN LATERAL (
  SELECT count(*) AS n,count(DISTINCT m.provider_resource_id) AS identities,bool_and(v.valid) AS valid,
   sum(v.available) AS amount,
   coalesce(min(v.source_at) FILTER(WHERE v.status='ACTIVE'),max(v.source_at)) AS source_at,
   max(v.source_at) FILTER(WHERE v.status='ACTIVE')-
    min(v.source_at) FILTER(WHERE v.status='ACTIVE') AS active_time_spread,
   max(o.observed_at) AS observed_at,
   jsonb_agg(jsonb_build_object('code',m.fingerprint,'provider_id',m.provider_resource_id,
    'net_brl',v.net,'available_brl',v.available,'gross_brl',o.raw_payload->'amount','tax_brl',o.raw_payload->'taxes',
    'status',v.status,'source_updated_at',v.source_at,'observed_at',o.observed_at,
    'observation_id',o.id,'raw_hash',o.raw_hash) ORDER BY m.provider_resource_id) AS components
  FROM mapping m
  JOIN public.lts_open_finance_observation o
   ON o.sync_run_id=r.id AND o.user_id=p_user_id AND o.connection_id=m.connection_id
   AND o.resource_type='investment'
   AND o.provider_record_id=m.item_id||':'||m.provider_resource_id
  CROSS JOIN LATERAL (
   SELECT o.raw_payload->>'status' AS status,
    CASE WHEN jsonb_typeof(o.raw_payload->'balance')='number'
     THEN (o.raw_payload->>'balance')::numeric END AS net,
    CASE WHEN pg_input_is_valid(o.raw_payload->>'updatedAt','timestamp with time zone')
     THEN (o.raw_payload->>'updatedAt')::timestamptz END AS source_at
  ) x
  CROSS JOIN LATERAL (
   SELECT x.*, CASE WHEN EXISTS (SELECT 1 FROM mapping a WHERE a.application_mapping
       AND a.application_date<=(r.started_at AT TIME ZONE 'America/Sao_Paulo')::date)
      AND jsonb_typeof(o.raw_payload->'amountWithdrawal')='number'
      THEN least(x.net,(o.raw_payload->>'amountWithdrawal')::numeric) ELSE x.net END AS available,
    coalesce(o.raw_payload->>'id'=m.provider_resource_id
     AND o.raw_payload->>'itemId'=m.item_id
     AND o.raw_payload->>'currencyCode'='BRL'
     AND x.status IN('ACTIVE','TOTAL_WITHDRAWAL') AND x.net>=0
     AND x.source_at IS NOT NULL AND x.source_at<=o.observed_at
     AND o.observed_at<least(statement_timestamp(),
       (p_date+1)::timestamp AT TIME ZONE 'America/Sao_Paulo')
     AND CASE WHEN jsonb_typeof(o.raw_payload->'amountWithdrawal')='number'
       THEN (o.raw_payload->>'amountWithdrawal')::numeric>=0 ELSE m.application_mapping IS NOT TRUE END
     AND (x.status='TOTAL_WITHDRAWAL' AND x.net=0
       OR x.status='ACTIVE' AND CASE WHEN m.application_mapping THEN
         o.raw_payload->>'subtype'='CDB' AND left(o.raw_payload->>'purchaseDate',10)=m.application_date::text
         ELSE trim(o.raw_payload->>'code')=m.fingerprint END)
     AND o.normalized_payload->>'amount_semantics'='net_valuation'
     AND jsonb_typeof(o.normalized_payload->'net_valuation')='number'
     AND CASE WHEN jsonb_typeof(o.normalized_payload->'net_valuation')='number'
       THEN (o.normalized_payload->>'net_valuation')::numeric=x.net ELSE false END,false) AS valid
  ) v
  WHERE m.connection_id=r.connection_id
   AND (m.application_mapping IS NOT TRUE OR m.application_date<=(r.started_at AT TIME ZONE 'America/Sao_Paulo')::date)
 ) q
 WHERE r.user_id=p_user_id AND r.status='success'
 AND r.connection_id IN(SELECT connection_id FROM mapping)
 AND r.started_at<least(statement_timestamp(),
   (p_date+1)::timestamp AT TIME ZONE 'America/Sao_Paulo')
 AND r.finished_at<least(statement_timestamp(),
   (p_date+1)::timestamp AT TIME ZONE 'America/Sao_Paulo')
 AND e.n>0 AND e.connections=1 AND e.identities=e.n AND e.reviewed
 AND e.reviewed_components=e.reviewed_total_min AND e.reviewed_total_min=e.reviewed_total_max
 AND e.purchase_links_valid AND q.n=q.identities AND q.valid
 AND q.n=(SELECT count(*) FROM mapping m WHERE m.application_mapping IS NOT TRUE
       OR m.application_date<=(r.started_at AT TIME ZONE 'America/Sao_Paulo')::date)
 -- A partial post-purchase run is unusable. The preceding complete day's
 -- position rolls forward through the independently reconciled bank movement.
 AND coalesce(q.active_time_spread<=interval '5 minutes',true)
 ORDER BY r.started_at DESC,r.id DESC LIMIT 1
)
SELECT coalesce((SELECT jsonb_build_object('has_position',true,
 'source_kind','verified_open_finance_components','snapshot_date',(source_at AT TIME ZONE 'America/Sao_Paulo')::date,
 'snapshot_at',source_at,'snapshot_brl',amount,'source_observed_at',observed_at,
 'source_run_id',run_id,'components',components,
 'source_date_field_used',false,'same_complete_collection',true)
 FROM selected),jsonb_build_object('has_position',false,
 'source_kind','verified_open_finance_components','snapshot_brl',NULL));
$function$;

DO $patch$
DECLARE body text:=pg_get_functiondef('public.lts_open_finance_stage_batch_core_v403(uuid,uuid,uuid,jsonb,text[])'::regprocedure);
        original text:=$old$  classification:=x->'reconciliation'->>'classification';$old$;
        replacement text:=$new$  -- A verified purchase's trade date is a business date encoded at UTC midnight.
  -- Checking transaction instants keep the bank's local-time treatment.
  IF x->>'resource_type'='investment_transaction' AND c.institution_code='341'
    AND x#>>'{raw_payload,type}'='BUY'
    AND x#>>'{raw_payload,tradeDate}' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T00:00:00(\.0+)?Z$'
    AND EXISTS (SELECT 1 FROM public.lts_open_finance_resource_map m
      WHERE m.user_id=p_user_id AND m.provider='pluggy' AND m.item_id=c.provider_connection_ref
      AND m.resource_type='investment' AND m.local_target='itau_cofrinhos' AND m.reconciliation_status='verified'
      AND m.provider_resource_id=x#>>'{normalized_payload,investment_id}'
      AND m.metadata->>'purchase_provider_record_id'=x->>'provider_record_id') THEN
    x:=jsonb_set(jsonb_set(x,'{posting_date}',to_jsonb(left(x#>>'{raw_payload,tradeDate}',10))),
      '{normalized_payload,date}',to_jsonb(left(x#>>'{raw_payload,tradeDate}',10)));
  END IF;
  classification:=x->'reconciliation'->>'classification';$new$;
BEGIN
 IF strpos(body,replacement)>0 THEN RETURN; END IF;
 IF strpos(body,original)=0 THEN RAISE EXCEPTION 'Unexpected definition for public.lts_open_finance_stage_batch_core_v403(uuid,uuid,uuid,jsonb,text[])'; END IF;
 EXECUTE replace(body,original,replacement);
END
$patch$;

DO $patch$
DECLARE body text:=pg_get_functiondef('public.lts_account_reminder_snapshot_v387()'::regprocedure);
        original text:=$old$ SELECT as_of_date,value_brl,is_available_now INTO doc_date,doc_amount,doc_available
 FROM public.asset_positions WHERE user_id=u AND asset_name='Cofrinho Itaú'AND asset_type='cash_investment'AND as_of_date<=current_date
 ORDER BY as_of_date DESC,created_at DESC,id DESC LIMIT 1;$old$;
        replacement text:=$new$ SELECT (v.j->>'snapshot_date')::date,(v.j->>'available_brl')::numeric,
  coalesce((v.j->>'complete')::boolean,false) AND a.is_available_now
 INTO doc_date,doc_amount,doc_available
 FROM (SELECT public.lts_cofrinho_composition_v399(u,current_date) AS j) v
 CROSS JOIN LATERAL (SELECT ap.is_available_now FROM public.asset_positions ap
  WHERE ap.user_id=u AND ap.asset_type='cash_investment' AND ap.asset_name='Cofrinho Itaú'
   AND ap.as_of_date<=current_date ORDER BY ap.as_of_date DESC,ap.created_at DESC,ap.id DESC LIMIT 1) a;$new$;
BEGIN
 IF strpos(body,replacement)>0 THEN RETURN; END IF;
 IF strpos(body,original)=0 THEN RAISE EXCEPTION 'Unexpected definition for public.lts_account_reminder_snapshot_v387()'; END IF;
 EXECUTE replace(body,original,replacement);
END
$patch$;

DO $patch$
DECLARE body text:=pg_get_functiondef('public.lts_v229_expense_rows(uuid,date,date)'::regprocedure);
        original text:=$old$AND NOT EXISTS(SELECT 1 FROM lts_product_refresh_private_v415.documented_own_out_v450(p_user_id) own_out$old$;
        replacement text:=$new$AND NOT EXISTS(SELECT 1 FROM public.lts_liquidity_movement m
 WHERE m.user_id=p_user_id AND m.status='active' AND m.movement_type='application'
 AND r.source_table='lts_open_finance_staging' AND r.source_ref=m.metadata->>'bank_staging_id'
 AND r.event_date=m.event_date AND r.amount=-m.bank_delta_brl)
AND NOT EXISTS(SELECT 1 FROM lts_product_refresh_private_v415.documented_own_out_v450(p_user_id) own_out$new$;
BEGIN
 IF strpos(body,replacement)>0 THEN RETURN; END IF;
 IF strpos(body,original)=0 THEN RAISE EXCEPTION 'Unexpected definition for public.lts_v229_expense_rows(uuid,date,date)'; END IF;
 EXECUTE replace(body,original,replacement);
END
$patch$;
