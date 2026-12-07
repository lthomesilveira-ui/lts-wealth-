-- Match the local cash confirmation to the issuer's payment on the same bill.
-- A weekend due date can be displayed as the following Monday by the cash calendar.
create or replace function lts_projection_private_v412.confirmed_invoice_cash(
    owner_id uuid, from_day date, through_day date
) returns table (family text, series_key text, cash_day date, cash_amount numeric,
                 bill_id uuid, last4 text)
language sql stable set search_path = '' as $fn$
with candidates as (
    select ci.id local_id, i.id bill_id, fc.event_date cash_day,
           abs(fc.signed_amount) cash_amount, i.normalized_payload->>'last4' last4,
           public.lts_card_family_v226(ci.card_name,fc.account) family,
           public.lts_forecast_series_key_v1(ci.card_name) series_key
    from public.lts_fact_confirmation fc
    join public.card_invoices ci on ci.user_id=fc.user_id
     and fc.source_ref=ci.card_name||'|'||to_char(ci.reference_month,'YYYY-MM')
     and fc.signed_amount=-abs(ci.amount) and ci.due_date=fc.event_date
    join public.lts_open_finance_staging i on i.user_id=ci.user_id
     and i.resource_type='invoice' and i.provider_deleted_at is null and i.currency='BRL'
     and i.signed_amount=abs(ci.amount)
     and public.lts_card_family_v226(i.normalized_payload->>'card_name',i.institution_name)
         =public.lts_card_family_v226(ci.card_name,fc.account)
     and i.normalized_payload->>'due_date'=i.posting_date::text
     and i.posting_date between ci.due_date-2 and ci.due_date
     and ci.due_date=i.posting_date + case extract(isodow from i.posting_date)
         when 6 then 2 when 7 then 1 else 0 end
    cross join lateral jsonb_array_elements(case when jsonb_typeof(i.normalized_payload->'payments')='array'
        then i.normalized_payload->'payments' else '[]'::jsonb end) p
    where fc.user_id=owner_id and fc.event_date between from_day and least(through_day,current_date)
      and fc.signed_amount<0 and p->>'currencyCode'='BRL'
      and p->'amount'=to_jsonb(i.signed_amount)
      and left(p->>'paymentDate',10)=fc.event_date::text
      and nullif(p->>'id','') is not null
      and (p->>'valueType'='FULL_PAYMENT' or (
           p->>'valueType'='OTHER_PAYMENT' and fc.confirmation_source='bank_and_issuer_posted'
           and exists (
             select 1 from public.lts_access_audit a
             join public.lts_open_finance_staging debit on debit.user_id=a.user_id
               and debit.id::text=a.meta->>'bank_source' and debit.resource_type='transaction'
               and debit.provider_deleted_at is null and debit.institution_code=i.institution_code
               and debit.normalized_payload->>'item_id'=i.normalized_payload->>'item_id'
               and debit.normalized_payload->>'status'='POSTED' and debit.currency=i.currency
               and debit.posting_date=fc.event_date and debit.signed_amount=fc.signed_amount
             join public.lts_open_finance_staging receipt on receipt.user_id=a.user_id
               and receipt.id::text=a.meta->>'issuer_payment' and receipt.resource_type='card_transaction'
               and receipt.provider_deleted_at is null and receipt.provider_account_ref=i.provider_account_ref
               and receipt.normalized_payload->>'item_id'=i.normalized_payload->>'item_id'
               and receipt.normalized_payload->>'status'='POSTED' and receipt.currency=i.currency
               and receipt.posting_date=fc.event_date and receipt.signed_amount=-fc.signed_amount
             where a.user_id=owner_id and a.action='card_payment_bank_and_issuer_confirmed'
               and a.meta->>'invoice'=ci.id::text and a.meta->>'invoice_source'=i.id::text)))
), counted as (
    select c.*,count(*) over(partition by local_id) local_matches,
           count(*) over(partition by bill_id) issuer_matches from candidates c
)
select family,series_key,cash_day,cash_amount,bill_id,last4 from counted
where local_matches=1 and issuer_matches=1
$fn$;
revoke all on function lts_projection_private_v412.confirmed_invoice_cash(uuid,date,date) from public,anon,authenticated;

do $install$
declare
 sig regprocedure; src text; marker text; updated text; oldfilter text; newfilter text;
begin
 sig:='public.lts_card_cycles_presentation_v355(uuid)'::regprocedure;
 src:=pg_get_functiondef(sig);
 marker:=' RETURN public.lts_card_documentary_payment_presentation_v272';
 if position('confirmed_invoice_cash(' in src)=0 then
   updated:=replace(src,marker,$body$
 WITH paid AS MATERIALIZED (
   SELECT * FROM lts_projection_private_v412.confirmed_invoice_cash(u,current_date-90,current_date)
 )
 SELECT coalesce(jsonb_agg(card||jsonb_build_object('cycles',cycles.items) order by card_ordinal),'[]')
 INTO cards FROM jsonb_array_elements(cards) WITH ORDINALITY AS c(card,card_ordinal)
 CROSS JOIN LATERAL (
   SELECT coalesce(jsonb_agg(CASE WHEN proof.matches=1 THEN
       cycle||jsonb_build_object('settlement_confirmed',true,'official_invoice_received',true,
           'invoice_source_id',proof.bill_id,'payment_status','paid')
       ELSE cycle END ORDER BY cycle_ordinal),'[]') items
   FROM jsonb_array_elements(card->'cycles') WITH ORDINALITY AS sc(cycle,cycle_ordinal)
   CROSS JOIN LATERAL (SELECT count(*) matches,min(p.bill_id::text) bill_id FROM paid p
      WHERE p.family=card->>'family' AND p.last4=card->>'last4' AND cycle->>'due_date'=p.cash_day::text
        AND cycle->'amount'=to_jsonb(p.cash_amount)) proof
 ) cycles;
$body$||marker);
   if src=updated then raise exception 'Missing card reader anchor'; end if;
   execute updated;
 end if;
end;$install$;

do $budget$
declare sig regprocedure; src text; marker text; updated text; oldfilter text; newfilter text;
begin
 sig:='lts_projection_private_v412.card_budget_exempt_periods_v1(uuid,date,date)'::regprocedure;
 src:=pg_get_functiondef(sig);
 if position('owner_removed_generic_card_provision' in src)=0 then
   oldfilter:='coalesce(r->>''active'',''true'')=''true'' AND r->>''ends_on'' IS NOT NULL';
   newfilter:='((coalesce(r->>''active'',''true'')=''true'' AND r->>''ends_on'' IS NOT NULL)
      OR (r->>''active''=''false'' AND r->>''disabled_reason''=''owner_removed_generic_card_provision''
      AND nullif(r->>''decision_ref'','''') IS NOT NULL AND pg_catalog.pg_input_is_valid(r->>''disabled_on'',''date'')
      AND (r->>''disabled_on'')::date<=p_as_of))';
   updated:=replace(src,oldfilter,newfilter);
   if (length(src)-length(replace(src,oldfilter,'')))/length(oldfilter)<>2 then raise exception 'Missing rule filters';end if;
   marker:='g::date>(r.r->>''ends_on'')::date';
   if position(marker in updated)=0 then raise exception 'Missing cutoff';end if;
   updated:=replace(updated,marker,'g::date>CASE WHEN r.r->>''active''=''false'' THEN greatest((r.r->>''disabled_on'')::date,p_as_of) ELSE (r.r->>''ends_on'')::date END');
   marker:='AND b.dados->>''efeito''=''saida''';
   if position(marker in updated)=0 then raise exception 'Missing legacy obligations';end if;
   updated:=replace(updated,marker,marker||$where$
   WHERE NOT (coalesce(r.r->>'active','true')='false' AND EXISTS (
     SELECT 1 FROM public.lts_projection_replacement_rule x
     WHERE x.user_id=p_user_id AND x.active AND x.action='suppress_legacy'
       AND x.source_table='evento_base' AND x.replacement_source='owner_confirmation'
       AND x.date_from=x.date_to AND x.date_from::text=b.dados->>'dia'
       AND x.account_exact=b.dados->>'conta' AND x.description_exact=b.dados->>'desc'
       AND x.evidence->>'kind'='owner_authorized_forecast_policy'
       AND x.evidence->>'source_ref'='evento_base:'||b.idx::text
       AND x.evidence->'original'=b.dados AND x.evidence->'existing_installments_preserved'='true'::jsonb))
$where$);
   execute updated;
 end if;
end;$budget$;

do $coverage$
declare sig regprocedure; src text; marker text; updated text;
begin
 sig:='public.lts_recurring_future_gap_audit_v6(uuid,date,date)'::regprocedure;
 src:=pg_get_functiondef(sig);
 if position('confirmed_invoice_cash(' in src)=0 then
   marker:='(SELECT count(*) FROM history h WHERE h.series_key=p.series_key AND h.direction=p.direction AND h.event_date BETWEEN p.period_start AND least(p.period_end,p.as_of))::int actual_count';
   updated:=replace(src,marker,'greatest((SELECT count(*) FROM history h WHERE h.series_key=p.series_key AND h.direction=p.direction AND h.event_date BETWEEN p.period_start AND least(p.period_end,p.as_of)), (SELECT count(*) FROM confirmed_card_cash cc WHERE p.direction=''expense'' AND cc.series_key=p.series_key AND cc.cash_day BETWEEN p.period_start AND least(p.period_end,p.as_of)))::int actual_count');
   if src=updated then raise exception 'Missing actual coverage';end if;
   marker:='), coverage AS MATERIALIZED (';
   if position(marker in updated)=0 then raise exception 'Missing coverage';end if;
   updated:=replace(updated,marker,'), confirmed_card_cash AS MATERIALIZED (SELECT cc.* FROM params par CROSS JOIN LATERAL lts_projection_private_v412.confirmed_invoice_cash(p_user_id,date_trunc(''month'',par.as_of)::date,par.as_of) cc '||marker);
   execute updated;
 end if;
end;$coverage$;
