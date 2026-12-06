-- The refresh worker and foreground readers can calculate the same period.
-- A memo is optional: losing its write must never lose the calculated report.
CREATE OR REPLACE FUNCTION lts_product_refresh_private_v415.try_store_report_v508(
 u uuid, report_kind text, lo date, hi date, fingerprint text, report jsonb
) RETURNS void LANGUAGE plpgsql SET search_path='' SET timezone='America/Sao_Paulo' AS $store$
DECLARE previous_limit text:=current_setting('lock_timeout');
BEGIN
 IF current_setting('transaction_read_only')::boolean OR fingerprint IS NULL THEN RETURN; END IF;
 IF NOT pg_try_advisory_xact_lock(hashtextextended(
   concat_ws('|','wealth-report',u,report_kind,current_date,lo,hi),508)) THEN RETURN; END IF;
 BEGIN
  IF previous_limit::interval=interval '0' OR previous_limit::interval>interval '75 milliseconds' THEN
   PERFORM set_config('lock_timeout','75ms',true);
  END IF;
  INSERT INTO public.lts_v229_read_cache(user_id,kind,as_of,from_date,to_date,payload,source_fingerprint,refreshed_at)
   VALUES(u,report_kind,current_date,lo,hi,report,fingerprint,clock_timestamp())
   ON CONFLICT(user_id,kind,as_of,from_date,to_date) DO UPDATE
   SET payload=excluded.payload,source_fingerprint=excluded.source_fingerprint,refreshed_at=excluded.refreshed_at;
  PERFORM set_config('lock_timeout',previous_limit,true);
 EXCEPTION WHEN lock_not_available OR read_only_sql_transaction THEN
  -- PostgreSQL restores the previous local settings on subtransaction rollback.
  NULL;
 END;
END $store$;
REVOKE ALL ON FUNCTION lts_product_refresh_private_v415.try_store_report_v508(uuid,text,date,date,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;

DO $patch$
DECLARE row_spec record; original text; revised text;
BEGIN
 FOR row_spec IN SELECT * FROM (VALUES
  ('public.lts_flow_operational_read_v229(uuid,date,date)'::regprocedure,'e8e4b68cbe690488531c26417d154f23',
   $arg$p_user_id,'operational',p_from,p_to,k,j$arg$),
  ('public.lts_browser_flow_v241(date,date)'::regprocedure,'3654a88072a03decd0f4ba2113ad4d86',
   $arg$u,'flow_v241_exact_v254',p_from,p_to,k,j$arg$),
  ('public.lts_browser_flow_v242(date,date)'::regprocedure,'f5e81a78304316331dcbbe9dcca86627',
   $arg$u,'flow_v242',p_from,p_to,'v246.1:'||cache_epoch||':'||freshness_key,j$arg$)
 ) x(signature,body_hash,call_args) LOOP
  original:=pg_get_functiondef(row_spec.signature);
  IF position('try_store_report_v508' in original)>0 THEN CONTINUE; END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=row_spec.signature)<>row_spec.body_hash THEN
   RAISE EXCEPTION 'Unexpected predecessor for %',row_spec.signature;
  END IF;
  revised:=regexp_replace(original,
   'INSERT INTO public\.lts_v229_read_cache\([^;]+;',
   'PERFORM lts_product_refresh_private_v415.try_store_report_v508('||row_spec.call_args||');');
  IF revised=original THEN RAISE EXCEPTION 'Memo write missing'; END IF;
  EXECUTE revised;
 END LOOP;
END $patch$;

-- Only the default month is prepared. Other periods use the original reader.
CREATE OR REPLACE FUNCTION lts_product_refresh_private_v415.month_key_v508(u uuid,card_revision text)
RETURNS text LANGUAGE sql STABLE SET search_path='' SET timezone='America/Sao_Paulo' AS $key$
 SELECT md5(jsonb_build_array(current_date, e.epoch, r.revision, card_revision,
  public.lts_flow_bank_freshness_key_v246(u),
  (SELECT jsonb_agg(to_jsonb(c) ORDER BY c.estimate_key) FROM lts_cash_private_v505.card_estimate c WHERE c.user_id=u)
 )::text)
 FROM public.lts_read_cache_epoch_v242 e CROSS JOIN lts_product_refresh_private_v415.review_input_epoch_v465 r
 WHERE e.singleton AND r.singleton
$key$;
REVOKE ALL ON FUNCTION lts_product_refresh_private_v415.month_key_v508(uuid,text) FROM PUBLIC,anon,authenticated,service_role;

DO $monthly$
DECLARE sig regprocedure:='public.lts_browser_month_overview_v393(date,date)'::regprocedure;
 def text:=pg_get_functiondef(sig);anchor text:=' f:=public.lts_browser_flow_v242(p_from,p_to);';
BEGIN
 IF position('month_key_v508' in def)>0 THEN RETURN; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=sig)<>'b7d1e3c35ed1a466943e932fa0949dc1' THEN
  RAISE EXCEPTION 'Unexpected monthly reader'; END IF;
 def:=replace(def,'DECLARE u uuid','DECLARE cache_key text; u uuid');
 def:=replace(def,anchor,$before$
 IF p_from=date_trunc('month',current_date)::date AND p_to=(p_from+interval '1 month - 1 day')::date THEN
  cache_key:=lts_product_refresh_private_v415.month_key_v508(u,revision);
  SELECT payload INTO j FROM public.lts_v229_read_cache WHERE user_id=u AND as_of=current_date
   AND kind='month_v508' AND from_date=p_from AND to_date=p_to AND source_fingerprint=cache_key
   AND refreshed_at>clock_timestamp()-interval '10 minutes';
  IF FOUND AND cache_key=lts_product_refresh_private_v415.month_key_v508(u,revision) THEN
   RETURN public.lts_card_read_finish_v269(u,revision,j);
  END IF;
 END IF;
$before$||anchor);
 def:=replace(def,' RETURN public.lts_card_read_finish_v269(u,revision,j);'||chr(10)||'END',
 $after$
 IF cache_key IS NOT NULL AND cache_key=lts_product_refresh_private_v415.month_key_v508(u,revision) THEN
  PERFORM lts_product_refresh_private_v415.try_store_report_v508(u,'month_v508',p_from,p_to,cache_key,j);
 END IF;
 RETURN public.lts_card_read_finish_v269(u,revision,j);
END$after$);
 IF strpos(def,'''month_v508'',p_from')=0 THEN RAISE EXCEPTION 'Monthly write not installed';END IF;
 EXECUTE def;
END $monthly$;

CREATE OR REPLACE FUNCTION lts_product_refresh_private_v415.prepare_month_v508()
RETURNS void LANGUAGE plpgsql SET search_path='' SET timezone='America/Sao_Paulo' AS $warm$
DECLARE u uuid:=public.lts_open_finance_pilot_owner_v1();lo date:=date_trunc('month',current_date)::date;
 hi date:=(lo+interval '1 month - 1 day')::date; rev text; fingerprint text; previous_claims text:=current_setting('request.jwt.claims',true);
BEGIN
 IF u IS NULL OR EXISTS(SELECT FROM lts_product_refresh_private_v415.queue WHERE user_id=u AND state IN ('pending','running'))
   OR NOT pg_try_advisory_xact_lock(hashtextextended('wealth-month-warm',508)) THEN RETURN;END IF;
 PERFORM set_config('request.jwt.claims',(SELECT jsonb_build_object('sub',id,'email',email,'role','service_role')::text FROM auth.users WHERE id=u),true);
 rev:=public.lts_card_read_start_v269(u);
 fingerprint:=lts_product_refresh_private_v415.month_key_v508(u,rev);
 IF NOT EXISTS(SELECT FROM public.lts_v229_read_cache WHERE user_id=u AND kind='month_v508' AND as_of=current_date
  AND from_date=lo AND to_date=hi AND source_fingerprint=fingerprint AND refreshed_at>clock_timestamp()-interval '8 minutes') THEN
  -- The prior committed result remains visible while a new one is prepared.
  DELETE FROM public.lts_v229_read_cache WHERE user_id=u AND kind='month_v508' AND as_of=current_date AND from_date=lo AND to_date=hi;
  PERFORM public.lts_browser_month_overview_v393(lo,hi);
 END IF;
 PERFORM set_config('request.jwt.claims',coalesce(previous_claims,''),true);
END $warm$;
REVOKE ALL ON FUNCTION lts_product_refresh_private_v415.prepare_month_v508() FROM PUBLIC,anon,authenticated,service_role;
DO $schedule$
DECLARE job cron.job%ROWTYPE;
BEGIN
 SELECT * INTO STRICT job FROM cron.job WHERE jobname='lts_product_refresh_pending_v415';
 IF strpos(job.command,'prepare_month_v508()')=0 THEN
  PERFORM cron.alter_job(job.jobid,command:=job.command||$step$
BEGIN;
SET LOCAL statement_timeout='45s';
SET LOCAL lock_timeout='400ms';
SELECT lts_product_refresh_private_v415.prepare_month_v508();
COMMIT;
$step$);
 END IF;
END $schedule$;