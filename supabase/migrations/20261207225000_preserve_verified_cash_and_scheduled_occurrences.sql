-- Preserve the bank debit in cash views when invoice confirmation retires its forecast.
-- Also recognize exact, active edits to existing scheduled legacy occurrences.
do $cash$
declare src text; patched text; anchor text;
begin
 src:=pg_get_functiondef('public.lts_corrected_cashflow_fix86_v4(uuid,date,date)'::regprocedure);
 if position('posted_card_cash_v1' in src)=0 then
   anchor:='union all
select o.* from operated_current o';
   patched:=replace(src,anchor,$part$
union all
select s.posting_date,s.institution_name,s.description_raw,s.signed_amount,
       'open_finance'::text,s.id::text,'bank_posted'::text,'assigned'::text,
       null::int,s.posting_date,false
from public.lts_open_finance_staging s
where s.user_id=p_user_id and s.resource_type='transaction' and s.provider_deleted_at is null
  and s.currency='BRL' and s.signed_amount<0 and s.normalized_payload->>'status'='POSTED'
  and s.posting_date between p_from and least(p_to,current_date)
  and exists (
     select 1 from lts_projection_private_v412.confirmed_invoice_cash(p_user_id,p_from,p_to) posted_card_cash_v1
     join public.lts_access_audit a on a.user_id=p_user_id and a.action='card_payment_bank_and_issuer_confirmed'
       and a.meta->>'invoice_source'=posted_card_cash_v1.bill_id::text
     where a.meta->>'bank_source'=s.id::text and posted_card_cash_v1.cash_day=s.posting_date
       and posted_card_cash_v1.cash_amount=-s.signed_amount)
  and not exists(select 1 from base b where b.event_date=s.posting_date
    and public.lts_v178_norm(b.account)=public.lts_v178_norm(s.institution_name)
    and b.signed_amount=s.signed_amount)
  and not exists(select 1 from operated_current o where o.event_date=s.posting_date
    and public.lts_v178_norm(o.account)=public.lts_v178_norm(s.institution_name)
    and o.signed_amount=s.signed_amount)
$part$||anchor);
   if patched=src then raise exception 'Missing cash reader anchor';end if;
   execute patched;
 end if;
end;$cash$;

do $scheduled$
declare src text; patched text; anchor text;
begin
 src:=pg_get_functiondef('public.lts_future_bank_identity_v293(uuid,uuid)'::regprocedure);
 if position('exact_edited_bank_occurrence' in src)>0 then return;end if;
 anchor:='SELECT coalesce(public.lts_future_bank_identity_v290(p_user_id,p_staging_id),''{}'')||coalesce((';
 patched:=replace(src,anchor,$part$
, original_identity AS MATERIALIZED (
   SELECT public.lts_future_bank_identity_v290(p_user_id,p_staging_id) j
), edited_occurrence AS MATERIALIZED (
   SELECT o.dados#>>'{bank_schedule,source_ref}' source_ref,s.posting_date,s.signed_amount,s.institution_name
   FROM s JOIN public.projecao_op o ON o.usuario_id=s.user_id AND o.dados#>>'{bank_schedule,staging_id}'=s.id::text
   WHERE s.resource_type='transaction' AND s.provider_deleted_at IS NULL
     AND s.normalized_payload->>'status'='PENDING' AND s.posting_date>current_date
     AND o.dados->>'tipo'='valor' AND o.dados->>'status'='ativa' AND o.dados->>'escopo'='ocorrencia'
     AND nullif(o.dados->>'revertidaEm','') IS NULL AND o.dados#>>'{bank_schedule,raw_hash}'=s.raw_hash
     AND o.dados->>'dia'=s.posting_date::text AND o.dados#>'{depois,valor}'=to_jsonb(abs(s.signed_amount))
     AND (SELECT j->>'kind' FROM original_identity)='scheduled_obligation'
     AND (SELECT j->>'represented_in_flow' FROM original_identity)='false'
     AND NOT EXISTS(SELECT 1 FROM confirmed)
), verified_occurrence AS MATERIALIZED (
   SELECT f.source_ref,f.description FROM edited_occurrence e
   CROSS JOIN LATERAL public.lts_corrected_cashflow_fix86_v4(p_user_id,e.posting_date,e.posting_date) f
   WHERE f.source='legacy_fix86' AND f.source_ref=e.source_ref AND f.signed_amount=e.signed_amount
     AND public.lts_v178_norm(f.account)=public.lts_v178_norm(e.institution_name)
)
SELECT coalesce((SELECT j FROM original_identity),'{}')||coalesce((
 SELECT jsonb_build_object('basis','exact_edited_bank_occurrence','represented_in_flow',true,
     'projection_ref',min(source_ref),'projection_description',min(description),'realization_confirmed',false)
 FROM verified_occurrence HAVING count(*)=1),'{}')||coalesce((
$part$);
 if src=patched then raise exception 'Missing schedule reader anchor';end if;
 execute patched;
end;$scheduled$;
