/* Display the opening returned by the observed ledger, including a sliced range. */
(function(){
 'use strict';
 const shell=document.getElementById('shell');
 function runtime(){
  if(window.__LTS_V228_FLOW)return;
  const previous=flowVals,previousTitle=flowSemanticTitle,previousMeta=flowSemanticMeta,previousRender=render;
  flowVals=function(x,prev){
   const value=previous(x,prev);
   // Historical source positions own their opening and per-account cash columns.
   // Earlier presentation layers may have retained only a subset of the events.
   if(x?.historical){
    const p=x[ACC],consolidated=ACC==='Consolidado',c=x.fix86_columns||{};
    const documented=(p?.workbook_cash_reconciled===true||p?.documentary_reconstruction===true)
     &&(consolidated?x.v170_cash_arithmetic?.balanced===true:!!(p.workbook_evidence_ref||p.documentary_anchor_ref));
    if(documented){
     value.prev=consolidated?(c.saldo_anterior_operacional??c.saldo_anterior??null):(p.opening_balance??null);
     const amounts=consolidated?window.parent.LTSV268ReadTools.historicalConsolidatedCash(x,dayEvents(x.date)):null;
     value.en=consolidated?amounts.entries:(p.cash_entries??null);
     value.ex=consolidated?amounts.exits:(p.cash_exits??null);
     value.fin=consolidated?(c.saldo_final_operacional??p.bank_balance??null):(p.balance??null);
     value.basis=p.balance_basis;
    }else if(p?.balance_basis==='relative_tracked_bank_ledger'||x.relative_balance_display===true){
     value.prev=null;value.fin=null;
    }
   }
   if(ACC==='Consolidado'&&x.Itaú?.balance_basis==='observed_bank_position_and_recent_movements'){
    value.prev=x.fix86_columns.saldo_anterior_operacional;
   }else if(x[ACC]?.balance_basis==='observed_bank_position_and_recent_movements'){
    value.prev=x[ACC].opening_balance??(Number(x[ACC].balance)-Number(x[ACC].net));
   }
   const incomplete=ACC==='Consolidado'?x.movements_complete===false:x[ACC]?.movements_complete===false;
   if(incomplete){
    const known=window.parent.LTSV268ReadTools.identifiedCash(x,ACC,dayEvents(x.date));
    value.prev=ACC==='Consolidado'?x.fix86_columns.saldo_anterior:x[ACC].opening_balance;
    value.en=known?.entries??null;value.ex=known?.exits??null;
   }
   if(x?.projection_complete===false&&(ACC==='C6'||ACC==='Consolidado')){
    if(x[ACC]?.projection_complete===false){value.prev=null;value.fin=null;value.ex=null;value.basis='incomplete_card_cycle';}
    if(ACC==='Consolidado')for(const key of ['liq_d30','d30'])if(key in value)value[key]=null;
   }
   return value;
  };
  flowSemanticTitle=function(e){if(e.asset_movement&&/resgate cofrinh/i.test(e.description||''))return 'Resgate Cofrinho';if(e.internal_transfer&&e.account==='C6'&&/^RETORNO CONTA GLOBAL$/i.test(e.description||''))return 'Retorno da Conta Global';if(e.internal_transfer&&/^Transferência entre contas/.test(e.description||''))return e.description;return previousTitle(e)};
  flowSemanticMeta=function(e){
   if(ACC==='Consolidado'&&e.internal_transfer&&(e.own_transfer_counterparty_id||e.source==='internal_transfer'))return 'Entre contas do consolidado';
   return e.internal_transfer?'':previousMeta(e);
  };
  function offerBankObservation(detail,day,bank){
   const row=day[bank];
   if(row?.balance_basis!=='observed_bank_position_and_recent_movements'||row.balance_certified!==false||
      !Number.isFinite(Number(row.balance))||row.balance==null||!(Math.abs(Number(row.reconciliation_gap))>=.005))return;
   let section=detail.querySelector('[data-history-bank="'+bank+'"]');
   if(section)return;
   section=document.createElement('details');section.dataset.historyBank=bank;
   const summary=document.createElement('summary'),body=document.createElement('p');
   summary.textContent='Saldo informado pelo '+bank;body.setAttribute('role','status');
   section.append(summary,body);detail.appendChild(section);
   section.ontoggle=async()=>{
    if(!section.open||section.dataset.loading==='yes'||section.dataset.ready==='yes')return;
    section.dataset.loading='yes';body.textContent='Consultando…';
    try{
     const {data,error}=await S.rpc('lts_browser_flow_bank_observation_v495',{p_date:day.date,p_bank:bank});
     if(error)throw error;
     if(!data){body.textContent='Sem posição bancária identificada para este dia.';return;}
     if(data.date!==day.date||data.bank!==bank||data.balance==null||!Number.isFinite(Number(data.balance))||
        !Number.isFinite(Date.parse(data.source_at)))throw Error('Invalid observation');
     const stamp=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(data.source_at));
     const difference=(Math.round(Number(data.balance)*100)-Math.round(Number(row.balance)*100))/100;
     body.textContent='Informado em '+stamp+' · '+brl(data.balance)+'. Os lançamentos indicam '+brl(row.balance)+'. A diferença é '+brl(difference)+'.';
     if(data.automatically_invested!=null&&Number(data.automatically_invested)===Number(data.balance))body.textContent+=' O banco informa que esse saldo está aplicado automaticamente.';
     section.dataset.ready='yes';
    }catch{body.textContent='Não foi possível consultar. Feche e abra este detalhe para tentar de novo.';}
    finally{delete section.dataset.loading;}
   };
  }
  function after(){
   const localToday=typeof today==="function"?today():null;
   if(V==='Fluxo Diário'&&typeof FLOWQ!=='undefined'&&FLOWQ?.observed_bank_movements){const label=document.getElementById('ltsBankEvidence');if(label)label.textContent='';}
   if(V==='Fluxo Diário'&&typeof mergedFlowDays==='function')for(const day of mergedFlowDays()){
    const row=document.getElementById('d-'+day.date);if(!row)continue;
    const incomplete=ACC==='Consolidado'?day.movements_complete===false:day[ACC]?.movements_complete===false;
    if(incomplete){
     const known=window.parent.LTSV268ReadTools.identifiedCash(day,ACC,dayEvents(day.date));
     for(const [index,value] of [[2,known?.entries],[3,known?.exits]]){
      const cell=row.children[index];if(!cell)continue;
      cell.textContent=value==null?'—':brl(value);
      cell.title=value==null?'Movimentos deste dia aguardam conferência em Atualizações.':'Total dos movimentos identificados, incluindo as previsões do dia.';
      if(value!=null){
       const label=document.createElement('small');label.className='v507-known';
       label.textContent='Identificadas';cell.appendChild(label);
      }
     }
    }
    const bank=ACC==='Consolidado'?day.Itaú:day[ACC];
    if(localToday&&day.date===localToday){
     const ending=row.children[4];
     if(ending){
      ending.title='Saldo do dia, considerando os movimentos e as previsões desta linha.';
      ending.querySelector('.v274-ending-label')?.remove();
     }
     if(row.children[1])row.children[1].title='Saldo anterior usado no fluxo; não é a posição bancária recebida agora.';
    }else if(bank?.balance_basis==='observed_bank_position_and_recent_movements'){
     for(const index of [1,4])if(row.children[index])row.children[index].title='Saldo reconstituído com os movimentos recebidos do banco.';
    }
   }
   const evidence=document.getElementById('ltsBankEvidence')||document.querySelector('.flowbar');
   let position=document.getElementById('v274ReceivedPosition');
   if(V==='Fluxo Diário'&&evidence){
    if(!position){position=document.createElement('div');position.id='v274ReceivedPosition';position.hidden=true;evidence.insertAdjacentElement('afterend',position);}
    const cash=window.__LTS_V178_STATE?.cash;
    const valid=!!cash&&window.__LTS_V178_REVIEW?.cashComplete?.(cash)===true;
    const value=valid?(ACC==='Consolidado'?cash.data.cash:cash.data.day?.[ACC]?.balance):null;
    const numeric=typeof value==='number'||(typeof value==='string'&&/^-?\d+(?:\.\d+)?$/.test(value.trim()));
    const amount=numeric&&Number.isFinite(Number(value))?Number(value):null;
    const account=ACC==='Consolidado'?'todas as contas':ACC;
    const pending=cash?.status==='idle'||cash?.status==='loading';
    position.textContent=amount===null?(pending?'Consultando o saldo informado ('+account+')…':'Saldo informado ('+account+'): indisponível.'):
     'Saldo informado pelo banco ('+account+'): '+new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(amount)+'. O fluxo também considera previsões. Confira os lançamentos do dia para comparar os valores.';
   }else position?.remove();
   if(V==='Fluxo Diário')for(const detail of document.querySelectorAll('.fx87-row[id^="d-"] + .fx89-details')){
    const row=detail.previousElementSibling;
    const date=row.id.slice(2), day=typeof FLOWQ!=='undefined'&&FLOWQ?.historical?.days?.find(item=>item.date===date);
    if(day?.historical)for(const bank of (ACC==='Consolidado'?['Itaú','Bradesco','C6']:[ACC]))offerBankObservation(detail,day,bank);
    const events=dayEvents(row.id.slice(2));detail.querySelectorAll('.fx89-detail-row').forEach((entry,i)=>{const e=events[i];if(e?.internal_transfer){const label=entry.querySelector('.fx89-detail-desc>span');if(label)label.textContent=(e.account||'Conta')+' · '+(e.asset_movement?'Resgate':'Transferência')}});
   }
   if(V!=='Atualizações')return;
   const gaps=typeof FLOWQ!=='undefined'?FLOWQ?.observed_bank_movements?.documentary_gaps:null;
   const rows=Object.entries(gaps||{}).filter(([,v])=>Math.abs(Number(v))>.005);
   const host=document.querySelector('.v168-openfinance');if(!rows.length){document.querySelector('.v228-bank-review')?.remove();return;}if(!host)return;
   let box=document.querySelector('.v228-bank-review');
   if(!box){box=document.createElement('div');box.className='v228-bank-review v168-note';host.insertAdjacentElement('afterend',box);}
   box.textContent='Conferência de posições anteriores: '+rows.map(([bank,value])=>bank+' · '+new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(value)).join('; ')+'. Os saldos atuais vêm dos bancos. Falta o movimento que explique a mudança de posição; o ajuste sem comprovante foi retirado.';
  }
  render=function(){const result=previousRender.apply(this,arguments);after();return result;};
  window.__LTS_V228_FLOW={installed:true,completeness_contract:269};after();
 }
 function install(){try{const w=shell?.contentWindow,d=shell?.contentDocument;if(!w?.__LTS_V227_LAYOUT)return false;if(!w.__LTS_V228_FLOW){const s=d.createElement('script');s.textContent='('+runtime.toString()+')();';d.head.appendChild(s);}return !!w.__LTS_V228_FLOW;}catch{return false;}}
 let tries=0;function start(){if(!install()&&++tries<400)setTimeout(start,100);}shell?.addEventListener('load',()=>{tries=0;start();});start();
 window.LTSV339Boot?.watch('lts-v228-bank-flow.js',install);
})();

