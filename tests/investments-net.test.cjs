'use strict';
// The bank's net balance and its withdrawal limit can move independently.
const assert=require('node:assert/strict');
require('../releases/v543/applications.js');
const {composition,positionTotals,projectDays}=globalThis.LTSApplications;
const today='2026-04-08';
const purchase={name:'Título Exemplo',amount_brl:400,bank_status:'POSTED',application_date:'2026-04-02',
  source_date:'2026-04-03',liquidity_confirmed:false};
const cash={cash:500,d0:20,brokerage_available:1,available_total:521,as_of:today,reported_cdb:purchase};
const read=c=>composition(c,c.d0,c.as_of);
const base={key:'alpha',name:purchase.name,basis:'net',bank_status:'ACTIVE',source_date:today,
  term:'D0',amount_brl:402.53,available_brl:402.53,short_brl:402.53,immediate_brl:402.53};
function report(changes){
  const p={...base,...changes};
  return {...cash,investment_book:{positions:[p],total_brl:p.amount_brl,short_brl:p.short_brl,immediate_brl:p.immediate_brl,review_count:0}};
}
const row={date:today,fix86_columns:{liq_d0_1_recurso:20,saldo_final:500,saldo_apos_d0_1:520,saldo_apos_rsu:521}};
const project=(c,rows=[row])=>projectDays(rows,{__LTS_V178_STATE:{cash:{data:c}},__LTS_V178_REVIEW:{cashComplete:()=>true}});
assert.equal(read(cash).short[0].net,null);
assert.equal(read(cash).short[0].amount,40000);
assert.equal(read(report({})).short[0].net,40253);
assert.equal(read(report({})).total,42253);
assert.equal(project(report({}))[0].fix86_columns.saldo_apos_d0_1,922.53);
const partial=report({available_brl:302.53,immediate_brl:302.53,short_brl:302.53});
assert.equal(read(partial).short[0].net,40253);
assert.equal(read(partial).short[0].short,30253);
assert.equal(read(partial).otherTotal,10000);
assert.deepEqual(positionTotals(partial),{immediate:82353,combined:82353});
assert.deepEqual(project(partial,project(partial)),project(partial));
const later=report({amount_brl:403.32,term:'D1',available_brl:null,immediate_brl:0,short_brl:403.32});
assert.equal(read(later).short[0].net,40332);
assert.deepEqual(positionTotals(later),{combined:92432,immediate:52100});
const gross=report({basis:'gross',immediate_brl:0,available_brl:null});
assert.equal(read(gross).short[0].net,null);
assert.equal(read(report({bank_status:'POSTED',application_date:purchase.application_date})),null);
assert.equal(read(report({basis:'principal',immediate_brl:0,available_brl:null})),null);
assert.equal(read(report({source_date:'2026-04-09'})),null);
const closed={...cash,investment_book:{positions:[],total_brl:0,short_brl:0,immediate_brl:0,review_count:0}};
assert.equal(read(closed).short.length,0);
assert.equal(read(closed).total,2000);
assert.equal(project(closed)[0],row);
console.log('Verified net balance, availability, pending valuations and full redemption.');
