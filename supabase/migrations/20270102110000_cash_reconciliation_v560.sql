-- Read-only contract. Bank balances are snapshots, never future debits.
-- A pending event can appear in history, reminders and the current projection.
-- Use only prior outstanding items plus today's unposted events, once per identity.
CREATE OR REPLACE FUNCTION lts_cash_private_v505.reconcile_today_v560(
  p_user uuid, p_payload jsonb, p_day date
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE
  f jsonb:=p_payload->'flow'; a jsonb:=f->'projected_operational_anchor';
  day_row jsonb; scope jsonb; b text; rows jsonb:='[]'::jsonb; items jsonb;
  observed numeric; closing numeric; prior_net numeric; today_net numeric; diff numeric;
  sum_observed numeric:=0; sum_projected numeric:=0; sum_due numeric:=0;
  gross numeric:=0; valid boolean:=true; source_ok boolean; history_delta numeric;
  total numeric; recon jsonb; final_ok boolean;
BEGIN
  IF a IS NULL OR a->>'as_of' IS DISTINCT FROM p_day::text
     OR f#>>'{current_future,days,0,date}' IS DISTINCT FROM p_day::text
     OR (f->>'from')::date>p_day OR (f->>'to')::date<p_day THEN RETURN p_payload; END IF;
  day_row:=f#>'{current_future,days,0}';
  total:=coalesce(day_row#>>'{fix86_columns,saldo_final_operacional}',day_row#>>'{fix86_columns,saldo_final}')::numeric;
  -- Lock to the same set of bank accounts as the source snapshot.
  IF jsonb_typeof(a->'per_bank_difference_from_observed') IS DISTINCT FROM 'object' THEN RETURN p_payload; END IF;
  FOR b IN SELECT jsonb_object_keys(a->'per_bank_difference_from_observed') ORDER BY 1 LOOP
    scope:=day_row->b;
    observed:=(scope->>'observed_balance')::numeric;
    closing:=coalesce(scope#>>'{projected_cash,closing}',scope->>'balance')::numeric;
    history_delta:=(scope#>>'{cash_position_guard,position_delta}')::numeric;
    WITH raw AS (
      SELECT e, true AS carried FROM jsonb_array_elements(f#>'{observed_bank_movements,pending_projections}') e
        WHERE e->>'event_date'<p_day::text
      UNION ALL
      SELECT e, false FROM jsonb_array_elements(f#>'{current_future,events}') e
        WHERE e->>'event_date'=p_day::text AND (e->>'unposted_current_projection'='true' OR e->>'cash_state'='forecast')
    ), keyed AS (
      SELECT e->>'source' src,e->>'source_ref' ref,carried,
             public.lts_flow_classification_decision_v1(p_user,e) item
      FROM raw WHERE e->>'account'=b AND coalesce(e->>'bank_confirmed','false')='false'
        AND coalesce(e->>'is_suppressed','false')='false' AND e->>'source'<>'economic_withholding'
    ), uniq AS (
      SELECT src,ref,carried,(jsonb_agg(item)->0) item, count(*) n FROM keyed GROUP BY src,ref,carried
    )
    SELECT coalesce(sum((item->>'signed_amount')::numeric) FILTER(WHERE carried),0),
      coalesce(sum((item->>'signed_amount')::numeric) FILTER(WHERE NOT carried),0),
      coalesce(bool_and(n=1 AND nullif(ref,'') IS NOT NULL AND nullif(src,'') IS NOT NULL AND
                        item->>'signed_amount' IS NOT NULL),true),
      coalesce(jsonb_agg(jsonb_build_object('date',item->>'event_date','description',item->>'description',
        'category',item->>'category','person',item->>'center_cost','amount',(item->>'signed_amount')::numeric,
        'carried',carried) ORDER BY item->>'event_date',src,ref),'[]')
    INTO prior_net,today_net,source_ok,items FROM uniq;
    diff:=round(closing-observed-prior_net-today_net,2);
    valid:=valid AND source_ok AND observed IS NOT NULL AND closing IS NOT NULL AND diff=0
      AND (a#>>ARRAY['per_bank_difference_from_observed',b])::numeric=closing-observed
      AND coalesce((scope#>>'{projected_cash,carried}')::numeric,0)=prior_net
      AND coalesce(scope->>'projection_complete','true')<>'false';
    sum_observed:=sum_observed+observed;
    sum_projected:=sum_projected+closing;
    sum_due:=sum_due+prior_net+today_net;
    gross:=gross+abs(diff);
    rows:=rows||jsonb_build_array(jsonb_build_object('name',b,'observed',observed,'closing',closing,
      'carried',prior_net,'due_today',today_net,'residual',diff,'items',items,'ledger_gap',history_delta));
  END LOOP;
  final_ok:=coalesce(valid AND jsonb_array_length(rows)>0 AND gross=0
    AND total=sum_projected AND (a->>'calculated_day_closing')::numeric=total
    AND (day_row#>>'{Consolidado,bank_balance}')::numeric=total
    AND (a->>'observed_bank_cash')::numeric=sum_observed
    AND coalesce(p_payload->>'source_complete','true')<>'false'
    AND coalesce(f->>'partial','false')<>'true'
    AND coalesce(f#>>'{current_future,complete}','true')<>'false',false);
  recon:=jsonb_build_object('as_of',p_day,'accounts',rows,'observed',sum_observed,'pending_net',sum_due,
     'projected',total,'unexplained',total-sum_observed-sum_due,'reconciled',final_ok,
     'ledger_delta',(day_row#>>'{cash_position_guard,position_delta}')::numeric);
  RETURN jsonb_set(p_payload,'{flow,cash_reconciliation}',recon,true);
END $$;
REVOKE ALL ON FUNCTION lts_cash_private_v505.reconcile_today_v560(uuid,jsonb,date) FROM PUBLIC, anon, authenticated;

-- Wrap both the warm and the cold path, after the existing authentication,
-- classification, investment and card completeness checks. Fail on upstream drift.
DO $install$
DECLARE src text:=pg_get_functiondef('public.lts_browser_flow_v242(date,date)'::regprocedure);
  start_token text:='RETURN lts_cash_private_v505.flow_with_investments_v544(';
  end_token text:=')))),current_date);';
BEGIN
 IF strpos(src,'reconcile_today_v560(')>0 THEN RETURN; END IF;
 IF array_length(string_to_array(src,start_token),1)<>3 OR array_length(string_to_array(src,end_token),1)<>3
    OR strpos(src,'public.lts_browser_assert_user_v1()')=0 THEN RAISE EXCEPTION 'Review upstream flow contract'; END IF;
 EXECUTE replace(replace(src,start_token,'RETURN lts_cash_private_v505.reconcile_today_v560(u,lts_cash_private_v505.flow_with_investments_v544('),end_token,')))),current_date),current_date);');
END $install$;
