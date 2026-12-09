/* A partial dashboard reads the same dated, guarded bank balances as Cash Flow. */
(() => {
 'use strict';
 const panel = document.createElement('section');
 panel.id = 'ltsBankProjection';
 panel.setAttribute('aria-label', 'Projeção parcial');
 panel.innerHTML = `
   <div class="v168-cardhead fallback-heading"><div><span>Liquidez</span><h2>Evolução projetada</h2></div></div>
   <p class="projection-note">Consolidado aguarda a fatura do C6.</p>
   <details class="bank-disclosure">
     <summary>Ver projeção parcial de Itaú e Bradesco</summary>
     <label>Período <select aria-label="Período da projeção por banco"></select></label>
     <p role="status"></p><button type="button" class="v168-btn" hidden>Tentar novamente</button>
     <div class="bank-series" hidden>
       <canvas aria-hidden="true"></canvas>
       <div class="bank-legend"><span>Itaú</span><span>Bradesco</span></div>
       <table><caption>Saldos no fim de cada período</caption>
         <thead><tr><th>Data</th><th>Itaú</th><th>Bradesco</th></tr></thead><tbody></tbody></table>
       <details class="daily-balances"><summary>Ver saldos diários</summary><div></div></details>
     </div>
   </details>`;
 const select = panel.querySelector('select'), status = panel.querySelector('[role=status]');
 const retry = panel.querySelector('button'), series = panel.querySelector('.bank-series');
 const body = panel.querySelector('tbody'), details = panel.querySelector('.daily-balances');
 const disclosure = panel.querySelector('.bank-disclosure'), canvas = panel.querySelector('canvas');
 const fmt=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
 const banks=['Itaú','Bradesco'],colors=['#1d6094','#ad4a28'];
 let probe=null;
 let owner=null,revision=null,from,to,range='90',phase='idle',ticket=0,rows=[],readAt=0,active=false;
 const iso=value=>value.toISOString().slice(0,10);
 const plus=(day,n)=>iso(new Date(Date.parse(day+'T12:00:00Z')+n*86400000));
 const displayDate=day=>day.split('-').reverse().join('/');
 const amount=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
 function rangeFor(day){
  return range==='90'?[day,plus(day,90)]:[day.slice(0,4)===range?day:range+'-01-01',range+'-12-31'];
 }
 function setPeriods(day){
  const year=Number(day.slice(0,4));
  const horizon=window.parent.LTSV421Scenario?.horizon(day,window.__LTS_V412_PROJECTION?.model);
  const end=horizon?Number(horizon.slice(0,4)):year+5;
  const options=['90',...Array.from({length:Math.max(1,Math.min(end-year+1,6))},(_,i)=>String(year+i))];
  const signature=options.join(',');
  if(select.dataset.options!==signature){
   select.replaceChildren(...options.map(x=>new Option(x==='90'?'Próximos 90 dias':x,x)));
   if(!options.includes(range))range='90';
   select.value=range;select.dataset.options=signature;
  }
 }
 function addRow(table,data){
  const row=table.insertRow();
  for(const label of [displayDate(data.date),...data.values.map(v=>v===null?'—':fmt.format(v))])row.insertCell().textContent=label;
 }
 function daily(){
  if(!details.open)return;
  const table=document.createElement('table');
  table.append(panel.querySelector('thead').cloneNode(true));const tbody=table.createTBody();
  for(const row of rows)addRow(tbody,row);
  details.querySelector('div').replaceChildren(table);
 }
 function draw(){
  if(!active||series.hidden||rows.length<2)return;
  const w=canvas.clientWidth;if(!w)return;
  const h=100,r=window.devicePixelRatio||1;
  canvas.width=Math.round(w*r);canvas.height=Math.round(h*r);
  const g=canvas.getContext('2d');if(!g)return;g.scale(r,r);
  const values=rows.flatMap(d=>d.values.filter(n=>n!==null));
  const min=Math.min(...values),max=Math.max(...values);
  const y=n=>max===min?h/2:5+(h-10)*(max-n)/(max-min);
  if(min<=0&&max>=0){g.strokeStyle='#abbbc6';g.beginPath();g.moveTo(0,y(0));g.lineTo(w,y(0));g.stroke();}
  banks.forEach((_,i)=>{let started=false;g.beginPath();g.strokeStyle=colors[i];g.lineWidth=2;rows.forEach((row,j)=>{
   const n=row.values[i];if(n===null){started=false;return;}
   const x=2+(w-4)*j/(rows.length-1);
   if(started)g.lineTo(x,y(n));else g.moveTo(x,y(n));started=true;
  });g.stroke();});
 }
 function render(){
  body.replaceChildren();details.open=false;details.querySelector('div').replaceChildren();
  series.hidden=phase!=='ready';retry.hidden=phase!=='error';
  status.textContent=phase==='loading'?'Carregando os saldos projetados…':phase==='error'?'Não foi possível consultar a projeção deste período.':'';
  if(phase!=='ready')return;
  rows.forEach((row,i)=>{if(i===0||i===rows.length-1||row.date.slice(0,7)!==rows[i+1].date.slice(0,7))addRow(body,row);});
  if(rows.some(row=>row.values.includes(null)))status.textContent='Há datas sem saldo projetado. Elas aparecem com um traço.';
  draw();
 }
 function reset(){
  ticket++;phase='idle';rows=[];readAt=0;revision=null;from=to=null;owner=null;panel.remove();disclosure.open=false;active=false;
 }
 async function read(force=false){
  if(!active||phase==='loading'||(!force&&phase!=='idle'))return;
  const seq=++ticket,gen=owner,rev=revision,first=from,last=to;
  phase='loading';render();
  try{
   const readFlow=()=>PRODUCT_REFRESH_RPC_V415('lts_browser_flow_v242',{p_from:first,p_to:last});
   let result=await (probe?.owner===gen&&probe.from===first&&probe.to===last?probe.request:readFlow());
   probe=null;
   if(result.error&&seq===ticket&&active&&!BOOT.logout&&gen===BOOT.generation&&
      (result.error.name==='AbortError'||/aborted|superseded|cancel/i.test(result.error.message||'')||[408,503,504].includes(result.error.status))){
    await new Promise(resolve=>setTimeout(resolve,350));
    if(seq!==ticket||!active||BOOT.logout||gen!==BOOT.generation)return;
    result=await readFlow();
   }
   const {data,error}=result;
   if(seq!==ticket||gen!==BOOT.generation||!active||BOOT.logout)return;
   const current=window.__LTS_V269_COMPLETENESS();
   if(error||!current.incomplete||!current.revision||data?.source_revision!==current.revision||(rev&&current.revision!==rev)||data.source_complete!==false||data.incomplete_families?.length!==1||data.incomplete_families[0]!=='c6')throw Error();
   const days=data.flow?.current_future?.days;
   if(!Array.isArray(days))throw Error();
   const indexed=new Map();
   for(const row of days){if(row.date<first||row.date>last)continue;if(indexed.has(row.date))throw Error();indexed.set(row.date,row);}
   const next=[];
   for(let date=first;date<=last;date=plus(date,1)){
    const row=indexed.get(date);
    const values=banks.map(bank=>row?.[bank]?.projection_complete===false?null:amount(row?.[bank]?.balance));
    next.push({date,values});
   }
   if(!next.some(d=>d.values.some(v=>v!==null)))throw Error();
   rows=next;phase='ready';readAt=Date.now();
  }catch{if(seq!==ticket)return;rows=[];phase='error';}
  if(seq===ticket)render();
 }
 function sync(){
  const state=window.__LTS_V269_COMPLETENESS?.(),boot=typeof BOOT!=='undefined'&&BOOT;
  if(boot?.logout||probe&&probe.owner!==boot?.generation)probe=null;
  if(boot&&!boot.logout&&V==='Dashboard'&&boot.position?.isConnected&&!state?.known&&
     ['preparing-error','data-error','timeout'].includes(boot.phase)&&!probe){
   const start=today(),end=plus(start,90);
   probe={owner:boot.generation,from:start,to:end,request:PRODUCT_REFRESH_RPC_V415('lts_browser_flow_v242',{p_from:start,p_to:end})};
   probe.request.catch(()=>{});
  }
  if(!boot||boot.logout||V!=='Dashboard'||!state?.incomplete||!state.revision||
   !(D&&boot.phase==='ready'||boot.position?.isConnected)){if(active)reset();return;}
  const now=today();setPeriods(now);
  const [start,end]=rangeFor(now);
  const changed=owner!==boot.generation||state.revision!==revision||from!==start||to!==end;
  if(changed){ticket++;rows=[];phase='idle';owner=boot.generation;revision=state.revision;from=start;to=end;render();}
  active=true;
  // Mount only where the existing report belongs. A redraw can replace the
  // article, so resolve its current node each time without moving the page.
  const dashboard = A.querySelector('.v168-dashboard');
  const cards = dashboard?.querySelectorAll('.v227-liquidity > .v168-card') || [];
  const chart = Array.from(cards).find(card =>
    card.querySelector('.v168-cardhead h2')?.textContent.startsWith('Evolução projetada'));
  let host;
  if (boot.phase !== 'ready') host = boot.position;
  else if (A.dataset.v269Blocked === 'true') host = document.getElementById('ltsPartialHome');
  else host = chart;
  if (!host || !host.isConnected) {panel.remove();return;}
  if (panel.parentElement !== host) host.append(panel);
  if (disclosure.open && (changed || phase === 'idle')) void read();
 }
 disclosure.ontoggle = () => {
  if (!disclosure.open) return;
  if (phase === 'idle') void read();
  else if (phase === 'ready') draw();
 };
 details.ontoggle=daily;
 select.onchange=()=>{range=select.value;sync();};
 retry.onclick=()=>read(true);
 new ResizeObserver(()=>draw()).observe(canvas);
 window.addEventListener('lts:data-invalidated',()=>{reset();queueMicrotask(sync);});
 window.addEventListener('pageshow',sync);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){sync();if(active&&disclosure.open&&phase==='ready'&&Date.now()-readAt>60000)void read(true);}});
 window.LTSBankProjection={sync,matches:p=>active&&p?.p_from===from&&p?.p_to===to};
 sync();
})();
