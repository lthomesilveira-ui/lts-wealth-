'use strict';
// Synthetic values only. No server, browser, market data or local clock required.
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const api = require('../releases/v546/lts-v411-rsu-policy.js');
const source = name => readFileSync(require.resolve('../releases/v546/' + name), 'utf8');

function group(type, dates, pieces) {
  const row = {asset_type:type, group_key:type + '-2027', quantity:pieces.length,
    eligibility_date:dates[0], available_date:dates[1], acceleration_eligible:null};
  const amounts = (gross,net) => ({gross_value_brl:gross / 100, net_value_brl:net / 100,
    reserve_value_brl:(gross - net) / 100});
  row.components = pieces.map(([gross,net],i) => ({
    award_id:type + '-' + i, quantity:1, eligibility_date:row.eligibility_date,
    available_date:row.available_date, acceleration_eligible:null, grant_date:null,
    ...amounts(gross,net)
  }));
  const sum = index => pieces.reduce((a,p) => a + p[index],0);
  return Object.assign(row,amounts(sum(0),sum(1)));
}

function fixture(split=true) {
  const rates = split ? {by_type:{
    RSU:{reserve_rate:0.15,net_factor:0.85,settlement:'brokerage'},
    'Cash RSU':{reserve_rate:0.30,net_factor:0.70,settlement:'payroll'}
  }} : {reserve_rate:0.30,net_factor:0.70};
  return {
    version:'rsu-policy-v411', schema_version:1,
    policy:{enabled:true, scope:['RSU','Cash RSU'], cash_already_available_untouched:true,
      retention_award_excluded:true, ...rates},
    future_schedule:[
      group('RSU',['2027-01-01','2027-01-04'],[[100000,split?85000:70000]]),
      group('Cash RSU',['2027-02-01','2027-02-04'],[[50000,35000]])
    ],
    summary:{schedule_gross_brl:1500, schedule_net_brl:split?1200:1050, schedule_reserve_brl:split?300:450,
      regular_gross_brl:1000, regular_net_brl:split?850:700, cash_gross_brl:500, cash_net_brl:350},
    // This dated statement is independent of the new planning policy.
    morgan_reference:{currency:'BRL', as_of_date:'2026-11-01', reference_date_known:true,
      replaces_dated_position:false, total_gross_brl:1512, available_total_brl:10, unavailable_gross_brl:1502,
      regular_rsu_gross_brl:1000, regular_rsu_net_brl:700, cash_rsu_gross_brl:500, cash_rsu_net_brl:350,
      brokerage_cash_brl:10, unallocated_gross_brl:2, unallocated_net_brl:null, known_awards_gross_brl:1500,
      known_awards_net_brl:1050, known_after_reserve_brl:1060},
    acceleration:null, payroll_policy:{coopharma_treatment:'subtract_documented_schedule_once',
      actual_net_preserved:true, forecasts_only:true, monthly_base_brl:3000}
  };
}

test('85% brokerage and 70% payroll net, without reapplying deductions or changing the calendar', () => {
  const p=fixture(), original=structuredClone(p), m=api.build(p);
  assert.equal(m.split,true);
  assert.deepEqual(m.regular,{gross:100000,net:85000});
  assert.deepEqual(m.cash,{gross:50000,net:35000});
  assert.deepEqual(m.total,{gross:150000,net:120000,reserve:30000});
  assert.deepEqual(m.schedule.map(g=>[g.type,g.eligibilityDate,g.availableDate]),
    [['RSU','2027-01-01','2027-01-04'],['Cash RSU','2027-02-01','2027-02-04']]);
  for (const [i,row] of p.future_schedule.entries()) assert(api.matchGroup(row,m.schedule[i]));
  assert.equal(api.matchGroup({...p.future_schedule[0],net_value_brl:700},m.schedule[0]),false);
  assert.equal(api.matchGroup({...p.future_schedule[1],net_value_brl:245},m.schedule[1]),false);
  assert.equal(m.payroll.base,300000);
  assert.equal(m.reference.brokerageCash,1000);
  assert.equal(m.reference.knownAfterReserve,106000);
  assert.equal(m.reference.unallocatedNet,null);
  assert.deepEqual(m.reference,api.build(fixture(false)).reference);
  assert.deepEqual(p,original);
});

test('net is rounded half up per component, never per group', () => {
  const p=fixture();
  p.future_schedule=[
    group('RSU',['2027-01-01','2027-01-04'],[[10,9],[10,9]]),
    group('Cash RSU',['2027-02-01','2027-02-04'],[[5,4],[5,4]])
  ];
  p.summary={schedule_gross_brl:0.30,schedule_net_brl:0.26,schedule_reserve_brl:0.04,
    regular_gross_brl:0.20,regular_net_brl:0.18,cash_gross_brl:0.10,cash_net_brl:0.08};
  const m=api.build(p);
  assert.deepEqual(m.total,{gross:30,net:26,reserve:4});
  assert.deepEqual(m.schedule.map(g=>g.net),[18,8]);
  for(const row of p.future_schedule){
    const bad=structuredClone(p);
    const [a,b]=bad.future_schedule.find(g=>g.group_key===row.group_key).components;
    // The group and schedule still balance, but one cent moved between components.
    a.net_value_brl=(api.cents(a.net_value_brl)-1)/100;
    a.reserve_value_brl=0.02;
    b.net_value_brl=(api.cents(b.net_value_brl)+1)/100;
    b.reserve_value_brl=0;
    assert.throws(()=>api.build(bad),/Invalid RSU policy/);
  }
});

test('the old single-rate response still works unchanged, including disabled policies', () => {
  const p=fixture(false), m=api.build(p);
  assert.equal('split' in m,false);
  assert.deepEqual(m.total,{gross:150000,net:105000,reserve:45000});
  p.policy.net_factor=0.85;
  assert.throws(()=>api.build(p));
  p.policy.enabled=false;
  assert.equal(api.build(p),null);
});

test('a valid empty schedule is zero and the cash balance is preserved', () => {
  const p=fixture();
  p.future_schedule=[];
  for(const k of Object.keys(p.summary))p.summary[k]=0;
  const m=api.build(p);
  assert.deepEqual(m.total,{gross:0,net:0,reserve:0});
  assert.equal(m.reference.available,1000);
});

for(const [name,change] of [
  ['ambiguous top-level rate', p=>p.policy.reserve_rate=0.3],
  ['null type policy',p=>p.policy.by_type=null],
  ['missing payroll policy',p=>delete p.policy.by_type['Cash RSU']],
  ['unexpected type',p=>p.policy.by_type.retention={}],
  ['wrong regular rate',p=>p.policy.by_type.RSU.reserve_rate=0.3],
  ['wrong cash factor',p=>p.policy.by_type['Cash RSU'].net_factor=0.85],
  ['wrong payroll settlement',p=>p.policy.by_type['Cash RSU'].settlement='brokerage'],
  ['wrong regular settlement',p=>p.policy.by_type.RSU.settlement='payroll'],
  ['mismatched component type',p=>p.future_schedule[0].components[0].asset_type='Cash RSU'],
  ['old schedule disguised as split',p=>Object.assign(p,{future_schedule:fixture(false).future_schedule,summary:fixture(false).summary})],
  ['duplicate award',p=>p.future_schedule[0].components[0].award_id=p.future_schedule[1].components[0].award_id],
  ['cross-type summary mismatch',p=>Object.assign(p.summary,{regular_net_brl:851,cash_net_brl:349})],
  ['cash re-deducted',p=>p.policy.cash_already_available_untouched=false],
  ['payroll re-deducted',p=>p.payroll_policy.actual_net_preserved=false]
]) test('rejects '+name,()=>{const p=fixture();change(p);assert.throws(()=>api.build(p),/Invalid RSU policy/);});

test('the mobile bundle uses the validated policy and both wealth views show separate rates', () => {
  const bundle=source('app-sections.js');
  assert.equal(bundle.split(source('lts-v411-rsu-policy.js').trim()).length,2);
  for(const js of [bundle,source('lts-v463-debt-ui.js')]){
    assert.match(js,/RSUs na corretora · 85% líquidos/);
    assert.match(js,/Cash RSUs previstas em folha · 70% líquidos/);
    assert.match(js,/byType\('Cash RSU','reserve'\)/);
  }
});
