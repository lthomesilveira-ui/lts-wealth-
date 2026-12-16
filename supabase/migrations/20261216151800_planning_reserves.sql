-- Planning-only read model. No writes to cash, invoices, liabilities or owner settings.
-- The existing reserve_by_trade_year snapshots are opening balances, never rolling totals.
-- sales[] is the verified execution feed inside morgan_irpf_reserve_v1:
-- {kind:"sale",status:"confirmed",broker_execution_id,trade_date,verified_gross_sale_brl}.
-- trade_date is the broker's civil trade date. Do not convert a remittance date.
-- Rows at or before sales_period_end of the same trade year are covered by the snapshot.
-- reconciliations[] contains explicit links only:
-- {status:"confirmed",broker_execution_id,remittance_id,provisional_trade_year,
--  provisional_reserve_brl}. The last two fields identify the original estimate and
--  the exact portion included there. Repeated links retire that portion only once.
-- A remittance is never an execution. Never match by amount, date, or name alone.
create schema lts_planning_private_v533;
revoke all on schema lts_planning_private_v533 from public, anon, authenticated;
grant usage on schema lts_planning_private_v533 to authenticated;

create function lts_planning_private_v533.history(cfg jsonb)
returns jsonb language plpgsql stable security invoker set search_path = ''
as $history$
declare
  yr text; opening jsonb; item jsonb; trade_day date; cutoff date;
  execution text; remit text; link jsonb; signature jsonb; year_row jsonb;
  gross numeric; confirmed numeric; provisional numeric; portion numeric;
  ledgers jsonb:='{}'; seen jsonb:='{}'; replaced jsonb:='{}'; result jsonb;
  invalid constant jsonb:='{"ok":false}';
begin
  if cfg is null or cfg->'enabled'='false'::jsonb then
    return '{"ok":true,"enabled":false,"rows":[]}'::jsonb;
  end if;
  if not (cfg @> '{"enabled":true,"rate":0.15,"broker":"Morgan Stanley at Work",
    "dedupe":"broker_execution_id","base":"verified_gross_sale_brl",
    "year_basis":"trade_year","filing_year_offset":1,"no_cash_movement":true,
    "treatment":"planning_reserve_only","replace_provisional_on_reconciliation":true}'::jsonb)
    or jsonb_typeof(cfg->'reserve_by_trade_year') is distinct from 'object'
    or jsonb_typeof(coalesce(cfg->'sales','[]'))<>'array'
    or jsonb_typeof(coalesce(cfg->'reconciliations','[]'))<>'array'
  then return invalid; end if;

  -- Keep the confirmed aggregate and provisional envelope separate. A snapshot
  -- need not list old execution IDs; historical imports cannot count twice.
  for yr,opening in select key,value from jsonb_each(cfg->'reserve_by_trade_year') loop
    if yr !~ '^[1-9][0-9]{3}$' or yr::int not between 1900 and 9998
      or (opening->>'filing_year')::int is distinct from yr::int+1
      or jsonb_typeof(opening->'sales_based_reserve_brl') is distinct from 'number'
      or jsonb_typeof(opening->'provisional_remittance_reserve_brl') is distinct from 'number'
      or jsonb_typeof(opening->'reserve_brl') is distinct from 'number'
    then return invalid; end if;
    confirmed:=(opening->>'sales_based_reserve_brl')::numeric;
    provisional:=(opening->>'provisional_remittance_reserve_brl')::numeric;
    if least(confirmed,provisional)<0 or confirmed<>round(confirmed,2)
      or provisional<>round(provisional,2)
      or confirmed+provisional<>(opening->>'reserve_brl')::numeric
      or (confirmed>0 and opening->>'sales_period_end' is null)
    then return invalid; end if;
    if opening->>'sales_period_end' is not null and
      (opening->>'sales_period_end' !~ ('^'||yr||'-[0-9]{2}-[0-9]{2}$')
       or (opening->>'sales_period_end')::date is null)
    then return invalid; end if;
    ledgers:=jsonb_set(ledgers,array[yr],jsonb_build_object('confirmed',confirmed,
      'provisional',provisional,'end',opening->>'sales_period_end'));
  end loop;

  for item in select value from jsonb_array_elements(cfg->'sales') loop
    if item->>'kind' is distinct from 'sale' or item->>'status' is distinct from 'confirmed'
      or (item ? 'broker' and item->>'broker' is distinct from cfg->>'broker')
      or (item ? 'verified' and item->'verified' is distinct from 'true'::jsonb)
    then continue; end if;
    execution:=nullif(btrim(item->>'broker_execution_id'),'');
    if execution is null or jsonb_typeof(item->'broker_execution_id')<>'string'
      or nullif(item->>'trade_date','') is null or item->>'trade_date' !~ '^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$'
      or jsonb_typeof(item->'verified_gross_sale_brl') is distinct from 'number'
    then return invalid; end if;
    trade_day:=(item->>'trade_date')::date;
    yr:=extract(year from trade_day)::int::text;
    gross:=(item->>'verified_gross_sale_brl')::numeric;
    if gross<=0 or yr::int not between 1900 and 9998 then return invalid; end if;
    signature:=jsonb_build_array(trade_day,gross);
    if seen ? execution then
      if seen->execution<>signature then return invalid; end if;
      continue;
    end if;
    seen:=jsonb_set(seen,array[execution],signature);
    year_row:=ledgers->yr;
    cutoff:=(cfg#>>array['reserve_by_trade_year',yr,'sales_period_end'])::date;
    if trade_day<=cutoff then continue; end if;
    -- Round separately for each execution using decimal arithmetic.
    confirmed:=coalesce((year_row->>'confirmed')::numeric,0)+round(gross*(cfg->>'rate')::numeric,2);
    ledgers:=jsonb_set(ledgers,array[yr],jsonb_build_object('confirmed',confirmed,
      'provisional',coalesce((year_row->>'provisional')::numeric,0),
      'end',greatest((year_row->>'end')::date,trade_day)));
  end loop;

  for link in select value from jsonb_array_elements(cfg->'reconciliations') loop
    execution:=nullif(btrim(link->>'broker_execution_id'),'');
    if link->>'status' is distinct from 'confirmed' or execution is null or not (seen ? execution)
    then continue; end if;
    remit:=nullif(btrim(link->>'remittance_id'),'');
    yr:=link->>'provisional_trade_year';
    if remit is null or jsonb_typeof(link->'remittance_id')<>'string'
      or yr is null or not (cfg->'reserve_by_trade_year' ? yr)
      or jsonb_typeof(link->'provisional_reserve_brl') is distinct from 'number'
    then return invalid; end if;
    portion:=(link->>'provisional_reserve_brl')::numeric;
    signature:=jsonb_build_array(yr,portion);
    if replaced ? remit then
      if replaced->remit<>signature then return invalid; end if;
      continue;
    end if;
    provisional:=(ledgers#>>array[yr,'provisional'])::numeric;
    if portion<=0 or portion<>round(portion,2) or portion>provisional then return invalid; end if;
    replaced:=jsonb_set(replaced,array[remit],signature);
    ledgers:=jsonb_set(ledgers,array[yr,'provisional'],to_jsonb(provisional-portion));
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
    'title',format('Reserva IRPF %s | Vendas Morgan Stanley %s',key::int+1,key),
    'status','Estimado','trade_year',key::int,'filing_year',key::int+1,
    'sales_based_reserve_brl',(value->>'confirmed')::numeric,
    'provisional_remittance_reserve_brl',(value->>'provisional')::numeric,
    'sales_period_end',value->>'end',
    'reserve_brl',(value->>'confirmed')::numeric+(value->>'provisional')::numeric
  ) order by key desc),'[]') into result from jsonb_each(ledgers)
    where (value->>'confirmed')::numeric+(value->>'provisional')::numeric>0;
  return jsonb_build_object('ok',true,'enabled',true,'rows',result);
exception when data_exception then
  return invalid;
end
$history$;

revoke all on function lts_planning_private_v533.history(jsonb) from public, anon, authenticated;
grant execute on function lts_planning_private_v533.history(jsonb) to authenticated;

-- Only the invoking user's RLS-visible settings. No user ID or data supplied by callers.
create function public.lts_browser_planning_reserves_v533()
returns jsonb language plpgsql stable security invoker set search_path = ''
as $read$
declare u uuid:=auth.uid(); cfg jsonb;
begin
  if u is null then raise insufficient_privilege; end if;
  select s.settings->'morgan_irpf_reserve_v1' into cfg
  from public.app_settings s where s.user_id=u;
  return lts_planning_private_v533.history(cfg);
end
$read$;
revoke all on function public.lts_browser_planning_reserves_v533() from public, anon, authenticated;
grant execute on function public.lts_browser_planning_reserves_v533() to authenticated;
