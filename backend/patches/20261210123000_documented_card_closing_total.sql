-- Apply the issuer's documented closing total to the matching unpaid cycle.
-- Keep the imported items and expose their difference from the statement.
DO $migration$
DECLARE
  reader regprocedure := 'lts_cash_private_v505.with_estimates(uuid,jsonb)'::regprocedure;
  definition text := pg_get_functiondef(reader);
  anchor text := ' RETURN snapshot;';
  addition text := $body$
 FOR est IN
   SELECT family,due_date,amount,reference_month,metadata FROM (
     SELECT i.*,public.lts_card_family_v226(i.card_name,i.card_name) AS family,
       count(*) OVER (PARTITION BY public.lts_card_family_v226(i.card_name,i.card_name),i.due_date) AS candidates
     FROM public.card_invoices i WHERE i.user_id=u AND i.status='closed'
       AND i.source='bank_email_closed_statement' AND i.due_date>=current_date
       AND i.metadata->'bank_statement_closed'='true'::jsonb
       AND i.metadata->'bank_statement_confirmed_amount'=to_jsonb(i.amount)
       AND i.metadata->>'issuer_message_id' IS NOT NULL
   ) verified WHERE candidates=1
 LOOP
   SELECT x,n-1 INTO card,cpos FROM jsonb_array_elements(snapshot->'cards') WITH ORDINALITY a(x,n)
     WHERE x->>'family'=est.family;
   SELECT x,n-1 INTO cy,ypos FROM jsonb_array_elements(card->'cycles') WITH ORDINALITY a(x,n)
     WHERE x->>'month'=est.reference_month::text AND x->>'due_date'=est.due_date::text;
   IF cy IS NULL OR cy->>'amount' IS NULL OR cy->>'payment_status'='paid'
      OR cy->>'basis' IN ('open_finance_invoice_v263','bank_email_closed_statement') THEN CONTINUE; END IF;
   SELECT to_jsonb(coalesce(sum((i->>'amount')::numeric),0)) INTO item
     FROM jsonb_array_elements(cy->'items') i WHERE NOT coalesce((i->>'is_payment')::boolean,false);
   cy:=cy||jsonb_build_object('amount',est.amount,'basis','bank_email_closed_statement',
     'projection_only',false,'documentary_amount',est.amount,'documentary_as_of',est.metadata->>'as_of',
     'official_invoice_received',true,'invoice_composition_complete',(item::text)::numeric=est.amount,
     'invoice_composition_difference',est.amount-(item::text)::numeric);
   snapshot:=jsonb_set(snapshot,ARRAY['cards',cpos::text,'cycles',ypos::text],cy);
 END LOOP;
$body$;
BEGIN
 IF strpos(definition,addition)>0 THEN RETURN; END IF;
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'Unexpected card reader definition'; END IF;
 EXECUTE replace(definition,anchor,addition||anchor);
END $migration$;