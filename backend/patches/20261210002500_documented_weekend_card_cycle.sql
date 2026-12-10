-- The issuer can date its bill on the weekend and its full statement on
-- Monday. Corroborate the cycle with a posted payment on that exact bill.
-- This only calibrates subsequent forecasts. Source and payment dates stay intact.
DO $migration$
DECLARE
 reader regprocedure := 'public.lts_c6_cycle_identity_v269(uuid)'::regprocedure;
 profile regprocedure := 'lts_product_refresh_private_v415.review_profile_v450()'::regprocedure;
 old_hash constant text := '3869ff49b557837aecbc11b8528fca6a';
 definition text := pg_get_functiondef(reader);
 profile_definition text := pg_get_functiondef(profile);
 old_join constant text := ' FROM provider_anchors p';
 calibrated_join constant text := $join$
 FROM (
  SELECT p.provider_account_ref,p.reference_month,p.invoice_amount,p.closing_date,p.forecast,
   coalesce((
    SELECT d.due_date FROM documentary_anchors d
    WHERE d.provider_account_ref=p.provider_account_ref AND d.reference_month=p.reference_month
     AND extract(isodow FROM p.due_date) IN (6,7)
     AND d.due_date=p.due_date+(8-extract(isodow FROM p.due_date)::int)
     AND abs(d.closing_date-p.closing_date)<=1
     AND NOT EXISTS(SELECT 1 FROM documented doc WHERE doc.reference_month=p.reference_month
       AND (doc.due_date<>d.due_date OR doc.documentary_amount<>p.invoice_amount))
     AND EXISTS(SELECT 1 FROM provider_rows r WHERE r.bill_source_id=p.bill_source_id AND r.forecast=d.forecast)
     AND NOT EXISTS(SELECT 1 FROM provider_rows r WHERE r.bill_source_id=p.bill_source_id
       AND r.forecast IS NOT NULL AND r.forecast<>d.forecast)
     AND EXISTS(SELECT 1 FROM public.lts_open_finance_staging bill JOIN source_rows_v292 payment
       ON payment.provider_account_ref=bill.provider_account_ref AND payment.user_id=bill.user_id
       AND payment.raw_payload#>>'{creditCardMetadata,billId}'=bill.normalized_payload->>'provider_id'
       WHERE bill.id=p.bill_source_id AND payment.normalized_payload->>'status'='POSTED'
        AND payment.raw_payload->>'operationType'='PAGAMENTO_FATURA'
        AND payment.currency='BRL' AND payment.signed_amount=p.invoice_amount
        AND payment.posting_date=d.due_date)
   ),p.due_date) due_date
  FROM provider_anchors p
 ) p$join$;
 new_hash text;
BEGIN
 IF strpos(definition,'SELECT p.provider_account_ref,p.reference_month,p.invoice_amount,p.closing_date,p.forecast,')>0 THEN RETURN; END IF;
 IF md5(definition)<>old_hash OR strpos(profile_definition,old_hash)=0 THEN RAISE EXCEPTION 'Card reader or its reviewed profile changed'; END IF;
 definition := replace(definition,'SELECT provider_account_ref,reference_month,invoice_amount,min(due_date)',
  'SELECT provider_account_ref,reference_month,bill_source_id,invoice_amount,min(due_date)');
 definition := replace(definition,old_join,calibrated_join);
 EXECUTE definition;
 new_hash := md5(pg_get_functiondef(reader));
 IF new_hash=old_hash THEN RAISE EXCEPTION 'Card reader was not updated'; END IF;
 EXECUTE replace(profile_definition,old_hash,new_hash);
 UPDATE public.lts_read_cache_epoch_v242 SET epoch=epoch+1 WHERE singleton;
END
$migration$;
