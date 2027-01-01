/* Incoming and outgoing classifications share one visible review entry point. */
(function(){
 'use strict';
 const shell=document.getElementById('shell');
 function runtime(){
  if(window.__LTS_V296_CLASSIFICATIONS)return;
  const oldRender=render,oldNav=renderNav,oldUpdates=atualizacoes;
  const state={generation:null,sequence:0,loading:false,reload:false,error:false,data:null,readAt:0,offset:0,query:''};
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const date=x=>String(x||'').split('-').reverse().join('/');
  const current=()=>typeof BOOT==='object'?BOOT.generation:D;
  function session(){
   if(state.generation!==current())Object.assign(state,{generation:current(),sequence:state.sequence+1,loading:false,reload:false,error:false,data:null,readAt:0,offset:0,query:''});
  }
  function counts(){
   return window.LTSDecisionList();
  }
  function go(){V='Atualizações';renderNav();render();document.querySelector('[data-section="decisions"]')?.scrollIntoView({block:'start'});}
  function badges(){
   session();
   document.querySelectorAll('.lts-classification-badge').forEach(el=>el.remove());
   const c=counts(),snapshot=window.LTSReviewSnapshot556?.current,text=snapshot?String(snapshot.counts.total):'…';
   const label=snapshot?snapshot.counts.total+' classificações e pagamentos a confirmar'+(window.LTSReviewSnapshot556.failure?' · última conferência completa; atualização indisponível':''):'Conferindo classificações e pagamentos';
   document.querySelectorAll('[data-v="Atualizações"],[data-mobile-route="Atualizações"]').forEach(button=>{
    button.classList.add('lts-actions-nav');
    if(text){const badge=document.createElement('span');badge.className='lts-classification-badge';badge.textContent=text;button.appendChild(badge);}
    button.setAttribute('aria-label','Atualizações · '+label);
   });
   document.getElementById('ltsClassificationNotice')?.remove();
   if(V==='Dashboard'&&(c.n||state.error)){
    const head=document.querySelector('.v168-dashboard .v168-head');if(!head)return;
    const notice=document.createElement('button');notice.id='ltsClassificationNotice';notice.className='v168-btn lts-classification-notice';
    notice.textContent=label+' · Ver em Atualizações';
    notice.onclick=go;head.insertAdjacentElement('afterend',notice);
   }
  }
  async function read(name,args,applicable){
   const rpc=S.rpc.bind(S),reader=window.parent.LTSReviewRead;
   const result=reader ? await reader.read(rpc,name,args,applicable) : await rpc(name,args);
   if(result.error||!result.data)throw Error('unavailable');
   return result.data;
  }
  async function load(force=false){
   session();if(!D||N.classList.contains('hidden'))return;if(state.loading){if(force)state.reload=true;return;}if(!force&&Date.now()-state.readAt<300000)return;
   state.loading=true;const sequence=++state.sequence,generation=state.generation;
   if(V==='Atualizações')render();
   const args={p_from:'2013-10-10',p_to:today(),p_offset:state.offset,p_limit:25,p_query:state.query||null};
   const applicable=()=>generation===current()&&sequence===state.sequence&&D&&!N.classList.contains('hidden')
    &&document.visibilityState!=='hidden'&&args.p_offset===state.offset&&args.p_query===(state.query||null);
   try{
    const data=await read('lts_browser_income_review_queue_v296',args,applicable);
    if(generation!==current()||sequence!==state.sequence)return;
    if(data.ok!==true||!Array.isArray(data.rows)||!Number.isInteger(data.row_count)||data.row_count<0||data.rows.length>data.row_count)throw Error('unavailable');
    state.data=data;state.error=false;
    if(state.offset>0&&!data.rows.length&&state.offset>=data.matched_count){state.offset=Math.max(0,Math.floor((data.matched_count-1)/25)*25);state.reload=true;}
   }catch{if(generation!==current()||sequence!==state.sequence)return;state.error=true;state.data=null;}
   state.loading=false;state.readAt=Date.now();
   if(V==='Atualizações')render();else badges();
   if(state.reload){state.reload=false;queueMicrotask(()=>load(true));}
  }
  function panel(){
   const d=state.data,rows=d?.rows||[];
   if(!state.error&&d&&!d.row_count&&!state.query&&!state.offset)return '';
   const header='<article class="v168-card lts-income-queue" id="v296IncomeQueue"><div class="v168-cardhead"><h2>Receitas</h2><strong>'+(d?esc(d.row_count):'…')+'</strong></div>';
   const error=state.error&&!state.loading?'<div class="v526-alert" role="alert">'+(d?'Receitas desatualizadas.':'Não foi possível consultar as receitas.')+' <button type="button" class="v168-btn" data-income-retry>Tentar novamente</button></div>':'';
   if(!d)return header+(error||'<p role="status">Consultando receitas…</p>')+'</article>';
   const filter='<form class="lts-income-search"><label>Buscar recebimentos<input type="search" maxlength="300" name="income-query" value="'+esc(state.query)+'" placeholder="Descrição ou conta"></label><button class="v168-btn" type="submit">Buscar</button></form>';
   const list=rows.map((e,i)=>'<section class="lts-income-row"><div><small>'+esc(date(e.event_date))+' · '+esc(e.account)+'</small><b>'+esc(e.description||'Recebimento')+'</b><small>Falta identificar a origem desta receita.</small></div><strong>'+esc(brl(e.signed_amount))+'</strong><button type="button" class="v168-btn primary" data-income-review="'+i+'" data-income-ref="'+esc(e.open_finance_id||e.source_ref)+'">'+(e.editable?'Classificar':'Ver no fluxo')+'</button></section>').join('')||'<p>'+(state.error?'Conferência pendente.':'Nenhum recebimento encontrado nesta busca.')+'</p>';
   const from=Number(d.offset||0),total=Number(d.matched_count||0);
   const paging='<div class="lts-income-paging"><span>'+(total?((from+1)+'–'+Math.min(from+rows.length,total)+' de '+total):'0 itens')+'</span><div><button type="button" class="v168-btn" data-income-prev '+(from?'':'disabled')+'>Anterior</button><button type="button" class="v168-btn" data-income-next '+(d.next_offset==null?'disabled':'')+'>Próxima</button></div></div>';
   return header+error+(state.query||d.row_count>5?filter:'')+list+(from||d.next_offset!=null?paging:'')+'</article>';
  }
  atualizacoes=function(){session();const t=document.createElement('template');t.innerHTML=oldUpdates();t.content.querySelector('[data-list="income"]').innerHTML=panel();return t.innerHTML;};
  function bind(){
   const retry=document.querySelector('[data-income-retry]'),search=document.querySelector('.lts-income-search'),prev=document.querySelector('[data-income-prev]'),next=document.querySelector('[data-income-next]');
   if(retry)retry.onclick=()=>load(true);
   if(search)search.onsubmit=e=>{e.preventDefault();state.query=e.target.elements['income-query'].value.trim();state.offset=0;load(true);};
   if(prev)prev.onclick=()=>{state.offset=Math.max(0,state.offset-25);load(true);};
   if(next)next.onclick=()=>{state.offset=Number(state.data?.next_offset||0);load(true);};
   document.querySelectorAll('[data-income-review]').forEach(button=>button.onclick=()=>{
    const row=state.data?.rows?.[Number(button.dataset.incomeReview)];
    if(!row||button.dataset.incomeRef!==String(row.open_finance_id||row.source_ref||'')){load(true);return;}
    if(row.editable)window.__LTS_V183_INCOME_REVIEW.openReceipt(row,button);
    else{V='Fluxo Diário';ACC=row.account;renderNav();loadFlowRange(row.event_date,row.event_date);}
   });
  }
  let lastView='',openedBy=null,lastChecked=-Infinity,scheduled=0,checking=false,checkAgain=false,checkMessage='';
  const central=()=>V==='Atualizações';
  function updateCheckControl(){
   const button=document.querySelector('[data-check-classifications]');
   if(!button)return;
   button.disabled=checking;
   button.onclick=()=>scheduleCheck(true);
   const status=button.nextElementSibling;
   const other=window.__LTS_V181_STATE?.review,card=window.__LTS_V312_CARD_REVIEW?.state;
   const failed=state.error||card?.error||other?.status==='error'||other?.status==='ready'&&!counts().projectionsReady;
   if(!failed&&checkMessage==='Não foi possível conferir todas as listas.')checkMessage='';
   if(status)status.textContent=checking?'Conferindo…':other?.status==='waiting'?'':failed?'Não foi possível conferir todas as listas.':checkMessage;
  }
  function editing(){
   return document.querySelector('dialog[open]')||document.activeElement?.matches('input,select,textarea,[contenteditable="true"]')||
    window.__LTS_V312_CARD_REVIEW?.state.saving.size||window.__LTS_V181_STATE?.review.saving;
  }
  function scheduleCheck(manual=false){
   clearTimeout(scheduled);
   if(document.visibilityState==='hidden'||!D||N.classList.contains('hidden'))return;
   if(!manual&&performance.now()-lastChecked<1500)return;
   if(checking){if(manual)checkAgain=true;return;}
   scheduled=setTimeout(()=>check(manual),100);
  }
  async function check(manual){
   const card=window.__LTS_V312_CARD_REVIEW,other=window.__LTS_V181_REGRESSION_CLOSURE;
   if(document.visibilityState==='hidden'||!D||N.classList.contains('hidden'))return;
   if(!card||!other?.refreshReview||editing()||state.loading||card.state.loading||other.state.review.status==='loading'){
    scheduled=setTimeout(()=>check(manual),800);return;
   }
   const generation=current();
   checking=true;updateCheckControl();
   try{
    window.__LTS_V227_TRANSPORT?.clearReviewCache();
    await Promise.allSettled([load(true),card.refresh(),other.refreshReview(),...(central()?[window.__LTS_V225?.refreshPending?.()]:[])]);
    if(generation!==current())return;
    const failed=state.error||card.state.error||other.state.review.status==='error';
    checkMessage=failed?'Não foi possível conferir todas as listas.':'Conferido às '+new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(new Date());
   }finally{
    checking=false;lastChecked=performance.now();updateCheckControl();
    if(checkAgain){checkAgain=false;scheduleCheck(true);}
   }
  }
  let openingTimer;
  function observeOpening(owner){
   clearTimeout(openingTimer);
   openingTimer=setTimeout(()=>{
    if(owner!==current()||!central()||checking)return;
    const card=window.__LTS_V312_CARD_REVIEW?.state,other=window.__LTS_V181_STATE?.review;
    if(!state.readAt||state.loading||!card?.readAt||card.loading||!['ready','error','waiting'].includes(other?.status)){
     observeOpening(owner);return;
    }
    lastChecked=performance.now();
    checkMessage=state.error||card.error||other.status==='error'?'Não foi possível conferir todas as listas.':'Conferido às '+new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(new Date());
    updateCheckControl();
   },300);
  }
  function trackView(){
   if(lastView!==V){
    lastView=V;
    if(central()){
     const firstRead=openedBy!==current();
     openedBy=current();
     const recent=state.loading||!state.readAt||Date.now()-state.readAt<3500;
     if(firstRead&&recent)observeOpening(current());else scheduleCheck(true);
    }
   }
   updateCheckControl();
  }
  document.addEventListener('click',event=>{
   if(!event.target.closest?.('[data-v312-retry],[data-income-retry],[data-v181-review-retry]'))return;
   clearTimeout(scheduled);checkAgain=false;checkMessage='';observeOpening(current());
  },true);
  document.addEventListener('visibilitychange',()=>scheduleCheck());
  window.top.addEventListener('pageshow',()=>scheduleCheck());
  window.top.addEventListener('focus',()=>scheduleCheck());
  window.addEventListener('online',()=>scheduleCheck(true));

  window.setInterval(()=>{if(central()&&performance.now()-lastChecked>=60000)scheduleCheck();},60000);
  function reportDetails(){
   if(V==='Despesas'&&window.__LTS_V168_STATE?.expense?.tab==='monthly'&&window.__LTS_V175_STATE?.monthly?.error){const error=document.querySelector('.v168-expenses .v168-error');if(error){error.textContent='Não foi possível conferir o relatório deste período. Tente atualizar antes de usar os totais.';error.setAttribute('role','alert');}}
   const report=document.querySelector('.v175-monthly');if(!report)return;
   const notes=[report.querySelector('.v175-yearbar>small'),report.querySelector('.v175-sale-strip small')].filter(Boolean);
   let details=report.querySelector('.lts-report-update');if(!details){details=document.createElement('details');details.className='lts-report-update';details.innerHTML='<summary>Atualização</summary><p>Receitas do fluxo e despesas por competência. Transferências entre contas próprias não são receita nem despesa; pagamentos de fatura não são uma segunda despesa.</p>';report.appendChild(details);}for(const note of notes){const p=document.createElement('p');p.textContent=note.textContent;details.appendChild(p);note.remove();}
   const coverage=report.querySelector('.v175-coverage span');if(coverage)coverage.textContent=coverage.textContent.replace('Categorias recuperadas do workbook só entram quando o total do mês fecha exatamente.','Os detalhes identificados são conferidos com o total da fatura.');
  }
  render=function(){const r=oldRender();session();bind();badges();reportDetails();trackView();if(D&&!N.classList.contains('hidden'))queueMicrotask(()=>load(false));return r;};
  renderNav=function(){const r=oldNav();badges();return r;};
  function refreshQueues(){
   state.sequence++;state.loading=false;state.offset=0;state.readAt=0;state.data=null;state.error=false;
   load(true);
  }
  window.addEventListener('lts:income-classified',refreshQueues);

  const style=document.createElement('style');style.textContent=`

   .v168.v168-updates{max-width:1080px;margin-inline:auto;display:grid;grid-template-columns:minmax(0,1fr);gap:12px}
   .v168-updates>.v168-head{margin:4px 0 8px;padding:0;display:block}
   .v168-updates>.v168-head>h1{font-size:clamp(23px,3.3vw,32px);line-height:1.2}
   .v526-box{padding:0;background:#fff;color:#132d49;border:1px solid #d9e2ee;border-radius:16px;box-shadow:0 2px 4px #20344a05}
   .v526-box>summary,.v526-tool>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:10px;padding:18px 20px;font-size:17px;line-height:1.35;font-weight:700;color:#142f4c}
   .v526-box>summary::-webkit-details-marker,.v526-tool>summary::-webkit-details-marker{display:none}
   .v526-box>summary:after,.v526-tool>summary:after{display:block;content:'';width:8px;height:8px;border:solid #415e7a;border-width:0 2px 2px 0;transform:rotate(45deg);flex:none;margin:-4px 4px 0 auto}
   .v526-box[open]>summary:after,.v526-tool[open]>summary:after{transform:rotate(225deg);margin-top:5px}
   .v526-box[open]>summary{border-bottom:1px solid #e1e7ef}
   .v526-box summary:focus-visible{outline:3px solid #3379bc;outline-offset:2px;border-radius:10px}
   .v526-box summary[data-failed=true]>span:after{content:" · Falha na atualização";color:#8b3b26;font-size:13px}
   [data-v526-count]{border-radius:30px;background:#12365b;color:white;min-width:27px;padding:4px 9px;text-align:center;line-height:1.25;font-size:14px;font-variant-numeric:tabular-nums}
   .v526-content{padding:4px 20px 12px}
   .v526-content .v168-card{border:0;margin:0;padding:12px 0;border-radius:0;box-shadow:none;background:transparent}
   .v526-content .v168-cardhead{margin:0;padding:0 0 8px;align-items:center}
   .v526-content .v168-cardhead>strong{font-size:14px;color:#536781}
   .v526-content .v168-card h2{font-size:15px;color:#324d69;margin:0}
   .v526-content .v168-cardhead span:empty,.v526-content .lts-card-review-actions [role=status]:empty{display:none}
   .v526-content .lts-card-review-row,.v526-content .lts-income-row,.v526-content .v526-action{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:8px 20px;line-height:1.4;padding:13px 0;border-bottom:0;border-top:1px solid #e2e9f1}
   .v526-content .lts-card-review-row b,.v526-content .lts-income-row b,.v526-content .v526-action b{font-size:15px;line-height:1.45;margin:2px 0;color:#102e4d}
   .v526-content small,.v526-content .v526-action small{font-size:13px;line-height:1.45;display:block;color:#536781}
   .v526-content strong{font-variant-numeric:tabular-nums}
   .v526-content .lts-card-review-row details summary{cursor:pointer;color:#1b527e;font-size:13px;font-weight:600;line-height:1.5;padding:6px 0}.v526-content .v168-btn{min-height:44px;min-width:44px;max-width:100%;border-radius:10px}
   .v526-content .v168-btn.primary{background:#153b62;border-color:#153b62;color:white}
   .v526-content .v168-btn.primary:hover{background:#235583}
   .v526-content .v526-tool>summary{padding:10px 2px;font-weight:650;font-size:14px;min-height:44px;color:#194f7b}
   .v526-content .v526-tool{border-top:1px solid #e2e9f1;padding:0;margin:0}
   .v526-content .v168-openfinance{display:block;padding:0}
   .v526-content .v225-banklist{grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:14px;align-items:start}
   .v526-content .v225-bank{grid-template-columns:1fr;line-height:1.55;font-size:13px;padding:12px;border:1px solid #dce4ed;border-radius:12px}
   .v526-content .v225-bank b{font-size:16px}
   .v526-content .v168-headmeta{justify-content:flex-start;margin:12px 0}
   .v526-content .v225-sync{justify-content:flex-start;max-width:100%}
   .v526-resolved,.v526-content .lts-check-classifications,.v526-alert{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:12px 0;border-top:1px solid #e2e9f1;font-size:14px}
   .v526-resolved div{flex:1}.v526-resolved strong{white-space:nowrap}
   .v526-alert,[data-v526-partial=true]{color:#8a5015;font-size:14px}
   .v526-empty{font-weight:650;color:#186143;padding:14px 0}
   .v526-content .lts-check-classifications{padding:12px 0 2px;justify-content:flex-start}
   @media(max-width:680px){
    .v526-box>summary{font-size:16px;padding:15px}
    .v526-content{padding:2px 14px 12px}
    .v526-content .lts-card-review-row,.v526-content .lts-income-row,.v526-content .v526-action{grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:start;padding:11px 0}
    .v526-content .lts-card-review-actions,.v526-content .lts-income-row>button,.v526-content .v168-action.v526-action>button{grid-column:1/-1;justify-self:stretch;max-width:none;width:100%}
    .v526-content .lts-card-review-actions>button{flex:1 1 auto}
    .v526-content [data-list] .v168-cardhead{display:flex;flex-flow:row nowrap;justify-content:space-between;align-items:center;gap:6px}
    .v526-content .lts-check-classifications>button{width:100%}
    .v526-content input,.v526-content textarea,.v526-content select{max-width:100%;font-size:16px}
    .v168-updates .v526-box .v526-content .v168-action.v526-action{grid-template-columns:minmax(0,1fr) auto}
    .v168-updates .v526-content .v168-action.v526-action>div{min-width:0;grid-column:1;overflow-wrap:anywhere}
    .v168-updates .v526-content .v168-action.v526-action>strong{grid-column:2;white-space:nowrap}
    .v168-updates .v526-content .v168-action.v526-action>button{grid-column:1/-1;justify-self:stretch;width:100%}
    .v168-updates .v181-pending-projections .v181-review-row .v181-review-fact{grid-column:1/-1;width:auto}
    .v168-updates .v181-pending-projections .v181-review-row>strong{grid-column:1/-1;justify-self:start}
    .v526-content .v225-bank{padding:10px}
   }
   .lts-actions-nav{position:relative}.lts-classification-badge{display:grid!important;place-items:center;position:absolute;top:2px;right:3px;border-radius:12px;background:#a33d20;color:white;font-size:10px;font-weight:800;line-height:16px;min-width:16px;padding:0 4px;box-sizing:border-box}
   .lts-classification-notice{display:block;margin:0 0 16px;text-align:left;white-space:normal;line-height:1.45}
   .v168-updates,.v168-updates *{min-width:0}.v168-updates b,.v168-updates p,.v168-updates small,.v168-updates h2,.v168-updates button{overflow-wrap:anywhere}
   .v168-updates .v168-action{align-items:start}.v168-updates .v168-btn{white-space:normal;line-height:1.4;min-height:44px}
   #v237CoverageAudit .v168-action{grid-template-columns:minmax(0,1fr) auto;align-items:start}
   #v237CoverageAudit .v268-periods{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
   #v237CoverageAudit .v268-periods button{min-height:44px;white-space:normal;max-width:100%}
   .lts-income-queue{margin-bottom:16px}.lts-income-queue p{line-height:1.5;color:#526174}.lts-income-search{display:flex;align-items:end;gap:10px;margin:16px 0}
   .lts-income-search label{flex:1;font-size:13px}.lts-income-search input{display:block;box-sizing:border-box;width:100%;min-height:44px;margin-top:6px;border:1px solid #cbd5df;border-radius:8px;padding:10px}
   .lts-income-row{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:12px;align-items:start;padding:15px 0;border-top:1px solid #e1e7ef}.lts-income-row b,.lts-income-row small{display:block;line-height:1.5}.lts-income-row small{color:#526174}.lts-income-row>strong{white-space:nowrap}
   .lts-income-paging{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-top:16px}.lts-income-paging>div{display:flex;gap:8px}.lts-review-alert{border-left:3px solid #b7802d;padding:10px}
   @media(max-width:640px){#v237CoverageAudit .v168-action{grid-template-columns:minmax(0,1fr)}#v237CoverageAudit .v168-action>button{width:100%}.v168-updates .v168-action:not([data-coverage-key]):not(.v526-action){grid-template-columns:28px minmax(0,1fr)}.v168-updates .v168-action:not([data-coverage-key]):not(.v526-action)>button{grid-column:2;justify-self:start;max-width:100%}.lts-income-row{grid-template-columns:minmax(0,1fr) auto}.lts-income-row>button{grid-column:1/-1;justify-self:start}.lts-income-search{flex-wrap:wrap}.lts-income-search label{flex-basis:100%}.v168-updates .v168-cardhead{flex-wrap:wrap;gap:8px}}
  `;document.head.appendChild(style);
  window.__LTS_V296_CLASSIFICATIONS={installed:true,state,badges,refresh:()=>load(true)};
  window.addEventListener('lts:product-refresh-ready',()=>load(true));
  session();if(D&&!N.classList.contains('hidden')){render();queueMicrotask(()=>load(false));}
 }
 function install(){try{const w=shell?.contentWindow,d=shell?.contentDocument;if(!w?.__LTS_V290_SOURCES?.installed||!w?.__LTS_V183_INCOME_REVIEW)return false;if(!w.__LTS_V296_CLASSIFICATIONS){const script=d.createElement('script');script.textContent='('+runtime.toString()+')();';d.head.appendChild(script);}return !!w.__LTS_V296_CLASSIFICATIONS;}catch{return false;}}
 let attempts=0;function start(){if(!install()&&++attempts<400)setTimeout(start,100);}shell?.addEventListener('load',()=>{attempts=0;start();});start();
 window.LTSV339Boot?.watch('lts-v296-classifications.js',install);
})();
