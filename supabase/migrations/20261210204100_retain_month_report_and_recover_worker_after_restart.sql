DO $patch$
DECLARE target regprocedure:='lts_product_refresh_private_v415.prepare_month_v508()'::regprocedure;
 src text:=pg_get_functiondef(target);
 old_key text:='fingerprint:=lts_product_refresh_private_v415.month_key_v508(u,rev);';
 new_key text:=$key$fingerprint:='partial-families-v1:'||lts_product_refresh_private_v415.month_key_v508(u,rev);$key$;
 old_delete text:=$line$DELETE FROM public.lts_v229_read_cache WHERE user_id=u AND kind='month_v508' AND as_of=current_date AND from_date=lo AND to_date=hi;$line$;
BEGIN
 IF strpos(src,old_key)>0 AND strpos(src,old_delete)>0 THEN
 EXECUTE replace(replace(src,old_key,new_key),old_delete,'-- Reader replaces the last successful report atomically.');
 ELSIF strpos(src,new_key)=0 THEN RAISE EXCEPTION 'Unexpected monthly preparation'; END IF;
 target:='lts_product_refresh_private_v415.prepare(boolean)'::regprocedure;
 src:=pg_get_functiondef(target);
 IF strpos(src,'pg_postmaster_start_time()')=0 THEN
 IF strpos(src,'lease_expires_at<t')=0 OR strpos(src,'x.lease_expires_at<t')=0 THEN RAISE EXCEPTION 'Unexpected refresh lease'; END IF;
 src:=replace(src,' AND lease_expires_at<t',' AND (lease_expires_at<t OR started_at<pg_postmaster_start_time())');
 src:=replace(src,' AND x.lease_expires_at<t',' AND (x.lease_expires_at<t OR x.started_at<pg_postmaster_start_time())');
 EXECUTE src;
 END IF;
END $patch$;
