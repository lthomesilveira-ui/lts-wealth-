-- Read-cache only. Original financial rows and the canonical overlays are unchanged.
CREATE OR REPLACE FUNCTION lts_classification_private_v552.open_v556()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET "TimeZone"='America/Sao_Paulo' AS $$
DECLARE u uuid:=public.lts_browser_assert_user_v1(); j jsonb; c jsonb; refresh jsonb;
 started timestamptz:=clock_timestamp(); fingerprint text; epoch_before bigint; previous_lock text;
BEGIN
 -- The new HTTP path is not the old presentation-negotiation path. Perform
 -- its canonical card precheck before asking the original reader for a product.
 c:=public.lts_c6_completeness_state_v269(u);
 SELECT epoch INTO epoch_before FROM public.lts_read_cache_epoch_v242 WHERE singleton;
 refresh:=lts_product_refresh_private_v415.status(u);
 SELECT md5(jsonb_build_array(current_date,epoch_before,c->>'source_revision',refresh,
   p.refreshed_at,p.payload_version,
   (SELECT sha256 FROM public.legacy_namespace WHERE usuario_id=u AND chave='lts_owner_projection_policy_v412'),
   (SELECT sha256 FROM public.legacy_namespace WHERE usuario_id=u AND chave='lts_projection_reference_v412'))::text)
 INTO fingerprint FROM public.lts_product_read_cache p WHERE user_id=u;
 SELECT payload INTO j FROM public.lts_v229_read_cache
 WHERE user_id=u AND kind='opening_v557' AND as_of=current_date AND from_date=current_date AND to_date=current_date
  AND source_fingerprint=fingerprint AND refreshed_at>clock_timestamp()-interval '60 seconds';
 IF FOUND AND j->>'complete'='true' AND j->>'source_complete'='true' AND jsonb_typeof(j->'mvp')='object' THEN
  RETURN j||jsonb_build_object('opening',jsonb_build_object('version','v557','stage','complete_snapshot','cache_hit',true,
   'elapsed_ms',round(extract(epoch FROM clock_timestamp()-started)*1000,2),'request_version',refresh->'request_version'));
 END IF;
 j:=public.lts_browser_product_v1(483);
 IF epoch_before IS DISTINCT FROM (SELECT epoch FROM public.lts_read_cache_epoch_v242 WHERE singleton) THEN
  RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Os dados mudaram durante a abertura. Tente novamente.';
 END IF;
 IF jsonb_typeof(j->'mvp')='object' AND coalesce(j->>'source_complete','true')<>'false'
  AND coalesce(j->>'complete','true')<>'false' AND coalesce(j#>>'{mvp,complete}','true')<>'false'
  AND coalesce(j->>'partial','false')<>'true' AND c->>'complete'='true' THEN
  j:=j||jsonb_build_object('complete',true,'source_complete',true,'source_revision',c->>'source_revision','source_epoch',c->'source_epoch');
  previous_lock:=current_setting('lock_timeout');
  BEGIN
   IF previous_lock::interval=interval '0' OR previous_lock::interval>interval '100 milliseconds' THEN PERFORM set_config('lock_timeout','100ms',true); END IF;
   INSERT INTO public.lts_v229_read_cache(user_id,kind,as_of,from_date,to_date,payload,refreshed_at,source_fingerprint)
   VALUES(u,'opening_v557',current_date,current_date,current_date,j,clock_timestamp(),fingerprint)
   ON CONFLICT(user_id,kind,as_of,from_date,to_date) DO UPDATE SET payload=excluded.payload,refreshed_at=excluded.refreshed_at,source_fingerprint=excluded.source_fingerprint;
   PERFORM set_config('lock_timeout',previous_lock,true);
  EXCEPTION WHEN lock_not_available OR read_only_sql_transaction THEN NULL; END;
 END IF;
 RETURN j||jsonb_build_object('opening',jsonb_build_object('version','v557',
  'stage',CASE WHEN jsonb_typeof(j->'mvp')='object' THEN 'canonical_product' ELSE 'waiting_card_guard_or_prepared_product' END,
  'cache_hit',false,'elapsed_ms',round(extract(epoch FROM clock_timestamp()-started)*1000,2),
  'request_version',refresh->'request_version','refresh_state',refresh->'state'));
END $$;
REVOKE ALL ON FUNCTION lts_classification_private_v552.open_v556() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION lts_classification_private_v552.open_v556() TO authenticated;
NOTIFY pgrst,'reload schema';
