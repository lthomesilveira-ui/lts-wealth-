-- Opt-in per checking account. The combined field already includes the
-- uninvested cents. Never derive an available position by adding transactions.
CREATE FUNCTION lts_cash_private_v505.sweep_cash(
  policy jsonb, bank text, raw_doc jsonb, norm jsonb, checking numeric
) RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path='' AS $fn$
 SELECT CASE WHEN bank='237' AND policy->>'basis'='combined_automatic_balance'
   AND raw_doc->>'id'=policy->>'account_ref'
   AND norm->>'provider_account_id'=raw_doc->>'id'
   AND raw_doc->>'subtype'='CHECKING_ACCOUNT' AND norm->>'account_type'='CHECKING_ACCOUNT'
   AND raw_doc->>'currencyCode'='BRL' AND norm->>'currency'='BRL'
   AND raw_doc->>'updatedAt'=norm->>'as_of'
   AND raw_doc->>'updatedAt'>=policy->>'from_utc'
   AND norm->>'balance_semantics'='available_bank_balance'
   AND raw_doc->'balance'=to_jsonb(checking) AND norm->'available_balance'=to_jsonb(checking)
   AND raw_doc#>'{bankData,closingBalance}'=to_jsonb(checking) AND checking>=0
   AND raw_doc#>'{bankData,overdraftUsedLimit}'='0'::jsonb
   AND raw_doc#>'{bankData,unarrangedOverdraftAmount}'='0'::jsonb
   AND coalesce(raw_doc#>>'{bankData,hasReservedBalance}','false')='false'
   AND coalesce(raw_doc#>>'{bankData,reservedBalances}','[]') IN ('[]','0')
   AND jsonb_typeof(raw_doc#>'{bankData,automaticallyInvestedBalance}')='number'
   AND raw_doc#>'{bankData,automaticallyInvestedBalance}'=norm->'automatically_invested_balance'
 THEN greatest(checking,(norm->>'automatically_invested_balance')::numeric)
 ELSE checking END
$fn$;
REVOKE ALL ON FUNCTION lts_cash_private_v505.sweep_cash(jsonb,text,jsonb,jsonb,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION lts_cash_private_v505.sweep_cash(jsonb,text,jsonb,jsonb,numeric) TO service_role;

-- Change the operational field only. The original payload, source timestamp,
-- per-bank validation and separate statement amount remain intact.
DO $install$
DECLARE r record; src text;
BEGIN
 FOR r IN SELECT * FROM (VALUES
  ('public.lts_open_finance_checking_positions_v1(uuid)'::regprocedure,
   '7669318bc4dd35fc28c63a05d5873c18',
   $old$'balance',(normalized_payload->>'available_balance')::numeric,$old$,
   $new$'balance',lts_cash_private_v505.sweep_cash(
     (SELECT settings->'bradesco_sweep_v1' FROM public.app_settings WHERE user_id=p_user_id),
     institution_code,raw_payload,normalized_payload,(normalized_payload->>'available_balance')::numeric),
   'statement_balance',(normalized_payload->>'available_balance')::numeric,$new$),
  ('public.lts_browser_flow_bank_observation_v495(date,text)'::regprocedure,
   '50cba5201cbe460b2d425557211f4e11',
   $old$(o.normalized_payload->>'amount')::numeric AS amount,$old$,
   $new$lts_cash_private_v505.sweep_cash(
     (SELECT settings->'bradesco_sweep_v1' FROM public.app_settings WHERE user_id=owner_id),
     bank_code,o.raw_payload,o.normalized_payload,(o.normalized_payload->>'amount')::numeric) AS amount,$new$)
 ) AS x(f,expected,anchor,replacement)
 LOOP
  src:=pg_get_functiondef(r.f);
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=r.f)<>r.expected OR
     array_length(string_to_array(src,r.anchor),1)<>2 THEN RAISE EXCEPTION 'Unexpected position reader %',r.f; END IF;
  EXECUTE replace(src,r.anchor,r.replacement);
 END LOOP;
END $install$;

-- Use the same observed amount in both first-difference checks. Keep all
-- historical transactions untouched, including unresolved gaps.
DO $gaps$
DECLARE r record; src text;
 anchor text:=$old$(o.normalized_payload->>'amount')::numeric amount$old$;
 replacement text:=$new$lts_cash_private_v505.sweep_cash(
      (SELECT settings->'bradesco_sweep_v1' FROM public.app_settings WHERE user_id=u),
      cn.institution_code,o.raw_payload,o.normalized_payload,(o.normalized_payload->>'amount')::numeric) amount$new$;
BEGIN
 FOR r IN SELECT * FROM (VALUES
  ('public.lts_browser_flow_pre_v238(date,date)'::regprocedure,'351cbfa7d87848af2cda763e754d5a81'),
  ('public.lts_flow_cache_pre_v240(uuid,date,date)'::regprocedure,'3418bf2e566c785dbfd3ad7724c97756')
 ) AS x(f,expected)
 LOOP
  src:=pg_get_functiondef(r.f);
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=r.f)<>r.expected OR
    array_length(string_to_array(src,anchor),1)<>2 THEN RAISE EXCEPTION 'Unexpected ledger reader %',r.f; END IF;
  EXECUTE replace(src,anchor,replacement);
 END LOOP;
END $gaps$;

-- A posted conversion that is already inside the combined position should
-- remain inspectable in the monthly report without a second cash outflow.
-- The owner policy identifies the documented principal, not a product family.
DO $sweep$
DECLARE f regprocedure:='lts_month_private_v393.included_sweeps(uuid,date,date)'::regprocedure;
 src text:=pg_get_functiondef(f);
 anchor text:=$old$FROM verified;$old$;
 replacement text:=$new$FROM (
  SELECT * FROM verified
  UNION ALL
  SELECT s.id,s.posting_date,s.signed_amount,s.description_raw
  FROM public.lts_open_finance_staging s
  JOIN public.app_settings cfg ON cfg.user_id=s.user_id
  CROSS JOIN LATERAL (SELECT cfg.settings->'bradesco_sweep_v1' AS rule) c
  WHERE s.user_id=owner_id AND s.resource_type='transaction' AND s.institution_code='237'
   AND s.currency='BRL' AND s.provider_deleted_at IS NULL AND s.signed_amount<0
   AND s.normalized_payload->>'status'='POSTED' AND s.raw_payload->>'status'='POSTED'
   AND s.normalized_payload->>'account_type'='CHECKING_ACCOUNT'
   AND s.posting_date BETWEEN first_day AND least(last_day,current_date)
   AND c.rule->>'basis'='combined_automatic_balance'
   AND s.provider_account_ref=c.rule->>'account_ref'
   AND s.provider_record_id=c.rule->>'principal_ref'
   AND s.posting_date::text=c.rule->>'principal_day'
   AND s.signed_amount=-(c.rule->>'principal_brl')::numeric
   AND s.description_raw=c.rule->>'principal_description'
   AND s.description_raw ~* '^APLICA[CÇ][AÃ]O CDB - CDB Baixa Autom[aá]tica - DOCTO: [0-9]+$'
 ) eligible;$new$;
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=f)<>'60ab946d3a4caffd5eafdaada71ab49b'
  OR position(anchor in src)=0 OR position($old$'direction','entrada','asset_movement'$old$ in src)=0
 THEN RAISE EXCEPTION 'Unexpected sweep reader'; END IF;
 EXECUTE replace(replace(src,anchor,replacement),$old$'direction','entrada','asset_movement'$old$,
   $new$'direction',case when signed_amount<0 then 'saida' else 'entrada' end,'asset_movement'$new$);
END $sweep$;

UPDATE public.lts_read_cache_epoch_v242 SET epoch=epoch+1 WHERE singleton;
