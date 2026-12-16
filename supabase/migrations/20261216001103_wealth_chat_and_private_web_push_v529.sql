-- LTS Wealth: private conversation and opt-in notifications. No financial writes.
create schema lts_inbox_v529;
revoke all on schema lts_inbox_v529 from public,anon,authenticated,service_role;
grant usage on schema lts_inbox_v529 to authenticated,service_role;
create table lts_inbox_v529.history(
  uid uuid not null references auth.users(id) on delete cascade, id uuid not null,
  seq bigint generated always as identity, role text not null check(role in ('user','assistant')),
  body text not null check(char_length(body) between 1 and 1400), at timestamptz not null default clock_timestamp(),
  primary key(uid,id)
);
create index history_recent_v529 on lts_inbox_v529.history(uid,seq desc);
create table lts_inbox_v529.config (
 singleton boolean primary key default true check(singleton), vapid_public text,
 vault_id uuid, last_epoch bigint, last_scan timestamptz, scan_ok boolean, next_scan timestamptz
);
insert into lts_inbox_v529.config default values;
create table lts_inbox_v529.devices(
 id uuid primary key default gen_random_uuid(), uid uuid not null references auth.users(id) on delete cascade,
 fingerprint text not null unique, subscription jsonb not null,
 created timestamptz not null default now(), updated timestamptz not null default now(),
 first_notice boolean not null default true, last_status int, accepted timestamptz, shown timestamptz,
 failures integer not null default 0, next_try timestamptz not null default now()
);
create index devices_owner_v529 on lts_inbox_v529.devices(uid);
create table lts_inbox_v529.seen(
 device_id uuid not null references lts_inbox_v529.devices(id) on delete cascade, k text not null,
 noticed timestamptz not null default now(), primary key(device_id,k)
);
create table lts_inbox_v529.tickets(
 id uuid primary key default gen_random_uuid(), digest text not null unique, device_id uuid references lts_inbox_v529.devices(id) on delete cascade,
 items text[] not null, made timestamptz not null default now(), claimed timestamptz, finished timestamptz,
 http_status int, request_id bigint, receipt_hash text unique, displayed timestamptz
);
create index tickets_device_v529 on lts_inbox_v529.tickets(device_id,made desc);
alter table lts_inbox_v529.history enable row level security;
alter table lts_inbox_v529.config enable row level security;
alter table lts_inbox_v529.devices enable row level security;
alter table lts_inbox_v529.seen enable row level security;
alter table lts_inbox_v529.tickets enable row level security;
revoke all on all tables in schema lts_inbox_v529 from public,anon,authenticated,service_role;
revoke all on all sequences in schema lts_inbox_v529 from public,anon,authenticated,service_role;
create function lts_inbox_v529.conversation(p_append jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=public.lts_browser_assert_user_v1(); m jsonb;
begin
 if auth.uid() is null or u is distinct from auth.uid() then raise insufficient_privilege; end if;
 if p_append is not null then
   if jsonb_typeof(p_append)<>'array' or jsonb_array_length(p_append)>6 then raise exception 'Invalid batch';end if;
   for m in select value from jsonb_array_elements(p_append) loop
     if jsonb_typeof(m->'text') is distinct from 'string' or btrim(m->>'text')='' then raise exception 'Invalid message'; end if;
     insert into lts_inbox_v529.history(uid,id,role,body)
     values (u,(m->>'id')::uuid,m->>'role',m->>'text') on conflict (uid,id) do nothing;
   end loop;
   delete from lts_inbox_v529.history h where h.uid=u and h.seq <
     (select seq from lts_inbox_v529.history where uid=u order by seq desc offset 199 limit 1);
 end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'role',role,'text',body,'at',at) order by seq),'[]')
  from (select * from lts_inbox_v529.history where uid=u order by seq desc limit 60) h);
end $$;
create function public.lts_chat_history_v529(p_append jsonb default null) returns jsonb
 language sql security invoker set search_path='' as $$select lts_inbox_v529.conversation(p_append)$$;
create function lts_inbox_v529.device_settings(p_action text,p_device jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=public.lts_browser_assert_user_v1(); ep text:=p_device->>'endpoint';
 f text:=encode(sha256(convert_to(ep,'UTF8')),'hex'); pub text;
 d lts_inbox_v529.devices%rowtype;
begin
 if auth.uid() is null or u is distinct from auth.uid() or u is distinct from public.lts_open_finance_pilot_owner_v1() then raise insufficient_privilege; end if;
 select vapid_public into pub from lts_inbox_v529.config where singleton;
 if p_action='off' then
  delete from lts_inbox_v529.devices where uid=u and fingerprint=f;
 elsif p_action='on' then
  if pub is null or p_device->>'vapid' is distinct from pub then raise exception 'Push key changed'; end if;
  if ep is null or length(ep)>2048 or ep!~'^https://(web\.push\.apple\.com/|fcm\.googleapis\.com/(fcm/send|wp)/|updates\.push\.services\.mozilla\.com/wpush/v2/)[A-Za-z0-9_:-]{16,}={0,2}$'
      or coalesce(p_device#>>'{keys,p256dh}','')!~'^B[A-Za-z0-9_-]{86}$'
      or coalesce(p_device#>>'{keys,auth}','')!~'^[A-Za-z0-9_-]{22}$' then raise exception 'Invalid subscription';end if;
  perform pg_advisory_xact_lock(hashtext('lts_inbox.devices'),hashtext(u::text));
  if (select count(*) from lts_inbox_v529.devices where uid=u and fingerprint<>f)>=8 then raise exception 'Too many devices';end if;
  insert into lts_inbox_v529.devices(uid,fingerprint,subscription)
  values(u,f,jsonb_build_object('endpoint',ep,'keys',jsonb_build_object('p256dh',p_device#>>'{keys,p256dh}','auth',p_device#>>'{keys,auth}')))
  on conflict(fingerprint) do update set subscription=excluded.subscription,updated=now(),failures=0,next_try=now()
  where devices.uid=excluded.uid;
  update lts_inbox_v529.config set next_scan=null where singleton;
 elsif p_action is distinct from 'status' then raise exception 'Invalid action';
 end if;
 select * into d from lts_inbox_v529.devices where uid=u and fingerprint=f;
 return jsonb_build_object('key',pub,'enabled',d.id is not null,'accepted',d.accepted,'shown',d.shown,'failures',d.failures);
end $$;
create function public.lts_chat_device_v529(p_action text,p_device jsonb default null) returns jsonb
 language sql security invoker set search_path='' as $$select lts_inbox_v529.device_settings(p_action,p_device)$$;
-- The same identity and exclusions as the three readers, without retrieving suggestions,
-- product models, auth tokens or amounts. Do not consume the separate daily-review queue.
create function lts_inbox_v529.source_keys(u uuid, origin text) returns setof text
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
  return query select x->>'review_key' from lts_income_private.review_rows_v340(u,date '2013-10-10',current_date)x
    where public.lts_v178_norm(x->>'category') in ('','a classificar','classificacao pendente','sem categoria','nao identificado','—');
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

-- A single-use random dispatch token is minted inside Postgres. No persistent key in cron, browser or source.
create function lts_inbox_v529.enqueue(device uuid, keys_to_notice text[]) returns bigint
language plpgsql set search_path='' as $$
declare cap text:=encode(extensions.gen_random_bytes(32),'hex'); req bigint;
begin
 select net.http_post(url:='https://tadhkamnwtsbdozwkyut.supabase.co/functions/v1/lts-wealth-push',
    body:=jsonb_build_object('dispatch',cap),headers:=jsonb_build_object('Content-Type','application/json'),
    timeout_milliseconds:=25000) into req;
 insert into lts_inbox_v529.tickets(digest,device_id,items,request_id)
   values(encode(sha256(convert_to(cap,'UTF8')),'hex'),device,keys_to_notice,req);
 return req;
end $$;
create function lts_inbox_v529.tick() returns void
language plpgsql set search_path='' set timezone='America/Sao_Paulo' set jit=off as $$
declare u uuid; rev bigint; c lts_inbox_v529.config%rowtype; d record;
 origin text; batch text[]:='{}'; found_keys text[]; take_keys text[]; complete boolean:=true; retry_needed boolean:=false;
begin
 if not pg_try_advisory_xact_lock(4529,529) then return;end if;
 select * into c from lts_inbox_v529.config where singleton;
 delete from lts_inbox_v529.tickets where made<now()-interval '3 days';
 if c.vapid_public is null or not exists(select from lts_inbox_v529.devices) then return;end if;
 u:=public.lts_open_finance_pilot_owner_v1();
 select epoch into rev from public.lts_read_cache_epoch_v242 where singleton;
 -- A lost callback is retried with bounded backoff and a fresh queue read.
 update lts_inbox_v529.tickets set finished=now() where displayed is not null and finished is null and made<now()-interval '3 min';
 with stale as (update lts_inbox_v529.tickets set finished=now(),http_status=0
   where displayed is null and device_id is not null and finished is null and made<now()-interval '3 min' returning device_id)
 update lts_inbox_v529.devices set failures=failures+1,last_status=0,
    next_try=now()+make_interval(mins=>least(360,5*(1<<least(failures,6))))
  where id in(select device_id from stale);
 select exists(select from lts_inbox_v529.devices where uid=u and next_try<=now() and failures>0) into retry_needed;
 if not retry_needed and c.last_epoch=rev and c.last_scan::date=current_date and c.next_scan>now() then return; end if;
 if not exists(select from lts_inbox_v529.devices where uid=u and next_try<=now()) then return;end if;
 foreach origin in array array['income','expense','card','projection'] loop
  begin
   select array_agg(distinct encode(sha256(convert_to(origin||':'||k,'UTF8')),'hex')) into found_keys
    from lts_inbox_v529.source_keys(u,origin) k where length(k)>0;
   batch:=batch||coalesce(found_keys,array[]::text[]);
  exception when others then
    complete:=false; raise warning 'Wealth push read deferred % %',origin,sqlstate;
  end;
 end loop;
 if rev is distinct from (select epoch from public.lts_read_cache_epoch_v242 where singleton) then return;end if;
 for d in select id,first_notice from lts_inbox_v529.devices where uid=u and next_try<=now() for update loop
  if exists (select 1 from lts_inbox_v529.tickets where device_id=d.id and finished is null) then continue; end if;
  select coalesce(array_agg(distinct x),'{}') into take_keys from unnest(batch) x
   where not exists(select from lts_inbox_v529.seen s where s.device_id=d.id and s.k=x);
  if cardinality(take_keys)>0 or d.first_notice then
    perform lts_inbox_v529.enqueue(d.id,take_keys);
  else
    update lts_inbox_v529.devices set failures=0 where id=d.id and failures>0;
  end if;
 end loop;
 update lts_inbox_v529.config set last_scan=now(),last_epoch=rev,scan_ok=complete,
   next_scan=now()+(case when complete then interval '1 hour' else interval '5 minutes' end)
   where singleton;
end $$;
-- Only service_role can claim one ticket. Bootstrap generates the signing key inside the Edge function.
create function lts_inbox_v529.delivery(p_op text,p_token text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare ticket lts_inbox_v529.tickets%rowtype; f text:=encode(sha256(convert_to(p_token,'UTF8')),'hex');
 c lts_inbox_v529.config%rowtype; device lts_inbox_v529.devices%rowtype; code integer;
begin
 if coalesce(auth.role(),'')<>'service_role' or p_token is null or p_token!~'^[a-f0-9]{64}$' then raise insufficient_privilege;end if;
 if p_op='shown' then
   update lts_inbox_v529.tickets set displayed=now() where receipt_hash=f and displayed is null and made>=now()-interval '2 hours'
    returning * into ticket;
   if found then
    insert into lts_inbox_v529.seen(device_id,k) select ticket.device_id,k from unnest(ticket.items) k on conflict do nothing;
    update lts_inbox_v529.devices set shown=now(),first_notice=false,failures=0,next_try=now() where id=ticket.device_id;
   end if;
   return jsonb_build_object('saved',ticket.id is not null);
 end if;
 select * into ticket from lts_inbox_v529.tickets where digest=f and made>now()-interval '2 minutes' and finished is null for update;
 if not found then raise insufficient_privilege;end if;
 if p_op='take' and ticket.claimed is null then
  update lts_inbox_v529.tickets set claimed=now() where id=ticket.id;
  if ticket.device_id is null then return '{"bootstrap":true}'; end if;
  select * into strict c from lts_inbox_v529.config where singleton;
  select * into strict device from lts_inbox_v529.devices where id=ticket.device_id;
  if device.uid is distinct from public.lts_open_finance_pilot_owner_v1() or coalesce(p_data->>'receipt','')!~'^[0-9a-f]{64}$'
   then raise insufficient_privilege; end if;
  update lts_inbox_v529.tickets set receipt_hash=encode(sha256(convert_to(p_data->>'receipt','UTF8')),'hex') where id=ticket.id;
  return jsonb_build_object('subscription',device.subscription,'type',case when cardinality(ticket.items)>0 then 'pending' else 'active' end,
    'vapid',jsonb_build_object('publicKey',c.vapid_public,'privateKey',
       (select decrypted_secret from vault.decrypted_secrets where id=c.vault_id)));
 elsif p_op='init' and ticket.claimed is not null and ticket.device_id is null then
   if coalesce(p_data->>'publicKey','')!~'^B[A-Za-z0-9_-]{86}$' or coalesce(p_data->>'privateKey','')!~'^[A-Za-z0-9_-]{43}$' then raise exception 'Bad signing keys';end if;
   update lts_inbox_v529.config set vapid_public=p_data->>'publicKey',
      vault_id=vault.create_secret(p_data->>'privateKey','wealth_push_v529_signing','Web Push VAPID')
    where singleton and vault_id is null;
   update lts_inbox_v529.tickets set finished=now(),http_status=204 where id=ticket.id;
 elsif p_op='finish' and ticket.claimed is not null and ticket.device_id is not null then
   code:=coalesce((p_data->>'status')::integer,0);
   update lts_inbox_v529.tickets set finished=now(),http_status=code where id=ticket.id;
   if code in (404,410) then
    delete from lts_inbox_v529.devices where id=ticket.device_id;
   elsif code between 200 and 299 or ticket.displayed is not null then
    insert into lts_inbox_v529.seen(device_id,k) select ticket.device_id,k from unnest(ticket.items) k on conflict do nothing;
    update lts_inbox_v529.devices set first_notice=false,accepted=now(),failures=0,next_try=now(),last_status=code where id=ticket.device_id;
   else
    update lts_inbox_v529.devices set failures=failures+1,last_status=code,
       next_try=now()+make_interval(secs=>greatest(least(86400,coalesce((p_data->>'retryAfter')::int,0)),300*(1<<least(failures,6))))
       where id=ticket.device_id;
   end if;
 else raise insufficient_privilege;
 end if;
 return '{"ok":true}';
end $$;
create function public.lts_push_delivery_v529(p_op text,p_token text,p_data jsonb) returns jsonb
 language sql security invoker set search_path='' as $$select lts_inbox_v529.delivery(p_op,p_token,p_data)$$;
revoke all on all functions in schema lts_inbox_v529 from public,anon,authenticated,service_role;
revoke all on function public.lts_chat_history_v529(jsonb),public.lts_chat_device_v529(text,jsonb),public.lts_push_delivery_v529(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function lts_inbox_v529.conversation(jsonb),lts_inbox_v529.device_settings(text,jsonb),
 public.lts_chat_history_v529(jsonb),public.lts_chat_device_v529(text,jsonb) to authenticated;
grant execute on function lts_inbox_v529.delivery(text,text,jsonb),public.lts_push_delivery_v529(text,text,jsonb) to service_role;
notify pgrst,'reload schema';

