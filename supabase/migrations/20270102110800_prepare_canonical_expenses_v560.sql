-- Preserve the existing owner's authentication, the 30-minute user-facing time limit,
-- the exact epoch checks and the canonical rows. Avoid invoking the card renderer
-- solely for its fingerprint. The worker checks after all existing stages commit.
DO $guard$
BEGIN
 IF md5(pg_get_functiondef('lts_product_refresh_private_v415.expense_snapshot_v560(uuid)'::regprocedure))<>'5a89329335aa3e818a44ff8508a70419'
 OR md5(pg_get_functiondef('lts_product_refresh_private_v415.card_source_key(uuid)'::regprocedure))<>'d011cdbcce27fbf2784fd98c6c9e62fd'
 THEN RAISE EXCEPTION 'Expense memo or card key changed'; END IF;
END $guard$;
CREATE OR REPLACE FUNCTION lts_product_refresh_private_v415.expense_snapshot_v560(u uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
 SET "TimeZone" TO 'America/Sao_Paulo'
AS $function$
DECLARE
  last_day date := current_date;
  epoch_before bigint;
  owner_revision text;
  snapshot_key text;
  memo jsonb;
  result jsonb;
BEGIN
 IF u IS NULL THEN RAISE EXCEPTION 'Missing expense owner'; END IF;
 SELECT epoch INTO STRICT epoch_before FROM public.lts_read_cache_epoch_v242 WHERE singleton;
 owner_revision := lts_product_refresh_private_v415.card_source_key(u);
 IF owner_revision IS NULL THEN RAISE EXCEPTION 'Missing card revision'; END IF;
 snapshot_key:='expenses-v560:'||epoch_before||':'||last_day||':'||owner_revision;
 SELECT c.payload INTO memo FROM public.lts_v229_read_cache c
 WHERE c.user_id=u AND c.kind='expense_snapshot_v560' AND c.as_of=last_day
 AND c.from_date=last_day AND c.to_date=last_day AND c.source_fingerprint=snapshot_key
 AND c.refreshed_at>clock_timestamp()-CASE WHEN current_setting('lts.expense_background',true)='yes' THEN interval '24 minutes' ELSE interval '30 minutes' END AND jsonb_typeof(c.payload)='array';
 IF memo IS NULL THEN
  -- Only one builder per owner and civil day. Other requests receive a retryable error.
  IF NOT pg_try_advisory_xact_lock(hashtextextended('expense-snapshot-v560:'||u||':'||last_day,560))
  THEN RAISE EXCEPTION USING ERRCODE='40001', MESSAGE='Despesas em atualização. Tente novamente.'; END IF;
  result := coalesce((
WITH base AS MATERIALIZED (
  SELECT x.row_key, x.event_date, x.transaction_date, x.competence_month, x.amount, x.category,
         x.beneficiary, x.description, x.account_source, x.source_table, x.source_ref,
         x.coverage_mode, x.identity_status, x.management_group, x.property_code, x.property_component
  FROM public.lts_v229_expense_rows(u, date '2013-10-10', last_day) x
  WHERE x.event_date BETWEEN date '2013-10-10' AND last_day
), types AS MATERIALIZED (
  SELECT t.*, public.lts_expense_person_taxonomy_v506(t.category,t.property_component,t.management_group,t.beneficiary) tax
  FROM (SELECT DISTINCT category,property_component,management_group,beneficiary FROM base) t
)
SELECT jsonb_agg(jsonb_build_object(
  'day',b.event_date,'txn',b.transaction_date,'mon',b.competence_month,'amt',b.amount,
  'cat',t.tax->>'category','person',b.beneficiary,'merchant',b.description,'account',b.account_source,
  'tbl',b.source_table,'ref',b.source_ref,'mode',b.coverage_mode,'identity',b.identity_status,
  'fin',t.tax->>'macrogroup' IN ('Patrimônio e financiamentos','Compromissos financeiros'),
  'prop',b.property_code IS NOT NULL,'key',b.row_key
) ORDER BY b.event_date,b.row_key) FROM base b JOIN types t
  ON coalesce(b.category,'')=coalesce(t.category,'')
 AND coalesce(b.property_component,'')=coalesce(t.property_component,'')
 AND coalesce(b.management_group,'')=coalesce(t.management_group,'')
 AND coalesce(b.beneficiary,'')=coalesce(t.beneficiary,'')
 AND (b.category,b.property_component,b.management_group,b.beneficiary)
     IS NOT DISTINCT FROM (t.category,t.property_component,t.management_group,t.beneficiary)
 ), '[]'::jsonb);
 IF (SELECT count(DISTINCT r.key) FROM jsonb_to_recordset(result) AS r(key text)) <> jsonb_array_length(result)
 THEN RAISE EXCEPTION 'Non-unique expense keys'; END IF;
 END IF;
 IF epoch_before IS DISTINCT FROM (SELECT epoch FROM public.lts_read_cache_epoch_v242 WHERE singleton)
    OR owner_revision IS DISTINCT FROM (lts_product_refresh_private_v415.card_source_key(u))
 THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Os dados mudaram. Atualize a tela.'; END IF;
 IF memo IS NOT NULL THEN RETURN memo; END IF;
 PERFORM lts_product_refresh_private_v415.try_store_report_v508(u,'expense_snapshot_v560',last_day,last_day,snapshot_key,result);
 RETURN result;
END $function$;
CREATE FUNCTION lts_product_refresh_private_v415.prepare_expense_snapshot_v560()
RETURNS text LANGUAGE plpgsql SECURITY INVOKER
SET search_path TO '' SET "TimeZone" TO 'America/Sao_Paulo' AS $worker$
DECLARE
  uid uuid;
  rev text;
  memo_key text;
  old_setting text:=current_setting('lts.expense_background',true);
  total_rows integer;
BEGIN
 IF NOT pg_try_advisory_xact_lock(hashtextextended('expense-preparation-v560',560)) THEN RETURN 'busy'; END IF;
 uid:=public.lts_open_finance_pilot_owner_v1();
 IF uid IS NULL THEN RETURN 'no-owner'; END IF;
 rev:=lts_product_refresh_private_v415.card_source_key(uid);
 SELECT 'expenses-v560:'||e.epoch||':'||current_date||':'||rev INTO STRICT memo_key
 FROM public.lts_read_cache_epoch_v242 e WHERE e.singleton;
 IF EXISTS (SELECT 1 FROM public.lts_v229_read_cache c WHERE c.user_id=uid AND c.as_of=current_date
    AND c.kind='expense_snapshot_v560' AND c.from_date=current_date AND c.to_date=current_date
    AND c.source_fingerprint=memo_key AND c.refreshed_at>clock_timestamp()-interval '24 minutes')
 THEN RETURN 'fresh'; END IF;
 -- A cycle with a slow pending sync, Flow or mobile reader should finish without extra work.
 IF EXISTS (SELECT 1 FROM cron.job_run_details r JOIN cron.job j ON r.jobid=j.jobid
     WHERE j.jobname='lts_product_refresh_pending_v415' AND r.status='running'
        AND r.start_time < clock_timestamp()-interval '12 seconds' AND r.job_pid=pg_backend_pid())
 THEN RETURN 'deferred'; END IF;
 PERFORM set_config('lts.expense_background','yes',true);
 SELECT jsonb_array_length(lts_product_refresh_private_v415.expense_snapshot_v560(uid)) INTO total_rows;
 PERFORM set_config('lts.expense_background',coalesce(old_setting,''),true);
 IF EXISTS (SELECT 1 FROM public.lts_v229_read_cache c WHERE c.user_id=uid AND c.as_of=current_date
    AND c.kind='expense_snapshot_v560' AND c.from_date=current_date AND c.to_date=current_date
    AND c.source_fingerprint=memo_key AND c.refreshed_at>clock_timestamp()-interval '24 minutes')
 THEN RETURN 'ready'; END IF;
 RETURN 'changed-or-locked';
EXCEPTION
 WHEN serialization_failure OR lock_not_available THEN RETURN 'changed-or-locked';
 WHEN query_canceled THEN RAISE WARNING 'Expense preparation deferred by timeout'; RETURN 'timeout';
 WHEN OTHERS THEN RAISE WARNING 'Expense preparation deferred (%)', SQLSTATE; RETURN 'failed';
END $worker$;
REVOKE ALL ON FUNCTION lts_product_refresh_private_v415.prepare_expense_snapshot_v560() FROM PUBLIC,anon,authenticated;

DO $cron$
DECLARE old_cmd text; jid bigint;
BEGIN
 SELECT jobid,command INTO STRICT jid,old_cmd FROM cron.job
 WHERE jobname='lts_product_refresh_pending_v415' AND active AND schedule='* * * * *';
 IF md5(old_cmd)<>'f8f35f89fd2706949a134cb8decae459'
 THEN RAISE EXCEPTION 'Existing job changed, no command replaced'; END IF;
 PERFORM cron.alter_job(jid,command=>old_cmd||$extra$
-- expense_snapshot_v560
BEGIN;
SET LOCAL statement_timeout='40s';
SET LOCAL lock_timeout='150ms';
SELECT lts_product_refresh_private_v415.prepare_expense_snapshot_v560();
COMMIT;
$extra$);
END $cron$;

