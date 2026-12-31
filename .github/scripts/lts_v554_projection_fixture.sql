CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
CREATE SCHEMA lts_product_refresh_private_v415;
CREATE TABLE lts_product_refresh_private_v415.queue(user_id uuid PRIMARY KEY,state text,claim_token uuid,claimed_version bigint,claimed_epoch bigint,request_version bigint,completed_version bigint);
CREATE TABLE public.lts_product_read_cache(user_id uuid PRIMARY KEY,payload jsonb);
CREATE TABLE public.snapshot_test_guard(user_id uuid PRIMARY KEY,required boolean,projection_current boolean,complete boolean);
CREATE TABLE public.original_bank_source(id int PRIMARY KEY,amount numeric,posting_date date);
INSERT INTO public.original_bank_source VALUES(1,17.25,'2026-12-27');
INSERT INTO lts_product_refresh_private_v415.queue VALUES('00000000-0000-4000-8000-000000000001','ready',NULL,NULL,NULL,2,2);
INSERT INTO public.snapshot_test_guard VALUES('00000000-0000-4000-8000-000000000001',false,true,true);
INSERT INTO public.lts_product_read_cache VALUES('00000000-0000-4000-8000-000000000001','{"flow":{"observed_bank_movements":{"pending_projections":[{"source":"current_event","source_ref":"fictional-only","account":"Banco de teste","signed_amount":-17.25,"event_date":"2026-12-27"}]}},"updates":{"items":[{"type":"projection_payment_review","source":"current_event","source_ref":"fictional-only","account":"Banco de teste","signed_amount":-17.25,"event_date":"2026-12-27"}]}}');
CREATE FUNCTION lts_product_refresh_private_v415.status(u uuid) RETURNS jsonb LANGUAGE sql AS $f$
 SELECT jsonb_build_object('state',q.state,'required',g.required) FROM public.snapshot_test_guard g JOIN lts_product_refresh_private_v415.queue q USING(user_id) WHERE user_id=u
$f$;
CREATE FUNCTION lts_product_refresh_private_v415.projection_current_v452(u uuid) RETURNS boolean LANGUAGE sql AS $f$ SELECT projection_current FROM public.snapshot_test_guard WHERE user_id=u $f$;
CREATE FUNCTION lts_product_refresh_private_v415.card_state_cached(u uuid) RETURNS jsonb LANGUAGE sql AS $f$ SELECT jsonb_build_object('complete',complete) FROM public.snapshot_test_guard WHERE user_id=u $f$;
CREATE FUNCTION public.lts_pending_projections_v233(u uuid) RETURNS jsonb LANGUAGE plpgsql AS $f$
 BEGIN
 IF nullif(current_setting('lts.product_refresh_claim',true),'') IS NULL THEN RAISE EXCEPTION 'Heavy cold reader must never run for an interactive request';END IF;
 RETURN '[{"source":"current_event","source_ref":"fictional-only","account":"Banco de teste","signed_amount":-17.25,"event_date":"2026-12-27"}]'::jsonb;
 END
$f$;
CREATE FUNCTION public.lts_browser_expense_review_queue_v229(p_from date,p_to date,p_offset integer DEFAULT 0,p_limit integer DEFAULT 25,p_query text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE v_uid uuid:='00000000-0000-4000-8000-000000000001';
BEGIN
 RETURN jsonb_build_object('pending_projections',public.lts_pending_projections_v233(v_uid),'unchanged',true);
END
$function$;
GRANT EXECUTE ON FUNCTION public.lts_browser_expense_review_queue_v229(date,date,integer,integer,text) TO authenticated;
CREATE TABLE public.prior_queue_contract AS SELECT pg_get_functiondef('public.lts_browser_expense_review_queue_v229(date,date,integer,integer,text)'::regprocedure) definition,proacl acl,prosecdef security_definer FROM pg_proc WHERE oid='public.lts_browser_expense_review_queue_v229(date,date,integer,integer,text)'::regprocedure;
