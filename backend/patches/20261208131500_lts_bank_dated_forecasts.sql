-- Keep the owner's dated estimate on its linked banking day. Only the ordinary
-- posted-bank matcher may promote a flow row to confirmed.
CREATE OR REPLACE FUNCTION lts_cash_private_v505.dated_estimates(owner_id uuid, rows_in jsonb, positions jsonb)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $fn$
 WITH edits AS MATERIALIZED (
  SELECT m.source_ref, f.event_date due_date, f.amount, a.institution bank, s.id bank_id,
         s.posting_date, s.provider_account_ref, s.description_raw, s.currency
  FROM public.lts_flow_mutation_audit m
  JOIN public.financial_events f ON f.user_id=m.user_id AND coalesce(f.legacy_id,f.id::text)=m.source_ref
  JOIN public.accounts a ON a.user_id=f.user_id AND a.id=f.account_id
  JOIN public.lts_open_finance_staging s ON s.user_id=m.user_id AND s.id::text=m.payload->>'bank_staging_id'
  JOIN LATERAL (
   SELECT o.idempotency_key FROM public.lts_flow_event_operation o
   WHERE o.user_id=m.user_id AND o.target_event_id=f.id AND o.active ORDER BY o.op_seq DESC LIMIT 1
  ) latest ON latest.idempotency_key=m.idempotency_key
  WHERE m.user_id=owner_id AND m.action='edit' AND m.source='current_event'
   AND m.payload->>'confirmation_scope'='forecast_date_only' AND f.is_projection AND NOT f.is_suppressed
   AND f.status='scheduled' AND f.nature='expense' AND f.amount<0 AND s.signed_amount=f.amount
   AND s.institution_name=a.institution AND s.posting_date=m.event_date
   AND s.resource_type='transaction' AND s.currency='BRL'
   AND s.normalized_payload->>'account_type'='CHECKING_ACCOUNT' AND nullif(s.provider_account_ref,'') IS NOT NULL
 ), links AS MATERIALIZED (
  SELECT e.*, count(*) OVER (PARTITION BY e.bank_id) claims, posted.id posted_id, posted.label
  FROM edits e
  LEFT JOIN LATERAL (
   SELECT (array_agg(t.id))[1] id, min(t.description_raw) label
   FROM public.lts_bank_posted_rows_v231(owner_id) t
   WHERE t.user_id=owner_id AND t.institution_name=e.bank AND t.provider_account_ref=e.provider_account_ref
    AND t.resource_type='transaction' AND t.currency=e.currency AND t.provider_deleted_at IS NULL
    AND t.normalized_payload->>'account_type'='CHECKING_ACCOUNT' AND t.normalized_payload->>'status'='POSTED'
    AND t.posting_date=e.posting_date AND t.signed_amount=e.amount
    AND (t.id=e.bank_id OR (t.description_raw=e.description_raw AND e.description_raw ~* 'DOCTO[[:space:]]*:[[:space:]]*[0-9]{4,}'))
    AND EXISTS(SELECT FROM jsonb_array_elements(positions) pos WHERE pos->>'bank'=e.bank
      AND pos#>>'{payload,provider_account_id}'=t.provider_account_ref AND (pos->>'as_of')::timestamptz>=t.occurred_at)
   HAVING count(*)=1
  ) posted ON true
 ), unique_links AS (
  SELECT l.*,count(*) OVER(PARTITION BY posted_id) posted_claims FROM links l
 )
 SELECT CASE WHEN NOT EXISTS(SELECT FROM edits) THEN rows_in ELSE (
  SELECT coalesce(jsonb_agg(CASE
    WHEN l.source_ref IS NULL THEN x
    WHEN l.posted_id IS NOT NULL AND l.posted_claims=1 THEN
     x||jsonb_build_object('open_finance_id',l.posted_id,'description',l.label,'contractual_due_date',l.due_date)
    ELSE x||jsonb_build_object('cash_state','forecast','is_projection',true,'bank_confirmed',false,
      'payment_label','Estimada · aguardando baixa','contractual_due_date',l.due_date)
   END ORDER BY ord),'[]'::jsonb)
  FROM jsonb_array_elements(rows_in) WITH ORDINALITY r(x,ord)
  LEFT JOIN unique_links l ON l.claims=1 AND x->>'source'='current_event' AND x->>'source_ref'=l.source_ref
   AND x->>'event_date'=l.posting_date::text AND x->>'account'=l.bank
   AND (x->>'signed_amount')::numeric=l.amount AND x->>'open_finance_id' IS NULL
   AND NOT coalesce((x->>'bank_confirmed')::boolean,false)
 ) END
$fn$;
REVOKE ALL ON FUNCTION lts_cash_private_v505.dated_estimates(uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated;

DO $patch$
DECLARE reader regprocedure; def text;
 anchor text:='positions:=public.lts_open_finance_checking_positions_v1(u);';
 addition text:='recent:=lts_cash_private_v505.dated_estimates(u,recent,positions);';
BEGIN
 FOREACH reader IN ARRAY ARRAY['public.lts_browser_flow_pre_v238(date,date)'::regprocedure,
                                'public.lts_flow_cache_pre_v240(uuid,date,date)'::regprocedure] LOOP
  def:=pg_get_functiondef(reader);
  IF strpos(def,addition)=0 THEN
   IF strpos(def,anchor)=0 THEN RAISE EXCEPTION 'Unexpected dated bank reader %',reader; END IF;
   EXECUTE replace(def,anchor,anchor||chr(10)||' '||addition);
  END IF;
 END LOOP;
END $patch$;
UPDATE public.lts_read_cache_epoch_v242 SET epoch=epoch+1 WHERE singleton;
