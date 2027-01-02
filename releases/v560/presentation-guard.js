/* Loading, source dates and action-count presentation. No financial writes. */
(function(){
 'use strict';const shell=document.getElementById('shell');
 function runtime(){
  if(window.__LTS_PRESENTATION_549)return;
  const M=parent.LTSPresentation549;
  const state={pending:0,failed:new Set(),latest:{},lastFlow:null,lastRange:null,completedAt:null,owner:null,received:{},scheduled:false};
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
  const short=iso=>iso?iso.slice(8,10)+'/'+iso.slice(5,7):'a confirmar';
  const full=iso=>iso?short(iso)+'/'+iso.slice(0,4):'a confirmar';
  const money=v=>M.number(v)===null?'—':new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(v));
  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const set=(n,text)=>{if(n&&n.textContent!==text)n.textContent=text;};
  function resetOwner(){
   const owner=typeof BOOT==='undefined'?null:BOOT.generation;
   if(state.owner===owner)return;
   state.owner=owner;state.received={};state.pending=0;state.failed.clear();state.latest={};state.lastFlow=null;state.lastRange=null;state.completedAt=null;
  }
  function dates(){
   const cash=window.__LTS_V178_STATE?.cash?.data;
   const wealth=window.__LTS_V168_STATE?.wealth?.data;
   return M.bankDates(cash,wealth?.current_liquidity,state.received.cash,state.received.wealth?.current_liquidity,
    typeof FLOWQ==='undefined'?null:FLOWQ,D?.current_liquidity,D?.updates?.freshness);
  }
  function bankLabel(){
   const rows=dates();
   const selected=typeof ACC==='string'&&ACC!=='Consolidado'?rows.filter(x=>x.bank===ACC):rows;
   return selected.length?'Saldos: '+selected.map(x=>x.bank+' '+short(x.date)).join(' · '):'Data dos saldos a confirmar';
  }
  function flowPaint(){
   if(V!=='Fluxo Diário')return;
   const host=document.querySelector('.flow-sticky-controls');if(!host)return;
   let line=host.querySelector('[data-display-flow-state]');
   if(!line){line=el('p',null,'presentation-flow-status');line.dataset.displayFlowState='';line.setAttribute('role','status');line.setAttribute('aria-live','polite');host.append(line);}
   const flow=typeof FLOWQ==='undefined'?null:FLOWQ;
   const loading=typeof FLOWLOADING==='undefined'||FLOWLOADING||state.pending>0;
   const partial=!!flow&&(flow.current_future?.complete===false||flow.historical?.complete===false||flow.partial===true);
   const error=!!flow?.error||state.failed.size>0;
   const ready=!loading&&!error&&!partial&&!!flow;
   const range=String(FLOWFROM)+'|'+String(FLOWTO);
   if(ready&&(state.lastFlow!==flow||state.lastRange!==range||!state.completedAt)){
    state.lastFlow=flow;state.lastRange=range;state.completedAt=new Date();
   }
   document.documentElement.dataset.displayFlow=ready?'ready':error?'error':partial?'partial':'loading';
   const text=loading?'Carregando...':error?'Não foi possível atualizar. Valores anteriores.':partial?'Período incompleto. Consulta sem decisões financeiras.':ready?
    'Atualizado às '+new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'}).format(state.completedAt):'Carregando...';
   set(line,text+' · '+bankLabel());
   for(const table of document.querySelectorAll('.fx87-mesa')){table.inert=loading||partial||error;table.setAttribute('aria-busy',String(loading));}
  }
  function freshness(){
   const roots={Dashboard:'.v168-dashboard',Despesas:'.v168-expenses','Patrimônio':'.v168-wealth','Atualizações':'.v168-updates'};
   const root=document.querySelector(roots[V]||'__missing__');if(!root)return;
   const head=root.querySelector('.v168-head')||root.firstElementChild;
   let badge=head.querySelector('[data-display-freshness]')||head.querySelector('.v168-source');
   if(!badge){badge=el('p',null,'presentation-freshness');head.append(badge);}
   badge.dataset.displayFreshness='';badge.classList.add('presentation-freshness');
   let text;
   if(V==='Despesas'){
    const report=window.__LTS_V175_STATE?.expense?.data||window.__LTS_V168_STATE?.expense?.data;
    const basis=M.expenseBasis(report);
    text=basis?.until?'Realizado até '+full(basis.until):'Data dos lançamentos a confirmar';
    badge.classList.toggle('presentation-old',!!basis?.until&&basis.until<basis.to);
   }else if(V==='Patrimônio'){
    const j=window.__LTS_V168_STATE?.wealth?.data;text='Dados até '+full(M.day(j?.as_of));
   }else if(V==='Dashboard'){
    const rows=dates();text=rows.length?'Dados até '+short(rows.map(x=>x.date).sort()[0])+' · '+bankLabel():'Data dos saldos a confirmar';
   }else{
    const date=M.day(state.received.cards?.as_of||state.received.income?.as_of||D?.updates?.freshness?.position_as_of);
    text=date?'Dados até '+short(date):'Datas por origem em Status dos bancos';
   }
   set(badge,text);
   if(V==='Atualizações'){
    const banks=root.querySelector('[data-section="banks"] .v526-content');
    if(banks){let p=banks.querySelector('[data-display-bank-dates]');if(!p){p=el('p',null,'presentation-freshness');p.dataset.displayBankDates='';banks.prepend(p);}set(p,bankLabel());}
   }
  }
  function expenses(){
   if(V!=='Despesas')return;
   const root=document.querySelector('.v168-expenses'),report=window.__LTS_V175_STATE?.expense?.data||window.__LTS_V168_STATE?.expense?.data;
   const b=M.expenseBasis(report);if(!root||!b)return;
   for(const card of root.querySelectorAll('.v168-kpi')){
    const label=card.querySelector(':scope>span');if(norm(label?.textContent)!=='media mensal')continue;
    set(card.querySelector('strong button')||card.querySelector('strong'),b.valid?money(b.average):'A confirmar');
    let note=card.querySelector('[data-display-average-basis]');
    if(!note){note=el('small');note.dataset.displayAverageBasis='';card.append(note);}
    set(note,b.valid?'Total ÷ '+b.months+' meses do período · '+full(b.from)+' a '+full(b.to):'Base da média a confirmar');
    for(const small of card.querySelectorAll(':scope>small:not([data-display-average-basis])'))small.hidden=true;
   }
   const host=root.querySelector('.v168-period-summary')||root.querySelector('.v168-head');
   let note=root.querySelector('[data-display-coverage-gap]');
   if(b.gaps.length&&host){if(!note){note=el('div',null,'presentation-coverage-gap');note.dataset.displayCoverageGap='';host.insertAdjacentElement('afterend',note);}
    if(b.gaps.length<=6)set(note,'Sem lançamentos recebidos: '+b.gaps.join(', ')+'. Esses meses continuam no denominador da média.');
    else{
     let label=note.querySelector('span'),detail=note.querySelector('details');
     if(!label||!detail){label=el('span');detail=el('details');detail.append(el('summary','Ver meses sem lançamentos'),el('p'));note.replaceChildren(label,detail);}
     set(label,b.gaps.length+' meses sem lançamentos recebidos, incluindo '+b.gaps.slice(-2).join(' e ')+'.');set(detail.querySelector('p'),b.gaps.join(', ')+'. Esses meses continuam no denominador da média.');
    }
   }else note?.remove();
  }
  function counts(){
   if(typeof window.LTSDecisionList!=='function')return;
   const model=window.LTSDecisionList();if(!model)return;
   const snapshot=window.LTSReviewSnapshot556?.current;
   if(snapshot){model.n=snapshot.counts.total;model.complete=!window.LTSReviewSnapshot556.failure;model.counts={cards:snapshot.counts.card,income:snapshot.counts.income,expenses:snapshot.counts.expense,payments:snapshot.counts.due};}
   const text=snapshot?String(snapshot.counts.total):'…';
   for(const badge of document.querySelectorAll('.lts-classification-badge,[data-v526-count]'))set(badge,text);
   for(const badge of document.querySelectorAll('.v168-dashboard .dx1-count'))set(badge,text);
   for(const button of document.querySelectorAll('.v168-dashboard [data-v168-go="Atualizações"]'))set(button,'Ver pendências ('+text+')');
   if(V!=='Atualizações')return;
   const root=document.querySelector('.v168-updates'),section=root?.querySelector('[data-section="decisions"] .v526-content');if(!section)return;
   let details=section.querySelector('[data-display-count-composition]');
   if(!details){details=el('details',null,'presentation-count-composition');details.dataset.displayCountComposition='';details.open=true;details.append(el('summary','Composição das pendências'));section.prepend(details);}
   let body=details.querySelector('p');if(!body){body=el('p');details.append(body);}
   const labels={cards:'compras de cartão',income:'receitas',expenses:'outros lançamentos',payments:'pagamentos a confirmar',priorities:'outras decisões'};
   const composition=Object.entries(labels).filter(([k])=>Number(model.counts?.[k]||0)>0).map(([k,label])=>Number(model.counts?.[k]||0)+' '+label).join(' + ')||'0 decisões';
   set(body,snapshot?(window.LTSReviewSnapshot556.failure?'Última conferência completa: ':'')+composition+' = '+snapshot.counts.total+' classificações e pagamentos a confirmar.'+
    (model.tracking?.length?' '+model.tracking.length+' verificações em acompanhamento ficam fora da fila financeira.':''):
    'A fila financeira ainda não foi conferida. Verificações de faturas e documentos ficam separadas.');
   for(const n of root.querySelectorAll('[data-v312-count],.v181-review>.v168-cardhead>strong,.lts-income-queue>.v168-cardhead>strong')){n.hidden=true;n.classList.add('presentation-count-subtotal');}
  }

  window.addEventListener('lts:review-snapshot',counts);
  function partialPanel552(){
   const root=document.querySelector('.v168-dashboard');
   let notice=document.querySelector('[data-panel-missing552]');
   if(V!=='Dashboard'||!root){notice?.remove();return;}
   const missing=[];
   const cash=window.__LTS_V178_STATE?.cash,forecast=window.__LTS_V178_STATE?.forecast;
   const month=window.__LTS_V337_MONTH?.state,policy=window.__LTS_V412_PROJECTION?.status;
   if(['error','partial','incomplete'].includes(cash?.status)||[...state.failed].some(x=>/cash_today|product_v1/.test(x)))missing.push('posição das contas');
   if(['error','partial','incomplete'].includes(forecast?.status)||policy==='error'||[...state.failed].some(x=>/flow_v|dashboard_cockpit/.test(x)))missing.push('projeções');
   if(window.__LTS_V178_STATE?.wealth?.status==='error')missing.push('posições patrimoniais');
   if(window.__LTS_V178_STATE?.planningUI?.status==='error')missing.push('planejamento');
   if(['error','partial','incomplete'].includes(month?.status)||window.__LTS_V178_STATE?.dashboardReport?.status==='error')missing.push('relatório de despesas');
   root.inert=missing.length>0;
   for(const old of root.querySelectorAll('.v178-notice'))old.hidden=missing.length>0&&/^(Não foi possível obter a posição completa de caixa\.|Posições patrimoniais não atualizadas\.|Planejamento não atualizado\.|Relatório de despesas não atualizado\.)/.test(old.textContent.trim());
   if(!missing.length){notice?.remove();return;}
   if(!notice){notice=el('section',null,'presentation-coverage-gap');notice.dataset.panelMissing552='';notice.setAttribute('role','alert');notice.append(el('p'),el('button','Tentar novamente','v168-btn'));root.before(notice);notice.querySelector('button').onclick=()=>load();}
   set(notice.querySelector('p'),'Painel incompleto: falta conferir '+missing.join(', ')+'. Consulta sem decisões financeiras.');
  }
  function paint(){resetOwner();flowPaint();freshness();expenses();counts();partialPanel552();}

  function schedule(){if(state.scheduled)return;state.scheduled=true;requestAnimationFrame(()=>requestAnimationFrame(()=>{state.scheduled=false;paint();}));}
  const previousRender=render;render=function(){const result=previousRender.apply(this,arguments);paint();schedule();return result;};
  const previousFetch=window.fetch.bind(window);
  window.fetch=async function(input,init){
   const url=typeof input==='string'?input:input?.url||'',name=url.split('/').pop();
   const watched=url.includes('/rest/v1/rpc/')&&/^lts_browser_(?:flow_v|cash_today_v|product_v1|dashboard_cockpit_v1)/.test(name);
   const metadata=url.includes('/rest/v1/rpc/')&&/^lts_browser_(?:wealth_detail_|income_review_queue_|card_review_queue_)/.test(name);
   if(!watched&&!metadata)return previousFetch(input,init);
   resetOwner();const owner=state.owner,sequence=(state.latest[name]||0)+1;state.latest[name]=sequence;
   const range=typeof FLOWFROM==='undefined'?'':String(FLOWFROM)+'|'+String(FLOWTO);
   const current=()=>owner===state.owner&&state.latest[name]===sequence&&(!/^lts_browser_flow_v/.test(name)||range===String(FLOWFROM)+'|'+String(FLOWTO));
   if(watched){state.pending++;paint();}
   try{
    const response=await previousFetch(input,init);
    if(current()){
     if(watched){if(response.ok)state.failed.delete(name);else state.failed.add(name);}
     if(response.ok){try{const data=await response.clone().json();
      if(/cash_today/.test(name))state.received.cash=data;
      if(/wealth_detail/.test(name))state.received.wealth=data;
      if(/card_review_queue/.test(name))state.received.cards=data;
      if(/income_review_queue/.test(name))state.received.income=data;
     }catch{}}
    }
    return response;
   }catch(error){if(watched&&current())state.failed.add(name);throw error;}
   finally{if(watched&&owner===state.owner)state.pending=Math.max(0,state.pending-1);schedule();}
  };
  const style=el('style');style.textContent='.presentation-flow-status,.presentation-freshness{font-size:12px;line-height:1.5;color:#516579;margin:6px 0;overflow-wrap:anywhere}.presentation-flow-status{font-weight:600}.presentation-count-subtotal{display:none!important}.presentation-old,.presentation-coverage-gap{color:#86591e}.presentation-coverage-gap{font-size:12px;line-height:1.5;margin:8px 0}.presentation-count-composition{font-size:12px;line-height:1.5;margin:8px 0}.presentation-count-composition>summary{cursor:pointer;min-height:32px}.presentation-count-composition>p{margin:6px 0}html:not([data-display-flow="ready"]) .fx87-mesa{opacity:.38;pointer-events:none;user-select:none}';document.head.append(style);
  style.textContent+='html[data-display-flow="partial"] .fx87-mesa,html[data-display-flow="error"] .fx87-mesa{pointer-events:auto;user-select:auto}.presentation-freshness{white-space:normal!important;max-width:100%;box-sizing:border-box}.presentation-freshness.presentation-old{color:#82551c!important;background:#fff6e8!important;border:1px solid #e5cfaa;font-weight:650!important;padding:6px 10px;border-radius:8px}';
  window.__LTS_PRESENTATION_549={installed:true,financialWrites:0,paint,model:M};paint();
 }
 function install(){
  try{const w=shell?.contentWindow,d=shell?.contentDocument;if(!window.LTSPresentation549||!w?.__LTS_V463_DEBT||typeof w.render!=='function')return false;
   if(!w.__LTS_PRESENTATION_549){const s=d.createElement('script');s.textContent='('+runtime.toString()+')();';d.head.append(s);}
   return !!w.__LTS_PRESENTATION_549;
  }catch{return false;}
 }
 let tries=0;function start(){if(!install()&&++tries<400)setTimeout(start,50);}shell?.addEventListener('load',()=>{tries=0;start();});start();window.LTSV339Boot?.watch('presentation-guard.js',install);
})();
