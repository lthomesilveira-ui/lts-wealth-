CREATE SCHEMA lts_product_refresh_private_v415;
CREATE SCHEMA lts_read_private_v430;
CREATE TABLE public.lts_read_cache_epoch_v242(singleton boolean PRIMARY KEY,epoch bigint NOT NULL);
INSERT INTO public.lts_read_cache_epoch_v242 VALUES(true,1);
CREATE TABLE public.lts_v229_read_cache(user_id uuid NOT NULL,kind text NOT NULL,as_of date NOT NULL,from_date date NOT NULL,to_date date NOT NULL,payload jsonb,source_fingerprint text,refreshed_at timestamptz DEFAULT now(),PRIMARY KEY(user_id,kind,as_of,from_date,to_date));
CREATE TABLE public.lts_v178_review_decision(user_id uuid,source_ref text,category_label text);
CREATE TABLE public.fixture_original(event_date date,amount numeric);
INSERT INTO public.fixture_original VALUES('2026-12-30',123.45);
CREATE TABLE public.fixture_keys(name text PRIMARY KEY,value text);
CREATE FUNCTION public.lts_browser_assert_user_v1() RETURNS uuid LANGUAGE sql AS $$SELECT '00000000-0000-4000-8000-000000000001'::uuid$$;
CREATE FUNCTION public.lts_operational_source_key_pre_v242(uuid) RETURNS text LANGUAGE sql AS $$SELECT 'constant-underlying-key'::text$$;
CREATE FUNCTION public.lts_open_finance_checking_positions_v1(uuid) RETURNS jsonb LANGUAGE sql AS $$SELECT '[]'::jsonb$$;
CREATE FUNCTION public.lts_scheduled_transfer_revision_v293(uuid) RETURNS text LANGUAGE sql AS $$SELECT 'constant-schedules'::text$$;
CREATE FUNCTION public.lts_flow_read_key_engine_v243(uuid) RETURNS text LANGUAGE sql AS $$SELECT 'constant-flow-key'::text$$;
CREATE OR REPLACE FUNCTION lts_read_private_v430.try_cache_put(p_user_id uuid, p_kind text, p_as_of date, p_from date, p_to date, p_payload jsonb, p_fingerprint text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE previous_lock_timeout text;
BEGIN
 IF current_setting('transaction_read_only')::boolean THEN RETURN false; END IF;
 IF NOT pg_try_advisory_xact_lock(hashtextextended(concat_ws('|',
  'lts:optional-memo-v430',p_user_id::text,p_kind,p_as_of::text,p_from::text,p_to::text),430))
 THEN RETURN false; END IF;
 previous_lock_timeout:=current_setting('lock_timeout');
 BEGIN
  IF previous_lock_timeout::interval=interval '0'
   OR previous_lock_timeout::interval>interval '100 milliseconds' THEN
   PERFORM set_config('lock_timeout','100ms',true);
  END IF;
  INSERT INTO public.lts_v229_read_cache(user_id,kind,as_of,from_date,to_date,payload,source_fingerprint,refreshed_at)
  VALUES(p_user_id,p_kind,p_as_of,p_from,p_to,p_payload,p_fingerprint,clock_timestamp())
  ON CONFLICT(user_id,kind,as_of,from_date,to_date) DO UPDATE
   SET payload=excluded.payload,source_fingerprint=excluded.source_fingerprint,refreshed_at=excluded.refreshed_at;
  PERFORM set_config('lock_timeout',previous_lock_timeout,true);
 EXCEPTION WHEN read_only_sql_transaction OR lock_not_available OR deadlock_detected THEN
  -- The failed subtransaction has rolled back both the optional write and
  -- its local setting. Do not turn a cache collision into missing cash data.
  RETURN false;
 END;
 RETURN true;
END $function$
;
CREATE FUNCTION lts_product_refresh_private_v415.try_store_report_v508(uuid,text,date,date,text,jsonb) RETURNS void LANGUAGE sql AS $$SELECT pg_sleep(0)$$;
CREATE FUNCTION public.lts_flow_past_operational_v2(uuid,date,date) RETURNS TABLE(event_date date,signed_amount numeric,account_assignment text,excluded_from_spend boolean,category text) LANGUAGE sql AS $$SELECT current_date,123.45::numeric,'Conta fictícia'::text,false,CASE WHEN epoch=1 THEN 'Antes' ELSE 'Depois' END FROM public.lts_read_cache_epoch_v242 WHERE singleton$$;
CREATE FUNCTION public.lts_browser_flow_v12(date,date) RETURNS jsonb LANGUAGE sql AS $$SELECT jsonb_build_object('flow',jsonb_build_object('historical',jsonb_build_object('days','[]'::jsonb,'events',jsonb_build_array(jsonb_build_object('event_date',current_date,'category',CASE WHEN epoch=1 THEN 'Antes' ELSE 'Depois' END))))) FROM public.lts_read_cache_epoch_v242 WHERE singleton$$;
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
 INSERT INTO public.lts_v229_read_cache(user_id,kind,as_of,from_date,to_date,payload) VALUES(u,'history',current_date,hf,ht,j)
  ON CONFLICT(user_id,kind,as_of,from_date,to_date) DO UPDATE SET payload=excluded.payload,refreshed_at=now();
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
CREATE OR REPLACE FUNCTION public.lts_flow_operational_read_v229(p_user_id uuid, p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET "TimeZone" TO 'America/Sao_Paulo'
AS $function$
DECLARE j jsonb; k text:=public.lts_operational_source_key_v238(p_user_id);
BEGIN
 SELECT payload INTO j FROM public.lts_v229_read_cache WHERE user_id=p_user_id AND kind='operational' AND as_of=current_date
 AND from_date<=p_from AND to_date>=p_to AND source_fingerprint=k ORDER BY refreshed_at DESC LIMIT 1;
 IF j IS NULL THEN
  SELECT coalesce(jsonb_agg(to_jsonb(x)||jsonb_build_object('account_attribution',x.account_assignment,'excluded',x.excluded_from_spend,
  'direction',CASE WHEN x.signed_amount<0 THEN 'saida' ELSE 'entrada' END)),'[]') INTO j FROM public.lts_flow_past_operational_v2(p_user_id,p_from,p_to) x;
  IF NOT current_setting('transaction_read_only')::boolean THEN
 BEGIN
 PERFORM lts_product_refresh_private_v415.try_store_report_v508(p_user_id,'operational',p_from,p_to,k,j);
 EXCEPTION WHEN read_only_sql_transaction THEN NULL;
 END;
 END IF;
 END IF;
 RETURN coalesce((SELECT jsonb_agg(x) FROM jsonb_array_elements(j) x WHERE (x->>'event_date')::date BETWEEN p_from AND p_to),'[]');
END
$function$
;