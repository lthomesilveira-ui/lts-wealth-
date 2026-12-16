-- The background reader is private, restricted to the registered owner.
-- Same v340 receipt matching and exclusions. No decisions, tokens or browser context.
create function lts_inbox_v529.income_keys() returns setof text
language plpgsql set search_path='' set timezone='America/Sao_Paulo' set jit=off as $$
declare p_user_id uuid:=public.lts_open_finance_pilot_owner_v1();
 p_from date:=date '2013-10-10'; p_to date:=current_date;
begin
 if p_user_id is null then return; end if;
 return query WITH anchors AS MATERIALIZED(
  SELECT institution bank,max((metadata->>'balance_as_of')::date) dt FROM public.accounts
  WHERE user_id=p_user_id AND is_active AND metadata->>'evidence_sha256' IS NOT NULL
  AND institution IN('Itaú','Bradesco','C6') AND(metadata->>'balance_as_of')::date<current_date GROUP BY institution
 ),positions AS MATERIALIZED(SELECT public.lts_open_finance_checking_positions_v1(p_user_id) p),
 history AS MATERIALIZED(
  SELECT public.lts_flow_classification_decision_v1(p_user_id,to_jsonb(r)) x
  FROM public.lts_historical_effective_cash_v5(p_user_id,p_from,p_to)r
  WHERE r.signed_amount>0
 ),bank AS MATERIALIZED(
  SELECT s.*,a.bank FROM public.lts_bank_posted_rows_v231(p_user_id)s JOIN anchors a
  ON a.bank=CASE s.institution_code WHEN '341' THEN 'Itaú' WHEN '237' THEN 'Bradesco' WHEN '336' THEN 'C6' END
  WHERE s.signed_amount>0 AND s.posting_date>a.dt AND s.posting_date BETWEEN p_from AND p_to
  AND EXISTS(SELECT 1 FROM positions,jsonb_array_elements(p)x WHERE x->>'bank'=a.bank
   AND x#>>'{payload,provider_account_id}'=s.normalized_payload->>'provider_account_id' AND s.occurred_at<=(x->>'as_of')::timestamptz)
  AND NOT EXISTS(SELECT 1 FROM public.lts_v229_documentary_match dm WHERE dm.user_id=p_user_id
   AND dm.staging_id=s.id AND dm.bank=a.bank AND dm.signed_amount=s.signed_amount AND dm.canonical_date<=a.dt
   AND EXISTS(SELECT 1 FROM public.financial_events fe WHERE fe.user_id=p_user_id
    AND(fe.id::text=dm.source_ref OR fe.legacy_id=dm.source_ref) AND fe.event_date=dm.canonical_date AND fe.amount=dm.signed_amount))
 ),matches AS MATERIALIZED(
  SELECT b.id,h.x FROM bank b JOIN history h ON h.x->>'account'=b.bank
  AND(h.x->>'event_date')::date=b.posting_date AND(h.x->>'signed_amount')::numeric=b.signed_amount
  AND(h.x->>'open_finance_id'=b.id::text
   OR lower(trim(h.x->>'description'))=lower(trim(b.description_raw))
   OR public.lts_documented_bank_event_identity_v242(p_user_id,b.id,h.x)
   OR EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(b.normalized_payload#>'{reconciliation,candidates}','[]'))z
    WHERE z->>'ref' IN(h.x->>'source_ref',(h.x->>'source')||':'||(h.x->>'source_ref'))))
 ),kept AS MATERIALIZED(
  SELECT h.x FROM history h LEFT JOIN anchors a ON a.bank=h.x->>'account'
  WHERE NOT coalesce((h.x->>'internal_transfer')::boolean,false)
  AND NOT coalesce((h.x->>'excluded_from_spend')::boolean,false)
  AND NOT EXISTS(SELECT 1 FROM matches m WHERE m.x=h.x)
  AND((h.x->>'event_date')::date<=coalesce(a.dt,p_to)
   OR coalesce(h.x->>'confidence','') NOT IN('legacy_projection_adjusted','documented_scheduled','documented_expected','documented_open','documented_projected_snapshot'))
  AND NOT EXISTS(SELECT 1 FROM public.financial_events f WHERE f.user_id=p_user_id AND f.is_projection
   AND h.x->>'source' IN('current_event','financial_events','confirmed_fact')
   AND(h.x->>'source_ref') IN(f.id::text,f.legacy_id,'financial_events:'||f.id::text))
 ),own AS MATERIALIZED(SELECT * FROM lts_income_private.own_credits_v296(p_user_id,p_from,p_to)),
 received AS MATERIALIZED(
  SELECT jsonb_build_object('source','open_finance','source_ref',b.id,'open_finance_id',b.id,
   'event_date',b.posting_date,'account',b.bank,'description',b.description_raw,'signed_amount',b.signed_amount,
   'bank_confirmed',true,'internal_transfer',false,'excluded_from_spend',false,
   'category',coalesce(k.c->>'category',
    (SELECT min(m.x->>'category') FROM matches m WHERE m.id=b.id HAVING count(*)=1),'A classificar')) x
  FROM bank b LEFT JOIN LATERAL(SELECT public.lts_bank_known_classification_v231(p_user_id,b.id)c OFFSET 0)k ON true
  WHERE NOT EXISTS(SELECT 1 FROM own o WHERE o.credit_id=b.id)
  AND NOT EXISTS(SELECT 1 FROM matches m WHERE m.id=b.id AND(
   coalesce((m.x->>'internal_transfer')::boolean,false) OR coalesce((m.x->>'excluded_from_spend')::boolean,false)))
  AND b.description_raw NOT ILIKE '%RESGATE COFRINH%'
  AND NOT public.lts_bank_own_global_return_v1(p_user_id,b.id)
  AND public.lts_bank_fgts_combined_receipt_v261(p_user_id,b.id) IS NULL
 ),original AS MATERIALIZED(
  SELECT x FROM kept UNION ALL SELECT x FROM received
 ),mapped AS MATERIALIZED(
  SELECT x,lts_income_private.category_v296(p_user_id,x->>'description',x->>'category') category,
   CASE WHEN x->>'source'='open_finance' OR x->>'open_finance_id' IS NOT NULL THEN 'lts_open_finance_staging'
    WHEN x->>'source'='legacy_fix86' AND x->>'source_ref' ~ '^evento_base:[0-9]+$' THEN 'evento_base'
    WHEN x->>'source'='current_event' THEN 'daily_flow_documentary_bridge' ELSE x->>'source' END source_table,
   CASE WHEN x->>'open_finance_id' IS NOT NULL THEN x->>'open_finance_id'
    WHEN x->>'source'='legacy_fix86' AND x->>'source_ref' ~ '^evento_base:[0-9]+$' THEN split_part(x->>'source_ref',':',2)
    ELSE x->>'source_ref' END source_ref FROM original
 ),review_mapped AS MATERIALIZED(
  SELECT DISTINCT ON(source_table,source_ref,x->>'event_date',x->>'account') * FROM mapped
  ORDER BY source_table,source_ref,x->>'event_date',x->>'account',x::text
 )
 select m.source_table||':'||m.source_ref||':'||(m.x->>'event_date') from review_mapped m
 where public.lts_v178_norm(m.category) in ('','a classificar','classificacao pendente','sem categoria','nao identificado','—');
end $$;
revoke all on function lts_inbox_v529.income_keys() from public,anon,authenticated,service_role;
create or replace function lts_inbox_v529.source_keys(u uuid, origin text) returns setof text
language plpgsql set search_path='' set timezone='America/Sao_Paulo' set jit=off as $$
declare bank_dates jsonb;
begin
 if origin='card' then
  return query with series as materialized (select * from lts_product_refresh_private_v415.card_series_v526(u))
  select distinct coalesce('purchase:'||s.purchase_key,'source:'||(x.item->>'source_ref'))
   from public.lts_card_pending_sources_v312(u) x join public.lts_open_finance_staging raw
    on raw.id=(x.item->>'source_ref')::uuid and raw.user_id=u
    left join series s on s.source_id=(x.item->>'source_ref')::uuid
   where (x.item->>'event_date')::date between date '2013-10-10' and current_date;
 elsif origin='expense' then
  return query select r.row_key::text
  from lts_product_refresh_private_v415.expense_review_pending_v450(u,date '2013-10-10',current_date) r
  where r.identity_status='pending' and not (r.source_table='lts_open_finance_staging'
   and (coalesce(r.management_group,'')<>'Moradia — imóvel a confirmar' and coalesce(r.property_component,'')<>'A revisar'
     and public.lts_v178_norm(coalesce(r.category,'')) in ('','a classificar','nao identificado','sem categoria','—'))
   and exists(select from public.lts_open_finance_staging s
    where s.id::text=r.source_ref and s.user_id=u and s.resource_type='card_transaction'
    and s.provider_deleted_at is null and s.raw_hash ~ '^[0-9a-f]{64}$' and s.signed_amount<0));
 elsif origin='income' then
  if u=public.lts_open_finance_pilot_owner_v1() then
   return query select k from lts_inbox_v529.income_keys() k;
  end if;
 elsif origin='projection' then
  begin bank_dates:=public.lts_open_finance_checking_positions_v1(u);
  exception when raise_exception then
    if sqlerrm not in ('checking account positions incomplete, ambiguous or invalid','normalized checking balance differs from bank source') then raise;end if;
    bank_dates:='[]';
  end;
  return query select x->>'occurrence_key' from jsonb_array_elements(
    lts_cash_private_v505.projection_decisions(public.lts_pending_projections_v233(u),bank_dates,current_timestamp)) x;
 end if;
end $$;


-- A device has to opt in before the job can read the queues or send any push.
select cron.schedule('lts_wealth_push_v529','*/5 * * * *', $job$select lts_inbox_v529.tick();$job$);

