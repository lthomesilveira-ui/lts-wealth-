import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const db = new PGlite();
const owner = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
const bill = '00000000-0000-4000-8000-000000000010';
const debit = '00000000-0000-4000-8000-000000000011';
const receipt = '00000000-0000-4000-8000-000000000012';
const localInvoice = '00000000-0000-4000-8000-000000000013';
const exec = (s, args = []) => db.query(s, args);
const transaction = async (change, check) => {
  await db.exec('begin');
  try { await change(); await check(); } finally { await db.exec('rollback'); }
};

await db.exec(await read('tests/fixtures/card-budget-gap-setup.sql'));
await db.exec(`
  create table public.lts_fact_confirmation(user_id uuid,source_ref text,event_date date,signed_amount numeric,account text,confirmation_source text);
  create table public.card_invoices(id uuid,user_id uuid,card_name text,reference_month date,amount numeric,due_date date);
  create table public.lts_open_finance_staging(id uuid,user_id uuid,resource_type text,provider_deleted_at timestamptz,currency text,signed_amount numeric,posting_date date,normalized_payload jsonb,institution_name text,institution_code text,provider_account_ref text);
  create table public.lts_access_audit(user_id uuid,action text,meta jsonb);
`);
const migration = await read('supabase/migrations/20261207224000_reconcile_card_review_evidence.sql');
await db.exec(migration.slice(0, migration.indexOf('do $install$')));
const old = await read('supabase/migrations/20261112020933_respect_card_budget_gap_terms.sql');
await db.exec(old.slice(old.indexOf('CREATE OR REPLACE FUNCTION lts_projection_private_v412.card_budget_exempt_periods_v1'), old.indexOf('\nDO $migration$')));
await db.exec(migration.slice(migration.indexOf('do $budget$'), migration.indexOf('do $coverage$')));
const proof = async () => (await exec("select * from lts_projection_private_v412.confirmed_invoice_cash($1,'2023-01-01','2023-01-31')",[owner])).rows.length;
await exec("insert into card_invoices values ($1,$2,'card_c6','2023-01-01',100,'2023-01-09')",[localInvoice,owner]);
await exec("insert into lts_fact_confirmation values ($1,'card_c6|2023-01','2023-01-09',-100,'C6','bank_and_issuer_posted')",[owner]);
const invoice = {card_name:'card_c6',last4:'1234',item_id:'connector',due_date:'2023-01-07',payments:[{id:'p',valueType:'OTHER_PAYMENT',currencyCode:'BRL',amount:100,paymentDate:'2023-01-09T00:00:00Z'}]};
for (const [id,kind,amount,date,account,payload] of [[bill,'invoice',100,'2023-01-07','card',invoice],[debit,'transaction',-100,'2023-01-09','checking',{status:'POSTED',item_id:'connector'}],[receipt,'card_transaction',100,'2023-01-09','card',{status:'POSTED',item_id:'connector'}]]) {
  await exec("insert into lts_open_finance_staging values($1,$2,$3,null,'BRL',$4,$5,$6,'C6','bank',$7)",[id,owner,kind,amount,date,JSON.stringify(payload),account]);
}
await exec("insert into lts_access_audit values($1,'card_payment_bank_and_issuer_confirmed',$2)",[owner,JSON.stringify({invoice:localInvoice,invoice_source:bill,bank_source:debit,issuer_payment:receipt})]);
assert.equal(await proof(),1,'Weekend due and issuer evidence identify one payment');
for (const [query,args] of [
  ["update lts_open_finance_staging set signed_amount=99 where id=$1",[receipt]],
  ["update lts_open_finance_staging set user_id=$1 where id=$2",[other,debit]],
  ["update lts_open_finance_staging set provider_deleted_at=now() where id=$1",[bill]],
  ["update lts_open_finance_staging set normalized_payload=jsonb_set(normalized_payload,'{status}','\"PENDING\"') where id=$1",[debit]],
  ["update lts_open_finance_staging set normalized_payload=jsonb_set(normalized_payload,'{payments}',(normalized_payload->'payments')||(normalized_payload->'payments')) where id=$1",[bill]],
  ["update card_invoices set due_date='2023-01-10'",[]]
]) await transaction(()=>exec(query,args),async()=>assert.equal(await proof(),0));
await transaction(async()=>{
  await exec("update lts_open_finance_staging set normalized_payload=jsonb_set(normalized_payload,'{payments,0,valueType}','\"FULL_PAYMENT\"') where id=$1",[bill]);
  await db.exec('truncate lts_access_audit');
},async()=>assert.equal(await proof(),1,'Explicit full settlement also requires the local confirmation'));
const rule = {series_key:'card_c6',description:'card_c6',card_family:'c6',source_kind:'card_invoice',method:'history_total_budget',direction:'expense',active:false,account:'C6',disabled_reason:'owner_removed_generic_card_provision',disabled_on:'2023-01-01',decision_ref:'fixture:owner'};
await exec('insert into test_policy values($1,$2)',[owner,JSON.stringify({rules:[rule]})]);
await exec("insert into test_known values($1,'card_c6','2023-02-01','2023-02-07',100,false,false,true,'[\"fixture:invoice\"]')",[owner]);
const raw = {dia:'2023-03-07',valor:100,desc:'card_c6',conta:'C6',efeito:'saida'};
await exec('insert into evento_base values($1,17,$2)',[owner,JSON.stringify(raw)]);
const months = async()=> (await exec("select to_char(period_start,'YYYY-MM') m from lts_projection_private_v412.card_budget_exempt_periods_v1($1,'2023-01-15','2023-04-30') order by 1",[owner])).rows.map(row=>row.m);
assert.deepEqual(await months(),['2023-04'],'Known invoices and unreviewed raw obligations stay expected');
await exec(`insert into lts_projection_replacement_rule(user_id,description_exact,account_exact,date_from,date_to,active,action,replacement_source,source_table,evidence) values($1,'card_c6','C6','2023-03-07','2023-03-07',true,'suppress_legacy','owner_confirmation','evento_base',$2)`,[owner,JSON.stringify({kind:'owner_authorized_forecast_policy',source_ref:'evento_base:17',original:raw,existing_installments_preserved:true})]);
assert.deepEqual(await months(),['2023-03','2023-04']);
await transaction(()=>exec("update evento_base set dados=jsonb_set(dados,'{valor}','150')"),async()=>assert.deepEqual(await months(),['2023-04']));
await transaction(()=>exec("update test_policy set payload=jsonb_set(payload,'{rules,0,decision_ref}','null')"),async()=>assert.deepEqual(await months(),[]));

await db.exec(`create table test_expense_item(user_id uuid,source_ref text,source_table text,amount numeric,event_date date,coverage_mode text);
create function public.lts_expense_rows_pre_categories_v290(uuid,date,date)
returns setof test_expense_item language sql stable as $$select * from public.test_expense_item where user_id=$1 and event_date between $2 and $3$$;`);
const expensesMigration = await read('supabase/migrations/20261207224500_exclude_only_itemized_settlements.sql');
await db.exec(expensesMigration.slice(0,expensesMigration.indexOf('do $install$')));
const components = [{source_ref:'part-one',source_table:'staging',amount:80},{source_ref:'part-two',source_table:'document',amount:20}];
await exec("insert into lts_access_audit values($1,'reviewed_invoice_expense_components_v1',$2)",[owner,JSON.stringify({invoice_source:bill,bank_source:debit,items_on:'2023-01-01',components})]);
for (const item of components) await exec("insert into test_expense_item values($1,$2,$3,$4,'2023-01-01','card_observed_documented')",[owner,item.source_ref,item.source_table,item.amount]);
const excluded = async()=> (await exec("select * from lts_projection_private_v412.itemized_invoice_settlements($1,'2023-01-09','2023-01-09')",[owner])).rows.length;
assert.equal(await excluded(),1,'Payment-day-only search verifies all items from their own date');
for (const [change,args] of [
  ["delete from test_expense_item where source_ref='part-two'",[]],
  ["update test_expense_item set amount=79 where source_ref='part-one'",[]],
  ["insert into test_expense_item select * from test_expense_item where source_ref='part-two'",[]],
  ["update test_expense_item set user_id=$1 where source_ref='part-two'",[other]],
  ["update test_expense_item set coverage_mode='bank_observed_individual'",[]],
  ["delete from lts_fact_confirmation",[]]
]) await transaction(()=>exec(change,args),async()=>assert.equal(await excluded(),0,'Incomplete or ambiguous composition preserves the bank row'));

await db.close();
console.log('Passed issuer, duplicate, ownership, timing and recurring-budget regression cases.');
