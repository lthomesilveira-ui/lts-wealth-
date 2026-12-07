-- Eliminate a settlement from spending only while its individually identified
-- components still net to the paid amount. The checking-account entry remains in cash flow.
create or replace function lts_projection_private_v412.itemized_invoice_settlements(
    owner_id uuid, start_day date, end_day date
) returns table(bank_id uuid, cash_day date, amount numeric)
language sql stable set search_path='' as $function$
with reviewed as materialized (
    select s.id bank_id,s.posting_date cash_day,-s.signed_amount amount,
           a.meta->'components' components,(a.meta->>'items_on')::date items_on
    from public.lts_access_audit a
    join public.lts_open_finance_staging s on s.user_id=a.user_id
     and s.id::text=a.meta->>'bank_source' and s.resource_type='transaction'
     and s.provider_deleted_at is null and s.normalized_payload->>'status'='POSTED'
     and s.currency='BRL' and s.signed_amount<0 and s.posting_date between start_day and end_day
    join lts_projection_private_v412.confirmed_invoice_cash(owner_id,start_day,end_day) p
      on p.bill_id::text=a.meta->>'invoice_source' and p.cash_day=s.posting_date
     and p.cash_amount=-s.signed_amount
    where a.user_id=owner_id and a.action='reviewed_invoice_expense_components_v1'
      and jsonb_typeof(a.meta->'components')='array'
      and pg_catalog.pg_input_is_valid(a.meta->>'items_on','date')
      and exists(select 1 from public.lts_access_audit link where link.user_id=a.user_id
          and link.action='card_payment_bank_and_issuer_confirmed'
          and link.meta->>'bank_source'=s.id::text and link.meta->>'invoice_source'=p.bill_id::text)
), proven as (
    select rev.bank_id,rev.cash_day,rev.amount
    from reviewed rev
    cross join lateral (
      select count(*) n,count(distinct item->>'source_ref') distinct_ids,
             count(r.source_ref) found,sum(r.amount) total,
             bool_and(r.source_table=item->>'source_table' and to_jsonb(r.amount)=item->'amount'
                      and r.event_date=rev.items_on and r.coverage_mode in
                       ('card_observed_documented','card_observed_pending','card_observed_posted')) valid
      from jsonb_array_elements(rev.components) item
      left join public.lts_expense_rows_pre_categories_v290(owner_id,rev.items_on,rev.items_on) r
        on r.source_ref=item->>'source_ref'
    ) proof
    where proof.n>0 and proof.n=jsonb_array_length(rev.components) and proof.found=proof.n
      and proof.distinct_ids=proof.n and proof.total=rev.amount and proof.valid
)
select bank_id,cash_day,amount from proven
group by bank_id,cash_day,amount having count(*)=1
$function$;
revoke all on function lts_projection_private_v412.itemized_invoice_settlements(uuid,date,date) from public,anon,authenticated;

do $install$
declare src text; marker text; patched text;
begin
 src:=pg_get_functiondef('public.lts_v229_expense_rows(uuid,date,date)'::regprocedure);
 if position('itemized_invoice_settlements(' in src)>0 then return;end if;
 marker:='), numbered_payments AS MATERIALIZED (';
 patched:=replace(src,marker,'), itemized_payments AS MATERIALIZED (
   SELECT * FROM lts_projection_private_v412.itemized_invoice_settlements(p_user_id,p_from,p_to)
 '||marker);
 if patched=src then raise exception 'Missing expense reader';end if;
 marker:='WHERE NOT EXISTS (
 SELECT 1 FROM numbered_payments p WHERE';
 src:=replace(patched,marker,'WHERE NOT EXISTS (SELECT 1 FROM itemized_payments p
   WHERE r.source_table=''lts_open_finance_staging'' AND r.coverage_mode=''bank_observed_individual''
     AND r.source_ref=p.bank_id::text AND r.amount=p.amount AND r.event_date=p.cash_day)
 AND NOT EXISTS (
 SELECT 1 FROM numbered_payments p WHERE');
 if src=patched then raise exception 'Missing settlement filter';end if;
 execute src;
end;$install$;
