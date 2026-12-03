-- Source-specific recurring obligations share the unpaid cash lifecycle.
CREATE OR REPLACE FUNCTION lts_cash_private_v505.unpaid_bank_commitments(u uuid, asof date)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $due$
 WITH cfg AS MATERIALIZED (SELECT lts_recurring_private_v469.owner_plan(u)->'recurrence_policy_v479' p),
 commitments AS MATERIALIZED(
 SELECT lts_recurring_private_v469.bank_commitments_v479(
   jsonb_build_object('horizon_end',asof,'events','[]'::jsonb),'[]'::jsonb,
   lts_recurring_private_v469.posted_bank_v479(u,asof,p),asof,p) j FROM cfg WHERE p IS NOT NULL
 )
 SELECT coalesce(jsonb_agg(x),'[]') FROM commitments,jsonb_array_elements(j->'events')x
 WHERE (x->>'original_date')::date<=asof
$due$;
REVOKE ALL ON FUNCTION lts_cash_private_v505.unpaid_bank_commitments(uuid,date) FROM PUBLIC,anon,authenticated,service_role;

DO $patch$
DECLARE p regprocedure:='lts_recurring_private_v469.bank_commitments_v479(jsonb,jsonb,jsonb,date,jsonb)'::regprocedure; def text; prior text; next text;
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=p)='dfa6c57fc921f4a1bdcdf870d5f1eebe' THEN RETURN;END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=p)<>'6a6752d94b0a180bd10dadbf2c710084' THEN RAISE EXCEPTION 'Unexpected reconciliation predecessor %',p;END IF;
 def:=pg_get_functiondef(p);
 prior:=$old$cash_day:=greatest(original,asof+1);$old$;next:=$new$cash_day:=original;$new$;
 IF strpos(def,prior)=0 OR strpos(substr(def,strpos(def,prior)+length(prior)),prior)>0 THEN RAISE EXCEPTION 'Non-unique change %',p;END IF;
 def:=replace(def,prior,next);
 prior:=$old$CASE WHEN original<=asof THEN 'confirmed_recurring_overdue' ELSE 'owner_confirmed_recurring' END$old$;next:=$new$CASE WHEN original<asof THEN 'confirmed_recurring_overdue' WHEN original=asof THEN 'confirmed_recurring_due' ELSE 'owner_confirmed_recurring' END$new$;
 IF strpos(def,prior)=0 OR strpos(substr(def,strpos(def,prior)+length(prior)),prior)>0 THEN RAISE EXCEPTION 'Non-unique change %',p;END IF;
 def:=replace(def,prior,next);
 EXECUTE def;
END $patch$;

DO $patch$
DECLARE p regprocedure:='public.lts_corrected_cashflow_operational_v1(uuid,date,date)'::regprocedure; def text; prior text; next text;
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=p)='6827c3c983b7d74e6be2a9e858898f27' THEN RETURN;END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=p)<>'ea24950a71ecadd5e04b4cdf8da5148c' THEN RAISE EXCEPTION 'Unexpected reconciliation predecessor %',p;END IF;
 def:=pg_get_functiondef(p);
 prior:=$old$WHERE x.event_date BETWEEN p_from AND p_to;$old$;next:=$new$WHERE x.event_date BETWEEN p_from AND p_to
 AND (coalesce(x.original_date,x.event_date)>current_date OR x.confidence IS NULL OR x.confidence NOT IN ('confirmed_recurring_due','confirmed_recurring_overdue'));$new$;
 IF strpos(def,prior)=0 OR strpos(substr(def,strpos(def,prior)+length(prior)),prior)>0 THEN RAISE EXCEPTION 'Non-unique change %',p;END IF;
 def:=replace(def,prior,next);
 EXECUTE def;
END $patch$;

DO $patch$
DECLARE p regprocedure:='public.lts_pending_projections_v233(uuid)'::regprocedure; def text; prior text; next text;
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=p)='4ec492e9bd4eb4c8f8102209d4ca3766' THEN RETURN;END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=p)<>'0e453d31393b78844ec9162f7288f4eb' THEN RAISE EXCEPTION 'Unexpected reconciliation predecessor %',p;END IF;
 def:=pg_get_functiondef(p);
 prior:=$old$), candidates AS MATERIALIZED ($old$;next:=$new$), confirmed AS MATERIALIZED (
 SELECT p FROM jsonb_array_elements(lts_cash_private_v505.unpaid_bank_commitments(p_user_id,current_date))p
), candidates AS MATERIALIZED ($new$;
 IF strpos(def,prior)=0 OR strpos(substr(def,strpos(def,prior)+length(prior)),prior)>0 THEN RAISE EXCEPTION 'Non-unique change %',p;END IF;
 def:=replace(def,prior,next);
 prior:=$old$'documented_expected','documented_open','documented_projected_snapshot') OR q.unposted)$old$;next:=$new$'documented_expected','documented_open','documented_closed','documented_projected_snapshot') OR q.unposted)
 UNION ALL SELECT p FROM confirmed WHERE NOT EXISTS(
  SELECT FROM operational op,jsonb_array_elements(op.payload) b WHERE b->>'event_date'=p->>'original_date'
   AND b->>'account'=p->>'account' AND (b->>'signed_amount')::numeric=(p->>'signed_amount')::numeric
   AND (b->>'source_ref'=p->>'source_ref' OR (b->>'source'='legacy_fix86' AND split_part(p->>'description',' · pagamento a confirmar',1)=b->>'description'))
 )$new$;
 IF strpos(def,prior)=0 OR strpos(substr(def,strpos(def,prior)+length(prior)),prior)>0 THEN RAISE EXCEPTION 'Non-unique change %',p;END IF;
 def:=replace(def,prior,next);
 prior:=$old$AND (x->>'event_date')::date<current_date
 AND EXISTS(SELECT 1 FROM public.financial_events fe$old$;next:=$new$AND (x->>'event_date')::date<=current_date
 AND EXISTS(SELECT 1 FROM public.financial_events fe$new$;
 IF strpos(def,prior)=0 THEN RAISE EXCEPTION 'Expected projection filter';END IF; def:=replace(def,prior,next);
 EXECUTE def;
END $patch$;
DO $revision$
DECLARE p regprocedure:='public.lts_flow_read_source_key_v247(uuid)'::regprocedure;def text;
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=p)='8d6536aec1452f7f8c284d8aea43db6b' THEN RETURN;END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=p)<>'fecd9be7636a200f1700940a01725be6' THEN RAISE EXCEPTION 'Unexpected cache key revision'; END IF;
 def:=replace(pg_get_functiondef(p),'flow-key-v293:','flow-key-v505:');
 def:=replace(def,':schedules-v293:',':due-cash-v505:schedules-v293:');
 EXECUTE def;
END $revision$;
