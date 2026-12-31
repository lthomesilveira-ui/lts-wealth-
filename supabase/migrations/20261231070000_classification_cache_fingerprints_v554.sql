-- V554: source-bound memo keys let classification skip locked derived caches.
-- CREATE OR REPLACE only. No financial record or original source is changed.
CREATE OR REPLACE FUNCTION public.lts_operational_source_key_v238(p_user_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET "TimeZone" TO 'America/Sao_Paulo'
AS $function$
DECLARE e bigint; result text; prior_lock_timeout text;
BEGIN
 SELECT epoch INTO e FROM public.lts_read_cache_epoch_v242 WHERE singleton=true;
 SELECT payload->>'value' INTO result FROM public.lts_v229_read_cache WHERE user_id=p_user_id AND kind='operational_key_v242' AND as_of=current_date AND from_date=current_date AND to_date=current_date AND source_fingerprint='operational-key-v554:'||e::text AND refreshed_at>clock_timestamp()-interval '30 minutes';
 IF FOUND THEN RETURN result; END IF;
 result:=md5(public.lts_operational_source_key_pre_v242(p_user_id)||':review-epoch-v554:'||e::text);
 IF e<>(SELECT epoch FROM public.lts_read_cache_epoch_v242 WHERE singleton=true) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='source changed during read'; END IF;
 IF NOT current_setting('transaction_read_only')::boolean THEN
 BEGIN
 -- A derived memo must not serialize otherwise independent financial reads.
 IF pg_try_advisory_xact_lock(hashtextextended('lts:operational-key:'||coalesce(p_user_id::text,'null')||':'||current_date::text,332)) THEN
  prior_lock_timeout:=current_setting('lock_timeout');
  IF prior_lock_timeout::interval=interval '0' OR prior_lock_timeout::interval>interval '100 milliseconds' THEN
   PERFORM set_config('lock_timeout','100ms',true);
  END IF;
  INSERT INTO public.lts_v229_read_cache(user_id,kind,as_of,from_date,to_date,payload,refreshed_at,source_fingerprint)
  VALUES(p_user_id,'operational_key_v242',current_date,current_date,current_date,jsonb_build_object('value',result),clock_timestamp(),'operational-key-v554:'||e::text)
  ON CONFLICT(user_id,kind,as_of,from_date,to_date) DO UPDATE SET payload=excluded.payload,refreshed_at=excluded.refreshed_at,source_fingerprint=excluded.source_fingerprint;
  PERFORM set_config('lock_timeout',prior_lock_timeout,true);
 END IF;
 EXCEPTION WHEN read_only_sql_transaction OR lock_not_available THEN NULL;
 END;
 END IF;
 RETURN result;
END $function$
;
CREATE OR REPLACE FUNCTION public.lts_flow_read_source_key_v247(p_user_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
 SET "TimeZone" TO 'America/Sao_Paulo'
AS $function$
DECLARE memo jsonb; key_value text; source_epoch bigint; freshness_key text; cache_key text;
BEGIN
 SELECT epoch INTO source_epoch FROM public.lts_read_cache_epoch_v242 WHERE singleton=true;
 SELECT md5(jsonb_agg(jsonb_build_object('bank',p->>'bank','as_of',p->>'as_of',
 'fresh',(p->>'as_of')::timestamptz BETWEEN current_timestamp-interval '24 hours' AND current_timestamp)
 ORDER BY p->>'bank')::text) INTO freshness_key
 FROM jsonb_array_elements(public.lts_open_finance_checking_positions_v1(p_user_id)) p;
 cache_key:='flow-key-v554:'||source_epoch||':'||freshness_key||':'||public.lts_scheduled_transfer_revision_v293(p_user_id);
 SELECT payload INTO memo FROM public.lts_v229_read_cache c
 WHERE c.user_id=p_user_id AND c.kind='flow_source_key_v243' AND c.as_of=current_date
 AND c.from_date=current_date AND c.to_date=current_date AND c.source_fingerprint=cache_key
 AND c.refreshed_at>clock_timestamp()-interval '5 minutes';
 IF memo IS NOT NULL THEN RETURN memo#>>'{}'; END IF;
 key_value:=md5(public.lts_flow_read_key_engine_v243(p_user_id)||':due-cash-v505:schedules-v293:'||public.lts_scheduled_transfer_revision_v293(p_user_id)||':review-epoch-v554:'||source_epoch::text);
 IF source_epoch IS DISTINCT FROM (SELECT epoch FROM public.lts_read_cache_epoch_v242 WHERE singleton=true) THEN
  RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='source changed during read';
 END IF;
 IF NOT current_setting('transaction_read_only')::boolean THEN
  IF NOT current_setting('transaction_read_only')::boolean THEN
 BEGIN
 PERFORM lts_read_private_v430.try_cache_put(p_user_id,'flow_source_key_v243',current_date,current_date,current_date,to_jsonb(key_value),cache_key); /* optional_flow_memo_v455 */
 EXCEPTION WHEN read_only_sql_transaction THEN NULL;
 END;
 END IF;
  END IF;
 RETURN key_value;
END $function$
;
CREATE OR REPLACE FUNCTION public.lts_v246_invalidate_finance_cache()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE changed boolean:=false; ignored text[]:=ARRAY[]::text[];
BEGIN
 IF TG_TABLE_SCHEMA='public' AND left(TG_TABLE_NAME,7)='health_' THEN RETURN NULL; END IF;
 IF TG_OP='TRUNCATE' THEN changed:=true;
 ELSIF TG_TABLE_NAME='lts_open_finance_observation' THEN
  IF TG_OP='INSERT' THEN
   SELECT EXISTS(SELECT 1 FROM new_rows n
    WHERE n.resource_type='balance' AND n.normalized_payload->>'account_type'='CHECKING_ACCOUNT'
    AND NOT EXISTS(SELECT 1 FROM public.lts_open_finance_observation o
      WHERE o.user_id=n.user_id AND o.connection_id=n.connection_id AND o.resource_type='balance'
       AND o.normalized_payload->>'account_type'='CHECKING_ACCOUNT'
       AND o.provider_record_id=n.provider_record_id AND o.raw_hash=n.raw_hash
       AND o.normalized_payload=n.normalized_payload AND o.raw_payload=n.raw_payload
       AND NOT EXISTS(SELECT 1 FROM new_rows inserted WHERE inserted.id=o.id))) INTO changed;
  ELSIF TG_OP='DELETE' THEN
   SELECT EXISTS(SELECT 1 FROM old_rows WHERE resource_type='balance' AND normalized_payload->>'account_type'='CHECKING_ACCOUNT') INTO changed;
  ELSE
   SELECT EXISTS(
    (SELECT to_jsonb(n)-ARRAY['sync_run_id','observed_at','ingest_action','reconciliation'] FROM new_rows n
      WHERE resource_type='balance' AND normalized_payload->>'account_type'='CHECKING_ACCOUNT'
     EXCEPT ALL
     SELECT to_jsonb(o)-ARRAY['sync_run_id','observed_at','ingest_action','reconciliation'] FROM old_rows o
      WHERE resource_type='balance' AND normalized_payload->>'account_type'='CHECKING_ACCOUNT')
    UNION ALL
    (SELECT to_jsonb(o)-ARRAY['sync_run_id','observed_at','ingest_action','reconciliation'] FROM old_rows o
      WHERE resource_type='balance' AND normalized_payload->>'account_type'='CHECKING_ACCOUNT'
     EXCEPT ALL
     SELECT to_jsonb(n)-ARRAY['sync_run_id','observed_at','ingest_action','reconciliation'] FROM new_rows n
      WHERE resource_type='balance' AND normalized_payload->>'account_type'='CHECKING_ACCOUNT')) INTO changed;
  END IF;
 ELSIF TG_OP='INSERT' THEN SELECT EXISTS(SELECT 1 FROM new_rows) INTO changed;
 ELSIF TG_OP='DELETE' THEN SELECT EXISTS(SELECT 1 FROM old_rows) INTO changed;
 ELSE
  IF TG_TABLE_NAME='lts_open_finance_staging' THEN ignored:=ARRAY['sync_run_id','last_seen_at','updated_at'];
  ELSIF TG_TABLE_NAME='lts_open_finance_connection' THEN ignored:=ARRAY['last_attempt_at','last_success_at','last_error_code','last_error_summary','updated_at']; END IF;
  SELECT EXISTS(
   (SELECT to_jsonb(n)-ignored FROM new_rows n EXCEPT ALL SELECT to_jsonb(o)-ignored FROM old_rows o)
   UNION ALL
   (SELECT to_jsonb(o)-ignored FROM old_rows o EXCEPT ALL SELECT to_jsonb(n)-ignored FROM new_rows n)) INTO changed;
 END IF;
 IF changed THEN
  UPDATE public.lts_read_cache_epoch_v242 SET epoch=epoch+1 WHERE singleton=true;
  IF TG_TABLE_SCHEMA='public' AND TG_TABLE_NAME='lts_v178_review_decision'
     AND TG_OP IN ('INSERT','UPDATE') AND FOUND THEN
   -- Each of these memo readers requires the financial epoch (directly,
   -- in the card revision, or in its guarded report fingerprint).
   -- The epoch change is mandatory. Only physical eviction can be deferred.
   DECLARE versioned CONSTANT text[]:=ARRAY[
    'card_source_v262','card_completeness_v269','card_cycles_snapshot_v307',
    'corrected_cash_v1_v268','historical_cash_v4_v243','flow_source_key_v243',
    'lts_payroll_bank_matches_v231_v243','lts_card_invoice_amounts_v230_v243',
    'operational_key_v242','workbook_first_c6_v253','flow_v241_exact_v254',
    'flow_v242','expenses_v251','month_v508','expense_review_pending_v450',
    'long_flow_raw_v450','history','operational'
   ];
   BEGIN
    -- V554: history and operational fingerprints include the mandatory epoch.
    -- Locked memo eviction is optional; unknown memo kinds retain strict invalidation.
    DELETE FROM public.lts_v229_read_cache c
     WHERE c.user_id IS NOT NULL AND NOT (c.kind=ANY(versioned));
    WITH disposable AS MATERIALIZED (
     SELECT r.ctid FROM public.lts_v229_read_cache r
      WHERE r.user_id IS NOT NULL AND r.kind=ANY(versioned)
      FOR UPDATE OF r SKIP LOCKED
    )
    DELETE FROM public.lts_v229_read_cache c USING disposable d
     WHERE c.ctid=d.ctid AND c.user_id IS NOT NULL AND c.kind=ANY(versioned);
   END;
  ELSE
   DELETE FROM public.lts_v229_read_cache WHERE user_id IS NOT NULL;
  END IF;
 END IF;
 RETURN NULL;
END $function$
;

-- Optional persistence must not serialize a fresh history response.
CREATE OR REPLACE FUNCTION public.lts_flow_history_read_v229(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET "TimeZone" TO 'America/Sao_Paulo'
AS $function$
DECLARE u uuid:=public.lts_browser_assert_user_v1(); j jsonb; hf date; ht date; source_key text;
BEGIN
 source_key:=public.lts_flow_read_source_key_v247(u);
 SELECT payload INTO j FROM public.lts_v229_read_cache WHERE user_id=u AND kind='history' AND payload->>'source_revision'='correlated-cash-v247' AND payload->>'source_fingerprint'=source_key AND as_of=current_date AND from_date<=p_from AND to_date>=p_to ORDER BY refreshed_at DESC LIMIT 1;
 IF j IS NULL THEN
  hf:=p_from;ht:=p_to;
  j:=(public.lts_browser_flow_v12(hf,ht)->'flow')||jsonb_build_object('source_revision','correlated-cash-v247','source_fingerprint',source_key);
  IF NOT current_setting('transaction_read_only')::boolean THEN
 BEGIN
 PERFORM lts_read_private_v430.try_cache_put(u,'history',current_date,hf,ht,j,source_key);
 -- A cache write is optional: preserve the computed result on contention.
 EXCEPTION WHEN read_only_sql_transaction OR lock_not_available THEN NULL;
 END;
 END IF;
 END IF;
 RETURN j||jsonb_build_object('from',p_from,'to',p_to,'historical',(j->'historical')||jsonb_build_object(
  'days',coalesce((SELECT jsonb_agg(x ORDER BY x->>'date') FROM jsonb_array_elements(j#>'{historical,days}') x WHERE (x->>'date')::date BETWEEN p_from AND p_to),'[]'),
  'events',coalesce((SELECT jsonb_agg(x ORDER BY x->>'event_date') FROM jsonb_array_elements(j#>'{historical,events}') x WHERE (x->>'event_date')::date BETWEEN p_from AND p_to),'[]')));
END $function$
;
