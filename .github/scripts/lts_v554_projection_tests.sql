CREATE FUNCTION public.expect_projection_wait(u uuid) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
 PERFORM lts_product_refresh_private_v415.pending_projection_snapshot_v554(u);
 RAISE EXCEPTION 'Expected a stale/missing-snapshot wait, received a complete result';
EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
END $f$;
DO $tests$
DECLARE u uuid:='00000000-0000-4000-8000-000000000001'; expected jsonb:='[{"source":"current_event","source_ref":"fictional-only","account":"Banco de teste","signed_amount":-17.25,"event_date":"2026-12-27"}]';actual jsonb;before text;after text;acl_before aclitem[];acl_after aclitem[];
BEGIN
 actual:=lts_product_refresh_private_v415.pending_projection_snapshot_v554(u);
 IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Prepared source payload must be exact';END IF;
 IF public.lts_browser_expense_review_queue_v229(current_date,current_date)->'pending_projections' IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Native queue integration differs';END IF;
 PERFORM public.expect_projection_wait(NULL);
 PERFORM public.expect_projection_wait('00000000-0000-4000-8000-000000000002');
 UPDATE public.snapshot_test_guard SET required=true WHERE user_id=u;PERFORM public.expect_projection_wait(u);
 UPDATE public.snapshot_test_guard SET required=false,projection_current=false WHERE user_id=u;PERFORM public.expect_projection_wait(u);
 UPDATE public.snapshot_test_guard SET projection_current=true,complete=false WHERE user_id=u;PERFORM public.expect_projection_wait(u);
 UPDATE public.snapshot_test_guard SET complete=true WHERE user_id=u;
 UPDATE public.lts_product_read_cache SET payload='{}' WHERE user_id=u;PERFORM public.expect_projection_wait(u);
 UPDATE public.lts_product_read_cache SET payload='{"flow":{"observed_bank_movements":{"pending_projections":{}}}}' WHERE user_id=u;PERFORM public.expect_projection_wait(u);
 UPDATE public.lts_product_read_cache SET payload='{"flow":{"observed_bank_movements":{"pending_projections":[]}},"updates":{"items":[]}}' WHERE user_id=u;
 IF lts_product_refresh_private_v415.pending_projection_snapshot_v554(u) IS DISTINCT FROM '[]'::jsonb THEN RAISE EXCEPTION 'A verified empty snapshot is allowed';END IF;
 UPDATE public.lts_product_read_cache SET payload=jsonb_build_object('flow',jsonb_build_object('observed_bank_movements',jsonb_build_object('pending_projections',expected)),'updates',jsonb_build_object('items',jsonb_build_array((expected->0)||jsonb_build_object('type','projection_payment_review'),(expected->0)||jsonb_build_object('type','projection_payment_review','source_ref','moved-to-another-flow-section')))) WHERE user_id=u;
 PERFORM public.expect_projection_wait(u);
 UPDATE public.lts_product_read_cache SET payload=jsonb_set(payload,'{updates,items}',jsonb_build_array((expected->0)||jsonb_build_object('type','projection_payment_review','signed_amount',-99))) WHERE user_id=u;
 PERFORM public.expect_projection_wait(u);
 UPDATE public.lts_product_read_cache SET payload=jsonb_set(payload,'{updates,items}',jsonb_build_array((expected->0)||jsonb_build_object('type','projection_payment_review'))) WHERE user_id=u;
 IF lts_product_refresh_private_v415.pending_projection_snapshot_v554(u) IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Complete current review index should verify';END IF;
 UPDATE lts_product_refresh_private_v415.queue SET state='running',claim_token='00000000-0000-4000-8000-000000000099',claimed_version=3,claimed_epoch=101,request_version=3 WHERE user_id=u;
 UPDATE public.snapshot_test_guard SET required=true WHERE user_id=u;
 PERFORM set_config('lts.product_refresh_claim','invalid-json',true);PERFORM public.expect_projection_wait(u);
 PERFORM set_config('lts.product_refresh_claim','{"user_id":"00000000-0000-4000-8000-000000000001","token":"00000000-0000-4000-8000-000000000098","version":"3","epoch":"101"}',true);PERFORM public.expect_projection_wait(u);
 PERFORM set_config('lts.product_refresh_claim','{"user_id":"00000000-0000-4000-8000-000000000001","token":"00000000-0000-4000-8000-000000000099","version":"3","epoch":"101"}',true);
 IF lts_product_refresh_private_v415.pending_projection_snapshot_v554(u) IS DISTINCT FROM expected THEN RAISE EXCEPTION 'The exact existing worker must keep the canonical calculation path';END IF;
 SELECT definition,acl INTO before,acl_before FROM public.prior_queue_contract;
 SELECT pg_get_functiondef(oid),proacl INTO after,acl_after FROM pg_proc WHERE oid='public.lts_browser_expense_review_queue_v229(date,date,integer,integer,text)'::regprocedure;
 IF replace(before,'public.lts_pending_projections_v233(v_uid)','lts_product_refresh_private_v415.pending_projection_snapshot_v554(v_uid)') IS DISTINCT FROM after OR acl_before IS DISTINCT FROM acl_after THEN RAISE EXCEPTION 'Native queue logic or ACL changed beyond the one reader call';END IF;
 IF NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.lts_browser_expense_review_queue_v229(date,date,integer,integer,text)'::regprocedure) THEN RAISE EXCEPTION 'Native ownership boundary changed';END IF;
 IF has_function_privilege('authenticated','lts_product_refresh_private_v415.pending_projection_snapshot_v554(uuid)','EXECUTE') OR has_function_privilege('anon','lts_product_refresh_private_v415.pending_projection_snapshot_v554(uuid)','EXECUTE') THEN RAISE EXCEPTION 'Private helper exposed';END IF;
 IF (SELECT jsonb_agg(to_jsonb(s)) FROM public.original_bank_source s) IS DISTINCT FROM '[{"id":1,"amount":17.25,"posting_date":"2026-12-27"}]'::jsonb THEN RAISE EXCEPTION 'Original source changed';END IF;
 RAISE NOTICE 'PASS: exact prepared source, moved/filtered projection and changed amount rejected, native integration, missing owner, stale/missing/malformed snapshot, incomplete source, empty verified queue, exact worker claim, unchanged native logic/ACL, no new public endpoint and preserved originals';
END
$tests$;
