-- A confirmed change of posting date preserves a documented automatic sweep match.
DO $migration$
DECLARE
  reader regprocedure := 'lts_month_private_v393.included_sweeps(uuid,date,date)'::regprocedure;
  definition text := pg_get_functiondef(reader);
  original text := $old$SELECT d FROM jsonb_array_elements(lts_month_private_v393.invoice_debits(
      owner_id,interest.posting_date,interest.posting_date,'[]'::jsonb)) d
    JOIN public.lts_open_finance_staging debit ON debit.id=(d->>'open_finance_id')::uuid$old$;
  replacement text := $new$SELECT debit.id FROM (
      SELECT (d->>'open_finance_id')::uuid AS bank_id
      FROM jsonb_array_elements(lts_month_private_v393.invoice_debits(
        owner_id,interest.posting_date,interest.posting_date,'[]'::jsonb)) d
      WHERE (d->>'realization_confirmed')::boolean
      UNION
      SELECT final.id
      FROM public.lts_projection_replacement_rule rule
      JOIN public.lts_open_finance_staging pending
        ON pending.user_id=rule.user_id AND pending.id::text=rule.evidence->>'payment_source'
      JOIN public.lts_open_finance_staging final
        ON final.user_id=rule.user_id AND final.id::text=rule.evidence->>'posted_bank_source'
      JOIN public.lts_open_finance_staging bill
        ON bill.user_id=rule.user_id AND bill.id::text=rule.evidence->>'invoice_source'
      WHERE rule.user_id=owner_id AND rule.active AND rule.replacement_source='card_invoices'
        AND final.connection_id=pending.connection_id AND final.provider_account_ref=pending.provider_account_ref
        AND final.connection_id=bill.connection_id AND final.institution_code=s.institution_code
        AND final.currency=pending.currency AND bill.currency=final.currency
        AND final.resource_type='transaction' AND pending.resource_type='transaction' AND bill.resource_type='invoice'
        AND final.provider_deleted_at IS NULL AND bill.provider_deleted_at IS NULL
        AND pending.posting_date=interest.posting_date AND final.posting_date BETWEEN pending.posting_date AND s.posting_date
        AND final.posting_date::text=rule.evidence->>'posted_bank_date'
        AND final.normalized_payload->>'status'='POSTED' AND pending.normalized_payload->>'status'='PENDING'
        AND final.normalized_payload->>'account_type'='CHECKING_ACCOUNT'
        AND final.normalized_payload->>'operation_type'='CARTAO'
        AND final.description_raw=pending.description_raw AND final.description_raw ~* 'DOCTO:[[:space:]]*[0-9]+$'
        AND final.signed_amount=pending.signed_amount AND -final.signed_amount=bill.signed_amount
        AND EXISTS (SELECT FROM jsonb_array_elements(CASE WHEN jsonb_typeof(bill.normalized_payload->'payments')='array'
              THEN bill.normalized_payload->'payments' ELSE '[]'::jsonb END) p
          WHERE p->>'paymentMode'='DEBIT_ACCOUNT' AND p->>'valueType'='FULL_PAYMENT'
            AND p->>'currencyCode'=bill.currency AND p->'amount'=to_jsonb(bill.signed_amount)
            AND left(p->>'paymentDate',10)=pending.posting_date::text)
        AND NOT EXISTS (SELECT FROM public.lts_open_finance_staging other
          WHERE other.user_id=final.user_id AND other.connection_id=final.connection_id AND other.id<>final.id
            AND other.resource_type='transaction' AND other.provider_account_ref=final.provider_account_ref
            AND other.description_raw=final.description_raw AND other.signed_amount=final.signed_amount
            AND other.provider_deleted_at IS NULL AND other.normalized_payload->>'status'='POSTED'
            AND other.posting_date BETWEEN pending.posting_date AND s.posting_date)
    ) proof_id
    JOIN public.lts_open_finance_staging debit ON debit.id=proof_id.bank_id$new$;
  former_filter text := $old$AND (d->>'realization_confirmed')::boolean
      AND -debit.signed_amount$old$;
BEGIN
  IF strpos(definition,replacement)>0 THEN RETURN; END IF;
  IF strpos(definition,original)=0 OR strpos(definition,former_filter)=0 THEN
    RAISE EXCEPTION 'Unexpected sweep evidence reader definition';
  END IF;
  EXECUTE replace(replace(definition,original,replacement),former_filter,'AND -debit.signed_amount');
END
$migration$;
