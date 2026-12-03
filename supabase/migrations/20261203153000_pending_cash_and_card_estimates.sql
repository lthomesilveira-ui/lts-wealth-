-- Apply the same reconciliation result to the due-day ledger and to the review list.
-- Owner instructions are private production data, never migration constants.
CREATE SCHEMA IF NOT EXISTS lts_cash_private_v505;
REVOKE ALL ON SCHEMA lts_cash_private_v505 FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA lts_cash_private_v505 TO service_role;
CREATE TABLE IF NOT EXISTS lts_cash_private_v505.card_estimate(
 user_id uuid NOT NULL, estimate_key text NOT NULL, family text NOT NULL, cycle_month date NOT NULL,
 probable_due date NOT NULL, amount numeric(14,2) NOT NULL CHECK(amount>0), label text NOT NULL,
 category text NOT NULL, beneficiary text, memo text, matched_source_id uuid, active boolean NOT NULL DEFAULT true,
 PRIMARY KEY(user_id,estimate_key), CHECK(date_trunc('month',cycle_month)::date=cycle_month)
);
ALTER TABLE lts_cash_private_v505.card_estimate ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON lts_cash_private_v505.card_estimate FROM PUBLIC,anon,authenticated;
GRANT SELECT ON lts_cash_private_v505.card_estimate TO service_role;

CREATE OR REPLACE FUNCTION lts_cash_private_v505.with_estimates(u uuid, snapshot jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' AS $fn$
DECLARE est record; card jsonb; cy jsonb; item jsonb; cpos integer; ypos integer; path text[]; doc boolean;
BEGIN
 FOR est IN SELECT * FROM lts_cash_private_v505.card_estimate WHERE user_id=u AND active ORDER BY estimate_key LOOP
  SELECT x,n-1 INTO card,cpos FROM jsonb_array_elements(snapshot->'cards') WITH ORDINALITY a(x,n)
    WHERE x->>'family'=est.family;
  SELECT x,n-1 INTO cy,ypos FROM jsonb_array_elements(card->'cycles') WITH ORDINALITY a(x,n) WHERE x->>'month'=est.cycle_month::text;
  IF cy IS NULL OR cy->>'amount' IS NULL OR cy->>'complete'='false' OR cy->>'payment_status'='paid'
   OR EXISTS(SELECT FROM jsonb_array_elements(cy->'items') i WHERE i->>'owner_estimate_key'=est.estimate_key)
   THEN CONTINUE; END IF;
  SELECT EXISTS(SELECT FROM public.lts_current_received_card_bills_v263(u) b WHERE b.family=est.family AND b.reference_month=est.cycle_month) INTO doc;
  IF doc OR cy->>'basis' IN ('bank_document_composition','bank_email_closed_statement','open_finance_invoice_v263') THEN CONTINUE; END IF;
  -- A received, plausibly matching charge takes precedence in cash. Ambiguity
  -- is surfaced for review and never creates a second cash charge or a match by amount.
  IF EXISTS(SELECT FROM jsonb_array_elements(cy->'items') i WHERE i->>'provider_status' IS DISTINCT FROM 'PROJECTED'
     AND (i->>'source_id'=est.matched_source_id::text OR ((i->>'amount')::numeric BETWEEN est.amount*.97 AND est.amount*1.03
       AND lower(i->>'category')=lower(est.category) AND coalesce(i->>'beneficiary',i->>'center_cost','')=coalesce(est.beneficiary,'')))) THEN
   cy:=cy||jsonb_build_object('owner_estimate_review',est.estimate_key);
  ELSE
   item:=jsonb_build_object('owner_estimate_key',est.estimate_key,'description',est.label,'amount',est.amount,
    'category',est.category,'beneficiary',est.beneficiary,'reference_month',est.cycle_month,'due_date',est.probable_due,
    'provider_status','PROJECTED','projection_basis','owner_estimate','memo',est.memo);
   cy:=cy||jsonb_build_object('amount',(cy->>'amount')::numeric+est.amount,'items',coalesce(cy->'items','[]')||jsonb_build_array(item),
    'due_date',est.probable_due,'due_date_estimated',true,'owner_estimate',true,'item_count',jsonb_array_length(coalesce(cy->'items','[]'))+1,
    'basis','owner_estimate_and_known_items','estimated_component_amount',est.amount);
  END IF;
  path:=ARRAY['cards',cpos::text,'cycles',ypos::text];snapshot:=jsonb_set(snapshot,path,cy);
 END LOOP;
 RETURN snapshot;
END $fn$;

-- Yesterday's unpaid items reserve cash on the operational opening. Their
-- original dates remain in the exceptions list; bank history is untouched.
CREATE OR REPLACE FUNCTION lts_cash_private_v505.reserve_overdue(f jsonb, asof_day date)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $fn$
DECLARE pending jsonb:=f#>'{observed_bank_movements,pending_projections}'; d jsonb; idx integer; b text;
 adjustment numeric; total numeric:=0; k text; bank jsonb; cols jsonb;
BEGIN
 IF NOT EXISTS(SELECT FROM jsonb_array_elements(pending) x WHERE x->>'event_date'<asof_day::text AND (x->>'signed_amount')::numeric<0) THEN RETURN f; END IF;
 SELECT x,n-1 INTO d,idx FROM jsonb_array_elements(f#>'{current_future,days}') WITH ORDINALITY rows(x,n) WHERE x->>'date'=asof_day::text;
 IF d IS NULL OR d ? 'overdue_reserved' THEN RETURN f; END IF;
 FOREACH b IN ARRAY ARRAY['Itaú','Bradesco','C6'] LOOP
  SELECT sum((x->>'signed_amount')::numeric) INTO adjustment FROM jsonb_array_elements(pending)x
   WHERE x->>'account'=b AND x->>'event_date'<asof_day::text AND (x->>'signed_amount')::numeric<0
   AND NOT coalesce((x->>'bank_confirmed')::boolean,false) AND NOT coalesce((x->>'is_suppressed')::boolean,false);
  IF adjustment IS NULL THEN CONTINUE; END IF;
  total:=total+adjustment;bank:=d->b;
  FOREACH k IN ARRAY ARRAY['opening_balance','balance','operational_balance'] LOOP
   IF bank->>k IS NOT NULL THEN bank:=jsonb_set(bank,ARRAY[k],to_jsonb((bank->>k)::numeric+adjustment)); END IF;
  END LOOP;
  d:=jsonb_set(d,ARRAY[b],bank||jsonb_build_object('overdue_reserved',adjustment,'balance_certified',false));
 END LOOP;
 IF total=0 THEN RETURN f; END IF;
 cols:=d->'fix86_columns';
 FOREACH k IN ARRAY ARRAY['saldo_anterior','saldo_anterior_operacional','saldo_final','saldo_final_operacional','saldo_apos_d0_1','liq_d0_1','posicao_antes_rsus','saldo_apos_rsu','disponivel_total','posicao_curto_prazo','saldo_apos_fgts','saldo_apos_fgts_documental','posicao_economica_total'] LOOP
  IF cols->>k IS NOT NULL THEN cols:=jsonb_set(cols,ARRAY[k],to_jsonb((cols->>k)::numeric+total));END IF;
 END LOOP;
 d:=d||jsonb_build_object('overdue_reserved',total,'fix86_columns',cols,'Consolidado',(d->'Consolidado')||jsonb_build_object('bank_balance',cols->'saldo_final','balance_certified',false));
 RETURN jsonb_set(f,ARRAY['current_future','days',idx::text],d);
END $fn$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA lts_cash_private_v505 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA lts_cash_private_v505 TO service_role;
DO $install$
DECLARE def text; target regprocedure; claimed text; old text; replacement text;
BEGIN
 FOR target,claimed IN SELECT * FROM (VALUES ('public.lts_flow_cache_pre_v240(uuid,date,date)'::regprocedure,'bbb33e59df71d8300fa72b7852925bef'),('public.lts_browser_flow_pre_v238(date,date)'::regprocedure,'a0b090275b496793b54d1e5e8f4b35c3')) v(signature,hash) LOOP
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=target) IN (('88393dfb6f3c0454b29b3ea00f12f39e'),('3560e132fb2f561c0baa7a42e84efac8')) THEN CONTINUE; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=target)<>claimed THEN RAISE EXCEPTION 'Unexpected predecessor for %',target;END IF;
 def:=pg_get_functiondef(target);
 old:=$before$ -- The exact unpaid invoice already retained above is the same forecast,
 -- not another cash movement in the pending-review presentation lane.
 SELECT coalesce(jsonb_agg(x),'[]') INTO pending_predictions
 FROM jsonb_array_elements(pending_predictions) x
 WHERE NOT (x->>'source'='card_invoice'
  AND (x->>'event_date')::date=current_date
  AND EXISTS(SELECT 1 FROM jsonb_array_elements(recent) kept
   WHERE kept->>'source'='card_invoice'
    AND coalesce((kept->>'unposted_current_projection')::boolean,false)
    AND kept->>'source_ref'=x->>'source_ref'
    AND kept->>'account'=x->>'account'
    AND kept->>'event_date'=x->>'event_date'
    AND (kept->>'signed_amount')::numeric=(x->>'signed_amount')::numeric));
 SELECT coalesce(jsonb_agg(x),'[]') INTO recent FROM jsonb_array_elements(recent) x
  WHERE coalesce((x->>'bank_confirmed')::boolean,false)
  OR (x->>'source'='card_invoice' AND coalesce((x->>'unposted_current_projection')::boolean,false) AND (x->>'event_date')::date=current_date)
  OR (coalesce(x->>'confidence','') NOT IN ('legacy_projection_adjusted','documented_scheduled','documented_expected','documented_open','documented_projected_snapshot') AND NOT coalesce((x->>'unposted_past_projection')::boolean,false))
  OR (x->>'event_date')::date<=(SELECT (anchor_item->>'date')::date FROM jsonb_array_elements(anchors) anchor_item WHERE anchor_item->>'bank'=x->>'account');$before$;replacement:=$after$ -- Use the reconciled pending queue as the source of outstanding obligations.
 WITH due AS MATERIALIZED (
  SELECT x FROM jsonb_array_elements(pending_predictions)x WHERE x->>'event_date'=current_date::text
   AND (x->>'signed_amount')::numeric<0 AND x->>'account' IN ('Bradesco','Itaú','C6')
   AND NOT coalesce((x->>'bank_confirmed')::boolean,false)
   AND NOT coalesce((x->>'is_suppressed')::boolean,false)
 ), merged AS (
  SELECT r.item AS x FROM jsonb_array_elements(recent)r(item) WHERE NOT EXISTS(
   SELECT FROM due p WHERE p.x->>'source'=r.item->>'source' AND p.x->>'source_ref'=r.item->>'source_ref'
   AND p.x->>'event_date'=r.item->>'event_date' AND p.x->>'account'=r.item->>'account'
   AND (p.x->>'signed_amount')::numeric=(r.item->>'signed_amount')::numeric)
  UNION ALL SELECT x||jsonb_build_object('unposted_current_projection',true,'cash_state','forecast','payment_label','Previsto, aguardando débito') FROM due
 ) SELECT coalesce(jsonb_agg(x),'[]') INTO recent FROM merged;
 SELECT coalesce(jsonb_agg(x),'[]') INTO pending_predictions FROM jsonb_array_elements(pending_predictions)x
 WHERE NOT EXISTS(SELECT FROM jsonb_array_elements(recent)k WHERE coalesce((k->>'unposted_current_projection')::boolean,false)
  AND k->>'source'=x->>'source' AND k->>'source_ref'=x->>'source_ref' AND k->>'event_date'=x->>'event_date'
  AND k->>'account'=x->>'account' AND (k->>'signed_amount')::numeric=(x->>'signed_amount')::numeric);
 SELECT coalesce(jsonb_agg(x),'[]') INTO recent FROM jsonb_array_elements(recent) x
  WHERE coalesce((x->>'bank_confirmed')::boolean,false)
  OR (coalesce((x->>'unposted_current_projection')::boolean,false) AND (x->>'event_date')::date=current_date)
  OR (coalesce(x->>'confidence','') NOT IN ('legacy_projection_adjusted','documented_scheduled','documented_expected','documented_open','documented_projected_snapshot') AND NOT coalesce((x->>'unposted_past_projection')::boolean,false))
  OR (x->>'event_date')::date<=(SELECT (anchor_item->>'date')::date FROM jsonb_array_elements(anchors) anchor_item WHERE anchor_item->>'bank'=x->>'account');$after$;
 IF strpos(def,old)=0 OR strpos(substr(def,strpos(def,old)+length(old)),old)>0 THEN RAISE EXCEPTION 'Patch target ambiguous %',target;END IF;
 def:=replace(def,old,replacement);
 EXECUTE def;
 END LOOP;
END $install$;

DO $install$
DECLARE def text; target regprocedure; claimed text; old text; replacement text;
BEGIN
 FOR target,claimed IN SELECT * FROM (VALUES ('public.lts_flow_observed_position_guard_v1(jsonb,date)'::regprocedure,'455da7148f0caa29f2f13d12bb06f9b6')) v(signature,hash) LOOP
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=target) IN (('74c73a2886a2d70321caa46061115b27')) THEN CONTINUE; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=target)<>claimed THEN RAISE EXCEPTION 'Unexpected predecessor for %',target;END IF;
 def:=pg_get_functiondef(target);
 old:=$before$IF f->'cash_position_guard' IS NULL THEN RETURN p_flow; END IF;$before$;replacement:=$after$IF f->'cash_position_guard' IS NULL THEN RETURN lts_cash_private_v505.reserve_overdue(p_flow,p_today); END IF;$after$;
 IF strpos(def,old)=0 OR strpos(substr(def,strpos(def,old)+length(old)),old)>0 THEN RAISE EXCEPTION 'Patch target ambiguous %',target;END IF;
 def:=replace(def,old,replacement);
 old:=$before$RETURN jsonb_set(f,'{current_future,days}',to_jsonb(day_rows_v256));$before$;replacement:=$after$RETURN lts_cash_private_v505.reserve_overdue(jsonb_set(f,'{current_future,days}',to_jsonb(day_rows_v256)),p_today);$after$;
 IF strpos(def,old)=0 OR strpos(substr(def,strpos(def,old)+length(old)),old)>0 THEN RAISE EXCEPTION 'Patch target ambiguous %',target;END IF;
 def:=replace(def,old,replacement);
 EXECUTE def;
 END LOOP;
END $install$;

DO $install$
DECLARE def text; target regprocedure; claimed text; old text; replacement text;
BEGIN
 FOR target,claimed IN SELECT * FROM (VALUES ('public.lts_card_cycles_v226(uuid)'::regprocedure,'184d4b92dedae6df24c54ce6715ea713')) v(signature,hash) LOOP
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=target) IN (('758e54aa7bc2127c154f507e9b9a1c17')) THEN CONTINUE; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=target)<>claimed THEN RAISE EXCEPTION 'Unexpected predecessor for %',target;END IF;
 def:=pg_get_functiondef(target);
 old:=$before$ PERFORM set_config('lts.card_cycles_memo_v442'$before$;replacement:=$after$ result:=lts_cash_private_v505.with_estimates(p_user_id,result);
 PERFORM set_config('lts.card_cycles_memo_v442'$after$;
 IF strpos(def,old)=0 OR strpos(substr(def,strpos(def,old)+length(old)),old)>0 THEN RAISE EXCEPTION 'Patch target ambiguous %',target;END IF;
 def:=replace(def,old,replacement);
 EXECUTE def;
 END LOOP;
END $install$;

DO $install$
DECLARE def text; target regprocedure; claimed text; old text; replacement text;
BEGIN
 FOR target,claimed IN SELECT * FROM (VALUES ('public.lts_prepared_card_cycles_v307(uuid)'::regprocedure,'263e676fc71488fb4648c10647ce599b')) v(signature,hash) LOOP
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=target) IN (('e71b9a63a7f7b060b8b383db1525d155')) THEN CONTINUE; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=target)<>claimed THEN RAISE EXCEPTION 'Unexpected predecessor for %',target;END IF;
 def:=pg_get_functiondef(target);
 old:=$before$THEN RETURN cycles; END IF;$before$;replacement:=$after$THEN RETURN lts_cash_private_v505.with_estimates(p_user_id,cycles); END IF;$after$;
 IF strpos(def,old)=0 OR strpos(substr(def,strpos(def,old)+length(old)),old)>0 THEN RAISE EXCEPTION 'Patch target ambiguous %',target;END IF;
 def:=replace(def,old,replacement);
 EXECUTE def;
 END LOOP;
END $install$;

