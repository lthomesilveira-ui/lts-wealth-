set local lock_timeout='5s';
set local search_path='';
-- Apply inside the release transaction, before updating the review producer profile.
-- Only the consumption reader uses this routine. Cash and all source rows stay intact.
-- Refuse to overwrite a newer version of the documented settlement rules.
do $preflight$
begin
  if md5(pg_get_functiondef('lts_projection_private_v412.itemized_invoice_settlements(uuid,date,date)'::regprocedure))
     is distinct from '36950bbd8c85db396619c8cad0948f2e' then
    raise exception 'Unexpected invoice settlement reader. Review the migration before applying.';
  end if;
end
$preflight$;

CREATE OR REPLACE FUNCTION lts_projection_private_v412.itemized_invoice_settlements(owner_id uuid, start_day date, end_day date)
 RETURNS TABLE(bank_id uuid, cash_day date, amount numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
), manually_reviewed as (
    select bank_id,cash_day,amount from proven
    group by bank_id,cash_day,amount having count(*)=1
), bills as materialized (
    -- The existing reader verifies the local obligation, issuer and confirmation.
    -- Use the full posting window even when only a single day was requested.
    select i.id bill, i.institution_code, i.provider_account_ref,
           i.normalized_payload->>'item_id' item_id,
           i.normalized_payload->>'provider_id' issuer_bill,
           date_trunc('month',i.posting_date)::date items_on,
           c.cash_day paid_on, c.cash_amount amount,
           c.cash_day + case extract(isodow from c.cash_day)
                        when 5 then 3 when 6 then 2 else 1 end last_post_day
    from lts_projection_private_v412.confirmed_invoice_cash(owner_id,start_day-3,end_day+3) c
    join public.lts_open_finance_staging i on i.user_id=owner_id and i.id=c.bill_id
      and i.resource_type='invoice' and i.provider_deleted_at is null and i.currency='BRL'
      and i.institution_code='237' and c.family='aeternum'
      and i.signed_amount=c.cash_amount and i.signed_amount>0
      and nullif(i.normalized_payload->>'item_id','') is not null
      and nullif(i.normalized_payload->>'provider_id','') is not null
      and i.provider_record_id=(i.normalized_payload->>'item_id')||':'||(i.normalized_payload->>'provider_id')
    where exists (
      select 1 from jsonb_array_elements(case when jsonb_typeof(i.normalized_payload->'payments')='array'
          then i.normalized_payload->'payments' else '[]'::jsonb end) p
      where p->>'valueType'='FULL_PAYMENT' and p->>'paymentMode'='DEBIT_ACCOUNT'
        and p->>'currencyCode'='BRL' and p->'amount'=to_jsonb(c.cash_amount)
        and left(p->>'paymentDate',10)=c.cash_day::text and nullif(p->>'id','') is not null
    )
), candidates as materialized (
    -- Never infer a card settlement from a matching amount alone. Wait for the
    -- final bank debit, allowing the issuer date or the following working day.
    select i.*,s.id bank_id,s.posting_date cash_day,
           count(*) over (partition by i.bill) debits,
           count(*) over (partition by s.id) invoices
    from bills i
    join public.lts_open_finance_staging s on s.user_id=owner_id
      and s.institution_code=i.institution_code and s.normalized_payload->>'item_id'=i.item_id
      and s.resource_type='transaction' and s.provider_deleted_at is null and s.currency='BRL'
      and s.normalized_payload->>'account_type'='CHECKING_ACCOUNT'
      and s.normalized_payload->>'layer'='bank_cash' and s.normalized_payload->>'status'='POSTED'
      and s.normalized_payload->>'operation_type'='CARTAO'
      and s.description_raw ~* '^GASTOS CARTAO DE CREDITO[[:space:]]*-[[:space:]]*DOCTO:[[:space:]]*[0-9]+[[:space:]]*$'
      and s.signed_amount=-i.amount and s.posting_date between i.paid_on and i.last_post_day
      and s.posting_date<=current_date
), unique_debits as materialized (
    select c.* from candidates c
    where c.debits=1 and c.invoices=1 and c.cash_day between start_day and end_day
      -- Do not allocate a debit when another card on this connection may own it.
      and not exists (
        select 1 from public.lts_open_finance_staging other
        where other.user_id=owner_id and other.id<>c.bill
          and other.resource_type='invoice' and other.provider_deleted_at is null
          and other.institution_code=c.institution_code and other.currency='BRL'
          and other.normalized_payload->>'item_id'=c.item_id and other.signed_amount=c.amount
          and other.posting_date between c.cash_day-5 and c.cash_day
      )
), verified as (
    select c.bank_id,c.cash_day,c.amount
    from unique_debits c
    cross join lateral (
        -- Re-read the bill month even when the debit is in the next month.
        -- Every posted charge must be present once in canonical expenses.
        select count(*) n,count(distinct t.id) distinct_items,
               count(r.source_ref) matched,sum(r.amount) total,
               bool_and(r.amount=-t.signed_amount) exact_amounts
        from public.lts_open_finance_staging t
        left join public.lts_expense_rows_pre_categories_v290(owner_id,c.items_on,c.items_on) r
          on r.source_table='lts_open_finance_staging' and r.source_ref=t.id::text
          and r.coverage_mode='card_bank_closed_complete'
          and r.event_date=c.items_on and r.competence_month=c.items_on
        where t.user_id=owner_id and t.provider_deleted_at is null
          and t.resource_type='card_transaction' and t.currency='BRL' and t.signed_amount<0
          and t.institution_code=c.institution_code and t.provider_account_ref=c.provider_account_ref
          and t.normalized_payload->>'item_id'=c.item_id
          and t.normalized_payload->>'bill_id'=c.issuer_bill
          and t.normalized_payload->>'status'='POSTED'
          and t.normalized_payload->>'layer'='card_consumption'
    ) proof
    where proof.n>0 and proof.n=proof.distinct_items and proof.n=proof.matched
      and proof.exact_amounts and proof.total=c.amount
)
select bank_id,cash_day,amount from manually_reviewed
union
select bank_id,cash_day,amount from verified
$function$;

-- Release transaction. Keep the actual posted debit and the exact-pair matcher.
-- Only a posted Pix between documented accounts of one holder can enter this path.
do $preflight$
begin
  if md5(pg_get_functiondef('lts_product_refresh_private_v415.documented_own_out_v450(uuid)'::regprocedure))
     is distinct from '9b8208a7d073c1d68272875841215911' then
    raise exception 'Unexpected own-transfer reader';
  end if;
end
$preflight$;

create or replace function lts_product_refresh_private_v415.documented_own_out_v450(p_user_id uuid)
returns table(source_id uuid, event_date date, signed_amount numeric)
language sql stable
set search_path to ''
set timezone to 'America/Sao_Paulo'
as $function$
with balances as materialized (
  select b.provider_account_ref,b.institution_code,b.normalized_payload->>'account_type' account_type,
         translate(b.raw_payload->>'taxNumber','.-','') cpf,
         nullif(ltrim(regexp_replace(b.raw_payload->>'number','[^0-9]','','g'),'0'),'') account_digits
  from public.lts_open_finance_staging b
  where b.user_id=p_user_id and b.resource_type='balance' and b.provider_deleted_at is null
    and b.currency='BRL' and b.normalized_payload->>'account_type' in ('CHECKING_ACCOUNT','SAVINGS_ACCOUNT')
    and nullif(btrim(b.provider_account_ref),'') is not null
), pix as materialized (
  select s.id,s.posting_date,s.signed_amount,s.institution_code,s.provider_account_ref,
         s.raw_payload#>>'{paymentData,receiver,routingNumber}' destination,
         s.raw_payload#>>'{paymentData,receiver,accountNumber}' destination_account,
         translate(s.raw_payload#>>'{paymentData,payer,documentNumber,value}','.-','') payer,
         translate(s.raw_payload#>>'{paymentData,receiver,documentNumber,value}','.-','') receiver,
         s.normalized_payload->>'operation_type'='PIX' and s.raw_payload->>'type'='DEBIT'
           and s.raw_payload->>'status'='POSTED' and s.raw_payload->>'currencyCode'='BRL'
           and coalesce(s.raw_payload#>>'{paymentData,payer,routingNumber}',s.institution_code)=s.institution_code as consistent
  from public.lts_open_finance_staging s
  where s.user_id=p_user_id and s.resource_type='transaction' and s.currency='BRL'
    and s.provider_deleted_at is null and s.signed_amount<0 and s.posting_date<=current_date
    and s.normalized_payload->>'status'='POSTED' and s.normalized_payload->>'account_type'='CHECKING_ACCOUNT'
    and s.raw_payload->>'operationType'='PIX' and s.raw_payload#>>'{paymentData,paymentMethod}'='PIX'
    and s.raw_payload#>>'{paymentData,payer,documentNumber,type}'='CPF'
    and s.raw_payload#>>'{paymentData,receiver,documentNumber,type}'='CPF'
)
select p.id,p.posting_date,p.signed_amount
from pix p
where p.payer=p.receiver and p.payer ~ '^[0-9]{11}$' and p.institution_code<>p.destination
  and exists(select 1 from balances b where b.provider_account_ref=p.provider_account_ref
        and b.institution_code=p.institution_code and b.account_type='CHECKING_ACCOUNT' and b.cpf=p.payer)
  and exists(select 1 from balances b where b.institution_code=p.destination and b.cpf=p.receiver)
  and (
    -- Preserve previously reviewed transfers, even if the provider omits optional metadata.
    exists(select 1 from public.lts_v178_review_decision r
      where r.user_id=p_user_id and r.source_table='lts_open_finance_staging' and r.source_ref=p.id::text
        and r.category_label='Transferência própria')
    or (
      p.consistent and p.institution_code in ('341','237','336') and p.destination in ('341','237','336')
      and not exists(select 1 from public.lts_v178_review_decision r
        where r.user_id=p_user_id and r.source_table='lts_open_finance_staging' and r.source_ref=p.id::text
          and r.category_label is not null)
      and not exists(select 1 from public.lts_realized_bank_event_v238 e
        where e.user_id=p_user_id and e.staging_id=p.id)
      and (p.destination_account is null or exists(
        select 1 from balances b where b.institution_code=p.destination and b.cpf=p.receiver
          and b.account_digits=ltrim(regexp_replace(p.destination_account,'[^0-9]','','g'),'0')))
      -- Refuse placeholders, masks and invalid check digits. CASE protects the numeric casts.
      and case when p.payer ~ '^[0-9]{11}$' and p.payer<>repeat(left(p.payer,1),11) then
        (select bool_and(substr(p.payer,k,1)::int =
           (select sum(substr(p.payer,i,1)::int*(k+1-i))*10%11%10 from generate_series(1,k-1) i))
         from generate_series(10,11) k)
      else false end
    )
  )
$function$;

-- Only modify the exact published readers. Retain source IDs, amounts and chart of accounts.
do $patch$
declare
  def text;
  needle text;
begin
  def:=pg_get_functiondef('public.lts_v229_expense_rows(uuid,date,date)'::regprocedure);
  needle:=$part$AND r.coverage_mode='bank_observed_individual' AND c.category='Transferência própria'$part$;
  if md5(def)<>'35a34c07a2955353f133544e62630738' or strpos(def,needle)=0 then
    raise exception 'Unexpected expense reader';
  end if;
  -- The helper now checks owner evidence and respects explicit reviews itself.
  execute replace(def,needle,$part$AND r.coverage_mode='bank_observed_individual'$part$);

  def:=pg_get_functiondef('public.lts_browser_flow_pre_v238(date,date)'::regprocedure);
  needle:=$part$ FOR e IN
   SELECT debit FROM jsonb_array_elements(lts_month_private_v393.invoice_debits$part$;
  if md5(def)<>'b146d9436b7b186021d07a8994d19cbe' or strpos(def,needle)=0 then
    raise exception 'Unexpected bank flow reader';
  end if;
  -- Exact pairs and explicitly confirmed scheduled transfers have already won.
  -- Keep the debit in the bank ledger. Never add, backdate or infer a counterpart.
  execute replace(def,needle,$part$
 SELECT coalesce(jsonb_agg(
   CASE WHEN own_out.source_id IS NOT NULL AND x->>'bank_confirmed'='true'
     AND NOT coalesce((x->>'internal_transfer')::boolean,false)
     THEN x||jsonb_build_object(
       'category','Transferência própria','internal_transfer',true,'excluded',true,'excluded_from_spend',true,
       'classification_confirmed',true,'classification_basis','posted_pix_same_owner_pending_pair',
       'own_transfer_counterleg_status','pending_reconciliation')
     ELSE x END ORDER BY ord),'[]'::jsonb)
 INTO recent
 FROM jsonb_array_elements(recent) WITH ORDINALITY items(x,ord)
 LEFT JOIN lts_product_refresh_private_v415.documented_own_out_v450(u) own_out
   ON own_out.source_id::text=x->>'open_finance_id' AND own_out.event_date=(x->>'event_date')::date
   AND own_out.signed_amount=(x->>'signed_amount')::numeric;

$part$||needle);

  def:=pg_get_functiondef('public.lts_flow_review_overlay_v229(uuid,jsonb)'::regprocedure);
  needle:=$part$CASE WHEN d.source_ref IS NULL AND n.id IS NULL THEN$part$;
  if md5(def)<>'2ab4703a2c6eff82adbb69f8e802967d' or strpos(def,needle)=0 then
    raise exception 'Unexpected flow classification reader';
  end if;
  -- Keep the provisional classification visible, including when the generic bank label is empty.
  execute replace(def,needle,$part$CASE WHEN (d.source_ref IS NULL AND n.id IS NULL)
    OR e->>'classification_basis'='posted_pix_same_owner_pending_pair' THEN$part$);
end
$patch$;

-- Run last, in the same transaction as the invoice and Pix reader corrections.
-- Pin only the three reviewed producer changes. Retain all producer and trigger validations.
do $profiles$
declare
  guard_oid regprocedure:='lts_product_refresh_private_v415.review_guard_v450(uuid)'::regprocedure;
  def text;
  producer record;
  profile jsonb;
  original_path text:=current_setting('search_path');
  old_trigger_hash text;
  new_trigger_hash text;
begin
  perform set_config('search_path','',true);
  def:=pg_get_functiondef(guard_oid);
  if md5(def) is distinct from 'cb6438f027300455a8bf6ec4fd758e7d' then
    raise exception 'Review guard has changed';
  end if;
  for producer in select * from (values
    ('lts_product_refresh_private_v415.documented_own_out_v450(uuid)',
     '9b8208a7d073c1d68272875841215911','8d52f282c2ea85f630ff5eaad35b46b4'),
    ('public.lts_v229_expense_rows(uuid,date,date)',
     '35a34c07a2955353f133544e62630738','04dd38d175c169971f9f53d2dd3d6431'),
    ('lts_projection_private_v412.itemized_invoice_settlements(uuid,date,date)',
     '36950bbd8c85db396619c8cad0948f2e','7ce0cf300aef948d7ca8657b03c3f19f')
  ) v(signature,previous_hash,expected_hash) loop
    if md5(pg_get_functiondef(to_regprocedure(producer.signature))) is distinct from producer.expected_hash
       or strpos(def,producer.previous_hash)=0 then
      raise exception 'Unexpected reader revision for %',producer.signature;
    end if;
    def:=replace(def,producer.previous_hash,producer.expected_hash);
  end loop;
  -- The IRPF trigger added in the previous release only reprices pending estimates.
  -- Prove all earlier settings triggers, including their enabled states, are unchanged.
  select md5(string_agg(t.tgname::text||t.tgenabled::text||pg_get_triggerdef(t.oid),'|' order by t.tgname)
              filter(where t.tgname<>'reprice_expected_irpf')),
         md5(string_agg(t.tgname::text||t.tgenabled::text||pg_get_triggerdef(t.oid),'|' order by t.tgname))
  into old_trigger_hash,new_trigger_hash
  from pg_trigger t where t.tgrelid='public.app_settings'::regclass and not t.tgisinternal;
  if old_trigger_hash is distinct from '8a272a34fee05cd774115f8b74bc891d'
    or new_trigger_hash is distinct from '1414736b6f362da287c8f19d1627b822'
    or md5(pg_get_functiondef(to_regprocedure('lts_planning_private_v533.reprice_expected_irpf()')))
       is distinct from 'c2915bad8294a9f2eadecbec31537b03' then
    raise exception 'Unexpected app settings triggers';
  end if;
  def:=replace(def,old_trigger_hash,new_trigger_hash);
  def:=replace(def,'c8a7d3b7d184971ee8625ad7e2951311','482a28f7b8e5dd9dd6e8314ae04757a0');
  execute def;
  select split_part(split_part(p.prosrc,'profile jsonb:=''',2),'''::jsonb',1)::jsonb into profile
    from pg_proc p where p.oid=guard_oid;
  if md5(profile::text) is distinct from '482a28f7b8e5dd9dd6e8314ae04757a0'
     or exists(select from jsonb_array_elements(profile->'producers') p
       where md5(pg_get_functiondef(to_regprocedure(p->>'signature'))) is distinct from p->>'md5') then
    raise exception 'Inconsistent review profile';
  end if;
  perform set_config('search_path',original_path,true);
end
$profiles$;
-- Independent read for the existing daily review. No writes and no new public RPC.
-- Check the ledger even if a card is late and the current month report is not ready.
-- Flag ambiguous settlements for review. Only the strict settlement reader excludes rows.
create or replace function lts_projection_private_v412.review_spend_exceptions(owner_id uuid)
returns table(reason text, day_key date, source_key text, bank text, amount_brl numeric)
language sql stable security invoker set search_path='' set timezone='America/Sao_Paulo'
as $checks$
with dates as (
 select (date_trunc('month',current_date)-interval '1 month')::date since,
        date_trunc('month',current_date)::date this_month
), ledger as materialized (
 select r.event_date, r.source_ref, r.coverage_mode, r.amount
 from dates d cross join lateral public.lts_v229_expense_rows(owner_id,d.since,current_date) r
 where r.source_table='lts_open_finance_staging'
), bank_lines as materialized (
 select s.id, s.institution_code, s.institution_name, s.posting_date, s.signed_amount,
        s.normalized_payload->>'item_id' as connection_ref,s.description_raw
 from public.lts_open_finance_staging s,dates d
 where s.user_id=owner_id and s.resource_type='transaction' and s.currency='BRL'
 and s.posting_date between d.since and current_date and s.provider_deleted_at is null
 and s.normalized_payload->>'account_type'='CHECKING_ACCOUNT'
 and s.normalized_payload->>'status'='POSTED' and s.signed_amount<0
), own_lines as materialized (
 select b.* from bank_lines b
 join lts_product_refresh_private_v415.documented_own_out_v450(owner_id) o
 on o.source_id=b.id and o.event_date=b.posting_date and o.signed_amount=b.signed_amount
), month_read as (
 select m.payload from public.lts_v229_read_cache m, dates d
 where m.user_id=owner_id and m.kind='month_v508' and m.as_of=current_date
 and m.from_date=d.this_month and m.to_date=(d.this_month+interval '1 month - 1 day')::date
 and m.refreshed_at>now()-interval '30 minutes'
), cash_rows as (
 select coalesce(x->>'open_finance_id',x->>'source_ref') as source_ref
 from month_read, jsonb_array_elements(payload#>'{cash,items}') x
), observed as materialized (
 select source_ref from ledger where coverage_mode='bank_observed_individual'
 union
 select x->>'source_ref' from month_read, jsonb_array_elements(payload#>'{competence,items}') x
 where x->>'source_table'='lts_open_finance_staging' and x->>'coverage_mode'='bank_observed_individual'
), possible_settlements as (
 select b.* from bank_lines b join observed o on b.id::text=o.source_ref
 where b.description_raw ~* '(gastos cart[aã]o de cr[eé]dito|pagamento (de )?fatura|pgto fat|d[eé]bito autom[aá]tico .*?(black|cart[aã]o|pers|master|visa)|fatura.*(visa|master|card|c6))'
 and exists (
   select from public.lts_open_finance_staging i
   join public.lts_open_finance_staging t on t.user_id=i.user_id
    and t.resource_type='card_transaction' and t.provider_deleted_at is null
    and t.provider_account_ref=i.provider_account_ref and t.institution_code=i.institution_code
    and t.normalized_payload->>'item_id'=b.connection_ref
    and t.normalized_payload->>'bill_id'=i.normalized_payload->>'provider_id'
   join ledger c on c.source_ref=t.id::text and c.coverage_mode like 'card_%'
   where i.user_id=owner_id and i.resource_type='invoice' and i.provider_deleted_at is null
    and i.currency='BRL' and i.institution_code=b.institution_code
    and i.normalized_payload->>'item_id'=b.connection_ref
    and i.signed_amount=-b.signed_amount and abs(b.posting_date-i.posting_date)<=7
 )
)
select 'check_invoice_and_purchases',b.posting_date,b.id::text,b.institution_name,-b.signed_amount
 from possible_settlements b
union all
select 'own_pix_in_spend',b.posting_date,b.id::text,b.institution_name,-b.signed_amount
 from own_lines b where exists(select from observed o where o.source_ref=b.id::text)
 or exists(select from cash_rows c where c.source_ref=b.id::text)
union all
select 'check_pending_pix_credit',(p->>'event_date')::date,p->>'open_finance_id',p->>'account',-(p->>'signed_amount')::numeric
 from month_read, jsonb_array_elements(payload#>'{cash,excluded}') p
 where p->>'classification_basis'='posted_pix_same_owner_pending_pair' and (p->>'event_date')::date<current_date-1
$checks$;
revoke all on function lts_projection_private_v412.review_spend_exceptions(uuid) from public, anon, authenticated;

-- Assert the current review signature before publishing any readers.
do $validate$
declare u uuid:=public.lts_open_finance_pilot_owner_v1();
begin
 if u is not null then
  if lts_product_refresh_private_v415.review_guard_v450(u) is null then
    raise exception 'Review producer validation failed';
  end if;

 end if;
end $validate$;
