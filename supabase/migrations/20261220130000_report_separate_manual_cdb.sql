-- Preserve cash and the automatic sweep. A separate owner-reported CDB
-- is carried at principal in the asset report, outside confirmed liquidity.
CREATE FUNCTION lts_cash_private_v505.reported_cdb(owner_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' SET timezone='America/Sao_Paulo'
AS $f$
 WITH record AS (
  SELECT settings->'manual_cdb_v1' p FROM public.app_settings
  WHERE user_id=owner_id AND settings#>>'{manual_cdb_v1,state}'='owner_reported'
 )
 SELECT jsonb_build_object(
  'name','CDB DI Bradesco', 'application_date',s.posting_date,
  'amount_brl',-s.signed_amount,'source_date',s.provider_updated_at::date,
  'bank_status',s.normalized_payload->>'status','liquidity_confirmed',false)
 FROM record r JOIN public.lts_open_finance_staging s
 ON s.id::text=r.p->>'source_id' AND s.user_id=owner_id
 WHERE s.institution_code='237' AND s.resource_type='transaction' AND s.currency='BRL'
  AND s.provider_account_ref=r.p->>'account_ref' AND s.provider_record_id=r.p->>'provider_ref'
  AND s.provider_deleted_at IS NULL AND s.signed_amount<0 AND s.posting_date<=current_date
  AND s.normalized_payload->>'status' IN ('PENDING','POSTED')
  AND s.raw_payload->>'status'=s.normalized_payload->>'status'
  AND s.raw_payload->>'type'='DEBIT'
  AND s.normalized_payload->>'account_type'='CHECKING_ACCOUNT'
  AND s.raw_payload->'amount'=to_jsonb(s.signed_amount)
  AND s.posting_date::text=r.p->>'trade_day' AND to_jsonb(-s.signed_amount)=r.p->'principal'
  AND r.p->>'product'='CDB DI' AND s.provider_updated_at::date>=s.posting_date
  AND s.description_raw ~* '^APLICA[CÇ][AÃ]O CDB( - CDB DI)? - DOCTO: [0-9]+$'
  AND NOT EXISTS (SELECT 1 FROM public.asset_positions ap WHERE ap.user_id=owner_id
    AND ap.metadata->>'source_staging_id'=r.p->>'source_id' AND ap.as_of_date<=current_date);
$f$;
REVOKE ALL ON FUNCTION lts_cash_private_v505.reported_cdb(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION lts_cash_private_v505.reported_cdb(uuid) TO service_role;

-- Carry the exact same position on the dashboard and in current_liquidity.
-- Only the wealth delta includes principal. Never lift the amount used for
-- transfer suggestions, the confirmed d0 field, or the bank balance.
DO $patch$
DECLARE
 cash regprocedure:='public.lts_browser_cash_today_v242()'::regprocedure;
 wealth regprocedure:='public.lts_browser_wealth_detail_v242()'::regprocedure;
 a text:=pg_get_functiondef(cash);
 b text:=pg_get_functiondef(wealth);
 ca text:=$old$RETURN j||jsonb_build_object('brokerage_available',r,$old$;
 wa text:=$old$delta:=d0_delta+(a->>'brokerage_settled_withdrawals')::numeric$old$;
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=cash)<>'1e2d93a9f9f90464ab1151acd3048f33'
  OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=wealth)<>'68d6555982a8fb89ad6bb2dfbf4e7b4a'
  OR strpos(a,ca)=0 OR strpos(b,wa)=0 THEN RAISE EXCEPTION 'Unexpected position reader'; END IF;
 EXECUTE replace(a,ca,$new$RETURN j||jsonb_build_object('reported_cdb',lts_cash_private_v505.reported_cdb(u),'brokerage_available',r,$new$);
 EXECUTE replace(b,wa,$new$delta:=d0_delta-coalesce((cash#>>'{reported_cdb,amount_brl}')::numeric,0)+(a->>'brokerage_settled_withdrawals')::numeric$new$);
END $patch$;
UPDATE public.lts_read_cache_epoch_v242 SET epoch=epoch+1 WHERE singleton;

