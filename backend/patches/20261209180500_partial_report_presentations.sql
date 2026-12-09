-- Transform each array once. Appending a whole JSONB array per row copies the
-- preceding days/events repeatedly on the multi-year opening range.
CREATE OR REPLACE FUNCTION public.lts_flow_card_completeness_v269(p_payload jsonb, p_cycles jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' SET "TimeZone"='America/Sao_Paulo'
AS $function$
DECLARE
 flow_part jsonb := p_payload#>'{flow,current_future}';
 days jsonb;
 events jsonb;
 unavailable_columns CONSTANT text[] := ARRAY['saidas','saidas_operacionais','saldo_final','saldo_final_operacional',
  'saldo_anterior','saldo_anterior_operacional','saldo_apos_d0_1','liq_d0_1','saldo_apos_rsu',
  'saldo_apos_fgts','saldo_apos_fgts_documental','disponivel_total','posicao_antes_rsus',
  'posicao_curto_prazo','posicao_economica_total'];
BEGIN
 IF p_cycles->>'complete' IS DISTINCT FROM 'false' THEN RETURN p_payload; END IF;
 IF flow_part IS NULL THEN
  RETURN p_payload||jsonb_build_object('complete',false,'incomplete_families',p_cycles->'incomplete_families');
 END IF;
 SELECT coalesce(jsonb_agg(
  CASE WHEN dt >= current_date THEN
   d || jsonb_build_object('projection_complete',false,'incomplete_families',jsonb_build_array('c6'),
    'fix86_columns',f||jsonb_build_object('liq_d30',NULL)||CASE WHEN dt>current_date THEN
     coalesce((SELECT jsonb_object_agg(k,'null'::jsonb) FROM unnest(unavailable_columns) k WHERE f ? k),'{}'::jsonb)
     ELSE '{}'::jsonb END)
   || CASE WHEN dt>current_date THEN
    jsonb_build_object('C6',coalesce(d->'C6','{}'::jsonb)||jsonb_build_object(
     'projection_complete',false,'balance_certified',false,'arithmetic',coalesce(d#>'{C6,arithmetic}','{}'::jsonb)||jsonb_build_object('balanced',false),'balance',NULL,'operational_balance',NULL,'opening_balance',NULL,'net',NULL,'cash_exits',NULL),
     'Consolidado',coalesce(d->'Consolidado','{}'::jsonb)||jsonb_build_object(
     'projection_complete',false,'balance_certified',false,'arithmetic',coalesce(d#>'{Consolidado,arithmetic}','{}'::jsonb)||jsonb_build_object('balanced',false),'bank_balance',NULL,'balance',NULL,'opening_balance',NULL,'net',NULL,'economic_net',NULL),
     'balance_certified',false,'v170_cash_arithmetic',coalesce(d->'v170_cash_arithmetic','{}'::jsonb)||jsonb_build_object('balanced',false),'arithmetic',coalesce(d->'arithmetic','{}'::jsonb)||jsonb_build_object('balanced',false),
     'summary',coalesce(d->'summary','{}'::jsonb)||jsonb_build_object('exits',NULL,'net',NULL,'complete',false,'Consolidado',coalesce(d#>'{summary,Consolidado}','{}'::jsonb)||jsonb_build_object('exits',NULL,'net',NULL,'complete',false)))
    ELSE '{}'::jsonb END
   ELSE d END ORDER BY ord),'[]'::jsonb)
 INTO days FROM jsonb_array_elements(coalesce(flow_part->'days','[]'::jsonb)) WITH ORDINALITY rows(d,ord)
 CROSS JOIN LATERAL (SELECT (d->>'date')::date AS dt,coalesce(d->'fix86_columns','{}'::jsonb) AS f) day_values;

 SELECT coalesce(jsonb_agg(CASE WHEN e->>'source'='card_invoice' AND e->>'account'='C6'
   AND (e->>'event_date')::date>=current_date THEN e||jsonb_build_object(
   'observed_unreconciled_signed_amount',CASE WHEN e ? 'observed_unreconciled_signed_amount' THEN e->'observed_unreconciled_signed_amount' ELSE e->'signed_amount' END,
   'signed_amount',NULL,'complete',false,'uncertainty_reason','card_cycle_identity')
   ELSE e END ORDER BY ord),'[]'::jsonb)
 INTO events FROM jsonb_array_elements(coalesce(flow_part->'events','[]'::jsonb)) WITH ORDINALITY rows(e,ord);

 RETURN jsonb_set(p_payload,'{flow,current_future}',flow_part||jsonb_build_object('days',days,'events',events,'complete',false))
  ||jsonb_build_object('complete',false,'incomplete_families',p_cycles->'incomplete_families',
  'completeness_note','C6 com ciclo ou parcela em conferência. Projeções consolidadas incompletas; posições observadas e demais bancos preservados.');
END
$function$;

CREATE OR REPLACE FUNCTION public.lts_has_card_presentation_v269()
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE headers jsonb; request_path text:=current_setting('request.path',true);
BEGIN
 BEGIN headers:=coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb;
 EXCEPTION WHEN invalid_text_representation THEN RETURN false; END;
 RETURN coalesce(jsonb_typeof(headers)='object' AND headers->>'x-client-info'='lts-wealth-v269-c6-completeness'
 AND request_path=ANY(ARRAY['/rpc/lts_browser_flow_v242','/rpc/lts_browser_card_cycles_v226','/rpc/lts_browser_card_cycles_v229','/rpc/lts_browser_card_detail_v226','/rpc/lts_browser_product_v1']),false)
 OR coalesce(headers->>'x-client-info'='lts-wealth-v516-partial-reports'
 AND request_path=ANY(ARRAY[
  '/rpc/lts_browser_month_overview_v393',
  '/rpc/lts_browser_expenses_v229',
  '/rpc/lts_browser_monthly_v229',
  '/rpc/lts_browser_wealth_detail_v242',
  '/rpc/lts_browser_awards_v178',
  '/rpc/lts_browser_expense_review_queue_v229',
  '/rpc/lts_browser_income_review_queue_v296',
  '/rpc/lts_browser_card_review_queue_v312',
  '/rpc/lts_browser_expense_detail_v374',
  '/rpc/lts_browser_expense_composition_v374',
  '/rpc/lts_browser_expense_scope_detail_v374']),false);
END $function$;

-- Exit before warming a forecast or computing a delivery token.
DO $migration$
DECLARE
 target regprocedure := 'public.lts_cash_alert_snapshot_v377()'::regprocedure;
 anchor text := ' PERFORM public.lts_warm_flow_cache_v245();';
 definition text := pg_get_functiondef(target);
 guard text := $guard$ IF public.lts_c6_completeness_state_v269(u)->>'complete' IS DISTINCT FROM 'true' THEN
  RETURN jsonb_build_object('report',jsonb_build_object('status','incomplete','complete',false),
   'decision',jsonb_build_object('send',false,'reason','incomplete_projection'),'delivery_token',NULL);
 END IF;
$guard$;
BEGIN
 IF strpos(definition,guard)=0 THEN
  IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'Cash alert reader changed'; END IF;
  EXECUTE replace(definition,anchor,guard||anchor);
 END IF;
END $migration$;
