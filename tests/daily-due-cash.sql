-- Run after loading the pure projection functions. No owner data, no ledger writes.
DO $test$
DECLARE
 plan jsonb:='{"account":"Itaú","source":"legacy_fix86","source_ref":"test-advance","event_date":"2026-12-15","signed_amount":50.05}';
 bill jsonb:='{"account":"Itaú","source":"current_event","source_ref":"test-bill","event_date":"2026-12-15","signed_amount":-12.25}';
 other jsonb:='{"account":"Itaú","source":"legacy_fix86","source_ref":"test-bonus","event_date":"2026-12-18","signed_amount":13.25}';
 due date:='2026-12-15'; today date; observed numeric; change numeric; covered numeric; posted boolean; overdue boolean;
 events jsonb; pos jsonb; pending jsonb; opening numeric; d jsonb; h jsonb; flow jsonb; result jsonb; r jsonb; notices jsonb;
 b text; extra numeric; v record; item jsonb; t numeric; a numeric; i integer; scenario text;
BEGIN
 FOR item IN SELECT value FROM jsonb_array_elements(jsonb_build_array(plan,bill)) LOOP
  a:=(item->>'signed_amount')::numeric;
  FOR scenario IN SELECT unnest(ARRAY['due','posted','next','delayed','balance_first','posting_first']) LOOP
   posted:=scenario IN ('posted','posting_first'); overdue:=scenario IN ('next','delayed');
   today:=due+overdue::int;
   pos:=jsonb_build_array(jsonb_build_object('bank','Itaú','as_of',CASE WHEN scenario='delayed' THEN due ELSE today END));
   observed:=300+CASE WHEN scenario IN ('posted','balance_first') THEN a ELSE 0 END;
   pending:=CASE WHEN posted THEN '[]'::jsonb ELSE jsonb_build_array(item,item) END;
   events:=lts_cash_private_v505.due_rows(CASE WHEN posted THEN jsonb_build_array(item||'{"bank_confirmed":true}') ELSE '[]' END,pending,today);
   IF jsonb_array_length(events)<>(CASE WHEN overdue THEN 0 ELSE 1 END) OR
    (NOT overdue AND (events#>>'{0,bank_confirmed}')::boolean IS DISTINCT FROM posted)
    THEN RAISE EXCEPTION 'event mismatch %',scenario; END IF;
   notices:=lts_cash_private_v505.projection_decisions(pending,pos,(today+time '13:00') AT TIME ZONE 'America/Sao_Paulo');
   IF jsonb_array_length(notices)<>overdue::int OR (overdue AND (notices#>>'{0,bank_sync_delayed}')::boolean IS DISTINCT FROM (scenario='delayed'))
     THEN RAISE EXCEPTION 'decision mismatch %',scenario; END IF;
   IF a>0 AND overdue AND notices#>>'{0,question}' IS DISTINCT FROM 'Esse crédito ainda vai entrar, mudou de data ou precisa ser reclassificado?' THEN RAISE EXCEPTION 'wrong question'; END IF;
   change:=CASE WHEN overdue THEN 0 ELSE a END;
   covered:=CASE WHEN scenario='balance_first' THEN a WHEN scenario='posting_first' THEN -a ELSE 0 END;
   opening:=300;
   d:=jsonb_build_object('date',today,'Itaú',jsonb_build_object('observed_balance',observed,'opening_balance',opening,'balance',opening+change+covered,
     'cash_position_guard',jsonb_build_object('position_delta',covered)),
     'Consolidado',jsonb_build_object('bank_balance',opening+change+covered+100),
     'fix86_columns',jsonb_build_object('saldo_anterior',opening+100,'entradas',greatest(change,0),'saidas',greatest(-change,0),'saldo_final',opening+change+covered+100));
   h:='{"date":"2026-12-15","Itaú":{"opening_balance":300,"balance":300},"Consolidado":{"bank_balance":400},"fix86_columns":{"saldo_anterior":400,"saldo_final":400}}';
   flow:=jsonb_build_object('current_future',jsonb_build_object('days',jsonb_build_array(d),'events',events||jsonb_build_array(other)),
    'historical',jsonb_build_object('days',CASE WHEN overdue THEN jsonb_build_array(h) ELSE '[]' END,'events','[]'::jsonb));
   result:=lts_cash_private_v505.project_due_cash(flow,today,pos,
    CASE WHEN scenario='posting_first' THEN jsonb_build_object('Itaú',a) ELSE '{}' END,
    CASE WHEN overdue THEN jsonb_build_array(item) ELSE '[]' END);
   IF (result#>>'{current_future,days,0,Itaú,observed_balance}')::numeric IS DISTINCT FROM observed OR
      result#>'{current_future,events,-1}' IS DISTINCT FROM other THEN RAISE EXCEPTION 'changed posted cash or bonus %',scenario; END IF;
   FOREACH b IN ARRAY ARRAY['Itaú','Consolidado'] LOOP
    extra:=CASE WHEN b='Consolidado' THEN 100 ELSE 0 END;
    r:=result#>ARRAY['current_future','days','0',b,'projected_cash'];
    IF (r->>'closing')::numeric IS DISTINCT FROM 300+extra+a OR (r->>'opening')::numeric IS DISTINCT FROM 300+extra+a-change OR
       (r->>'entries')::numeric IS DISTINCT FROM greatest(change,0) OR (r->>'exits')::numeric IS DISTINCT FROM greatest(-change,0)
      THEN RAISE EXCEPTION 'cash mismatch %, %, %',scenario,b,r; END IF;
    IF overdue AND ((result#>>ARRAY['historical','days','0',b,'projected_cash','closing'])::numeric IS DISTINCT FROM 300+extra+a
      OR result#>>'{historical,events,0,event_date}' IS DISTINCT FROM due::text) THEN RAISE EXCEPTION 'contractual day %',b; END IF;
   END LOOP;
  END LOOP;
 END LOOP;
END
$test$;
