-- The detail view accepts an independently verified statement total even
-- when the bank has not yet supplied all corresponding purchase lines.
DO $migration$
DECLARE
  reader regprocedure := 'public.lts_browser_card_detail_v226(text,date)'::regprocedure;
  definition text := pg_get_functiondef(reader);
  anchor text := ' RETURN public.lts_card_read_finish_v269(public.lts_browser_assert_user_v1(),v269_revision,result);';
  addition text := $body$
 IF result->>'invoice_amount' IS NULL AND jsonb_typeof(result->'items')='array' THEN
   SELECT min(i.amount) amount,min(i.due_date) due_date INTO official
   FROM public.card_invoices i
   WHERE i.user_id=u AND public.lts_card_family_v226(i.card_name,i.card_name)=p_family
     AND i.reference_month=date_trunc('month',p_month)::date
     AND (result->>'due_date' IS NULL OR i.due_date::text=result->>'due_date')
     AND i.status='closed' AND i.source='bank_email_closed_statement'
     AND i.metadata->'bank_statement_closed'='true'::jsonb
     AND i.metadata->'bank_statement_confirmed_amount'=to_jsonb(i.amount)
     AND i.metadata->>'issuer_message_id' IS NOT NULL
   HAVING count(*)=1;
   IF FOUND THEN
     result:=result||jsonb_build_object('invoice_amount',official.amount,'due_date',official.due_date,
       'basis','bank_email_closed_statement','invoice_composition_complete',false,
       'difference',official.amount-(SELECT coalesce(sum((i->>'amount')::numeric),0) FROM jsonb_array_elements(result->'items') i));
   END IF;
 END IF;
$body$;
BEGIN
 IF strpos(definition,addition)>0 THEN RETURN; END IF;
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'Unexpected card detail return'; END IF;
 EXECUTE replace(definition,anchor,addition||anchor);
END $migration$;