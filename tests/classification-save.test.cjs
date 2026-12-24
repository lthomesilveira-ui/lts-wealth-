'use strict';
// Run the production handlers with isolated, synthetic inputs and controlled acknowledgements.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');
const root = 'releases/v548/';
const review = require('../' + root + 'lts-review-read.js');
const read = file => fs.readFileSync(root + file, 'utf8');
const noop = () => {};
const tick = () => new Promise(resolve => setImmediate(resolve));
function context() {
  const events = [];
  const window = {
    parent: { LTSReviewRead: review }, LTSCategoryDisplay: {category: x => x},
    dispatchEvent: event => events.push(event.type), addEventListener: noop,
    __LTS_V178_REVIEW: {refresh: noop}, __LTS_V175_STATE: {expense: {}, monthly: {}},
    __LTS_V180_DOCUMENTARY_REFRESH: {installed:true}, __LTS_V178_REVIEW_ACTIONS: {installed:true}
  };
  const document = {
    getElementById:()=>null, querySelector:()=>null, querySelectorAll:()=>[],
    createElement:()=>({}), head:{appendChild:noop}, body:{appendChild:noop}, addEventListener:noop
  };
  return vm.createContext({
    window,document,events,BOOT:{generation:1},D:null,V:'Ações',N:{classList:{contains:()=>false}},
    S:{},CustomEvent,Event,MutationObserver:class{observe(){}},requestAnimationFrame:noop,
    queueMicrotask,setTimeout,clearTimeout,render:noop,renderNav:noop,despesas:noop,atualizacoes:noop,
    flowClassificationBadge:noop,bindFlowEditor:noop,brl:String,FLOWQ:null,FLOWLOADING:false
  });
}
function install(ctx,file) {
  const text=read(file);
  const start=text.indexOf('function runtime()');
  const end=text.indexOf('\n }\n',start);
  assert.ok(start>0&&end>start,file);
  vm.runInContext('('+text.slice(start,end+3)+')()',ctx,{filename:file});
  ctx.D={};
}
const row={key:'k',source_table:'lts_open_finance_staging',source_ref:'ref',amount:32,question_kind:'classification'};
const ok={ok:true,resolved:true,source_table:row.source_table,source_ref:row.source_ref};
function expense() {
  const ctx=context();
  install(ctx,'lts-v181-regression-closure.js');
  ctx.render=noop;
  const {commitExpense,state:{review:s}}=ctx.window.__LTS_V181_REGRESSION_CLOSURE;
  s.data={rows:[row],row_count:1,matched_count:1};
  const save=()=>commitExpense(row,'Saúde','Benjamin',null);
  return {ctx,s,save};
}
test('a lost receipt keeps the full draft, and an explicit identical retry may return an idempotent receipt',async()=>{
  const {ctx,s,save}=expense(), requests=[];
  ctx.V='Atualizações';
  ctx.S.rpc=async(name,args)=>{
    assert.equal(name,'lts_browser_expense_review_decision_v229');
    requests.push({...args});
    return requests.length===1?{error:{status:500}}:{data:{...ok,idempotent:true}};
  };
  let refresh;
  ctx.window.__LTS_V178_REVIEW.refresh=opts=>{refresh=opts;throw Error('read failed');};
  assert.equal(await save(),false);
  await tick();
  assert.equal(requests.length,1);
  assert.equal(s.data.row_count,1);
  assert.equal(s.retry.ref,row.source_ref);
  assert.equal(s.drafts.get(row.key).beneficiary,'Benjamin');
  assert.equal(s.drafts.get(row.key).category,'Saúde');
  assert.equal(s.unconfirmed,true);
  assert.equal(await save(),true);
  assert.equal(requests.length,2);
  assert.deepEqual(requests[0],requests[1]);
  assert.equal(s.data.row_count,0);
  assert.equal(s.drafts.size,0);
  assert.equal(s.unconfirmed,false);
  assert.match(s.notice,/já salva/);
  assert.equal(refresh.alreadyInvalidated,true);
  assert.equal(ctx.events.filter(e=>e==='lts:expense-classified').length,1);
});
test('a second tap, stale session or another source cannot resolve an expense',async()=>{
  const {ctx,s,save}=expense();
  let finish,calls=0;
  ctx.S.rpc=()=>new Promise(resolve=>{calls++;finish=resolve;});
  const first=save();
  assert.equal(await save(),false);
  finish({data:{...ok,source_ref:'other'}});
  assert.equal(await first,false);
  assert.equal(calls,1);
  assert.equal(s.data.row_count,1);
  const next=save();ctx.BOOT.generation++;finish({data:ok});
  assert.equal(await next,false);
  assert.equal(ctx.events.length,0);
});
test('a deadline never resubmits the writer',async()=>{
  let calls=0;
  await assert.rejects(review.once(()=>{calls++;return new Promise(()=>{});},5),/unconfirmed/);
  assert.equal(calls,1);
});
test('card replay checks the source and beneficiary, and refresh failure cannot undo a receipt',async()=>{
  const ctx=context();
  install(ctx,'lts-v312-card-review.js');
  const {commit,state}=ctx.window.__LTS_V312_CARD_REVIEW;
  const card={...row,description:'Loja',raw_hash:'hash',currency:'BRL'};
  const args=[],status={closest:()=>true,isConnected:true};
  ctx.window.__LTS_V175_STATE.expense.data={stale:true};
  ctx.window.__LTS_V178_REVIEW.refresh=async options=>{
    assert.equal(options.alreadyInvalidated,true);
    throw Error('read failed');
  };
  ctx.S.rpc=async(name,values)=>{
    args.push({...values});
    return {data:{ok:true,source_id:'ref',category:'Vestuário',beneficiary:args.length===1?'Lucas':'Benjamin',already_classified:args.length===2}};
  };
  const save=()=>commit(card,'Vestuário','Benjamin',status);
  assert.equal(await save(),false);
  assert.match(status.textContent,/Não foi possível confirmar a gravação/);
  assert.equal(args.length,1);
  assert.equal(await save(),true);
  await tick();
  assert.deepEqual(args[0],args[1]);
  assert.equal(args.length,2);
  assert.equal(state.saving.size,0);
  assert.equal(state.feedbackError,false);
  assert.equal(ctx.window.__LTS_V175_STATE.expense.data,null);
  assert.match(state.message,/já salva/);
  assert.deepEqual(ctx.events,['lts:card-classified']);
});
async function income(responses) {
  const ctx=context(),calls=[];
  install(ctx,'lts-v183-income-review.js');
  const save={focus:noop,remove(){this.removed=true;}},select={value:'Família',focus:noop},status={},close={focus:noop};
  const content={querySelector:()=>select,querySelectorAll:()=>[select]};
  const dialog={setAttribute:noop,isConnected:true,showModal:noop,querySelector:key=>({
    '.income-status':status,'.income-content':content,'.income-close':close,'.income-actions':{prepend:noop}
  })[key]};
  ctx.document.createElement=kind=>kind==='dialog'?dialog:save;
  const preview={ok:true,editable:true,token:'v1',options:['Família']};
  ctx.S.rpc=async(name,args)=>{
    calls.push({...args});
    return calls.length===1?{data:preview}:responses.shift();
  };
  await ctx.window.__LTS_V183_INCOME_REVIEW.openReceipt({source_ref:'test',source:'fake',event_date:'2026-01-01',account:'A',signed_amount:1});
  select.onchange();await save.onclick();
  return {ctx,save,select,status,calls};
}
test('a lost receipt is checked with the same read-only source, never a second write',async()=>{
  const {calls,status,save}=await income([{error:{status:500}},{data:{ok:true,editable:false,category:'Família'}}]);
  assert.equal(calls.length,3);assert.deepEqual(calls[0],calls[2]);
  assert.equal(calls.filter(x=>x.p_category).length,1);
  assert.equal(save.removed,true);assert.match(status.textContent,/salva/);
});
test('if the read also fails, the next tap only checks the receipt, and the draft is preserved',async()=>{
  const {calls,save,select}=await income([{error:{}},{error:{}},{data:{ok:true,editable:true,options:['Família'],token:'v2'}},{data:{ok:true,saved:true}}]);
  assert.equal(save.textContent,'Conferir gravação');
  await save.onclick();
  assert.equal(calls.filter(x=>x.p_category).length,1);
  assert.equal(select.value,'Família');assert.equal(save.disabled,false);
  await save.onclick();
  assert.equal(calls.at(-1).p_expected,'v2');
  assert.equal(save.removed,true);
});
test('a conflicting income choice is preserved',async()=>{
  const {calls,save,status,ctx}=await income([{error:{}},{data:{ok:true,editable:false,category:'Outra'}}]);
  assert.equal(calls.filter(x=>x.p_category).length,1);
  assert.equal(save.removed,true);
  assert.match(status.textContent,/Outra/);
  assert.equal(ctx.events.length,0);
});
