-- V556: restore the inspected V554 invalidator + V555 import trigger contract.
-- Unknown/disabled triggers still use the full-row fallback. No original rows are changed.
CREATE OR REPLACE FUNCTION public.lts_c6_completeness_state_v269(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
 SET "TimeZone" TO 'America/Sao_Paulo'
AS $function$
DECLARE previous_cache_lock_timeout text; fingerprint text; epoch bigint; result jsonb; cycles jsonb;
BEGIN
 SELECT e.epoch INTO epoch FROM public.lts_read_cache_epoch_v242 e WHERE singleton=true;
 -- The exact enabled statement triggers cover every semantic staging change.
 -- Unknown/disabled trigger contracts fall back to the complete semantic rows.
 -- Settlement links/contracts are also hashed because they have no epoch trigger.
 SELECT 'v307-card-state:'||epoch||':'||md5(
  CASE WHEN current_setting('session_replication_role')='origin'
   AND md5(pg_get_functiondef('public.lts_v246_invalidate_finance_cache()'::regprocedure))='6a56ed2283d25a475f1639222def3ef6'
   AND (SELECT md5(string_agg(t.tgname::text||t.tgenabled::text||pg_get_triggerdef(t.oid),'|' ORDER BY t.tgname))
    FROM pg_trigger t WHERE t.tgrelid='public.lts_open_finance_staging'::regclass AND NOT t.tgisinternal)='cd8efe4878b21fea342baab141603594'
   THEN 'v556-guarded-staging-epoch:'||p_user_id::text
   ELSE coalesce((SELECT string_agg((to_jsonb(s)-ARRAY['sync_run_id','last_seen_at','updated_at'])::text,'' ORDER BY s.id)
   FROM public.lts_open_finance_staging s WHERE s.user_id=p_user_id),'') END
  ||coalesce((SELECT string_agg(to_jsonb(i)::text,'' ORDER BY i.id)
   FROM public.card_invoices i WHERE i.user_id=p_user_id),'')
  ||coalesce((SELECT string_agg(to_jsonb(d)::text,'' ORDER BY d.id)
   FROM public.lts_card_document_supplement_v234 d WHERE d.user_id=p_user_id),'')
  ||coalesce((SELECT string_agg(to_jsonb(l)::text,'' ORDER BY l.id)
   FROM public.lts_card_documentary_payment_link_v272 l WHERE l.user_id=p_user_id),'')
  ||coalesce((SELECT string_agg(to_jsonb(c)::text,'' ORDER BY c.payment_source_id)
   FROM public.lts_card_settlement_expense_contract_v273 c WHERE c.user_id=p_user_id),'')
 ) INTO fingerprint;
 SELECT payload INTO result FROM public.lts_v229_read_cache
 WHERE user_id=p_user_id AND kind='card_completeness_v269'
 AND as_of=current_date AND from_date=current_date AND to_date=current_date
 AND source_fingerprint=fingerprint;
 IF FOUND THEN RETURN result; END IF;
 cycles:=public.lts_card_cycles_v226(p_user_id);
 result:=jsonb_build_object('complete',coalesce((cycles->>'complete')::boolean,true),
  'incomplete_families',coalesce(cycles->'incomplete_families','[]'::jsonb),
  'source_revision',fingerprint,'source_epoch',epoch);
 IF epoch IS DISTINCT FROM(SELECT e.epoch FROM public.lts_read_cache_epoch_v242 e WHERE singleton=true) THEN
  RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='source changed during read';
 END IF;
 IF NOT current_setting('transaction_read_only')::boolean THEN
  previous_cache_lock_timeout:=current_setting('lock_timeout');
  BEGIN
   -- Cache persistence is optional. Never wait behind a long reader's
   -- uncommitted cache write, and never increase an existing tighter limit.
   IF previous_cache_lock_timeout::interval=interval '0'
      OR previous_cache_lock_timeout::interval>interval '100 milliseconds' THEN
    PERFORM set_config('lock_timeout','100ms',true);
   END IF;
  INSERT INTO public.lts_v229_read_cache(user_id,kind,as_of,from_date,to_date,payload,refreshed_at,source_fingerprint)
  VALUES(p_user_id,'card_completeness_v269',current_date,current_date,current_date,
   result,clock_timestamp(),fingerprint)
  ON CONFLICT(user_id,kind,as_of,from_date,to_date) DO UPDATE SET
   payload=excluded.payload,refreshed_at=excluded.refreshed_at,source_fingerprint=excluded.source_fingerprint;
  INSERT INTO public.lts_v229_read_cache(user_id,kind,as_of,from_date,to_date,payload,refreshed_at,source_fingerprint)
  VALUES(p_user_id,'card_cycles_snapshot_v307',current_date,current_date,current_date,
   cycles,clock_timestamp(),fingerprint)
  ON CONFLICT(user_id,kind,as_of,from_date,to_date) DO UPDATE SET
   payload=excluded.payload,refreshed_at=excluded.refreshed_at,source_fingerprint=excluded.source_fingerprint;
   PERFORM set_config('lock_timeout',previous_cache_lock_timeout,true);
  EXCEPTION WHEN lock_not_available OR read_only_sql_transaction THEN
   -- The subtransaction rolls back both cache writes and the local timeout.
   -- Return the same computed result; source freshness checks stay mandatory.
   NULL;
  END;

 END IF;
 RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION lts_product_refresh_private_v415.card_source_key(p_user_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET "TimeZone" TO 'America/Sao_Paulo'
AS $function$
DECLARE fingerprint text; epoch bigint;
BEGIN
 SELECT e.epoch INTO epoch FROM public.lts_read_cache_epoch_v242 e WHERE singleton=true;
 -- The exact enabled statement triggers cover every semantic staging change.
 -- Unknown/disabled trigger contracts fall back to the complete semantic rows.
 -- Settlement links/contracts are also hashed because they have no epoch trigger.
 SELECT 'v307-card-state:'||epoch||':'||md5(
  CASE WHEN current_setting('session_replication_role')='origin'
   AND md5(pg_get_functiondef('public.lts_v246_invalidate_finance_cache()'::regprocedure))='6a56ed2283d25a475f1639222def3ef6'
   AND (SELECT md5(string_agg(t.tgname::text||t.tgenabled::text||pg_get_triggerdef(t.oid),'|' ORDER BY t.tgname))
    FROM pg_trigger t WHERE t.tgrelid='public.lts_open_finance_staging'::regclass AND NOT t.tgisinternal)='cd8efe4878b21fea342baab141603594'
   THEN 'v556-guarded-staging-epoch:'||p_user_id::text
   ELSE coalesce((SELECT string_agg((to_jsonb(s)-ARRAY['sync_run_id','last_seen_at','updated_at'])::text,'' ORDER BY s.id)
   FROM public.lts_open_finance_staging s WHERE s.user_id=p_user_id),'') END
  ||coalesce((SELECT string_agg(to_jsonb(i)::text,'' ORDER BY i.id)
   FROM public.card_invoices i WHERE i.user_id=p_user_id),'')
  ||coalesce((SELECT string_agg(to_jsonb(d)::text,'' ORDER BY d.id)
   FROM public.lts_card_document_supplement_v234 d WHERE d.user_id=p_user_id),'')
  ||coalesce((SELECT string_agg(to_jsonb(l)::text,'' ORDER BY l.id)
   FROM public.lts_card_documentary_payment_link_v272 l WHERE l.user_id=p_user_id),'')
  ||coalesce((SELECT string_agg(to_jsonb(c)::text,'' ORDER BY c.payment_source_id)
   FROM public.lts_card_settlement_expense_contract_v273 c WHERE c.user_id=p_user_id),'')
 ) INTO fingerprint;

 RETURN fingerprint;
END $function$;


-- Owner-scoped reads. Existing writers, financial inputs and calculations stay intact.
CREATE OR REPLACE FUNCTION lts_classification_private_v552.open_v556()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET "TimeZone"='America/Sao_Paulo' AS $$
DECLARE u uuid:=public.lts_browser_assert_user_v1(); j jsonb; c jsonb;
BEGIN
 j:=public.lts_browser_product_v1(483);
 IF jsonb_typeof(j->'mvp')='object' AND coalesce(j->>'source_complete','true')<>'false'
  AND coalesce(j->>'complete','true')<>'false' AND coalesce(j#>>'{mvp,complete}','true')<>'false'
  AND coalesce(j->>'partial','false')<>'true' THEN
  c:=public.lts_c6_completeness_state_v269(u);
  IF c->>'complete'='true' THEN
   RETURN j||jsonb_build_object('complete',true,'source_complete',true,'source_revision',c->>'source_revision','source_epoch',c->'source_epoch');
  END IF;
 END IF;
 RETURN j;
END $$;
REVOKE ALL ON FUNCTION lts_classification_private_v552.open_v556() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION lts_classification_private_v552.open_v556() TO authenticated;
CREATE OR REPLACE FUNCTION public.lts_browser_open_v556() RETURNS jsonb LANGUAGE sql SET search_path='' AS $$
 SELECT lts_classification_private_v552.open_v556()
$$;
REVOKE ALL ON FUNCTION public.lts_browser_open_v556() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.lts_browser_open_v556() TO authenticated;

CREATE OR REPLACE FUNCTION lts_classification_private_v552.review_snapshot_v556()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET "TimeZone"='America/Sao_Paulo' SET statement_timeout='18s' SET jit='off' AS $$
DECLARE u uuid:=public.lts_browser_assert_user_v1(); first_epoch bigint; last_epoch bigint;
 kind text; j jsonb; part jsonb; rows jsonb; sources jsonb:='{}'; off integer; expected integer; page integer;
 ncard integer; nincome integer; nexpense integer; ndue integer;
BEGIN
 SELECT epoch INTO first_epoch FROM public.lts_read_cache_epoch_v242 WHERE singleton;
 FOREACH kind IN ARRAY ARRAY['card','income','expense'] LOOP
  off:=0;expected:=NULL;rows:='[]';j:=NULL;
  FOR page IN 1..200 LOOP
   IF kind='card' THEN part:=public.lts_browser_card_review_queue_v312('2013-10-10',current_date,off,25,NULL);
   ELSIF kind='income' THEN part:=public.lts_browser_income_review_queue_v296('2013-10-10',current_date,off,25,NULL);
   ELSE part:=public.lts_browser_expense_review_queue_v229('2013-10-10',current_date,off,25,NULL);END IF;
   IF jsonb_typeof(part->'rows') IS DISTINCT FROM 'array' OR coalesce((part->>'row_count')::integer,-1)<0
    OR (part->>'offset')::integer IS DISTINCT FROM off OR part->>'ok'='false'
    OR coalesce((part->>'matched_count')::integer,-1)<>(part->>'row_count')::integer THEN
    RAISE EXCEPTION 'Lista de pendências incompleta.' USING ERRCODE='40001';END IF;
   IF expected IS NULL THEN expected:=(part->>'row_count')::integer;j:=part;
   ELSIF expected<>(part->>'row_count')::integer THEN RAISE EXCEPTION 'A lista mudou durante a consulta.' USING ERRCODE='40001';END IF;
   rows:=rows||(part->'rows');
   IF part->>'next_offset' IS NULL THEN EXIT;END IF;
   IF (part->>'next_offset')::integer<=off OR jsonb_array_length(part->'rows')=0 THEN
    RAISE EXCEPTION 'Não foi possível concluir a lista.' USING ERRCODE='40001';END IF;
   off:=(part->>'next_offset')::integer;
  END LOOP;
  IF jsonb_array_length(rows)<>expected THEN RAISE EXCEPTION 'A lista ainda não está completa.' USING ERRCODE='40001';END IF;
  j:=j||jsonb_build_object('rows',rows,'offset',0,'next_offset',NULL,'complete',true);
  sources:=sources||jsonb_build_object(kind,j);
 END LOOP;
 IF jsonb_typeof(sources#>'{expense,projection_decisions}') IS DISTINCT FROM 'array' THEN
  RAISE EXCEPTION 'As previsões ainda não estão disponíveis.' USING ERRCODE='40001';END IF;
 SELECT count(*) INTO ncard FROM jsonb_array_elements(sources#>'{card,rows}');
 SELECT count(*) INTO nincome FROM jsonb_array_elements(sources#>'{income,rows}');
 SELECT count(*) INTO nexpense FROM jsonb_array_elements(sources#>'{expense,rows}') e
  WHERE NOT (e->>'source_table'='lts_open_finance_staging' AND e->>'question_kind'='classification'
   AND EXISTS(SELECT FROM jsonb_array_elements_text(sources#>'{card,review_source_refs}') c WHERE c=e->>'source_ref'));
 SELECT count(*) INTO ndue FROM jsonb_array_elements(sources#>'{expense,projection_decisions}') r
  WHERE nullif(r->>'account','') IS NOT NULL AND nullif(r->>'source_ref','') IS NOT NULL
   AND coalesce(r->>'bank_confirmed','false')<>'true' AND coalesce(r->>'is_suppressed','false')<>'true'
   AND coalesce(r->>'excluded','false')<>'true' AND coalesce((r->>'signed_amount')::numeric,0)<>0
   AND coalesce(r->>'contractual_due_date',r->>'event_date',r->>'original_date')<current_date::text;
 SELECT epoch INTO last_epoch FROM public.lts_read_cache_epoch_v242 WHERE singleton;
 IF first_epoch IS DISTINCT FROM last_epoch THEN RAISE EXCEPTION 'As informações mudaram durante a consulta.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('ok',true,'version','review-snapshot-v556','complete',true,'checked_at',clock_timestamp(),
  'source_epoch',last_epoch,'sources',sources,'counts',jsonb_build_object('card',ncard,'income',nincome,'expense',nexpense,'due',ndue,'total',ncard+nincome+nexpense+ndue));
END $$;
REVOKE ALL ON FUNCTION lts_classification_private_v552.review_snapshot_v556() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION lts_classification_private_v552.review_snapshot_v556() TO authenticated;
CREATE OR REPLACE FUNCTION public.lts_browser_review_snapshot_v556() RETURNS jsonb LANGUAGE sql SET search_path='' AS $$
 SELECT lts_classification_private_v552.review_snapshot_v556()
$$;
REVOKE ALL ON FUNCTION public.lts_browser_review_snapshot_v556() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.lts_browser_review_snapshot_v556() TO authenticated;

CREATE OR REPLACE FUNCTION lts_classification_private_v552.card_receipt_v556(p_source_id uuid,p_expected_raw_hash text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET "TimeZone"='America/Sao_Paulo' AS $$
DECLARE u uuid:=public.lts_browser_assert_user_v1();j jsonb;
BEGIN
 SELECT jsonb_build_object('ok',true,'source_ref',s.id,'source_table','lts_open_finance_staging',
  'raw_hash',s.raw_hash,'receipt',jsonb_build_object('category',d.category_label,'beneficiary',d.beneficiary,
   'property_code',d.property_code,'decided_at',d.decided_at,'basis',d.decision_basis)) INTO j
 FROM public.lts_open_finance_staging s JOIN public.lts_v178_review_decision d
 ON d.user_id=s.user_id AND d.source_table='lts_open_finance_staging' AND d.source_ref=s.id::text
 WHERE s.id=p_source_id AND s.user_id=u AND s.provider_deleted_at IS NULL AND s.resource_type='card_transaction'
  AND s.raw_hash=p_expected_raw_hash AND d.category_label IS NOT NULL;
 IF j IS NULL THEN RAISE EXCEPTION 'Ainda não há confirmação desta classificação.' USING ERRCODE='PT409';END IF;
 RETURN j;
END $$;
REVOKE ALL ON FUNCTION lts_classification_private_v552.card_receipt_v556(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION lts_classification_private_v552.card_receipt_v556(uuid,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.lts_browser_card_receipt_v556(p_source_id uuid,p_expected_raw_hash text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT lts_classification_private_v552.card_receipt_v556(p_source_id,p_expected_raw_hash)
$$;
REVOKE ALL ON FUNCTION public.lts_browser_card_receipt_v556(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.lts_browser_card_receipt_v556(uuid,text) TO authenticated;
NOTIFY pgrst,'reload schema';
