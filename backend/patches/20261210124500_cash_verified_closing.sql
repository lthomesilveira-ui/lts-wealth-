-- The verified closing total is already emitted by the base invoice reader.
-- Do not displace that row with a sum of partial purchases for the same bill.
DO $migration$
DECLARE
  reader regprocedure := 'public.lts_card_invoice_amounts_v230(uuid)'::regprocedure;
  definition text := pg_get_functiondef(reader);
  original text := 'current_projection AS MATERIALIZED(SELECT * FROM public.lts_card_projection_rows_v290(p_user_id))';
  replacement text := $new$current_projection AS MATERIALIZED(
    SELECT p.* FROM public.lts_card_projection_rows_v290(p_user_id) p
    WHERE NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(memo) b
      JOIN public.card_invoices i ON i.user_id=p_user_id AND i.card_name=b->>'card_name'
        AND i.reference_month=(b->>'reference_month')::date AND i.due_date=(b->>'due_date')::date
        AND i.amount=(b->>'amount')::numeric AND i.source=b->>'source'
      WHERE b->>'source'='bank_email_closed_statement' AND i.status='closed'
        AND i.metadata->'bank_statement_closed'='true'::jsonb
        AND i.metadata->'bank_statement_confirmed_amount'=to_jsonb(i.amount)
        AND i.metadata->>'issuer_message_id' IS NOT NULL
        AND i.reference_month=p.reference_month AND i.due_date=p.due_date
        AND public.lts_card_family_v226(i.card_name,i.card_name)=public.lts_card_family_v226(p.card_name,p.card_name)
    ))$new$;
BEGIN
 IF strpos(definition,replacement)>0 THEN RETURN; END IF;
 IF strpos(definition,original)=0 THEN RAISE EXCEPTION 'Unexpected invoice cash reader definition'; END IF;
 EXECUTE replace(definition,original,replacement);
END $migration$;