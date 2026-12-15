-- Project bank occurrences once. Keep actual money, forecast events and decisions separate.
CREATE OR REPLACE FUNCTION lts_cash_private_v505.due_rows(
  recent jsonb, pending jsonb, today date
) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO '' AS $due$
WITH due AS MATERIALIZED (
 SELECT DISTINCT ON (x->>'account',coalesce(nullif(x->>'financial_event_id',''),x->>'source_ref')) x
 FROM jsonb_array_elements(pending) WITH ORDINALITY AS a(x,i)
 WHERE x->>'event_date'=today::text AND x->>'account' IN ('Bradesco','Itaú','C6')
   AND nullif(x->>'source_ref','') IS NOT NULL AND (x->>'signed_amount')::numeric<>0
   AND NOT (coalesce((x->>'bank_confirmed')::boolean,false) OR coalesce((x->>'is_suppressed')::boolean,false)
     OR coalesce((x->>'excluded')::boolean,false))
   AND NOT EXISTS(SELECT FROM jsonb_array_elements(recent) r
     WHERE r->>'bank_confirmed'='true' AND r->>'account'=x->>'account'
       AND r->>'event_date'=x->>'event_date' AND r->>'source_ref'=x->>'source_ref')
 ORDER BY x->>'account',coalesce(nullif(x->>'financial_event_id',''),x->>'source_ref'),i
), merged AS (
 SELECT r.item AS x FROM jsonb_array_elements(recent) r(item) WHERE NOT EXISTS(
   SELECT FROM due p WHERE p.x->>'source_ref'=r.item->>'source_ref'
   AND p.x->>'event_date'=r.item->>'event_date' AND p.x->>'account'=r.item->>'account')
 UNION ALL
 SELECT x||jsonb_build_object('unposted_current_projection',true,'cash_state','forecast','bank_confirmed',false,
   'contractual_due_date',coalesce(x->>'contractual_due_date',x->>'event_date'),
   'payment_label',CASE WHEN (x->>'signed_amount')::numeric>0 THEN 'Previsto, aguardando crédito' ELSE 'Previsto, aguardando débito' END)
 FROM due
)
SELECT coalesce(jsonb_agg(x),'[]') FROM merged
$due$;

-- Older itemized instalments retain the existing contractual-date treatment.
-- Other open occurrences stay on their own date, with a carry in subsequent openings.
CREATE OR REPLACE FUNCTION lts_cash_private_v505.project_due_cash(
  f jsonb, today date, positions jsonb, after_snapshot jsonb, past jsonb
) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO '' SET "TimeZone" TO 'America/Sao_Paulo' AS $project$
DECLARE
 d jsonb; i int; b text; r jsonb; c jsonb; k text; dt date; h jsonb; hdays jsonb[]:='{}';
 ev jsonb:=coalesce(f#>'{current_future,events}','[]'); hist jsonb:=coalesce(f#>'{historical,events}','[]');
 inc numeric; outs numeric; internal numeric; bal numeric; op numeric; diff numeric; offset_cash numeric;
 old_cash numeric; old_total numeric:=0; amount numeric; total numeric:=0; 
 coverage numeric; snapshot date; earliest date; oldest date; carry numeric; delta numeric;
BEGIN
 IF f->>'daily_projection_revision'='v525' THEN RETURN f; END IF;
 f:=f||jsonb_build_object('daily_projection_revision','v525');
 SELECT min((x->>'event_date')::date) INTO earliest FROM jsonb_array_elements(past) x;
 -- A historical projection overlays the identified movements. Do not replace a certified bank history.
 IF earliest IS NOT NULL THEN
  SELECT min((x->>'date')::date) INTO oldest FROM jsonb_array_elements(f#>'{historical,days}') x;
  IF oldest IS NOT NULL THEN
   SELECT hist||coalesce(jsonb_agg(x||jsonb_build_object('bank_confirmed',false,'cash_state','forecast',
    'contractual_due_date',x->>'event_date','unposted_past_projection',true)),'[]') INTO hist
   FROM jsonb_array_elements(past) x WHERE (x->>'event_date')::date>=oldest
    AND EXISTS(SELECT FROM jsonb_array_elements(f#>'{historical,days}') dd WHERE dd->>'date'=x->>'event_date')
    AND NOT EXISTS(SELECT FROM jsonb_array_elements(hist) y WHERE y->>'source_ref'=x->>'source_ref'
      AND y->>'account'=x->>'account' AND y->>'event_date'=x->>'event_date');
   FOR h IN SELECT value FROM jsonb_array_elements(f#>'{historical,days}') LOOP
    dt:=(h->>'date')::date;
    IF dt>=earliest THEN
     FOREACH b IN ARRAY ARRAY['Itaú','Bradesco','C6','Consolidado'] LOOP
      SELECT sum((x->>'signed_amount')::numeric),coalesce(sum((x->>'signed_amount')::numeric)
        FILTER(WHERE x->>'event_date'<dt::text),0) INTO carry,old_cash
      FROM jsonb_array_elements(past)x WHERE x->>'event_date'<=dt::text AND (b='Consolidado' OR x->>'account'=b);
      IF carry IS NULL OR h->b IS NULL THEN CONTINUE; END IF;
      SELECT coalesce(sum(greatest((x->>'signed_amount')::numeric,0)) FILTER (WHERE b<>'Consolidado' OR NOT coalesce((x->>'internal_transfer')::boolean,false)),0),
       coalesce(sum(greatest(-(x->>'signed_amount')::numeric,0)) FILTER (WHERE b<>'Consolidado' OR NOT coalesce((x->>'internal_transfer')::boolean,false)),0),
       coalesce(sum((x->>'signed_amount')::numeric) FILTER (WHERE b='Consolidado' AND (x->>'internal_transfer')::boolean),0)
      INTO inc,outs,internal FROM jsonb_array_elements(hist)x WHERE x->>'event_date'=dt::text
        AND x->>'source'<>'economic_withholding' AND x->>'account' IN ('Itaú','Bradesco','C6') AND (b='Consolidado' OR x->>'account'=b);
      inc:=inc+greatest(internal,0); outs:=outs+greatest(-internal,0);
      bal:=CASE WHEN b='Consolidado' THEN (h#>>'{fix86_columns,saldo_final}')::numeric ELSE (h#>>ARRAY[b,'balance'])::numeric END;
      op:=CASE WHEN b='Consolidado' THEN (h#>>'{fix86_columns,saldo_anterior}')::numeric ELSE (h#>>ARRAY[b,'opening_balance'])::numeric END;
      IF coalesce((h->>'relative_balance_display')::boolean,false) OR bal IS NULL THEN bal:=NULL; op:=NULL; END IF;
      h:=jsonb_set(h,ARRAY[b,'projected_cash'],jsonb_build_object('opening',op+old_cash,'entries',inc,'exits',outs,'closing',bal+carry,
        'position_delta',bal+carry-op-old_cash-inc+outs));
     END LOOP;
    END IF;
    hdays:=array_append(hdays,h);
   END LOOP;
   f:=jsonb_set(jsonb_set(f,'{historical,events}',hist),'{historical,days}',to_jsonb(hdays));
  END IF;
 END IF;
 SELECT x,n-1 INTO d,i FROM jsonb_array_elements(f#>'{current_future,days}') WITH ORDINALITY q(x,n)
 WHERE x->>'date'=today::text;
 IF d IS NULL OR d ? 'projected_cash_applied' THEN RETURN f; END IF;
 FOREACH b IN ARRAY ARRAY['Itaú','Bradesco','C6'] LOOP
  r:=d->b;
  IF r->>'observed_balance' IS NULL OR r->>'balance' IS NULL THEN CONTINUE; END IF;
  SELECT (x->>'as_of')::timestamptz::date INTO snapshot FROM jsonb_array_elements(positions)x WHERE x->>'bank'=b;
  SELECT coalesce(sum((x->>'signed_amount')::numeric),0) INTO old_cash FROM jsonb_array_elements(past)x WHERE x->>'account'=b;
  SELECT coalesce(sum(greatest((x->>'signed_amount')::numeric,0)),0),coalesce(sum(greatest(-(x->>'signed_amount')::numeric,0)),0)
   INTO inc,outs FROM jsonb_array_elements(ev)x WHERE x->>'account'=b AND x->>'event_date'=today::text AND x->>'source'<>'economic_withholding';
  -- A booked movement can arrive before its balance. A bank balance may also
  -- lead its posting. Coverage affects cash only and never confirms a forecast.
  amount:=coalesce((after_snapshot->>b)::numeric,0);
  diff:=coalesce((r#>>'{cash_position_guard,position_delta}')::numeric,0)+coalesce((r->>'pending_position_coverage')::numeric,0);
  IF amount<>0 AND diff=0 THEN amount:=0; END IF;
  coverage:=0;
  IF diff+amount<>0 THEN
   WITH candidate AS (
      SELECT x FROM jsonb_array_elements(past)x WHERE x->>'account'=b
      UNION ALL SELECT x FROM jsonb_array_elements(ev)x WHERE x->>'account'=b AND x->>'event_date'=today::text
        AND x->>'unposted_current_projection'='true' AND x->>'estimated_carried' IS DISTINCT FROM 'true'
   )
   SELECT CASE WHEN count(*) FILTER(WHERE (x->>'signed_amount')::numeric=diff+amount)=1
      OR sum((x->>'signed_amount')::numeric)=diff+amount THEN diff+amount ELSE 0 END INTO coverage
   FROM candidate WHERE (x->>'event_date')::date<=snapshot;
  END IF;
  delta:=old_cash+amount-coverage;
  old_total:=old_total+old_cash; total:=total+delta;
  op:=(r->>'opening_balance')::numeric+old_cash;
  bal:=(r->>'balance')::numeric+delta;
  IF delta<>0 OR old_cash<>0 THEN
   r:=r||jsonb_build_object('opening_balance',op,'balance',bal,'operational_balance',bal,'balance_certified',false);
  END IF;
  IF inc<>0 OR outs<>0 OR old_cash<>0 OR amount<>0 THEN
   r:=r||jsonb_build_object('projected_cash',jsonb_build_object('opening',op,'entries',inc,'exits',outs,'closing',bal,
    'position_delta',bal-op-inc+outs,'covered_forecast',coverage,'booked_after_snapshot',amount,'carried',old_cash));
  END IF;
  d:=jsonb_set(d,ARRAY[b],r);
 END LOOP;
 c:=d->'fix86_columns';
 FOREACH k IN ARRAY ARRAY['saldo_anterior','saldo_anterior_operacional','saldo_final','saldo_final_operacional',
   'saldo_apos_d0_1','liq_d0_1','posicao_antes_rsus','saldo_apos_rsu','disponivel_total','posicao_curto_prazo',
   'saldo_apos_fgts','saldo_apos_fgts_documental','posicao_economica_total'] LOOP
  IF c->>k IS NOT NULL THEN
   offset_cash:=CASE WHEN k LIKE 'saldo_anterior%' THEN old_total ELSE total END;
   c:=jsonb_set(c,ARRAY[k],to_jsonb((c->>k)::numeric+offset_cash));
  END IF;
 END LOOP;
 op:=(c->>'saldo_anterior')::numeric; bal:=(c->>'saldo_final')::numeric;
 inc:=coalesce((c->>'entradas')::numeric,(d#>>'{cash_position_guard,previous_columns,entradas}')::numeric);
 outs:=coalesce((c->>'saidas')::numeric,(d#>>'{cash_position_guard,previous_columns,saidas}')::numeric+coalesce((d->>'estimated_outflow_carried')::numeric,0));
 IF inc IS NOT NULL AND outs IS NOT NULL AND (inc<>0 OR outs<>0 OR old_total<>0 OR total<>0) THEN
  d:=jsonb_set(d,'{Consolidado,projected_cash}',jsonb_build_object('opening',op,'entries',inc,'exits',outs,'closing',bal,
    'position_delta',bal-op-inc+outs,'carried',old_total));
 END IF;
 IF total<>0 OR old_total<>0 THEN
  d:=jsonb_set(d,'{Consolidado}',(d->'Consolidado')||jsonb_build_object('bank_balance',bal,'balance_certified',false));
 END IF;
 d:=d||jsonb_build_object('projected_cash_applied',true,'fix86_columns',c);
 RETURN jsonb_set(f,ARRAY['current_future','days',i::text],d);
END $project$;

CREATE OR REPLACE FUNCTION lts_cash_private_v505.with_due_cash(f jsonb, u uuid, today date)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO '' AS $wrap$
DECLARE pending jsonb:=f#>'{observed_bank_movements,pending_projections}'; past jsonb; legacy jsonb; pos jsonb;
BEGIN
 IF f->>'daily_projection_revision'='v525' THEN RETURN f; END IF;
 IF pending IS NULL THEN RETURN public.lts_flow_observed_position_guard_v1(f,today); END IF;
 -- Preserve itemized estimated instalments and their existing loan-coverage rules.
 WITH open_items AS (
  SELECT DISTINCT ON (x->>'account',x->>'event_date',coalesce(nullif(x->>'financial_event_id',''),x->>'source_ref')) x,
   (x->>'signed_amount')::numeric<0 AND (x->>'confidence'='confirmed_recurring_overdue'
     OR (x->>'source'='current_event' AND x->>'category' ~* 'financiamento|empréstimo|crédito pessoal')) itemized
  FROM jsonb_array_elements(pending)x
  WHERE x->>'event_date'<today::text AND x->>'account' IN ('Itaú','Bradesco','C6')
    AND nullif(x->>'source_ref','') IS NOT NULL AND (x->>'signed_amount')::numeric<>0
    AND coalesce(x->>'bank_confirmed','false')<>'true'
    AND coalesce(x->>'excluded','false')<>'true' AND coalesce(x->>'is_suppressed','false')<>'true'
 )
 SELECT coalesce(jsonb_agg(x) FILTER(WHERE itemized),'[]'),coalesce(jsonb_agg(x) FILTER(WHERE itemized IS NOT TRUE),'[]')
 INTO legacy,past FROM open_items;
 f:=jsonb_set(f,'{observed_bank_movements,pending_projections}',legacy);
 f:=public.lts_flow_observed_position_guard_v1(f,today);
 f:=lts_cash_private_v505.itemize_forecasts(f,today,u);
 f:=jsonb_set(f,'{observed_bank_movements,pending_projections}',pending);
 pos:=public.lts_open_finance_checking_positions_v1(u);
 RETURN lts_cash_private_v505.project_due_cash(f,today,pos,coalesce(f->'booked_after_snapshot','{}'),past);
END $wrap$;
REVOKE ALL ON FUNCTION lts_cash_private_v505.due_rows(jsonb,jsonb,date),
 lts_cash_private_v505.project_due_cash(jsonb,date,jsonb,jsonb,jsonb),
 lts_cash_private_v505.with_due_cash(jsonb,uuid,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION lts_cash_private_v505.due_rows(jsonb,jsonb,date),
 lts_cash_private_v505.project_due_cash(jsonb,date,jsonb,jsonb,jsonb),
 lts_cash_private_v505.with_due_cash(jsonb,uuid,date) TO service_role;

-- Both the range reader and the product cache must use the same occurrence and carry rules.
DO $upgrade$
DECLARE target regprocedure; body text;
 old_due text:=$old$ WITH due AS MATERIALIZED (
  SELECT x FROM jsonb_array_elements(pending_predictions)x WHERE x->>'event_date'=current_date::text
   AND (x->>'signed_amount')::numeric<0 AND x->>'account' IN ('Bradesco','Itaú','C6')
   AND NOT coalesce((x->>'bank_confirmed')::boolean,false)
   AND NOT coalesce((x->>'is_suppressed')::boolean,false)
 ), merged AS (
  SELECT r.item AS x FROM jsonb_array_elements(recent)r(item) WHERE NOT EXISTS(
   SELECT FROM due p WHERE p.x->>'source'=r.item->>'source' AND p.x->>'source_ref'=r.item->>'source_ref'
   AND p.x->>'event_date'=r.item->>'event_date' AND p.x->>'account'=r.item->>'account'
   AND (p.x->>'signed_amount')::numeric=(r.item->>'signed_amount')::numeric)
  UNION ALL SELECT x||jsonb_build_object('unposted_current_projection',true,'cash_state','forecast','payment_label','Previsto, aguardando débito') FROM due
 ) SELECT coalesce(jsonb_agg(x),'[]') INTO recent FROM merged;
$old$;
 new_due text:=$new$ recent:=lts_cash_private_v505.due_rows(recent,pending_predictions,current_date);
$new$;
 old_snapshot text:=$old$   AND s.occurred_at<=(x->>'as_of')::timestamptz) THEN CONTINUE; END IF;$old$;
 new_snapshot text:=$new$   ) THEN CONTINUE; END IF;
  IF EXISTS(SELECT FROM jsonb_array_elements(positions) x WHERE x->>'bank'=s.bank
    AND s.occurred_at>(x->>'as_of')::timestamptz) THEN
   f:=jsonb_set(f,'{booked_after_snapshot}',coalesce(f->'booked_after_snapshot','{}')||jsonb_build_object(s.bank,
    coalesce((f#>>ARRAY['booked_after_snapshot',s.bank])::numeric,0)+s.signed_amount));
  END IF;$new$;
 old_guard text:=$old$ f:=public.lts_flow_observed_position_guard_v1(f,current_date);
 f:=lts_cash_private_v505.itemize_forecasts(f,current_date,u);$old$;
 new_guard text:=' f:=lts_cash_private_v505.with_due_cash(f,u,current_date);';
BEGIN
 FOREACH target IN ARRAY ARRAY['public.lts_flow_cache_pre_v240(uuid,date,date)'::regprocedure,
   'public.lts_browser_flow_pre_v238(date,date)'::regprocedure] LOOP
  body:=pg_get_functiondef(target);
  IF strpos(body,new_due)>0 THEN CONTINUE; END IF;
  IF strpos(body,old_due)=0 OR strpos(body,old_snapshot)=0 THEN RAISE EXCEPTION 'Unexpected flow source %',target; END IF;
  body:=replace(replace(body,old_due,new_due),old_snapshot,new_snapshot);
  body:=replace(body,'pm.projection_ref=x->>''source_ref'')','pm.projection_ref=x->>''source_ref'' AND coalesce(x->>''bank_confirmed'',''false'')<>''true'')');
  -- Same real occurrence, including a source whose bank label differs from its forecast.
  body:=replace(body,$a$e:=matched||jsonb_build_object('open_finance_id',s.id,'bank_confirmed',true);$a$,
    $a$e:=matched||jsonb_build_object('open_finance_id',s.id,'bank_confirmed',true,'cash_state','posted','unposted_current_projection',false,'payment_label','Confirmado pelo banco');$a$);
  body:=replace(body,$a$'documented_open','documented_projected_snapshot') AND NOT$a$,
    $a$'documented_open','documented_closed','documented_projected_snapshot') AND NOT$a$);
  EXECUTE body;
 END LOOP;
 FOREACH target IN ARRAY ARRAY['public.lts_flow_cache_core_v240(uuid,date,date)'::regprocedure,
  'public.lts_browser_flow_pre_v248(date,date)'::regprocedure] LOOP
  body:=pg_get_functiondef(target);
  IF strpos(body,new_guard)>0 THEN CONTINUE; END IF;
  IF strpos(body,old_guard)=0 THEN RAISE EXCEPTION 'Unexpected cash anchor %',target; END IF;
  EXECUTE replace(body,old_guard,new_guard);
 END LOOP;
 -- An identified POSTED transaction resolves the occurrence even before the next balance.
 body:=pg_get_functiondef('public.lts_pending_projections_v233(uuid)'::regprocedure);
 body:=replace(body,$a$AND s.occurred_at<=p.observed_at
 WHERE s.bank=c.x$a$,$a$
 WHERE s.bank=c.x$a$);
 EXECUTE body;
 -- Keep existing classifications. A generic payroll label can only identify a scheduled
 -- advance with an exact value, correct account, unique posted payroll and bounded date.
 body:=pg_get_functiondef('public.lts_payroll_bank_matches_v231_engine_v243(uuid)'::regprocedure);
 IF strpos(body,'advance_candidate')=0 THEN
  IF strpos(body,$a$AND public.lts_bank_known_classification_v231(p_user_id,id)->>'category'='Salário'$a$)=0 THEN RAISE EXCEPTION 'Unexpected payroll matcher'; END IF;
  body:=replace(body,$a$AND public.lts_bank_known_classification_v231(p_user_id,id)->>'category'='Salário'$a$,
   $a$AND currency='BRL' AND EXISTS(SELECT FROM public.lts_open_finance_staging pos WHERE pos.user_id=p_user_id
      AND pos.resource_type='balance' AND pos.provider_deleted_at IS NULL AND pos.currency='BRL'
      AND pos.provider_account_ref=lts_bank_posted_rows_v231.provider_account_ref
      AND pos.institution_code=lts_bank_posted_rows_v231.institution_code AND pos.normalized_payload->>'account_type'='CHECKING_ACCOUNT')$a$);
  body:=replace(body,$a$WHERE eb.usuario_id=p_user_id AND eb.dados->>'efeito'='entrada'$a$,
   $a$WHERE eb.usuario_id=p_user_id AND eb.dados->>'efeito'='entrada'
    AND CASE WHEN public.lts_v178_norm(eb.dados->>'desc')='adiantamento quinzenal' THEN
        -- advance_candidate: do not consume an independent thirteenth salary.
        s.signed_amount=(eb.dados->>'valor')::numeric
        AND coalesce(public.lts_bank_known_classification_v231(p_user_id,s.id)->>'category','Salário')='Salário'
        AND NOT EXISTS(SELECT FROM public.evento_base other_pay WHERE other_pay.usuario_id=p_user_id
          AND other_pay.dados->>'conta'=eb.dados->>'conta' AND other_pay.dados->>'dia'=s.posting_date::text
          AND other_pay.dados->>'desc' LIKE '%13%' AND (other_pay.dados->>'valor')::numeric=s.signed_amount)
      ELSE public.lts_bank_known_classification_v231(p_user_id,s.id)->>'category'='Salário' END$a$);
  EXECUTE body;
 END IF;
END
$upgrade$;

-- One live decision per unresolved bank occurrence. The authenticated review
-- queue and Updates use the same calculation, without writing to the ledger.
CREATE OR REPLACE FUNCTION lts_cash_private_v505.projection_decisions(
  p_occurrences jsonb, p_positions jsonb, p_at timestamptz
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path TO ''
SET "TimeZone" TO 'America/Sao_Paulo'
AS $decision$
WITH eligible AS (
  SELECT x, seq, x->>'account' bank, (x->>'event_date')::date due,
         coalesce(nullif(x->>'financial_event_id',''),x->>'source_ref') ref,
         coalesce(x->>'bank_confirmed','false')='true'
            OR coalesce(x->>'is_suppressed','false')='true'
            OR coalesce(x->>'excluded','false')='true' AS closed
  FROM jsonb_array_elements(p_occurrences) WITH ORDINALITY AS q(x,seq)
  WHERE nullif(trim(x->>'source_ref'),'') IS NOT NULL
    AND nullif(trim(x->>'account'),'') IS NOT NULL
    AND CASE WHEN x->>'event_date' ~ '^\d{4}-\d{2}-\d{2}$'
                  AND pg_input_is_valid(x->>'event_date','date')
             THEN (x->>'event_date')::date < p_at::date ELSE false END
), ranked AS (
  SELECT *, bool_or(closed) OVER (PARTITION BY ref,due,bank) AS resolved
  FROM eligible
), occurrences AS (
  SELECT DISTINCT ON (ref,due,bank) x, bank, due,
    md5(jsonb_build_array(ref,due,bank)::text) AS occurrence_key,
    (x->>'signed_amount')::numeric AS amount
  FROM ranked
  WHERE NOT resolved
    AND CASE WHEN x->>'signed_amount' ~ '^-?\d+(\.\d+)?$'
             THEN (x->>'signed_amount')::numeric <> 0 ELSE false END
  ORDER BY ref,due,bank,seq
), positions AS (
  SELECT pos->>'bank' bank,
    CASE WHEN pg_input_is_valid(pos->>'as_of','timestamptz')
         THEN (pos->>'as_of')::timestamptz END observed
  FROM jsonb_array_elements(p_positions) pos
), decisions AS (
  SELECT o.*,
    NOT EXISTS (
      SELECT 1 FROM positions p WHERE p.bank=o.bank
      HAVING count(*)=1 AND max(observed)::date=p_at::date AND max(observed)<=p_at
    ) AS delayed,
    CASE WHEN amount>0 THEN 'Esse crédito ainda vai entrar, mudou de data ou precisa ser reclassificado?'
         ELSE 'Esse débito ainda vai ocorrer, mudou de data ou precisa ser reclassificado?' END AS question
  FROM occurrences o
)
SELECT coalesce(jsonb_agg(jsonb_build_object(
  'id','pending_projection_'||occurrence_key,'occurrence_key',occurrence_key,
  'type','projection_payment_review','status','needs_confirmation','priority',1,
  'destination','Atualizações','account',bank,'event_date',due,
  'amount',amount,'signed_amount',amount,'source',x->'source','source_ref',x->'source_ref',
  'confidence',x->'confidence','category',x->'category','description',x->'description',
  'title','Confirmar previsão · '||coalesce(x->>'description',CASE WHEN amount>0 THEN 'Crédito' ELSE 'Débito' END),
  'bank_sync_delayed',delayed,'question',question,
  'detail', CASE WHEN delayed THEN 'A atualização do banco está pendente. Ainda falta confirmação. '
                 WHEN x->>'match_status'='ambiguous' THEN 'Há mais de um lançamento possível no banco. '
                 ELSE 'Ainda falta confirmação do banco. ' END || question
) ORDER BY due,bank,occurrence_key),'[]'::jsonb) FROM decisions
$decision$;
REVOKE ALL ON FUNCTION lts_cash_private_v505.projection_decisions(jsonb,jsonb,timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION lts_cash_private_v505.projection_decisions(jsonb,jsonb,timestamptz) TO service_role;

-- Keep the reviewed card filters, unrelated updates, counters and access
-- checks intact. Reuse the pending array already read by the review RPC.
DO $migration$
DECLARE
  reader text := pg_get_functiondef('public.lts_updates_current_sources_v240(uuid)'::regprocedure);
  queue text := pg_get_functiondef('public.lts_browser_expense_review_queue_v229(date,date,integer,integer,text)'::regprocedure);
  old_pending text := $old$pending AS (
    select distinct on (coalesce(nullif(x->>'financial_event_id',''),x->>'source_ref'),x->>'event_date',x->>'account') x
    from jsonb_array_elements(public.lts_pending_projections_v233(p_user_id)) with ordinality as q(x,seq)
    where nullif(x->>'source_ref','') is not null and nullif(x->>'account','') is not null
      and x->>'event_date' ~ '^\d{4}-\d{2}-\d{2}$' and x->>'signed_amount' is not null
      and coalesce(x->>'bank_confirmed','false')<>'true'
      and coalesce(x->>'is_suppressed','false')<>'true' and coalesce(x->>'excluded','false')<>'true'
      and (x->'requires_user_decision'='true'::jsonb or x->>'match_status'='ambiguous' or (
        (x->>'confidence' in ('documented_scheduled','documented_expected','documented_open') or x->>'source'='card_invoice')
        and x->>'event_date'<to_char(current_date,'YYYY-MM-DD')
        and (select count(*)=1 and bool_and(to_char((pos->>'as_of')::timestamptz at time zone 'America/Sao_Paulo','YYYY-MM-DD')>x->>'event_date'
                  and (pos->>'as_of')::timestamptz<=current_timestamp)
             from positions,lateral jsonb_array_elements(positions.j) pos where pos->>'bank'=x->>'account')
      ))
    order by coalesce(nullif(x->>'financial_event_id',''),x->>'source_ref'),x->>'event_date',x->>'account',seq
  ),$old$;
  old_item text := $old$items AS (select x from current_card_detail union all select jsonb_build_object(
 'id','pending_projection_'||coalesce(x->>'source_ref',x->>'id'),'type','projection_payment_review',
 'title','Confirmar previsão · '||coalesce(x->>'description','Pagamento'),
 'account',x->'account','detail',
    (case when x->>'match_status'='ambiguous' then 'Há mais de um lançamento possível no banco. '
          else 'O banco ainda não confirmou esta movimentação. ' end) ||
    (case when (x->>'signed_amount')::numeric>0 then 'Confirme se recebeu o valor.' else 'Confirme se fez o pagamento.' end),
 'status','needs_confirmation','priority',1,'destination','Atualizações',
 'source_ref',x->'source_ref','category',x->'category','amount',x->'signed_amount','event_date',x->'event_date') from pending),$old$;
  new_pending text := $new$pending AS (
    SELECT x FROM positions, LATERAL jsonb_array_elements(
      lts_cash_private_v505.projection_decisions(
        public.lts_pending_projections_v233(p_user_id),positions.j,current_timestamp)) x
  ),$new$;
  new_item text := $new$items AS (select x from current_card_detail union all select x from pending),$new$;
  old_return text := '  return v_result;';
  new_return text := $new$  DECLARE
    bank_dates jsonb;
  BEGIN
    -- An unavailable checking position must not block the other queues.
    BEGIN
      bank_dates := public.lts_open_finance_checking_positions_v1(v_uid);
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM NOT IN ('checking account positions incomplete, ambiguous or invalid',
                         'normalized checking balance differs from bank source') THEN RAISE; END IF;
      bank_dates := '[]'::jsonb;
    END;
    return v_result || jsonb_build_object('projection_decisions',
      lts_cash_private_v505.projection_decisions(
        v_result->'pending_projections',bank_dates,current_timestamp));
  END;$new$;
BEGIN
  IF strpos(reader,new_pending)=0 OR strpos(reader,new_item)=0 THEN
    IF length(reader)-length(replace(reader,old_pending,''))<>length(old_pending)
       OR length(reader)-length(replace(reader,old_item,''))<>length(old_item) THEN
      RAISE EXCEPTION 'Unrecognized projection review routing';
    END IF;
    EXECUTE replace(replace(reader,old_pending,new_pending),old_item,new_item);
  END IF;
  IF strpos(queue,new_return)=0 THEN
    IF length(queue)-length(replace(queue,old_return,''))<>length(old_return)
       OR strpos(queue,'''pending_projections'',public.lts_pending_projections_v233(v_uid)')=0
       OR strpos(queue,'public.lts_browser_assert_user_v1()')=0 THEN
      RAISE EXCEPTION 'Unrecognized review queue';
    END IF;
    EXECUTE replace(queue,old_return,new_return);
  END IF;
END
$migration$;

-- Reuse the same live decision. Only its immutable key is queued for private notification.
-- A row in 'ready' records selection for an alert, never proof of provider delivery.
CREATE OR REPLACE FUNCTION lts_cash_private_v505.queue_daily_reviews(owner_id uuid)
 RETURNS SETOF jsonb LANGUAGE sql VOLATILE SECURITY INVOKER
 SET search_path TO '' SET "TimeZone" TO 'America/Sao_Paulo' AS $queue$
 WITH decisions AS MATERIALIZED (
   SELECT x,'daily-review:'||(x->>'occurrence_key') fingerprint
   FROM jsonb_array_elements(lts_cash_private_v505.projection_decisions(
    public.lts_pending_projections_v233(owner_id),
    (SELECT coalesce(jsonb_agg(jsonb_build_object('bank',CASE institution_code
          WHEN '341' THEN 'Itaú' WHEN '237' THEN 'Bradesco' WHEN '336' THEN 'C6' END,
          'as_of',normalized_payload->>'as_of')),'[]'::jsonb)
     FROM public.lts_open_finance_staging WHERE user_id=owner_id AND resource_type='balance' AND currency='BRL'
      AND provider_deleted_at IS NULL AND normalized_payload->>'account_type'='CHECKING_ACCOUNT'),
    current_timestamp)) x
 ), claimed AS (
   INSERT INTO public.lts_notification_outbox(user_id,alert_fingerprint,channel,state,authorized,payload)
    SELECT owner_id,fingerprint,'in_app','ready',true,jsonb_build_object('occurrence_key',x->>'occurrence_key')
    FROM decisions d WHERE NOT EXISTS (SELECT FROM public.lts_notification_outbox q
     WHERE q.user_id=owner_id AND q.channel='in_app' AND q.alert_fingerprint=d.fingerprint)
    ON CONFLICT (user_id,alert_fingerprint,channel) DO NOTHING RETURNING alert_fingerprint
 )
 SELECT x FROM decisions JOIN claimed ON alert_fingerprint=fingerprint ORDER BY x->>'event_date',x->>'account'
$queue$;
REVOKE ALL ON FUNCTION lts_cash_private_v505.queue_daily_reviews(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION lts_cash_private_v505.queue_daily_reviews(uuid) TO service_role;

-- Change the read revision once. Prior cached data must not win after deployment.
DO $revision$
DECLARE f text:=pg_get_functiondef('public.lts_dashboard_source_key_v240(uuid)'::regprocedure);
BEGIN
 IF strpos(f,'due-cash-v525')=0 THEN
  IF strpos(f,'canonical-cache-v250-receipt-age-boundary')=0 THEN RAISE EXCEPTION 'Unknown projection cache revision'; END IF;
  EXECUTE replace(f,'canonical-cache-v250-receipt-age-boundary','canonical-cache-v250-receipt-age-boundary-due-cash-v525');
  UPDATE public.lts_read_cache_epoch_v242 SET epoch=epoch+1 WHERE singleton;
 END IF;
END $revision$;
