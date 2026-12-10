-- Run after the native v311 fixture in its disposable database.
\set ON_ERROR_STOP on
BEGIN;
CREATE TABLE public.source_documents(user_id uuid, metadata jsonb);
CREATE FUNCTION public.lts_card_projection_date_v370(uuid,text,date,date,date)
RETURNS date LANGUAGE sql STABLE AS $$
 SELECT (date_trunc('month',$3)+interval '1 month')::date+2
$$;
\ir ../../supabase/migrations/20261210020000_anchor_installments_to_statement_closing_cycle.sql

-- A closed bill and an unrelated open cycle both arrived tagged with the due month.
UPDATE public.v311_bills SET due_date=date_trunc('month',current_date)::date+2;
UPDATE public.lts_open_finance_staging SET normalized_payload=normalized_payload||
 jsonb_build_object('closing_date',date_trunc('month',current_date)::date-7)
 WHERE resource_type='invoice';
UPDATE public.v311_rows SET reference_month=date_trunc('month',current_date)::date
 WHERE provider_status='PENDING';

DO $test$
DECLARE owner_id uuid:='00000000-0000-4000-8000-000000000001';
        cycle record;
BEGIN
 SELECT * INTO STRICT cycle FROM public.lts_aeternum_forecast_cycles_v311(owner_id)
 WHERE reference_month=date_trunc('month',current_date)::date;
 IF cycle.received_amount<>65 OR cycle.projected_amount<>100 OR cycle.amount<>165
    OR cycle.item_count<>5 OR cycle.due_date<>(date_trunc('month',current_date)+interval '1 month')::date+2
    OR cycle.amount<>(SELECT sum((item->>'amount')::numeric) FROM jsonb_array_elements(cycle.items) item)
 THEN RAISE EXCEPTION 'Carry missing installments to open cycle once'; END IF;

 -- A subsequently received installment supersedes its projected counterpart.
 INSERT INTO public.v311_rows SELECT user_id,'00000000-0000-4000-8000-000000000099',bank,family,
 card_name,last4,billing_last4,posting_date,purchase_date,reference_month,NULL,'PENDING',
 81,description,category,category_basis,installment_number+1,total_installments,false,NULL,now()
 FROM public.v311_rows WHERE source_id='00000000-0000-4000-8000-000000000001';
 INSERT INTO public.lts_open_finance_staging SELECT '00000000-0000-4000-8000-000000000099',
 user_id,resource_type,provider_deleted_at,currency,institution_code,provider_account_ref,normalized_payload,raw_payload
 FROM public.lts_open_finance_staging WHERE id='00000000-0000-4000-8000-000000000001';
 SELECT * INTO STRICT cycle FROM public.lts_aeternum_forecast_cycles_v311(owner_id)
 WHERE reference_month=date_trunc('month',current_date)::date;
 IF cycle.amount<>166 OR cycle.received_amount<>146 OR cycle.projected_amount<>20 OR cycle.item_count<>5
 THEN RAISE EXCEPTION 'Received installment counted twice or discarded'; END IF;
 IF (SELECT count(*) FROM public.lts_aeternum_forecast_cycles_v311(owner_id)
     WHERE due_date=cycle.due_date)<>1 THEN RAISE EXCEPTION 'Duplicate due date'; END IF;
END
$test$;
ROLLBACK;
