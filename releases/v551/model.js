(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.LTSRoot551=api;})(typeof window==='undefined'?globalThis:window,function(){
 'use strict';
 const number=v=>v===null||v===undefined||v===''||typeof v==='boolean'||!Number.isFinite(Number(v))?null:Number(v);
 const cents=v=>number(v)===null?null:Math.round(Number(v)*100);
 const round=v=>Math.round(v*100)/100;
 const day=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}/.test(v))return null;const t=Date.parse(v.includes('T')?v:v.slice(0,10)+'T12:00:00Z');if(!Number.isFinite(t))return null;return v.includes('T')?new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t)):v.slice(0,10);};
 const serial=d=>day(d)?Math.floor(Date.parse(day(d)+'T00:00:00Z')/86400000):null;
 function unique(rows,key){const seen=new Map();for(const r of rows){const k=key(r);if(!k||seen.has(k))return false;seen.set(k,r);}return true;}
 function cash(data){
  const p=data?.dashboard?.position,l=data?.wealth_executive?.liquidity||{};
  if(!p||!Array.isArray(p.accounts)||!Array.isArray(p.assets))return{status:'missing',accounts:[],assets:[]};
  const accounts=p.accounts.map(x=>({name:x.institution||x.bank||x.name||'Conta',amount:number(x.balance),asOf:day(x.as_of),id:x.source_id||x.institution_code||x.institution||x.bank||x.name}));
  const assets=p.assets.filter(x=>x.available_now===true&&/^D\+0$|^D\+1$/.test(x.liquidity_class||'')).map(x=>({name:x.name||'Aplicação de curto prazo',amount:number(x.value_brl),asOf:day(x.as_of),id:x.source_id||x.id||x.name}));
  const bank=accounts.every(x=>x.amount!==null)?round(accounts.reduce((s,x)=>s+x.amount,0)):null;
  const d0=assets.every(x=>x.amount!==null)?round(assets.reduce((s,x)=>s+x.amount,0)):null;
  const consistent=accounts.length>0&&unique(accounts,x=>x.id)&&unique(assets,x=>x.id)&&cents(bank)!==null&&cents(d0)!==null&&cents(bank)===cents(p.bank_cash)&&cents(d0)===cents(p.liquid_d0_assets);
  const total=consistent?round(bank+d0):null,dates=[...accounts,...assets].map(x=>x.asOf).filter(Boolean).sort();
  const dated=dates.length===accounts.length+assets.length;
  const d3=number(l.d3),wealthTotal=number(data?.wealth_executive?.summary?.liquidity_through_d3);
  const throughD3=consistent&&d3!==null?round(total+d3):null;
  return{status:consistent?(dated?'ready':'undated'):'mismatch',accounts,assets,bank:consistent?bank:null,d0:consistent?d0:null,total,d3,throughD3,wealthMatches:throughD3!==null&&cents(throughD3)===cents(wealthTotal),asOf:dates[0]||day(p.as_of),fgts:number(l.fgts_contingency),future:number(l.future_awards_excluded),registeredAccounts:(data?.wealth?.accounts||[]).map(x=>({name:x.institution||x.name||'Conta',amount:number(x.balance),asOf:day(x.as_of)}))};
 }
 function flowSummary(flow,from,to){
  from=day(from);to=day(to);if(!flow||!from||!to||serial(to)<serial(from)||flow.error)return{status:'missing',from,to};
  const raw=[...(flow.historical?.days||[]),...(flow.current_future?.days||[])].filter(x=>day(x.date)>=from&&day(x.date)<=to).sort((a,b)=>a.date.localeCompare(b.date));
  if(!unique(raw,x=>day(x.date)))return{status:'incomplete',from,to};
  const rows=raw.map(x=>{const c=x.fix86_columns||{};return{date:day(x.date),cash:number(x.historical?(c.saldo_final_operacional??x.Consolidado?.bank_balance):(c.saldo_final_operacional??c.saldo_final)),d0:number(c.saldo_apos_d0_1??c.liq_d0_1),vested:number(c.saldo_apos_rsu),fgts:number(c.saldo_apos_fgts),resources:{d0:number(c.liq_d0_1_recurso),vested:number(c.rsus_vested),fgts:number(c.fgts)}};});
  const expected=serial(to)-serial(from)+1;
  if(flow.partial===true||flow.historical?.complete===false||flow.current_future?.complete===false||rows.length!==expected||rows.some((x,i)=>x.cash===null||serial(x.date)!==serial(from)+i))return{status:'incomplete',from,to,knownDays:rows.length,expectedDays:expected};
  const worst=key=>rows.some(x=>x[key]===null)?null:rows.reduce((a,b)=>b[key]<a[key]?b:a,rows[0]);
  const episodes=[];let current=null;
  for(const x of rows){if(x.cash<0){if(!current){current={from:x.date,to:x.date,days:0,worst:x.cash,worstDate:x.date,recovery:null};episodes.push(current);}current.to=x.date;current.days++;if(x.cash<current.worst){current.worst=x.cash;current.worstDate=x.date;}}else if(current){current.recovery=x.date;current=null;}}
  return{status:'ready',from,to,days:rows.length,first:rows[0],last:rows.at(-1),worst:worst('cash'),d0Worst:worst('d0'),vestedWorst:worst('vested'),fgtsWorst:worst('fgts'),firstNegative:episodes[0]?.from||null,negativeDays:episodes.reduce((s,x)=>s+x.days,0),episodes};
 }
 function retirement(p){
  const income=number(p.monthlyIncome),withdrawal=number(p.withdrawal),capital=number(p.capital),age=number(p.age),targetAge=number(p.targetAge),growth=number(p.realReturn);
  if(income===null||income<=0||withdrawal===null||withdrawal<=0||withdrawal>1)return{status:'needs_rate'};
  const target=income*12/withdrawal;if(!Number.isFinite(target))return{status:'invalid'};
  const validCapital=capital!==null&&capital>=0,gap=validCapital?Math.max(0,target-capital):null,progress=validCapital?capital/target*100:null;
  const result={status:'needs_assumptions',target,gap,progress,monthly:null,months:null};
  if(!validCapital||age===null||age<0||targetAge===null||targetAge<=0||growth===null||growth<=-1||growth>1)return result;
  const months=Math.round((targetAge-age)*12);result.months=months;
  if(months<=0){result.status=gap===0?'ready':'deadline';result.monthly=gap===0?0:null;return result;}
  const rate=Math.expm1(Math.log1p(growth)/12),factor=Math.pow(1+rate,months);
  const monthly=Math.abs(rate)<1e-12?Math.max(0,target-capital)/months:Math.max(0,(target-capital*factor)*rate/(factor-1));
  if(!Number.isFinite(monthly)||monthly<0)return{...result,status:'invalid'};
  return{...result,status:'ready',monthly:round(monthly)};
 }
 function sensitivity(p){return[.03,.04,.05].map(withdrawal=>({withdrawal,...retirement({...p,withdrawal})}));}
 return Object.freeze({number,cents,round,day,cash,flowSummary,retirement,sensitivity});
});
