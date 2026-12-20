/* V178 replaces the V177 polling/drawer layer. Financial facts stay server-side. */
(function(){
 'use strict';
 const outer=document.getElementById('shell'); let generation=0;
 function runtime(){
  'use strict';
    const v233Formatters=[new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}),new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}),new Intl.DateTimeFormat('pt-BR',{month:'short',year:'2-digit'})];

  if(window.__LTS_V178_REVIEW?.installed||!window.__LTS_V176_FLOW_EXPENSE_AUDIT?.installed)return;
  const v168=window.__LTS_V168_STATE,v175=window.__LTS_V175_STATE;
  const previousRender=render,previousNav=renderNav,previousDashboard=dashboard,previousExpenses=despesas;
  const rawFetch=window.fetch.bind(window),inflight=new Map(),cache=new Map();
  const state=window.__LTS_V178_STATE={cash:{status:'idle'},planningUI:{status:'idle'},wealth:{status:'idle'},forecast:{status:'idle'},awards:{status:'idle'},dashboardReport:{status:'idle'},detail:null,errors:[],diagnostics:[],date:null};
  let openingReads=null,dashboardFlight=null,dashboardSerial=0,deferredDetailRecovery=null;
  let cashFlight=null,cashActive=null,cashDemand=null,cashRevision=0,cashAuthEpoch=0;
  const cashGeneration=()=>typeof BOOT!=='undefined'?BOOT.generation:(typeof D!=='undefined'?D:null);
  let cashSessionGeneration=cashGeneration(),cashSessionEpoch=cashAuthEpoch,cashCalendarDay=null;
  const arr=x=>Array.isArray(x)?x:[],finite=x=>x==null||x===''?null:(Number.isFinite(Number(x))?Number(x):null);
  const money=x=>finite(x)==null?'—':v233Formatters[0].format(Number(x));
  const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const normalize=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const day=()=>v233Formatters[1].format(new Date());
  const dateLabel=x=>/^\d{4}-\d{2}-\d{2}$/.test(String(x))?x.split('-').reverse().join('/'):String(x||'—');
  const monthLabel=x=>/^\d{4}-\d{2}/.test(String(x))?v233Formatters[2].format(new Date(String(x).slice(0,7)+'-01T12:00:00Z')):'Histórico';
  const total=xs=>xs.reduce((a,b)=>a+(finite(b)||0),0);
  const template=html=>{const t=document.createElement('template');t.innerHTML=html;return t};
  const yearRange=()=>({from:day().slice(0,4)+'-01-01',to:day(),label:'Ano atual'});
  function reportRange(){
   const s=v168.expense,t=day();let from=t.slice(0,4)+'-01-01';
   if(s.key==='all')from='2013-10-10';
   else if(s.key==='6m'||s.key==='12m'){const d=new Date(t.slice(0,7)+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()-(s.key==='6m'?5:11));from=d.toISOString().slice(0,10)}
   else if(s.key==='custom')return{from:s.customFrom||from,to:s.customTo||t,label:'Período personalizado'};
   return{from,to:t,label:s.key==='all'?'Desde 2013':s.key==='6m'?'6 meses':s.key==='12m'?'12 meses':'Ano atual'};
  }
  const safeMessage=error=>String(error?.message||error||'Falha').replace(/Bearer\s+\S+/gi,'Bearer [redacted]').replace(/eyJ[A-Za-z0-9._-]+/g,'[redacted]').slice(0,240);
  function cashReasons(s){
   const x=s?.data,reasons=[];
   if(s?.status!=='ready')reasons.push('reader_'+String(s?.status||'missing'));
   if(s?.date!==day())reasons.push('client_date_mismatch');
   if(x?.as_of!==day())reasons.push('server_date_mismatch');
   if(x?.status!=='complete')reasons.push('payload_not_complete');
   const fields=['cash','d0','brokerage_available','available_total'];
   for(const field of fields)if(finite(x?.[field])==null)reasons.push('non_finite_'+field);
   if(fields.every(field=>finite(x?.[field])!=null)&&Math.abs(total([x.cash,x.d0,x.brokerage_available])-Number(x.available_total))>=0.02)reasons.push('sum_mismatch');
   return reasons;
  }
  function publishCashDiagnostic(){
   const s=state.cash,x=s?.data,last=state.diagnostics.filter(d=>d.name==='lts_browser_cash_today_v242').slice(-5);
   const summary={build:'v179-cash-recovery-1',local_day:day(),reader_status:s?.status||'missing',state_date:s?.date||null,error:s?.error||null,reasons:cashReasons(s),payload:x?{server_status:x.status||null,server_as_of:x.as_of||null,fields:{cash:finite(x.cash)!=null,d0:finite(x.d0)!=null,brokerage_available:finite(x.brokerage_available)!=null,available_total:finite(x.available_total)!=null},sum_consistent:[x.cash,x.d0,x.brokerage_available,x.available_total].every(v=>finite(v)!=null)?Math.abs(total([x.cash,x.d0,x.brokerage_available])-Number(x.available_total))<0.02:null}:null,history:last,concurrent:state.diagnostics.slice(-20).map(d=>({name:d.name,outcome:d.outcome,http_status:d.http_status,duration_ms:d.duration_ms}))};
   document.documentElement.setAttribute('data-lts-v179-cash-diagnostic',JSON.stringify(summary));
  }
  function recordDiagnostic(entry){state.diagnostics.push({...entry,at:new Date().toISOString()});state.diagnostics=state.diagnostics.slice(-50);publishCashDiagnostic()}
  function logError(name,error){state.errors.push({reader:name,message:safeMessage(error),code:error?.code||null,http_status:error?.httpStatus||null,at:new Date().toISOString()});state.errors=state.errors.slice(-30)}
  async function request(name,args={},timeout=20000,force=false,isCurrent=null,freshCash=false){
   const started=Date.now();let httpStatus=null,serverCode=null;
   const auth=await S.auth.getSession(),token=auth?.data?.session?.access_token;
   if(isCurrent&&!isCurrent()){const error=Error('Leitura substituída.');error.code='CASH_SUPERSEDED';throw error}
   if(!token){const error=Error('Sessão indisponível. Entre novamente.');error.code='SESSION_UNAVAILABLE';recordDiagnostic({name,outcome:'session_unavailable',http_status:null,server_code:null,duration_ms:Date.now()-started,message:safeMessage(error)});throw error}
   const key=token+'|'+name+'|'+JSON.stringify(args)+'|'+(window.__LTS_V227_TRANSPORT?.revision||0),stored=cache.get(key);
   if(!force&&stored&&Date.now()-stored.time<30000)return structuredClone(stored.data);
   if(!force&&inflight.has(key))return structuredClone(await inflight.get(key));
   const job=(async()=>{
    const abort=new AbortController();let timer;const startTimer=()=>{timer=setTimeout(()=>abort.abort(),timeout)};if(!window.__LTS_V227_TRANSPORT?.installed)startTimer();
    try{
     const res=await rawFetch(U+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:K,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(args),signal:abort.signal,cache:freshCash?'reload':'default',ltsOnReadStart:startTimer});
     httpStatus=res.status;let data;
     try{data=await res.json()}catch(parseError){const error=Error('Resposta inválida do serviço.');error.code='INVALID_JSON';error.httpStatus=res.status;throw error}
     serverCode=data?.code||null;
     if(!res.ok){const error=Error(data?.message||'Falha na leitura.');error.code=serverCode||'HTTP_ERROR';error.httpStatus=res.status;throw error}
     recordDiagnostic({name,outcome:'success',http_status:res.status,server_code:serverCode,duration_ms:Date.now()-started,message:null});
     cache.set(key,{time:Date.now(),data});if(cache.size>32)cache.delete(cache.keys().next().value);return data;
    }catch(error){const outcome=error?.name==='AbortError'?'client_timeout':error?.code==='SESSION_UNAVAILABLE'?'session_unavailable':error?.httpStatus?'http_error':'network_error';try{error.ltsOutcome=outcome}catch{}recordDiagnostic({name,outcome,http_status:error?.httpStatus||httpStatus,server_code:error?.code||serverCode,duration_ms:Date.now()-started,message:safeMessage(error)});logError(name,error);throw error}finally{clearTimeout(timer)}
   })();
   inflight.set(key,job);try{return structuredClone(await job)}finally{if(inflight.get(key)===job)inflight.delete(key)}
  }
  window.fetch=async function(input,init){
   const url=typeof input==='string'?input:input?.url||'',name=url.split('/').pop();
   let target=null;
   if(/^lts_browser_expense_executive_v\d+$/.test(name))target='lts_browser_expenses_v229';
   if(/^lts_browser_monthly_balance_v\d+$/.test(name))target='lts_browser_monthly_v229';
   if(!target)return rawFetch(input,init);
   try{const args=JSON.parse(init?.body||'{}'),data=await request(target,args,22000);return new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}})}
   catch(error){return new Response(JSON.stringify({message:'Não foi possível atualizar este relatório.'}),{status:503,headers:{'Content-Type':'application/json'}})}
  };
  async function loadState(key,name,args={},force=false){
   const s=state[key];if(s.status==='loading'||(!force&&s.status!=='idle'))return;
   const token=(s.token||0)+1;s.token=token;s.status='loading';s.error=null;s.outcome=null;s.code=null;s.httpStatus=null;
   try{const value=await request(name,args,key==='planningUI'?48000:20000,force);if(state[key]!==s||s.token!==token)return;s.data=value;s.date=day();s.status='ready';if(key==='wealth'&&!v168.wealth.loading){v168.wealth.data=value;v168.wealth.error=null}}
   catch(e){if(state[key]===s&&s.token===token){s.status='error';s.error=String(e.message||e);s.outcome=e?.ltsOutcome||null;s.code=e?.code||null;s.httpStatus=e?.httpStatus||null}}
   finally{if(state[key]===s&&s.token===token){publishCashDiagnostic();queueMicrotask(()=>{if(D&&!N.classList.contains('hidden'))render()})}}
   return true;
  }
  function forecastCoverage(parts,from,to){
   const parseDate=value=>{
    if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
    const stamp=Date.parse(value+'T12:00:00Z');
    return Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===value?stamp:null;
   };
   const start=parseDate(from),end=parseDate(to),seen=new Set();
   const result={complete:false,from,to,expected_days:start!=null&&end!=null&&end>=start?(end-start)/86400000+1:0,received_days:0,reason:null};
   if(!result.expected_days){result.reason='invalid_horizon';return result}
   const numeric=value=>(typeof value==='number'||(typeof value==='string'&&value.trim()!==''))&&Number.isFinite(Number(value));
   for(const part of parts){
    const rows=part?.flow?.current_future?.days;
    if(!Array.isArray(rows)){result.reason='invalid_days';return result}
    for(const row of rows){
     const stamp=parseDate(row?.date);
     if(stamp==null){result.reason='invalid_date';return result}
     if(stamp<start||stamp>end)continue;
     if(seen.has(row.date)){result.reason='duplicate_date';return result}
     seen.add(row.date);result.received_days=seen.size;
     if(['saldo_apos_d0_1','saldo_apos_rsu','saldo_apos_fgts'].some(key=>!numeric(row.fix86_columns?.[key]))){result.reason='unknown_resource';return result}
    }
   }
   if(seen.size!==result.expected_days){result.reason='missing_dates';return result}
   result.complete=true;return result;
  }
  function mergeForecast(parts){
   const days=new Map(),events=new Map();
   for(const part of parts){const f=part?.flow?.current_future||{};for(const d of arr(f.days))days.set(d.date,d);for(const e of arr(f.events))events.set([e.source,e.source_ref,e.event_date].join('|'),e)}
   return{ok:true,complete:!parts.some(p=>p?.complete===false),incomplete_families:[...new Set(parts.flatMap(p=>p?.incomplete_families||[]))],flow:{fgts_projection_contract:parts.at(-1)?.flow?.fgts_projection_contract||null,current_future:{days:[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)),events:[...events.values()]}}};
  }
  function observedTodayForForecast(cashDay,forecast){
   const observed=structuredClone(cashDay);
   if(forecast?.complete===false){
    observed.projection_complete=false;
    observed.incomplete_families=forecast.incomplete_families||[];
    observed.fix86_columns={...observed.fix86_columns,liq_d30:null};
   }
   return observed;
  }
  async function loadForecast(force=false){
   const s=state.forecast;
   if(window.__LTS_V269_COMPLETENESS?.().incomplete){
    if(!s.sourceBlocked){s.token=(s.token||0)+1;s.sourceBlocked=true;s.status='incomplete';s.parts=[];s.data=null;s.error=null;state.planningUI={status:'incomplete',date:day(),data:null};}
    return;
   }
   if(s.sourceBlocked){s.sourceBlocked=false;s.status='idle';}
   if(s.status==='loading'||(!force&&s.status!=='idle'))return;
   const token=(s.token||0)+1;s.token=token;s.status='loading';s.date=day();s.parts=[];s.data=null;s.error=null;let releaseWaiting;s.waiting=new Promise(resolve=>{releaseWaiting=resolve});
   const now=day(),year=Number(now.slice(0,4)),past=new Date(now+'T12:00:00Z');past.setUTCDate(past.getUTCDate()-5);const ranges=[{p_from:past.toISOString().slice(0,10),p_to:(year+(window.__LTS_V412_PROJECTION?.model?5:1))+'-12-31'}];
   state.planningUI={status:'loading',date:now,data:null};
   try{
    for(const r of ranges){let p;try{p=await request('lts_browser_flow_v242',r,48000,force)}catch(error){if(state.forecast!==s||s.token!==token)return;if(!['40001','57014'].includes(String(error?.code))&&![408,429,500,502,503,504].includes(Number(error?.httpStatus)))throw error;p=await request('lts_browser_flow_v242',r,48000,true)}if(state.forecast!==s||s.token!==token)return;
     if(!arr(p?.flow?.current_future?.days).length)throw Error('Projeção sem dias retornados.');s.parts.push(p);const coverage=forecastCoverage(s.parts,now,ranges[0].p_to);s.data=mergeForecast(s.parts);s.data.coverage=coverage;if(!coverage.complete)s.data.complete=false;render();}
    const authToken=(await S.auth.getSession())?.data?.session?.access_token;
    if(state.forecast!==s||s.token!==token)return;s.status=s.data?.complete===false?'incomplete':'ready';s.updatedAt=Date.now();s.authToken=authToken;
    const rows=arr(s.data?.flow?.current_future?.days).filter(d=>d.date>=now&&d.date<=ranges[0].p_to),first=key=>rows.find(d=>finite(d.fix86_columns?.[key])!=null&&Number(d.fix86_columns[key])<0)?.date||null;
    state.planningUI=s.data?.complete===false||rows.some(d=>['saldo_apos_d0_1','saldo_apos_rsu','saldo_apos_fgts'].some(k=>finite(d.fix86_columns?.[k])==null))?{status:'incomplete',date:now,data:null}:{status:'ready',date:now,data:{version:'planning-ui-contract-v2',scenario_revision:'v242',period_to:ranges[0].p_to,d01_first_need:first('saldo_apos_d0_1'),rsu_first_need:first('saldo_apos_rsu'),fgts_first_negative:first('saldo_apos_fgts'),fgts_covers_horizon:!first('saldo_apos_fgts')}};
   }catch(e){if(state.forecast===s&&s.token===token){s.status=s.parts.length?'partial':'error';s.error=String(e.message||e);state.planningUI={status:'error',date:now,data:null}}}
   finally{releaseWaiting();if(state.forecast===s&&s.token===token&&D&&!N.classList.contains('hidden'))render()}
  }
  function retryableCashFailure(s){return s?.status==='error'&&(s.outcome==='client_timeout'||s.outcome==='network_error'||String(s.code)==='57014'||[408,429,500,502,503,504].includes(Number(s.httpStatus)))}
  const cashVisible=()=>D&&!N.classList.contains('hidden')&&(V==='Dashboard'||V==='Fluxo Diário');
  document.addEventListener('change',event=>{
   const control=event.target;
   if(!control?.matches?.('input[data-cdb-projection]')||!cashVisible())return;
   const inOptions=!!control.closest('#v402-d01-origin');
   const menu=control.closest('.v382-tool-body'),offset=menu?.scrollTop||0;
   if(!parent.LTSApplications?.setEnabled(window,control.checked))return;
   render();
   if(inOptions){
    const panel=document.getElementById('v402-d01-origin');
    const tools=panel?.closest('details.v382-tools');
    if(tools)tools.open=true;
    if(panel)panel.open=true;
    const body=panel?.closest('.v382-tool-body');
    if(body)body.scrollTop=offset;
   }
   document.querySelector('input[data-cdb-projection]')?.focus({preventScroll:true});
  });
  const transportRevision=()=>window.__LTS_V227_TRANSPORT?.revision||0;
  function syncCashContext(){
   const session=cashGeneration(),date=day();
   if(cashCalendarDay===null)cashCalendarDay=state.cash.date||date;
   const sessionChanged=session!==cashSessionGeneration||cashSessionEpoch!==cashAuthEpoch;
   if(!sessionChanged&&date===cashCalendarDay)return;
   cashSessionGeneration=session;cashSessionEpoch=cashAuthEpoch;cashCalendarDay=date;
   cashRevision++;cashDemand=null;dashboardSerial++;
   // The shipped auth shim has no auth callbacks. BOOT transitions must also
   // retire every V179 slot captured by reads from the preceding session.
   for(const key of sessionChanged?['cash','wealth','forecast','awards','dashboardReport','planningUI']:['cash']){
    const previous=state[key];previous.token=(previous.token||0)+1;
    state[key]={status:'idle',token:previous.token};
   }
   if(sessionChanged){state.date=null;closeDetail()}
   cache.clear();window.__LTS_V227_TRANSPORT?.invalidate?.(false);
   // state.date belongs to the complete dashboard, not this cash-only reader.
  }
  function cashTicketCurrent(ticket){
   return !!D&&!N.classList.contains('hidden')&&ticket.session===cashGeneration()&&ticket.authEpoch===cashAuthEpoch&&ticket.date===day()&&ticket.revision===cashRevision&&state.cash===ticket.slot&&ticket.slot.token===ticket.token;
  }
  function cashReadCurrent(ticket){return cashTicketCurrent(ticket)&&ticket.transport===transportRevision()}
  function recoverCashOnly(){
   syncCashContext();if(cashVisible()&&state.cash.status==='idle')refreshCashOnly();
  }
  async function readCashTicket(ticket){
   const s=ticket.slot;
   try{
    for(let attempt=0;attempt<2;attempt++){
     if(!cashReadCurrent(ticket))return;
     try{
      const value=await request('lts_browser_cash_today_v242',{},20000,true,()=>cashReadCurrent(ticket),ticket.freshCash);
      if(!cashReadCurrent(ticket))return;
      s.data=value;s.date=ticket.date;s.sessionGeneration=ticket.session;s.authEpoch=ticket.authEpoch;s.status='ready';return;
     }catch(error){
      if(!cashReadCurrent(ticket))return;
      s.status='error';s.error=String(error.message||error);s.outcome=error?.ltsOutcome||null;s.code=error?.code||null;s.httpStatus=error?.httpStatus||null;
      if(attempt===0&&retryableCashFailure(s)){s.status='loading';s.error=null;continue}
      return;
     }
    }
   }finally{
    if(cashReadCurrent(ticket)){
     publishCashDiagnostic();queueMicrotask(()=>{if(cashReadCurrent(ticket)&&cashVisible())render()});
    }else{
     // A cache-only revision may change during getSession without a UI event.
     // Retire that ticket and queue one current replacement after this RPC ends.
     if(cashTicketCurrent(ticket)){s.token++;s.status='idle';s.data=null}
     recoverCashOnly();
    }
   }
  }
  function refreshCashOnly(force=false){
   syncCashContext();if(!D||N.classList.contains('hidden'))return Promise.resolve(false);
   const s=state.cash;
   if((cashActive&&cashReadCurrent(cashActive))||(cashDemand&&cashReadCurrent(cashDemand)))return cashFlight;
   if(!force&&s.status!=='idle'&&s.status!=='loading')return Promise.resolve(false);
   s.token=(s.token||0)+1;s.status='loading';s.data=null;s.error=null;s.outcome=null;s.code=null;s.httpStatus=null;
   const ticket=cashDemand={slot:s,token:s.token,freshCash:force,session:cashGeneration(),authEpoch:cashAuthEpoch,date:day(),revision:cashRevision,transport:transportRevision()};
   queueMicrotask(()=>{if(cashReadCurrent(ticket)&&cashVisible())render()});
   if(!cashFlight){
    cashFlight=Promise.resolve().then(async()=>{
     try{while(cashDemand){const ticket=cashDemand;cashDemand=null;cashActive=ticket;await readCashTicket(ticket)}}
     finally{cashActive=null;cashFlight=null}
     return true;
    });
   }
   return cashFlight;
  }
  async function priorityCash(force=false,serial){
   const reading=refreshCashOnly(force);
   queueMicrotask(()=>{if(serial===dashboardSerial&&cashVisible())render()});
   return reading;
  }
  function startDashboard(force=false,alreadyInvalidated=false){
   syncCashContext();
   if(force&&!alreadyInvalidated){cache.clear();window.__LTS_V227_TRANSPORT?.invalidate?.()}
   const t=day();
   const changed=state.date!==t;
   if(changed){window.__LTS_V227_TRANSPORT?.invalidate?.(false);state.date=t;dashboardSerial++;for(const k of ['cash','wealth','awards','forecast','dashboardReport','planningUI']){state[k].token=(state[k].token||0)+1;state[k].status='idle';state[k].data=null}cache.clear()}
   if(dashboardFlight){
    const waitingSerial=dashboardSerial,waitingSession=cashGeneration(),waitingAuthEpoch=cashAuthEpoch,waitingRevision=cashRevision;
    return(changed||force)?dashboardFlight.then(()=>{
     if(!D||N.classList.contains('hidden')||waitingSerial!==dashboardSerial||waitingSession!==cashGeneration()||waitingAuthEpoch!==cashAuthEpoch||waitingRevision!==cashRevision||t!==day())return;
     return startDashboard(force,true);
    }):dashboardFlight;
   }
   const serial=++dashboardSerial,r=yearRange();
   const mainReads=(async()=>{
    const position=priorityCash(force,serial);
    if(serial!==dashboardSerial||V!=='Dashboard'){await position;return;}
    const expenses=loadState('dashboardReport','lts_browser_expenses_v229',{p_from:r.from,p_to:r.to},force);
    await Promise.all([position,expenses]);
   })();
   openingReads={serial,promise:mainReads};
   const job=mainReads.then(async()=>{
    if(serial!==dashboardSerial||V!=='Dashboard')return;
    // Yield once so an opening bank collection can reserve the transport
    // before the long-range forecast and secondary summaries enter the queue.
    await new Promise(resolve=>setTimeout(resolve,0));
    if(serial!==dashboardSerial||V!=='Dashboard')return;
    await loadForecast(force);
    if(serial!==dashboardSerial||V!=='Dashboard')return;
    await loadState('wealth','lts_browser_wealth_detail_v242',{},force);
    if(serial===dashboardSerial)await loadState('awards','lts_browser_awards_v178',{},force);
   }).catch(error=>logError('dashboard_orchestration',error));
   dashboardFlight=job;job.finally(()=>{if(dashboardFlight===job)dashboardFlight=null});return job;
  }
  function cashComplete(s){const x=s.data;return s.status==='ready'&&s.sessionGeneration===cashGeneration()&&s.authEpoch===cashAuthEpoch&&s.date===day()&&x?.as_of===day()&&x.status==='complete'&&x.version==='cash-today-v179-current-canonical'&&[x.cash,x.d0,x.brokerage_available,x.available_total].every(v=>finite(v)!=null)&&Math.abs(total([x.cash,x.d0,x.brokerage_available])-Number(x.available_total))<0.02}
  function kpi(root,label,value,note,newLabel){
   const el=[...root.querySelectorAll('.v168-kpi')].find(x=>normalize(x.querySelector('span')?.textContent).trim()===normalize(label));
   if(!el)return;
   if(newLabel)el.querySelector('span').textContent=newLabel;
   el.querySelector('strong').textContent=money(value);
   if(el.querySelector('small'))el.querySelector('small').textContent=note||'';
   return el;
  }
  function presentation(data,filtered=false){
   if(!data?.presentation)return null;
   return window.parent.LTSExpensePresentation.build(data.presentation,filtered?(state.hierarchyScope||{}):{});
  }
  function presentationButton(name,scope,value,label=name){
   return '<button type="button" class="v353-open" data-v353-scope="'+escape(JSON.stringify(scope))+'" data-v353-label="'+escape(label)+'" data-v353-total="'+Number(value)+'">'+escape(name)+'</button>';
  }
  function presentationTree(nodes){
   return arr(nodes).map(n=>{
    const key=JSON.stringify(n.scope),moneyButton=presentationButton(money(n.net),n.scope,n.net,n.name);
    const parts=n.compensations>0?'<div class="v353-parts">'+presentationButton('Bruto '+money(n.gross),{...n.scope,sign:'gross'},n.gross,n.name+' · bruto')+' · '+presentationButton('Compensações −'+money(n.compensations),{...n.scope,sign:'compensations'},-n.compensations,n.name+' · compensações')+'</div>':'';
    if(!n.children.length)return '<div class="v353-leaf"><div class="v353-nodehead">'+presentationButton(n.name,n.scope,n.net)+'<b>'+moneyButton+'</b></div>'+parts+'</div>';
    return '<details class="v353-node" data-v353-node="'+escape(key)+'"'+(state.hierarchyExpanded?.has(key)?' open':'')+'><summary><span>'+escape(n.name)+'</span><b>'+moneyButton+'</b></summary>'+parts+'<div class="v353-children">'+presentationTree(n.children)+'</div></details>';
   }).join('');
  }
  function presentationPanel(model){
   const s=model.summary,scope=model.scope,option=(xs,value)=>'<option value="">Todos</option>'+arr(xs).map(o=>'<option value="'+escape(o.key)+'"'+(value===o.key?' selected':'')+'>'+escape(o.label)+'</option>').join('');
   const metric=(label,value,sign,totalValue=value)=>'<button type="button" class="v353-open v353-metric" data-v353-scope="'+escape(JSON.stringify({...scope,sign}))+'" data-v353-label="'+escape(label)+'" data-v353-total="'+Number(totalValue)+'"><span>'+label+'</span><strong>'+money(value)+'</strong></button>';
   return '<div class="v353-presentation"><label class="v463-payment">Mostrar gastos de<select data-v353-filter="payment" aria-label="Forma de pagamento"'+(model.paymentAvailable?'':' disabled')+'>'+[['','Todos os gastos'],['card','Todos os cartões'],['account','Contas correntes']].map(([key,label])=>'<option value="'+key+'"'+((scope.payment||'')===key?' selected':'')+'>'+label+'</option>').join('')+'</select></label><div class="v353-metrics">'+metric('Gastos',s.gross,'gross')+metric('Créditos e estornos',s.compensations,'compensations',-s.compensations)+metric('Total',s.net,'net')+'</div><div class="v353-controls"><label>Organizar por<select data-v353-view>'+[['type','Tipo de gasto'],['property','Bem relacionado'],['tax','Tributos']].map(([k,v])=>'<option value="'+k+'"'+(scope.view===k?' selected':'')+'>'+v+'</option>').join('')+'</select></label><details class="v353-filters"'+(state.hierarchyFiltersOpen?' open':'')+'><summary>Filtros complementares</summary><div>'+[['property','Bem'],['person','Pessoa'],['center_cost','Centro de custo']].map(([k,label])=>'<label>'+label+'<select data-v353-filter="'+k+'">'+option(model.dimensions?.[k],scope[k])+'</select></label>').join('')+'</div></details></div><p class="v353-tree-note">Abra uma categoria ou toque no valor para ver os lançamentos.</p><div class="v353-tree">'+(model.nodes.length?presentationTree(model.nodes):'<p>Nenhum lançamento neste filtro.</p>')+'</div></div>';
  }

  function reportRank(data,limit=99,includeCoverage=false){
   if(data?.presentation){try{const model=presentation(data);return '<div class="v178-rank">'+model.nodes.filter(n=>includeCoverage||n.name!=='Sem composição individual').slice(0,limit).map((n,i)=>'<div class="v178-rankrow"><span>'+(i+1)+'</span><div>'+presentationButton(n.name,n.scope,n.net)+'</div>'+presentationButton(money(n.net),n.scope,n.net,n.name)+'</div>').join('')+'</div>'}catch{return '<p>Não foi possível conferir os grupos deste período.</p>'}}
   const list=arr(data?.management_groups).filter(g=>includeCoverage||!['Faturas conciliadas pelo total','Faturas sem composição individual'].includes(g.name)).slice(0,limit),max=Math.max(1,...list.map(g=>Math.abs(g.total)));
   return '<div class="v178-rank">'+list.map((g,i)=>'<div class="v178-rankrow"><span>'+(i+1)+'</span><div><button type="button" class="v178-open title" data-group="'+escape(g.name)+'">'+escape(window.LTSCategoryDisplay.category(g.name))+'</button><i><u style="width:'+Math.max(1,Math.abs(g.total)/max*100)+'%"></u></i></div><button type="button" class="v178-open amount" data-group="'+escape(g.name)+'">'+money(g.total)+'</button></div>').join('')+'</div>';
  }
  function dashboard178(){
   const ds=v168.dashboard;ds.started=true;ds.loading=false;ds.error=null;ds.detailErrors=[];
   ds.data=ds.data||{};
   ds.data.planningUI=state.planningUI.status==='ready'&&state.planningUI.date===day()?state.planningUI.data:null;
   if(state.wealth.data)ds.data.wealth=state.wealth.data;
   if(state.dashboardReport.data)ds.data.expense=state.dashboardReport.data;
   const f=state.forecast.date===day()?state.forecast.data:null;
   ds.data.flow=f?structuredClone(f):{flow:{current_future:{days:[],events:[]}}};
   if(cashComplete(state.cash)&&state.cash.data.day?.date===day()){
    const days=ds.data.flow.flow.current_future.days.filter(d=>d.date!==day());days.unshift(observedTodayForForecast(state.cash.data.day,f));ds.data.flow.flow.current_future.days=days;
   }
   const estimatedCdb=parent.LTSApplications?.scenario(window);
   if(estimatedCdb){
    const period=ds.data.flow.flow.current_future;
    period.days=parent.LTSApplications.projectDays(period.days,estimatedCdb);
   }
   const saved=v175.expense.data;
   v175.expense.data=state.dashboardReport.data||null;
   let html;try{html=previousDashboard()}finally{v175.expense.data=saved}
   const t=template(html),root=t.content.querySelector('.v168-dashboard');if(!root)return html;
   root.querySelectorAll('.v168-loadstatus').forEach(x=>x.remove());
   const complete=cashComplete(state.cash),c=complete?state.cash.data:null;
   const pendingCash=state.cash.status==='idle'||state.cash.status==='loading';
   const note=pendingCash?'Carregando…':complete?'Calculado para '+dateLabel(c.as_of):'Indisponível';
   kpi(root,'Contas correntes hoje',c?.cash,note);
   kpi(root,'Aplicações D0',c?.d0,'');
   kpi(root,'RSUs já disponíveis',c?.brokerage_available,'');
   kpi(root,'FGTS',null,'');
   kpi(root,'Total disponível hoje',c?.available_total,'');
   parent.LTSApplications?.renderPositions(document,root,c,state.wealth.status==='ready'?state.wealth.data?.fgts_position:null);
   const warnings=[];
   if(!complete)warnings.push(pendingCash?'Atualizando a posição de caixa…':'Não foi possível obter a posição completa de caixa.');
   if(state.wealth.status==='error')warnings.push('Posições patrimoniais não atualizadas.');
   if(state.planningUI.status==='error')warnings.push('Planejamento não atualizado.');
   if(state.dashboardReport.status==='error')warnings.push('Relatório de despesas não atualizado.');
   if(warnings.length)(root.querySelector('.v168-pagehead')||root.firstElementChild)?.insertAdjacentHTML('afterend','<div class="v178-notice" role="status">'+escape(warnings.join(' '))+' <button class="v178-refresh">Tentar novamente</button></div>');
   const cards=[...root.querySelectorAll('.v168-card')];
   const forecastReady=!!f&&f.complete!==false&&arr(f.flow?.current_future?.days).length>1&&state.forecast.date===day();
   if(!forecastReady){for(const card of cards.filter(x=>/Evolução projetada|O que exige decisão/.test(x.querySelector('h2')?.textContent||''))){const head=card.querySelector('.v168-cardhead')?.outerHTML||'';card.innerHTML=head+'<div class="v178-empty" role="status">'+(state.forecast.status==='loading'?'<span class="v242-spinner" style="display:inline-block;vertical-align:middle;margin-right:8px" aria-hidden="true"></span>Carregando projeção…':(state.forecast.status==='idle'?'Aguardando carregamento da projeção…':(f?.coverage?.complete===false?'Projeção incompleta. Atualize para conferir todo o período.':f?.complete===false?'Projeção consolidada incompleta: C6 em conferência. Os demais bancos continuam disponíveis no fluxo.':'Projeção indisponível.')))+'</div><button class="v178-refresh">Atualizar projeção</button>'}}
   else if(state.forecast.status!=='ready'){
    const last=arr(f.flow.current_future.days).at(-1)?.date;const title=cards.find(x=>/Evolução projetada/.test(x.querySelector('h2')?.textContent||''))?.querySelector('h2');if(title)title.textContent='Evolução projetada até '+dateLabel(last);
    cards.find(x=>/Evolução projetada/.test(x.querySelector('h2')?.textContent||''))?.insertAdjacentHTML('beforeend','<div class="v178-notice">Projeção disponível até '+escape(dateLabel(last))+'. O restante ainda não foi atualizado.</div>');
   }
   const exp=cards.find(x=>/Principais grupos/.test(x.querySelector('h2')?.textContent||''));
   if(exp){const head=exp.querySelector('.v168-cardhead')?.outerHTML||'';exp.innerHTML=head+(state.dashboardReport.data?reportRank(state.dashboardReport.data,12):'<div class="v178-empty">'+(state.dashboardReport.status==='error'?'Despesas indisponíveis.':'Carregando despesas…')+'</div>');exp.dataset.v178Scope='dashboard'}
   if(estimatedCdb)parent.LTSApplications.dashboardToggle(root,estimatedCdb);
   kpi(root,'Total de despesas do período',state.dashboardReport.data?.summary?.selected_total,dateLabel(yearRange().from)+' a '+dateLabel(yearRange().to));
   publishCashDiagnostic();return t.innerHTML;
  }
  function expenses178(){
   const html=previousExpenses(),t=template(html),root=t.content.querySelector('.v168-expenses');if(!root)return html;
   root.querySelectorAll('.v175-property,.v174-property-note,.v175-sale-strip,.v174-audit-strip').forEach(e=>e.remove());
   root.querySelectorAll('.v175-open-issues').forEach(e=>{e.innerHTML='<div class="v178-notice">Há movimentações aguardando confirmação. Consulte Atualizações.</div>'});
   root.querySelectorAll('.v175-coverage,.v172-coverage,.v174-coverage,.v171-reconciliation').forEach(e=>e.remove());
   const data=v175.expense.data,tab=v168.expense.tab;
   if(['overview','categories'].includes(tab)&&Array.isArray(data?.management_groups)){
    const cards=[...root.querySelectorAll('.v168-card')],target=tab==='categories'?root.querySelector('.v175-categories'):cards.find(x=>/maiores grupos|despesas por categoria/i.test(x.querySelector('h2')?.textContent||''));
    if(target){
     const head=target.querySelector('.v168-cardhead')?.outerHTML||'';
     if(data.presentation){try{target.innerHTML=head+presentationPanel(presentation(data,true));}catch{target.innerHTML=head+'<p role="alert">Não foi possível conferir os totais. Atualize o relatório.</p><button class="v168-btn v353-retry">Atualizar relatório</button>';}}
     else target.innerHTML=head+reportRank(data,tab==='overview'?15:99,true);
     target.dataset.v178Scope='expenses';
    }
   }
   root.querySelectorAll('.v168-cardhead span').forEach(e=>{if(/^Composição auditada$/i.test(e.textContent.trim()))e.textContent='Composição'});
   return t.innerHTML;
  }
  let sequence=0,lastFocus=null,cipoModal=null,cipoReturn=null;
  const detailHistory=[];
  const apartment='Apartamento · CIPÓ 396';
  function closeDetail(){deferredDetailRecovery=null;sequence++;detailHistory.length=0;state.detail=null;cipoReturn=null;document.getElementById('v178Drawer')?.remove();if(lastFocus?.isConnected)lastFocus.focus();lastFocus=null}
  function closeCipo(){const current=cipoModal;cipoModal=null;current?.host.remove();if(current?.badge)current.badge.hidden=current.badgeHidden;if(current?.focus?.isConnected)current.focus.focus()}
  function cipoCurrent(c){return c===cipoModal&&c.host.isConnected&&c.route===V&&c.session===cashGeneration()&&c.epoch===cashAuthEpoch&&c.day===day()&&!!D&&!N.classList.contains('hidden')}
  async function openCipoReconciliation(wealth,force=false){
   closeCipo();closeDetail();
   if(force){cache.clear();window.__LTS_V227_TRANSPORT?.invalidate(false);}
   const host=document.createElement('div');host.id='v359Cipo';host.className='v168-modal-bg';
   host.innerHTML='<section class="v168-modal v359-property" role="dialog" aria-modal="true" aria-labelledby="v359CipoTitle"><header><div><h2 id="v359CipoTitle">CIPÓ 396 · composição dos gastos</h2><p>Da aquisição às despesas do imóvel.</p></div><button type="button" class="v168-btn v359-close" aria-label="Fechar composição de Cipó">×</button></header><div class="v359-content" role="status">Carregando lançamentos…</div></section>';
   const c=cipoModal={host,focus:document.activeElement,wealth,route:V,session:cashGeneration(),epoch:cashAuthEpoch,day:day(),range:{from:'2013-10-10',to:day()}};
   c.badge=window.parent.document.getElementById('release-badge-v183');c.badgeHidden=c.badge?.hidden;if(c.badge)c.badge.hidden=true;
   document.body.appendChild(host);host.querySelector('.v359-close').onclick=closeCipo;
   host.onclick=e=>{if(e.target===host)closeCipo()};
   host.addEventListener('keydown',e=>{if(e.key==='Escape')closeCipo();if(e.key==='Tab'){const els=[...host.querySelectorAll('button,summary,a[href],input')].filter(x=>x.getClientRects().length),first=els[0],last=els.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}});
   host.querySelector('.v359-close').focus();
   try{
    let currentWealth=null;
    try{currentWealth=await request('lts_browser_wealth_detail_v242',{},22000,force,()=>cipoCurrent(c));}catch{}
    if(!cipoCurrent(c))return;c.wealth=currentWealth||{};
    const rows=[],keys=new Set();let offset=0,revision=null,packet;
    do{
     packet=await request('lts_browser_expense_scope_detail_v374',{p_from:c.range.from,p_to:c.range.to,p_scope:{property:'cipo396'},p_offset:offset,p_limit:10000,p_query:null},22000,force,()=>cipoCurrent(c));
     if(!cipoCurrent(c))return;
     if((revision!==null&&revision!==packet.revision)||!packet.revision||packet.offset!==offset||!Array.isArray(packet.rows))throw Error('Changed property page');revision=packet.revision;
     for(const r of packet.rows){if(!r.key||keys.has(r.key))throw Error('Duplicate property identity');keys.add(r.key);rows.push(r)}
     const next=packet.next_offset;if(next!==null&&(!Number.isInteger(next)||next<=offset))throw Error('Invalid property page');offset=next;
    }while(offset!==null);
    const model=window.parent.LTSPropertyReconciliation.build(c.wealth,{...packet,rows},c.range);if(!cipoCurrent(c))return;
    drawCipo(c,model);
   }catch{if(cipoCurrent(c)){const content=host.querySelector('.v359-content');content.innerHTML='<p>Não foi possível conferir os gastos do imóvel. Atualize a consulta.</p><button type="button" class="v168-btn v359-retry">Tentar novamente</button>';content.querySelector('button').onclick=()=>openCipoReconciliation(wealth,true)}}
  }
  function drawCipo(c,m){
   const links=[],link=(label,value,scope,range=m.range,count=null)=>{const id=links.push({label,value,scope,range})-1;return'<button type="button" class="v359-drill" data-v359-drill="'+id+'"><span>'+escape(label)+(count===null?'':'<small>'+count+' registros</small>')+'</span><b>'+money(value)+'</b><span aria-hidden="true">→</span></button>'};
   const line=(label,value)=>'<div class="v359-line"><span>'+escape(label)+'</span><b>'+money(value)+'</b></div>';
   const originRow=r=>'<details class="v359-origin"><summary>Origem</summary><p>'+escape(r.file)+'<br>'+escape(r.sheet)+' · linha '+escape(r.row)+(r.cell?' · '+escape(r.cell):'')+'<br>Valor original: '+escape(r.original_value??r.signed_amount)+'</p></details>';
   const sourceTable=rows=>'<div class="v359-table-scroll"><table class="v168-table"><thead><tr><th>Data</th><th>Descrição original</th><th>Valor</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+escape(dateLabel(r.date))+'</td><td>'+escape(r.description)+(Number(r.signed_amount)===0?'<small>Linha sem valor movimentado</small>':'')+originRow(r)+'</td><td>'+money(r.signed_amount)+'</td></tr>').join('')+'</tbody></table></div>';
   let html='<p class="v359-period">'+escape(dateLabel(m.range.from)+' a '+dateLabel(m.range.to))+'</p>'+link('Todos os gastos classificados',m.total,m.scope,m.range,m.count)+'<div class="v359-groups">'+m.groups.map(g=>'<section class="v359-group">'+link(g.label,g.total,g.scope,m.range,g.count)+'<details><summary>Consultar categorias</summary>'+g.categories.map(x=>link(x.label,x.total,x.scope,m.range,x.count)).join('')+'</details></section>').join('')+'</div>';
   const b=m.bridge;
   if(!b)html+='<p class="v168-note warn">A comparação com o resumo do Excel precisa ser atualizada. Os lançamentos classificados estão disponíveis acima.</p>';
   else{
    const a=b.acquisition,w=b.works,after=new Date(b.cutoff+'T12:00:00Z');after.setUTCDate(after.getUTCDate()+1);
    html+='<section class="v359-bridge"><h3>Da aquisição no Excel aos gastos classificados</h3>'+line('Aquisição no resumo do Excel',a.sourceTotal)+link('Parcelas incluídas no resumo · até '+dateLabel(b.cutoff),a.loanPrefix.total,a.loanPrefix.scope,{from:m.range.from,to:b.cutoff},a.loanPrefix.count)+link('Somar parcelas após '+dateLabel(b.cutoff),a.loanTail.total,a.loanTail.scope,{from:after.toISOString().slice(0,10),to:m.range.to},a.loanTail.count)+line('Retirar aportes do consórcio fora das despesas',-a.cashTotal)+line('Aquisição nos gastos classificados',a.canonical)+'<details class="v359-source-cash"><summary>Consultar aportes do consórcio · '+money(a.cashTotal)+'</summary><p>Aportes de conta corrente presentes no resumo do imóvel e fora das despesas de consumo. O sinal negativo é o ajuste de custo registrado na planilha.</p>'+sourceTable(a.cashRows)+'</details>'+link('Consórcio no cartão · já incluído na aquisição',a.cardTotal,a.cardScope)+'</section>';
    html+='<section class="v359-bridge"><h3>Do resumo da obra aos gastos classificados</h3>'+line('Obra no resumo do Excel',w.sourceTotal)+line('Retirar fórmula repetida de móveis',-w.duplicate)+line('Componentes únicos no Excel',w.unique)+(w.coverageExplanation?line('Retirar item presente apenas no resumo da obra',-w.coverageExplanation.amount):'')+line('Obra nos gastos classificados',w.canonical);
    if(w.coverageExplanation)html+='<p class="v168-note v390-coverage"><b>'+money(w.coverageExplanation.amount)+'</b> de '+escape(w.coverageExplanation.description)+' constam como pagos no Excel, fora do fluxo de caixa. Confirmação bancária não recuperada.</p><details class="v359-unlinked"><summary>Origem da diferença explicada</summary><p>A planilha registra duas linhas distintas. Apenas '+escape(w.coverageExplanation.services_description)+' entra no fluxo de caixa. Os registros permanecem separados; nenhum novo pagamento foi confirmado.</p>'+sourceTable(w.unlinkedRows)+'<details class="v359-origin"><summary>Origem do fluxo de caixa</summary><p>'+escape(w.coverageExplanation.file)+' · '+escape(w.coverageExplanation.cash_sheet)+' · coluna '+escape(w.coverageExplanation.cash_column)+'</p>'+line('Saldo inicial',w.coverageExplanation.cash_open)+line('Entradas',w.coverageExplanation.cash_income)+line('Saídas',w.coverageExplanation.cash_outflow)+line('Saldo final',w.coverageExplanation.cash_close)+'</details></details>';
    else if(Math.abs(w.gap)>=0.005)html+='<p class="v168-note warn v359-gap"><b>'+money(Math.abs(w.gap))+'</b> '+(w.gap>0?'do Excel ainda sem vínculo suficiente com os gastos classificados.':'acima da composição identificada no Excel.')+' Os valores permanecem separados.</p><details class="v359-unlinked"><summary>Conferir origem da diferença</summary><p>As linhas abaixo exigem comprovação do vínculo. Coincidência de data e valor não comprova outro pagamento nem autoriza reclassificação.</p>'+sourceTable(w.unlinkedRows)+'</details>';
    html+='<details class="v359-components"><summary>Consultar os '+w.components.length+' componentes do Excel</summary><div class="v359-table-scroll"><table class="v168-table"><thead><tr><th>Descrição original</th><th>Valor</th></tr></thead><tbody>'+w.components.map(r=>'<tr><td>'+escape(r.description)+'<small>'+escape(r.origin)+'</small></td><td>'+money(r.source_paid)+'</td></tr>').join('')+'</tbody></table></div></details></section>';
    html+='<details class="v359-origin v359-summary-origin"><summary>Origem e precisão dos resumos</summary><p>'+escape(b.sourceFile)+' · '+escape(b.sourceSheet)+'<br>Aquisição: J5; financiamento incluído: D3; consórcios: D13, D14 e D41; obra: J31.<br>Fórmulas conferidas: '+escape(w.duplicateCells.join(', '))+'.</p><p>O corte do financiamento indica a última parcela incluída em D3. Não é a data da posição de mercado ou do saldo devedor. As cópias dos arquivos corroboram a mesma base e são contadas uma vez.</p>'+b.copies.map(r=>'<p>'+escape(r.file)+'<br>SHA256 '+escape(r.sha256)+'</p>').join('')+'<p>Valores originais da obra: resumo '+escape(w.sourceTotal)+'; componentes únicos '+escape(w.unique)+'; gastos classificados '+escape(w.canonical)+'. As frações de centavo da planilha foram preservadas; a comparação é apresentada em reais.</p></details>';
   }
   html+='<p class="v359-footnote">Gastos históricos não representam valor de mercado, amortização do principal ou saldo para quitação.</p>';
   const content=c.host.querySelector('.v359-content');content.removeAttribute('role');content.innerHTML=html;
   content.querySelectorAll('[data-v359-drill]').forEach(button=>button.onclick=()=>{if(!cipoCurrent(c))return;const l=links[Number(button.dataset.v359Drill)],back={wealth:c.wealth,route:c.route,session:c.session,epoch:c.epoch,day:c.day};closeCipo();openDetail(l.label,null,l.range,l.value,{scope:l.scope,visibleRows:300});cipoReturn=back});
  }
  function rememberDetail(){
   const d=state.detail,host=document.getElementById('v178Drawer');if(!d||!host)return;
   detailHistory.push({scope:d.scope||null,visibleRows:d.visibleRows||300,group:d.group,subgroup:d.subgroup,range:{...d.range},expected:d.expected,archive:!!d.archive,archiveComponent:d.archiveComponent||null,query:d.query||'',scrollTop:host.querySelector('.v178-detail-scroll')?.scrollTop||0,allRowsVisible:host.querySelector('.v178-detail-scroll')?.hidden===false,route:d.route});
  }
  function beginDetail(group,subgroup,range,restore,archive=false,archiveComponent=null){
   if(!state.detail){lastFocus=document.activeElement;detailHistory.length=0;}
   else if(!restore&&(state.detail.group!==group||state.detail.subgroup!==subgroup||!!state.detail.archive!==archive||(state.detail.archiveComponent||null)!==archiveComponent))rememberDetail();
   return {scope:restore?.scope||null,visibleRows:restore?.visibleRows||300,query:restore?.query||'',restoreScroll:restore?.scrollTop??null,restoreAllRows:restore?.allRowsVisible===true,route:V};
  }
  function backDetail(){
   const parent=detailHistory.pop();
   if(!parent){const back=cipoReturn;closeDetail();if(back&&back.route===V&&back.session===cashGeneration()&&back.epoch===cashAuthEpoch&&back.day===day())openCipoReconciliation(back.wealth);return;}
   if(parent.route!==V){closeDetail();return;}
   if(parent.archive)return openArchive(parent.range,parent.archiveComponent,parent);
   return openDetail(parent.group,parent.subgroup,parent.range,parent.expected,parent);
  }
  // The existing lightweight auth client does not expose auth subscriptions.
  // Preserve its methods and promises while clearing private detail context.
  for(const name of ['signOut','signInWithPassword']){
   const original=S.auth[name];
   if(typeof original==='function')S.auth[name]=function(...args){closeCipo();closeDetail();state.hierarchyScope={};state.hierarchyExpanded=new Set();state.hierarchyFiltersOpen=false;return original.apply(this,args)};
  }
  function shellDetail(){
   document.getElementById('v178Drawer')?.remove();
   const d=state.detail,host=document.createElement('div');host.id='v178Drawer';
   const parent=detailHistory.at(-1),backLabel=parent?(parent.subgroup||parent.group||'Detalhamento'):(d.route||'Despesas');
   host.innerHTML='<div class="v178-backdrop"></div><aside class="v178-drawer" role="dialog" aria-modal="true" aria-labelledby="v178DetailTitle"><header><div style="min-width:0"><div style="margin-bottom:8px"><button type="button" class="v168-btn v344-back" aria-label="Voltar para '+escape(backLabel)+'">← Voltar</button></div><div class="v344-context" style="font-size:12px;line-height:1.4;color:#64748b;margin-bottom:4px;overflow-wrap:anywhere">'+escape(backLabel)+'</div><h2 id="v178DetailTitle">'+escape(window.LTSCategoryDisplay.category(d.subgroup||d.group||'Lançamentos'))+'</h2><small>'+escape(dateLabel(d.range.from)+' a '+dateLabel(d.range.to))+'</small></div><button class="v178-close" aria-label="Fechar">×</button></header><div class="v178-detail-summary"></div><div class="v178-components"></div><div class="v178-filter"><input type="search" placeholder="Filtrar histórico, conta, cartão ou pessoa" value="'+escape(d.query||'')+'" disabled></div><div class="v178-detail-scroll" tabindex="0"><table><thead><tr><th>Data / mês</th><th>Histórico</th><th>Conta ou cartão</th><th>Pessoa</th>'+ (d.scope?'<th>Bem</th><th>Centro de custo</th>':'')+'<th>Valor</th></tr></thead><tbody></tbody></table></div><footer><span role="status">Carregando lançamentos…</span><button class="v178-retry" hidden>Atualizar lista</button></footer></aside>';
   document.body.appendChild(host);
   host.querySelector('.v178-close').onclick=closeDetail;host.querySelector('.v178-backdrop').onclick=closeDetail;
   host.querySelector('.v344-back').onclick=backDetail;
   host.querySelector('.v178-filter input').oninput=e=>{if(state.detail){state.detail.query=e.target.value;state.detail.visibleRows=300;drawRows()}};
   host.querySelector('.v178-retry').onclick=()=>d.composition?openComposition(d.parent,d.range,true):d.archive?openArchive(d.range,d.archiveComponent,{query:d.query}):openDetail(d.group,d.subgroup,d.range,d.expected,{query:d.query,scope:d.scope,visibleRows:d.visibleRows});
   host.addEventListener('keydown',e=>{if(e.key==='Escape')closeDetail();if(e.key==='Tab'){const els=[...host.querySelectorAll('button:not([hidden]),input:not(:disabled),[tabindex="0"]')];const first=els[0],last=els.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}});
   host.querySelector('.v344-back').focus();
  }
  function drawRows(){
   const d=state.detail,host=document.getElementById('v178Drawer');if(!d||!host)return;
   if(d.composition)return drawComposition();
   const q=normalize(d.query),matched=d.rows.filter(r=>!q||normalize([r.description,r.account_source,r.beneficiary,r.component,r.category,r.current_category,r.property_code,r.property_code==='cipo396'?'CIPÓ 396':'',r.center_cost].join(' ')).includes(q)),rows=d.scope?matched.slice(0,d.visibleRows||300):matched,tbody=host.querySelector('tbody');
   tbody.innerHTML=rows.map(r=>'<tr data-row-key="'+escape(r.key)+'"><td>'+escape(r.date_kind==='day'?dateLabel(r.date):r.date_kind==='historical'?'Histórico':monthLabel(r.period))+(r.date_kind==='day'&&r.period&&r.date?.slice(0,7)!==r.period.slice(0,7)?'<small>Fatura '+escape(monthLabel(r.period))+'</small>':'')+'</td><td><b>'+escape(r.description)+'</b>'+(d.group===apartment&&!d.subgroup?'<small>'+escape(r.component||'')+'</small>':'')+(d.scope?'<small>'+escape(r.taxonomy?.category||r.current_category||'')+'</small><details class="v353-row-origin"><summary>Origem</summary><p>Classificação original: '+escape(r.original_category||r.current_category||'—')+'<br>'+escape(r.source_audit?.file||r.source_identity?.sheet||'Extrato ou registro anterior')+'<br>'+escape(r.source_audit?.sheet||r.source_identity?.sheet||'')+((r.source_audit?.rows||r.source_identity?.rows)?' · linhas '+escape(r.source_audit?.rows||r.source_identity?.rows):'')+'</p></details>':'')+(r.composition?'<button type="button" class="v168-btn v346-open-composition" data-composition-key="'+escape(r.key)+'">Ver composição</button>':'')+'</td><td>'+escape(r.account_source||'—')+'</td><td>'+escape(r.beneficiary||'—')+'</td>'+ (d.scope?'<td>'+escape(r.property_code==='cipo396'?'CIPÓ 396':r.property_code==='other_property'?'Outro imóvel':'—')+'</td><td>'+escape(r.center_cost||'—')+'</td>':'')+'<td>'+money(r.amount)+'</td></tr>').join('')||'<tr><td colspan="'+(d.scope?7:5)+'">'+(d.loading?'Carregando…':d.error?'Não foi possível carregar os lançamentos.':'Nenhum lançamento neste filtro.')+'</td></tr>';
   tbody.querySelectorAll('[data-composition-key]').forEach(b=>b.onclick=()=>openComposition(d.rows.find(r=>r.key===b.dataset.compositionKey),d.range));
   host.querySelector('footer span').textContent=d.error||((q?rows.length+' exibidos · ':'')+d.rows.length+' de '+(d.count??'…')+' itens'+(d.loading?' · carregando':' · lista completa'));
   host.querySelector('.v353-more')?.remove();
   if(d.scope&&matched.length>rows.length){
    host.querySelector('footer span').textContent=rows.length+' exibidos de '+matched.length+(q?' neste filtro':' itens')+(d.loading?' · carregando':'');
    const more=document.createElement('button');more.className='v168-btn v353-more';more.textContent='Mostrar mais';more.onclick=()=>{d.visibleRows=(d.visibleRows||300)+300;drawRows()};host.querySelector('footer').appendChild(more);
   }
   host.querySelector('.v178-filter input').disabled=d.loading;
   host.querySelector('.v178-retry').hidden=!d.error;
   host.querySelector('.v178-detail-summary').innerHTML='<span>'+escape(d.archive?'Investimentos históricos documentados':'Total do período')+'<b>'+(d.loading&&d.total==null&&d.expected!=null?money(d.expected):money(d.total))+'</b></span><span>Itens<b>'+(d.count??'—')+'</b></span>';
   if(!d.loading&&d.restoreScroll!=null){host.querySelector('.v178-detail-scroll').scrollTop=d.restoreScroll;d.restoreScroll=null;}
  }
  function drawComponents(){
   const d=state.detail,host=document.getElementById('v178Drawer');if(!d||!host||d.subgroup||d.archive)return;
   const box=host.querySelector('.v178-components'),cs=d.components||[];
   if(d.group===apartment){
    const standard=['Aquisição do imóvel','Obra e reforma','Custos de moradia','Impostos do imóvel'];const names=[...standard,...cs.map(c=>c.name).filter(n=>!standard.includes(n))];
    box.innerHTML=names.map(n=>{const c=cs.find(x=>x.name===n);return'<button data-component="'+escape(n)+'"><span>'+escape(n)+'</span><b>'+money(c?.total||0)+'</b></button>'}).join('')+'<button class="v178-archive"><span>Histórico de investimentos</span><small>Obra e consórcio</small></button><button class="v178-all-rows">Ver todos os lançamentos do período</button>';
    host.querySelector('.v178-detail-scroll').hidden=!d.restoreAllRows;host.querySelector('.v178-filter').hidden=!d.restoreAllRows;
    box.querySelector('.v178-all-rows').onclick=()=>{host.querySelector('.v178-detail-scroll').hidden=false;host.querySelector('.v178-filter').hidden=false};
    box.querySelector('.v178-archive').onclick=()=>openArchive(d.range);
   }else if(cs.length>1)box.innerHTML=cs.map(c=>'<button data-component="'+escape(c.name)+'"><span>'+escape(window.LTSCategoryDisplay.category(c.name))+'</span><b>'+money(c.total)+'</b></button>').join('');
   box.querySelectorAll('[data-component]').forEach(b=>b.onclick=()=>openDetail(d.group,b.dataset.component,d.range,cs.find(c=>c.name===b.dataset.component)?.total));
  }
  async function openDetail(group,subgroup,range,expected,restore=null){
   const context=beginDetail(group,subgroup,range,restore),token=++sequence;
   const d=state.detail={...context,group,subgroup,range:{...range},expected,rows:[],loading:true,error:null,count:null,total:null,deferredRetries:restore?.deferredRetries||0};shellDetail();drawRows();
   try{
    let offset=0,revision=null,keys=new Set();
    do{
     const limit=d.scope||group==null||group==='__card_total__'||group==='__account_total__'?10000:500;
     const p=await request(d.scope?'lts_browser_expense_scope_detail_v374':'lts_browser_expense_detail_v374',d.scope?{p_from:range.from,p_to:range.to,p_scope:d.scope,p_offset:offset,p_limit:limit,p_query:null}:{p_from:range.from,p_to:range.to,p_group:group,p_subgroup:subgroup||null,p_offset:offset,p_limit:limit,p_query:null},22000);
     if(token!==sequence)return;
     if(revision&&p.revision!==revision)throw Error('Os dados mudaram durante a leitura. Atualize a lista.');revision=p.revision;
     for(const row of arr(p.rows)){if(keys.has(row.key))throw Error('A lista precisa ser atualizada antes da conferência.');keys.add(row.key);d.rows.push(row)}
     d.total=p.total;d.count=p.row_count;d.components=p.components;
     offset=p.next_offset;drawRows();if(p.offset===0)drawComponents();
    }while(offset!=null);
    if(d.rows.length!==d.count||Math.abs(total(d.rows.map(x=>x.amount))-d.total)>0.02)throw Error('A lista não fechou com o total. Atualize antes de conferir.');
    if(finite(expected)!=null&&Math.abs(d.total-expected)>0.02)throw Error('O total mudou desde a leitura do relatório. Atualize o relatório.');
   }catch(e){if(token===sequence){d.deferred=String(e?.code)==='55000';d.error='Não foi possível carregar os lançamentos. Tente novamente.';}}
   finally{if(token===sequence){d.loading=false;drawRows()}}
  }
  window.addEventListener('lts:product-refresh-ready',()=>{
   const d=state.detail?.deferred?state.detail:deferredDetailRecovery;deferredDetailRecovery=null;
   if(!d||d.loading||d.deferredRetries>=1||d.route!==V||!D||N.classList.contains('hidden')||d.recoverySession!==undefined&&(d.recoverySession!==cashGeneration()||d.recoveryAuth!==cashAuthEpoch||d.recoveryDay!==day()))return;
   openDetail(d.group,d.subgroup,d.range,d.expected,{query:d.query,scope:d.scope,visibleRows:d.visibleRows,deferredRetries:d.deferredRetries+1});
  });
  function compositionOrigin(r){
   const x=r.source||{},doc=r.document;
   if(x.kind==='bank_invoice_pdf')return '<details class="v346-origin"><summary>Origem</summary><p>'+escape(x.file||'Fatura original')+'<br>Página '+escape(x.page)+' · coluna '+escape(x.column)+' · registro '+escape(x.row)+'<br>Descrição no documento: '+escape(x.description||r.description)+'<br>Classificação do emissor: '+escape(r.original_category||'Não informada')+'<br>Data do documento: '+escape(dateLabel(x.date))+(doc?.purchase_day_month?'<br>Data da compra no documento: '+escape(doc.purchase_day_month)+(doc.purchase_date?'':' · ano não informado'):'')+(doc?.installment_number?'<br>Parcela '+escape(doc.installment_number)+'/'+escape(doc.installments):'')+'<br>Vencimento da fatura: '+escape(dateLabel(doc?.invoice_due_date))+'</p></details>';
   return '<details class="v346-origin"><summary>Origem</summary><p>'+escape(x.file||'Planilha original')+'<br>'+escape(x.sheet||'')+' · linha '+escape(x.row||'')+'<br>Descrição original: '+escape(x.description||r.description)+'<br>Classificação original: '+escape(r.original_category||'—')+'<br>Data da planilha ('+escape(x.date_cell||'')+'): '+escape(dateLabel(x.date))+'<br>Valor original ('+escape(x.amount_cell||'')+'): '+money(r.original_amount)+(x.amount_formula?'<br>Soma ou fórmula registrada: '+escape(x.amount_formula):'')+'</p>'+(doc?'<p>Documento: '+escape(doc.source_file)+' · linha '+escape(doc.source_line)+'<br>'+escape(doc.description||'')+'<br>Compra: '+escape(dateLabel(doc.purchase_date))+(doc.installment_number?'<br>Parcela '+escape(doc.installment_number)+'/'+escape(doc.installments):'')+(Number(r.original_amount)!==Number(r.amount)?'<br>Valor comprovado: '+money(r.amount):'')+'</p>':'')+'</details>';
  }
  function compositionDate(r){return r.date_label||dateLabel(r.date);}
  function compositionDateKind(r){return r.date_kind==='purchase_day_month'?'Ano não informado':r.date_kind==='document'?'Data do documento':r.date_kind==='purchase'?'Compra comprovada':'Data da planilha';}
  function compositionReconciliation(data){
   const b=data?.reconciliation;
   if(b?.status==='documented_cycle_net_match'){
    const w=b.workbook,rs=[...(w?.parent_rows||[]),...(w?.adjustment_rows||[])];
    const intro='Composição de '+Number(b.document_count)+' fatura'+(Number(b.document_count)===1?'':'s')+'. Registro selecionado: '+money(b.selected_total)+'.';
    const amounts=Number(b.adjustments_total)!==0?'Registros de '+money(b.original_total)+' com ajustes de '+money(b.adjustments_total)+': faturas de '+money(b.net_total)+'.':'';
    return '<p class="v346-cycle-scope">'+intro+'</p>'+(amounts?'<p class="v346-document-reconciliation">'+amounts+'</p>':'')+'<details class="v346-origin"><summary>Origem dos registros</summary><p>'+escape(w?.file||'Planilha original')+'<br>'+escape(w?.sheet||'')+' · linhas '+escape(rs.join(', '))+'</p>'+arr(b.members).map(r=>'<p>'+escape(dateLabel(r.date))+' · '+escape(r.description)+' · '+escape(r.account_source)+' · '+money(r.amount)+'</p>').join('')+'</details>';
   }
   if(b?.status!=='documented_net_match')return '';const w=b.workbook,rs=[...(w?.parent_rows||[]),...(w?.adjustment_rows||[])];
   return '<p class="v346-document-reconciliation">Consolidado de '+money(b.original_total)+' com ajuste de '+money(b.adjustments_total)+': fatura de '+money(b.net_total)+'.</p><details class="v346-origin"><summary>Origem do ajuste</summary><p>'+(w?escape(w.file)+'<br>'+escape(w.sheet)+' · linhas '+escape(rs.join(', ')):'Registros originais do histórico')+'</p>'+((b.adjustments||[]).map(a=>'<p>'+escape(dateLabel(a.date))+' · '+money(a.amount)+'</p>').join(''))+'</details>';
  }
  function drawComposition(){
   const d=state.detail,host=document.getElementById('v178Drawer');if(!d||!host)return;
   const q=normalize(d.query),rows=d.rows.filter(r=>!q||normalize([r.description,r.account_source,r.last4,r.category,r.source?.sheet,r.document?.description].join(' ')).includes(q));
   const pdfSources=d.rows.length>0&&d.rows.every(r=>r.source?.kind==='bank_invoice_pdf');
   host.querySelector('thead th:nth-child(4)').textContent=pdfSources?'Classificação do emissor':'Classificação';host.querySelector('.v178-detail-scroll').classList.add('v346-composition');
   host.querySelector('tbody').innerHTML=rows.map(r=>'<tr data-row-key="'+escape(r.key)+'"><td>'+escape(compositionDate(r))+'<small>'+escape(compositionDateKind(r))+'</small></td><td><b>'+escape(r.document?.description||r.description)+'</b>'+(r.source?.amount_formula?'<small>Soma registrada na planilha</small>':'')+compositionOrigin(r)+'</td><td>'+escape(r.account_source)+(r.last4?' · '+escape(r.last4):'')+'<small>Fatura '+escape(monthLabel(r.period))+'</small></td><td>'+escape(pdfSources?String(r.original_category||'Não informada').split('.')[0].trim():window.LTSCategoryDisplay.category(r.category))+'</td><td>'+money(r.amount)+'</td></tr>').join('')||'<tr><td colspan="'+(d.scope?7:5)+'">'+(d.loading?'Carregando composição…':q?'Nenhum registro neste filtro.':'Nenhum item localizado nas fontes consultadas.')+'</td></tr>';
   const data=d.compositionData;
   const cycle=data?.reconciliation?.status==='documented_cycle_net_match',reconciled=cycle||data?.reconciliation?.status==='documented_net_match';
   if(cycle)host.querySelector('h2').textContent='Faturas do ciclo · '+monthLabel(data.period||d.parent.period);
   host.querySelector('.v178-detail-summary').innerHTML='<span>'+escape(cycle?'Registros originais':reconciled?'Consolidado original':'Total do consolidado')+'<b>'+money(cycle?data.reconciliation.original_total:d.total)+'</b></span><span>Identificado<b>'+money(data?.identified_total)+'</b></span><span>'+escape(reconciled?'Sem explicação':data?.status==='difference'?'Diferença em conferência':'Sem composição')+'<b>'+money(data?.unexplained_total??data?.residual_total)+'</b></span>';
   const notices={missing:'O total está preservado. Ainda falta localizar os registros que o compõem.',partial:'Composição parcial: os itens identificados e o valor restante estão separados.',difference:'A soma dos itens difere do consolidado. Os valores estão preservados para conferência.',stale:'A composição mudou desde a última conferência. Atualize a lista para revisar.'};
   host.querySelector('.v178-components').innerHTML=data?compositionReconciliation(data)+(!reconciled&&data.source_document_total!=null?'<p class="v346-document-total">Fatura '+escape(dateLabel(data.source_document_due_date))+': '+money(data.source_document_total)+'.</p>':'')+(notices[data.status]?'<p class="v346-gap" role="status">'+escape(notices[data.status])+'</p>':'')+(data.precision_note?'<details class="v346-origin v346-precision"><summary>Precisão dos valores de origem</summary><p>A planilha contém frações de centavo. A soma coincide com o total quando apresentada em reais; os valores originais estão preservados.</p></details>':''):'';
   host.querySelector('footer span').textContent=d.error||(d.loading?'Carregando composição…':(q?rows.length+' exibidos de ':'')+d.rows.length+' registros · '+(data?.nonzero_count??0)+' com valor');
   host.querySelector('.v178-filter input').disabled=d.loading;host.querySelector('.v178-retry').hidden=!d.error&&data?.status!=='stale';
  }
  async function openComposition(parent,range,retry=false){
   if(!parent)return;if(!retry)rememberDetail();
   const token=++sequence,d=state.detail={group:parent.current_category||parent.category,subgroup:null,range:{...range},composition:true,parent,route:V,query:'',rows:[],loading:true,error:null,count:null,total:parent.amount};
   shellDetail();drawComposition();
   try{
    const p=await request('lts_browser_expense_composition_v374',{p_from:range.from,p_to:range.to,p_row_key:parent.key},22000,retry);
    if(token!==sequence)return;
    if(!Array.isArray(p.rows)||!['complete','partial','missing','difference','stale'].includes(p.status)||finite(p.total)==null||Math.abs(Number(p.total)-Number(parent.amount))>0.01)throw Error('changed composition');
    d.compositionData=p;d.rows=p.rows;d.count=p.count;d.total=p.total;
    if(d.rows.length!==d.count||Math.abs(total(d.rows.map(r=>r.amount))-Number(p.identified_total))>0.011)throw Error('incomplete composition');
   }catch(e){if(token===sequence){d.rows=[];d.compositionData=null;d.error='Não foi possível abrir a composição. Tente novamente.';}}
   finally{if(token===sequence){d.loading=false;drawComposition();}}
  }
  async function openArchive(range,component=null,restore=null){
   const context=beginDetail('Histórico de investimentos',null,range,restore,true,component),token=++sequence,d=state.detail={...context,group:'Histórico de investimentos',subgroup:null,range:{...range},archive:true,archiveComponent:component,rows:[],loading:true,count:null,total:null};shellDetail();drawRows();
   try{const p=await request('lts_browser_property_archive_v178',{});if(token!==sequence)return;d.rows=arr(p.rows).filter(r=>!component||r.component===component);d.total=total(d.rows.map(x=>x.amount));d.count=d.rows.length;
    const cs=new Map();for(const row of d.rows)cs.set(row.component,(cs.get(row.component)||0)+row.amount);
    const box=document.querySelector('#v178Drawer .v178-components');box.innerHTML=[...cs].map(([name,value])=>'<button data-archive-component="'+escape(name)+'"><span>'+escape(name)+'</span><b>'+money(value)+'</b></button>').join('');
    box.querySelectorAll('[data-archive-component]').forEach(b=>b.onclick=()=>openArchive(range,b.dataset.archiveComponent));
   }catch(e){if(token===sequence)d.error=d.scope?'Não foi possível carregar os lançamentos. Tente novamente.':String(e.message||e)}finally{if(token===sequence){d.loading=false;drawRows()}}
  }
  function decorateFlow(){
   if(V!=='Fluxo Diário')return;
   document.querySelectorAll('.v176-rsu-delta').forEach(x=>x.remove());
   document.querySelectorAll('.v178-award-detail').forEach(x=>x.remove());
   const dayIndex=new Map(mergedFlowDays().map(d=>[d.date,d]));
   const a=state.awards.data,ready=state.awards.status==='ready'&&a?.as_of&&finite(a.brokerage_available)!=null;
   document.querySelectorAll('.fx87-row.fx87-cons[id^="d-"]').forEach(row=>{
    const date=row.id.slice(2),cell=row.children[7];if(!cell)return;
    cell.classList.remove('v176-rsu-active');
    const canonical=dayIndex.get(date)?.fix86_columns;
    cell.textContent=money(canonical?.rsus_vested);
    cell.classList.toggle('v178-vested-change',ready&&arr(a.events).some(e=>e.available_date===date));
    if(!ready)return;
    if(!EXP.has(date))return;
    const events=arr(a.events).filter(e=>e.vesting_date===date||e.available_date===date);
    if(!events.length)return;
    const details=row.nextElementSibling;
    if(!details?.classList.contains('fx89-details'))return;
    const section=document.createElement('section');section.className='v178-award-detail';
    section.innerHTML='<b>Ações e RSUs · sem movimento bancário</b>'+events.map(e=>'<div><span>'+escape(e.vesting_date===date?(e.regular_rsu?'Vesting de RSU':'Direito à premiação'):'Disponibilidade prevista na corretora')+'<small>'+escape(e.type)+' · vesting '+dateLabel(e.vesting_date)+' · disponibilidade '+dateLabel(e.available_date)+'</small></span><strong>'+money(e.value)+'</strong></div>').join('');
    details.appendChild(section);
   });
  }
  function cleanTechnical(){
   document.querySelectorAll('.v175-property,.v174-property-note').forEach(x=>x.remove());
   document.querySelectorAll('.v175-rank-title small').forEach(x=>{if(/fonte reconciliada/i.test(x.textContent))x.remove()});
  }
  function after(){
   syncCashContext();
   if(!D||N.classList.contains('hidden'))return;
   if(V==='Dashboard')queueMicrotask(()=>startDashboard(false));
   if(V==='Fluxo Diário'&&state.cash.status==='idle')refreshCashOnly();
   if(V==='Fluxo Diário'&&state.awards.status==='idle')loadState('awards','lts_browser_awards_v178');
   document.querySelectorAll('[data-v178-scope]').forEach(parent=>{
    const range=parent.dataset.v178Scope==='dashboard'?yearRange():reportRange();
    const data=parent.dataset.v178Scope==='dashboard'?state.dashboardReport.data:v175.expense.data;
    parent.querySelectorAll('.v178-open').forEach(b=>b.onclick=()=>openDetail(b.dataset.group,null,range,arr(data?.management_groups).find(g=>g.name===b.dataset.group)?.total));
   });
   document.querySelectorAll('.v178-refresh,[data-v168-dashboard-refresh]').forEach(b=>b.onclick=()=>{startDashboard(true);render()});
   if(V==='Dashboard')document.querySelectorAll('[data-v168-go="Despesas"]').forEach(b=>{const old=b.onclick;b.onclick=e=>{v168.expense.key='ytd';v175.expense.key='';v175.expense.data=null;return old?.call(b,e)}});
   document.querySelectorAll('.v353-open').forEach(b=>b.onclick=e=>{
    e.preventDefault();e.stopPropagation();const parent=b.closest('[data-v178-scope]'),range=parent?.dataset.v178Scope==='dashboard'?yearRange():reportRange();
    try{openDetail(b.dataset.v353Label,null,range,Number(b.dataset.v353Total),{scope:JSON.parse(b.dataset.v353Scope)});}catch{}
   });
   document.querySelectorAll('[data-v353-node]').forEach(el=>el.ontoggle=()=>{state.hierarchyExpanded=state.hierarchyExpanded||new Set();if(el.open)state.hierarchyExpanded.add(el.dataset.v353Node);else state.hierarchyExpanded.delete(el.dataset.v353Node)});
   document.querySelectorAll('.v353-filters').forEach(el=>el.ontoggle=()=>state.hierarchyFiltersOpen=el.open);
   document.querySelectorAll('[data-v353-view],[data-v353-filter]').forEach(el=>el.onchange=()=>{
    const panel=el.closest('.v353-presentation'),scope={view:panel.querySelector('[data-v353-view]').value};
    panel.querySelectorAll('[data-v353-filter]').forEach(x=>{if(x.value)scope[x.dataset.v353Filter]=x.value});state.hierarchyScope=scope;state.hierarchyFiltersOpen=panel.querySelector('.v353-filters').open;closeDetail();render();
   });
   document.querySelectorAll('.v353-retry').forEach(b=>b.onclick=()=>{cache.clear();window.__LTS_V227_TRANSPORT?.invalidate(false);v175.expense.token++;v175.expense.data=null;v175.expense.key='';v175.expense.loading=false;render()});
   cleanTechnical();decorateFlow();
  }
  v168.dashboard.token=(v168.dashboard.token||0)+1;v168.dashboard.started=true;v168.dashboard.loading=false;
  v175.expense.token=(v175.expense.token||0)+1;v175.expense.data=null;v175.expense.key='';v175.expense.loading=false;
  v175.monthly.token=(v175.monthly.token||0)+1;v175.monthly.data=null;v175.monthly.key='';v175.monthly.loading=false;
  dashboard=dashboard178;despesas=expenses178;
  render=function(){if(deferredDetailRecovery&&deferredDetailRecovery.route!==V)deferredDetailRecovery=null;if(cipoModal&&!cipoCurrent(cipoModal))closeCipo();if(state.detail&&state.detail.route!==V)closeDetail();const out=previousRender();after();return out};
  renderNav=function(){const out=previousNav();return out};
  // A position may arrive while the phone is locked. Refresh only the
  // position, without clearing the displayed report or starting a bank sync.
  let hiddenSince=null;
  async function resumePosition(){
   if(document.hidden){hiddenSince=Date.now();return;}
   const since=hiddenSince;hiddenSince=null;
   if(V==='Dashboard'&&state.date!==day()){startDashboard(true);return;}
   if(since===null||Date.now()-since<60000||!D||N.classList.contains('hidden')||
      !['Dashboard','Fluxo Diário','Patrimônio'].includes(V)||!cashComplete(state.cash))return;
   const slot=state.cash,ticket={slot,token:slot.token,session:cashGeneration(),authEpoch:cashAuthEpoch,
    date:day(),revision:cashRevision,transport:transportRevision()};
   const current=()=>cashReadCurrent(ticket)&&!document.hidden;
   const info=x=>JSON.stringify(x?.reported_cdb??null);
   try{
    const next=await request('lts_browser_cash_today_v242',{},20000,true,current,true);
    if(!current()||!cashComplete({...slot,data:next}))return;
    const changed=info(next)!==info(slot.data);
    const staleWealth=v168.wealth.data&&info(next)!==info(v168.wealth.data.current_liquidity);
    if(!changed&&!staleWealth)return;
    slot.data=next;
    if(cashVisible())render();
    const w=state.wealth,ui=v168.wealth;
    if(!current()||ui.loading||w.status==='loading'||(!ui.data&&!w.data&&V!=='Patrimônio'))return;
    const active=w.token,prior=ui.data;
    const applicable=()=>current()&&state.wealth===w&&w.token===active&&v168.wealth===ui&&ui.data===prior&&!ui.loading;
    const detail=await request('lts_browser_wealth_detail_v242',{},20000,true,applicable,true);
    if(!applicable()||!detail?.wealth||detail.current_liquidity?.as_of!==ticket.date||
       info(detail.current_liquidity)!==info(next))return;
    w.data=detail;w.status='ready';w.error=null;w.date=ticket.date;
    ui.data=detail;ui.error=null;
    if(V==='Patrimônio'&&!document.querySelector('dialog[open]'))render();
   }catch(error){if(current())logError('position_resume',error)}
  }
  document.addEventListener('visibilitychange',resumePosition);
  S.auth.onAuthStateChange?.((event)=>{if(event==='SIGNED_IN'||event==='SIGNED_OUT'){closeCipo();state.hierarchyScope={};state.hierarchyExpanded=new Set();state.hierarchyFiltersOpen=false;}if(event==='SIGNED_IN'){closeDetail();cashAuthEpoch++;syncCashContext()}if(event==='SIGNED_OUT'){
   cashAuthEpoch++;cashRevision++;cashDemand=null;
   cashSessionGeneration=cashGeneration();cashSessionEpoch=cashAuthEpoch;cashCalendarDay=day();
   cache.clear();inflight.clear();closeDetail();state.date=null;dashboardSerial++;
   // Invalidate captured slots before replacing them, regardless of listener order.
   for(const k of ['cash','wealth','forecast','awards','dashboardReport','planningUI']){
    const previous=state[k];if(previous)previous.token=(previous.token||0)+1;
    state[k]={status:'idle',token:previous?.token||0};
   }
  }});
  window.addEventListener('lts:data-invalidated',()=>{
   closeCipo();
   const recovery=state.detail?.deferred&&!state.detail.loading&&state.detail.deferredRetries<1?{...state.detail,rows:[],recoverySession:cashGeneration(),recoveryAuth:cashAuthEpoch,recoveryDay:day()}:null;
   if(state.detail)closeDetail();deferredDetailRecovery=recovery;
   cache.clear();dashboardSerial++;cashRevision++;cashDemand=null;
   for(const k of ['cash','wealth','forecast','planningUI','dashboardReport']){state[k].token=(state[k].token||0)+1;state[k].status='idle';state[k].data=null;state[k].parts=[]}
   // Invalidation may follow a successful HTTP response whose payload is unusable.
   // Resume canonical reads after the superseded flight; never replay the mutation.
   const invalidatedSerial=dashboardSerial;
   const recover=()=>{
    if(invalidatedSerial!==dashboardSerial||!cashVisible())return;
    if(V==='Fluxo Diário')refreshCashOnly();else startDashboard(false);
   };
   // Let queued explicit refresh continuations claim their generation first.
   const schedule=()=>queueMicrotask(recover);
   if(V==='Fluxo Diário')schedule();else Promise.resolve(dashboardFlight).then(schedule,schedule);
  });
  async function cachedFlow(from,to){
   // A pending dashboard forecast can cover a different period. The visible
   // report owns its request and the transport coalesces identical reads.
   const s=state.forecast;
   if(s.status!=='ready')return null;
   const token=(await S.auth.getSession())?.data?.session?.access_token;
   if(s.status!=='ready'||s.date!==day()||s.authToken!==token||Date.now()-s.updatedAt>=300000)return null;
   const j=s.parts?.[0];if(!j?.flow||typeof j.flow.from!=='string'||typeof j.flow.to!=='string'||j.flow.from>from||j.flow.to<to)return null;
   const out=structuredClone(j);out.flow.from=from;out.flow.to=to;
   for(const part of ['historical','current_future'])if(out.flow[part])for(const [name,field]of[['days','date'],['events','event_date']])out.flow[part][name]=arr(out.flow[part][name]).filter(x=>x[field]>=from&&x[field]<=to);
   if(arr(out.flow.historical?.days).length+arr(out.flow.current_future?.days).length!==(Date.parse(to+'T12:00:00Z')-Date.parse(from+'T12:00:00Z'))/86400000+1)return null;
   return out;
  }
  window.__LTS_V178_REVIEW={installed:true,completeness_contract:269,version:'v279-cash-only-candidate',baseline:'v178',cashComplete,retryableCashFailure,refreshCashOnly,openDetail,closeDetail,openCipoReconciliation,closeCipo,cachedFlow,refreshForecast:async()=>{syncCashContext();if(state.forecast.status==='loading')await state.forecast.waiting;syncCashContext();if(!D||N.classList.contains('hidden'))return;return loadForecast(true)},refresh:options=>startDashboard(true,options?.alreadyInvalidated===true),ready:()=>startDashboard(false),readyForBankCollection:()=>{const all=startDashboard(false);return openingReads?.serial===dashboardSerial?openingReads.promise:all}};
  publishCashDiagnostic();
  if(D&&!N.classList.contains('hidden'))render();
 }
 function install(){try{const w=outer?.contentWindow,d=outer?.contentDocument;if(!w?.__LTS_V176_FLOW_EXPENSE_AUDIT?.installed)return false;
  if(!d.getElementById('v178-style')){const link=d.createElement('link');link.id='v178-style';link.rel='stylesheet';link.href='lts-v178-integrated-review.css?v=20260920';d.head.appendChild(link)}
  if(!w.__LTS_V178_REVIEW?.installed&&!d.getElementById('v178-runtime')){const script=d.createElement('script');script.id='v178-runtime';script.textContent='('+runtime.toString()+')();';d.head.appendChild(script)}
  if(w.__LTS_V178_REVIEW?.installed){document.getElementById('gate')?.remove();return true}return false;
 }catch{return false}}
 function burst(){const gen=++generation;let count=0;function step(){if(gen!==generation)return;if(!install()&&++count<320)setTimeout(step,100)}step()}
 outer?.addEventListener('load',burst);burst();
 window.LTSV339Boot?.watch('lts-v179-cash-recovery.js',install);
})();

