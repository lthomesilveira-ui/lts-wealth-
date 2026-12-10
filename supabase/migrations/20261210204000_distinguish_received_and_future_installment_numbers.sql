DO $fix$
DECLARE reader regprocedure := 'public.lts_browser_month_overview_v393(date,date)'::regprocedure;
 builder regprocedure := 'lts_month_private_v393.build(jsonb,jsonb,date,date,date)'::regprocedure;
 src text;
 enrich text := $old$jsonb_build_object('institution_code',s.institution_code)$old$;
 expanded text := $new$jsonb_build_object('institution_code',s.institution_code,'bank_installment_number',s.raw_payload#>>'{creditCardMetadata,installmentNumber}','bank_installment_count',s.raw_payload#>>'{creditCardMetadata,totalInstallments}')$new$;
 old_guard text := $old$ON x->>'source_ref'=y->>'source_ref' AND x->>'competence_month'=y->>'competence_month')$old$;
 new_guard text := $new$ON x->>'source_ref'=y->>'source_ref' AND x->>'competence_month'=y->>'competence_month'
  WHERE NOT coalesce(
    x->>'source_table'='projected_card_installment' AND y->>'source_table'='lts_open_finance_staging'
    AND x->>'family'='aeternum' AND x->>'provider_status'='PROJECTED'
    AND (x->>'projection_source_month')::date < (x->>'competence_month')::date
    AND x->>'total_installments'=y->>'bank_installment_count'
    AND (y->>'bank_installment_number')::int BETWEEN 1 AND (x->>'installment_number')::int-1
    AND (x->>'installment_number')::int <= (x->>'total_installments')::int,false))$new$;
BEGIN
 src:=pg_get_functiondef(reader);
 IF strpos(src,expanded)=0 THEN
 IF strpos(src,enrich)=0 THEN RAISE EXCEPTION 'Unexpected monthly reader'; END IF;
 EXECUTE replace(src,enrich,expanded);
 END IF;
 src:=pg_get_functiondef(builder);
 IF strpos(src,new_guard)=0 THEN
 IF strpos(src,old_guard)=0 THEN RAISE EXCEPTION 'Unexpected monthly overlap guard'; END IF;
 EXECUTE replace(src,old_guard,new_guard);
 END IF;
END $fix$;
