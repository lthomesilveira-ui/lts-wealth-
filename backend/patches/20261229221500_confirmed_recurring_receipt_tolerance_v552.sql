-- An explicitly confirmed recurring receipt may cross its nominal date.
-- This read-only proof never changes bank records, amounts or dates.
CREATE SCHEMA IF NOT EXISTS lts_receipt_private_v552;
REVOKE ALL ON SCHEMA lts_receipt_private_v552 FROM PUBLIC,anon,authenticated;

CREATE FUNCTION lts_receipt_private_v552.pair_receipts(seed jsonb, forecasts jsonb, receipts jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $proof$
WITH candidates AS MATERIALIZED (
 SELECT c FROM jsonb_array_elements(forecasts)c
 WHERE seed->>'basis'='owner_confirmed_recurring_date_tolerance_v552'
 AND (seed->>'tolerance_days')::integer BETWEEN 0 AND 4
 AND c->>'source'=seed->>'source' AND c->>'description'=seed->>'description'
 AND c->>'account'=seed->>'bank' AND (c->>'signed_amount')::numeric=(seed->>'amount')::numeric
 AND (c->>'signed_amount')::numeric<0 AND coalesce((c->>'excluded')::boolean,false)=false
 AND (c->>'event_date')::date>=(seed->>'first_due_date')::date
 AND extract(day FROM (c->>'event_date')::date)=extract(day FROM (seed->>'first_due_date')::date)
 AND nullif(c->>'source_ref','') IS NOT NULL
), pairs AS MATERIALIZED (
 SELECT c,r,count(*) OVER(PARTITION BY c->>'source_ref') by_forecast,
 count(*) OVER(PARTITION BY r->>'id') by_receipt
 FROM candidates CROSS JOIN jsonb_array_elements(receipts)r
 WHERE r->>'bank'=seed->>'bank' AND r->>'account_ref'=seed->>'account_ref'
 AND r->>'description'=seed->>'bank_description'
 AND r->>'currency'='BRL' AND r->>'status'='POSTED' AND r->>'account_type'='CHECKING_ACCOUNT'
 AND r->'covered'='true'::jsonb AND r->'deleted'='false'::jsonb AND r->'conflicting_link'='false'::jsonb
 AND r->>'raw_hash' ~ '^[0-9a-f]{64}$' AND nullif(r->>'id','') IS NOT NULL
 AND (r->>'signed_amount')::numeric=(c->>'signed_amount')::numeric
 AND abs((r->>'posting_date')::date-(c->>'event_date')::date)<=(seed->>'tolerance_days')::integer
 AND date_trunc('month',(r->>'posting_date')::date)=date_trunc('month',(c->>'event_date')::date)
)
SELECT coalesce(jsonb_agg(jsonb_build_object('source_ref',c->>'source_ref','staging_id',r->>'id',
 'nominal_date',c->>'event_date','actual_posting_date',r->>'posting_date',
 'signed_amount',(r->>'signed_amount')::numeric,'raw_hash',r->>'raw_hash',
 'basis','owner_confirmed_recurring_date_tolerance_v552') ORDER BY c->>'source_ref'),'[]'::jsonb)
FROM pairs WHERE by_forecast=1 AND by_receipt=1
$proof$;
REVOKE ALL ON FUNCTION lts_receipt_private_v552.pair_receipts(jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION lts_receipt_private_v552.recurring_receipts(u uuid, forecasts jsonb)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' SET timezone='America/Sao_Paulo' AS $reader$
WITH seeds AS MATERIALIZED (
 SELECT m.evidence->'recurrence_tolerance' || jsonb_build_object(
 'bank',m.bank,'amount',m.signed_amount,'account_ref',s.provider_account_ref,
 'bank_description',s.description_raw,'first_due_date',m.canonical_date) seed
 FROM public.lts_v229_documentary_match m
 JOIN public.lts_open_finance_staging s ON s.user_id=m.user_id AND s.id=m.staging_id
 WHERE m.user_id=u AND m.evidence->>'basis'='owner_confirmed_exact_obligation'
 AND m.evidence#>>'{recurrence_tolerance,basis}'='owner_confirmed_recurring_date_tolerance_v552'
 AND s.resource_type='transaction' AND s.currency='BRL' AND s.provider_deleted_at IS NULL
 AND s.raw_hash=m.evidence->>'raw_hash' AND s.signed_amount=m.signed_amount
 AND s.normalized_payload->>'status'='POSTED' AND s.normalized_payload->>'account_type'='CHECKING_ACCOUNT'
 AND s.posting_date=(m.evidence->>'actual_posting_date')::date
), proofs AS MATERIALIZED (
 SELECT lts_receipt_private_v552.pair_receipts(seed,forecasts,coalesce((
 SELECT jsonb_agg(jsonb_build_object('id',s.id,'bank',seed->>'bank','account_ref',s.provider_account_ref,
 'description',s.description_raw,'signed_amount',s.signed_amount,'posting_date',s.posting_date,
 'currency',s.currency,'status',s.normalized_payload->>'status','account_type',s.normalized_payload->>'account_type',
 'deleted',s.provider_deleted_at IS NOT NULL,'raw_hash',s.raw_hash,
 'covered',EXISTS(SELECT FROM public.lts_open_finance_staging b WHERE b.user_id=u AND b.resource_type='balance'
   AND b.institution_code=s.institution_code AND b.provider_deleted_at IS NULL AND b.currency='BRL'
   AND b.normalized_payload->>'account_type'='CHECKING_ACCOUNT'
   AND b.normalized_payload->>'provider_account_id'=s.provider_account_ref
   AND (b.normalized_payload->>'as_of')::timestamptz>=s.occurred_at),
 'conflicting_link',EXISTS(SELECT FROM public.lts_v229_documentary_match known
   WHERE known.user_id=u AND known.staging_id=s.id)))
 FROM public.lts_open_finance_staging s
 WHERE s.user_id=u AND s.resource_type='transaction' AND s.provider_account_ref=seed->>'account_ref'
 AND s.description_raw=seed->>'bank_description' AND s.signed_amount=(seed->>'amount')::numeric
 AND s.posting_date BETWEEN (seed->>'first_due_date')::date-4 AND current_date
 ),'[]'::jsonb)) pairs FROM seeds
)
SELECT coalesce(jsonb_agg(p),'[]'::jsonb) FROM proofs CROSS JOIN LATERAL jsonb_array_elements(pairs)p
$reader$;
REVOKE ALL ON FUNCTION lts_receipt_private_v552.recurring_receipts(uuid,jsonb) FROM PUBLIC,anon,authenticated;

-- Invented fixtures; an ambiguous or changed receipt cannot clear a forecast.
DO $tests$
DECLARE seed jsonb:='{"basis":"owner_confirmed_recurring_date_tolerance_v552","source":"legacy_fix86","description":"Synthetic recurring cover","bank":"Synthetic bank","amount":-12.34,"account_ref":"fixture-account","bank_description":"Synthetic posted cover","first_due_date":"2026-11-27","tolerance_days":4}';
 c jsonb:='[{"source":"legacy_fix86","description":"Synthetic recurring cover","account":"Synthetic bank","signed_amount":-12.34,"event_date":"2026-12-27","source_ref":"fixture:1"}]';
 r jsonb:=jsonb_build_array(jsonb_build_object('id','fixture-bank-1','bank','Synthetic bank','account_ref','fixture-account',
  'description','Synthetic posted cover','signed_amount',-12.34,'posting_date','2026-12-28','currency','BRL',
  'status','POSTED','account_type','CHECKING_ACCOUNT','covered',true,'deleted',false,'conflicting_link',false,'raw_hash',repeat('a',64)));
 bad jsonb; change jsonb; checked integer:=0;
BEGIN
 IF jsonb_array_length(lts_receipt_private_v552.pair_receipts(seed,c,r))<>1 THEN RAISE EXCEPTION 'Shifted recurring receipt not identified';END IF;
 FOR change IN SELECT value FROM jsonb_array_elements('[{"posting_date":"2027-01-01"},{"posting_date":"2026-12-22"},{"bank":"Other bank"},{"account_ref":"other-account"},{"description":"Other cover"},{"signed_amount":-12.35},{"currency":"USD"},{"status":"PENDING"},{"account_type":"CREDIT"},{"covered":false},{"deleted":true},{"conflicting_link":true},{"raw_hash":"changed"}]') LOOP
  bad:=jsonb_build_array(r->0||change);
  IF lts_receipt_private_v552.pair_receipts(seed,c,bad)<>'[]'::jsonb THEN RAISE EXCEPTION 'Changed bank evidence allowed: %',change;END IF;
  checked:=checked+1;
 END LOOP;
 IF lts_receipt_private_v552.pair_receipts(seed,c,r||r)<>'[]'::jsonb
 OR lts_receipt_private_v552.pair_receipts(seed,c||c,r)<>'[]'::jsonb
 OR lts_receipt_private_v552.pair_receipts(seed||'{"basis":"not_confirmed"}',c,r)<>'[]'::jsonb
 OR lts_receipt_private_v552.pair_receipts(seed,jsonb_build_array(c->0||'{"event_date":"2026-12-26"}'),r)<>'[]'::jsonb
 OR lts_receipt_private_v552.pair_receipts(seed,c,'[]')<>'[]'::jsonb
 THEN RAISE EXCEPTION 'Ambiguous or unconfirmed recurrence allowed';END IF;
 RAISE NOTICE 'V552 recurring receipt proof: % negative and positive fixture checks passed',checked+6;
END $tests$;

DO $install$
DECLARE target regprocedure:='public.lts_pending_projections_v233(uuid)'::regprocedure;
 body text:=pg_get_functiondef(target);original text:=body;attrs jsonb;
BEGIN
 SELECT to_jsonb(p)-'prosrc' INTO attrs FROM pg_proc p WHERE p.oid=target;
 IF strpos(body,'recurring_receipts_v552')>0 THEN RAISE EXCEPTION 'V552 recurring proof already installed';END IF;
 IF strpos(body,'), payroll AS MATERIALIZED (')=0 OR strpos(body,'FROM candidates c WHERE NOT EXISTS(SELECT 1 FROM payroll p')=0
 THEN RAISE EXCEPTION 'Pending reader changed; inspect before installation';END IF;
 body:=replace(body,'), payroll AS MATERIALIZED (',$next$), recurring_receipts_v552 AS MATERIALIZED (
 SELECT p->>'source_ref' source_ref FROM jsonb_array_elements(lts_receipt_private_v552.recurring_receipts(
 p_user_id,(SELECT coalesce(jsonb_agg(x),'[]'::jsonb) FROM candidates)))p
), payroll AS MATERIALIZED ($next$);
 body:=replace(body,'FROM candidates c WHERE NOT EXISTS(SELECT 1 FROM payroll p',
 'FROM candidates c WHERE NOT EXISTS(SELECT 1 FROM recurring_receipts_v552 r WHERE r.source_ref=c.x->>''source_ref'') AND NOT EXISTS(SELECT 1 FROM payroll p');
 EXECUTE body;
 IF (SELECT to_jsonb(p)-'prosrc' FROM pg_proc p WHERE p.oid=target) IS DISTINCT FROM attrs
 THEN RAISE EXCEPTION 'Pending reader attributes changed';END IF;
END $install$;
