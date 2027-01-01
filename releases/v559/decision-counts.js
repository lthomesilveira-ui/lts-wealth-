/* A single decision count; maintenance notices retain a separate, explicit scope. */
(() => {
 'use strict';
 const api=()=>window.LTSReviewSnapshot556;
 const put=(el,text)=>{if(el&&el.textContent!==String(text))el.textContent=String(text);};
 let scheduled=false;
 function paint(){
  scheduled=false;const a=api();if(!a||!window.LTSAccess552?.owner())return;
  const j=a.current,count=j?String(j.counts.total):'…';
  const title=j?j.counts.total+' classificações e pagamentos a confirmar'+(a.failure?' · última conferência completa; atualização indisponível':''):'Conferindo classificações e pagamentos';
  for(const button of document.querySelectorAll('#nav [data-v="Atualizações"],#dx1MobileNav [data-mobile-route="Atualizações"]')){
   let badge=button.querySelector('.lts-classification-badge');if(!badge){badge=document.createElement('span');badge.className='lts-classification-badge';button.append(badge);}
   put(badge,count);button.setAttribute('aria-label','Atualizações · '+title);
  }
  for(const n of document.querySelectorAll('[data-v526-count],.v168-dashboard .dx1-count'))put(n,count);
  if(j){
   if(!a.failure)for(const n of document.querySelectorAll('[data-v526-partial]'))n.remove();
   const notice=document.getElementById('ltsClassificationNotice');
   if(notice)put(notice,title+' · Ver em Atualizações');
  }
  if(!j){const notice=document.getElementById('ltsClassificationNotice');if(notice)put(notice,'Conferindo a fila financeira · Ver em Atualizações');}
  for(const n of document.querySelectorAll('[data-v526-partial]'))put(n,a.failure?'Não foi possível conferir a fila financeira agora. Tente novamente.':'Conferindo a fila financeira…');
  const root=document.querySelector('#app .u130-head');
  if(root){
   const counter=root.querySelector('.u130-counter');
   if(counter){counter.setAttribute('aria-label','Verificações e avisos, fora da fila de classificação');for(const n of counter.children)if(n.tagName==='SPAN'||n.tagName==='SMALL')put(n,'Verificações e avisos');}
   let box=document.querySelector('[data-decision-scope559]');
   if(!box){box=document.createElement('section');box.dataset.decisionScope559='';box.className='root559-decisions';
    const label=document.createElement('strong');label.dataset.decisionTotal='';const body=document.createElement('p'),button=document.createElement('button');
    button.type='button';button.className='btn';button.textContent='Abrir Chat';button.onclick=()=>window.LTSWealthChat?.open();box.append(label,body,button);root.insertAdjacentElement('afterend',box);}
   put(box.querySelector('strong'),j?j.counts.total+' decisões financeiras':'Conferindo decisões financeiras…');
   put(box.querySelector('p'),j?j.counts.card+' compras + '+j.counts.income+' receitas + '+j.counts.expense+' outros lançamentos + '+j.counts.due+' pagamentos. As verificações de documentos e cobertura abaixo são um universo separado.':'A fila está sendo conferida. Verificações de documentos e cobertura ficam separadas.');
  }
  const host=document.querySelector('.v168-updates')||root?.parentElement||document.querySelector('.v168-dashboard');
  if(document.querySelector('.v168-updates')&&typeof window.LTSDecisionList==='function'){
   const model=window.LTSDecisionList(),other=Number(model?.otherChecks||0),future=(model?.otherCheckRows||[]).filter(x=>x.type==='maintenance_request'&&x.action==='invoice_manual_update'),section=document.querySelector('[data-section="decisions"] .v526-content');
   let note=document.querySelector('[data-other-checks559]');
   if(other&&section){if(!note){note=document.createElement('p');note.dataset.otherChecks559='';section.prepend(note);}put(note,future.length===other?other+' faturas futuras a conferir: '+future.map(x=>x.title).join('; ')+'. Fora da fila financeira.':other+' verificações de documentos ou cobertura estão em Verificações e acompanhamento, fora da fila de classificações e pagamentos.');}
   else note?.remove();
  }
  let error=document.querySelector('[data-review-error559]');
  if(a.failure&&host){
   if(!error){error=document.createElement('p');error.dataset.reviewError559='';error.setAttribute('role','alert');const text=document.createElement('span'),retry=document.createElement('button');retry.type='button';retry.textContent='Tentar novamente';retry.className='v168-btn';retry.onclick=()=>{retry.disabled=true;void a.read({force:true}).catch(()=>{}).finally(()=>{retry.disabled=false;});};error.append(text,retry);host.prepend(error);}
   put(error.querySelector('span'),'Não foi possível conferir as pendências agora.'+(j?' O número exibido é o da última conferência completa.':' Nenhuma contagem foi confirmada.'));
  }else error?.remove();
 }
 function schedule(){if(!scheduled){scheduled=true;requestAnimationFrame(paint);}}
 new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true});
 window.addEventListener('lts:review-snapshot',schedule);
 document.addEventListener('click',event=>{
  if(!event.target.closest?.('[data-check-classifications],[data-v312-retry],[data-income-retry],[data-v181-review-retry]'))return;
  const a=api();if(a){a.invalidate();void a.read({force:true}).catch(()=>{});}
 },true);
 const style=document.createElement('style');style.textContent='.root559-decisions{padding:14px;border:1px solid #d7e0e8;border-radius:12px;margin:10px 0;background:white}.root559-decisions>strong{font-size:20px}.root559-decisions p{font-size:13px;line-height:1.45}.root559-decisions button{min-height:44px}[data-review-error559]{padding:10px;background:#fff6e8;color:#704f20;font-size:13px;line-height:1.4}[data-review-error559] button{margin-left:8px}';document.head.append(style);
 schedule();
})();
