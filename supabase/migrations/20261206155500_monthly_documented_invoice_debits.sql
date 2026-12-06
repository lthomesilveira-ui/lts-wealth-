-- Include a statement debit in monthly cash once its invoice and card-side
-- payment identify it. Only the bank's posting state establishes realization.
CREATE OR REPLACE FUNCTION lts_month_private_v393.invoice_debits(
  owner_id uuid, first_day date, last_day date, existing_events jsonb
) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = '' AS $body$
WITH matches AS (
  SELECT b.id AS bank_id, i.id AS invoice_id, c.id AS payment_id,
         b.signed_amount, b.posting_date,
         CASE b.institution_code WHEN '341' THEN 'Itaú' WHEN '237' THEN 'Bradesco' WHEN '336' THEN 'C6' END AS bank,
         b.normalized_payload->>'status' AS bank_status,
         i.normalized_payload->>'card_name' AS card_name,
         count(*) OVER (PARTITION BY b.id) AS bank_matches,
         count(*) OVER (PARTITION BY i.id) AS invoice_matches,
         count(*) OVER (PARTITION BY c.id) AS card_matches
  FROM public.lts_open_finance_staging b
  JOIN public.lts_open_finance_staging i
    ON i.user_id = b.user_id AND i.connection_id = b.connection_id
   AND i.resource_type = 'invoice' AND i.provider_deleted_at IS NULL
   AND i.currency = b.currency AND i.signed_amount = -b.signed_amount
   AND nullif(i.normalized_payload->>'card_name', '') IS NOT NULL
  JOIN public.lts_open_finance_staging c
    ON c.user_id = b.user_id AND c.connection_id = b.connection_id
   AND c.provider_account_ref = i.provider_account_ref
   AND c.resource_type = 'card_transaction' AND c.provider_deleted_at IS NULL
   AND c.normalized_payload->>'layer' = 'card_payment_evidence'
   AND c.normalized_payload->>'status' IN ('PENDING', 'POSTED')
   AND c.currency = b.currency AND c.signed_amount = -b.signed_amount
   AND c.posting_date = b.posting_date
  WHERE b.user_id = owner_id AND b.resource_type = 'transaction'
    AND b.posting_date BETWEEN first_day AND least(last_day, current_date)
    AND b.provider_deleted_at IS NULL AND b.currency = 'BRL' AND b.signed_amount < 0
    AND b.institution_code IN ('237','336','341')
    AND b.normalized_payload->>'account_type' = 'CHECKING_ACCOUNT'
    AND b.normalized_payload->>'operation_type' = 'CARTAO'
    AND b.normalized_payload->>'status' IN ('PENDING', 'POSTED')
    -- A bank can publish the posted record under a new ID or date. Its
    -- unique statement reference supersedes the earlier pending entry.
    AND NOT (b.normalized_payload->>'status' = 'PENDING' AND b.description_raw ~* 'DOCTO:[[:space:]]*[0-9]+' AND EXISTS (
      SELECT FROM public.lts_open_finance_staging posted
      WHERE posted.user_id = b.user_id AND posted.connection_id = b.connection_id
        AND posted.provider_account_ref = b.provider_account_ref AND posted.resource_type = 'transaction'
        AND posted.provider_deleted_at IS NULL AND posted.normalized_payload->>'status' = 'POSTED'
        AND posted.signed_amount = b.signed_amount AND posted.currency = b.currency
        AND posted.description_raw = b.description_raw AND posted.posting_date BETWEEN b.posting_date - 1 AND b.posting_date + 10
    ))
    AND EXISTS (
      SELECT FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(i.normalized_payload->'payments') = 'array'
             THEN i.normalized_payload->'payments' ELSE '[]'::jsonb END
      ) p
      WHERE p->>'paymentMode' = 'DEBIT_ACCOUNT' AND p->>'valueType' = 'FULL_PAYMENT'
        AND p->>'currencyCode' = b.currency AND p->'amount' = to_jsonb(-b.signed_amount)
        AND left(p->>'paymentDate',10) = b.posting_date::text
    )
)
SELECT coalesce(jsonb_agg(jsonb_build_object(
  'source','open_finance','source_ref',m.bank_id,'open_finance_id',m.bank_id,
  'invoice_source_id',m.invoice_id,'payment_source_id',m.payment_id,
  'event_date',m.posting_date,'account',m.bank,'account_assignment','assigned',
  'description','Fatura ' || m.card_name,'category','Pagamento de fatura',
  'signed_amount',m.signed_amount,'direction','saida','status',lower(m.bank_status),
  'bank_confirmed',m.bank_status = 'POSTED','internal_transfer',false
) ORDER BY m.posting_date,m.bank_id),'[]'::jsonb)
FROM matches m
WHERE m.bank_matches = 1 AND m.invoice_matches = 1 AND m.card_matches = 1
  AND NOT EXISTS (
    SELECT FROM jsonb_array_elements(existing_events) e
    WHERE e->>'source_ref' IN (m.bank_id::text,m.invoice_id::text,m.payment_id::text)
       OR e->>'open_finance_id' = m.bank_id::text
       OR e->>'invoice_source_id' = m.invoice_id::text
       OR e->>'payment_source_id' = m.payment_id::text
       OR (e->>'account' = m.bank
           AND m.posting_date::text IN (e->>'event_date',e->>'original_date')
           AND (e->>'signed_amount')::numeric = m.signed_amount
           AND (e->>'source' = 'card_invoice' OR e->>'category' IN ('Pagamento de fatura','Cartões','Cartão de Crédito'))
           AND public.lts_card_family_v226(concat_ws(' ',e->>'counterparty',e->>'description'),m.bank)
               = public.lts_card_family_v226(m.card_name,m.bank))
  );
$body$;
REVOKE ALL ON FUNCTION lts_month_private_v393.invoice_debits(uuid,date,date,jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

DO $install$
DECLARE
  reader regprocedure := 'public.lts_browser_month_overview_v393(date,date)'::regprocedure;
  cache_key regprocedure := 'lts_product_refresh_private_v415.month_key_v508(uuid,text)'::regprocedure;
  original text;
  anchor text := ' j:=lts_month_private_v393.build(f,e,p_from,p_to,current_date);';
BEGIN
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = reader) <> '6def22dc2e30cf88a2c372fdef7e6510'
     OR (SELECT md5(prosrc) FROM pg_proc WHERE oid = cache_key) <> 'ab81e1f19e48bc16b6c8bd3c7ff9dad8' THEN
    RAISE EXCEPTION 'Unexpected monthly report definitions';
  END IF;
  original := pg_get_functiondef(reader);
  IF strpos(original,anchor) = 0 THEN RAISE EXCEPTION 'Monthly builder missing'; END IF;
  EXECUTE replace(original,anchor,$augment$
 f:=jsonb_set(f,'{flow,historical,events}',(f#>'{flow,historical,events}') ||
   lts_month_private_v393.invoice_debits(u,p_from,p_to,
     (f#>'{flow,historical,events}') || (f#>'{flow,current_future,events}') ||
     coalesce(f#>'{flow,observed_bank_movements,pending_projections}','[]'::jsonb)));
$augment$ || anchor);
  -- A report prepared before this change must not be reused, even if the
  -- source revision has not advanced. The worker and reader share this key.
  original := pg_get_functiondef(cache_key);
  IF strpos(original,'jsonb_build_array(current_date,') = 0 THEN RAISE EXCEPTION 'Month cache key missing'; END IF;
  EXECUTE replace(original,'jsonb_build_array(current_date,','jsonb_build_array(''invoice-debits-v1'',current_date,');
END $install$;
