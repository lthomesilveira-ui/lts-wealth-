'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),M=require('../../releases/v550/presentation-model.js');
test('selected calendar period retains absent months without changing source values',()=>{
 const report={period:{from:'2026-01-01',to:'2026-12-28',last_available:'2026-10-02',months_in_selection:10},summary:{selected_total:12000,monthly_average:1200},monthly_detail:Array.from({length:10},(_,i)=>({month:'2026-'+String(i+1).padStart(2,'0')+'-01',total:1200,rows:1}))},before=JSON.stringify(report),b=M.expense(report);
 assert.equal(b.months,12);assert.equal(b.average,1000);assert.deepEqual(b.missing,['2026-11-01','2026-12-01']);assert.equal(b.until,'2026-10-02');assert.equal(JSON.stringify(report),before);
 assert.equal(M.year({year:2026,total:12000},b.to).average,b.average);
});
test('partial selected periods and annual averages label their own calendar months',()=>{
 assert.equal(M.months('2026-07-15','2026-12-28'),6);assert.equal(M.year({year:2026,total:5000},'2026-05-10').months,5);assert.equal(M.year({year:2025,total:12000},'2026-12-28').months,12);assert.equal(M.mean(null,12),null);assert.equal(M.mean(0,12),0);
});
test('received November and December remove the gaps',()=>{
 const r={period:{from:'2026-11-01',to:'2026-12-28',last_available:'2026-12-28'},summary:{selected_total:200},monthly_detail:[{month:'2026-11-01',total:100,rows:1},{month:'2026-12-01',total:100,rows:1}]};assert.deepEqual(M.expense(r).missing,[]);assert.equal(M.expense(r).average,100);
});
test('count composition preserves the existing 17 and does not add included groups again',()=>{
 const checks=[...Array.from({length:6},()=>({group:'Dados a atualizar',actionable:true})),...Array.from({length:4},()=>({group:'Cobertura futura',actionable:true})),...Array.from({length:6},()=>({group:'Faturas a atualizar',actionable:true})),...Array.from({length:9},()=>({group:'Cobertura futura',actionable:false}))];
 const d={updates:{maintenance_checks:checks,items:[{type:'overdue_event_review'},{type:'reconciliation_info'},{type:'data_quality'}]},card_classification_review:{pending_groups:0},semantic_review:{pending_groups:0}},before=JSON.stringify(d),r=M.decisions(d,x=>x,x=>!['reconciliation_info','data_quality'].includes(x.type));
 assert.equal(r.total,17);assert.equal(r.checks,16);assert.equal(r.operations,1);assert.equal(r.groups['Faturas a atualizar'],6);assert.equal(r.withoutAction,9);assert.equal(r.information,2);assert.equal(JSON.stringify(d),before);
});
test('balances and statements retain their own source dates, never the query date',()=>{
 const d={updates:{freshness:{position_as_of:'2026-12-28'},maintenance_checks:[{label:'Extrato Conta teste',detail:'Última evidência documental em 21/09/2026.'}]},wealth:{accounts:[{institution:'Conta teste',balance:100,as_of:'2026-11-05T15:00:00-03:00'}]}};
 assert.equal(M.balances(d)[0].date,'2026-11-05');assert.equal(M.evidence(d,'Extrato')[0].date,'2026-09-21');assert.equal(M.balances(d,{bank_evidence_as_of:{'Conta teste':'2026-12-27'}})[0].date,'2026-12-27');assert.equal(M.day('2026-12-28T01:00:00Z'),'2026-12-27');
});
