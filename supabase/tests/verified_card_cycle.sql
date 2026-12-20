-- Post-deployment checks. Run against a database with the reconciliation source loaded.
-- Read only and independent of a fixed amount, cardholder or cycle.
DO $test$
DECLARE
 u uuid:=public.lts_open_finance_pilot_owner_v1();
 statement record; moved int; residual int; ids int; total numeric;
BEGIN
 IF u IS NULL THEN RETURN; END IF;
 FOR statement IN SELECT m.items_on,m.charge_ids,i.signed_amount,
   date_trunc('month',i.posting_date)::date due_month
   FROM lts_projection_private_v412.aeternum_documented_cycles(u) m
   JOIN public.lts_open_finance_staging i ON i.user_id=u AND i.id=m.invoice_id
 LOOP
   SELECT count(*),count(distinct r.source_ref),sum(r.amount) INTO moved,ids,total
   FROM public.lts_v229_expense_rows(u,statement.items_on,statement.items_on) r
   WHERE r.source_table='lts_open_finance_staging'
   AND r.source_ref=ANY(statement.charge_ids::text[]) AND r.event_date=statement.items_on
   AND r.competence_month=statement.items_on;
   IF ids IS DISTINCT FROM cardinality(statement.charge_ids) OR total IS DISTINCT FROM statement.signed_amount THEN
     RAISE EXCEPTION 'Closing month charge coverage does not match the statement';
   END IF;
   SELECT count(*) INTO residual FROM public.lts_v229_expense_rows(u,statement.due_month,
     (statement.due_month+interval '1 month - 1 day')::date) r
   WHERE r.source_table='lts_open_finance_staging' AND r.source_ref=ANY(statement.charge_ids::text[]);
   IF residual<>0 THEN RAISE EXCEPTION 'Posted purchases returned in the payment month'; END IF;
 END LOOP;
 IF lts_product_refresh_private_v415.review_guard_v450(u) IS NULL THEN
  RAISE EXCEPTION 'Incomplete consumption source contract';
 END IF;
END $test$;
