/* Presentation only. Inputs and the financial engine remain unchanged. */
(function(root,factory){
 'use strict';const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.LTSPresentation549=api;
})(typeof window==='undefined'?globalThis:window,function(){
 'use strict';
 const number=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))?Number(v):null;
 const day=value=>{
  if(typeof value!=='string')return null;
  if(/^\d{4}-\d{2}-\d{2}$/.test(value))return Number.isNaN(Date.parse(value+'T12:00:00Z'))?null:value;
  if(!/^\d{4}-\d{2}-\d{2}T/.test(value)||Number.isNaN(Date.parse(value)))return null;
  return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
 };
 const period=iso=>{const d=day(iso);return d?Number(d.slice(0,4))*12+Number(d.slice(5,7))-1:null;};
 const monthName=index=>new Intl.DateTimeFormat('pt-BR',{month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(Date.UTC(Math.floor(index/12),index%12,1))).replace('.','');
 function expenseBasis(report){
  const p=report?.period||{},from=day(p.from),to=day(p.to),start=period(from),end=period(to);
  if(start===null||end===null||end<start||end-start>360)return null;
  const months=number(p.months_in_selection),average=number(report.summary?.monthly_average);
  const present=new Set((report.monthly_detail||[]).filter(r=>number(r.rows)!==0&&number(r.total)!==null).map(r=>period(r.month)));
  const gaps=[];for(let i=start;i<=end;i++)if(!present.has(i))gaps.push(monthName(i));
  return {from,to,until:day(p.last_available),months,average,gaps,valid:months===end-start+1&&months>0&&average!==null};
 }
 // Annual bars use the same calendar-month denominator as the selected report,
 // including calendar months for which no transactions have been received.
 // This is a display conversion of existing annual totals, never a forecast.
 function annualTimeline(report,range){
  const first=period(range?.from),last=period(range?.to),groups=new Map();
  if(first===null||last===null||first>last)return {rows:[],title:'Média mensal por ano',unit:'meses do período'};
  for(const row of report?.monthly_detail||[]){
   const m=period(row.month),v=number(row.total);if(m===null||m<first||m>last||v===null)continue;
   const year=Math.floor(m/12),cur=groups.get(year)||0;groups.set(year,cur+Math.round(v*100));
  }
  const rows=[...groups].sort((a,b)=>a[0]-b[0]).map(([year,cents])=>{
   const months=Math.min(last,year*12+11)-Math.max(first,year*12)+1;
   return {label:String(year),periodTotal:cents/100,total:Math.round(cents/months)/100,months};
  });
  return {rows,title:'Média mensal por ano',unit:'meses do período'};
 }
 function bankDates(...sources){
  const byBank=new Map();
  for(const source of sources){
   for(const b of source?.bank_positions||[]){const name=b.institution||b.bank||b.account,d=day(b.as_of||b.position_as_of);if(name&&d&&!byBank.has(name))byBank.set(name,d);}
   const dates=source?.bank_evidence_as_of||source?.bank_dates||{};
   for(const [name,value] of Object.entries(dates)){const d=day(typeof value==='object'?value?.as_of:value);if(d&&!byBank.has(name))byBank.set(name,d);}
  }
  return [...byBank].map(([bank,date])=>({bank,date}));
 }
 return Object.freeze({number,day,expenseBasis,annualTimeline,bankDates});
});
