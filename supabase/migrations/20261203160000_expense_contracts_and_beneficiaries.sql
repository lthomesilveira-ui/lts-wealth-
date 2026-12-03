-- Both reports and drill-downs consume the same documentary bank identities.
DO $install$
DECLARE
  target regprocedure := 'public.lts_v229_expense_rows(uuid,date,date)'::regprocedure;
  original text := pg_get_functiondef(target);
  pos integer := strpos(original,'AS $function$');
  body text;
BEGIN
  IF strpos(original,'numbered_payments AS MATERIALIZED')>0 THEN RETURN; END IF;
  IF pos=0 OR strpos(original,'card_person_allocation_v503')=0 THEN RAISE EXCEPTION 'Unexpected expense reader'; END IF;
  body := split_part(original,'$function$',2);
  EXECUTE left(original,pos-1)||'AS $function$ WITH previous(row_key,event_date,transaction_date,competence_month,amount,category,beneficiary,description,account_source,source_table,source_ref,coverage_mode,raw_category,raw_reference,purchase_date,identity_status,management_group,management_subgroup,property_code,property_component) AS MATERIALIZED ('||body||$patch$
), numbered_payments AS MATERIALIZED (
  SELECT p.*, f.legacy_id, f.description_raw, f.category original_category,
         s.description_raw bank_description, s.institution_name bank
  FROM public.lts_documentary_contract_payments_v310(p_user_id,current_date) p
  JOIN public.financial_events f ON f.user_id=p_user_id AND f.id=p.financial_event_id
  JOIN public.lts_open_finance_staging s ON s.user_id=p_user_id AND s.id=p.staging_id
), mortgages AS MATERIALIZED (
  SELECT s.id, min(d.commitment_id) commitment
  FROM public.lts_open_finance_staging s
  JOIN public.lts_debt_position d ON d.user_id=s.user_id AND d.institution=s.institution_name
   AND d.contract_ref=substring(s.description_raw from '(?i)PRESTACAO DE CRED IMOB[[:space:]]*-[[:space:]]*DOCTO:[[:space:]]*([0-9]+)[[:space:]]*$')
  WHERE s.user_id=p_user_id AND s.resource_type='transaction' AND s.currency='BRL'
   AND s.provider_deleted_at IS NULL AND s.normalized_payload->>'status'='POSTED'
   AND s.signed_amount<0 AND s.posting_date BETWEEN p_from AND p_to
  GROUP BY s.id HAVING count(DISTINCT d.commitment_id)=1
)
SELECT r.row_key,r.event_date,r.transaction_date,r.competence_month,r.amount,
 CASE WHEN m.commitment='cipo_396' THEN 'Financiamento Imobiliário' ELSE r.category END,
 r.beneficiary,r.description,r.account_source,r.source_table,r.source_ref,r.coverage_mode,r.raw_category,
 r.raw_reference,r.purchase_date,r.identity_status,
 CASE WHEN m.commitment='cipo_396' THEN 'Financiamento Imobiliário' ELSE r.management_group END,
 CASE WHEN m.commitment='cipo_396' THEN 'Financiamento Imobiliário' ELSE r.management_subgroup END,
 CASE WHEN m.commitment='cipo_396' THEN 'cipo396' ELSE r.property_code END,
 CASE WHEN m.commitment='cipo_396' THEN 'Aquisição do imóvel' ELSE r.property_component END
FROM previous r LEFT JOIN mortgages m ON r.source_table='lts_open_finance_staging' AND r.source_ref=m.id::text
WHERE NOT EXISTS (
 SELECT 1 FROM numbered_payments p WHERE
  (r.source_table IN ('financial_events','daily_flow_documentary_bridge') AND r.source_ref IN(p.financial_event_id::text,p.legacy_id))
  OR (r.source_table='lts_open_finance_staging' AND r.source_ref=p.staging_id::text)
)
UNION ALL
SELECT 'lts_open_finance_staging:'||p.staging_id::text||':installment',p.paid_date,p.paid_date,
 date_trunc('month',p.paid_date)::date,p.paid_amount,'Financiamento Volvo XC40',NULL::text,
 p.description_raw,p.bank,'lts_open_finance_staging',p.staging_id::text,'bank_posted_documentary_reconciled',
 p.original_category,p.bank_description,NULL::date,'identified','Financiamento de veículo','Financiamento Volvo XC40',NULL::text,NULL::text
FROM numbered_payments p WHERE p.paid_date BETWEEN p_from AND p_to
$function$ $patch$;
END $install$;

CREATE OR REPLACE FUNCTION public.lts_expense_person_taxonomy_v506(p_category text,p_component text,p_group text,p_person text)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE WHEN p_person='Benjamin' AND t->>'macrogroup'='Saúde'
        THEN t||jsonb_build_object('group',p_person) ELSE t END
 FROM (SELECT public.lts_expense_taxonomy_v353(p_category,p_component,p_group) t) categories
$$;
DO $install$
DECLARE r record; def text;
BEGIN
 FOR r IN SELECT * FROM (VALUES
 ('public.lts_expense_view_rows_v353(uuid,date,date)'::regprocedure,'r'),
 ('public.lts_browser_expense_detail_v353(date,date,jsonb,integer,integer,text)'::regprocedure,'x')
 ) signatures(signature,var) LOOP
  def:=pg_get_functiondef(r.signature);
  IF strpos(def,'lts_expense_person_taxonomy_v506')>0 THEN CONTINUE; END IF;
  IF strpos(def,format('public.lts_expense_taxonomy_v353(%1$s.category,%1$s.property_component,%1$s.management_group)',r.var))=0 THEN RAISE EXCEPTION 'Unexpected expense taxonomy'; END IF;
  EXECUTE replace(def,format('public.lts_expense_taxonomy_v353(%1$s.category,%1$s.property_component,%1$s.management_group)',r.var),
   format('public.lts_expense_person_taxonomy_v506(%1$s.category,%1$s.property_component,%1$s.management_group,%1$s.beneficiary)',r.var));
 END LOOP;
END $install$;
-- Only the expense report has changed. Rebuild its precomputed period.
UPDATE public.lts_v229_read_cache SET refreshed_at='-infinity' WHERE kind='expenses_v251';

-- Attach the effective date of the valuation actually used, and dated payment evidence.
DO $install$
DECLARE
 target regprocedure:='public.lts_browser_wealth_detail_v242()'::regprocedure;
 def text:=pg_get_functiondef(target);
 marker text:='RETURN public.lts_card_read_finish_v269';
BEGIN
 IF strpos(def,'asset_valuation_sources')>0 THEN RETURN; END IF;
 IF strpos(def,marker)=0 THEN RAISE EXCEPTION 'Unexpected wealth reader'; END IF;
 EXECUTE replace(def,marker,$addition$
 j:=j||jsonb_build_object('asset_valuation_sources', coalesce((
  SELECT jsonb_object_agg(q.asset_key,jsonb_build_object('date',q.as_of_date,'basis',q.basis,'method',q.valuation_type))
  FROM (SELECT DISTINCT ON (v.asset_key) v.asset_key,v.as_of_date,v.basis,v.valuation_type
   FROM public.lts_asset_market_valuation v
   WHERE v.user_id=u AND v.as_of_date<=current_date AND v.valuation_type='market_estimate'
    AND v.central_value_brl=(j#>>ARRAY['wealth','assets',v.asset_key,'market_central'])::numeric
   ORDER BY v.asset_key,v.as_of_date DESC,v.updated_at DESC) q),'{}'::jsonb),
 'documented_debt_payments', coalesce((
  SELECT jsonb_object_agg(c.commitment_id,jsonb_build_object('date',c.paid_date,'amount',c.paid_amount,'source',c.source))
  FROM (SELECT DISTINCT ON (commitment_id) * FROM (
   SELECT d.commitment_id,d.paid_date,d.paid_amount,d.source_label source
   FROM public.lts_commitment_documentary_schedule d WHERE d.user_id=u AND d.status='paid' AND d.paid_date<=current_date
   UNION ALL
   SELECT 'cipo_396',s.posting_date,-s.signed_amount,s.institution_name||' · extrato da conta'
   FROM public.lts_open_finance_staging s WHERE s.user_id=u AND s.resource_type='transaction'
    AND s.provider_deleted_at IS NULL AND s.normalized_payload->>'status'='POSTED'
    AND s.currency='BRL' AND s.signed_amount<0 AND s.posting_date<=current_date
    AND EXISTS(SELECT 1 FROM public.lts_debt_position d WHERE d.user_id=u AND d.commitment_id='cipo_396'
       AND d.institution=s.institution_name AND d.contract_ref=substring(s.description_raw from '(?i)PRESTACAO DE CRED IMOB[[:space:]]*-[[:space:]]*DOCTO:[[:space:]]*([0-9]+)[[:space:]]*$'))
  ) pay ORDER BY commitment_id,paid_date DESC,source) c),'{}'::jsonb));
 $addition$||marker);
END $install$;
