-- A stand-alone issuer bill needs the same bank-qualified display name as
-- its earlier forecast so the downstream family filter keeps the same cycle.
DO $fix$
DECLARE
  reader regprocedure := 'public.lts_card_invoice_amounts_v230_engine_v243(uuid)'::regprocedure;
  src text := pg_get_functiondef(reader);
  old_sql text := $old$SELECT p_user_id,b.card_name,b.reference_month,b.due_date,
 CASE WHEN b.payment_status='paid' THEN 'paid' ELSE 'open' END,b.amount,'open_finance_invoice_v263'$old$;
  new_sql text := $new$SELECT p_user_id,
 CASE WHEN b.family='bradesco_prime' AND public.lts_card_family_v226(b.card_name,b.card_name) IS NULL
      THEN 'Bradesco '||b.card_name ELSE b.card_name END,
 b.reference_month,b.due_date,
 CASE WHEN b.payment_status='paid' THEN 'paid' ELSE 'open' END,b.amount,'open_finance_invoice_v263'$new$;
BEGIN
  IF strpos(src,new_sql)>0 THEN RETURN; END IF;
  IF (length(src)-length(replace(src,old_sql,'')))<>length(old_sql) THEN
    RAISE EXCEPTION 'Unexpected stand-alone issuer bill reader definition';
  END IF;
  EXECUTE replace(src,old_sql,new_sql);
  IF public.lts_card_family_v226('Bradesco VISA INFINITE PRIME','Bradesco VISA INFINITE PRIME')
     IS DISTINCT FROM 'bradesco_prime' THEN
    RAISE EXCEPTION 'Prime issuer label did not resolve to its forecast family';
  END IF;
END;
$fix$;
