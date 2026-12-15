-- Decision routing only. The pending occurrence and the bank ledger remain authoritative.
DO $route$
DECLARE
  reader text := pg_get_functiondef('public.lts_updates_current_sources_v240(uuid)'::regprocedure);
  cockpit text := pg_get_functiondef('public.lts_dashboard_cockpit_top_actions_v1(uuid)'::regprocedure);
  old_pending text := $old$pending AS (select x from jsonb_array_elements(public.lts_pending_projections_v233(p_user_id)) x)$old$;
  new_pending text := $new$pending AS (
    select distinct on (coalesce(nullif(x->>'financial_event_id',''),x->>'source_ref'),x->>'event_date',x->>'account') x
    from jsonb_array_elements(public.lts_pending_projections_v233(p_user_id)) with ordinality as q(x,seq)
    where nullif(x->>'source_ref','') is not null and nullif(x->>'account','') is not null
      and x->>'event_date' ~ '^\d{4}-\d{2}-\d{2}$' and x->>'signed_amount' is not null
      and coalesce(x->>'bank_confirmed','false')<>'true'
      and coalesce(x->>'is_suppressed','false')<>'true' and coalesce(x->>'excluded','false')<>'true'
      and (x->'requires_user_decision'='true'::jsonb or x->>'match_status'='ambiguous' or (
        (x->>'confidence' in ('documented_scheduled','documented_expected','documented_open') or x->>'source'='card_invoice')
        and x->>'event_date'<to_char(current_date,'YYYY-MM-DD')
        and (select count(*)=1 and bool_and(to_char((pos->>'as_of')::timestamptz at time zone 'America/Sao_Paulo','YYYY-MM-DD')>x->>'event_date'
                  and (pos->>'as_of')::timestamptz<=current_timestamp)
             from positions,lateral jsonb_array_elements(positions.j) pos where pos->>'bank'=x->>'account')
      ))
    order by coalesce(nullif(x->>'financial_event_id',''),x->>'source_ref'),x->>'event_date',x->>'account',seq
  )$new$;
  old_detail text := $old$'detail','Classificação conhecida; o pagamento desta obrigação ainda requer correspondência documental.',$old$;
  new_detail text := $new$'account',x->'account','detail',
    (case when x->>'match_status'='ambiguous' then 'Há mais de um lançamento possível no banco. '
          else 'O banco ainda não confirmou esta movimentação. ' end) ||
    (case when (x->>'signed_amount')::numeric>0 then 'Confirme se recebeu o valor.' else 'Confirme se fez o pagamento.' end),$new$;
  old_where text := $old$where coalesce(x->>'status','') in ('needs_confirmation','needs_review','review','missing','stale')$old$;
  new_where text := old_where || $new$
    and coalesce(x->>'type','')<>'projection_payment_review'$new$;
BEGIN
  if strpos(reader,new_pending)=0 or strpos(reader,new_detail)=0 then
    if length(reader)-length(replace(reader,old_pending,''))<>length(old_pending)
       or length(reader)-length(replace(reader,old_detail,''))<>length(old_detail) then
      raise exception 'Unrecognized payment decision source';
    end if;
    execute replace(replace(reader,old_pending,new_pending),old_detail,new_detail);
  end if;
  if strpos(cockpit,new_where)=0 then
    if length(cockpit)-length(replace(cockpit,old_where,''))<>length(old_where) then
      raise exception 'Unrecognized priority list';
    end if;
    execute replace(cockpit,old_where,new_where);
  end if;
END;
$route$;

-- Replace only cached projection reviews. Retain other items and their counters.
WITH changed AS MATERIALIZED (
  select c.user_id,c.payload->'updates' old_updates, public.lts_updates_current_sources_v240(c.user_id)->'items' fresh_items
  from public.lts_product_read_cache c
  where c.payload#>'{updates,items}' @> '[{"type":"projection_payment_review"}]'
), rows_to_keep AS (
  select c.user_id, item, seq from changed c,
    lateral jsonb_array_elements(c.old_updates->'items') with ordinality as a(item,seq)
  where item->>'type' is distinct from 'projection_payment_review'
  union all
  select c.user_id, item, jsonb_array_length(c.old_updates->'items')+seq from changed c,
    lateral jsonb_array_elements(c.fresh_items) with ordinality as a(item,seq)
  where item->>'type'='projection_payment_review'
), counts AS (
  select c.user_id,coalesce(jsonb_agg(r.item order by r.seq) filter (where r.item is not null),'[]') items,
    count(r.item) total,count(*) filter(where r.item->>'status' not in ('informational','guarded','resolved','current')) actionable,
    count(*) filter(where r.item->>'status' not in ('informational','guarded','resolved','current') and r.item->>'priority'='1') urgent
  from changed c left join rows_to_keep r using(user_id) group by c.user_id
)
update public.lts_product_read_cache dest set payload=jsonb_set(dest.payload,'{updates}',
  c.old_updates||jsonb_build_object('items',n.items,'pending_count',n.total,'actionable_count',n.actionable,'urgent_count',n.urgent))
from changed c join counts n using(user_id)
where dest.user_id=c.user_id and dest.payload->'updates'=c.old_updates;

update public.lts_dashboard_cockpit_cache c set payload=jsonb_set(c.payload,'{work,top_actions}',
  public.lts_dashboard_cockpit_top_actions_v1(c.user_id),false)
where c.payload#>'{work,top_actions}' @> '[{"type":"projection_payment_review"}]';
