'use strict';
const assert=require('node:assert/strict');
require('../releases/v544/applications.js');
const {positionTotals,projectDays,composition}=globalThis.LTSApplications;
const today='2026-05-04';
const one={key:'a',name:'Título A',basis:'net',bank_status:'ACTIVE',source_date:today,
  term:'D0/D1',amount_brl:106.15,available_brl:106.15,short_brl:106.15,immediate_brl:0};
const two={...one,key:'b',name:'Fundo B',term:'D1',amount_brl:35,available_brl:20,short_brl:20};
const three={...one,key:'c',name:'Reserva C',term:'D0',amount_brl:17.31,available_brl:17.31,short_brl:17.31,immediate_brl:17.31};
const four={...one,key:'d',term:'locked',short_brl:0,amount_brl:100,available_brl:0};
const book={positions:[one,two,three,four],total_brl:258.46,short_brl:143.46,immediate_brl:17.31,review_count:0};
const cash={as_of:today,cash:171.25,d0:25.54,brokerage_available:2,available_total:198.79,
  available_d0_d1_total:342.25,investment_book:book};
assert.equal(positionTotals(cash).combined,34225);
assert.equal(composition(cash,cash.d0,today).total,16900);
assert.equal(positionTotals({...cash,available_d0_d1_total:0}),null);
assert.equal(positionTotals({...cash,available_total:342.25}),null);
assert.equal(positionTotals({...cash,investment_book:{...book,positions:[one,one]}}),null);
const columns=Object.freeze({saldo_final:171.25,saldo_final_operacional:161.25,
  liq_d0_1_recurso:25.54,saldo_apos_d0_1:196.79,liq_d0_1:196.79,saldo_apos_rsu:198.79,
  saldo_apos_fgts:208.79,saldo_apos_fgts_documental:null,disponivel_total:198.79,
  d0_composition:{available_brl:25.54,complete:true,has_anchor:true}});
const row=Object.freeze({date:today,fix86_columns:columns});
const history={...row,date:'2026-05-03'},past={...row,historical:true};
const next={date:'2026-05-05',fix86_columns:{...columns,liq_d0_1_recurso:15.54,
   d0_composition:{available_brl:15.54,complete:true},saldo_apos_d0_1:176.79}};
function project(rows,c=cash,ok=true){
  return projectDays(rows,{__LTS_V178_STATE:{cash:{data:c}},__LTS_V178_REVIEW:{cashComplete:()=>ok}});
}
const days=project([row,next,history,past]);
const c=days[0].fix86_columns;
assert.equal(c.liq_d0_1_recurso,169);
assert.equal(c.saldo_apos_d0_1,330.25);
assert.equal(c.liq_d0_1,330.25);
assert.equal(c.saldo_apos_rsu,332.25);
assert.equal(c.disponivel_total,332.25);
assert.equal(c.saldo_apos_fgts,342.25);
assert.equal(c.saldo_apos_fgts_documental,null);
assert.equal(c.saldo_final,171.25);
assert.equal(c.investment_projection_cents,14346);
assert.equal(days[1].fix86_columns.saldo_apos_d0_1,320.25);
assert.equal(days[2],history);
assert.equal(days[3],past);
assert.deepEqual(project(days),days);
assert.deepEqual(project(days,cash,false),days);
const empty={...cash,available_d0_d1_total:198.79,investment_book:{positions:[],total_brl:0,short_brl:0,immediate_brl:0,review_count:0}};
const sold=project(days,empty);
assert.equal(sold[0].fix86_columns.liq_d0_1_recurso,25.54);
assert.equal(sold[0].fix86_columns.saldo_apos_d0_1,186.79);
assert.deepEqual(project(sold),days);
for(const change of [{d0_composition:{complete:false}},{liq_d0_1_recurso:null},{liq_d0_1_recurso:169},
 {cdb_projection_cents:10615},{d0_composition:{has_anchor:true}}]){
  const original={...row,fix86_columns:{...columns,...change}};
  assert.equal(project([original])[0],original);
}
console.log('Verified D0/D1 availability, reconciliation, closing, redemption and idempotence.');
