import {readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const packages=createRequire(process.env.LTS_TEST_PACKAGE_JSON||new URL('../audit_tools/package.json',import.meta.url));
let db;
if(process.env.LTS_TEST_POSTGRES_URL){
 const {Pool}=packages('pg');const pool=new Pool({connectionString:process.env.LTS_TEST_POSTGRES_URL});
 db={exec:(sql)=>pool.query(sql),query:(sql,args)=>pool.query(sql,args),close:()=>pool.end()};
}else{const {PGlite}=packages('@electric-sql/pglite');db=new PGlite();}
const checks=[];
await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE SCHEMA lts_classification_private_v552;
 CREATE TABLE public.lts_category_catalog(user_id uuid,category text,active boolean);
 CREATE TABLE public.lts_open_finance_staging(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,
 resource_type text DEFAULT 'card_transaction',posting_date date,signed_amount numeric,currency text DEFAULT 'BRL',
 description_raw text,institution_name text,normalized_payload jsonb,raw_payload jsonb DEFAULT '{}',
 raw_hash text DEFAULT repeat('a',64),provider_deleted_at timestamptz);
 CREATE TABLE public.lts_v178_review_decision(user_id uuid,source_table text,source_ref text,beneficiary text,
 property_code text,category_label text,decision_basis text,decided_at timestamptz,
 PRIMARY KEY(user_id,source_table,source_ref));
 INSERT INTO auth.users VALUES('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
 INSERT INTO public.lts_category_catalog VALUES
 ('11111111-1111-4111-8111-111111111111','Presentes',true),
 ('11111111-1111-4111-8111-111111111111','Despesas Organon',true),
 ('11111111-1111-4111-8111-111111111111','Ifood',true);`);
await db.exec(await readFile(process.env.LTS_MEMORY_SQL||new URL('./owner_memory_v555.sql',import.meta.url),'utf8'));
const owner='11111111-1111-4111-8111-111111111111';
async function scalar(sql,args=[]){return (await db.query(sql,args)).rows[0]?.v;}
async function answer({merchant='TEST CANDY',date='2026-10-20',amount=17.25,kind='product_last4',card='latam',last4='7044',category='Presentes'}={}){
 return scalar(`INSERT INTO lts_classification_private_v552.owner_answer_v555(user_id,merchant,merchant_key,purchase_date,amount,card_kind,card_key,last4,category,confirmation_source,evidence)
 VALUES($1,$2,lts_classification_private_v552.answer_text_key_v555($2),$3,$4,$5,$6,$7,$8,'fixture-owner-confirmation','{"synthetic":true}') RETURNING id v`,[owner,merchant,date,amount,kind,card,last4,category]);
}
async function source({merchant='TEST CANDY',date='2026-10-20',amount=17.25,user=owner,issuer='Itaú',card='LATAM PASS VISA',last4='7044',raw={},status='PENDING',currency='BRL',deleted=null,type='card_transaction'}={}){
 return scalar(`INSERT INTO public.lts_open_finance_staging(user_id,description_raw,posting_date,signed_amount,institution_name,normalized_payload,raw_payload,currency,provider_deleted_at,resource_type)
 VALUES($1,$2,$3,-$4::numeric,$5,$6::jsonb,$7::jsonb,$8,$9,$10) RETURNING id v`,[user,merchant,date,amount,issuer,JSON.stringify({card_name:card,last4,status}),JSON.stringify(raw),currency,deleted,type]);
}
const count=()=>scalar(`SELECT count(*)::int v FROM public.lts_v178_review_decision WHERE category_label IS NOT NULL`);
async function check(name,fn){await fn();checks.push({name,pass:true});}
const aid=await answer();
for(const [name,args] of [
 ['wrong merchant',{merchant:'OTHER CANDY'}],['wrong date',{date:'2026-10-21'}],['wrong value',{amount:17.26}],
 ['wrong card',{card:'VISA AETERNUM'}],['wrong final',{last4:'9222'}],['foreign owner',{user:'22222222-2222-4222-8222-222222222222'}],
 ['foreign currency',{currency:'USD'}],['deleted source',{deleted:'2026-10-21T12:00Z'}],['bank cash is not a purchase',{type:'transaction'}],
 ['invalid explicit purchase date',{raw:{creditCardMetadata:{purchaseDate:'2026-99-99'}}}],
 ['raw final contradicts normalized',{raw:{creditCardMetadata:{cardNumber:'9222'}}}],
 ['purchase day mismatch',{raw:{creditCardMetadata:{purchaseDate:'2026-10-19'}}}],['provider state unknown',{status:'UNKNOWN'}]
 ])await check(name,async()=>{await source(args);assert.equal(await count(),0);});
let sid;
await check('one exact imported card purchase applies owner answer',async()=>{sid=await source();assert.equal(await count(),1);
 assert.equal(await scalar('SELECT category_label v FROM public.lts_v178_review_decision WHERE source_ref=$1',[sid]),'Presentes');
 assert.equal(await scalar('SELECT applied_source_id v FROM lts_classification_private_v552.owner_answer_v555 WHERE id=$1',[aid]),sid);});
await check('classification does not rewrite value/date/description/card',async()=>{const s=(await db.query('SELECT * FROM public.lts_open_finance_staging WHERE id=$1',[sid])).rows[0];
 assert.equal(Number(s.signed_amount),-17.25);assert.equal(s.description_raw,'TEST CANDY');assert.equal(s.normalized_payload.last4,'7044');assert.equal(s.posting_date.toISOString().slice(0,10),'2026-10-20');});
await check('replay does not create a second classification or application receipt',async()=>{for(let i=0;i<3;i++)await db.query('UPDATE public.lts_open_finance_staging SET raw_payload=raw_payload WHERE id=$1',[sid]);
 assert.equal(await count(),1);assert.equal(await scalar("SELECT count(*)::int v FROM lts_classification_private_v552.owner_answer_event_v555 WHERE answer_id=$1 AND event='applied'",[aid]),1);});
await check('same identity arriving twice never classifies a second source',async()=>{const other=await source();assert.equal(await scalar('SELECT count(*)::int v FROM public.lts_v178_review_decision WHERE source_ref=$1',[other]),0);assert.equal(await count(),1);});
await check('undo restores only classification and preserves source',async()=>{await db.query('SELECT lts_classification_private_v552.revoke_answer_v555($1)',[aid]);assert.equal(await count(),0);
 assert.equal(await scalar('SELECT count(*)::int v FROM public.lts_open_finance_staging WHERE id=$1',[sid]),1);
 assert.equal(await scalar('SELECT active v FROM lts_classification_private_v552.owner_answer_v555 WHERE id=$1',[aid]),false);});
let xaid,xsid;
await check('corporate answer stays Despesas Organon, never Combustível',async()=>{xaid=await answer({merchant:'TEST POSTO',amount:19.13,kind:'issuer',card:'xp',last4:'',category:'Despesas Organon'});
 xsid=await source({merchant:'TEST POSTO',amount:19.13,issuer:'XP',card:'XP VISA',last4:'9000'});assert.equal(await scalar('SELECT category_label v FROM public.lts_v178_review_decision WHERE source_ref=$1',[xsid]),'Despesas Organon');});
await check('same merchant/date/amount on Bradesco is not XP',async()=>{let s=await source({merchant:'TEST POSTO',amount:19.13,issuer:'Bradesco',card:'VISA AETERNUM',last4:'9222'});
 assert.equal(await scalar('SELECT count(*)::int v FROM public.lts_v178_review_decision WHERE source_ref=$1',[s]),0);});
for(let i=0;i<5;i++)await check(`Ifood exact value/date key ${i+1}`,async()=>{const amount=10+i/10,date=i<3?'2026-10-25':'2026-10-24';
 await answer({merchant:'IFD*IFOOD',date,amount,kind:'issuer',card:'xp',last4:'',category:'Ifood'});
 const s=await source({merchant:'IFD*IFOOD',date,amount,issuer:'XP'});
 assert.equal(await scalar('SELECT category_label v FROM public.lts_v178_review_decision WHERE source_ref=$1',[s]),'Ifood');});
await check('explicit purchase date uses Brazil civil day',async()=>{await answer({merchant:'TIMEZONE TEST',date:'2026-10-19',amount:8.12,kind:'issuer',card:'xp',last4:'',category:'Ifood'});
 const s=await source({merchant:'TIMEZONE TEST',date:'2026-10-20',amount:8.12,issuer:'XP',raw:{creditCardMetadata:{purchaseDate:'2026-10-20T01:00:00Z'}}});
 assert.equal(await scalar('SELECT category_label v FROM public.lts_v178_review_decision WHERE source_ref=$1',[s]),'Ifood');});
await check('existing conflicting classification is preserved',async()=>{const a=await answer({merchant:'CONFLICT TEST',amount:8.13,kind:'issuer',card:'xp',last4:'',category:'Ifood'});
 const s=await source({merchant:'CONFLICT TEST',amount:8.13,issuer:'Bradesco'});
 await db.query(`INSERT INTO public.lts_v178_review_decision(user_id,source_table,source_ref,category_label) VALUES($1,'lts_open_finance_staging',$2,'Presentes')`,[owner,s]);
 await db.query("UPDATE public.lts_open_finance_staging SET institution_name='XP' WHERE id=$1",[s]);
 assert.equal(await scalar('SELECT category_label v FROM public.lts_v178_review_decision WHERE source_ref=$1',[s]),'Presentes');
 assert.equal(await scalar('SELECT status v FROM lts_classification_private_v552.owner_answer_v555 WHERE id=$1',[a]),'conflict');});
await check('undo refuses to overwrite a later owner correction',async()=>{await db.query("UPDATE public.lts_v178_review_decision SET category_label='Presentes' WHERE source_ref=$1",[xsid]);
 await assert.rejects(()=>db.query('SELECT lts_classification_private_v552.revoke_answer_v555($1)',[xaid]),/later classification/);
 assert.equal(await scalar('SELECT category_label v FROM public.lts_v178_review_decision WHERE source_ref=$1',[xsid]),'Presentes');});
await check('preexisting duplicate sources cause no application',async()=>{const a=await answer({merchant:'DUPLICATE TEST',amount:8.14,kind:'issuer',card:'xp',last4:'',category:'Ifood'});
 const s1=await source({merchant:'DUPLICATE TEST',amount:8.14,issuer:'Bradesco'}),s2=await source({merchant:'DUPLICATE TEST',amount:8.14,issuer:'Bradesco'});
 await db.query('ALTER TABLE public.lts_open_finance_staging DISABLE TRIGGER owner_answer_import_v555');
 await db.query("UPDATE public.lts_open_finance_staging SET institution_name='XP' WHERE id=ANY($1::uuid[])",[[s1,s2]]);
 await db.query('ALTER TABLE public.lts_open_finance_staging ENABLE TRIGGER owner_answer_import_v555');
 let result=await scalar('SELECT lts_classification_private_v552.apply_answer_to_source_v555($1) v',[s1]);assert.equal(result.status,'ambiguous');
 assert.equal(await scalar('SELECT count(*)::int v FROM public.lts_v178_review_decision WHERE source_ref=ANY($1::text[])',[[s1,s2]]),0);});
await check('private tables and helpers inaccessible to client roles',async()=>{for(const role of ['anon','authenticated','service_role']){
 assert.equal(await scalar("SELECT has_table_privilege($1,'lts_classification_private_v552.owner_answer_v555','SELECT') v",[role]),false);
 assert.equal(await scalar("SELECT has_function_privilege($1,'lts_classification_private_v552.apply_answer_to_source_v555(uuid)','EXECUTE') v",[role]),false);}});
await check('RLS enabled on both new private tables',async()=>assert.equal(await scalar("SELECT count(*)::int v FROM pg_class WHERE oid IN('lts_classification_private_v552.owner_answer_v555'::regclass,'lts_classification_private_v552.owner_answer_event_v555'::regclass) AND relrowsecurity"),2));
const report={checked_at:new Date().toISOString(),engine:process.env.LTS_TEST_POSTGRES_URL?'Native PostgreSQL (isolated, not owner browser acceptance)':'PGlite PostgreSQL (isolated, not owner browser acceptance)',production_writes:0,pass:true,checks};
await writeFile(process.env.LTS_MEMORY_RESULT||new URL('./owner_memory_test_results.json',import.meta.url),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
await db.close();
