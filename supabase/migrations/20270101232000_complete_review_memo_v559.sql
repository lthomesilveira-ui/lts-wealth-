CREATE OR REPLACE FUNCTION lts_classification_private_v552.review_snapshot_origin_v559()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET "TimeZone" TO 'America/Sao_Paulo'
 SET statement_timeout TO '18s'
 SET jit TO 'off'
AS $function$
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
END $function$
;
REVOKE ALL ON FUNCTION lts_classification_private_v552.review_snapshot_origin_v559() FROM PUBLIC,anon,authenticated;

-- Reuse only a complete result with the same owner, date, full review guard,
-- product generation and projection policy. No finance records are written.
CREATE OR REPLACE FUNCTION lts_classification_private_v552.review_snapshot_v556()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET "TimeZone"='America/Sao_Paulo' SET statement_timeout='18s' SET jit='off' AS $memo$
DECLARE
 u uuid:=public.lts_browser_assert_user_v1(); g jsonb; g_after jsonb; token jsonb; after_token jsonb;
 fingerprint text; result jsonb; old_lock text; started timestamptz:=clock_timestamp();
BEGIN
 g:=lts_product_refresh_private_v415.review_guard_v450(u);
 SELECT jsonb_build_array(p.refreshed_at,p.payload_version,lts_product_refresh_private_v415.status(u))
 INTO token FROM public.lts_product_read_cache p WHERE p.user_id=u;
 IF g IS NOT NULL AND token IS NOT NULL THEN
  fingerprint:='review-v559:'||md5(jsonb_build_array(g,token)::text);
  SELECT payload INTO result FROM public.lts_v229_read_cache
   WHERE user_id=u AND kind='review_complete_v559' AND as_of=current_date
    AND from_date='2013-10-10' AND to_date=current_date AND source_fingerprint=fingerprint;
  IF FOUND AND result->>'complete'='true' AND result->>'ok'='true' THEN
   RETURN result||jsonb_build_object('validation',jsonb_build_object('version','v559','cache_hit',true,
    'validated_at',clock_timestamp(),'elapsed_ms',round(extract(epoch from clock_timestamp()-started)*1000,2)));
  END IF;
 END IF;
 result:=lts_classification_private_v552.review_snapshot_origin_v559();
 g_after:=lts_product_refresh_private_v415.review_guard_v450(u);
 SELECT jsonb_build_array(p.refreshed_at,p.payload_version,lts_product_refresh_private_v415.status(u))
 INTO after_token FROM public.lts_product_read_cache p WHERE p.user_id=u;
 IF g IS DISTINCT FROM g_after OR token IS DISTINCT FROM after_token THEN
  RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='As informações mudaram durante a consulta.';
 END IF;
 IF g IS NOT NULL AND token IS NOT NULL AND result->>'complete'='true' AND result->>'ok'='true'
  AND NOT current_setting('transaction_read_only')::boolean THEN
  old_lock:=current_setting('lock_timeout');
  BEGIN
   IF old_lock::interval=interval '0' OR old_lock::interval>interval '100ms' THEN PERFORM set_config('lock_timeout','100ms',true);END IF;
   INSERT INTO public.lts_v229_read_cache(user_id,kind,as_of,from_date,to_date,payload,refreshed_at,source_fingerprint)
   VALUES(u,'review_complete_v559',current_date,'2013-10-10',current_date,result,clock_timestamp(),fingerprint)
   ON CONFLICT(user_id,kind,as_of,from_date,to_date) DO UPDATE
    SET payload=excluded.payload,refreshed_at=excluded.refreshed_at,source_fingerprint=excluded.source_fingerprint;
   PERFORM set_config('lock_timeout',old_lock,true);
  EXCEPTION WHEN lock_not_available OR read_only_sql_transaction THEN NULL;END;
 END IF;
 RETURN result||jsonb_build_object('validation',jsonb_build_object('version','v559','cache_hit',false,
  'validated_at',clock_timestamp(),'elapsed_ms',round(extract(epoch from clock_timestamp()-started)*1000,2)));
END $memo$;

