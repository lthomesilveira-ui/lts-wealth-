-- Atomic release. Expense dates follow verified statement cycles.
-- No changes to issuer data, scheduled debits, actual cash or Pix classification.
SET LOCAL lock_timeout='5s';
SET LOCAL search_path='';

DO $preflight$
BEGIN
 IF to_regprocedure('lts_projection_private_v412.aeternum_documented_cycles(uuid)') IS NOT NULL
 AND md5(pg_get_functiondef(to_regprocedure('lts_projection_private_v412.aeternum_documented_cycles(uuid)'))) IS DISTINCT FROM '90994dab6b52526fe3f162fe8b619959' THEN
   RAISE EXCEPTION 'Unexpected documented cycle rule';
 END IF;
END $preflight$;

CREATE OR REPLACE FUNCTION lts_projection_private_v412.aeternum_documented_cycles(owner_id uuid)
 RETURNS TABLE(invoice_id uuid, items_on date, charge_ids uuid[])
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
WITH linked AS MATERIALIZED (
 SELECT i.id,i.connection_id,i.provider_account_ref,i.normalized_payload->>'item_id' item_id,
   i.normalized_payload->>'provider_id' bill_id,i.signed_amount amount,ci.reference_month,
   count(*) OVER (PARTITION BY ci.reference_month) cycle_count,
   count(*) OVER (PARTITION BY i.id) invoice_count
 FROM public.lts_card_due_transition_v370 tr
 JOIN public.lts_open_finance_staging i ON i.user_id=tr.user_id AND i.institution_code='237'
  AND i.resource_type='invoice' AND i.provider_deleted_at IS NULL AND i.currency='BRL'
  AND i.posting_date>=tr.first_new_due AND i.normalized_payload->>'due_date'=i.posting_date::text
  AND i.provider_record_id=(i.normalized_payload->>'item_id')||':'||(i.normalized_payload->>'provider_id')
  AND public.lts_card_family_v226(i.normalized_payload->>'card_name',i.institution_name)=tr.family
  AND i.signed_amount>0 AND i.normalized_payload->'amount'=to_jsonb(i.signed_amount)
 JOIN public.card_invoices ci ON ci.user_id=tr.user_id AND ci.status IN ('open','closed','paid')
  AND ci.due_date=i.posting_date AND ci.amount=i.signed_amount
  AND public.lts_card_family_v226(ci.card_name,i.institution_name)=tr.family
  AND ci.reference_month=CASE WHEN pg_input_is_valid(i.normalized_payload->>'closing_date','date')
    THEN date_trunc('month',(i.normalized_payload->>'closing_date')::date)::date END
  AND ci.reference_month<date_trunc('month',ci.due_date)::date
  AND ci.due_date=public.lts_card_projection_date_v370(tr.user_id,tr.family,ci.reference_month,NULL,NULL)
  -- The verified local statement refers to the same issuer record, not just its amount.
  AND strpos(ci.metadata->>'manual_note',i.id::text)>0
  AND strpos(ci.metadata->>'manual_note',i.provider_record_id)>0
 WHERE tr.user_id=owner_id AND tr.family='aeternum' AND tr.confirmed_at IS NOT NULL
)
SELECT l.id,l.reference_month,array_agg(t.id ORDER BY t.id)
FROM linked l
JOIN public.lts_open_finance_staging t ON t.user_id=owner_id AND t.connection_id=l.connection_id
 AND t.provider_account_ref=l.provider_account_ref AND t.institution_code='237'
 AND t.resource_type='card_transaction' AND t.provider_deleted_at IS NULL
 AND t.normalized_payload->>'item_id'=l.item_id AND t.normalized_payload->>'bill_id'=l.bill_id
 AND t.normalized_payload->>'layer'='card_consumption'
WHERE l.invoice_count=1 AND l.cycle_count=1
GROUP BY l.id,l.reference_month,l.amount
HAVING count(*)=count(DISTINCT t.id) AND -sum(t.signed_amount)=l.amount
 AND bool_and(coalesce(t.normalized_payload->>'status'='POSTED' AND t.currency='BRL'
   AND t.raw_payload#>>'{creditCardMetadata,billId}'=l.bill_id AND t.signed_amount<0,false))
$function$;
REVOKE ALL ON FUNCTION lts_projection_private_v412.aeternum_documented_cycles(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION lts_projection_private_v412.aeternum_documented_cycles(uuid) TO service_role;

DO $patch$
DECLARE def text; fn regprocedure; before_hash text; after_hash text;
BEGIN
 fn:='public.lts_expense_effective_rows_pre_v268(uuid,date,date)'::regprocedure;
 before_hash:='c8c716093de7f247be51f6ed6f34bd8f'; after_hash:='9af64b1fb906192d42d83eb37b32fe10';
 def:=pg_get_functiondef(fn);
 IF md5(def)=before_hash THEN
   def:=replace(def,$old$), bank_items AS MATERIALIZED(
 SELECT * FROM public.lts_card_source_rows_v226(p_user_id) WHERE NOT is_payment AND provider_status='POSTED'
 AND reference_month BETWEEN p_from AND p_to$old$,$new$), cycle_map AS MATERIALIZED(
 SELECT * FROM lts_projection_private_v412.aeternum_documented_cycles(p_user_id)
), bank_items AS MATERIALIZED(
 SELECT c.family,coalesce(m.items_on,c.reference_month) reference_month,
   c.source_id,c.posting_date,c.amount,c.category,c.description,c.card_name
 FROM public.lts_card_source_rows_v226(p_user_id) c
 LEFT JOIN cycle_map m ON c.family='aeternum' AND c.source_id=ANY(m.charge_ids)
 WHERE NOT c.is_payment AND c.provider_status='POSTED'
 AND coalesce(m.items_on,c.reference_month) BETWEEN p_from AND p_to$new$);
   def:=replace(def,$old$date_trunc('month',s.posting_date)::date$old$,$new$coalesce(m.items_on,date_trunc('month',s.posting_date)::date)$new$);
   def:=replace(def,$old$ FROM public.lts_open_finance_staging s WHERE s.user_id=p_user_id AND s.resource_type='invoice'$old$,$new$ FROM public.lts_open_finance_staging s LEFT JOIN cycle_map m ON m.invoice_id=s.id
 WHERE s.user_id=p_user_id AND s.resource_type='invoice'$new$);
   IF md5(def) IS DISTINCT FROM after_hash THEN RAISE EXCEPTION 'Unexpected replacement %',fn; END IF;
   EXECUTE def;
 END IF;
 IF md5(pg_get_functiondef(fn)) IS DISTINCT FROM after_hash THEN RAISE EXCEPTION 'Unexpected reader %',fn; END IF;
 fn:='public.lts_expense_rows_pre_categories_v290(uuid,date,date)'::regprocedure;
 before_hash:='0d845b5e55b0505af153d66adfcd6ea4'; after_hash:='d530b7b9434d952d33e46a52412c0a48';
 def:=pg_get_functiondef(fn);
 IF md5(def)=before_hash THEN
   def:=replace(def,$old$ WHERE public.lts_card_observed_expense_eligible_v1(to_jsonb(c),current_date,b.first_month)$old$,$new$ WHERE public.lts_card_observed_expense_eligible_v1(to_jsonb(c),current_date,b.first_month)
 -- A due-month-only query must not bring back the prior cycle through extra_cards.
 AND NOT EXISTS (
   SELECT 1 FROM lts_projection_private_v412.aeternum_documented_cycles(p_user_id) m
   WHERE c.family='aeternum' AND c.source_id=ANY(m.charge_ids)
     AND m.items_on NOT BETWEEN p_from AND p_to
 )$new$);
   IF md5(def) IS DISTINCT FROM after_hash THEN RAISE EXCEPTION 'Unexpected replacement %',fn; END IF;
   EXECUTE def;
 END IF;
 IF md5(pg_get_functiondef(fn)) IS DISTINCT FROM after_hash THEN RAISE EXCEPTION 'Unexpected reader %',fn; END IF;
 fn:='lts_projection_private_v412.itemized_invoice_settlements(uuid,date,date)'::regprocedure;
 before_hash:='7ce0cf300aef948d7ca8657b03c3f19f'; after_hash:='526eb1ebd1bb4c55436f769073f70c25';
 def:=pg_get_functiondef(fn);
 IF md5(def)=before_hash THEN
   def:=replace(def,$old$date_trunc('month',i.posting_date)::date items_on,$old$,$new$coalesce((select m.items_on from lts_projection_private_v412.aeternum_documented_cycles(owner_id) m
                     where m.invoice_id=i.id),date_trunc('month',i.posting_date)::date) items_on,$new$);
   IF md5(def) IS DISTINCT FROM after_hash THEN RAISE EXCEPTION 'Unexpected replacement %',fn; END IF;
   EXECUTE def;
 END IF;
 IF md5(pg_get_functiondef(fn)) IS DISTINCT FROM after_hash THEN RAISE EXCEPTION 'Unexpected reader %',fn; END IF;
 fn:='public.lts_card_settlement_expense_excluded_v273(uuid,uuid,jsonb)'::regprocedure;
 before_hash:='56a8a53a1290893ae4f94634ffb01867'; after_hash:='aa3d42f9502f785a3bb4d1ab795654b0';
 def:=pg_get_functiondef(fn);
 IF md5(def)=before_hash THEN
   def:=replace(def,$old$c8c716093de7f247be51f6ed6f34bd8f$old$,$new$9af64b1fb906192d42d83eb37b32fe10$new$);
   IF md5(def) IS DISTINCT FROM after_hash THEN RAISE EXCEPTION 'Unexpected replacement %',fn; END IF;
   EXECUTE def;
 END IF;
 IF md5(pg_get_functiondef(fn)) IS DISTINCT FROM after_hash THEN RAISE EXCEPTION 'Unexpected reader %',fn; END IF;
 fn:='lts_projection_private_v412.scope_history_read_v416(uuid,jsonb,jsonb,date)'::regprocedure;
 before_hash:='c14a4064624418b03cd0fc6dc9e7ce99'; after_hash:='5000d4d354871d2f4fe2ccd18965e810';
 def:=pg_get_functiondef(fn);
 IF md5(def)=before_hash THEN
   def:=replace(def,$old$ SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.row_key),'[]') INTO rows
 FROM public.lts_v229_expense_rows(p_user_id,wf,wt)e
 WHERE e.coverage_mode IN('card_bank_closed_complete','card_detail_structured');$old$,$new$ -- Keep the historical budget on its own invoice-due calendar.
 -- Only move the exact statement rows back for this consumer.
 WITH due_map AS MATERIALIZED (
   SELECT unnest(c.charge_ids)::text source_ref,c.items_on,
    date_trunc('month',s.posting_date)::date due_month
   FROM lts_projection_private_v412.aeternum_documented_cycles(p_user_id) c
   JOIN public.lts_open_finance_staging s ON s.user_id=p_user_id AND s.id=c.invoice_id
   WHERE c.items_on<=wt AND date_trunc('month',s.posting_date)::date>=wf
 ), scoped AS (
   SELECT CASE WHEN d.source_ref IS NULL THEN to_jsonb(e)
     ELSE to_jsonb(e)||jsonb_build_object('competence_month',d.due_month,'event_date',d.due_month,
       'row_key',replace(e.row_key,':'||d.items_on::text||':',':'||d.due_month::text||':')) END expense
   FROM public.lts_v229_expense_rows(p_user_id,least(wf,(SELECT min(items_on) FROM due_map)),wt)e
   LEFT JOIN due_map d ON e.source_table='lts_open_finance_staging' AND e.source_ref=d.source_ref
    AND e.competence_month=d.items_on AND e.coverage_mode='card_bank_closed_complete'
   WHERE e.coverage_mode IN('card_bank_closed_complete','card_detail_structured')
     AND coalesce(d.due_month,e.competence_month) BETWEEN wf AND wt
 )
 SELECT coalesce(jsonb_agg(expense ORDER BY expense->>'row_key'),'[]') INTO rows FROM scoped;$new$);
   IF md5(def) IS DISTINCT FROM after_hash THEN RAISE EXCEPTION 'Unexpected replacement %',fn; END IF;
   EXECUTE def;
 END IF;
 IF md5(pg_get_functiondef(fn)) IS DISTINCT FROM after_hash THEN RAISE EXCEPTION 'Unexpected reader %',fn; END IF;

END $patch$;

-- Preserve each profile independently. Only the listed consumption readers change.
DO $profiles$
DECLARE
  guard_fn regprocedure:='lts_product_refresh_private_v415.review_guard_v450(uuid)'::regprocedure;
  long_fn regprocedure:='lts_product_refresh_private_v415.review_profile_v450()'::regprocedure;
  def text; profile jsonb; updated jsonb; previous text; pin record; target record;
BEGIN
 FOR target IN SELECT * FROM (VALUES
   (guard_fn,'65cd2fa0936fa535254ea072620dabd2','d6fa6c882d38cb173a3e76584f460ac9','482a28f7b8e5dd9dd6e8314ae04757a0','c6c33290c794e41e11607f4c3ce61108'),
   (long_fn,'9ce3483f39ccb45fe9fe7e969914d759','f1da88f41c32450c944c765fa9cafef9','4184ba41b16105f2ebb2d84cb8123984','e471634984b388d3e8e86138cf92771a')
 ) t(fn,old_def,new_def,old_profile,new_profile)
 LOOP
   def:=pg_get_functiondef(target.fn);
   IF md5(def)=target.new_def THEN CONTINUE; END IF;
   IF md5(def) IS DISTINCT FROM target.old_def THEN RAISE EXCEPTION 'Unexpected producer profile %',target.fn; END IF;
   IF target.fn=guard_fn THEN
     profile:=split_part(split_part(def,'profile jsonb:=''',2),'''::jsonb',1)::jsonb;
   ELSE
     profile:=lts_product_refresh_private_v415.review_profile_v450();
   END IF;
   IF md5(profile::text) IS DISTINCT FROM target.old_profile THEN RAISE EXCEPTION 'Changed contract'; END IF;
   updated:=profile;
   FOR pin IN SELECT * FROM (VALUES
     ('lts_projection_private_v412.aeternum_documented_cycles(uuid)','90994dab6b52526fe3f162fe8b619959'),
     ('public.lts_open_finance_checking_positions_v1(uuid)','9093d1cce0aaccfba0ca248c94c7b40e'),
     ('lts_cash_private_v505.sweep_cash(jsonb,text,jsonb,jsonb,numeric)','e6b64972317bc0f05048ec391ada3322'),
     ('public.lts_expense_effective_rows_pre_v268(uuid,date,date)','9af64b1fb906192d42d83eb37b32fe10'),
     ('public.lts_expense_rows_pre_categories_v290(uuid,date,date)','d530b7b9434d952d33e46a52412c0a48'),
     ('lts_projection_private_v412.itemized_invoice_settlements(uuid,date,date)','526eb1ebd1bb4c55436f769073f70c25'),
     ('public.lts_card_settlement_expense_excluded_v273(uuid,uuid,jsonb)','aa3d42f9502f785a3bb4d1ab795654b0'),
     ('lts_projection_private_v412.scope_history_read_v416(uuid,jsonb,jsonb,date)','5000d4d354871d2f4fe2ccd18965e810')
   ) x(signature,expected)
   LOOP
     IF md5(pg_get_functiondef(to_regprocedure(pin.signature))) IS DISTINCT FROM pin.expected THEN
       RAISE EXCEPTION 'Unverified producer %',pin.signature;
     END IF;
     SELECT p->>'md5' INTO previous FROM jsonb_array_elements(updated->'producers') p WHERE p->>'signature'=pin.signature;
     IF previous IS NULL THEN
       updated:=jsonb_insert(updated,'{producers,-1}',jsonb_build_object('md5',pin.expected,'signature',pin.signature),true);
     ELSE
       updated:=replace(updated::text,previous,pin.expected)::jsonb;
     END IF;
   END LOOP;
   IF md5(updated::text) IS DISTINCT FROM target.new_profile THEN RAISE EXCEPTION 'Unexpected profile change'; END IF;
   def:=replace(def,profile::text,updated::text);
   IF target.fn=guard_fn THEN def:=replace(def,target.old_profile,target.new_profile); END IF;
   IF md5(def) IS DISTINCT FROM target.new_def THEN RAISE EXCEPTION 'Unexpected guard change'; END IF;
   EXECUTE def;
   IF md5(pg_get_functiondef(target.fn)) IS DISTINCT FROM target.new_def THEN RAISE EXCEPTION 'Guard persistence failed'; END IF;
 END LOOP;
END $profiles$;

-- The prior bank-balance migration changed one input to the expense review.
-- Prove the exact account adjustment before pinning its two readers together.
DO $proof$
DECLARE
 target regprocedure:='lts_product_refresh_private_v415.review_guard_v450(uuid)'::regprocedure;
 bank regprocedure:='public.lts_open_finance_checking_positions_v1(uuid)'::regprocedure;
 sweep regprocedure:='lts_cash_private_v505.sweep_cash(jsonb,text,jsonb,jsonb,numeric)'::regprocedure;
 old_sig text:='0c9a66e16022bb799bb268295515d50c';
 bank_sig text:='9093d1cce0aaccfba0ca248c94c7b40e';
 sweep_sig text:='e6b64972317bc0f05048ec391ada3322';
 u uuid:=public.lts_open_finance_pilot_owner_v1();
BEGIN
 IF md5(pg_get_functiondef(bank)) IS DISTINCT FROM bank_sig
   OR md5(pg_get_functiondef(sweep)) IS DISTINCT FROM sweep_sig
   OR md5(replace(pg_get_functiondef(bank),$updated$'balance',lts_cash_private_v505.sweep_cash(
     (SELECT settings->'bradesco_sweep_v1' FROM public.app_settings WHERE user_id=p_user_id),
     institution_code,raw_payload,normalized_payload,(normalized_payload->>'available_balance')::numeric),
   'statement_balance',(normalized_payload->>'available_balance')::numeric,$updated$,$prior$'balance',(normalized_payload->>'available_balance')::numeric,$prior$)) IS DISTINCT FROM old_sig
 THEN RAISE EXCEPTION 'Account source contract changed unexpectedly'; END IF;
 IF u IS NOT NULL AND lts_product_refresh_private_v415.review_guard_v450(u) IS NULL THEN
   RAISE EXCEPTION 'The revised expense contract is incomplete';
 END IF;
END $proof$;
-- Invalidate prepared data after the new dates and rules are installed.
UPDATE lts_product_refresh_private_v415.review_input_epoch_v465 SET revision=revision+1 WHERE singleton;
UPDATE public.lts_read_cache_epoch_v242 SET epoch=epoch+1 WHERE singleton;
