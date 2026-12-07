DO $test$
DECLARE dt date:='2026-05-04'; u uuid:=gen_random_uuid(); account_id uuid:=gen_random_uuid();
 previous_inst uuid:=gen_random_uuid(); current_inst uuid:=gen_random_uuid(); receipt uuid:=gen_random_uuid();
 p jsonb:='{"account":"Bradesco","source":"current_event","source_ref":"installment-4","event_date":"2026-05-02","signed_amount":-25}';
 bank jsonb:='{"overdue_reserved":-25,"opening_balance":125,"balance":115,"cash_exits":10,"cash_position_guard":{"position_delta":-25}}';
 day jsonb; f jsonb; result jsonb; alt jsonb; alt_day jsonb; e jsonb; flag text;
BEGIN
 day:=jsonb_build_object('date',dt,'overdue_reserved',-25,'Bradesco',bank,'Consolidado','{}'::jsonb,'fix86_columns','{"saldo_anterior":125,"saldo_final":115,"saidas":10}'::jsonb,'summary','{"events":1,"exits":10,"net":-10}'::jsonb);
 f:=jsonb_build_object('current_future',jsonb_build_object('days',jsonb_build_array(day),'events','[]'::jsonb),'observed_bank_movements',jsonb_build_object('pending_projections',jsonb_build_array(p)));
 result:=lts_cash_private_v505.itemize_forecasts(f,dt,u);
 ASSERT result#>>'{current_future,days,0,fix86_columns,saidas}'='35','estimated outflow must add to existing exits';
 ASSERT result#>>'{current_future,days,0,fix86_columns,saldo_anterior}'='150','opening balance must contain no hidden debit';
 ASSERT result#>>'{current_future,days,0,fix86_columns,saldo_final}'='115','estimate reserved exactly once';
 ASSERT result#>>'{current_future,events,0,contractual_due_date}'='2026-05-02','original due preserved';
 ASSERT result#>>'{current_future,events,0,bank_confirmed}'='false','estimate must remain unconfirmed';
 ASSERT result=lts_cash_private_v505.itemize_forecasts(result,dt,u),'repeatable calculation';
 alt:=jsonb_set(f,'{current_future,days,0,date}',to_jsonb(dt+1));
 ASSERT lts_cash_private_v505.itemize_forecasts(alt,dt+1,u)#>>'{current_future,events,0,event_date}'=(dt+1)::text,'unresolved estimate carries into tomorrow';
 alt:=jsonb_set(f,'{observed_bank_movements,pending_projections}',jsonb_build_array(p,p));
 ASSERT jsonb_array_length(lts_cash_private_v505.itemize_forecasts(alt,dt,u)#>'{current_future,events}')=1,'duplicate source row';
 FOREACH flag IN ARRAY ARRAY['bank_confirmed','excluded','is_suppressed'] LOOP
  alt:=jsonb_set(f,'{observed_bank_movements,pending_projections}',jsonb_build_array(p||jsonb_build_object(flag,true)));
  ASSERT lts_cash_private_v505.itemize_forecasts(alt,dt,u)=alt,'ineligible estimate';
 END LOOP;
 FOREACH e IN ARRAY ARRAY[p||jsonb_build_object('event_date',dt,'bank_confirmed',true),p||jsonb_build_object('event_date',dt+2)] LOOP
  alt:=jsonb_set(f,'{current_future,events}',jsonb_build_array(e));
  ASSERT lts_cash_private_v505.itemize_forecasts(alt,dt,u)=alt,'confirmed or rescheduled obligation must not duplicate';
 END LOOP;
 INSERT INTO public.accounts VALUES(account_id,u,'Bradesco');
 INSERT INTO public.financial_events VALUES(previous_inst,u,account_id,'installment-3','{"contract_ref":"test","installments_total":"8","installment_number":"3"}','expense','paid',false,false,-25),
  (current_inst,u,account_id,'installment-4','{"contract_ref":"test","installments_total":"8","installment_number":"4","account_assignment_status":"user_confirmed"}','expense','scheduled',false,false,-25);
 INSERT INTO public.test_contract_receipts VALUES(previous_inst,receipt);
 INSERT INTO public.lts_open_finance_staging VALUES
 (receipt,u,'Bradesco','test','transaction','BRL','{"provider_account_id":"checking"}',NULL,-25,dt-30,dt-30,'CONTRATO - 3'),
 (gen_random_uuid(),u,'Bradesco','test','transaction','BRL','{"provider_account_id":"checking","account_type":"CHECKING_ACCOUNT","status":"PENDING","operation_type":"OPERACAO_CREDITO"}',NULL,-25,dt,dt,'CONTRATO - 4'),
 (gen_random_uuid(),u,'Bradesco','test','balance','BRL',jsonb_build_object('provider_account_id','checking','as_of',dt+1),NULL,NULL,dt,dt,NULL);
 alt_day:=lts_cash_private_v505.itemize_forecasts(f,dt,u)#>'{current_future,days,0}';
 ASSERT alt_day->>'pending_position_coverage'='25' AND alt_day#>>'{fix86_columns,saldo_final}'='140','matching posted position change should cancel the duplicate reserve only';
 alt:=jsonb_set(f,'{current_future,days,0,Bradesco,cash_position_guard,position_delta}','-26');
 ASSERT lts_cash_private_v505.itemize_forecasts(alt,dt,u)#>>'{current_future,days,0,pending_position_coverage}'='0','independent bank position must agree exactly';
 INSERT INTO public.lts_open_finance_staging SELECT gen_random_uuid(),user_id,institution_name,institution_code,resource_type,currency,normalized_payload,provider_deleted_at,signed_amount,posting_date,occurred_at,description_raw FROM public.lts_open_finance_staging WHERE normalized_payload->>'status'='PENDING';
 ASSERT lts_cash_private_v505.itemize_forecasts(f,dt,u)#>>'{current_future,days,0,pending_position_coverage}'='0','ambiguous bank evidence cannot identify a paid or covered installment';
END $test$;
