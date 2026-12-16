-- Pure fixtures. No mutations, even on a shared instance.
do $verify$
declare
 cfg jsonb:='{"enabled":true,"rate":0.15,"broker":"Morgan Stanley at Work",
    "dedupe":"broker_execution_id","base":"verified_gross_sale_brl",
    "year_basis":"trade_year","filing_year_offset":1,"no_cash_movement":true,
    "treatment":"planning_reserve_only","replace_provisional_on_reconciliation":true,
    "reserve_by_trade_year":{"2026":{"sales_period_end":"2026-09-30","filing_year":2027,
    "sales_based_reserve_brl":150,"provisional_remittance_reserve_brl":45,"reserve_brl":195}}}';
 dec_sale jsonb:='{"broker_execution_id":"dec","kind":"sale","status":"confirmed",
   "trade_date":"2026-12-31","remittance_date":"2027-01-04","verified_gross_sale_brl":200}';
 jan_sale jsonb:='{"broker_execution_id":"jan","kind":"sale","status":"confirmed",
   "trade_date":"2027-01-02","verified_gross_sale_brl":120}';
 link jsonb:='{"broker_execution_id":"dec","remittance_id":"transfer-x","status":"confirmed",
   "provisional_trade_year":2026,"provisional_reserve_brl":25}';
 x jsonb; r jsonb; z jsonb; t text;
begin
 r:=lts_planning_private_v533.history(cfg);
 if r#>>'{rows,0,title}' is distinct from 'Reserva IRPF 2027 | Vendas Morgan Stanley 2026'
   or r#>>'{rows,0,status}' is distinct from 'Estimado'
   or (r#>>'{rows,0,reserve_brl}')::numeric is distinct from 195
   or r#>'{rows,0}' ?| array['due_date','bank_account','amount_due','paid']
 then raise exception 'Opening reserve'; end if;
 x:=cfg||jsonb_build_object('sales',jsonb_build_array(jan_sale,dec_sale,dec_sale,
   dec_sale||'{"broker_execution_id":"historical","trade_date":"2026-09-10"}'));
 r:=lts_planning_private_v533.history(x);
 if jsonb_array_length(r->'rows') is distinct from 2
   or r#>>'{rows,0,title}' is distinct from 'Reserva IRPF 2028 | Vendas Morgan Stanley 2027'
   or (r#>>'{rows,0,reserve_brl}')::numeric is distinct from 18
   or (r#>>'{rows,1,reserve_brl}')::numeric is distinct from 225
   or (r#>>'{rows,1,sales_based_reserve_brl}')::numeric is distinct from 180
 then raise exception 'Trade years, overlap or deduplication'; end if;
 r:=lts_planning_private_v533.history(x||jsonb_build_object('reconciliations',
    jsonb_build_array(link,link,link||'{"broker_execution_id":"not-proven","remittance_id":"other"}')));
 if (r#>>'{rows,1,reserve_brl}')::numeric is distinct from 200
   or (r#>>'{rows,1,provisional_remittance_reserve_brl}')::numeric is distinct from 20
 then raise exception 'Confirmation must replace only the linked provisional portion'; end if;
 r:=lts_planning_private_v533.history(x||jsonb_build_object('reconciliations',jsonb_build_array(
   link,link||'{"broker_execution_id":"jan","remittance_id":"transfer-y","provisional_reserve_brl":20}')));
 if (r#>>'{rows,1,reserve_brl}')::numeric is distinct from 180
    or (r#>>'{rows,0,reserve_brl}')::numeric is distinct from 18
 then raise exception 'Cross-year provisional retirement'; end if;
 foreach t in array array['dividend','vesting','remittance','transfer','acquisition_settlement','cash_credit'] loop
   z:=cfg||jsonb_build_object('sales',jsonb_build_array(dec_sale||jsonb_build_object('kind',t),
     jan_sale||'{"verified":false}',jan_sale||'{"status":"scheduled"}',jan_sale||'{"broker":"Other"}'),
     'reconciliations',jsonb_build_array(link));
   if lts_planning_private_v533.history(z) is distinct from lts_planning_private_v533.history(cfg)
   then raise exception 'Excluded evidence'; end if;
 end loop;
 z:=dec_sale||'{"verified_gross_sale_brl":0.10}';
 r:=lts_planning_private_v533.history(cfg||jsonb_build_object('sales',jsonb_build_array(z,z||
     '{"broker_execution_id":"another","trade_date":"2026-12-03"}')));
 if (r#>>'{rows,0,reserve_brl}')::numeric is distinct from 195.04 then raise exception 'Per-execution rounding or ordering'; end if;
 if (lts_planning_private_v533.history(cfg||jsonb_build_object('sales',jsonb_build_array(z,dec_sale)))->>'ok')::boolean is distinct from false
  or (lts_planning_private_v533.history(x||jsonb_build_object('reconciliations',jsonb_build_array(link||'{"provisional_reserve_brl":99}')))->>'ok')::boolean is distinct from false
  or (lts_planning_private_v533.history(cfg||jsonb_build_object('sales',jsonb_build_array(dec_sale-'broker_execution_id')))->>'ok')::boolean is distinct from false
 then raise exception 'Failure handling'; end if;
 if lts_planning_private_v533.history(cfg||'{"enabled":false}')->'rows' is distinct from '[]'::jsonb
    or has_function_privilege('anon','public.lts_browser_planning_reserves_v533()','execute')
    or not has_function_privilege('authenticated','public.lts_browser_planning_reserves_v533()','execute')
    or has_schema_privilege('anon','lts_planning_private_v533','usage')
 then raise exception 'Visibility'; end if;
end
$verify$;
