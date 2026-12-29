from pathlib import Path
root=Path(__file__).resolve().parents[2]
p=root/'releases/v552'
old=(p/'presentation-guard.js').read_text()
s=old.replace("partial?'Período incompleto. Confira o aviso.'","partial?'Período incompleto. Consulta sem decisões financeiras.'")
s=s.replace('table.inert=loading;','table.inert=loading||partial||error;')
anchor='  function paint(){resetOwner();flowPaint();freshness();expenses();counts();}'
replacement=r'''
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
'''
assert anchor in s
s=s.replace(anchor,replacement)
(p/'presentation-guard.js').write_text(s)
bundle=(p/'app-sections.js').read_text()
assert bundle.count(old.strip())==1
(p/'app-sections.js').write_text(bundle.replace(old.strip(),s.strip()))
print('Prepared explicit missing-panel labels and blocked incomplete financial decisions.')
