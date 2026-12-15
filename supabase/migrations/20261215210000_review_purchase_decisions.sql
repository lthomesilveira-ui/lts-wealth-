-- A purchase is identified at the issuer, before pagination or suggestion lookups.
-- The original bank rows, amounts, due dates and explicitly answered exceptions stay intact.
SET LOCAL lock_timeout = '1800ms';
SET LOCAL jit = off;
CREATE OR REPLACE FUNCTION lts_product_refresh_private_v415.card_series_v526(p_user_id uuid)
RETURNS TABLE(source_id uuid, purchase_key text, category text, person text, conflict boolean, evidence jsonb)
LANGUAGE sql STABLE SET search_path='' SET timezone='America/Sao_Paulo' AS $series$
WITH inputs AS MATERIALIZED (
 SELECT s.id, s.provider_account_ref, s.institution_code, s.currency, s.signed_amount,
   s.raw_payload->'creditCardMetadata' AS meta,
   public.lts_card_merchant_key_v226(s.description_raw) merchant,
   s.posting_date, d.category_label cat, d.beneficiary who, d.decision_basis basis
 FROM public.lts_open_finance_staging s
 LEFT JOIN public.lts_v178_review_decision d ON d.user_id=s.user_id AND d.source_table='lts_open_finance_staging'
   AND d.source_ref=s.id::text
 WHERE s.user_id=p_user_id AND s.resource_type='card_transaction' AND s.provider_deleted_at IS NULL
 AND s.signed_amount<0 AND s.currency IS NOT NULL AND nullif(s.provider_account_ref,'') IS NOT NULL
 AND nullif(s.institution_code,'') IS NOT NULL AND coalesce(s.raw_payload->>'category','')<>'Credit card payment'
 AND s.raw_payload#>>'{creditCardMetadata,totalInstallments}' ~ '^[0-9]{1,3}$'
), keys AS MATERIALIZED (
 SELECT i.*, (meta->>'totalInstallments')::integer n,
   CASE WHEN meta->>'installmentNumber' ~ '^[0-9]{1,3}$' THEN (meta->>'installmentNumber')::integer END ix,
   md5(jsonb_build_array(institution_code,provider_account_ref,meta->>'cardNumber',currency,
    meta->>'purchaseDate',meta->>'payeeMCC',meta->>'totalInstallments',round(signed_amount,2))::text) k
 FROM inputs i WHERE (meta->>'totalInstallments')::integer>1 AND nullif(meta->>'cardNumber','') IS NOT NULL
 AND meta->>'purchaseDate' ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$'
 AND meta->>'purchaseDate' !~ 'T(00|03):00:00(\.0+)?(Z|[+-])'
), eligible AS MATERIALIZED (
 SELECT k,
   count(distinct (cat,who)) filter(where cat is not null) choices,
   count(*) filter(where basis='authenticated_series_default_v526' and cat is not null) defaults,
   min(cat) filter(where basis='authenticated_series_default_v526') default_cat,
   min(who) filter(where basis='authenticated_series_default_v526') default_person,
   min(cat) approved, min(who) filter(where cat is not null) approved_person,
   jsonb_agg(jsonb_build_object('installment_number',ix,'category',cat,'beneficiary',who) order by ix)
      filter(where cat is not null) evidence
 FROM keys
 GROUP BY k
 -- Repeated positions, malformed sequences and indistinguishable parallel purchases stay separate.
 HAVING count(*)=count(distinct ix) AND min(ix)>=1 AND max(ix)<=min(n) AND bool_and(coalesce(length(merchant),0)>0)
 AND (count(distinct merchant)=1 OR (
   count(distinct merchant)=2 AND min(length(merchant))>=12 AND max(merchant)=min(merchant)||'i'
   AND min(merchant) filter(where ix=1)=min(merchant) AND count(*)=min(n)
   AND bool_and(coalesce(meta->>'transactionDateTime'=meta->>'purchaseDate',false))
   AND bool_and(nullif(meta->>'payeeMCC','') is not null)
   AND count(distinct posting_date)=count(*)))
)
SELECT a.id, a.k,
 CASE WHEN g.choices=1 THEN g.approved WHEN g.defaults=1 THEN g.default_cat END,
 CASE WHEN g.choices=1 THEN g.approved_person WHEN g.defaults=1 THEN g.default_person END,
 g.choices>1 AND g.defaults<>1, g.evidence
FROM keys a JOIN eligible g USING(k)
$series$;
REVOKE ALL ON FUNCTION lts_product_refresh_private_v415.card_series_v526(uuid) FROM public, anon, authenticated;

-- Change only the installment lookup in the existing reader. Direct per-source decisions still win.
DO $update$
DECLARE f text:=pg_get_functiondef('public.lts_card_source_rows_pre_v262(uuid)'::regprocedure);
 a integer:=strpos(f,'with installment_decisions as materialized (');
 b integer:=strpos(f,'), evidence as materialized (');
BEGIN
 IF md5(f) <> 'd5e085fe7dbc8f6a2ad562feb290c1fb' OR a=0 OR b<=a THEN RAISE EXCEPTION 'Changed card reader'; END IF;
 f:=left(f,a-1)||'with installment_decisions as materialized (
   select source_id::text purchase_key,category,person,conflict from lts_product_refresh_private_v415.card_series_v526(p_user_id)
 '||substr(f,b);
 f:=replace(f,'public.lts_card_installment_key_v231(s) purchase_key','s.id::text purchase_key');
 f:=replace(f,'coalesce(d.category_label,ic.category,ec.category,sr.category,nc.category) known_category',
   'case when ic.conflict then d.category_label else coalesce(d.category_label,ic.category,ec.category,sr.category,nc.category) end known_category');
 f:=replace(f,'when ic.category is not null then ''confirmed_same_purchase_installments''',
   'when ic.conflict then ''unresolved'' when ic.category is not null then ''confirmed_same_purchase_installments''');
 IF strpos(f,'s.id::text purchase_key')=0 OR strpos(f,'when ic.conflict then ''unresolved''')=0 THEN RAISE EXCEPTION 'Unexpected series template'; END IF;
 EXECUTE f;
END $update$;


-- A source has exactly one owner. A person/property question for an already
-- categorized expense is not the same thing as a card classification.
DO $expense$
DECLARE f text := pg_get_functiondef('public.lts_browser_expense_review_queue_v229(date,date,integer,integer,text)'::regprocedure);
BEGIN
 IF md5(f)<>'8a78290a730c3c10a63078e3d697e885' THEN RAISE EXCEPTION 'Changed expense reader'; END IF;
 f:=replace(f,$a$where r.identity_status='pending'$a$,$b$where r.identity_status='pending'
      and not (r.source_table='lts_open_finance_staging'
        and (coalesce(r.management_group,'')<>'Moradia — imóvel a confirmar' and coalesce(r.property_component,'')<>'A revisar'
          and public.lts_v178_norm(coalesce(r.category,'')) in ('','a classificar','nao identificado','sem categoria','—'))
        and exists(select from public.lts_open_finance_staging s
          where s.id::text=r.source_ref and s.user_id=v_uid and s.resource_type='card_transaction'
          and s.provider_deleted_at is null and s.raw_hash ~ '^[0-9a-f]{64}$' and s.signed_amount<0))$b$);
 f:=replace(f,$a$'row_count',(select count(*) from pending),$a$,$b$'row_count',(select count(*) from pending),
    'decision_rows',coalesce((select jsonb_agg(jsonb_build_object('key',row_key,'source_ref',source_ref,
      'source_table',source_table,'question_kind',question_kind) order by row_key) from pending),'[]'::jsonb),$b$);
 IF strpos(f,'s.resource_type=''card_transaction''')=0 OR strpos(f,'decision_rows')=0 THEN RAISE EXCEPTION 'Unexpected expense format'; END IF;
 EXECUTE f;
END $expense$;

-- A reader of cards must never run the entire expense ledger to count overlaps.
CREATE OR REPLACE FUNCTION public.lts_browser_card_review_queue_v312(
 p_from date DEFAULT '2013-10-10'::date, p_to date DEFAULT CURRENT_DATE, p_offset integer DEFAULT 0,
 p_limit integer DEFAULT 10, p_query text DEFAULT NULL::text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='America/Sao_Paulo'
 SET statement_timeout='18s' SET jit=off
AS $queue$
DECLARE u uuid:=public.lts_browser_assert_user_v1(); result jsonb;
 off integer:=greatest(coalesce(p_offset,0),0);lim integer:=least(greatest(coalesce(p_limit,10),1),50);
 q text:=public.lts_v178_norm(nullif(trim(p_query),''));epoch_before bigint;
BEGIN
 IF p_from IS NULL OR p_to IS NULL OR p_from>p_to OR p_from<'2013-10-10' OR length(coalesce(p_query,''))>300 THEN RAISE EXCEPTION 'Período ou busca inválidos.';END IF;
 SELECT epoch INTO epoch_before FROM public.lts_read_cache_epoch_v242 WHERE singleton;
 WITH series AS MATERIALIZED (SELECT * FROM lts_product_refresh_private_v415.card_series_v526(u)),
 pending AS MATERIALIZED (
   SELECT x.item j, raw.raw_payload#>>'{creditCardMetadata,purchaseDate}' bought, coalesce('purchase:'||s.purchase_key,'source:'||(x.item->>'source_ref')) k,
      (x.item->>'installment_number')::integer ix, coalesce(s.conflict,false) conflicted, s.evidence,
      public.lts_v178_norm(concat_ws(' ',x.item->>'description',x.item->>'account_source',x.item->>'last4')) search
   FROM public.lts_card_pending_sources_v312(u) x JOIN public.lts_open_finance_staging raw ON raw.id=(x.item->>'source_ref')::uuid AND raw.user_id=u LEFT JOIN series s ON s.source_id=(x.item->>'source_ref')::uuid
   WHERE (x.item->>'event_date')::date BETWEEN p_from AND least(p_to,current_date)
 ), decisions AS MATERIALIZED (
   SELECT k,(array_agg(j ORDER BY ix,j->>'source_ref'))[1] || jsonb_build_object(
     'decision_key',k,'source_refs',jsonb_agg(j->>'source_ref' ORDER BY ix),'series_size',count(*),
     'purchase_date',coalesce(min(bought),min(j->>'event_date')),'installment_numbers',coalesce(jsonb_agg(ix order by ix) filter(where ix is not null),'[]'),
     'conflict',bool_or(conflicted),'confirmed_exceptions',coalesce((array_agg(evidence))[1],'[]')) item,
     bool_or(coalesce(q,'')='' or strpos(search,q)>0) matched
   FROM pending GROUP BY k
 ), page AS MATERIALIZED (
   SELECT item FROM decisions WHERE matched ORDER BY item->>'event_date' DESC,k OFFSET off LIMIT lim
 ), hints AS MATERIALIZED (
   SELECT * FROM public.lts_card_review_suggestions_v312(u,
    coalesce((SELECT jsonb_agg(item) FROM page WHERE item->>'conflict'='false'),'[]'))
 ), recent AS MATERIALIZED (
   SELECT d.decided_at, d.category_label category, d.beneficiary, s.description_raw description,
     right(s.raw_payload#>>'{creditCardMetadata,cardNumber}',4) last4, -s.signed_amount amount,
     s.normalized_payload->>'card_name' account_source, coalesce(
      CASE WHEN s.raw_payload#>>'{creditCardMetadata,purchaseDate}' ~ '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$'
       AND pg_input_is_valid(s.raw_payload#>>'{creditCardMetadata,purchaseDate}','timestamp with time zone')
       THEN (s.raw_payload#>>'{creditCardMetadata,purchaseDate}')::timestamptz::date END, s.posting_date) event_date
   FROM public.lts_v178_review_decision d JOIN public.lts_open_finance_staging s
   ON d.source_ref=s.id::text AND s.user_id=d.user_id AND s.resource_type='card_transaction' AND s.provider_deleted_at IS NULL
   WHERE d.user_id=u AND d.source_table='lts_open_finance_staging' AND d.category_label IS NOT NULL
   ORDER BY d.decided_at DESC,s.id LIMIT 10
 )
 SELECT jsonb_build_object('ok',true,'version','card-review-v312',
  'row_count',(select count(*) from decisions),'additional_count',(select count(*) from decisions),
  'matched_count',(select count(*) from decisions where matched),'offset',off,
  'next_offset',case when off+lim<(select count(*) from decisions where matched) then off+lim end,
  'decision_keys',coalesce((select jsonb_agg(k order by item->>'event_date' desc,k) from decisions),'[]'),
  'review_source_refs',coalesce((select jsonb_agg(j->>'source_ref' order by j->>'source_ref') from pending),'[]'),
  'resolved',coalesce((select jsonb_agg(to_jsonb(r) order by r.decided_at desc) from recent r),'[]'),
  'category_options',(SELECT jsonb_agg(category ORDER BY category) FROM public.lts_category_catalog WHERE user_id=u AND active
     AND public.lts_v178_norm(category) NOT IN('','a classificar','nao identificado','sem categoria','—')),
  'rows',coalesce((SELECT jsonb_agg(p.item||jsonb_build_object('suggestion',h.suggestion)
    ORDER BY p.item->>'event_date' DESC,p.item->>'decision_key')
    FROM page p LEFT JOIN hints h ON h.source_ref=p.item->>'source_ref'),'[]'),
  'checked_at',clock_timestamp(),'financial_effect','none') INTO result;
 IF epoch_before IS DISTINCT FROM(SELECT epoch FROM public.lts_read_cache_epoch_v242 WHERE singleton) THEN
 RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='As informações foram atualizadas. Tente novamente.';END IF;
 RETURN result;
END $queue$;

-- Concurrent saves of different installments must see the previous decision.
-- The default is explicit only when resolving a real disagreement. Exceptions remain source specific.
DO $save$
DECLARE f text:=pg_get_functiondef('public.lts_browser_card_review_save_v312(uuid,text,text,text)'::regprocedure);
BEGIN
 IF md5(f)<>'2431c04353e4a5d68c73a183adf873d4' THEN RAISE EXCEPTION 'Changed classification writer'; END IF;
 f:=replace(f,'r jsonb;c record;', 'r jsonb;c record; series record;');
 f:=replace(f,' SELECT * INTO s FROM public.lts_open_finance_staging',
 $a$ PERFORM pg_advisory_xact_lock(hashtextextended('card-review:'||u::text,526));
 SELECT * INTO s FROM public.lts_open_finance_staging$a$);
 f:=replace(f,' r:=public.lts_browser_card_classify_v226',
 $a$ SELECT * INTO series FROM lts_product_refresh_private_v415.card_series_v526(u) WHERE source_id=p_source_id;
 IF series.category IS NOT NULL THEN
   IF series.category=cat AND (nullif(trim(p_beneficiary),'') IS NULL OR series.person=p_beneficiary) THEN
    RETURN jsonb_build_object('ok',true,'source_id',p_source_id,'category',cat,'already_classified',true,'financial_effect','none');
   END IF;
   RAISE EXCEPTION 'Esta série já foi classificada. Atualize a lista para conferir.';
 END IF;
 IF d.beneficiary IS NOT NULL AND nullif(trim(p_beneficiary),'') IS NOT NULL AND d.beneficiary<>p_beneficiary THEN
   RAISE EXCEPTION 'Já existe uma pessoa confirmada para esta parcela.';
 END IF;
 r:=public.lts_browser_card_classify_v226$a$);
 f:=replace(f,' RETURN r||jsonb_build_object(',
 $a$ IF series.conflict THEN
   UPDATE public.lts_v178_review_decision SET decision_basis='authenticated_series_default_v526'
     WHERE user_id=u AND source_table='lts_open_finance_staging' AND source_ref=p_source_id::text
       AND decision_basis='authenticated_user_v226';
   IF NOT FOUND THEN RAISE EXCEPTION 'Confirme novamente as parcelas restantes.'; END IF;
 END IF;
 RETURN r||jsonb_build_object($a$);
 IF strpos(f,'pg_advisory_xact_lock')=0 OR strpos(f,'IF series.conflict')=0 OR strpos(f,'SELECT * INTO series')=0 THEN
   RAISE EXCEPTION 'Unknown writer'; END IF;
 EXECUTE f;
END $save$;
-- Keep the expensive cross-period review query behind its own dependency
-- checks. The profile used by long-range cash projections remains untouched.
DO $review_guard$
DECLARE
 guard_target regprocedure := 'lts_product_refresh_private_v415.review_guard_v450(uuid)'::regprocedure;
 profile jsonb := lts_product_refresh_private_v415.review_profile_v450();
 new_profile jsonb;
 code text;
 dep jsonb;
 shape text;
 series regprocedure := 'lts_product_refresh_private_v415.card_series_v526(uuid)'::regprocedure;
 extra text := $extra$
 -- These inputs have no V465 statement triggers. Read them on every check,
 -- including cache hits. Do not count them among the 19 trigger-backed inputs.
 -- Audit actions here are the complete set read by the pinned invoice readers.
 primary_hashes := primary_hashes || jsonb_build_object(
   'public.lts_project_checkpoint',
      md5(coalesce((SELECT current_financial_evidence->>'as_of' FROM public.lts_project_checkpoint WHERE id='canonical'),'')),
   'lts_cash_private_v505.card_estimate',
      (SELECT md5(coalesce(string_agg(h,'' ORDER BY h),'')) FROM
       (SELECT md5(to_jsonb(s)::text) h FROM lts_cash_private_v505.card_estimate s WHERE user_id=p_user_id) r),
   'lts_product_refresh_private_v415.card_person_allocation_v503',
      (SELECT md5(coalesce(string_agg(h,'' ORDER BY h),'')) FROM
       (SELECT md5(to_jsonb(s)::text) h FROM lts_product_refresh_private_v415.card_person_allocation_v503 s WHERE user_id=p_user_id) r),
   'public.lts_debt_position',
      (SELECT md5(coalesce(string_agg(h,'' ORDER BY h),'')) FROM
       (SELECT md5(to_jsonb(s)::text) h FROM public.lts_debt_position s WHERE user_id=p_user_id) r),
   'public.lts_access_audit',
      (SELECT md5(coalesce(string_agg(h,'' ORDER BY h),'')) FROM
       (SELECT md5(to_jsonb(s)::text) h FROM public.lts_access_audit s WHERE user_id=p_user_id
       AND action IN ('card_payment_bank_and_issuer_confirmed','reviewed_invoice_expense_components_v1')) r));
$extra$;
BEGIN
 PERFORM set_config('search_path','',true);
 IF md5(profile::text) IS DISTINCT FROM '68cb8eb3b131e5bff355e8f57c22b161'
   OR md5(pg_get_functiondef(guard_target)) IS DISTINCT FROM 'f6294cd58f22c01348bb8e9e6141f977'
   OR md5(pg_get_functiondef('lts_product_refresh_private_v415.review_input_contract_ok_v465(jsonb)'::regprocedure))
      IS DISTINCT FROM '461e310e6307171128a3aeb85e6802ba'
   OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=series AND provolatile='s' AND NOT prosecdef
     AND md5(pg_get_functiondef(oid))='90dc19124f43a39c14a6fc41ca263d42') THEN
   RAISE EXCEPTION 'Unexpected pending review sources';
 END IF;

 -- Re-pin only the queue relation after the projection_inputs_requested
 -- column addition. All trigger identities and shape checks remain mandatory.
 SELECT md5(jsonb_build_object(
 'class',(SELECT jsonb_build_array(relkind,relowner,relrowsecurity,relforcerowsecurity,relispartition) FROM pg_class WHERE oid='lts_product_refresh_private_v415.queue'::regclass),
 'attributes',(SELECT jsonb_agg(jsonb_build_array(a.attnum,a.attname,a.atttypid,a.atttypmod,a.attnotnull,a.attisdropped,a.attgenerated,a.attidentity,a.xmin::text,d.xmin::text,pg_get_expr(d.adbin,d.adrelid)) ORDER BY a.attnum)
 FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid='lts_product_refresh_private_v415.queue'::regclass AND a.attnum>0),
 'inheritance',(SELECT jsonb_agg(jsonb_build_array(inhrelid,inhparent,inhseqno,inhdetachpending) ORDER BY inhrelid,inhparent,inhseqno) FROM pg_inherits WHERE inhrelid='lts_product_refresh_private_v415.queue'::regclass OR inhparent='lts_product_refresh_private_v415.queue'::regclass))::text) INTO shape;
 IF shape IS DISTINCT FROM '4658e7fe122ff056d5007e99211e6efd' THEN
   RAISE EXCEPTION 'Unexpected queue schema';
 END IF;
 UPDATE lts_product_refresh_private_v415.review_input_contract_v465 SET shape_hash=shape
 WHERE schema_name='lts_product_refresh_private_v415' AND table_name='queue'
   AND shape_hash='c9e9710c2f5d5cf22704af49b530c3fd';
 IF NOT lts_product_refresh_private_v415.review_input_contract_ok_v465(profile) THEN
    RAISE EXCEPTION 'Review invalidation triggers unavailable';
 END IF;

 WITH reviewed(sig,expected) AS (VALUES
    ('public.lts_corrected_cashflow_fix86_v4(uuid,date,date)', '4bd4842c000e4e820c86135fe5e9fb0f'),
    ('public.lts_corrected_cashflow_operational_v1(uuid,date,date)', '1b0b2783066c9d4570cec8c299018246'),
    ('public.lts_current_evidence_position_v2(uuid)', 'bd5f84b4054ec67768a8e9e39b1db976'),
    ('public.lts_card_cycles_v226(uuid)', '52a653cda2f69e368227e778e4186606'),
    ('public.lts_flow_operational_read_v229(uuid,date,date)', 'd78275536609d1106d9236ab410c6728'),
    ('public.lts_card_invoice_amounts_v230(uuid)', 'f97ae73a3115296ed45c1ad5adcd777d'),
    ('public.lts_v229_expense_rows(uuid,date,date)', '35a34c07a2955353f133544e62630738'),
    ('public.lts_card_invoice_amounts_v230_engine_v243(uuid)', '101a685f89f888a6b07fd4455dcf9a69'),
    ('public.lts_payroll_bank_matches_v231_engine_v243(uuid)', '73382d5e280cd93331d1607ead55820c'),
    ('public.lts_prepared_card_cycles_v307(uuid)', 'f229c4de3bfbf46fe8d523a12711db8d'),
    ('public.lts_aeternum_forecast_cycles_v311(uuid)', '8e9c464d51f990e645dac62b1f56888b'),
    ('public.lts_c6_contract_clock_rows_v349(jsonb)', '18a04f9baf700bfda84f7049b451c375'),
    ('public.lts_cofrinho_provider_position_v402(uuid,date)', '094466682c1a647e9d657dd3049c3e9c'),
    ('public.lts_browser_expense_detail_v353(date,date,jsonb,integer,integer,text)', '7b270811dfd3307febb8d61c6529f1aa'),
    ('lts_recurring_private_v469.bank_commitments_v479(jsonb,jsonb,jsonb,date,jsonb)', '7937e734e9aa3e97de8891d5d19e9709'),
    ('lts_cash_private_v505.with_estimates(uuid,jsonb)', '02dab8a6e56b6d3ddd0e74060ecc92c9'),
    ('lts_product_refresh_private_v415.try_store_report_v508(uuid,text,date,date,text,jsonb)', '578883f0c6e250f7bfe08c2b57a17ebe'),
    ('lts_projection_private_v412.confirmed_invoice_cash(uuid,date,date)', '7e62f29822f1855f5058d85b59f5deb3'),
    ('lts_projection_private_v412.itemized_invoice_settlements(uuid,date,date)', '36950bbd8c85db396619c8cad0948f2e'),
    ('public.lts_documentary_contract_payments_v310(uuid,date)', 'a5fb70b03e815e7c2c1264bc3afda31a'),
    ('public.lts_card_source_rows_pre_v262(uuid)', 'd6e38b2aca663f93681941541569f449'),
    ('public.lts_semantic_match_fast_v1(uuid,text)', 'ddfe2034cc117c19ac7dadcfdb119c3a'),
    ('lts_product_refresh_private_v415.card_series_v526(uuid)', md5(pg_get_functiondef(series)))
 ), producers AS (
   SELECT coalesce(old.item->>'signature',r.sig) sig, coalesce(r.expected,old.item->>'md5') expected
   FROM jsonb_array_elements(profile->'producers') old(item)
   FULL JOIN reviewed r ON old.item->>'signature'=r.sig
 )
 SELECT jsonb_set(profile,'{producers}',
    jsonb_agg(jsonb_build_object('signature',sig,'md5',expected) ORDER BY sig))
 INTO new_profile FROM producers;
 -- Also pin nested historical views and their installment table.
 new_profile := jsonb_set(new_profile,'{views}',(new_profile->'views') || '[
   {"signature":"public.lts_analytics_timeline","md5":"132f089b3334a97ff035f277feabb705"},
   {"signature":"public.lts_expense_analytics_candidate","md5":"0f907eb849a42ed55a62976f8878cc05"}
 ]'::jsonb);
 new_profile := jsonb_set(new_profile,'{epoch_tables}',(new_profile->'epoch_tables') ||
   '[{"signature":"public.compra_parcelada","md5":"fdb4e487cf673d6951a76e62cd78d0f7"}]'::jsonb);
 FOR dep IN SELECT value FROM jsonb_array_elements(new_profile->'producers') LOOP
    IF md5(pg_get_functiondef(to_regprocedure(dep->>'signature'))) IS DISTINCT FROM dep->>'md5' THEN
       RAISE EXCEPTION 'Unexpected review dependency %',dep->>'signature';
    END IF;
 END LOOP;
 -- Use a private copy of the pin set for this queue only. Keep the original
 -- owner/date, epoch, trigger, producer, view and digest verification logic.
 code := pg_get_functiondef(guard_target);
 code := replace(code,'profile jsonb:=lts_product_refresh_private_v415.review_profile_v450();',
                 format('profile jsonb:=%L::jsonb;',new_profile::text));
 code := replace(code,'8db4746544dd61af702055203b2c9876',md5(new_profile::text));
 code := replace(code,' IF cache_hit AND (input_revision', extra || ' IF cache_hit AND (input_revision');
 IF strpos(code,extra)=0 OR strpos(code,md5(new_profile::text))=0
    OR strpos(code,'review_profile_v450()')>0 THEN RAISE EXCEPTION 'Review code changed';END IF;
 EXECUTE code;
END $review_guard$;


RESET search_path;
