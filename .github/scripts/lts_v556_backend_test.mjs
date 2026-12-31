import fs from 'node:fs';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite();
const migration=fs.readdirSync('supabase/migrations').find(n=>n.endsWith('_stability_review_snapshot_v556.sql'));
const sql=fs.readFileSync('supabase/migrations/'+migration,'utf8');
await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA lts_classification_private_v552;
CREATE SCHEMA lts_product_refresh_private_v415;
CREATE TABLE public.lts_read_cache_epoch_v242(singleton boolean primary key,epoch bigint);
INSERT INTO public.lts_read_cache_epoch_v242 VALUES(true,1);
CREATE TABLE public.lts_open_finance_staging(id uuid primary key,user_id uuid,resource_type text,institution_name text,description_raw text,posting_date date,signed_amount numeric,currency text,normalized_payload jsonb,raw_payload jsonb,provider_deleted_at timestamptz,sync_run_id uuid,last_seen_at timestamptz,updated_at timestamptz,raw_hash text);
CREATE TABLE public.lts_v178_review_decision(user_id uuid,source_table text,source_ref text,category_label text,beneficiary text,property_code text,decided_at timestamptz,decision_basis text);
CREATE TABLE public.card_invoices(id uuid,user_id uuid);
CREATE TABLE public.lts_card_document_supplement_v234(id uuid,user_id uuid);
CREATE TABLE public.lts_card_documentary_payment_link_v272(id uuid,user_id uuid);
CREATE TABLE public.lts_card_settlement_expense_contract_v273(payment_source_id uuid,user_id uuid);
CREATE TABLE public.lts_v229_read_cache(user_id uuid,kind text,as_of date,from_date date,to_date date,payload jsonb,refreshed_at timestamptz,source_fingerprint text,primary key(user_id,kind,as_of,from_date,to_date));
CREATE FUNCTION public.lts_browser_assert_user_v1() RETURNS uuid LANGUAGE plpgsql AS $$DECLARE u uuid:=nullif(current_setting('fixture.owner',true),'')::uuid;BEGIN IF u IS NULL THEN RAISE EXCEPTION 'Sign in';END IF;RETURN u;END$$;
CREATE FUNCTION public.lts_card_cycles_v226(uuid) RETURNS jsonb LANGUAGE sql SET search_path=public AS $$SELECT '{"complete":true,"incomplete_families":[]}'::jsonb$$;
CREATE FUNCTION public.lts_v246_invalidate_finance_cache() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN UPDATE public.lts_read_cache_epoch_v242 SET epoch=epoch+1 WHERE singleton;RETURN NULL;END$$;
CREATE TABLE fixture_config(ready boolean);INSERT INTO fixture_config VALUES(true);
CREATE FUNCTION public.lts_browser_product_v1(integer) RETURNS jsonb LANGUAGE sql SET search_path=public AS $$SELECT CASE WHEN ready THEN '{"mvp":{"dashboard":{"position":{"bank_cash":12.34}}}}'::jsonb ELSE '{"mvp":null,"source_complete":false}'::jsonb END FROM fixture_config$$;
CREATE TABLE fixture_queue(kind text,r jsonb);
CREATE FUNCTION fixture_page(k text,f date,t date,o integer,l integer) RETURNS jsonb LANGUAGE sql SET search_path=public AS $$
SELECT jsonb_build_object('ok',true,'complete',true,'from',f,'to',t,'offset',o,'next_offset',CASE WHEN o+l<(SELECT count(*) FROM fixture_queue WHERE kind=k) THEN o+l END,
 'row_count',(SELECT count(*) FROM fixture_queue WHERE kind=k),'matched_count',(SELECT count(*) FROM fixture_queue WHERE kind=k),
 'rows',coalesce((SELECT jsonb_agg(r ORDER BY r->>'source_ref') FROM (SELECT r FROM fixture_queue WHERE kind=k ORDER BY r->>'source_ref' OFFSET o LIMIT l)x),'[]'),
 'decision_keys',coalesce((SELECT jsonb_agg(r->>'decision_key') FROM fixture_queue WHERE kind=k),'[]'),
 'review_source_refs',coalesce((SELECT jsonb_agg(r->>'source_ref') FROM fixture_queue WHERE kind=k),'[]'),
 'projection_decisions',CASE WHEN k='expense' THEN jsonb_build_array(jsonb_build_object('account','Conta fictícia','source_ref','forecast-fixture','event_date',(current_date-1)::text,'signed_amount',-12.34)) ELSE '[]'::jsonb END)
$$;
CREATE FUNCTION public.lts_browser_card_review_queue_v312(date,date,integer,integer,text) RETURNS jsonb LANGUAGE sql SET search_path=public AS $$SELECT fixture_page('card',$1,$2,$3,$4)$$;
CREATE FUNCTION public.lts_browser_income_review_queue_v296(date,date,integer,integer,text) RETURNS jsonb LANGUAGE sql SET search_path=public AS $$SELECT fixture_page('income',$1,$2,$3,$4)$$;
CREATE FUNCTION public.lts_browser_expense_review_queue_v229(date,date,integer,integer,text) RETURNS jsonb LANGUAGE sql SET search_path=public AS $$SELECT fixture_page('expense',$1,$2,$3,$4)$$;
`);
await db.exec(sql);
let checks=0;
const row=async q=>(await db.query(q)).rows[0];
async function rejects(q){await assert.rejects(()=>db.query(q));checks++;}
await rejects('select public.lts_browser_review_snapshot_v556()');
await db.exec(`select set_config('fixture.owner','00000000-0000-4000-8000-000000000001',false)`);
let j=(await row('select public.lts_browser_open_v556() j')).j;
assert.equal(j.complete,true);assert.equal(j.source_complete,true);assert.equal(j.mvp.dashboard.position.bank_cash,12.34);checks+=3;
await db.exec('update fixture_config set ready=false');j=(await row('select public.lts_browser_open_v556() j')).j;
assert.equal(j.mvp,null);assert.equal(j.source_complete,false);checks+=2;
await db.exec(`insert into fixture_queue select 'card',jsonb_build_object('source_ref','fictional-card-'||n,'decision_key','fictional-purchase-'||n) from generate_series(1,52)n;
 insert into fixture_queue values('income','{"source_ref":"income-1"}'),('expense','{"source_ref":"fictional-card-1","source_table":"lts_open_finance_staging","question_kind":"classification"}'),('expense','{"source_ref":"expense-1","source_table":"fixture","question_kind":"person"}');`);
j=(await row('select public.lts_browser_review_snapshot_v556() j')).j;
assert.equal(j.complete,true);assert.equal(j.sources.card.rows.length,52);assert.equal(j.sources.card.next_offset,null);
assert.deepEqual(j.counts,{card:52,income:1,expense:1,due:1,total:55});checks+=4;
await db.exec('delete from fixture_queue');j=(await row('select public.lts_browser_review_snapshot_v556() j')).j;
assert.equal(j.counts.card,0);assert.equal(j.counts.total,1);checks+=2;
await db.exec(`insert into public.lts_open_finance_staging(id,user_id,resource_type,raw_hash) values('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','card_transaction',repeat('a',64));
 insert into public.lts_v178_review_decision values('00000000-0000-4000-8000-000000000001','lts_open_finance_staging','00000000-0000-4000-8000-000000000002','Presentes',null,null,clock_timestamp(),'explicit_owner_confirmation_chat');`);
j=(await row(`select public.lts_browser_card_receipt_v556('00000000-0000-4000-8000-000000000002',repeat('a',64)) j`)).j;
assert.equal(j.receipt.category,'Presentes');checks++;
await rejects(`select public.lts_browser_card_receipt_v556('00000000-0000-4000-8000-000000000002',repeat('b',64))`);
await db.exec(`select set_config('fixture.owner','00000000-0000-4000-8000-000000000099',false)`);
await rejects(`select public.lts_browser_card_receipt_v556('00000000-0000-4000-8000-000000000002',repeat('a',64))`);
assert.equal((await row(`select has_function_privilege('anon','public.lts_browser_card_receipt_v556(uuid,text)','EXECUTE') p`)).p,false);checks++;
const unknown=(await row(`select lts_product_refresh_private_v415.card_source_key('00000000-0000-4000-8000-000000000001') k`)).k;
await db.exec(`update public.lts_open_finance_staging set description_raw='Changed fictional source'`);
const changed=(await row(`select lts_product_refresh_private_v415.card_source_key('00000000-0000-4000-8000-000000000001') k`)).k;
assert.notEqual(unknown,changed,'unknown trigger contracts must retain full semantic-row fallback');checks++;

// Reproduce the cold-opening ordering bug without changing a production record.
await db.exec(`CREATE TABLE public.legacy_namespace(usuario_id uuid,chave text,sha256 text);
 CREATE TABLE public.lts_product_read_cache(user_id uuid primary key,payload_version text,refreshed_at timestamptz);
 INSERT INTO public.lts_product_read_cache VALUES('00000000-0000-4000-8000-000000000099','fixture',clock_timestamp());
 CREATE FUNCTION lts_product_refresh_private_v415.status(uuid) RETURNS jsonb LANGUAGE sql AS $$SELECT '{"state":"ready","request_version":1,"completed_version":1}'::jsonb$$;
 CREATE OR REPLACE FUNCTION public.lts_browser_product_v1(integer) RETURNS jsonb LANGUAGE sql SET search_path=public AS $$
 SELECT CASE WHEN EXISTS(SELECT FROM public.lts_v229_read_cache WHERE user_id=public.lts_browser_assert_user_v1() AND kind='card_completeness_v269' AND payload->>'source_epoch'=(SELECT epoch::text FROM public.lts_read_cache_epoch_v242 WHERE singleton))
 THEN '{"mvp":{"dashboard":{"position":{"bank_cash":12.34}}}}'::jsonb ELSE '{"mvp":null}'::jsonb END $$;`);
const openingMigration=fs.readdirSync('supabase/migrations').find(n=>n.endsWith('_bounded_opening_preflight_v557.sql'));
await db.exec(fs.readFileSync('supabase/migrations/'+openingMigration,'utf8'));
j=(await row('select public.lts_browser_open_v556() j')).j;
assert.equal(j.complete,true,'canonical card precheck precedes the product read');assert.equal(j.mvp.dashboard.position.bank_cash,12.34);assert.equal(j.opening.cache_hit,false);checks+=3;
j=(await row('select public.lts_browser_open_v556() j')).j;assert.equal(j.opening.cache_hit,true);checks++;
await db.exec('update public.lts_read_cache_epoch_v242 set epoch=epoch+1');
j=(await row('select public.lts_browser_open_v556() j')).j;assert.equal(j.opening.cache_hit,false,'a changed financial epoch never reuses the previous complete snapshot');checks++;

console.log(JSON.stringify({pass:true,checks,isolated_postgresql:true,production_writes:0,migration}));
await db.close();
