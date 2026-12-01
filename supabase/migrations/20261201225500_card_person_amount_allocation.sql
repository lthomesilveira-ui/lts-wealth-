-- Keep the bank charge whole. Allocate only its documented expense amount.
CREATE TABLE lts_product_refresh_private_v415.card_person_allocation_v503 (
  user_id uuid NOT NULL,
  source_ref text NOT NULL,
  category text NOT NULL,
  beneficiary text NOT NULL,
  billed_amount numeric(18,2) NOT NULL,
  person_amount numeric(18,2) NOT NULL CHECK (person_amount > 0 AND person_amount < billed_amount),
  evidence text NOT NULL,
  PRIMARY KEY (user_id, source_ref)
);
REVOKE ALL ON lts_product_refresh_private_v415.card_person_allocation_v503 FROM PUBLIC,anon,authenticated;
GRANT SELECT ON lts_product_refresh_private_v415.card_person_allocation_v503 TO service_role;
CREATE TRIGGER allocation_insert AFTER INSERT ON lts_product_refresh_private_v415.card_person_allocation_v503
 REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.lts_v246_invalidate_finance_cache();
CREATE TRIGGER allocation_update AFTER UPDATE ON lts_product_refresh_private_v415.card_person_allocation_v503
 REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.lts_v246_invalidate_finance_cache();
CREATE TRIGGER allocation_delete AFTER DELETE ON lts_product_refresh_private_v415.card_person_allocation_v503
 REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.lts_v246_invalidate_finance_cache();
DO $migration$
DECLARE
 target regprocedure:='public.lts_v229_expense_rows(uuid,date,date)'::regprocedure;
 prior text;
 signature text;
 body text;
BEGIN
 SELECT prosrc,pg_get_functiondef(oid) INTO STRICT prior,signature FROM pg_proc WHERE oid=target;
 IF md5(prior)<>'3f1005a5aeff4629d4f934d9eec8dd09' THEN RAISE EXCEPTION 'Expense reader changed; rebase allocation first'; END IF;
 body:=$select$
 SELECT CASE WHEN part.suffix IS NULL THEN r.row_key ELSE r.row_key||part.suffix END,
 r.event_date,r.transaction_date,r.competence_month,coalesce(part.amount,r.amount),r.category,
 coalesce(part.person,r.beneficiary),r.description,r.account_source,r.source_table,r.source_ref,r.coverage_mode,
 r.raw_category,r.raw_reference,r.purchase_date,r.identity_status,
 CASE WHEN part.person IS NULL THEN r.management_group ELSE part.person||' — '||r.category END,
 r.management_subgroup,r.property_code,r.property_component
 FROM ($select$||prior||$select$) r(row_key,event_date,transaction_date,competence_month,amount,category,beneficiary,description,account_source,source_table,source_ref,coverage_mode,raw_category,raw_reference,purchase_date,identity_status,management_group,management_subgroup,property_code,property_component)
 LEFT JOIN lts_product_refresh_private_v415.card_person_allocation_v503 a
 ON r.source_table='lts_open_finance_staging' AND a.user_id=p_user_id AND a.source_ref=r.source_ref
 AND a.billed_amount=r.amount AND a.category=r.category AND r.beneficiary IS NULL
 LEFT JOIN LATERAL (VALUES (':person',a.person_amount,a.beneficiary),
 (':remainder',r.amount-a.person_amount,NULL::text)) part(suffix,amount,person) ON a.source_ref IS NOT NULL
 $select$;
 EXECUTE replace(signature,prior,body);
END $migration$;
