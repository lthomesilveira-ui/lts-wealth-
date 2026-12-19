-- Preserve the original statement identity and accept a separately verified
-- replacement reference. A release of automatic principal moves between two
-- parts of the same available balance. Interest and ordinary CDs remain separate.
CREATE FUNCTION lts_cash_private_v505.linked_sweep_rows(owner_id uuid, first_day date, last_day date)
RETURNS TABLE(id uuid, posting_date date, signed_amount numeric, description_raw text)
LANGUAGE sql STABLE SET search_path='' SET timezone='America/Sao_Paulo'
AS $links$
  SELECT s.id,s.posting_date,s.signed_amount,s.description_raw
  FROM public.app_settings cfg
  CROSS JOIN LATERAL (SELECT cfg.settings->'bradesco_sweep_v1' AS rule) c
  JOIN public.lts_open_finance_staging s ON s.user_id=cfg.user_id
   AND s.provider_account_ref=c.rule->>'account_ref'
   AND s.provider_record_id IN (c.rule->>'principal_ref',c.rule->>'replacement_ref',c.rule->>'release_ref')
  WHERE cfg.user_id=owner_id AND c.rule->>'basis'='combined_automatic_balance'
   AND s.resource_type='transaction' AND s.institution_code='237'
   AND s.currency='BRL' AND s.provider_deleted_at IS NULL
   AND s.normalized_payload->>'status'='POSTED' AND s.raw_payload->>'status'='POSTED'
   AND s.normalized_payload->>'account_type'='CHECKING_ACCOUNT'
   AND s.posting_date BETWEEN first_day AND least(last_day,current_date)
   AND (
    (s.signed_amount<0 AND s.posting_date::text=c.rule->>'principal_day'
     AND s.signed_amount=-(c.rule->>'principal_brl')::numeric
     AND c.rule->>'principal_description' ~* '^APLICA[CÇ][AÃ]O CDB - CDB Baixa Autom[aá]tica - DOCTO: [0-9]+$'
     AND ((s.provider_record_id=c.rule->>'principal_ref' AND s.description_raw=c.rule->>'principal_description')
       OR (s.provider_record_id=c.rule->>'replacement_ref' AND s.description_raw=c.rule->>'replacement_description'
          AND s.raw_payload->>'category'='Fixed income' AND s.description_raw ~* '^APLICA[CÇ][AÃ]O CDB - DOCTO: [0-9]+$')))
    OR
    (s.signed_amount>0 AND s.provider_record_id=c.rule->>'release_ref'
     AND s.raw_payload->>'category'='Same person transfer'
     AND s.description_raw='RESG AUTOMATICO INVESTIM - DOCTO: '||to_char((c.rule->>'principal_day')::date,'DDMMYY')
     AND s.posting_date::text=c.rule->>'release_day' AND s.signed_amount=(c.rule->>'release_brl')::numeric)
   );
$links$;
REVOKE ALL ON FUNCTION lts_cash_private_v505.linked_sweep_rows(uuid,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION lts_cash_private_v505.linked_sweep_rows(uuid,date,date) TO service_role;

DO $patch$
DECLARE
 f regprocedure:='lts_month_private_v393.included_sweeps(uuid,date,date)'::regprocedure;
 incomes regprocedure:='lts_income_private.own_credits_v296(uuid,date,date)'::regprocedure;
 src text:=pg_get_functiondef(f);
 credits text:=pg_get_functiondef(incomes);
 start_at integer:=strpos(src,$start$  SELECT * FROM verified
  UNION ALL
$start$);
 end_at integer:=strpos(src,' ) eligible;');
 credit_anchor text:='UNION SELECT p.credit_id FROM public.lts_owner_confirmed_transfer_pairs_v263(p_user_id)p;';
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=f)<>'d95f3588388d60dbe41b173d32e23ed8'
    OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=incomes)<>'107a2a7f99c424abc273ab59fcdd2563'
    OR start_at=0 OR end_at<=start_at OR strpos(credits,credit_anchor)=0
 THEN RAISE EXCEPTION 'Unexpected account reconciliation reader'; END IF;
 EXECUTE left(src,start_at-1)||$new$  SELECT * FROM verified
  UNION ALL
  SELECT * FROM lts_cash_private_v505.linked_sweep_rows(owner_id,first_day,last_day)
$new$||substr(src,end_at);
 EXECUTE replace(credits,credit_anchor,$credit$UNION SELECT s.id FROM lts_cash_private_v505.linked_sweep_rows(p_user_id,p_from,p_to) s WHERE s.signed_amount>0
$credit$||credit_anchor);
END $patch$;
UPDATE public.lts_read_cache_epoch_v242 SET epoch=epoch+1 WHERE singleton;
