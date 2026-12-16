CREATE OR REPLACE FUNCTION lts_inbox_v529.tick()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
 SET "TimeZone" TO 'America/Sao_Paulo'
 SET jit TO 'off'
AS $function$
declare u uuid; rev bigint; review_rev bigint; source_guard jsonb; c lts_inbox_v529.config%rowtype; d record;
 origin text; batch text[]:='{}'; found_keys text[]; take_keys text[]; complete boolean:=true; retry_needed boolean:=false;
begin
 if not pg_try_advisory_xact_lock(4529,529) then return;end if;
 select * into c from lts_inbox_v529.config where singleton;
 delete from lts_inbox_v529.tickets where made<now()-interval '3 days';
 if c.vapid_public is null then return;end if;
 u:=public.lts_open_finance_pilot_owner_v1();
 select epoch into rev from public.lts_read_cache_epoch_v242 where singleton;
 select revision into review_rev from lts_product_refresh_private_v415.review_input_epoch_v465 where singleton;
 -- Prepare only the exact private review already in use today. No subscription means
 -- no dispatch, external call, financial write, new queue or collection of user activity.
 if not exists(select from lts_inbox_v529.devices where uid=u) then
  if c.warm_day=current_date and c.warm_epoch=rev and c.warm_review_rev=review_rev then return;end if;
  if not exists(select from public.lts_v229_read_cache x where x.user_id=u and x.kind='expense_review_pending_v450'
          and x.as_of=current_date and x.from_date=date '2013-10-10' and x.to_date=current_date) then return;end if;
  if exists(select from lts_product_refresh_private_v415.queue q where q.user_id=u and q.state in ('pending','running')) then return;end if;
  source_guard:=lts_product_refresh_private_v415.review_guard_v450(u);
  if source_guard is null then return;end if;
  if not exists(select from public.lts_v229_read_cache x where x.user_id=u and x.kind='expense_review_pending_v450'
       and x.as_of=current_date and x.from_date=date '2013-10-10' and x.to_date=current_date
       and x.source_fingerprint='expense-review-v450:'||md5(source_guard::text)
       and x.payload->'guard'=source_guard and jsonb_typeof(x.payload->'rows')='array'
       and x.payload->>'digest'=md5((x.payload->'rows')::text)) then
    perform 1 from lts_product_refresh_private_v415.expense_review_pending_v450(u,date '2013-10-10',current_date);
  end if;
  update lts_inbox_v529.config set warm_day=current_date,warm_epoch=rev,warm_review_rev=review_rev where singleton;
  return;
 end if;
 -- A lost callback is retried with bounded backoff and a fresh queue read.
 update lts_inbox_v529.tickets set finished=now() where displayed is not null and finished is null and made<now()-interval '3 min';
 with stale as (update lts_inbox_v529.tickets set finished=now(),http_status=0
   where displayed is null and device_id is not null and finished is null and made<now()-interval '3 min' returning device_id)
 update lts_inbox_v529.devices set failures=failures+1,last_status=0,
    next_try=now()+make_interval(mins=>least(360,5*(1<<least(failures,6))))
  where id in(select device_id from stale);
 select exists(select from lts_inbox_v529.devices where uid=u and next_try<=now() and failures>0) into retry_needed;
 if not retry_needed and c.last_epoch=rev and c.scan_review_rev=review_rev and c.last_scan::date=current_date and c.next_scan>now() then return; end if;
 if not exists(select from lts_inbox_v529.devices where uid=u and next_try<=now()) then return;end if;
 -- A new classification can invalidate multiple readers at once. Defer a notification
 -- while the current calculation owns the queues. Retry the group on the next tick.
 if exists(select from lts_product_refresh_private_v415.queue q where q.user_id=u
     and q.state in ('pending','running') and q.request_version>q.completed_version) then return; end if;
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
 -- A new classification can invalidate multiple readers at once. Defer a notification
 -- while the current calculation owns the queues. Retry the group on the next tick.
 if exists(select from lts_product_refresh_private_v415.queue q where q.user_id=u
     and q.state in ('pending','running') and q.request_version>q.completed_version) then return; end if;
 -- Defer the first partial pass. A single unavailable source may not block
 -- independently verified pending items indefinitely.
 if not complete and c.scan_ok is distinct from false then
   update lts_inbox_v529.config set scan_ok=false,next_scan=null where singleton;
   return;
 end if;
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
 update lts_inbox_v529.config set last_scan=now(),last_epoch=rev,scan_review_rev=review_rev,scan_ok=complete,
   next_scan=now()+(case when complete then interval '1 hour' else interval '5 minutes' end)
   where singleton;
end $function$
;
