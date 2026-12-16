-- Run after the two migrations. Does not enroll any taxpayer or change data.
-- Test the same monthly aggregation as the application with synthetic inputs.
do $qa$
declare
  m jsonb; e jsonb; charge jsonb; sources jsonb;
begin
  if has_function_privilege('anon','lts_projection_private_v412.review_spend_exceptions(uuid)','execute')
     or has_function_privilege('authenticated','lts_projection_private_v412.review_spend_exceptions(uuid)','execute')
  then raise exception 'Private review leaked'; end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.app_settings'::regclass
                and tgname='reprice_expected_irpf' and tgenabled='O')
  then raise exception 'Missing estimate sync'; end if;
  if lts_product_refresh_private_v415.review_guard_v450(public.lts_open_finance_pilot_owner_v1()) is null
  then raise exception 'Review cache signature mismatch'; end if;
  e:='{"source":"open_finance","account":"Itaú","event_date":"2026-04-09","confidence":"bank_posted","bank_confirmed":true}';
  charge:='{"row_key":"fixture:1","event_date":"2026-04-01","competence_month":"2026-04-01","amount":321.14}';
  sources:=jsonb_build_array(
    e||'{"source_ref":"paid","signed_amount":-321.14}'::jsonb,
    e||'{"source_ref":"own","signed_amount":-551,"internal_transfer":true,"classification_basis":"posted_pix_same_owner_pending_pair"}'::jsonb,
    '{"source":"current_event","account":"Itaú","source_ref":"irpf:annual-estimate:2026","event_date":"2026-04-30","signed_amount":-150,"confidence":"documented_expected"}'::jsonb
  );
  m:=lts_month_private_v393.build(jsonb_build_object('flow',jsonb_build_object('from','2026-04-01','to','2026-04-30',
       'historical',jsonb_build_object('events',sources),'current_future',jsonb_build_object('events','[]'::jsonb))),
       jsonb_build_array(charge),date '2026-04-01',date '2026-04-30',date '2026-04-10');
  if (m#>>'{cash,total,payments}')::numeric is distinct from 471.14
     or (m#>>'{cash,realized,payments}')::numeric is distinct from 321.14
     or (m#>>'{cash,forecast,payments}')::numeric is distinct from 150
     or (m#>>'{competence,total}')::numeric is distinct from 321.14
     or m#>>'{cash,excluded,0,exclusion_reason}' is distinct from 'own_transfer'
  then raise exception 'Duplicate settlement, posting of forecast or transfer leak'; end if;
end
$qa$;
