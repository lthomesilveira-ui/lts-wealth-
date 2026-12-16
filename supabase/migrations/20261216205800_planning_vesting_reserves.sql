-- Keep confirmed trades and provisional remittances under the existing trade-year rules.
-- A release has its own stable event key, unrelated to a trade or a wire.
-- Reconciliation replaces baseline assumptions. Values are cumulative, in BRL.
-- Both offsets are reserve amounts, net of any common portion, never gross proceeds.
create or replace function lts_planning_private_v533.with_releases(sales jsonb, events jsonb)
returns jsonb language plpgsql stable security invoker set search_path = ''
as $releases$
declare
  k text; e jsonb; proof jsonb; day date; yr int; base numeric; rate numeric;
  withheld numeric; overlap numeric; total numeric; sales_total numeric;
  items jsonb := '[]'; totals jsonb; invalid constant jsonb := '{"ok":false}';
begin
  if sales->'ok' is distinct from 'true'::jsonb then return invalid; end if;
  if events is null or events='{}'::jsonb then return sales; end if;
  if jsonb_typeof(events)<>'object' or sales->'enabled' is distinct from 'true'::jsonb
  then return invalid; end if;
  for k,e in select key,value from jsonb_each(events) order by key desc loop
    if not (e @> '{"kind":"vesting","issuer":"Organon","treatment":"planning_reserve_only",
      "no_cash_movement":true,"rate":0.15}'::jsonb)
      or jsonb_typeof(e->'base_brl') is distinct from 'number'
      or jsonb_typeof(e->'estimated_reserve_brl') is distinct from 'number'
      or nullif(e->>'snapshot_id','') is null
    then return invalid; end if;
    day:=(e->>'release_date')::date;
    yr:=extract(year from day)::int+1;
    if day is null or yr not between 1901 and 9999 or k is distinct from 'organon-'||day::text
      or (e->>'filing_year')::int is distinct from yr then return invalid; end if;
    base:=(e->>'base_brl')::numeric;
    rate:=(e->>'rate')::numeric;
    if base<=0 or round(base,2)<>base or round(base*rate,2)<>(e->>'estimated_reserve_brl')::numeric
    then return invalid; end if;
    proof:=e->'reconciliation'; withheld:=0; overlap:=0;
    if proof->>'status'='confirmed' then
      if nullif(btrim(proof->>'document_id'),'') is null
        or jsonb_typeof(proof->'base_brl') is distinct from 'number'
        or jsonb_typeof(proof->'withheld_brl') is distinct from 'number'
        or jsonb_typeof(proof->'already_reserved_brl') is distinct from 'number'
      then return invalid; end if;
      base:=(proof->>'base_brl')::numeric;
      withheld:=(proof->>'withheld_brl')::numeric;
      overlap:=(proof->>'already_reserved_brl')::numeric;
      if least(base,withheld,overlap)<0 or base<>round(base,2)
        or withheld<>round(withheld,2) or overlap<>round(overlap,2) then return invalid; end if;
    end if;
    select coalesce(sum((x->>'reserve_brl')::numeric),0) into sales_total
      from jsonb_array_elements(sales->'rows') x where (x->>'filing_year')::int=yr;
    if overlap+(select coalesce(sum((x->>'already_reserved_brl')::numeric),0)
      from jsonb_array_elements(items) x where (x->>'filing_year')::int=yr)>sales_total then return invalid; end if;
    total:=greatest(0,round(base*rate,2)-withheld-overlap);
    items:=items || jsonb_build_array(jsonb_build_object('kind','vesting','release_date',day,
      'filing_year',yr,'title',format('Reserva IRPF %s | Liberação Organon %s',yr,yr-1),
      'status','Estimado','base_brl',base,'rate',rate,'withheld_brl',withheld,
      'already_reserved_brl',overlap,'reserve_brl',total));
  end loop;
  select jsonb_object_agg(fy,amt) into totals from (
    select x->>'filing_year' fy,sum((x->>'reserve_brl')::numeric) amt
    from jsonb_array_elements((sales->'rows')||items) x group by 1
  ) grouped;
  return sales||jsonb_build_object('releases',items,'estimated_by_filing_year',totals);
exception when data_exception then return invalid;
end
$releases$;
revoke all on function lts_planning_private_v533.with_releases(jsonb,jsonb) from public, anon, authenticated;
grant execute on function lts_planning_private_v533.with_releases(jsonb,jsonb) to authenticated;

create or replace function public.lts_browser_planning_reserves_v534()
returns jsonb language plpgsql stable security invoker set search_path = ''
as $read$
declare u uuid:=auth.uid(); events jsonb;
begin
  if u is null then raise insufficient_privilege; end if;
  select settings->'morgan_release_reserve_v1' into events from public.app_settings where user_id=u;
  return lts_planning_private_v533.with_releases(public.lts_browser_planning_reserves_v533(),events);
end
$read$;
revoke all on function public.lts_browser_planning_reserves_v534() from public, anon, authenticated;
grant execute on function public.lts_browser_planning_reserves_v534() to authenticated;
