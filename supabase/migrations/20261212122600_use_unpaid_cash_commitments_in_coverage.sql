-- Recurring coverage uses the same still-unpaid owner-approved obligations as Cash Flow.
-- Report them in their original period, with the payment evidence outstanding.
DO $fix$
DECLARE
  reader regprocedure := 'public.lts_recurring_future_gap_audit_v6(uuid,date,date)'::regprocedure;
  src text := pg_get_functiondef(reader);
  anchor text := $old$), owner_cancelled_v360 AS MATERIALIZED ($old$;
  addition text := $new$
 UNION ALL
 SELECT (item->>'original_date')::date, item->>'description', item->>'source',
        item->>'source_ref', item->>'confidence', item->>'series_key', 'expense',
        abs((item->>'signed_amount')::numeric)
 FROM params p
 CROSS JOIN LATERAL jsonb_array_elements(lts_cash_private_v505.unpaid_bank_commitments(p_user_id,p.as_of)) item
 WHERE item->>'confidence' IN ('confirmed_recurring_due','confirmed_recurring_overdue')
   AND (item->>'signed_amount')::numeric < 0
   AND NOT EXISTS (
     SELECT 1 FROM future_raw f
     WHERE f.series_key=item->>'series_key' AND f.direction='expense'
       AND f.event_date=(item->>'original_date')::date
       AND (f.source_ref=item->>'source_ref' OR f.amount=abs((item->>'signed_amount')::numeric))
       AND (f.event_date>=p.as_of OR f.confidence IN
         ('legacy_projection_adjusted','documented_scheduled','documented_expected','documented_open','documented_projected_snapshot'))
   )
$new$;
BEGIN
  IF strpos(src,addition)>0 THEN RETURN; END IF;
  IF (length(src)-length(replace(src,anchor,'')))<>length(anchor) THEN
    RAISE EXCEPTION 'Unexpected monthly coverage query';
  END IF;
  EXECUTE replace(src,anchor,addition||anchor);
END;
$fix$;
