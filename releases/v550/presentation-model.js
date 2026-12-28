(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.LTSRootPresentation550=api;})(typeof window==='undefined'?globalThis:window,function(){
 'use strict';
 const number=v=>v===null||v===undefined||v===''||!Number.isFinite(Number(v))?null:Number(v);
 const day=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}/.test(v))return null;if(!v.includes('T'))return v.slice(0,10);return Number.isNaN(Date.parse(v))?null:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(v));};
 const month=v=>{const d=day(v);return d?Number(d.slice(0,4))*12+Number(d.slice(5,7))-1:null;};
 const months=(from,to)=>{const a=month(from),b=month(to);return a!==null&&b!==null&&b>=a?b-a+1:null;};
 const mean=(total,count)=>number(total)!==null&&count>0?Math.round(number(total)*100/count)/100:null;
 const monthLabel=m=>new Intl.DateTimeFormat('pt-BR',{month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(Date.UTC(Math.floor(m/12),m%12,1))).replace('.','');
 function expense(report,range){
  const from=day(range?.from||report?.period?.from),to=day(range?.to||report?.period?.to),count=months(from,to);
  if(!count||count>600)return null;
  const present=new Set((report?.monthly_detail||[]).filter(x=>number(x.total)!==null&&number(x.rows)!==0).map(x=>month(x.month)));
  const gaps=[],missing=[];for(let i=month(from);i<=month(to);i++)if(!present.has(i)){gaps.push(monthLabel(i));missing.push(Math.floor(i/12)+'-'+String(i%12+1).padStart(2,'0')+'-01');}
  return{from,to,months:count,until:day(report?.period?.last_available),total:number(report?.summary?.selected_total),average:mean(report?.summary?.selected_total,count),gaps,missing};
 }
 function year(row,to){const y=Number(row?.year);if(!Number.isInteger(y))return null;const end=day(to)&&Number(to.slice(0,4))===y?to:y+'-12-31';const count=months(y+'-01-01',end);return{months:count,from:y+'-01-01',to:end,average:mean(row.total,count)};}
 function decisions(data,group,isAction){
  const raw=group([...(data?.updates?.items||[])]),operations=raw.filter(isAction).filter(x=>String(x.type)!=='maintenance_request');
  const checks=data?.updates?.maintenance_checks||[],active=checks.filter(x=>x.actionable),groups={};
  for(const c of active)groups[c.group||'Outras verificações']=(groups[c.group||'Outras verificações']||0)+1;
  const cards=number(data?.card_classification_review?.pending_groups)||0,semantic=number(data?.semantic_review?.pending_groups)||0;
  return{total:operations.length+active.length+cards+semantic,operations:operations.length,checks:active.length,cards,semantic,groups,withoutAction:checks.length-active.length,information:raw.filter(x=>!isAction(x)).length};
 }
 function detailDay(text){const s=String(text||''),iso=s.match(/\b(20\d{2}-\d{2}-\d{2})\b/);if(iso)return iso[1];const d=s.match(/\b(\d{2})\/(\d{2})\/(20\d{2})\b/);return d?d[3]+'-'+d[2]+'-'+d[1]:null;}
 function evidence(data,kind){return(data?.updates?.maintenance_checks||[]).filter(x=>String(x.label||'').startsWith(kind+' ')).map(x=>({name:String(x.label).slice(kind.length+1),date:detailDay(x.detail)}));}
 function balances(data,flow){
  const mapped=Object.entries(flow?.bank_evidence_as_of||{}).map(([name,v])=>({name,date:day(typeof v==='object'?v?.as_of:v),scope:'Fluxo'}));
  const positions=(flow?.bank_positions||[]).map(x=>({name:x.institution||x.bank||x.account,date:day(x.position_as_of||x.as_of),scope:'Fluxo'}));
  if(mapped.length||positions.length)return[...new Map([...mapped,...positions].map(x=>[x.name,x])).values()];
  return(data?.wealth?.accounts||[]).map(x=>({name:x.account||x.account_name||x.bank||x.institution||x.name||x.label||'Conta',date:day(x.position_as_of||x.balance_as_of||x.balance_date||x.as_of||x.last_balance_date),scope:'Posições cadastradas'}));
 }
 return Object.freeze({number,day,months,mean,monthLabel,expense,year,decisions,evidence,balances});
});
