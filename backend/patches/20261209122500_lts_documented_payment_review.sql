-- Prefer a bank-documented occurrence over its recurring estimate in payment review.
DO $migration$
DECLARE
  reader regprocedure := 'public.lts_pending_projections_v233(uuid)'::regprocedure;
  definition text := pg_get_functiondef(reader);
  original text := 'AND (b->>''signed_amount'')::numeric=(p->>''signed_amount'')::numeric';
  replacement text := $condition$AND (
     (b->>'signed_amount')::numeric=(p->>'signed_amount')::numeric
     OR (
       b->>'source'='legacy_fix86' AND p->>'source'='planning_projection_v412'
       AND (b->>'signed_amount')::numeric<0 AND (p->>'signed_amount')::numeric<0
       AND (SELECT count(*) FROM jsonb_array_elements(op.payload) candidate
            WHERE candidate->>'account'=b->>'account' AND candidate->>'event_date'=b->>'event_date'
              AND candidate->>'description'=b->>'description' AND candidate->>'source'='legacy_fix86')=1
       AND EXISTS (
         SELECT FROM public.lts_flow_mutation_audit edit
         JOIN public.lts_open_finance_staging receipt ON receipt.user_id=edit.user_id
           AND edit.idempotency_key='bank-occurrence-value-'||receipt.id::text
         WHERE edit.user_id=p_user_id AND edit.action='edit'
           AND edit.source=b->>'source' AND edit.source_ref=b->>'source_ref'
           AND edit.event_date=(b->>'event_date')::date
           AND (edit.payload->>'amount')::numeric=abs(receipt.signed_amount)
           AND receipt.resource_type='transaction' AND receipt.provider_deleted_at IS NULL
           AND receipt.currency='BRL' AND receipt.institution_code=CASE b->>'account'
             WHEN 'Itaú' THEN '341' WHEN 'Bradesco' THEN '237' WHEN 'C6' THEN '336' END
           AND receipt.normalized_payload->>'account_type'='CHECKING_ACCOUNT'
           AND receipt.normalized_payload->>'status' IN ('PENDING','POSTED')
           AND receipt.signed_amount=(b->>'signed_amount')::numeric
           AND receipt.posting_date=edit.event_date
       )
     )
   )$condition$;
BEGIN
  IF strpos(definition,replacement)>0 THEN RETURN; END IF;
  IF (length(definition)-length(replace(definition,original,'')))/length(original)<>1 THEN
    RAISE EXCEPTION 'Unexpected payment review reader definition';
  END IF;
  EXECUTE replace(definition,original,replacement);
END
$migration$;
