-- Preserve settlement already established for the exact invoice cycle even
-- when the bank still labels its matching statement entry as pending.
DO $install$
DECLARE
  reader regprocedure := 'lts_month_private_v393.invoice_debits(uuid,date,date,jsonb)'::regprocedure;
  cache_key regprocedure := 'lts_product_refresh_private_v415.month_key_v508(uuid,text)'::regprocedure;
  original text := pg_get_functiondef(reader);
  projection text := 'i.normalized_payload->>''card_name'' AS card_name,';
  flag text := '''bank_confirmed'',m.bank_status = ''POSTED'',';
BEGIN
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = reader) <> '740c74ba74a440572d2cb4edb3fec058'
     OR (SELECT md5(prosrc) FROM pg_proc WHERE oid = cache_key) <> 'f368581a01d39af606c938102cfb2fd8'
     OR strpos(original,projection) = 0 OR strpos(original,flag) = 0 THEN
    RAISE EXCEPTION 'Unexpected invoice debit definition';
  END IF;
  original := replace(original,projection,projection || $cycle$
         i.normalized_payload->>'due_date' AS invoice_due,
$cycle$);
  EXECUTE replace(original,flag,flag || $status$
  'realization_confirmed',m.bank_status = 'POSTED' OR (
    SELECT count(*) = 1 AND bool_and(public.lts_card_invoice_settled_v290(
             ci.user_id,ci.card_name,ci.reference_month,ci.due_date,ci.amount))
    FROM public.card_invoices ci
    WHERE ci.user_id = owner_id AND ci.due_date::text = m.invoice_due
      AND ci.amount = -m.signed_amount
      AND public.lts_card_family_v226(ci.card_name,m.bank) = public.lts_card_family_v226(m.card_name,m.bank)
  ),
$status$);
  EXECUTE replace(pg_get_functiondef(cache_key),'''invoice-debits-v1''','''invoice-debits-v2''');
END $install$;
