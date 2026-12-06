-- The issuer can include the full automatic investment in its checking balance.
-- An independently documented sweep within that combined position has no new
-- cash effect. Retain its gross statement line and exclude it from monthly cash.
CREATE FUNCTION lts_month_private_v393.included_sweeps(owner_id uuid, first_day date, last_day date)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' SET timezone='America/Sao_Paulo'
AS $sweeps$
WITH candidates AS MATERIALIZED (
 SELECT s.* FROM public.lts_open_finance_staging s
 WHERE s.user_id=owner_id AND s.institution_code='237' AND s.resource_type='transaction'
 AND s.provider_deleted_at IS NULL AND s.currency='BRL' AND s.signed_amount>0
 AND s.posting_date BETWEEN first_day AND least(last_day,current_date-1)
 AND s.normalized_payload->>'status'='POSTED' AND s.normalized_payload->>'account_type'='CHECKING_ACCOUNT'
 AND s.normalized_payload->>'operation_type'='RESGATE_APLIC_FINANCEIRA'
 AND s.raw_payload->>'category'='Automatic investment'
 AND s.description_raw ~* '^RESGATE INVEST FACIL[[:space:]]*-[[:space:]]*DOCTO:[[:space:]]*[0-9]+$'
), verified AS (
 SELECT s.id,s.posting_date,s.signed_amount,s.description_raw FROM candidates s
 JOIN LATERAL (
   SELECT count(*) AS paired FROM public.lts_open_finance_staging interest
   JOIN LATERAL (
    SELECT d FROM jsonb_array_elements(lts_month_private_v393.invoice_debits(
      owner_id,interest.posting_date,interest.posting_date,'[]'::jsonb)) d
    JOIN public.lts_open_finance_staging debit ON debit.id=(d->>'open_finance_id')::uuid
    WHERE debit.user_id=s.user_id AND debit.connection_id=s.connection_id
      AND debit.provider_account_ref=s.provider_account_ref AND debit.currency=s.currency
      AND (d->>'realization_confirmed')::boolean
      AND -debit.signed_amount=s.signed_amount+interest.signed_amount
   ) matched ON true
   WHERE interest.user_id=s.user_id AND interest.connection_id=s.connection_id
     AND interest.provider_account_ref=s.provider_account_ref AND interest.currency=s.currency
     AND interest.resource_type='transaction' AND interest.provider_deleted_at IS NULL
     AND interest.signed_amount>0 AND interest.posting_date BETWEEN s.posting_date-5 AND s.posting_date-1
     AND interest.raw_payload->>'category'='Proceeds interests and dividends'
     AND interest.normalized_payload->>'status'='POSTED'
     AND interest.description_raw ~* '^RENTAB[.]INVEST FACIL'
     AND substring(interest.description_raw FROM 'DOCTO:[[:space:]]*([0-9]+)$')=
         substring(s.description_raw FROM 'DOCTO:[[:space:]]*([0-9]+)$')
 ) proof ON proof.paired=1
 JOIN LATERAL (
  WITH observations AS (
   SELECT (o.normalized_payload->>'as_of')::timestamptz AS stamp,
    (o.normalized_payload->>'as_of')::timestamptz::date AS day,
    (o.normalized_payload->>'amount')::numeric AS amount,
    CASE WHEN jsonb_typeof(o.raw_payload#>'{bankData,automaticallyInvestedBalance}')='number'
      THEN (o.raw_payload#>>'{bankData,automaticallyInvestedBalance}')::numeric END automatic
   FROM public.lts_open_finance_observation o
   WHERE o.user_id=s.user_id AND o.connection_id=s.connection_id
     AND o.provider_record_id=(s.normalized_payload->>'item_id') || ':' || s.provider_account_ref
     AND o.resource_type='balance' AND o.normalized_payload->>'account_type'='CHECKING_ACCOUNT'
     AND o.raw_payload->>'currencyCode'=s.currency AND o.observed_at>=(s.posting_date-1)::timestamptz
     AND (o.normalized_payload->>'as_of')::timestamptz >= (s.posting_date-1)::timestamptz
     AND (o.normalized_payload->>'as_of')::timestamptz < (s.posting_date+1)::timestamptz
  ), latest AS (
    SELECT *,max(stamp) OVER(PARTITION BY day) AS last_stamp FROM observations
  ), dates AS (
   SELECT day,min(amount) amount FROM latest WHERE stamp=last_stamp GROUP BY day
    HAVING count(*)=count(amount) AND count(*)=count(automatic)
       AND min(amount)=max(amount) AND bool_and(amount=automatic)
  ) SELECT count(*)=2 AND abs(max(amount)-min(amount))<s.signed_amount AS confirmed FROM dates
 ) balances ON balances.confirmed
 WHERE NOT EXISTS (SELECT FROM public.lts_open_finance_staging other
   WHERE other.user_id=s.user_id AND other.connection_id=s.connection_id AND other.provider_account_ref=s.provider_account_ref
   AND other.id<>s.id AND other.currency=s.currency AND other.resource_type='transaction'
   AND other.posting_date=s.posting_date AND other.provider_deleted_at IS NULL AND other.signed_amount<>0)
)
SELECT coalesce(jsonb_agg(jsonb_build_object('source','open_finance','source_ref',id,'open_finance_id',id,
 'account','Bradesco','description',description_raw,'event_date',posting_date,'signed_amount',signed_amount,
 'category','Investimentos','direction','entrada','asset_movement',true,'non_cash_marker',true,
 'exclusion_reason','within_reported_bank_balance','bank_confirmed',true)),'[]'::jsonb) FROM verified;
$sweeps$;
REVOKE ALL ON FUNCTION lts_month_private_v393.included_sweeps(uuid,date,date) FROM PUBLIC,anon,authenticated,service_role;

DO $install$
DECLARE
 target record;
 original text;
 anchor text:=' -- Preserve older history and projected events; replace only the recent context.';
 month_anchor text:=' j:=lts_month_private_v393.build(f,e,p_from,p_to,current_date);';
BEGIN
 FOR target IN SELECT * FROM (VALUES
  ('public.lts_browser_flow_pre_v238(date,date)'::regprocedure,'0453c410b5b1808693866421c084962e'),
  ('public.lts_flow_cache_pre_v240(uuid,date,date)'::regprocedure,'9732a6821d4551f706bf6029cd43e995')
 ) a(signature,checked_body) LOOP
  original:=pg_get_functiondef(target.signature);
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=target.signature)<>target.checked_body OR strpos(original,anchor)=0
    THEN RAISE EXCEPTION 'Unexpected flow reader'; END IF;
  EXECUTE replace(original,anchor,$exclude$
 DECLARE
  sweeps jsonb:=lts_month_private_v393.included_sweeps(u,lo+1,current_date);
 BEGIN
  IF jsonb_array_length(sweeps)>0 THEN
   SELECT coalesce(jsonb_agg(x),'[]') INTO recent FROM jsonb_array_elements(recent) x
    WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(sweeps) s WHERE s->>'source_ref' IN (x->>'source_ref',x->>'open_finance_id'));
   SELECT coalesce(jsonb_agg(x),'[]') INTO added FROM jsonb_array_elements(added) x
    WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(sweeps) s WHERE s->>'source_ref' IN (x->>'source_ref',x->>'open_finance_id'));
  END IF;
 END;
$exclude$||anchor);
 END LOOP;
 original:=pg_get_functiondef('public.lts_browser_month_overview_v393(date,date)'::regprocedure);
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.lts_browser_month_overview_v393(date,date)'::regprocedure)<>'95810943ceb580d530c0254b5bfa8d07'
  OR strpos(original,month_anchor)=0 THEN RAISE EXCEPTION 'Unexpected monthly reader'; END IF;
 EXECUTE replace(original,month_anchor,$month$
 DECLARE
  sweeps jsonb:=lts_month_private_v393.included_sweeps(u,p_from,p_to);
 BEGIN
  IF jsonb_array_length(sweeps)>0 THEN
   f:=jsonb_set(f,'{flow,historical,events}',(SELECT coalesce(jsonb_agg(x),'[]'::jsonb)
     FROM jsonb_array_elements(f#>'{flow,historical,events}') x WHERE NOT EXISTS
      (SELECT FROM jsonb_array_elements(sweeps) s WHERE s->>'source_ref' IN(x->>'source_ref',x->>'open_finance_id'))) || sweeps);
  END IF;
 END;
$month$||month_anchor);
 UPDATE public.lts_read_cache_epoch_v242 SET epoch=epoch+1 WHERE singleton;
END $install$;
