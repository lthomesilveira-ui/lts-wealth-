/* Preserve source positions; show a dated estimate instead of an empty liability. */
(function(){'use strict';const shell=document.getElementById('shell');
 function runtime(){
  if(window.__LTS_V463_DEBT)return;
  const previous=render,model=parent.LTSV463Debt;
  const money=x=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(x),date=x=>x?.split('-').reverse().join('/')||'—';
  function data(){const j=window.__LTS_V168_STATE?.wealth?.data,loan=j?.financing?.summary?.commitments?.find(x=>x.id==='volvo'),asOf=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());return{j,estimate:model.estimate(j?.wealth?.assets?.volvo_xc40,loan,asOf)};}
  function basis(x){const d=document.createElement('details');d.className='v463-debt-basis';const title=document.createElement('summary');title.textContent='Base da estimativa';d.append(title);for(const text of ['Valor financiado informado: '+money(x.initialPrincipal)+'.',x.paidCount+' de '+x.totalCount+' parcelas pagas e identificadas no banco, somando '+money(x.paidAmount)+'.','Estimativa após o pagamento de '+date(x.asOf)+', pelas parcelas fixas do contrato. O extrato atualizado confirma juros, encargos e o valor para quitação.']){const p=document.createElement('p');p.textContent=text;d.append(p);}return d;}
  function wealthReport(){
   if(V!=='Patrimônio')return;
   const state=window.__LTS_V168_STATE?.wealth,j=state?.data,root=document.querySelector('.v168-wealth');
   if(!j||!root)return;
   const toCents=v=>v==null||v===''||!Number.isFinite(Number(v))?null:Math.round(Number(v)*100);
   const value=n=>n==null?'A confirmar':money(n/100);
   const sum=arr=>arr.some(n=>n==null)?null:arr.reduce((a,b)=>a+b,0);
   const subtract=(a,b)=>a==null||b==null?null:a-b;
   const day=d=>d&&/^\d{4}-\d{2}-\d{2}$/.test(d)?date(d):'a confirmar';
   const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n;};
   const asOf=j.as_of, assets=j.wealth?.assets||{}, liq=j.wealth?.liquidity||{},fgts=j.fgts_position||{};
   const loans=Object.fromEntries((j.financing?.summary?.commitments||[]).map(c=>[c.id,c]));
   const estimate=model.estimate(assets.volvo_xc40,loans.volvo,asOf);
   const rs=window.__LTS_V411_RSU?.model, future=rs?.schedule?.filter(r=>r.availableDate>asOf);
   const award=key=>future?sum(future.map(r=>r[key])):null;
   const byType=(type,key)=>future?sum(future.filter(r=>r.type===type).map(r=>r[key])):null;
   const mortgage='cipo_396',vehicle='volvo',debtNames={cipo_396:'CIPÓ 396',volvo:'Volvo XC40',coopharma:'Coopharma',pai_mae:'Pai e Mãe'};
   const debtOf=id=>{
    const c=loans[id];if(c?.current_debt_as_of&&c.current_debt_as_of<=asOf&&toCents(c.current_documentary_debt_balance)!=null)return toCents(c.current_documentary_debt_balance);
    return id===vehicle&&estimate?toCents(estimate.balance):null;
   };
   const statement=j.morgan_statement||{},vested=toCents(statement.available_components?.vested_shares_brl);
   const organon=vested>0&&vested===toCents(j.rsu_summary?.available_total_brl)&&
    String(statement.source_label||'').includes('Organon | Vested');
   const brokerName=organon?'Organon | Vested · Morgan Stanley':'Ações e corretora disponíveis';
   const investments=parent.LTSApplications?.composition(j.current_liquidity,liq.d0,asOf);
   const holdings={cipo_396:['CIPÓ 396',toCents(assets.cipo_396?.market_central)],volvo:['Volvo XC40',toCents(assets.volvo_xc40?.market_central)],
    cash:['Contas correntes',toCents(liq.bank_cash)],d0:['Aplicações D0/D1',investments?investments.total:toCents(liq.d0)],broker:[brokerName,toCents(j.rsu_summary?.available_total_brl)],
    pensions:['Previdências',toCents(j.pensions?.total_gross_brl)],fgts:['FGTS',fgts.status==='dated_documentary_position'?toCents(fgts.balance_brl):null]};
   const gross=toCents(j.wealth_v167?.assets_central_including_pensions),debt=sum(Object.keys(debtNames).map(debtOf));
   const knownAssets=sum(Object.values(holdings).map(h=>h[1])),complete=gross!=null&&knownAssets===gross;
   const net=complete?subtract(gross,debt):null,potential=sum([net,award('net')]);
   const familyOrigin=root.querySelector('.v398-family details')?.cloneNode(true);
   const details=new Map(),register=(id,title,build)=>details.set(id,{title,build});
   const text=(box,txt)=>{if(txt)box.append(el('p',txt));};
   const link=(label,n,id,cls)=>{const b=el('button',null,'wealth-value '+(cls||''));b.type='button';b.dataset.wealthDetail=id;b.append(el('span',label),el('strong',value(n)));return b;};
   const fact=(box,label,n)=>{const row=el('div',null,'wealth-fact');row.append(el('span',label),el('b',value(n)));box.append(row);};
   const section=(box,title)=>box.append(el('h3',title));
   const assetLinks=(box,keys)=>keys.forEach(k=>{
    const row=link(...holdings[k],k);
    if(k==='d0'&&investments)row.append(el('small','CDB DI Bradesco · '+value(investments.principal)+' · a confirmar'));
    box.append(row);
   });
   const debtLinks=box=>Object.entries(debtNames).forEach(([k,label])=>box.append(link(label,debtOf(k),'debt-'+k)));
   const origin=(box,source,on)=>text(box,source+(on?' · '+day(on):''));
   const dueReview=k=>{const dt=j.asset_valuation_sources?.[k]?.date;return dt&&Date.parse(asOf+'T12:00:00Z')-Date.parse(dt+'T12:00:00Z')>=90*86400000;};
   function assetDetail(box,id){
    const key=id===vehicle?'volvo_xc40':id,v=j.asset_valuation_sources?.[key],price=holdings[id][1];
    fact(box,'Valor estimado do bem',price);box.append(link('Saldo devedor',debtOf(id),'debt-'+id));fact(box,'Sua participação estimada',subtract(price,debtOf(id)));
    section(box,'Avaliação');origin(box,v?'Estimativa de mercado por comparáveis':'Data da avaliação a confirmar',v?.date);
    if(id===mortgage&&dueReview(key))text(box,'Revisão da avaliação indicada. Referência de revisão: 90 dias.');
    text(box,v?.basis||assets[key]?.valuation_basis);
   }
   register(mortgage,holdings[mortgage][0],box=>assetDetail(box,mortgage));register(vehicle,holdings[vehicle][0],box=>assetDetail(box,vehicle));
   register('cash','Contas correntes',box=>{
    fact(box,'Total em conta',holdings.cash[1]);
    for(const b of j.current_liquidity?.bank_positions||[]){fact(box,b.institution,toCents(b.balance));text(box,window.bankPositionLabel505?.(b.as_of));}
    text(box,'Fonte: saldos informados pelos bancos via Open Finance.');
   });
   register('d0','Aplicações D0/D1',box=>{
    if(!investments){fact(box,'Aplicações resgatáveis',holdings.d0[1]);origin(box,'Posição de investimentos do Open Finance',asOf);return;}
    fact(box,'Total em aplicações',investments.total);
    section(box,'Cofrinho Itaú');fact(box,'Disponível para resgate',investments.liquid);
    origin(box,'Open Finance',j.current_liquidity?.position_dates?.d0||asOf);
    section(box,'CDB DI Bradesco');fact(box,'Principal informado',investments.principal);
    text(box,'Aplicação de '+investments.applied+' · Open Finance de '+investments.source+'. '+investments.note);
   });
   register('broker',brokerName,box=>{
    fact(box,'Incluído nos ativos atuais',holdings.broker[1]);origin(box,'Posição Morgan Stanley',j.rsu_summary?.as_of);
    if(organon){
     if(/restrição de negociação/i.test(statement.source_label))text(box,'Havia restrição de negociação na data da posição. O valor está na corretora, fora do saldo bancário.');
     fact(box,'Indisponível · fora dos ativos atuais',toCents(statement.unavailable_gross_brl));
     fact(box,'Total da posição na corretora',toCents(statement.gross_total_brl));
     text(box,'O painel da corretora já inclui a parcela indisponível. A agenda de RSUs é uma projeção separada.');
    }
   });
   register('fgts','FGTS',box=>{fact(box,'Saldo restrito atual',holdings.fgts[1]);origin(box,fgts.source_label||'Extrato do FGTS',fgts.balance_as_of);if(fgts.withdrawal?.confirmed){fact(box,'Saque já recebido',toCents(fgts.withdrawal.amount_brl));text(box,'Recebido em '+day(fgts.withdrawal.date)+'.');}});
   register('pensions','Previdências',box=>{fact(box,'Saldo bruto restrito',holdings.pensions[1]);(j.pensions?.positions||[]).forEach(p=>box.append(link(p.name,toCents(p.gross_balance_brl),'pension-'+p.id)));});
   for(const p of j.pensions?.positions||[])register('pension-'+p.id,p.name,box=>{
    fact(box,'Saldo bruto',toCents(p.gross_balance_brl));if(p.participant_balance_brl!=null)fact(box,'Participante',toCents(p.participant_balance_brl));if(p.sponsor_balance_brl!=null)fact(box,'Patrocinadora',toCents(p.sponsor_balance_brl));
    origin(box,p.source_label||'Extrato da previdência',p.as_of);text(box,p.availability_note);text(box,p.tax_regime);
   });
   for(const [id,label] of Object.entries(debtNames))register('debt-'+id,'Dívida · '+label,box=>{
    const c=loans[id]||{},last=j.documented_debt_payments?.[id];
    const estimated=id===vehicle&&estimate;
    fact(box,estimated?'Saldo devedor estimado':'Saldo devedor na posição',debtOf(id));
    if(id==='pai_mae'){
     const f=c.indexation||{};fact(box,'Principal',toCents(f.original_principal_brl));fact(box,'Correção acumulada pela poupança',toCents(f.accrued_savings_brl));
     if(f.confirmed_repayments_brl)fact(box,'Amortizações confirmadas',toCents(f.confirmed_repayments_brl));
     origin(box,f.source_label||'Contrato familiar',f.as_of);text(box,'Correção até '+day(f.corrected_through)+'. '+(c.contractual_due_date?'Vencimento em '+day(c.contractual_due_date)+'.':'Sem vencimento contratual definido.'));if(familyOrigin)box.append(familyOrigin.cloneNode(true));return;
    }
    origin(box,estimated?'Estimativa pelas parcelas fixas do contrato':c.documentary_source_label||'Fonte do saldo a confirmar',estimated?estimate.asOf:c.current_debt_as_of);
    if(estimated&&estimate.overdueCount){text(box,'Aguardando baixa desde '+day(estimate.firstOverdue)+'. '+(estimate.overdueCount===1?'Uma parcela vencida permanece no saldo estimado.':estimate.overdueCount+' parcelas vencidas permanecem no saldo estimado.'));}
    if(estimated){fact(box,'Principal contratado',toCents(estimate.initialPrincipal));text(box,'Saldo calculado pelas prestações restantes à taxa implícita do contrato. A quitação depende de extrato atualizado.');}
    if(c.confirmed_paid_installments!=null||c.remaining_events!=null){
     text(box,[c.confirmed_paid_installments!=null?c.confirmed_paid_installments+' parcelas pagas confirmadas':null,c.remaining_events!=null?c.remaining_events+' parcelas previstas a vencer':null].filter(Boolean).join(' · ')+'.');
    }
    if(id===vehicle&&Array.isArray(c.realized_rows)){
     section(box,'Parcelas efetivadas');for(const p of [...c.realized_rows].sort((a,b)=>a.installment_number-b.installment_number))fact(box,'Parcela '+p.installment_number+' · '+day(p.paid_date),toCents(p.paid_amount));
     const lastPaid=[...c.realized_rows].sort((a,b)=>String(b.paid_date).localeCompare(a.paid_date))[0];if(lastPaid)text(box,'Última baixa em '+day(lastPaid.paid_date)+' · extrato Bradesco.');
    }else if(last){fact(box,'Última baixa · '+day(last.date),toCents(last.amount));text(box,last.source);}
    if(c.contract_ref)text(box,'Contrato '+c.contract_ref+'.');
    if(id===mortgage||id===vehicle)box.append(link('Sua participação no bem',subtract(holdings[id][1],debtOf(id)),id));
   });
   register('assets','Ativos atuais brutos',box=>{
    fact(box,'Total dos ativos atuais',gross);section(box,organon||investments?'Contas, aplicações e corretora':'Disponível em conta ou para resgate');assetLinks(box,['cash','d0','broker']);
    section(box,'Recursos restritos');assetLinks(box,['fgts','pensions']);section(box,'Bens');assetLinks(box,[mortgage,vehicle]);
    if(!complete)text(box,'Há componentes sem posição ou com valor a conferir.');
   });
   register('debts','Total das dívidas',box=>{fact(box,'Total das dívidas',debt);debtLinks(box);});
   register('net','Patrimônio líquido atual',box=>{box.append(link('Ativos atuais brutos',gross,'assets'),link('Menos dívidas',debt,'debts'));fact(box,'Patrimônio líquido atual',net);if(estimate)text(box,'O saldo do XC40 é estimado.');});
   register('future','RSUs futuras',box=>{
    fact(box,'Bruto estimado',award('gross'));
    if(rs?.split){
     fact(box,'Reserva estimada nas RSUs · 15%',byType('RSU','reserve'));
     fact(box,'Desconto estimado nas Cash RSUs · 30%',byType('Cash RSU','reserve'));
    }else{
     const taxRate=award('gross')>0?Math.round(100*award('reserve')/award('gross')):null;
     fact(box,'Reserva estimada para impostos'+(taxRate!=null?' ('+taxRate+'%)':''),award('reserve'));
    }
    fact(box,'Líquido estimado',award('net'));
    if(!future){text(box,'Agenda de RSUs a conferir.');return;}
    text(box,'A reserva fiscal é uma premissa de planejamento. O valor final depende do preço, do câmbio e da tributação na liquidação.');
    text(box,'O recebimento depende das condições de cada concessão até a aquisição do direito. As datas de disponibilidade são previstas; eventual antecipação depende de confirmação.');
    if(rs.split)text(box,'As Cash RSUs já estão líquidas na previsão de folha. O crédito bancário depende de confirmação.');
    for(const row of future){
     const payroll=rs.split&&row.type==='Cash RSU';
     section(box,row.type+' · direito em '+day(row.eligibilityDate));
     fact(box,(payroll?'Líquido previsto em folha · agenda de ':'Líquido previsto para ')+day(row.availableDate),row.net);
     fact(box,'Bruto',row.gross);
     fact(box,rs.split?(payroll?'Desconto estimado · 30%':'Reserva estimada · 15%'):'Reserva fiscal estimada',row.reserve);
    }
   });
   register('potential','Patrimônio líquido potencial',box=>{box.append(link('Patrimônio líquido atual',net,'net'),link('Mais RSUs futuras líquidas',award('net'),'future'));fact(box,'Patrimônio líquido potencial',potential);});
   function openDetail(id,trigger){
    if(!details.has(id))return;
    let dlg=document.getElementById('wealth-value-detail');if(!dlg){dlg=el('dialog',null,'wealth-dialog');dlg.id='wealth-value-detail';dlg.setAttribute('aria-labelledby','wealth-dialog-heading');document.body.append(dlg);dlg.addEventListener('close',()=>dlg.remove());}
    const item=details.get(id),header=el('header'),heading=el('h2',item.title),close=el('button','Fechar','v168-btn');heading.id='wealth-dialog-heading';close.type='button';close.onclick=()=>{dlg.close();if(trigger?.isConnected)trigger.focus();};
    header.append(heading,close);const body=el('div',null,'wealth-detail-body');item.build(body);dlg.replaceChildren(header,body);dlg.onclick=e=>{const b=e.target.closest('[data-wealth-detail]');if(b)openDetail(b.dataset.wealthDetail,trigger);};if(!dlg.open)dlg.showModal();dlg.scrollTop=0;close.focus();
   }
   root.openWealthDetail=openDetail;
   if(!root.hasAttribute('data-wealth-links')){
    root.setAttribute('data-wealth-links','');root.addEventListener('click',e=>{const b=e.target.closest('[data-wealth-detail]');if(b&&root.contains(b)){e.preventDefault();root.openWealthDetail(b.dataset.wealthDetail,b);}});
   }
   if(state.tab==='overview'){
    const totals=root.querySelector('.v365-wealth-totals');if(!totals)return;
    const oldFuture=root.querySelector('[data-v411-projection]')||[...root.querySelectorAll('article')].find(n=>n.querySelector('h2')?.textContent==='Valores a receber no futuro');
    const group=el('div',null,'wealth-summary');group.append(link('Patrimônio líquido atual',net,'net','main-value'),link('Ativos atuais brutos',gross,'assets'),link('Patrimônio líquido potencial',potential,'potential'));
    totals.replaceWith(group);const cols=root.querySelector('.v365-columns');if(!cols)return;
    const a=el('article',null,'v168-card'),b=el('article',null,'v168-card');a.append(el('h2','Ativos atuais'));assetLinks(a,[mortgage,vehicle,'cash','d0','broker','pensions','fgts']);
    if(dueReview(mortgage))a.querySelector('button')?.append(el('small','Revisar avaliação'));
    b.append(el('h2','Dívidas'),link('Total das dívidas',debt,'debts'));debtLinks(b);
    if(estimate)b.querySelector('[data-wealth-detail="debt-volvo"]')?.append(el('small','Estimado em '+day(estimate.asOf)+(estimate.overdueCount?' · baixa pendente':'')));
    cols.replaceChildren(a,b);root.querySelector('.v398-family')?.remove();b.querySelector('[data-wealth-detail="debt-pai_mae"]').setAttribute('data-v398-family','');
    const f=el('article',null,'v168-card wealth-future');f.append(el('h2','Ativos futuros · RSUs'),link('Bruto estimado',award('gross'),'future'),link(rs?.split?'Reservas e descontos estimados':'Reserva para impostos',award('reserve'),'future'));
    if(rs?.split)f.append(link('RSUs na corretora · 85% líquidos',byType('RSU','net'),'future'),link('Cash RSUs previstas em folha · 70% líquidos',byType('Cash RSU','net'),'future'));
    f.append(link('Líquido estimado',award('net'),'future'));
    if(!rs)text(f,window.__LTS_V411_RSU?.status==='error'?'Agenda indisponível. Consulte a aba RSUs e awards.':'Aguardando a agenda de concessões.');
    if(oldFuture)oldFuture.replaceWith(f);else cols.after(f);
    const w=root.querySelector('.v365-material');if(w&&complete&&debt!=null)w.remove();else if(!complete||debt==null){const n=w||el('p',null,'v365-material');n.textContent='Há posições a confirmar no detalhe dos ativos e dívidas.';if(!w)group.after(n);}
   }else{
    const family=root.querySelector('[data-v309-contract="pai_mae"]');if(family){family.replaceChildren(el('h3','Pai e Mãe'),link('Saldo corrigido pela poupança',debtOf('pai_mae'),'debt-pai_mae'),el('small','Sem vencimento contratual definido'));}
    root.querySelectorAll('.v463-debt-basis').forEach(e=>e.remove());
    for(const p of root.querySelectorAll('.v408-cipo-source .v408-material')){
     const disclosure=p.parentElement.querySelector('details');if(!disclosure||p.querySelector('button'))continue;
     const pieces=p.textContent.split(/(R\$[\s\u00a0]*[\d.]+,\d{2})/);p.replaceChildren();
     for(const piece of pieces){if(!/^R\$/.test(piece)){p.append(document.createTextNode(piece));continue;}
      const b=el('button',piece,'wealth-inline');b.type='button';b.onclick=()=>{disclosure.open=true;disclosure.querySelector('summary')?.focus();};p.append(b);}
    }
    let num=0;
    for(const v of root.querySelectorAll('strong,b,dd,td,.v168-asof,.v168-kpi small')){
     if(!/R\$/.test(v.textContent)||v.closest('button,a,summary,[data-wealth-detail]')||v.querySelector('button,a,b,strong,dd,td'))continue;
     const card=v.closest('article,section,.v168-kpi,.v168-pension,.v168-asset')||v.parentElement;
     const heading=card.querySelector('h2,h3')?.textContent||'',debtKey=v.closest('[data-v309-contract]')?.dataset.v309Contract;
     const pension=j.pensions?.positions?.find(x=>x.name===heading);
     let id=debtKey?'debt-'+debtKey:pension?'pension-'+pension.id:/CIPÓ/i.test(heading)?mortgage:/Volvo XC40/i.test(heading)?vehicle:null;
     if(!id&&state.tab==='pensions')id='pensions';
     if(!id){
      id='field-'+(++num);
      const item=v.closest('tr,.v168-fact,.v411-pair,.v365-pair,dl')||v.parentElement;
      const field=item.querySelector('th,dt,span')?.textContent||heading||'Posição';
      const raw=v.textContent;
      register(id,field,box=>{
       text(box,raw);
       const context=(item.closest('table')||card).cloneNode(true);
       context.querySelectorAll('button,a').forEach(b=>b.replaceWith(document.createTextNode(b.textContent)));
       context.querySelectorAll('details').forEach(b=>b.open=true);
       context.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));context.removeAttribute('id');box.append(context);
       if(state.tab==='rsu')text(box,'Referência da corretora: '+day(j.rsu_summary?.as_of)+'. A agenda identifica as datas futuras de cada concessão.');
      });
     }
     const btn=el('button',v.textContent,'wealth-inline');btn.type='button';btn.dataset.wealthDetail=id;v.replaceChildren(btn);
    }
   }
  }

  function paint(){
   const {j,estimate:x}=data();if(!x)return;
   if(V==='Patrimônio'){
    const row=document.querySelector('[data-v386-debt="volvo"]');
    if(row){row.querySelector('b').textContent=money(x.balance);const note=row.querySelector('small');if(note)note.textContent='Estimado após a parcela de '+date(x.asOf);row.querySelector('.v463-debt-basis')?.remove();row.append(basis(x));}
    const assessment=window.__LTS_V407_WEALTH?.assess(j),totals=document.querySelector('.v365-wealth-totals');
    if(totals&&assessment?.available&&assessment.missing?.length===1&&assessment.missing[0]==='volvo'){
     const cards=totals.querySelectorAll(':scope>article'),debt=cards[1],net=cards[2];
     if(debt){debt.querySelector('span').textContent='Dívidas';debt.querySelector('strong').textContent=money(assessment.known+x.balance);debt.querySelector('small').textContent='Inclui a estimativa do financiamento da Volvo';}
     if(net){net.querySelector('span').textContent='Patrimônio líquido estimado';net.querySelector('strong').textContent=money(assessment.gross-assessment.known-x.balance);net.querySelector('small').textContent='Ativos menos dívidas, incluindo a estimativa da Volvo';net.querySelectorAll('details').forEach(e=>e.remove());net.append(basis(x));}
     const warning=document.querySelector('.v365-material');if(warning&&/Volvo/.test(warning.textContent)){const action=warning.querySelector('button');warning.replaceChildren(document.createTextNode('Saldo da Volvo estimado. Você pode atualizar o extrato em Ações. '));if(action)warning.append(action);}
    }
    const vehicle=[...document.querySelectorAll('.v168-asset')].find(a=>a.querySelector('h3')?.textContent==='Volvo XC40');
    if(vehicle){const market=Number(j.wealth.assets.volvo_xc40.market_central);if(Number.isFinite(market))vehicle.querySelector('strong').textContent=money(market-x.balance);const fact=[...vehicle.querySelectorAll('.v168-fact')].find(a=>/Financiamento na contratação|Saldo para quitação/.test(a.querySelector('span')?.textContent||''));if(fact){fact.querySelector('span').textContent='Saldo devedor estimado';fact.querySelector('b').textContent=money(x.balance);}vehicle.querySelectorAll('.v463-debt-basis').forEach(a=>a.remove());vehicle.append(basis(x));}
   }
   if(V==='Atualizações'){
    const task=document.getElementById('v365WealthTasks');if(task){const h=task.querySelector('h2'),p=task.querySelector('p'),button=task.querySelector('button');h.textContent='Atualizar extrato do financiamento da Volvo';p.textContent='Usamos a base anterior e '+x.paidCount+' parcelas pagas para estimar o saldo. Envie uma posição recente quando estiver disponível.';if(button){button.textContent='Enviar extrato atualizado';button.onclick=()=>window.__LTS_V168_COMPLETE_REVIEW.openVolvoStatement();}}
   }
  }
  render=function(){const result=previous.apply(this,arguments);paint();wealthReport();return result;};window.__LTS_V463_DEBT={installed:true,paint};paint();wealthReport();
 }
 function install(){try{const w=shell?.contentWindow,d=shell?.contentDocument;if(!w?.__LTS_V407_WEALTH||!window.LTSV463Debt)return false;if(!w.__LTS_V463_DEBT){const s=d.createElement('script');s.textContent='('+runtime.toString()+')();';d.head.append(s);}return !!w.__LTS_V463_DEBT;}catch{return false;}}
 let tries=0;function start(){if(!install()&&++tries<400)setTimeout(start,100);}shell?.addEventListener('load',()=>{tries=0;start();});start();window.LTSV339Boot?.watch('lts-v463-debt-ui.js',install);
})();
