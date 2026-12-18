-- Isolated source evidence. No triggers, book entries, valuation changes or scenario writes.
create schema lts_sale_private_v535;
revoke all on schema lts_sale_private_v535 from public, anon, authenticated;
create table lts_sale_private_v535.source_snapshot (
  user_id uuid not null references auth.users(id),
  cut date not null, statement_through date not null,
  evidence jsonb not null check(jsonb_typeof(evidence->'rows')='array' and jsonb_array_length(evidence->'rows')>0),
  primary key (user_id,cut), check (statement_through<=cut)
);
alter table lts_sale_private_v535.source_snapshot enable row level security;
revoke all on lts_sale_private_v535.source_snapshot from public,anon,authenticated;

create or replace function public.lts_browser_cipo_sale_v535() returns jsonb
language plpgsql stable security definer set search_path='' set timezone='America/Sao_Paulo'
as $sale$
declare
  u uuid:=public.lts_browser_assert_user_v1();
  snap lts_sale_private_v535.source_snapshot%rowtype;
  pos public.lts_debt_position%rowtype;
  m jsonb; payments jsonb; after_statement jsonb; review boolean; through_date date;
begin
  if u is null or u is distinct from auth.uid() then raise insufficient_privilege; end if;
  select * into snap from lts_sale_private_v535.source_snapshot
    where user_id=u and cut<=current_date order by cut desc limit 1;
  if not found then return jsonb_build_object('rows','[]'::jsonb);end if;
  select * into pos from public.lts_debt_position where user_id=u and commitment_id='cipo_396'
    and institution='Bradesco' and as_of_date<=current_date and status='documented'
    order by as_of_date desc,created_at desc limit 1;
  select jsonb_build_object('date',as_of_date,'value',round(100*central_value_brl),
    'low',round(100*low_value_brl),'high',round(100*high_value_brl),'basis',basis)
    into m from public.lts_asset_market_valuation where user_id=u and asset_key='cipo_396'
    and as_of_date<=current_date order by as_of_date desc,updated_at desc limit 1;

  -- Source for each installment is the creditor's paid record, never the forecast.
  select jsonb_agg(jsonb_build_object(
      'id','p-'||installment_number,'group','financing','kind','paid','date',paid_date,
      'label','Prestação '||installment_number,'source',source_label,'cents',round(paid_amount*100),
      'parts',jsonb_strip_nulls(jsonb_build_object('Principal',round(principal*100),'Juros',round(interest*100),
        'MIP',round(mip*100),'DFI',round(dfi*100),'Tarifas',round(tsa*100))))
      order by paid_date,installment_number),max(paid_date)
    into payments,through_date from public.lts_commitment_documentary_schedule
    where user_id=u and commitment_id='cipo_396' and status='paid' and paid_amount>0
    and paid_date<=current_date;
  if through_date is null or through_date<snap.statement_through then raise data_exception; end if;
  -- Bridge only posted debits for this contract after the latest paid installment.
  -- Ignore pending reversals. Conflicting posted pairs or multiple candidates require review.
  with candidates as (
    select x.posting_date, x.signed_amount, matched.installment_number, matched.paid_in_month, matched.scheduled_count,
      description_raw='PRESTACAO DE CRED IMOB - DOCTO: '||pos.contract_ref and signed_amount<0 as debit,
      count(*) over (partition by date_trunc('month',posting_date)) as occurrences,
      exists (select 1 from public.lts_open_finance_staging reversal
        where reversal.user_id=u and reversal.resource_type='transaction' and reversal.institution_name=x.institution_name
          and reversal.provider_account_ref=x.provider_account_ref and reversal.provider_deleted_at is null
          and reversal.normalized_payload->>'status'='POSTED' and reversal.posting_date between x.posting_date and current_date
          and reversal.signed_amount=-x.signed_amount and reversal.description_raw like 'ESTORNO%'
          and right(reversal.description_raw,length('DOCTO: '||pos.contract_ref))='DOCTO: '||pos.contract_ref) as disputed
    from public.lts_open_finance_staging x
    cross join lateral (
      select max(i.installment_number) filter(where i.status='scheduled') as installment_number,
        count(*) filter(where i.status='scheduled') as scheduled_count,
        bool_or(i.status='paid') as paid_in_month
      from public.lts_commitment_documentary_schedule i
      where i.user_id=u and i.commitment_id='cipo_396' and (
        date_trunc('month',i.due_date)=date_trunc('month',x.posting_date) or
        (i.status='paid' and date_trunc('month',i.paid_date)=date_trunc('month',x.posting_date)))
    ) matched
    where x.user_id=u and resource_type='transaction' and institution_name=pos.institution
      and provider_deleted_at is null and normalized_payload->>'status'='POSTED'
      and posting_date>through_date and posting_date<=current_date
      and right(description_raw,length('DOCTO: '||pos.contract_ref))='DOCTO: '||pos.contract_ref
  )
  select jsonb_agg(jsonb_build_object('id','p-'||installment_number,'date',posting_date,
     'group','financing','kind','paid','label','Prestação · sem abertura do banco',
     'source','Bradesco · débito efetivado do contrato no Open Finance','cents',round(-100*signed_amount))
     order by posting_date) filter(where debit and not disputed and occurrences=1 and scheduled_count=1 and paid_in_month is false),
     bool_or(not debit or disputed or occurrences<>1 or scheduled_count<>1 or paid_in_month is distinct from false)
  into after_statement,review from candidates;
  return snap.evidence || jsonb_build_object('asOf',current_date,'cut',snap.cut,'market',m,
    'review',coalesce(review,false),'debt',jsonb_build_object('date',pos.as_of_date,'value',round(100*pos.debt_balance),
     'source',pos.source_label,'quote',round(100*(pos.metadata->>'payoff_quote_brl')::numeric),
     'quoteDate',pos.metadata->>'payoff_quote_date'),
    'rows',snap.evidence->'rows'||payments||coalesce(after_statement,'[]'::jsonb));
end
$sale$;
revoke all on function public.lts_browser_cipo_sale_v535() from public,anon,authenticated;
grant execute on function public.lts_browser_cipo_sale_v535() to authenticated;
