'use strict';
const assert=require('node:assert/strict');
const {series,basis,price,rent}=require('../releases/v535/sale-model.js');
const d='2026-04-01',rates={'2026-02-01':1,'2026-03-01':2,'2026-02-02':3};
const m=series(rates,d);
for(const n of [29,30,31]) assert.equal(m.factor('2026-01-'+n),1.01*1.02);
assert.equal(m.factor('2026-02-02'),1.03);
assert.equal(m.factor('2026-03-02'),1);
assert.equal(m.factor('2026-02-03'),null);
const row={id:'p',kind:'paid',cents:10000,date:'2026-02-01',group:'obra'};
const debit={...row,id:'1',cashKey:'pp1',group:'financing',channel:'payroll'};
const rows=[row,debit,{...debit,id:'bank',channel:'bank'},
 {...row,id:'refinancing',kind:'rolled'},{...row,id:'fgts',kind:'fgts'},
 {...row,id:'reversal',kind:'reversal',reverses:'reversed',proven:true},{...row,id:'reversed'},
 {...row,id:'a',kind:'provision'},{...row,id:'b',kind:'disbursement'},{...row,id:'c',kind:'letter'},
 {...row,id:'cc',channel:'invoice_total'},{...row,id:'optional',optional:true},
 {...row,id:'refund',kind:'refund',cents:-100},{...row,id:'credit',kind:'credit',proven:true,cents:-500},
 {...row,id:'actual',kind:'refund',proven:true,cents:-50},{...row,id:'future',date:'2026-05-01'}];
const snap=JSON.stringify(rows);
const b=basis(rows,d,rates);
assert.equal(b.total,19450);
assert.equal(b.flows.length,4);
assert.equal(b.pending,10000);
assert.equal(JSON.stringify(rows),snap);
assert.equal(basis(rows,d,rates,{includeUnmatched:true}).total,29450);
const sample=[row,{...row,id:'u',date:null,from:'2026-02-01',to:'2026-02-02'}];
const partial=basis(sample,d,rates);
assert.equal(partial.exact,10000);
assert.deepEqual(partial.savings,[20602,20604]);
assert.equal(basis(sample,d,{}).savings,null);
assert.equal(basis([{...row,date:null}],d,{}).savings,null);
assert.throws(()=>basis([row,{...row,cents:10}],d,rates));
assert.equal(basis([row,{...row,id:'p2',date:'2026-03-01'}],d,rates).savings[0],20502);
const s={costs:4000,debt:7000,sale:50000,feeBps:0};
const plain=price(b,s);
assert.equal(plain.cash,30450);
assert.equal(plain.net,39000);
assert.equal(price(b,{...s,debt:null}).cash,null);
assert.equal(price(b,{...s,debt:0}).cash,23450);
assert.equal(price(b,{...s,sale:null}).net,null);
assert.equal(rent(b,s,{avoided:700,extras:100,income:50}).cash,29800);
for(const feeBps of [0,1,500,530,975,3333,8500]) for(let i=1;i<1200;i++){
  const t={total:i,savings:[i+1,i+21]};
  const p=price(t,{...s,feeBps});
  for(const [goal,sale] of [[t.total,p.cash],[i+1,p.savings[0]],[i+21,p.savings[1]]]){
    assert.equal(price(t,{...s,feeBps,sale}).net,goal);
    assert(price(t,{...s,feeBps,sale:sale-1}).net<goal);
  }
}
assert.throws(()=>price(b,{...s,feeBps:10000}));
console.log('Sale, complete anniversaries, ranges, financing, reversals and cent rounding passed.');
const anti={kind:'reversal',id:'reversal',group:'financing',cents:0,proven:true,date:row.date,reverses:'bank'};
for(const change of [{provisional:true},{cancelled:true},{proven:false},{date:'2026-05-01'}]){
  assert.equal(basis([row,debit,{...debit,id:'bank'}, {...anti,...change}],d,rates).total,20000);
}
assert.equal(basis([row,debit,{...debit,id:'bank'},anti],d,rates).total,10000);
assert.equal(basis([row],d,rates,{linkLoans:true,loanRows:[debit,{...debit,id:'bank'},anti]}).total,10000);
const cycle={...row,cycle:'invoice',from:'2026-02-01',to:'2026-02-02',cents:20000};
assert.deepEqual(basis([cycle,{...cycle,id:'card-credit',kind:'adjustment',proven:true,cents:-10000}],d,rates).savings,[10300,10302]);
