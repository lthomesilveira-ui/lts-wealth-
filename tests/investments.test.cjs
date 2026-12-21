'use strict';
// Synthetic balances only. No browser, network or user data.
const assert = require('node:assert/strict');
require('../releases/v542/applications.js');
const {composition,positionTotals,projectDays} = globalThis.LTSApplications;
const today='2026-05-04', tomorrow='2026-05-05', yesterday='2026-05-03';
const legacy={name:'CDB Banco Exemplo',amount_brl:55.18,bank_status:'POSTED',
  application_date:'2026-05-01',source_date:today,liquidity_confirmed:false};
const cash={as_of:today,cash:100,d0:12.30,brokerage_available:3.12,available_total:115.42,reported_cdb:legacy};
const columns=Object.freeze({saldo_final:100,liq_d0_1_recurso:12.30,saldo_apos_d0_1:112.30,
  saldo_apos_rsu:115.42,saldo_apos_fgts:135.42,saldo_apos_fgts_documental:null,
  d0_composition:Object.freeze({complete:true,available_brl:'12.30'})});
const row=Object.freeze({date:today,fix86_columns:columns});
const next={date:tomorrow,fix86_columns:{...columns,liq_d0_1_recurso:10,saldo_apos_d0_1:110,
  saldo_apos_rsu:113.12,saldo_apos_fgts:133.12,d0_composition:{complete:true,available_brl:10}}};
const prev={...row,date:yesterday}, history={...row,historical:true};
function project(data,rows=[row],complete=true) {
  return projectDays(rows,{__LTS_V178_STATE:{cash:{data}},__LTS_V178_REVIEW:{cashComplete:()=>complete}});
}
function read(data) { return composition(data,data.d0,today); }

// V540 compatibility. The marker now covers every product, including legacy CDBs.
const days=project(cash,[prev,history,row,next]);
assert.equal(days[0],prev);
assert.equal(days[1],history);
assert.deepEqual(days[2].fix86_columns,{...columns,liq_d0_1_recurso:67.48,saldo_apos_d0_1:167.48,
  saldo_apos_rsu:170.60,saldo_apos_fgts:190.60,investment_projection_cents:5518});
assert.equal(days[3].fix86_columns.saldo_apos_d0_1,165.18);
assert.deepEqual(project(cash,days),days);
assert.equal(read(cash).total,6748);
assert.deepEqual(positionTotals(cash),{combined:17060,immediate:11542});
for(const change of [{liq_d0_1_recurso:null},{d0_composition:{complete:false}},{d0_composition:{has_anchor:true}},
    {liq_d0_1_recurso:67.48},{liq_d0_1_recurso:67.48,d0_composition:null},
    {cdb_projection_cents:5518},{investment_projection_cents:5518}]) {
  const original={...row,fix86_columns:{...columns,...change}};
  assert.equal(project(cash,[original])[0],original);
}
for(const change of [{bank_status:'REVERSED'},{source_date:tomorrow},{liquidity_confirmed:true}]) {
  assert.equal(project({...cash,reported_cdb:{...legacy,...change}})[0],row);
}
assert.equal(project(cash,[row],false)[0],row);

// A bank position replaces the old principal. Only part of its net balance is redeemable.
const bank={key:'a',name:legacy.name,term:'D0',bank_status:'ACTIVE',basis:'net',source_date:today,
  amount_brl:50.03,available_brl:16.77,short_brl:16.77,immediate_brl:16.77};
const fund={...bank,key:'b',name:'Fundo Aurora',term:'D1',amount_brl:'20.09',
  available_brl:'20.09',short_brl:'20.09',immediate_brl:0};
const note={key:'c',name:'RDB Leste',term:'D0/D1',bank_status:'POSTED',basis:'principal',
  source_date:today,application_date:yesterday,amount_brl:10.35,available_brl:null,short_brl:10.35,immediate_brl:0};
const locked={...bank,key:'d',name:'LCI Sul',term:'locked',due_date:'2028-10-06',
  amount_brl:9.53,available_brl:0,short_brl:0,immediate_brl:0};
const bond={...locked,key:'e',name:'Debênture Norte',term:'other',basis:'gross',amount_brl:3,available_brl:null};
const positions=[bank,fund,note,locked,bond];
const book={positions,total_brl:93,short_brl:47.21,immediate_brl:16.77,review_count:1};
const portfolio={...cash,investment_book:book};
const original=structuredClone(portfolio);
const result=read(portfolio);
assert.deepEqual(result.positions.map(p=>p.name),positions.map(p=>p.name));
assert.deepEqual(result.short.map(p=>p.short),[1677,2009,1035]);
assert.deepEqual(result.other.map(p=>p.amount-p.short),[3326,953,300]);
assert.equal(result.principal+result.otherTotal,9300);
assert.equal(result.total,5951);
assert.equal(result.review,1);
assert.deepEqual(positionTotals(portfolio),{combined:16263,immediate:13219});
const projected=project(portfolio,[row,next]);
assert.deepEqual(projected[0].fix86_columns,{...columns,liq_d0_1_recurso:59.51,saldo_apos_d0_1:159.51,
  saldo_apos_rsu:162.63,saldo_apos_fgts:182.63,investment_projection_cents:4721});
assert.equal(projected[1].fix86_columns.liq_d0_1_recurso,57.21);
assert.deepEqual(project(portfolio,projected),projected);
assert.deepEqual(portfolio,original);
assert.equal(composition(portfolio,cash.d0,yesterday),null);
assert.equal(positionTotals({...portfolio,available_total:115.43}),null);
const unknown={...portfolio,d0:null};
assert.equal(read(unknown).total,null);
assert.equal(positionTotals(unknown),null);
assert.equal(project(unknown)[0],row);

// Following a partial redemption the remaining balance replaces the entire prior snapshot.
const remaining={...bank,amount_brl:5.23,available_brl:5.23,short_brl:5.23,immediate_brl:5.23};
const partial={...cash,investment_book:{positions:[remaining],total_brl:5.23,short_brl:5.23,immediate_brl:5.23,review_count:0}};
assert.deepEqual(positionTotals(partial),{combined:12065,immediate:12065});
assert.equal(project(partial)[0].fix86_columns.investment_projection_cents,523);
// An empty authoritative book after full redemption must not restore the stale CDB.
for (const [holdings,total] of [[[],0],[[locked],9.53]]) {
  const data={...cash,investment_book:{positions:holdings,total_brl:total,short_brl:0,immediate_brl:0,review_count:0}};
  assert.equal(read(data).otherTotal,Math.round(total*100));
  assert.equal(read(data).principal,0);
  assert.equal(positionTotals(data),null);
  assert.equal(project(data)[0],row);
}

// Bad books fail closed, even when the legacy response is still present.
function reject(change) {
  const data={...cash,investment_book:{...book,...change}};
  assert.equal(read(data),null,JSON.stringify(change));
  assert.equal(positionTotals(data),null);
  assert.equal(project(data)[0],row);
}
for (const change of [{positions:null},{total_brl:93.01},{short_brl:47.20},{immediate_brl:16.76},{review_count:-1}]) reject(change);
for (const change of [{key:fund.key},{name:'  '},{amount_brl:null},{amount_brl:''},{amount_brl:0},
    {source_date:tomorrow},{application_date:tomorrow},{source_date:'2026-02-30'},{short_brl:null},
    {term:'locked'},{term:'D1'},{basis:'gross'},{available_brl:null},{available_brl:16.76}]) {
  reject({positions:[{...bank,...change},fund,note,locked,bond]});
}
console.log('V542 investment balances, redemptions, integrity and projections verified.');
