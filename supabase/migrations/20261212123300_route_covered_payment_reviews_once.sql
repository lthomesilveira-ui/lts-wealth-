-- A monthly coverage row remains visible while a debit is outstanding.
-- When every outstanding occurrence already has its own actionable payment
-- row, no separate decision on continuing the whole series is required.
DO $fix$
DECLARE
 reader regprocedure := 'public.lts_recurring_future_gap_audit_v6(uuid,date,date)'::regprocedure;
 src text := pg_get_functiondef(reader);
 old_kind text := $old$WHEN c.pending_evidence_periods>0 THEN 'reconciliation_review' ELSE 'covered' END$old$;
 new_kind text := $new$WHEN c.pending_evidence_periods>0 THEN
   CASE WHEN review_as_of=current_date AND NOT EXISTS (
     SELECT 1 FROM jsonb_array_elements(c.period_coverage) period
     CROSS JOIN LATERAL jsonb_array_elements(period->'unconfirmed_evidence') ev
     WHERE period->>'status'='awaiting_payment_evidence'
       AND NOT EXISTS (
         SELECT 1 FROM pending_payments_by_origin p
         WHERE p.ref=ev->>'source_ref' AND p.payment_date=ev->>'date'
           AND p.amount=(ev->>'amount')::numeric
       )
   ) THEN 'payment_review' ELSE 'reconciliation_review' END
 ELSE 'covered' END$new$;
 anchor text := $old$), items AS (
 SELECT jsonb_build_object('key',c.series_key$old$;
 with_payments text := $new$), pending_payments_by_origin AS MATERIALIZED (
 SELECT x->>'source_ref' ref,x->>'event_date' as payment_date,abs((x->>'signed_amount')::numeric) amount
 FROM jsonb_array_elements(public.lts_pending_projections_v233(p_user_id)) x
 WHERE review_as_of=current_date AND x->>'source_ref' IS NOT NULL
), items AS (
 SELECT jsonb_build_object('key',c.series_key$new$;
BEGIN
 IF strpos(src,new_kind)>0 THEN RETURN; END IF;
 IF length(src)-length(replace(src,old_kind,''))<>length(old_kind)
    OR length(src)-length(replace(src,anchor,''))<>length(anchor) THEN
   RAISE EXCEPTION 'Unexpected recurring review routing definition';
 END IF;
 EXECUTE replace(replace(src,anchor,with_payments),old_kind,new_kind);
END;
$fix$;
