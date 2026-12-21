/* Sale amounts are integer centavos. Only rate factors have a fractional intermediate. */
(function (root) {
  'use strict';
  const valid = x => { if (!x) throw Error('Invalid sale data'); };
  const money = x => Number.isSafeInteger(x) && Math.abs(x) <= 90000000000;
  const iso = d => d.toISOString().slice(0,10);
  const date = s => typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) && iso(new Date(s))===s;
  const next = s => {
    const d = new Date(s);
    if (d.getUTCDate()>28) d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth()+1);
    return iso(d);
  };
  function series(rates, asOf) {
    valid(date(asOf));
    const memo=new Map();
    function factor(day) {
      valid(date(day) && day<=asOf);
      let start=day.slice(8)>'28'?next(day):day;
      if (memo.has(start)) return memo.get(start);
      const end=next(start);
      let f=1;
      if (end<=asOf) {
        const rate=rates?.[start], tail=factor(end);
        f=Number.isFinite(rate) && rate>=0 && rate<100 && tail!=null ? (1+rate/100)*tail : null;
      }
      memo.set(start,f);
      return f;
    }
    function range(from,to) {
      valid(date(from)&&date(to)&&from<=to&&to<=asOf);
      let min=Infinity, max=-Infinity;
      for(let t=Date.parse(from); t<=Date.parse(to); t+=86400000){
        const f=factor(iso(new Date(t)));
        if(f==null) return null;
        min=Math.min(min,f); max=Math.max(max,f);
      }
      return [min,max];
    }
    return {factor,range};
  }
  function basis(rows,asOf,rates,opts={}) {
    valid(Array.isArray(rows)&&rows.length);
    const seen=new Map(), flows=[], excluded=[], groups={}, missing=[], cycles=new Map(), factors=series(rates,asOf);
    let total=0, attributed=0, exact=0, lo=0, hi=0, pending=0, rateGap=false, noDates=false;
    const sources=opts.linkLoans?[...rows,...(opts.loanRows||[])]:rows;
    const byId=new Map(sources.map(r=>[r.id,r.cashKey||r.id]));
    const reversed=new Set(sources.filter(r=>r.kind==='reversal' && r.proven && !r.cancelled &&
      !r.provisional && date(r.date) && r.date<=asOf).map(r=>byId.get(r.reverses)||r.reverses));
    for (const r of sources) {
      valid(r && r.id && typeof r.group==='string' && money(r.cents));
      const key=r.cashKey||r.id;
      if((r.date && r.date>asOf) || reversed.has(key)||r.cancelled ||
        (r.group==='consorcio' && opts.consortium===false) || (r.optional&&!opts.includeUnmatched) ||
        !(['paid','credit','refund','adjustment'].includes(r.kind)) ||
        (r.kind!=='paid' && !r.proven) || r.provisional || r.channel==='invoice_total'){
        excluded.push(r);
        if (r.optional&&!opts.includeUnmatched) pending+=r.cents;
        continue;
      }
      valid(r.kind==='paid'?r.cents>=0:r.cents<0);
      if (seen.has(key)) {
        const a=seen.get(key);
        valid(a.cents===r.cents && a.date===r.date && a.group===r.group);
        continue;
      }
      seen.set(key,r);
      const a=r.cents;
      total+=a;
      groups[r.group]=(groups[r.group]||0)+a;
      if (r.date) {valid(date(r.date)); attributed+=a;}
      const from=r.from||r.date, to=r.to||r.date;
      if (from!==to || !r.date) missing.push(r);
      else exact+=a;
      let bounds=null;
      if (!from || !to) noDates=true;
      else {
        if (r.date) valid(from<=r.date && r.date<=to);
        const f=factors.range(from,to);
        if(!f) rateGap=true;
        else {
          bounds=[a*f[0],a*f[1]].sort((x,y)=>x-y);
          if(r.cycle){
            // Every line of a settled invoice has the same cash day, including credits.
            const bill=cycles.get(r.cycle)||{from,to,amount:0,f};
            valid(bill.from===from&&bill.to===to);
            bill.amount+=a;
            cycles.set(r.cycle,bill);
          }else {lo+=bounds[0]; hi+=bounds[1];}
        }
      }
      flows.push({...r,bounds:bounds?.map(Math.round)||null});
    }
    for (const {amount,f} of cycles.values()){
      lo+=amount*f[amount<0?1:0]; hi+=amount*f[amount<0?0:1];
    }
    valid(flows.length&&money(total)&&total>0);
    return {total,groups,flows,excluded,attributed,exact,missing,pending,rateGap,noDates,
      savings:rateGap||noDates?null:[Math.round(lo),Math.round(hi)]};
  }
  function price(b,options) {
    const {feeBps,costs,debt,sale}=options;
    valid(Number.isInteger(feeBps)&&feeBps>=0&&feeBps<10000&&money(costs)&&costs>=0);
    valid(sale==null || (money(sale)&&sale>=0));
    if (debt==null) return {cash:null,savings:null,net:null,fee:null,delta:null};
    valid(money(debt)&&debt>=0);
    const fee=x=>Math.floor((x*feeBps+5000)/10000);
    const net=x=>x-fee(x)-debt-costs;
    // Smallest integer-cent price whose rounded commission leaves the target.
    const solve=t=>{
      const wanted=t+debt+costs;
      if (wanted<=0) return 0;
      const p=Math.ceil((wanted*10000-4999)/(10000-feeBps));
      valid(money(p)&&net(p)===t&&net(p-1)<t);
      return p;
    };
    const liquid=sale==null?null:net(sale);
    return {cash:solve(b.total), savings:b.savings?.map(solve)??null,net:liquid,
      fee:sale==null?null:fee(sale),delta:liquid==null?null:liquid-b.total};
  }
  function rent(b,options,{avoided,extras,income}) {
    valid([avoided,extras,income].every(x=>money(x)&&x>=0));
    const cost=b.total+extras-avoided-income;
    return price({total:cost},options);
  }
  const api={series,basis,price,rent,date};
  if (typeof module!=='undefined'&&module.exports) module.exports=api;
  else root.LtsCipoSaleModel=api;
})(globalThis);
