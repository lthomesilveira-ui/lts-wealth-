-- Estimate only. A pending bank item may explain the change in the observed
-- balance, but only posted evidence can settle an installment.
CREATE OR REPLACE FUNCTION lts_cash_private_v505.pending_loan_position(u uuid, forecasts jsonb, asof_day date)
RETURNS TABLE(bank text, covered numeric) LANGUAGE sql STABLE SET search_path='' AS $fn$
WITH candidates AS MATERIALIZED (
 SELECT p->>'account' bank, f.id event_id,s.id bank_id,s.signed_amount,
        count(*) over(partition by f.id) event_claims,count(*) over(partition by s.id) bank_claims
 FROM jsonb_array_elements(forecasts) p
 JOIN public.financial_events f ON f.user_id=u AND (f.legacy_id=p->>'source_ref' OR f.id::text=p->>'source_ref')
 JOIN public.accounts a ON a.user_id=u AND a.id=f.account_id AND a.institution=p->>'account'
 JOIN public.lts_open_finance_staging s ON s.user_id=u AND s.institution_name=a.institution
  AND s.resource_type='transaction' AND s.provider_deleted_at IS NULL AND s.currency='BRL'
  AND s.normalized_payload->>'account_type'='CHECKING_ACCOUNT' AND s.normalized_payload->>'status'='PENDING'
  AND s.normalized_payload->>'operation_type'='OPERACAO_CREDITO' AND s.signed_amount=f.amount
  AND s.posting_date BETWEEN (p->>'event_date')::date AND asof_day
 WHERE p->>'source'='current_event' AND f.amount=(p->>'signed_amount')::numeric AND f.nature='expense'
  AND f.status='scheduled' AND NOT f.is_suppressed AND NOT f.is_internal_transfer
  AND f.metadata->>'account_assignment_status'='user_confirmed'
  AND EXISTS (SELECT 1 FROM public.lts_documentary_contract_payments_v310(u,asof_day) proof
    JOIN public.financial_events prior ON prior.id=proof.financial_event_id AND prior.user_id=u AND prior.account_id=f.account_id
    JOIN public.lts_open_finance_staging receipt ON receipt.id=proof.staging_id AND receipt.user_id=u
    WHERE prior.metadata->>'contract_ref'=f.metadata->>'contract_ref'
      AND prior.metadata->>'installments_total'=f.metadata->>'installments_total'
      AND CASE WHEN prior.metadata->>'installment_number' ~ '^[0-9]{1,5}$' THEN (prior.metadata->>'installment_number')::int+1 END
       = CASE WHEN f.metadata->>'installment_number' ~ '^[0-9]{1,5}$' THEN (f.metadata->>'installment_number')::int END
      AND receipt.normalized_payload->>'provider_account_id'=s.normalized_payload->>'provider_account_id'
      AND split_part(receipt.description_raw,' - ',1)=split_part(s.description_raw,' - ',1))
  AND EXISTS (SELECT 1 FROM public.lts_open_finance_staging b WHERE b.user_id=u AND b.resource_type='balance'
    AND b.provider_deleted_at IS NULL AND b.currency=s.currency AND b.institution_code=s.institution_code
    AND b.normalized_payload->>'provider_account_id'=s.normalized_payload->>'provider_account_id'
    AND (b.normalized_payload->>'as_of')::timestamptz >= s.occurred_at)
)
SELECT bank,-sum(signed_amount) FROM candidates WHERE event_claims=1 AND bank_claims=1 GROUP BY bank
$fn$;
REVOKE ALL ON FUNCTION lts_cash_private_v505.pending_loan_position(uuid,jsonb,date) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION lts_cash_private_v505.itemize_forecasts(f jsonb, asof_day date, owner_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' AS $fn$
DECLARE d jsonb; idx int; events jsonb; candidates jsonb; attributed jsonb; b record; bankrow jsonb; cols jsonb;
 moved numeric:=0; covered numeric:=0; already_in_position numeric; k text; detail jsonb:='[]'; incoming jsonb;
BEGIN
 SELECT value,ord-1 INTO d,idx FROM jsonb_array_elements(f#>'{current_future,days}') WITH ORDINALITY r(value,ord)
 WHERE value->>'date'=asof_day::text;
 IF d IS NULL OR (d->>'overdue_reserved') IS NULL OR d ? 'estimated_outflow_carried' THEN RETURN f; END IF;
 events:=coalesce(f#>'{current_future,events}','[]');
 SELECT coalesce(jsonb_agg(p ORDER BY p->>'account',p->>'source_ref'),'[]') INTO candidates FROM (
  SELECT DISTINCT ON (x->>'account',x->>'source',x->>'source_ref') x p
  FROM jsonb_array_elements(f#>'{observed_bank_movements,pending_projections}') x
  WHERE x->>'event_date'<asof_day::text AND (x->>'signed_amount')::numeric<0 AND nullif(x->>'source_ref','') IS NOT NULL
   AND NOT (coalesce((x->>'bank_confirmed')::boolean,false) OR coalesce((x->>'is_suppressed')::boolean,false) OR coalesce((x->>'excluded')::boolean,false))
   AND NOT EXISTS(SELECT FROM jsonb_array_elements(events)e WHERE e->>'source'=x->>'source' AND e->>'source_ref'=x->>'source_ref'
       AND e->>'account'=x->>'account' AND e->>'event_date'>=asof_day::text)
 ) t;
 IF candidates='[]' THEN RETURN f; END IF;
 SELECT coalesce(jsonb_object_agg(p.bank,p.covered),'{}') INTO attributed FROM lts_cash_private_v505.pending_loan_position(owner_id,candidates,asof_day) p;
 FOR b IN SELECT x->>'account' bank,-sum((x->>'signed_amount')::numeric) amount,jsonb_agg(x) items FROM jsonb_array_elements(candidates)x GROUP BY 1 LOOP
  bankrow:=d->b.bank;
  IF (bankrow->>'overdue_reserved')::numeric IS DISTINCT FROM -b.amount THEN CONTINUE; END IF;
  already_in_position:=coalesce((attributed->>b.bank)::numeric,0);
  IF (bankrow#>>'{cash_position_guard,position_delta}')::numeric IS DISTINCT FROM -already_in_position THEN already_in_position:=0; END IF;
  bankrow:=bankrow||jsonb_build_object('estimated_outflow_carried',b.amount,'pending_position_coverage',already_in_position);
  IF bankrow->>'opening_balance' IS NOT NULL THEN bankrow:=jsonb_set(bankrow,'{opening_balance}',to_jsonb((bankrow->>'opening_balance')::numeric+b.amount));END IF;
  FOREACH k IN ARRAY ARRAY['balance','operational_balance'] LOOP
   IF bankrow->>k IS NOT NULL THEN bankrow:=jsonb_set(bankrow,ARRAY[k],to_jsonb((bankrow->>k)::numeric+already_in_position));END IF;
  END LOOP;
  FOREACH k IN ARRAY ARRAY['net','operational_net'] LOOP
   IF bankrow->>k IS NOT NULL THEN bankrow:=jsonb_set(bankrow,ARRAY[k],to_jsonb((bankrow->>k)::numeric-b.amount));END IF;
  END LOOP;
  IF bankrow->>'cash_exits' IS NOT NULL THEN bankrow:=jsonb_set(bankrow,'{cash_exits}',to_jsonb((bankrow->>'cash_exits')::numeric+b.amount));END IF;
  d:=jsonb_set(d,ARRAY[b.bank],bankrow);moved:=moved+b.amount;covered:=covered+already_in_position;
  FOR incoming IN SELECT value FROM jsonb_array_elements(b.items) LOOP
   detail:=detail||jsonb_build_array(incoming||jsonb_build_object('event_date',asof_day,'contractual_due_date',incoming->'event_date',
    'estimated_carried',true,'bank_confirmed',false,'unposted_current_projection',true,'payment_label','Saída estimada · aguardando débito'));
  END LOOP;
 END LOOP;
 IF moved=0 THEN RETURN f; END IF;
 cols:=d->'fix86_columns';
 FOREACH k IN ARRAY ARRAY['saldo_anterior','saldo_anterior_operacional','saidas','saidas_operacionais'] LOOP
  IF cols->>k IS NOT NULL THEN cols:=jsonb_set(cols,ARRAY[k],to_jsonb((cols->>k)::numeric+moved));END IF;
 END LOOP;
 FOREACH k IN ARRAY ARRAY['saldo_final','saldo_final_operacional','saldo_apos_d0_1','liq_d0_1','posicao_antes_rsus','saldo_apos_rsu','disponivel_total','posicao_curto_prazo','saldo_apos_fgts','saldo_apos_fgts_documental','posicao_economica_total'] LOOP
  IF cols->>k IS NOT NULL THEN cols:=jsonb_set(cols,ARRAY[k],to_jsonb((cols->>k)::numeric+covered));END IF;
 END LOOP;
 d:=d||jsonb_build_object('estimated_outflow_carried',moved,'pending_position_coverage',covered,'fix86_columns',cols,
  'Consolidado',(d->'Consolidado')||jsonb_build_object('bank_balance',cols->'saldo_final','estimated_outflow_carried',moved,'pending_position_coverage',covered));
 IF d#>>'{summary,events}' IS NOT NULL THEN d:=jsonb_set(d,'{summary,events}',to_jsonb((d#>>'{summary,events}')::int+jsonb_array_length(detail))); END IF;
 FOREACH k IN ARRAY ARRAY['exits','net'] LOOP
  IF d#>>ARRAY['summary',k] IS NOT NULL THEN d:=jsonb_set(d,ARRAY['summary',k],to_jsonb((d#>>ARRAY['summary',k])::numeric+CASE k WHEN 'exits' THEN moved ELSE -moved END));END IF;
  IF d#>>ARRAY['summary','Consolidado',k] IS NOT NULL THEN d:=jsonb_set(d,ARRAY['summary','Consolidado',k],to_jsonb((d#>>ARRAY['summary','Consolidado',k])::numeric+CASE k WHEN 'exits' THEN moved ELSE -moved END));END IF;
 END LOOP;
 FOREACH k IN ARRAY ARRAY['net','economic_net'] LOOP
  IF d#>>ARRAY['Consolidado',k] IS NOT NULL THEN d:=jsonb_set(d,ARRAY['Consolidado',k],to_jsonb((d#>>ARRAY['Consolidado',k])::numeric-moved));END IF;
 END LOOP;
 RETURN jsonb_set(jsonb_set(f,ARRAY['current_future','days',idx::text],d),'{current_future,events}',events||detail);
END $fn$;
REVOKE ALL ON FUNCTION lts_cash_private_v505.itemize_forecasts(jsonb,date,uuid) FROM PUBLIC,anon,authenticated;

-- Apply before the existing per-bank carry propagates the operational closing into future dates.
DO $patch$
DECLARE fn regprocedure; def text; orig text:='f:=public.lts_flow_observed_position_guard_v1(f,current_date);';
 repl text:=orig||E'\n f:=lts_cash_private_v505.itemize_forecasts(f,current_date,u);';
BEGIN
 FOREACH fn IN ARRAY ARRAY['public.lts_flow_cache_core_v240(uuid,date,date)'::regprocedure,
   'public.lts_browser_flow_pre_v248(date,date)'::regprocedure,'public.lts_bank_carry_engine_pre_v243(date,date)'::regprocedure] LOOP
  def:=pg_get_functiondef(fn);
  IF strpos(def,repl)=0 THEN
   IF strpos(def,orig)=0 THEN RAISE EXCEPTION 'Unexpected cash flow reader %',fn;END IF;
   EXECUTE replace(def,orig,repl);
  END IF;
 END LOOP;
END $patch$;
UPDATE public.lts_read_cache_epoch_v242 SET epoch=epoch+1 WHERE singleton;
