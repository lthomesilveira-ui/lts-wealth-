import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const db = new PGlite();
const owner = '00000000-0000-4000-8000-000000000001';
const migration = await readFile(new URL('../supabase/migrations/20261215180000_route_projection_decisions_once.sql',import.meta.url),'utf8');
await db.exec(`
  create table lts_product_read_cache(user_id uuid primary key,payload jsonb);
  create table lts_dashboard_cockpit_cache(user_id uuid primary key,payload jsonb);
  create table fixture(user_id uuid primary key,occurrences jsonb,positions jsonb);
  create function lts_pending_projections_v233(uuid) returns jsonb language sql as
    'select occurrences from fixture where user_id=$1';
  create function lts_updates_current_sources_v240(p_user_id uuid) returns jsonb language sql as $$
    with positions as (select positions j from fixture where user_id=p_user_id),
    pending AS (select x from jsonb_array_elements(public.lts_pending_projections_v233(p_user_id)) x)
    select jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object(
      'detail','Classificação conhecida; o pagamento desta obrigação ainda requer correspondência documental.',
      'source_ref',x->'source_ref','type','projection_payment_review','priority',1,'status','needs_confirmation',
      'event_date',x->'event_date','amount',x->'signed_amount')),'[]')) from pending
  $$;
  create function lts_dashboard_cockpit_top_actions_v1(p_user_id uuid) returns jsonb language sql as $$
    select coalesce(jsonb_agg(x),'[]') from lts_product_read_cache c,
      lateral jsonb_array_elements(c.payload#>'{updates,items}') x
    where coalesce(x->>'status','') in ('needs_confirmation','needs_review','review','missing','stale')
      and c.user_id=p_user_id
  $$;
`);
const base = {account:'Banco A',event_date:'2020-01-03',signed_amount:-10,source_ref:'estimate',confidence:'confirmed_recurring_overdue'};
const row = (source_ref,changes) => ({...base,source_ref,...changes});
const explicit = row('decision',{requires_user_decision:true});
const documentary = row('document',{confidence:'documented_open'});
const entries = [
  base, explicit, {...explicit}, documentary,
  row('alternative',{financial_event_id:'same',match_status:'ambiguous',signed_amount:10}),
  row('second-origin',{financial_event_id:'same',match_status:'ambiguous',signed_amount:10}),
  row('other-day',{...explicit,source_ref:'decision',event_date:'2020-01-04'}),
  row('other-bank',{...explicit,source_ref:'decision',account:'Banco B'}),
  row('same-day',{...documentary,source_ref:'same-day',event_date:'2020-01-05'}),
  row('no-position',{...documentary,source_ref:'no-position',account:'Banco B'}),
  row('uncertain-bank',{...documentary,source_ref:'uncertain-bank',account:'Banco C'}),
  row('settled',{...explicit,source_ref:'settled',bank_confirmed:true}),
  row('suppressed',{...explicit,source_ref:'suppressed',is_suppressed:true}),
  row('excluded',{...explicit,source_ref:'excluded',excluded:true}),
  row('incomplete',{...explicit,source_ref:'incomplete',signed_amount:null})
];
const positions = [{bank:'Banco A',as_of:'2020-01-06T01:00:00Z'},
  {bank:'Banco C',as_of:'2020-01-10T10:00:00Z'},{bank:'Banco C',as_of:'2020-01-10T11:00:00Z'}];
const old = {type:'projection_payment_review',status:'needs_confirmation',priority:1,source_ref:'estimate'};
const other = {type:'maintenance',status:'needs_review',priority:2};
const info = {type:'position',status:'informational'};
const cache = {unchanged:{contract:77},updates:{items:[old,other,info],unchanged:true}};
await db.query('insert into fixture values($1,$2,$3)',[owner,JSON.stringify(entries),JSON.stringify(positions)]);
await db.query('insert into lts_product_read_cache values($1,$2)',[owner,cache]);
await db.query('insert into lts_dashboard_cockpit_cache values($1,$2)',[owner,{work:{top_actions:[old,other]},unchanged:true}]);
async function verify(){
  const {rows:[r]} = await db.query(`select c.payload product,k.payload cockpit,
    lts_pending_projections_v233(c.user_id) occurrences,
    lts_updates_current_sources_v240(c.user_id)->'items' decisions
    from lts_product_read_cache c join lts_dashboard_cockpit_cache k using(user_id)`);
  assert.deepEqual(r.occurrences,entries,'Original obligations must stay intact');
  assert.equal(r.decisions.length,5,'One decision per source, date and account, after checking evidence');
  assert.equal(r.decisions.filter(x=>x.source_ref==='estimate').length,0);
  assert.equal(r.decisions.filter(x=>x.source_ref==='decision').length,3);
  const doc = r.decisions.find(x=>x.source_ref==='document');
  assert.deepEqual([doc.account,doc.event_date,doc.amount],['Banco A','2020-01-03',-10]);
  assert.match(doc.detail,/Confirme se fez o pagamento/);
  const ambiguous = r.decisions.find(x=>x.source_ref==='alternative');
  assert.match(ambiguous.detail,/mais de um lançamento.*Confirme se recebeu/);
  assert.deepEqual(r.cockpit,{work:{top_actions:[other]},unchanged:true},'Legacy priority list must not mirror the canonical payment panel');
  assert.deepEqual(r.product.unchanged,cache.unchanged);
  const {items,actionable_count,urgent_count,pending_count,unchanged} = r.product.updates;
  assert.deepEqual(items,[other,info,...r.decisions]);
  assert.deepEqual([pending_count,actionable_count,urgent_count,unchanged],[7,6,5,true]);
}
await assert.rejects(verify(),/decision per source/);
await db.exec(migration);
await verify();
await db.exec(migration);
await verify();
await db.close();
console.log('Projection decisions, legacy cockpit de-duplication, balances, forecast retention and repeat deployment passed.');
