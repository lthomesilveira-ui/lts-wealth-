set local lock_timeout='4s';
-- Follow the same annual total as Planning only for an explicitly opted-in forecast.
-- The individual sales and vesting rows remain planning data. No new event is
-- created by this trigger. Repeated evidence cannot create a second outflow.
create or replace function lts_planning_private_v533.reprice_expected_irpf()
returns trigger language plpgsql security definer
set search_path = ''
set timezone = 'America/Sao_Paulo'
as $sync$
declare
  plan jsonb;
  f record;
  amount_due numeric;
begin
  if new.user_id is distinct from old.user_id then return null; end if;
  for f in
    select e.id,e.amount,e.is_suppressed,e.metadata->>'filing_year' as yr
    from public.financial_events e
    where e.user_id=new.user_id
      and e.source='planning_irpf_annual_estimate' and e.status='expected'
      and e.is_projection and not e.is_internal_transfer and e.nature='expense'
      and e.legacy_id='irpf:annual-estimate:'||(e.metadata->>'filing_year')
      and extract(year from e.event_date)::text=e.metadata->>'filing_year'
      and e.event_date>=current_date
      and e.metadata @> '{"follow_plan":true,"basis":"planning_reserves_v534","payment_received":false,"payment_initiated":false,"tax_assessed":false}'
      and to_jsonb(-e.amount)=e.metadata->'estimate_brl'
      and (not e.is_suppressed or (e.suppression_reason='zero_estimate_irpf' and e.amount=0))
      and not exists (select 1 from public.lts_realized_bank_event_v238 r
        where r.user_id=e.user_id and r.financial_event_id=e.id)
    for update of e
  loop
    if plan is null then
      plan:=lts_planning_private_v533.with_releases(
        lts_planning_private_v533.history(new.settings->'morgan_irpf_reserve_v1'),
        new.settings->'morgan_release_reserve_v1');
    end if;
    -- Never read a missing or invalid input as a zero estimate.
    if plan->>'ok' is distinct from 'true' or plan->>'enabled' is distinct from 'true'
       or jsonb_typeof(plan#>array['estimated_by_filing_year',f.yr]) is distinct from 'number'
    then raise exception 'Annual forecast requires a valid planning total'; end if;
    amount_due:=(plan#>>array['estimated_by_filing_year',f.yr])::numeric;
    if amount_due<0 or amount_due<>round(amount_due,2) then
      raise exception 'Invalid annual forecast amount';
    end if;
    if f.amount is distinct from -amount_due or f.is_suppressed is distinct from (amount_due=0) then
      update public.financial_events e set
        amount=-amount_due, is_suppressed=amount_due=0,
        suppression_reason=case when amount_due=0 then 'zero_estimate_irpf' end,
        metadata=e.metadata||jsonb_build_object('estimate_brl',amount_due,'previous_estimate_brl',-f.amount,'plan_revised_at',statement_timestamp())
      where e.user_id=new.user_id and e.id=f.id;
    end if;
  end loop;
  return null;
end
$sync$;
revoke all on function lts_planning_private_v533.reprice_expected_irpf() from public,anon,authenticated;
create or replace trigger reprice_expected_irpf
after update of settings on public.app_settings
for each row when (
   old.settings->'morgan_irpf_reserve_v1' is distinct from new.settings->'morgan_irpf_reserve_v1'
   or old.settings->'morgan_release_reserve_v1' is distinct from new.settings->'morgan_release_reserve_v1'
)
execute function lts_planning_private_v533.reprice_expected_irpf();
