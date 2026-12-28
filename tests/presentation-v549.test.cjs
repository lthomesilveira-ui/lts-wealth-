'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test');
const M=require('../releases/v549/presentation-model.js');
const report={period:{from:'2026-01-01',to:'2026-12-28',last_available:'2026-10-02',months_in_selection:12},summary:{selected_total:12000,monthly_average:1000},monthly_detail:Array.from({length:10},(_,i)=>({month:'2026-'+String(i+1).padStart(2,'0')+'-01',total:1200,rows:1}))};
test('calendar denominator, source cutoff and absent months are explicit',()=>{
 const before=JSON.stringify(report),b=M.expenseBasis(report);
 assert.equal(b.average,1000);assert.equal(b.months,12);assert.equal(b.until,'2026-10-02');
 assert.deepEqual(b.gaps,['nov de 2026','dez de 2026']);assert(b.valid);
 const chart=M.annualTimeline(report,report.period);assert.equal(chart.rows[0].total,b.average);assert.equal(chart.rows[0].periodTotal,12000);assert.equal(chart.rows[0].months,12);
 assert.equal(JSON.stringify(report),before,'the response is never changed');
});
test('partial selected years use their selected calendar months',()=>{
 const b=M.annualTimeline({monthly_detail:[{month:'2025-11-01',total:30},{month:'2026-01-01',total:60}]},{from:'2025-11-15',to:'2026-02-02'});
 assert.deepEqual(b.rows.map(x=>[x.label,x.months,x.total]),[['2025',2,15],['2026',2,30]]);
});
test('missing is never a displayed zero and invalid bases remain unavailable',()=>{
 assert.equal(M.number(null),null);assert.equal(M.number(''),null);
 assert.equal(M.expenseBasis({...report,summary:{monthly_average:null}}).valid,false);
 assert.equal(M.expenseBasis({...report,period:{...report.period,months_in_selection:10}}).valid,false);
 assert.equal(M.expenseBasis({...report,period:{...report.period,last_available:undefined}}).until,null);
});
test('received November and December do not retain an obsolete gap warning',()=>{
 const current={...report,period:{...report.period,last_available:'2026-12-28'},monthly_detail:Array.from({length:12},(_,i)=>({month:'2026-'+String(i+1).padStart(2,'0')+'-01',total:1000,rows:1}))};
 assert.deepEqual(M.expenseBasis(current).gaps,[]);
});
test('each bank keeps its own position date, including timezone boundaries',()=>{
 assert.deepEqual(M.bankDates({bank_positions:[{institution:'Itaú',as_of:'2026-12-28T01:00:00-03:00'},{institution:'C6',as_of:'2026-12-28T01:00:00Z'}]}),[{bank:'Itaú',date:'2026-12-28'},{bank:'C6',date:'2026-12-27'}]);
});
