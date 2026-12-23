'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../releases/v547');
const budget = require(root + '/lts-v441-budget-model.js');
const strategy = require(root + '/lts-v442-strategy.js');
const ui = fs.readFileSync(root + '/lts-v441-budget-ui.js', 'utf8');
const body = ui.slice(ui.indexOf('function cashNote('), ui.indexOf('function analysis(category)'));
const note = vm.runInNewContext('(' + body + ')', {api:budget,esc:s=>String(s).replaceAll('<','&lt;'),money:n=>(n/100).toFixed(2)});
const asOf='2030-12-10', home='Financiamento Imobiliário',car='Financiamento Volvo XC40';
const order = extra => ({account:'Bradesco', category:'Financiamento imóvel', source:'current_event', source_ref:'synthetic-plan-1',
 description:'Parcela <simulada>', confidence:'documented_scheduled', signed_amount:-230.05, event_date:asOf, ...extra});
function fixture(year,events,paid=0){
 const months=Array.from({length:12},(_,i)=>{ const month=year+'-'+String(i+1).padStart(2,'0');
  return {month,started:month<=asOf.slice(0,7),complete:month<asOf.slice(0,7),actual:i===11?paid:0,
   pending:0,income_target:null,income_regular:0,income_extraordinary:0};
 });
 const rows=[home,car].map((category,i)=>({category,reference_monthly:0,months:months.map(m=>({
   month:m.month,target:null,target_basis:'history',pending:0,actual:i?0:m.actual,card_actual:0}))}));
 const input={ok:true,unclassified_actual:0,as_of:asOf,year,months,rows,version:'budget-v441',plan_revision:0,flow_provision_included:false,
  basis:'canonical_consumption_not_card_payment',category_aliases:{},income_approvals:{},reference:{salary_monthly:null}};
 const model=budget.build(strategy.derive(input,{current_future:{from:asOf,to:year+'-12-31',events}}, {cards:[]}));
 return (period,mode='month')=>budget.view(model,mode,period);
}
test('Unposted installment is visible once and does not inflate confirmed expenses',()=>{
 const run=fixture(2030,[order({}),order({})]);
 const month=run('2030-12'),year=run('2030-12','year');
 for(const view of [month,year]){
  const x=view.rows[0];assert.equal(x.actual,0);assert.equal(x.target,null);assert.equal(x.minimum,0);
  assert.equal(x.commitments.pending,23005);assert.equal(x.commitments.scheduled,0);
  assert.equal(view.actual,0);assert.equal(view.cashWithoutCompetence,23005);
  assert.match(note(x),/A confirmar · 230.05/);assert.match(note(x,true),/10\/12\/2030/);
  assert.ok(!note(x,true).includes('<simulada>'));
 }
 assert.equal(note(run('2030-11').rows[0]),'');
});
test('Future mortgage and vehicle appear by period with cash and expense totals unchanged',()=>{
 const events=Array.from({length:12},(_,i)=>order({event_date:'2031-'+String(i+1).padStart(2,'0')+'-11',source_ref:'t-'+i}));
 events.push(order({event_date:'2031-01-20',category:'Financiamento veículo',source_ref:'volvo_financing_2030_p01',signed_amount:-42.17}));
 const run=fixture(2031,events);
 const january=run('2031-01'),year=run('2031-01','year');
 assert.equal(year.rows[0].commitments.scheduled,12*23005);
 assert.equal(january.rows[0].commitments.scheduled,23005);
 assert.equal(january.rows[1].commitments.scheduled,4217);
 assert.equal(january.cashWithoutCompetence,27222);
 assert.match(note(january.rows[0]),/Previsto no Fluxo · 230.05/);
 assert.equal(year.actual,0);assert.equal(year.minimum,0);
});
test('Posting replaces the expected amount and preserves one recorded expense',()=>{
 const x=fixture(2030,[order({bank_confirmed:true,confidence:'bank_posted'})],230.05)('2030-12');
 assert.equal(x.actual,23005);assert.equal(x.cashWithoutCompetence,0);assert.equal(note(x.rows[0]),'');
});
test('No inferred vehicle identity, duplicate card payment, investment or internal movement',()=>{
 const events=[order({category:'Financiamento veículo',source_ref:'another-car'}),
  order({source:'card_invoice'}),order({source_ref:'asset',is_asset_movement:true}),order({source_ref:'transfer',internal_transfer:true})];
 const x=fixture(2030,events)('2030-12');
 assert.equal(x.cashWithoutCompetence,23005);for(const r of x.rows)assert.equal(note(r),'');
});
test('A documented period keeps the existing minimum, with no second cash reservation',()=>{
 const x=fixture(2030,[order({competence_month:'2030-12',competence_evidence:['synthetic statement']})])('2030-12');
 assert.equal(x.rows[0].minimum,23005);assert.equal(x.rows[0].commitments.pending,23005);
 assert.equal(x.cashWithoutCompetence,0);assert.equal(x.actual,0);assert.equal(x.minimum,23005);
});
