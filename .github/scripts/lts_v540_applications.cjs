'use strict';
const assert = require('node:assert/strict');
require('../../releases/v540/applications.js');
const {projectDays,composition,positionTotals}=globalThis.LTSApplications;
const now='2026-05-04';
const cash={as_of:now,cash:100,d0:12.30,brokerage_available:3.12,available_total:115.42,
  reported_cdb:{name:'CDB DI Bradesco',amount_brl:55.18,bank_status:'POSTED',
    application_date:'2026-05-01',source_date:now,liquidity_confirmed:false}};
const w={__LTS_V178_STATE:{cash:{data:cash}},__LTS_V178_REVIEW:{cashComplete:()=>true}};
const columns={saldo_final:100,liq_d0_1_recurso:12.30,saldo_apos_d0_1:112.30,
  saldo_apos_rsu:115.42,saldo_apos_fgts:135.42,saldo_apos_fgts_documental:null,
  d0_composition:{complete:true,available_brl:'12.30'}};
const row=Object.freeze({date:now,fix86_columns:Object.freeze(columns)});
const next={date:'2026-05-05',fix86_columns:{...columns,liq_d0_1_recurso:10,saldo_apos_d0_1:110,
  saldo_apos_rsu:113.12,saldo_apos_fgts:133.12,d0_composition:{complete:true,available_brl:10}}};
const prev={...row,date:'2026-05-03'};
const historical={...row,historical:true};
const days=projectDays([prev,historical,row,next],w);
assert.equal(days[0],prev);
assert.equal(days[1],historical);
assert.deepEqual(days[2].fix86_columns,{...columns,liq_d0_1_recurso:67.48,saldo_apos_d0_1:167.48,
  saldo_apos_rsu:170.60,saldo_apos_fgts:190.60,cdb_projection_cents:5518});
assert.equal(days[3].fix86_columns.saldo_apos_d0_1,165.18);
assert.deepEqual(projectDays(days,w),days);
assert.equal(composition(cash,cash.d0,now).total,6748);
assert.deepEqual(positionTotals(cash),{combined:17060,immediate:11542});
for(const alt of [{liq_d0_1_recurso:null},{d0_composition:{complete:false}},{d0_composition:{has_anchor:true}},
                  {liq_d0_1_recurso:67.48},{liq_d0_1_recurso:67.48,d0_composition:null}]){
  const original={date:now,fix86_columns:{...columns,...alt}};
  assert.equal(projectDays([original],w)[0],original);
}
for(const change of [{bank_status:'REVERSED'},{source_date:'2026-05-06'},{liquidity_confirmed:true}]){
  w.__LTS_V178_STATE.cash.data={...cash,reported_cdb:{...cash.reported_cdb,...change}};
  assert.equal(projectDays([row],w)[0],row);
}
w.__LTS_V178_STATE.cash.data=cash;
w.__LTS_V178_REVIEW.cashComplete=()=>false;
assert.equal(projectDays([row],w)[0],row);
console.log('D0/D1 combined exactly once, preserving bank cash, dated savings, history and unknowns.');
