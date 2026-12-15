BEGIN;
-- Intentionally reversible integration check. Run with a scoped QA user and
-- two queued series (at least four and three distinct positions, respectively).
DO $checks$
DECLARE
 u uuid:=public.lts_browser_assert_user_v1();
 before_list jsonb; after_list jsonb; x jsonb; y jsonb; repeated jsonb;
 item record; cnt integer; saved integer; orig text; updated text;
BEGIN
 before_list:=public.lts_browser_card_review_queue_v312('2013-10-10',current_date,0,50,null);
 SELECT j INTO x FROM jsonb_array_elements(before_list->'rows') j
 WHERE (j->>'series_size')::int>=4 AND j->>'conflict'='false' ORDER BY j->>'event_date' DESC LIMIT 1;
 SELECT j INTO y FROM jsonb_array_elements(before_list->'rows') j
 WHERE (j->>'series_size')::int>=3 AND j->>'conflict'='false' AND j->>'decision_key'<>x->>'decision_key'
 ORDER BY (j->>'series_size')::int LIMIT 1;
 IF x IS NULL OR y IS NULL THEN RAISE EXCEPTION 'Missing test series'; END IF;
 SELECT md5(string_agg(concat_ws('|',source_id,amount,due_date,posting_date),',' ORDER BY source_id)) INTO orig
 FROM public.lts_card_source_rows_v226(u);
 SELECT count(*) INTO cnt FROM public.lts_access_audit WHERE user_id=u AND action='browser_card_classify_v226';
 PERFORM public.lts_browser_card_review_save_v312((x->>'source_ref')::uuid,x->>'raw_hash','Vestuário','Benjamin');
 repeated:=public.lts_browser_card_review_save_v312((x->>'source_ref')::uuid,x->>'raw_hash','Vestuário','Benjamin');
 IF (repeated->>'already_classified') IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Replay accepted twice'; END IF;
 SELECT count(*) INTO saved FROM public.lts_access_audit WHERE user_id=u AND action='browser_card_classify_v226';
 IF saved-cnt<>1 THEN RAISE EXCEPTION 'Unexpected writes'; END IF;
 SELECT count(*) INTO saved FROM public.lts_card_source_rows_v226(u)
 WHERE x->'source_refs' ? source_id::text AND category='Benjamin — Vestuário';
 IF saved<>(x->>'series_size')::int THEN RAISE EXCEPTION 'Series lost person or classification: %',saved; END IF;
 after_list:=public.lts_browser_card_review_queue_v312();
 IF (after_list->>'row_count')::int<>(before_list->>'row_count')::int-1 OR after_list->'decision_keys' ? (x->>'decision_key')
    OR NOT after_list->'decision_keys' ? (y->>'decision_key') THEN RAISE EXCEPTION 'Decision isolation failed'; END IF;
 -- Create two explicit exceptions within one verified purchase and force a fresh source read.
 PERFORM public.lts_browser_card_classify_v226((y#>>'{source_refs,0}')::uuid,'Presentes','Lucas');
 PERFORM public.lts_browser_card_classify_v226((y#>>'{source_refs,1}')::uuid,'Vestuário','Benjamin');
 after_list:=public.lts_browser_card_review_queue_v312();
 SELECT j INTO y FROM jsonb_array_elements(after_list->'rows') j WHERE j->>'decision_key'=y->>'decision_key';
 IF y IS NULL OR y->>'conflict' IS DISTINCT FROM 'true' OR jsonb_array_length(y->'confirmed_exceptions')<>2
 OR y#>>'{suggestion,category}' IS NOT NULL THEN RAISE EXCEPTION 'Conflict must be reviewed'; END IF;
 PERFORM public.lts_browser_card_review_save_v312((y->>'source_ref')::uuid,y->>'raw_hash','Mercado',null);
 after_list:=public.lts_browser_card_review_queue_v312();
 IF (after_list->>'row_count')::int<>(before_list->>'row_count')::int-2 OR after_list->'decision_keys' ? (x->>'decision_key')
   OR after_list->'decision_keys' ? (y->>'decision_key') THEN RAISE EXCEPTION 'Decision reappeared'; END IF;
 SELECT count(distinct r.category) INTO saved FROM public.lts_card_source_rows_v226(u) r
 JOIN lts_product_refresh_private_v415.card_series_v526(u) s USING(source_id) WHERE 'purchase:'||s.purchase_key=y->>'decision_key';
 IF saved<>3 THEN RAISE EXCEPTION 'Exception was overwritten'; END IF;
 SELECT md5(string_agg(concat_ws('|',source_id,amount,due_date,posting_date),',' ORDER BY source_id)) INTO updated
 FROM public.lts_card_source_rows_v226(u);
 IF orig IS DISTINCT FROM updated THEN RAISE EXCEPTION 'Cash or dates changed'; END IF;
END $checks$;
SELECT 'passed' AS series_replay_conflict_and_totals;
ROLLBACK;
