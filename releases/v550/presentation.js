/* Root presentation V550. Existing requests, response objects and financial functions are preserved. */
(function(){
 'use strict';if(window.__LTS_ROOT_550)return;
 const M=window.LTSRootPresentation550,state={pending:0,sequence:0,latestFlow:null,latestRange:null,needsFlow:true,error:false,wasReady:false,completedAt:null,lastShown:null};
 const money=v=>M.number(v)===null?'Indisponível':new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v);
 const date=v=>M.day(v)?v.slice(8,10)+'/'+v.slice(5,7)+'/'+v.slice(0,4):'data não informada';
 const put=(node,value)=>{if(node&&node.textContent!==value)node.textContent=value;};
 function node(tag,attribute,cls){const n=document.createElement(tag);n.setAttribute(attribute,'');if(cls)n.className=cls;return n;}
 function line(host,attribute,cls){let p=host.querySelector('['+attribute+']');if(!p){p=node('p',attribute,cls);host.prepend(p);}return p;}
 function bankText(){
  const rows=M.balances(D,V==='Fluxo Diário'?FLOWQ:null),selected=V==='Fluxo Diário'&&typeof ACC==='string'&&ACC!=='Consolidado'?rows.filter(x=>x.name===ACC):rows;
  return selected.length?(selected[0].scope==='Fluxo'?'Saldos do Fluxo: ':V==='Fluxo Diário'?'Saldo do Fluxo sem data individual. Posições cadastradas: ':'Posições cadastradas: ')+selected.map(x=>x.name+' · '+date(x.date)).join(' | '):'Data de cada saldo: não informada pela origem';
 }
 function flow(){
  if(V!=='Fluxo Diário')return;
  const host=A.querySelector('.flow-sticky-controls');if(!host)return;
  let status=host.querySelector('[data-root-flow-status]');if(!status){status=node('p','data-root-flow-status','root550-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');host.append(status);}
  const loading=!!FLOWLOADING||state.pending>0,q=FLOWQ;
  const partial=!!q&&(q.partial===true||q.historical?.complete===false||q.current_future?.complete===false);
  const error=!!q?.error||state.error;
  const ready=!loading&&!error&&!partial&&!state.needsFlow&&!!q&&q===state.latestFlow&&state.latestRange===String(FLOWFROM)+'|'+String(FLOWTO);
  const mode=loading?'loading':error?'error':partial?'partial':ready?'ready':'unconfirmed';
  document.documentElement.dataset.rootFlowState=mode;
  if(ready&&(!state.wasReady||state.lastShown!==q)){state.completedAt=new Date();state.lastShown=q;}
  state.wasReady=ready;
  const text=loading?'Carregando...':error?'Não foi possível atualizar. Use Aplicar período para tentar novamente.':partial?'Período incompleto. Confira os avisos antes de usar os valores.':ready?'Atualizado às '+new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'}).format(state.completedAt):'Valores ainda não confirmados para este período. Use Aplicar período.';
  put(status,text);
  for(const table of A.querySelectorAll('.fx87-mesa')){table.inert=loading;table.setAttribute('aria-busy',String(loading));}
  let source=host.querySelector('[data-root-flow-dates]');if(!source){source=node('p','data-root-flow-dates','root550-freshness');host.append(source);}put(source,bankText());
 }
 function freshness(){
  if(!D||!A.firstElementChild)return;
  if(V==='Despesas')return;
  const bank=M.evidence(D,'Extrato'),cards=M.evidence(D,'Fatura');
  const balanceRows=M.balances(D,V==='Fluxo Diário'?FLOWQ:null),balanceDays=balanceRows.map(x=>x.date).filter(Boolean).sort();
  let cutoff=balanceDays[0]||null;
  if(V==='Cartões'){const dates=cards.map(x=>x.date).filter(Boolean).sort();cutoff=dates[0]||null;}
  const target=V==='Fluxo Diário'?A.querySelector('.flow-sticky-controls')||A:A;
  const badge=line(target,'data-root-freshness','root550-freshness');put(badge,'Dados até '+date(cutoff)+(V==='Cartões'?' · evidência mais antiga; datas por cartão abaixo':balanceRows[0]?.scope==='Fluxo'?' · saldos bancários':' · posições cadastradas; datas por origem abaixo'));
  badge.classList.toggle('root550-old',!!cutoff&&cutoff<today());
  if(['Fluxo Diário','Atualizações','Dashboard','Patrimônio','Planejamento'].includes(V)){
   let banks=target.querySelector('[data-root-bank-evidence]');if(!banks){banks=node('p','data-root-bank-evidence','root550-bankdates');badge.insertAdjacentElement('afterend',banks);}
   const statement=bank.length?'Extratos: '+bank.map(x=>x.name+' · '+date(x.date)).join(' | '):'Datas de extratos: não informadas';
   put(banks,(V==='Fluxo Diário'?'':bankText()+' · ')+statement);
  }
  if(V==='Cartões'){
   let p=A.querySelector('[data-root-card-evidence]');if(!p){p=node('p','data-root-card-evidence','root550-bankdates');badge.insertAdjacentElement('afterend',p);}put(p,cards.map(x=>x.name+' · '+date(x.date)).join(' | ')||'Data de cada fatura: não informada');
  }
 }
 function expenses(){
  if(V!=='Despesas')return;const s=window.EX135,report=s?.data;
  const root=A.querySelector('.ex135-page');if(!root||!report)return;
  const range=ex135Range(s.rangeKey||'ytd'),b=M.expense(report,range);if(!b)return;
  const head=root.querySelector('.ex135-head')||root;
  const badge=line(head,'data-root-expense-until','root550-freshness');badge.classList.toggle('root550-old',!!b.until&&b.until<b.to);put(badge,'Realizado até '+date(b.until));
  const summary=root.querySelector('.ex135-main>small');put(summary,'Média do período: '+money(b.average)+'/mês · '+money(b.total)+' ÷ '+b.months+' meses ('+date(b.from)+' a '+date(b.to)+')');
  const years=[...(report.yearly_detail||[])].reverse();
  root.querySelectorAll('.ex135-yearrow').forEach((row,i)=>{const y=M.year(years[i],b.to);if(y&&row.children[2]){put(row.children[2],money(y.average)+' · '+y.months+' meses');row.children[2].title=date(y.from)+' a '+date(y.to);}});
  root.querySelectorAll('.ex135-window').forEach((card,i)=>{const key=['3m','6m','12m'][i],count=[3,6,12][i],w=report.rolling_windows?.[key];if(w)put(card.querySelector('small'),'média '+money(M.mean(w.total,count))+'/mês · total ÷ '+count+' meses · financiamentos '+money(w.financing_total));});
  let gap=root.querySelector('[data-root-expense-gap]');
  if(b.gaps.length){if(!gap){gap=node('div','data-root-expense-gap','root550-gap');head.insertAdjacentElement('afterend',gap);}const text='Sem lançamentos recebidos: '+b.gaps.join(', ')+'. Esses meses permanecem no denominador da média.';
   if(b.gaps.length<=8)put(gap,text);else{gap.replaceChildren();const main=document.createElement('span');main.textContent=b.gaps.length+' meses sem lançamentos recebidos; últimos: '+b.gaps.slice(-2).join(' e ')+'.';const detail=document.createElement('details'),title=document.createElement('summary'),body=document.createElement('p');title.textContent='Ver meses sem lançamentos';body.textContent=text;detail.append(title,body);gap.append(main,detail);}
  }else gap?.remove();
  const monthHost=root.querySelector('.ex135-monthwrap');if(monthHost){
   monthHost.querySelectorAll('[data-root-missing-month]').forEach(n=>n.remove());
   const real=[...(report.monthly_detail||[])].reverse();monthHost.querySelectorAll('.ex135-monthrow').forEach((row,i)=>{row.dataset.rootMonth=M.day(real[i]?.month)||'';});
   for(const iso of b.missing.slice(-8)){const row=node('div','data-root-missing-month','ex135-monthrow root550-gapmonth');row.dataset.rootMonth=iso;for(const text of [M.monthLabel(Number(iso.slice(0,4))*12+Number(iso.slice(5,7))-1),'—','—','—','Sem lançamentos recebidos','—']){const cell=document.createElement('div');cell.textContent=text;row.append(cell);}monthHost.append(row);}
   [...monthHost.querySelectorAll('.ex135-monthrow')].sort((a,b)=>b.dataset.rootMonth.localeCompare(a.dataset.rootMonth)).forEach(row=>monthHost.append(row));
  }
 }
 function counts(){
  if(V!=='Atualizações')return;const counter=A.querySelector('.u130-counter>b');if(!counter)return;
  const c=M.decisions(D,groupUpdateItems,updateIsAction),existing=Number(counter.textContent.trim());
  const host=A.querySelector('.u130-head');let box=A.querySelector('[data-root-count-composition]');if(!box){box=node('div','data-root-count-composition','root550-count');host.insertAdjacentElement('afterend',box);}
  if(existing!==c.total){put(box,'A composição das pendências ainda não foi confirmada. Atualize a página.');return;}
  const pieces=[];if(c.checks)pieces.push(c.checks+' verificações para revisar');if(c.operations)pieces.push(c.operations+' '+(c.operations===1?'confirmação de lançamento ou previsão':'confirmações de lançamentos ou previsões'));if(c.cards)pieces.push(c.cards+' grupos de compras');if(c.semantic)pieces.push(c.semantic+' outros grupos a classificar');
  const first=(pieces.join(' + ')||'0 decisões')+' = '+c.total+' pendências.';
  const groups=Object.entries(c.groups).map(([k,n])=>n+' '+k.toLowerCase()).join(' + ');
  const last=c.withoutAction+' verificações sem ação pendente e '+c.information+' informações ficam fora desse total.';
  put(box,first+(groups?' Nas verificações: '+groups+'.':'')+' '+last);
  for(const n of A.querySelectorAll('.u130-classhead>span,.u132-grouphead>div>span,.u132-grouphead>span'))n.classList.add('root550-subtotal');
 }
 function wealth(){
  if(V!=='Patrimônio')return;const w=v136Wealth(),summary=w.summary||{},vehicle=w.assets?.volvo_xc40||{};
  put(A.querySelector('.v136-head>.v136-tag'),'Referência do relatório: '+date(w.as_of));
  const missing=M.number(summary.net_worth_central)===null||summary.debt_total_complete===false||String(summary.net_worth_status||'').includes('incomplete');
  if(missing){const main=A.querySelector('.v136-main');if(main){put(main.querySelector('strong'),'Indisponível');main.querySelector('strong')?.classList.add('root550-unavailable');put(main.querySelector('small'),'Patrimônio líquido incompleto: há saldo devedor sem confirmação atual.');}
   for(const n of A.querySelectorAll('.v136-mini b'))put(n,'Indisponível');const bar=A.querySelector('.v136-range');if(bar){bar.hidden=true;bar.classList.add('root550-subtotal');}
   const source=A.querySelector('.v136-grid2 .v136-source');put(source,'Faixa líquida indisponível enquanto a composição da dívida não estiver confirmada.');
  }
  if(M.number(vehicle.equity_central)===null){const panel=[...A.querySelectorAll('.v136-panel')].find(p=>p.querySelector('h3')?.textContent.startsWith('Volvo'));
   if(panel)for(const card of panel.querySelectorAll('.v136-card')){const label=card.querySelector('span')?.textContent;if(label==='Equity central'){put(card.querySelector('b'),'Indisponível');put(card.querySelector('small'),'Falta confirmar o saldo devedor atual do veículo.');}if(label==='Saldo financiado')put(card.querySelector('small'),'Saldo atual de quitação ainda não confirmado.');}
  }
 }
 function paint(){if(typeof D==='undefined'||!D)return;flow();freshness();expenses();counts();wealth();}
 if(typeof FLOWQ!=='undefined'&&FLOWQ&&!FLOWLOADING){state.latestFlow=FLOWQ;state.latestRange=String(FLOWFROM)+'|'+String(FLOWTO);state.needsFlow=false;}
 const originalRender=render;render=function(){const result=originalRender.apply(this,arguments);paint();return result;};
 const originalRpc=S.rpc.bind(S);S.rpc=async function(name,args){
  const watched=name==='lts_browser_flow_v3'||name==='lts_browser_product_v1';if(!watched)return originalRpc(name,args);
  const isFlow=name==='lts_browser_flow_v3',sequence=isFlow?++state.sequence:state.sequence;
  const range=isFlow?String(args?.p_from)+'|'+String(args?.p_to):null;
  state.pending++;if(!isFlow)state.needsFlow=true;paint();
  try{const result=await originalRpc(name,args);if(isFlow&&sequence===state.sequence){state.error=!!result.error;state.latestFlow=result.data?.flow||null;state.latestRange=range;state.needsFlow=!!result.error;}return result;}
  catch(error){if(isFlow&&sequence===state.sequence)state.error=true;throw error;}
  finally{state.pending=Math.max(0,state.pending-1);requestAnimationFrame(()=>requestAnimationFrame(paint));}
 };
 window.__LTS_ROOT_550={installed:true,version:'V550',paint};paint();
})();
