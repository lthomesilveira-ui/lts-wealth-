/* Keep unverified projections behind the boundary. Current-account balances
   have their own authenticated reader and remain available during reconciliation. */
(function(root){
 'use strict';
 let notice, panel, style, home, bankList, balance, status, refresh, previous, scheduled=false;
 function createPanels(container){
  style=document.createElement('style');
  style.textContent='[data-v269-blocked="true"]{display:none!important}[data-v269-cards-only="true"] .v168-expenses>*:not(.v168-pagehead):not(.v168-tabs):not(.v226-upcoming){display:none!important}#v269-incomplete-panel,#ltsPartialHome{box-sizing:border-box;width:min(94%,900px);margin:14px auto 96px;padding:18px;background:white;color:#17304d;border:1px solid #d9e2eb;border-radius:14px}#v269-incomplete-panel[hidden],#ltsPartialHome[hidden]{display:none!important}#ltsPartialHome h1{font-size:1.25rem;margin:0 0 12px}#ltsPartialHome h2{font-size:.95rem;margin:0}#ltsPartialHome .cash-total{font-size:1.65rem}#ltsPartialHome dl{margin:.65rem 0}#ltsPartialHome dl div{display:flex;justify-content:space-between;gap:12px;padding:.45rem 0;border-bottom:1px solid #e2e8ee}#ltsPartialHome dd{margin:0;text-align:right;font-variant-numeric:tabular-nums}#ltsPartialHome small{display:block;color:#516478}#ltsPartialHome button,#v269-incomplete-panel button{min-height:44px}';
  document.head.appendChild(style);
  panel=document.createElement('section');panel.id='v269-incomplete-panel';panel.hidden=true;
  panel.innerHTML='<strong>Projeção em conferência</strong><p>A fatura do C6 tem lançamentos com vencimento a confirmar.</p><button type="button" class="btn">Ver faturas</button>';
  panel.querySelector('button').onclick=()=>root.__LTS_V269_OPEN_CARDS?.();
  home=document.createElement('section');home.id='ltsPartialHome';home.hidden=true;
  home.innerHTML='<h1>Dashboard</h1><h2>Contas correntes</h2><strong class="cash-total"></strong><dl></dl><p role="status"></p><button type="button" class="btn">Atualizar saldos</button><p>Consulte as faturas para conferir os vencimentos pendentes.</p><button type="button" class="chip">Ver faturas</button>';
  bankList=home.querySelector('dl');balance=home.querySelector('.cash-total');status=home.querySelector('[role=status]');refresh=home.querySelector('.btn');
  refresh.onclick=async()=>{refresh.disabled=true;try{await root.__LTS_PARTIAL_HOME?.refresh();}finally{refresh.disabled=false;schedule();}};
  home.querySelector('.chip').onclick=()=>root.__LTS_V269_OPEN_CARDS?.();
  notice=document.createElement('p');
  notice.className='v516-report-note';notice.hidden=true;notice.setAttribute('role','status');
  style.textContent += '.v516-report-note{margin:8px auto;padding:8px 12px;max-width:900px;color:#674811;background:#fff6de;border-radius:8px;font-size:.86rem}.v516-report-note[hidden]{display:none!important}[data-v516-month-only="true"] .v168-dashboard>:not(#v337Overview):not(.v168-head){display:none!important}';
  container.before(notice);container.after(home,panel);
 }
 function showBalances(positions){
  const signature=JSON.stringify(positions);
  if(signature===previous)return;
  previous=signature;bankList.replaceChildren();balance.textContent=positions?.total||'';
  status.hidden=!!positions;status.textContent=positions?'':'Aguardando a posição dos bancos.';
  for(const row of positions?.rows||[]){
   const line=document.createElement('div'),name=document.createElement('dt'),amount=document.createElement('dd'),date=document.createElement('small');
   name.textContent=row.name;amount.textContent=row.amount;date.textContent=row.date;
   amount.append(date);line.append(name,amount);bankList.append(line);
  }
 }
 function check(){
  scheduled=false;
  const state=root.__LTS_V269_COMPLETENESS?.(),view=root.__LTS_V269_VIEW?.(),a=view?.container;
  if(!a)return;
  if(!panel)createPanels(a);
  const nav=document.getElementById('nav'),signedIn=!!nav&&!nav.classList.contains('hidden');
  let safe=true,cardsOnly=false,monthOnly=false,qualification='';
  const partial=data=>data?.source_complete===false && typeof data.source_revision==='string' && data.source_revision===state?.revision;
  if(state?.incomplete&&signedIn){
   safe=false;
   if(view.view==='Dashboard')safe=root.__LTS_V178_REVIEW?.completeness_contract===269&&root.__LTS_V178_STATE?.forecast?.data?.complete===false&&!!a.querySelector('.v337-bank.total');
   if(view.view==='Dashboard'&&!safe){
    const month=root.__LTS_V337_MONTH?.state;
    monthOnly=month?.status==='ready'&&month.data?.sourceIncomplete===true&&month.data.sourceRevision===state.revision&&!!a.querySelector('#v337Overview .v393-tabs, #v337Overview .v337-bank.total');
    safe=monthOnly;
   }
   if(view.view==='Patrimônio'){
    safe=partial(root.__LTS_V168_STATE?.wealth?.data)&&!!a.querySelector('.v168-wealth');
    if(safe)qualification='Patrimônio parcial · fatura do C6 em conferência.';
   }
   if(view.view==='Despesas'&&view.expenseTab!=='cards'){
    const reports=root.__LTS_V175_STATE;
    const report=view.expenseTab==='monthly'?reports?.monthly:reports?.expense;
    safe=partial(report?.data)&&!report?.error&&!!a.querySelector('.v168-expenses');
    if(safe)qualification='Despesas parciais · compras do C6 aguardam confirmação da fatura.';
   }
   if(view.view==='Atualizações')safe=!!a.querySelector('.v168-updates');
   if(view.view==='Fluxo Diário')safe=root.__LTS_V228_FLOW?.completeness_contract===269&&view.flowIncomplete===true;
   if(view.view==='Despesas'&&view.expenseTab==='cards'){
    safe=root.__LTS_V226?.completeness_contract===269&&root.__LTS_V226?.cycles?.complete===false&&!!a.querySelector('.v226-upcoming');cardsOnly=safe;
   }
  }
  const blocked=!!(state?.incomplete&&signedIn&&!safe);
  const partialHome=blocked&&view.view==='Dashboard';
  if(a.dataset.v269Blocked!==String(blocked))a.dataset.v269Blocked=String(blocked);
  if(a.dataset.v269CardsOnly!==String(cardsOnly))a.dataset.v269CardsOnly=String(cardsOnly);
  if(a.dataset.v516MonthOnly!==String(monthOnly))a.dataset.v516MonthOnly=String(monthOnly);
  if(notice.textContent!==qualification)notice.textContent=qualification;
  notice.hidden=!qualification;
  a.inert=blocked;panel.hidden=!blocked||partialHome;home.hidden=!partialHome;
  if(partialHome)showBalances(root.__LTS_PARTIAL_HOME?.positions()||null);
  else if(previous!==undefined){bankList.replaceChildren();balance.textContent='';previous=undefined;}
  root.LTSBankProjection?.sync();
  if(blocked)document.querySelectorAll('dialog[open]:not(#v226-detail),#v178Drawer').forEach(x=>{if(x.close)x.close();else x.remove()});
 }
 function schedule(){if(scheduled)return;scheduled=true;queueMicrotask(check);}
 root.__LTS_V269_RECHECK=check;
 new MutationObserver(schedule).observe(document,{childList:true,subtree:true});
 document.addEventListener('DOMContentLoaded',check);root.addEventListener('pageshow',check);root.addEventListener('resize',schedule);
})(window);
